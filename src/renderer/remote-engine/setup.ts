import { USIEngine } from "@/common/settings/usi.js";
import api from "@/renderer/ipc/api.js";
import {
  loadRemoteEngineSettings,
  RemoteEngineConnection,
  remoteEnginePath,
  RemoteEngineSettings,
  remoteEngineURI,
  saveRemoteEngineSettings,
} from "./settings.js";
import { fetchRemoteEngines } from "./transport.js";

// 接続を確かめ、使えるエンジンとそのオプションを取得して保存する。
// 途中で失敗した場合は元の設定に戻す。
export async function connectRemoteEngines(
  connection: RemoteEngineConnection,
  timeoutSeconds: number,
): Promise<RemoteEngineSettings> {
  const infoList = await fetchRemoteEngines(connection);
  const previous = loadRemoteEngineSettings();
  // オプションの取得は通常の USI セッションで行い、接続先は保存された設定から読まれる。
  saveRemoteEngineSettings({ ...connection, engines: [] });
  try {
    const engines: USIEngine[] = [];
    // 中継側が同時に動かすエンジンは既定で 1 つなので、順番に取得する。
    for (const { id, name } of infoList) {
      const engine = await api.getUSIEngineInfo(remoteEnginePath(id), timeoutSeconds);
      engines.push({ ...engine, uri: remoteEngineURI(id), name });
    }
    const settings = { ...connection, engines };
    saveRemoteEngineSettings(settings);
    return settings;
  } catch (e) {
    saveRemoteEngineSettings(previous);
    throw e;
  }
}
