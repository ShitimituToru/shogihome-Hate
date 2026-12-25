// WebSocket の待ち受け。通信の内容は specs/remote-engine.md を参照。
import crypto from "node:crypto";
import http from "node:http";
import { WebSocketServer } from "ws";
import { EngineProcess } from "./engine.mjs";

// 外から直接つながせない。外部への公開は Tailscale Serve などに任せる。
const HOST = "127.0.0.1";
export const WS_PATH = "/engine";
export const PROTOCOL_VERSION = 1;

export const CloseCode = {
  BAD_REQUEST: 4400,
  UNAUTHORIZED: 4401,
  ENGINE_NOT_FOUND: 4404,
  REPLACED: 4409,
  TOO_MANY_REQUESTS: 4429,
  ENGINE_EXITED: 4500,
};

const AUTH_TIMEOUT_MS = 10 * 1000;
const HEARTBEAT_INTERVAL_MS = 15 * 1000;
// 長い棋譜の position でも 10KB 程度に収まる。
const MAX_PAYLOAD_BYTES = 256 * 1024;
// 回線が遅くて送信が追いつかないときは、読み筋 (info) を間引く。指し手は必ず送る。
const MAX_BUFFERED_BYTES = 256 * 1024;
const MAX_UNAUTHENTICATED = 8;
// 合言葉を続けて間違えたら、しばらく全ての認証を断る。
// Tailscale Serve を通すと接続元が全て 127.0.0.1 になるため、接続元ごとには数えない。
const MAX_AUTH_FAILURES = 10;
const AUTH_FAILURE_WINDOW_MS = 60 * 1000;

function digest(text) {
  return crypto.createHash("sha256").update(text).digest();
}

function parseMessage(data, isBinary) {
  if (isBinary) {
    return;
  }
  try {
    const message = JSON.parse(data.toString("utf8"));
    return typeof message === "object" && message !== null ? message : undefined;
  } catch {
    return;
  }
}

/**
 * 中継サーバーを起動する。
 * @returns {Promise<{ port: number, close: () => Promise<void> }>}
 */
export async function startServer(
  config,
  { log = () => {}, authTimeoutMs = AUTH_TIMEOUT_MS, heartbeatMs = HEARTBEAT_INTERVAL_MS } = {},
) {
  const tokenDigest = digest(config.token);
  const unauthenticated = new Set();
  // 起動中のセッション。古い順に並ぶ。
  const sessions = new Set();
  let authFailures = [];
  let lastConnectionID = 0;
  let closing = false;

  const server = http.createServer((_, res) => {
    res.writeHead(426, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ShogiHome engine relay\n");
  });
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
  });

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => {});
    const reject = (status) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    if (req.url?.split("?", 1)[0] !== WS_PATH) {
      return reject("404 Not Found");
    }
    if (!config.allowedOrigins.includes(req.headers.origin)) {
      log(`拒否: 許可していない Origin: ${JSON.stringify(req.headers.origin ?? null)}`);
      return reject("403 Forbidden");
    }
    if (closing || unauthenticated.size >= MAX_UNAUTHENTICATED) {
      return reject("503 Service Unavailable");
    }
    wss.handleUpgrade(req, socket, head, onConnection);
  });

  const isAuthBlocked = () => {
    const since = Date.now() - AUTH_FAILURE_WINDOW_MS;
    authFailures = authFailures.filter((time) => time > since);
    return authFailures.length >= MAX_AUTH_FAILURES;
  };

  function onConnection(ws) {
    const connection = { id: ++lastConnectionID, ws, authenticated: false, engine: undefined };
    const prefix = `#${connection.id}`;
    let alive = true;
    let launching = false;
    unauthenticated.add(connection);

    const send = (message) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(message));
      }
    };
    const authTimer = setTimeout(
      () => ws.close(CloseCode.UNAUTHORIZED, "authentication timeout"),
      authTimeoutMs,
    );
    // スマホの回線が切れると close が届かないことがある。応答が無ければ切断として扱い、
    // エンジンを動かしたままにしない。
    const heartbeat = setInterval(() => {
      if (!alive) {
        ws.terminate();
        return;
      }
      alive = false;
      ws.ping();
    }, heartbeatMs);
    ws.on("pong", () => {
      alive = true;
    });
    ws.on("error", (e) => log(`${prefix} 通信エラー: ${e.message}`));
    ws.on("close", (code) => {
      clearTimeout(authTimer);
      clearInterval(heartbeat);
      unauthenticated.delete(connection);
      if (connection.engine) {
        connection.engine.close();
      } else {
        sessions.delete(connection);
      }
      if (connection.authenticated) {
        log(`${prefix} 切断 (${code})`);
      }
    });

    const authenticate = (message) => {
      if (isAuthBlocked()) {
        ws.close(CloseCode.TOO_MANY_REQUESTS, "too many failures");
        return;
      }
      if (
        message.type !== "auth" ||
        typeof message.token !== "string" ||
        !crypto.timingSafeEqual(digest(message.token), tokenDigest)
      ) {
        authFailures.push(Date.now());
        log(`${prefix} 拒否: 合言葉が違います`);
        ws.close(CloseCode.UNAUTHORIZED, "unauthorized");
        return;
      }
      clearTimeout(authTimer);
      unauthenticated.delete(connection);
      connection.authenticated = true;
      log(`${prefix} 接続`);
      send({
        type: "ready",
        version: PROTOCOL_VERSION,
        engines: config.engines.map(({ id, name }) => ({ id, name })),
      });
    };

    const launch = async (id) => {
      const definition = config.engines.find((engine) => engine.id === id);
      if (!definition) {
        ws.close(CloseCode.ENGINE_NOT_FOUND, "engine not found");
        return;
      }
      launching = true;
      sessions.add(connection);
      // 上限を超えたら古いセッションを終わらせて、新しい接続を優先する。
      // 回線が切れて残った古い接続のせいで、つなぎ直せなくなるのを防ぐ。
      const excess = [...sessions].slice(0, Math.max(0, sessions.size - config.maxSessions));
      await Promise.all(
        excess.map((old) => {
          sessions.delete(old);
          old.ws.close(CloseCode.REPLACED, "replaced");
          return old.engine?.close();
        }),
      );
      // 待っている間に切断されたか、さらに新しい接続に置き換えられた。
      if (ws.readyState !== ws.OPEN || !sessions.has(connection)) {
        return;
      }
      log(`${prefix} エンジンを起動: ${definition.id}`);
      connection.engine = new EngineProcess(definition, {
        onLine: (line) => {
          if (line.startsWith("info ") && ws.bufferedAmount > MAX_BUFFERED_BYTES) {
            return;
          }
          send({ type: "usi", line });
        },
        onExit: (reason) => {
          sessions.delete(connection);
          log(`${prefix} ${reason}`);
          ws.close(CloseCode.ENGINE_EXITED, "engine exited");
        },
      });
      send({ type: "launched" });
    };

    ws.on("message", (data, isBinary) => {
      const message = parseMessage(data, isBinary);
      if (!message) {
        ws.close(CloseCode.BAD_REQUEST, "bad request");
      } else if (!connection.authenticated) {
        // 切断の処理中に続けて届いた認証は試させない。
        if (ws.readyState === ws.OPEN) {
          authenticate(message);
        }
      } else if (message.type === "ping") {
        // ブラウザーは WebSocket の ping を送れないため、アプリからの生存確認はメッセージで行う。
        send({ type: "pong" });
      } else if (message.type === "launch" && !launching) {
        launch(message.engine).catch((e) => {
          log(`${prefix} 起動エラー: ${e.message}`);
          ws.close(CloseCode.ENGINE_EXITED, "failed to launch");
        });
      } else if (message.type === "usi" && connection.engine && typeof message.line === "string") {
        if (!connection.engine.receive(message.line)) {
          log(`${prefix} 無視したコマンド: ${JSON.stringify(message.line.slice(0, 100))}`);
        }
      } else {
        ws.close(CloseCode.BAD_REQUEST, "bad request");
      }
    });
  }

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, HOST, resolve);
  });

  return {
    port: server.address().port,
    async close() {
      // 切断を知ったアプリはすぐにつなぎ直してくるので、先に受け付けを止める。
      const closed = new Promise((resolve) => server.close(resolve));
      closing = true;
      const engines = [...sessions].map((session) => session.engine?.close());
      for (const ws of wss.clients) {
        ws.close(1001, "server shutdown");
      }
      await Promise.all(engines);
      for (const ws of wss.clients) {
        ws.terminate();
      }
      server.closeAllConnections();
      await closed;
    },
  };
}
