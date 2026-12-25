import { reactive, UnwrapNestedRefs } from "vue";
import { RemoteEngineState } from "@/renderer/remote-engine/transport.js";

export type RemoteEngineProblem = {
  id: number;
  // 未定義なら自動で再接続している途中。
  reason?: string;
  retry: () => void;
};

// 使用中の遠隔エンジンのうち、接続が切れているもの。
export class RemoteEngineStore {
  private _problems: RemoteEngineProblem[] = [];

  get problems(): RemoteEngineProblem[] {
    return this._problems;
  }

  update(id: number, state: RemoteEngineState, retry: () => void): void {
    this._problems = this._problems.filter((problem) => problem.id !== id);
    switch (state.type) {
      case "reconnecting":
        this._problems.push({ id, retry });
        break;
      case "disconnected":
        this._problems.push({ id, retry, reason: state.reason });
        break;
    }
  }
}

export function createRemoteEngineStore(): UnwrapNestedRefs<RemoteEngineStore> {
  return reactive(new RemoteEngineStore());
}

let store: UnwrapNestedRefs<RemoteEngineStore>;

export function useRemoteEngineStore(): UnwrapNestedRefs<RemoteEngineStore> {
  if (!store) {
    store = createRemoteEngineStore();
  }
  return store;
}
