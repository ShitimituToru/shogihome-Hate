// 遠隔エンジン (specs/remote-engine.md) の接続設定。
//
// 接続先と合言葉は、この端末の localStorage にだけ保存する。
import { emptyUSIEngine, USIEngine } from "@/common/settings/usi.js";
import * as uri from "@/common/uri.js";

const STORAGE_KEY = "remoteEngine";
const PATH_PREFIX = "remote:";
const DEFAULT_WS_PATH = "/engine";

export type RemoteEngineConnection = {
  url: string;
  token: string;
};

export type RemoteEngineSettings = RemoteEngineConnection & {
  // 前回の接続で得たエンジンの一覧。PC が止まっていても選択肢に出せるように保存しておく。
  engines: USIEngine[];
};

export function loadRemoteEngineSettings(): RemoteEngineSettings | undefined {
  const json = localStorage.getItem(STORAGE_KEY);
  if (!json) {
    return;
  }
  try {
    const settings = JSON.parse(json) as Partial<RemoteEngineSettings>;
    if (typeof settings.url !== "string" || typeof settings.token !== "string") {
      return;
    }
    const engines = Array.isArray(settings.engines) ? settings.engines : [];
    return {
      url: settings.url,
      token: settings.token,
      engines: engines.map((engine) => ({ ...emptyUSIEngine(), ...engine })),
    };
  } catch {
    // 壊れた設定は未設定として扱い、入力し直してもらう。
    return;
  }
}

export function saveRemoteEngineSettings(settings: RemoteEngineSettings | undefined): void {
  if (settings) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

// 入力された接続先を WebSocket の URL に直す。使えない場合は undefined を返す。
//
// Tailscale や Cloudflare が表示する https:// の URL や、ホスト名だけでも受け付ける。
// 合言葉を暗号化せずに送らないよう、ws:// は自分自身の PC に限る。
export function normalizeRemoteEngineURL(text: string): string | undefined {
  const trimmed = text.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : `wss://${trimmed}`);
  } catch {
    return;
  }
  const protocol = { "https:": "wss:", "wss:": "wss:", "http:": "ws:", "ws:": "ws:" }[url.protocol];
  if (!protocol || !url.hostname || url.username || url.password) {
    return;
  }
  if (protocol === "ws:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    return;
  }
  return `${protocol}//${url.host}${url.pathname === "/" ? DEFAULT_WS_PATH : url.pathname}`;
}

export function remoteEnginePath(id: string): string {
  return `${PATH_PREFIX}${id}`;
}

export function remoteEngineURI(id: string): string {
  return `${uri.ES_USI_ENGINE_PREFIX}remote/${id}`;
}

export function isRemoteEnginePath(path: string): boolean {
  return path.startsWith(PATH_PREFIX);
}

export function remoteEngineIDOf(path: string): string {
  if (!isRemoteEnginePath(path)) {
    throw new Error(`invalid remote engine path: ${path}`);
  }
  return path.slice(PATH_PREFIX.length);
}
