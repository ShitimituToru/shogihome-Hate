// 設定ファイル (config.json) の読み込みと検証。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const DEFAULT_PORT = 8765;
export const MIN_TOKEN_LENGTH = 32;
const ENGINE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function generateToken() {
  return crypto.randomBytes(24).toString("base64url");
}

function fail(message) {
  throw new Error(`設定ファイルが正しくありません: ${message}`);
}

function checkKeys(record, name, knownKeys) {
  if (typeof record !== "object" || record === null || Array.isArray(record)) {
    fail(`${name} はオブジェクトで指定してください`);
  }
  for (const key of Object.keys(record)) {
    if (!knownKeys.includes(key)) {
      fail(`${name}.${key} は未知の項目です (指定できる項目: ${knownKeys.join(", ")})`);
    }
  }
}

function parseOrigin(value) {
  let origin;
  try {
    origin = new URL(value).origin;
  } catch {
    origin = undefined;
  }
  if (!origin || origin === "null" || origin !== value) {
    fail(
      `allowedOrigins には "https://example.github.io" のような形だけを指定できます: ${JSON.stringify(value)}`,
    );
  }
  return origin;
}

function parseEngine(value, index) {
  const name = `engines[${index}]`;
  checkKeys(value, name, ["id", "name", "path", "args", "options"]);
  if (typeof value.id !== "string" || !ENGINE_ID_PATTERN.test(value.id)) {
    fail(`${name}.id は半角英数と - _ の 1〜64 文字で指定してください`);
  }
  if (typeof value.name !== "string" || !value.name) {
    fail(`${name}.name を指定してください`);
  }
  if (typeof value.path !== "string" || !path.isAbsolute(value.path)) {
    fail(`${name}.path は絶対パスで指定してください`);
  }
  // .bat / .cmd はシェルを通さないと起動できず、引数の扱いが安全でないため対象にしない。
  if (/\.(bat|cmd)$/i.test(value.path)) {
    fail(`${name}.path には .bat / .cmd ではなくエンジンの実行ファイルを指定してください`);
  }
  const args = value.args ?? [];
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string")) {
    fail(`${name}.args は文字列の配列で指定してください`);
  }
  const options = value.options ?? {};
  checkKeys(options, `${name}.options`, Object.keys(options));
  for (const [key, option] of Object.entries(options)) {
    if (!["string", "number", "boolean"].includes(typeof option) || /[\r\n]/.test(key + option)) {
      fail(`${name}.options.${key} は文字列・数値・真偽値で指定してください`);
    }
  }
  return { id: value.id, name: value.name, path: value.path, args, options };
}

export function parseConfig(json) {
  checkKeys(json, "config", ["port", "token", "allowedOrigins", "engines", "maxSessions"]);
  const port = json.port ?? DEFAULT_PORT;
  // 0 は空いているポートを自動で選ぶ (テスト用)。
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    fail("port は 0〜65535 の整数で指定してください");
  }
  if (typeof json.token !== "string" || json.token.length < MIN_TOKEN_LENGTH) {
    fail(`token (合言葉) は ${MIN_TOKEN_LENGTH} 文字以上で指定してください`);
  }
  if (!Array.isArray(json.allowedOrigins) || json.allowedOrigins.length === 0) {
    fail("allowedOrigins を 1 つ以上指定してください");
  }
  if (!Array.isArray(json.engines) || json.engines.length === 0) {
    fail("engines を 1 つ以上指定してください");
  }
  const engines = json.engines.map(parseEngine);
  if (new Set(engines.map((engine) => engine.id)).size !== engines.length) {
    fail("engines[].id が重複しています");
  }
  const maxSessions = json.maxSessions ?? 1;
  if (!Number.isInteger(maxSessions) || maxSessions < 1 || maxSessions > 8) {
    fail("maxSessions は 1〜8 の整数で指定してください");
  }
  return {
    port,
    token: json.token,
    allowedOrigins: json.allowedOrigins.map(parseOrigin),
    engines,
    maxSessions,
  };
}

export function loadConfig(file) {
  // メモ帳や PowerShell 5.1 は UTF-8 に BOM を付けることがある。
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error(
      `設定ファイルを JSON として読めません (Windows のパスの \\ は \\\\ と書きます): ${file}: ${e.message}`,
      { cause: e },
    );
  }
  const config = parseConfig(json);
  for (const engine of config.engines) {
    if (!fs.statSync(engine.path, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`エンジンの実行ファイルがありません: ${engine.id}: ${engine.path}`);
    }
  }
  return config;
}
