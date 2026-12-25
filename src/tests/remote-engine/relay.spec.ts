// 中継プログラム (tools/engine-relay/) とアプリ側のトランスポートを、実際の通信でつないだテスト。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WebSocket as NodeWebSocket } from "ws";
import { GameResult } from "@/common/game/result.js";
import { emptyUSIEngine, USIEngine } from "@/common/settings/usi.js";
import {
  fetchRemoteEngines,
  RemoteEngineState,
  RemoteEngineTransport,
} from "@/renderer/remote-engine/transport.js";
import { USISessionHandlers, USISessionManager } from "@/renderer/wasm-engine/session.js";
// @ts-expect-error 中継プログラムは型定義を持たない JavaScript である。
import { parseConfig } from "@tools/engine-relay/config.mjs";
// @ts-expect-error 中継プログラムは型定義を持たない JavaScript である。
import { startServer } from "@tools/engine-relay/server.mjs";

const TOKEN = "0123456789abcdef0123456789abcdef";
const ORIGIN = "https://app.example.com";
const timeStates = {
  black: { timeMs: 0, byoyomi: 1, increment: 0 },
  white: { timeMs: 0, byoyomi: 1, increment: 0 },
};

type Server = { port: number; close: () => Promise<void> };

let tmpDir: string;
let logFile: string;
let servers: Server[];
let managers: USISessionManager[];

function newConfig(overrides = {}) {
  return parseConfig({
    port: 0,
    token: TOKEN,
    allowedOrigins: [ORIGIN],
    engines: [
      {
        id: "fake",
        name: "Fake (PC)",
        path: process.execPath,
        args: [path.resolve("src/tests/remote-engine/fake-usi-engine.mjs"), logFile],
        options: { Threads: 4, EvalDir: "C:\\eval" },
      },
    ],
    ...overrides,
  });
}

async function start(overrides = {}, options = {}): Promise<Server> {
  const server = (await startServer(newConfig(overrides), options)) as Server;
  servers.push(server);
  return server;
}

function engineLog(): string[] {
  return fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").trim().split("\n") : [];
}

function countStarts(): number {
  return engineLog().filter((line) => line === "[start]").length;
}

function urlOf(port: number): string {
  return `ws://127.0.0.1:${port}/engine`;
}

function setupApp(port: number, options = {}) {
  const states: RemoteEngineState[] = [];
  const transports: RemoteEngineTransport[] = [];
  const manager = new USISessionManager(() => {
    const transport = new RemoteEngineTransport({ url: urlOf(port), token: TOKEN }, "fake", {
      reconnectDelaysMs: [0, 50, 100, 200, 400, 800],
      onStateChange: (state) => states.push(state),
      ...options,
    });
    transports.push(transport);
    return transport;
  });
  managers.push(manager);
  const handlers: USISessionHandlers = {
    onUSIBestMove: vi.fn(),
    onUSICheckmate: vi.fn(),
    onUSICheckmateNotImplemented: vi.fn(),
    onUSICheckmateTimeout: vi.fn(),
    onUSINoMate: vi.fn(),
    onUSIInfo: vi.fn(),
  };
  manager.setHandlers(handlers);
  return { manager, handlers, states, transports };
}

const engine: USIEngine = { ...emptyUSIEngine(), path: "remote:fake" };

// 認証より前の段階や、アプリが送らない内容を試すための素の接続。
function rawConnect(port: number, origin?: string, wsPath = "/engine") {
  const ws = new NodeWebSocket(`ws://127.0.0.1:${port}${wsPath}`, { origin });
  const messages: { type: string; line?: string }[] = [];
  ws.on("message", (data) => messages.push(JSON.parse(data.toString())));
  const closed = new Promise<number>((resolve) => {
    ws.on("close", (code) => resolve(code));
  });
  const opened = new Promise<void>((resolve, reject) => {
    ws.on("open", resolve);
    ws.on("error", reject);
  });
  return { ws, messages, closed, opened, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-relay-"));
  logFile = path.join(tmpDir, "engine.log");
  servers = [];
  managers = [];
  // 公開先のページから接続したように見せる。
  vi.stubGlobal(
    "WebSocket",
    class extends NodeWebSocket {
      constructor(url: string) {
        super(url, { origin: ORIGIN });
        // ブラウザーと違い、error を誰も受け取らないと例外になる。
        this.on("error", () => {});
      }
    },
  );
});

afterEach(async () => {
  managers.forEach((manager) => manager.quitAll());
  await Promise.all(servers.map((server) => server.close()));
  vi.unstubAllGlobals();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("remote-engine/relay", () => {
  it("plays a game", async () => {
    const { port } = await start();
    expect(await fetchRemoteEngines({ url: urlOf(port), token: TOKEN })).toEqual([
      { id: "fake", name: "Fake (PC)" },
    ]);

    const { manager, handlers, states } = setupApp(port);
    const info = await manager.getEngineInfo("remote:fake", 10);
    expect(info.name).toBe("FakeEngine");
    // PC 側で固定した値が見える。パスは見せない。
    expect(info.options["Threads"]).toMatchObject({ default: 4 });
    expect(info.options["EvalDir"]).toMatchObject({ default: "eval" });

    const sessionID = await manager.setupPlayer(info);
    await manager.ready(sessionID);
    manager.go(sessionID, "position startpos moves 7g7f", timeStates);
    await vi.waitFor(() =>
      expect(handlers.onUSIBestMove).toBeCalledWith(
        sessionID,
        "position startpos moves 7g7f",
        "3c3d",
        undefined,
      ),
    );
    manager.gameover(sessionID, GameResult.WIN);
    manager.quit(sessionID);
    await vi.waitFor(() => expect(engineLog().at(-1)).toBe("quit"));
    expect(states.at(-1)).toEqual({ type: "closed" });
    // 固定したオプションは PC 側の値だけがエンジンに届く。
    const options = engineLog().filter((line) => /Threads|EvalDir/.test(line));
    expect(options).toEqual([
      "setoption name Threads value 4",
      "setoption name EvalDir value C:\\eval",
    ]);
  });

  it("researches", async () => {
    const { port } = await start();
    const { manager, handlers } = setupApp(port);
    const sessionID = await manager.setupPlayer(engine);
    await manager.ready(sessionID);
    manager.goInfinite(sessionID, "position startpos");
    await vi.waitFor(() =>
      expect(handlers.onUSIInfo).toBeCalledWith(
        sessionID,
        "position startpos",
        expect.objectContaining({ scoreCP: 42 }),
      ),
    );
  });

  it("reconnects and resumes the search", async () => {
    const first = await start();
    const { manager, handlers, states } = setupApp(first.port);
    const sessionID = await manager.setupPlayer(engine);
    await manager.ready(sessionID);
    manager.go(sessionID, "position startpos moves 7g7f", timeStates);
    await vi.waitFor(() => expect(engineLog().at(-1)).toMatch(/^go /));
    await first.close();
    await vi.waitFor(() => expect(states.at(-1)).toEqual({ type: "reconnecting" }));
    await start({ port: first.port });
    await vi.waitFor(() => expect(handlers.onUSIBestMove).toBeCalledTimes(1), { timeout: 5000 });
    expect(handlers.onUSIBestMove).toBeCalledWith(
      sessionID,
      "position startpos moves 7g7f",
      "3c3d",
      undefined,
    );
    expect(states.map((state) => state.type)).toContain("connected");
    expect(states.at(-1)).toEqual({ type: "connected" });
    expect(countStarts()).toBe(2);
  });

  it("reports the disconnection and reconnects manually", async () => {
    const first = await start();
    const { manager, handlers, states, transports } = setupApp(first.port, {
      reconnectDelaysMs: [0],
    });
    const sessionID = await manager.setupPlayer(engine);
    await manager.ready(sessionID);
    await first.close();
    await vi.waitFor(() => expect(states.at(-1)?.type).toBe("disconnected"));
    // 切れている間に指した手も、つなぎ直した後に反映される。
    manager.go(sessionID, "position startpos moves 7g7f", timeStates);
    await start({ port: first.port });
    transports[0].retry();
    await vi.waitFor(() => expect(handlers.onUSIBestMove).toBeCalledTimes(1), { timeout: 5000 });
  });

  it("does not restart a crashed engine automatically", async () => {
    const { port } = await start();
    const { manager, states } = setupApp(port);
    const sessionID = await manager.setupPlayer(engine);
    await manager.ready(sessionID);
    manager.go(sessionID, "position startpos", {
      black: { timeMs: 1, byoyomi: 0.666, increment: 0 },
      white: { timeMs: 1, byoyomi: 0.666, increment: 0 },
    });
    await vi.waitFor(() => expect(states.at(-1)?.type).toBe("disconnected"));
    window.dispatchEvent(new Event("online"));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(countStarts()).toBe(1);
  });

  it("gives priority to the newer session", async () => {
    const { port } = await start();
    const older = setupApp(port);
    await older.manager.setupPlayer(engine);
    const newer = setupApp(port);
    await newer.manager.setupPlayer(engine);
    await vi.waitFor(() => expect(older.states.at(-1)?.type).toBe("disconnected"));
    expect(newer.states.at(-1)).toEqual({ type: "connected" });
    // 前のエンジンが終わってから次を起動する。
    expect(engineLog().filter((line) => ["[start]", "quit"].includes(line))).toEqual([
      "[start]",
      "quit",
      "[start]",
    ]);
  });

  it("fails to launch when unreachable", async () => {
    const server = await start();
    await server.close();
    const { manager } = setupApp(server.port);
    await expect(manager.setupPlayer(engine)).rejects.toThrow("接続できません");
  });

  it("stops the engine when the connection is lost silently", async () => {
    const { port } = await start({}, { heartbeatMs: 100 });
    const client = rawConnect(port, ORIGIN);
    await client.opened;
    client.send({ type: "auth", token: TOKEN });
    client.send({ type: "launch", engine: "fake" });
    await vi.waitFor(() => expect(countStarts()).toBe(1));
    // 応答しなくなった端末を再現する。
    client.ws.pause();
    await vi.waitFor(() => expect(engineLog().at(-1)).toBe("quit"), { timeout: 3000 });
    client.ws.terminate();
  });

  it("rejects unknown origins and paths", async () => {
    const { port } = await start();
    await expect(rawConnect(port, "https://evil.example.com").opened).rejects.toThrow("403");
    await expect(rawConnect(port, undefined).opened).rejects.toThrow("403");
    await expect(rawConnect(port, ORIGIN, "/other").opened).rejects.toThrow("404");
  });

  it("rejects wrong tokens", async () => {
    const { port } = await start();
    await expect(
      fetchRemoteEngines({ url: urlOf(port), token: "wrong".repeat(10) }),
    ).rejects.toThrow("合言葉が違います");
    // 認証せずにエンジンを起動することはできない。
    const client = rawConnect(port, ORIGIN);
    await client.opened;
    client.send({ type: "launch", engine: "fake" });
    client.send({ type: "auth", token: TOKEN });
    expect(await client.closed).toBe(4401);
    for (let i = 0; i < 8; i++) {
      await fetchRemoteEngines({ url: urlOf(port), token: "wrong" }).catch(() => {});
    }
    await expect(fetchRemoteEngines({ url: urlOf(port), token: TOKEN })).rejects.toThrow("1 分");
    expect(countStarts()).toBe(0);
  });

  it("closes connections without authentication", async () => {
    const { port } = await start({}, { authTimeoutMs: 100 });
    const client = rawConnect(port, ORIGIN);
    expect(await client.closed).toBe(4401);
  });

  it("ignores commands which are not allowed", async () => {
    const { port } = await start();
    const client = rawConnect(port, ORIGIN);
    await client.opened;
    client.send({ type: "auth", token: TOKEN });
    client.send({ type: "launch", engine: "fake" });
    await vi.waitFor(() => expect(client.messages.at(-1)?.type).toBe("launched"));
    client.send({ type: "usi", line: "usi" });
    await vi.waitFor(() => expect(client.messages.at(-1)?.line).toBe("usiok"));
    for (const line of [
      "setoption name EvalDir value /tmp/evil",
      "setoption name evaldir value /tmp/evil",
      "setoption name Threads value 64",
      "setoption name Unknown value 1",
      "stop\nsetoption name EvalDir value /tmp/evil",
      "bench",
      "setoption name MultiPV value 2",
    ]) {
      client.send({ type: "usi", line });
    }
    await vi.waitFor(() => expect(engineLog().at(-1)).toBe("setoption name MultiPV value 2"));
    expect(engineLog()).toEqual(["[start]", "usi", "setoption name MultiPV value 2"]);
    client.ws.close();
  });

  it("launches only configured engines", async () => {
    const { port } = await start();
    const client = rawConnect(port, ORIGIN);
    await client.opened;
    client.send({ type: "auth", token: TOKEN });
    client.send({ type: "launch", engine: "/bin/sh" });
    expect(await client.closed).toBe(4404);
  });

  it("validates the config", () => {
    expect(() => newConfig({ token: "short" })).toThrow("token");
    expect(() => newConfig({ allowedOrigins: ["*"] })).toThrow("allowedOrigins");
    expect(() => newConfig({ allowedOrigins: [`${ORIGIN}/webapp/`] })).toThrow("allowedOrigins");
    expect(() => newConfig({ host: "0.0.0.0" })).toThrow("host");
    expect(() => newConfig({ engines: [{ id: "a", name: "a", path: "relative/engine" }] })).toThrow(
      "絶対パス",
    );
  });
});
