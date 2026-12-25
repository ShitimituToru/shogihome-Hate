// 自宅の PC などで動く USI エンジンと WebSocket で通信するトランスポート。
// 相手は tools/engine-relay/ の中継プログラム。通信の内容は specs/remote-engine.md を参照。
import { t } from "@/common/i18n/index.js";
import { EngineTransport } from "@/renderer/wasm-engine/transport.js";
import { USIReplayer } from "./replay.js";
import { RemoteEngineConnection } from "./settings.js";

const PROTOCOL_VERSION = 1;

// tools/engine-relay/server.mjs の CloseCode と同じ値。
enum CloseCode {
  BAD_REQUEST = 4400,
  UNAUTHORIZED = 4401,
  ENGINE_NOT_FOUND = 4404,
  REPLACED = 4409,
  TOO_MANY_REQUESTS = 4429,
  ENGINE_EXITED = 4500,
}

// 初回はブラウザーがローカルネットワークへのアクセスの許可を尋ねることがあるため、長めに待つ。
const CONNECT_TIMEOUT_MS = 30 * 1000;
const KEEPALIVE_INTERVAL_MS = 10 * 1000;
const RECONNECT_DELAYS_MS = [0, 1000, 2000, 4000, 8000, 15000, 15000, 15000];

export type RemoteEngineInfo = { id: string; name: string };

export type RemoteEngineState =
  | { type: "connected" }
  | { type: "reconnecting" }
  // 自動では復帰しない。retry() で改めて接続する。
  | { type: "disconnected"; reason: string }
  | { type: "closed" };

export type RemoteEngineTransportOptions = {
  onStateChange?: (state: RemoteEngineState) => void;
  keepaliveIntervalMs?: number;
  reconnectDelaysMs?: number[];
};

type ServerMessage =
  | { type: "ready"; version: number; engines: RemoteEngineInfo[] }
  | { type: "launched" }
  | { type: "usi"; line: string }
  | { type: "pong" };

type SocketHandlers = {
  onMessage: (message: ServerMessage) => void;
  // reconnectable は、時間を置いて試せばつながる見込みがあるかどうか。
  onClose: (reason: string, reconnectable: boolean) => void;
};

function describeClose(code: number): string {
  switch (code) {
    case CloseCode.UNAUTHORIZED:
      return t.remoteEngineUnauthorized;
    case CloseCode.TOO_MANY_REQUESTS:
      return t.remoteEngineTooManyFailures;
    case CloseCode.ENGINE_NOT_FOUND:
      return t.remoteEngineNotFound;
    case CloseCode.REPLACED:
      return t.remoteEngineReplaced;
    case CloseCode.ENGINE_EXITED:
      return t.remoteEngineExited;
    case CloseCode.BAD_REQUEST:
      return t.remoteEngineVersionMismatch;
    default:
      return t.failedToConnectToRemoteEngine;
  }
}

// 認証までを済ませる 1 回分の接続。
class RelaySocket {
  private ws: WebSocket;
  private closed = false;
  private connectTimer: ReturnType<typeof setTimeout>;

  constructor(
    connection: RemoteEngineConnection,
    private handlers: SocketHandlers,
  ) {
    this.ws = new WebSocket(connection.url);
    this.connectTimer = setTimeout(() => this.drop(), CONNECT_TIMEOUT_MS);
    this.ws.onopen = () => this.send({ type: "auth", token: connection.token });
    this.ws.onmessage = (event: MessageEvent) => {
      if (this.closed) {
        return;
      }
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        this.finish(t.remoteEngineVersionMismatch, false);
        return;
      }
      if (message.type === "ready") {
        clearTimeout(this.connectTimer);
        if (message.version !== PROTOCOL_VERSION) {
          this.finish(t.remoteEngineVersionMismatch, false);
          return;
        }
      }
      this.handlers.onMessage(message);
    };
    this.ws.onclose = (event: CloseEvent) =>
      this.finish(describeClose(event.code), !Object.values(CloseCode).includes(event.code));
  }

  send(message: unknown): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  // 応答が無いので切れたものとして扱う。相手に届かない close の完了は待たない。
  drop(): void {
    this.finish(t.failedToConnectToRemoteEngine, true);
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.connectTimer);
    this.ws.close();
  }

  private finish(reason: string, reconnectable: boolean): void {
    if (this.closed) {
      return;
    }
    this.close();
    this.handlers.onClose(reason, reconnectable);
  }
}

// 接続を確かめ、使えるエンジンの一覧を取得する。
export function fetchRemoteEngines(
  connection: RemoteEngineConnection,
): Promise<RemoteEngineInfo[]> {
  return new Promise((resolve, reject) => {
    const socket = new RelaySocket(connection, {
      onMessage: (message) => {
        if (message.type === "ready") {
          socket.close();
          resolve(message.engines);
        }
      },
      onClose: (reason) => reject(new Error(reason)),
    });
  });
}

export class RemoteEngineTransport implements EngineTransport {
  private receiveListeners: ((line: string) => void)[] = [];
  private errorListeners: ((error: Error) => void)[] = [];
  private closeListeners: (() => void)[] = [];
  private socket?: RelaySocket;
  private launched = false;
  private closed = false;
  private retryCount = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  // 接続していない間、アプリに戻ったときなどに自動でつなぎ直してよいかどうか。
  private reconnectable = false;
  private keepaliveTimer?: ReturnType<typeof setInterval>;
  private waitingForPong = false;
  private replayer = new USIReplayer(
    (line) => this.socket?.send({ type: "usi", line }),
    (line) => this.receiveListeners.forEach((listener) => listener(line)),
  );

  constructor(
    private connection: RemoteEngineConnection,
    private engineID: string,
    private options: RemoteEngineTransportOptions = {},
  ) {
    document.addEventListener("visibilitychange", this.onVisible);
    window.addEventListener("online", this.onVisible);
    this.connect();
  }

  on(event: "receive", listener: (line: string) => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  on(event: "close", listener: () => void): this;
  on(event: string, listener: unknown): this {
    switch (event) {
      case "receive":
        this.receiveListeners.push(listener as (line: string) => void);
        break;
      case "error":
        this.errorListeners.push(listener as (error: Error) => void);
        break;
      case "close":
        this.closeListeners.push(listener as () => void);
        break;
    }
    return this;
  }

  send(line: string): void {
    if (!this.closed) {
      this.replayer.send(line);
    }
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    document.removeEventListener("visibilitychange", this.onVisible);
    window.removeEventListener("online", this.onVisible);
    clearTimeout(this.reconnectTimer);
    this.releaseSocket();
    this.options.onStateChange?.({ type: "closed" });
    this.closeListeners.forEach((listener) => listener());
  }

  /** 切断したままの接続を、利用者の操作でつなぎ直す。 */
  retry(): void {
    if (this.closed || this.socket) {
      return;
    }
    this.retryCount = 0;
    this.options.onStateChange?.({ type: "reconnecting" });
    this.connect();
  }

  private connect(): void {
    clearTimeout(this.reconnectTimer);
    this.socket = new RelaySocket(this.connection, {
      onMessage: (message) => this.onMessage(message),
      onClose: (reason, reconnectable) => this.onDisconnected(reason, reconnectable),
    });
  }

  private releaseSocket(): void {
    clearInterval(this.keepaliveTimer);
    this.socket?.close();
    this.socket = undefined;
    this.replayer.offline();
  }

  private onMessage(message: ServerMessage): void {
    this.waitingForPong = false;
    switch (message.type) {
      case "ready":
        this.socket?.send({ type: "launch", engine: this.engineID });
        break;
      case "launched":
        this.launched = true;
        this.retryCount = 0;
        this.startKeepalive();
        this.options.onStateChange?.({ type: "connected" });
        this.replayer.online();
        break;
      case "usi":
        this.replayer.receive(message.line);
        break;
    }
  }

  private onDisconnected(reason: string, reconnectable: boolean): void {
    this.releaseSocket();
    // 一度もつながっていなければ、設定や PC の状態を確かめてもらう必要がある。
    if (!this.launched) {
      this.errorListeners.forEach((listener) => listener(new Error(reason)));
      this.close();
      return;
    }
    this.reconnectable = reconnectable;
    const delays = this.options.reconnectDelaysMs || RECONNECT_DELAYS_MS;
    if (!reconnectable || this.retryCount >= delays.length) {
      this.options.onStateChange?.({ type: "disconnected", reason });
      return;
    }
    this.options.onStateChange?.({ type: "reconnecting" });
    this.reconnectTimer = setTimeout(() => this.connect(), delays[this.retryCount]);
    this.retryCount += 1;
  }

  // 回線が切れても close イベントが届かないことがあるため、応答を定期的に確かめる。
  private startKeepalive(): void {
    this.waitingForPong = false;
    clearInterval(this.keepaliveTimer);
    this.keepaliveTimer = setInterval(() => {
      if (this.waitingForPong) {
        this.socket?.drop();
        return;
      }
      this.waitingForPong = true;
      this.socket?.send({ type: "ping" });
    }, this.options.keepaliveIntervalMs || KEEPALIVE_INTERVAL_MS);
  }

  // アプリに戻ったときや回線が復帰したときは、待たずにつなぎ直す。
  private onVisible = () => {
    if (document.visibilityState === "visible" && this.launched && this.reconnectable) {
      this.retry();
    }
  };
}
