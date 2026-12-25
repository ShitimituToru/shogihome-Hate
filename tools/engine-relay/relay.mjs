/* eslint-disable no-console */
// ShogiHome の Web 版から、この PC の USI エンジンを使うための中継プログラム。
// 使い方は README.md を参照。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_PORT, generateToken, loadConfig } from "./config.mjs";
import { EngineProcess } from "./engine.mjs";
import { startServer } from "./server.mjs";

const USAGE = `使い方:
  node relay.mjs [start]   中継を始める
  node relay.mjs init --engine <実行ファイル> [--id <ID>] [--name <表示名>] [--threads <数>] [--hash <MB>]
                           設定ファイルを作り、合言葉を表示する
  node relay.mjs check     設定ファイルを検証し、エンジンが起動できるか確かめる
  node relay.mjs token     合言葉を表示する

共通のオプション:
  --config <ファイル>      設定ファイルの場所 (既定: ${defaultConfigPath()})
  --log <ファイル>         ログをファイルにも書く`;

const DEFAULT_ORIGIN = "https://shitimitutoru.github.io";
const MAX_LOG_BYTES = 1024 * 1024;
const CHECK_TIMEOUT_MS = 120 * 1000;

function defaultConfigPath() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), ".config");
  return path.join(base, "ShogiHomeEngineRelay", "config.json");
}

function createLogger(file) {
  if (file && fs.statSync(file, { throwIfNoEntry: false })?.size > MAX_LOG_BYTES) {
    fs.renameSync(file, `${file}.old`);
  }
  return (message) => {
    const line = `${new Date().toISOString()} ${message}`;
    console.log(line);
    if (file) {
      fs.appendFileSync(file, `${line}\n`);
    }
  };
}

function toInteger(value, name) {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`--${name} は 1 以上の整数で指定してください`);
  }
  return Number(value);
}

function init(configPath, values) {
  if (fs.existsSync(configPath)) {
    throw new Error(`設定ファイルは既にあります: ${configPath}`);
  }
  if (!values.engine) {
    throw new Error("--engine でエンジンの実行ファイルを指定してください");
  }
  const options = {};
  if (values.threads) {
    options.Threads = toInteger(values.threads, "threads");
  }
  if (values.hash) {
    options.USI_Hash = toInteger(values.hash, "hash");
  }
  const config = {
    port: DEFAULT_PORT,
    token: generateToken(),
    allowedOrigins: [DEFAULT_ORIGIN],
    maxSessions: 1,
    engines: [
      {
        id: values.id || "engine",
        name: values.name || path.parse(values.engine).name,
        path: path.resolve(values.engine),
        options,
      },
    ],
  };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  try {
    loadConfig(configPath);
  } catch (e) {
    fs.rmSync(configPath);
    throw e;
  }
  console.log(`設定ファイルを作りました: ${configPath}`);
  console.log(`合言葉: ${config.token}`);
}

function checkEngine(definition) {
  return new Promise((resolve, reject) => {
    let name = definition.name;
    let ok = false;
    const timer = setTimeout(() => {
      reject(new Error(`${definition.id}: 時間内に応答がありません`));
      engine.kill();
    }, CHECK_TIMEOUT_MS);
    const engine = new EngineProcess(definition, {
      onLine: (line) => {
        if (line.startsWith("id name ")) {
          name = line.slice(8);
        } else if (line === "usiok") {
          engine.receive("isready");
        } else if (line === "readyok") {
          ok = true;
          engine.close();
        }
      },
      onExit: (reason) => {
        clearTimeout(timer);
        if (ok) {
          console.log(`OK: ${definition.id}: ${name}`);
          resolve();
        } else {
          reject(new Error(`${definition.id}: ${reason}`));
        }
      },
    });
    engine.receive("usi");
  });
}

async function start(configPath, logFile) {
  const log = createLogger(logFile);
  const server = await startServer(loadConfig(configPath), { log });
  log(`待ち受けを開始しました: http://127.0.0.1:${server.port}`);
  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: "string" },
      log: { type: "string" },
      engine: { type: "string" },
      id: { type: "string" },
      name: { type: "string" },
      threads: { type: "string" },
      hash: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const configPath = path.resolve(values.config || defaultConfigPath());
  const command = positionals[0] ?? "start";
  if (values.help || positionals.length > 1) {
    console.log(USAGE);
    return;
  }
  switch (command) {
    case "start":
      return start(configPath, values.log);
    case "init":
      return init(configPath, values);
    case "check":
      for (const engine of loadConfig(configPath).engines) {
        await checkEngine(engine);
      }
      return;
    case "token":
      console.log(loadConfig(configPath).token);
      return;
    default:
      throw new Error(`未知のコマンドです: ${command}\n\n${USAGE}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
