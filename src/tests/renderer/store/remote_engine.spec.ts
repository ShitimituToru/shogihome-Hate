import { createRemoteEngineStore } from "@/renderer/store/remote_engine.js";

describe("store/remote_engine", () => {
  it("keeps only the latest problem of each connection", () => {
    const store = createRemoteEngineStore();
    const retry = vi.fn();
    store.update(1, { type: "connected" }, retry);
    expect(store.problems).toEqual([]);
    store.update(1, { type: "reconnecting" }, retry);
    store.update(1, { type: "reconnecting" }, retry);
    store.update(2, { type: "reconnecting" }, retry);
    expect(store.problems.map((problem) => problem.id)).toEqual([1, 2]);
    store.update(1, { type: "disconnected", reason: "test" }, retry);
    expect(store.problems.map((problem) => problem.reason)).toEqual([undefined, "test"]);
    store.update(1, { type: "connected" }, retry);
    store.update(2, { type: "closed" }, retry);
    expect(store.problems).toEqual([]);
  });
});
