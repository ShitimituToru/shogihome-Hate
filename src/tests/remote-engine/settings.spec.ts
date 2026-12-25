import {
  loadRemoteEngineSettings,
  normalizeRemoteEngineURL,
  saveRemoteEngineSettings,
} from "@/renderer/remote-engine/settings.js";

describe("remote-engine/settings", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it.each([
    ["https://pc.example.ts.net", "wss://pc.example.ts.net/engine"],
    [" https://pc.example.ts.net/ ", "wss://pc.example.ts.net/engine"],
    ["wss://pc.example.ts.net:8443/engine", "wss://pc.example.ts.net:8443/engine"],
    ["pc.example.ts.net", "wss://pc.example.ts.net/engine"],
    ["https://example.com/relay/engine?a=1#b", "wss://example.com/relay/engine"],
    ["http://127.0.0.1:8765", "ws://127.0.0.1:8765/engine"],
    ["ws://localhost:8765/engine", "ws://localhost:8765/engine"],
    // 暗号化されない接続では合言葉を送らない。
    ["ws://192.168.0.2:8765", undefined],
    ["http://pc.example.ts.net", undefined],
    ["https://user:pass@example.com", undefined],
    ["ftp://example.com", undefined],
    ["", undefined],
  ])("normalizeRemoteEngineURL: %s", (input, expected) => {
    expect(normalizeRemoteEngineURL(input)).toBe(expected);
  });

  it("save/load/remove", () => {
    expect(loadRemoteEngineSettings()).toBeUndefined();
    const settings = { url: "wss://example.com/engine", token: "secret", engines: [] };
    saveRemoteEngineSettings(settings);
    expect(loadRemoteEngineSettings()).toEqual(settings);
    saveRemoteEngineSettings(undefined);
    expect(loadRemoteEngineSettings()).toBeUndefined();
    localStorage.setItem("remoteEngine", "{broken");
    expect(loadRemoteEngineSettings()).toBeUndefined();
  });
});
