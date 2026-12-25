import { USIReplayer } from "@/renderer/remote-engine/replay.js";

function setup() {
  const output: string[] = [];
  const forwarded: string[] = [];
  const replayer = new USIReplayer(
    (line) => output.push(line),
    (line) => forwarded.push(line),
  );
  return {
    replayer,
    // 前回の呼び出し以降の入出力を取り出す。
    takeOutput: () => output.splice(0),
    takeForwarded: () => forwarded.splice(0),
  };
}

function setupReady() {
  const env = setup();
  const { replayer } = env;
  replayer.send("usi");
  replayer.online();
  replayer.receive("id name test");
  replayer.receive("usiok");
  replayer.send("setoption name MultiPV value 1");
  replayer.send("setoption name MultiPV value 3");
  replayer.send("isready");
  replayer.receive("readyok");
  replayer.send("usinewgame");
  expect(env.takeOutput()).toEqual([
    "usi",
    "setoption name MultiPV value 1",
    "setoption name MultiPV value 3",
    "isready",
    "usinewgame",
  ]);
  expect(env.takeForwarded()).toEqual(["id name test", "usiok", "readyok"]);
  return env;
}

function reconnect({ replayer }: ReturnType<typeof setup>) {
  replayer.online();
  replayer.receive("id name test");
  replayer.receive("usiok");
  replayer.receive("readyok");
}

const REPLAYED = ["usi", "setoption name MultiPV value 3", "isready", "usinewgame"];

describe("remote-engine/replay", () => {
  it("resumes the search without exposing the handshake", () => {
    const env = setupReady();
    env.replayer.send("position startpos");
    env.replayer.send("go btime 0 wtime 0 byoyomi 1000");
    env.takeOutput();
    env.replayer.offline();
    reconnect(env);
    expect(env.takeOutput()).toEqual([
      ...REPLAYED,
      "position startpos",
      "go btime 0 wtime 0 byoyomi 1000",
    ]);
    expect(env.takeForwarded()).toEqual([]);
    env.replayer.receive("bestmove 7g7f");
    expect(env.takeForwarded()).toEqual(["bestmove 7g7f"]);
  });

  it("does not repeat a finished search", () => {
    const env = setupReady();
    env.replayer.send("position startpos");
    env.replayer.send("go infinite");
    env.replayer.receive("bestmove 7g7f");
    env.takeOutput();
    env.replayer.offline();
    reconnect(env);
    expect(env.takeOutput()).toEqual(REPLAYED);
  });

  it("applies commands sent while offline", () => {
    const env = setupReady();
    env.replayer.send("position startpos");
    env.replayer.send("go infinite");
    env.takeOutput();
    env.replayer.offline();
    env.replayer.send("stop");
    expect(env.takeOutput()).toEqual([]);
    reconnect(env);
    expect(env.takeOutput()).toEqual([...REPLAYED, "position startpos", "go infinite", "stop"]);
  });

  it("restarts a hit ponder as a normal search", () => {
    const env = setupReady();
    env.replayer.send("position startpos moves 7g7f");
    env.replayer.send("go ponder btime 0 wtime 0 byoyomi 1000");
    env.replayer.send("ponderhit");
    env.takeOutput();
    env.replayer.offline();
    reconnect(env);
    expect(env.takeOutput().slice(-2)).toEqual([
      "position startpos moves 7g7f",
      "go btime 0 wtime 0 byoyomi 1000",
    ]);
  });

  it("forwards readyok which was not received before the disconnection", () => {
    const env = setupReady();
    env.replayer.send("gameover win");
    env.replayer.send("isready");
    env.takeOutput();
    env.replayer.offline();
    reconnect(env);
    expect(env.takeOutput()).toEqual(["usi", "setoption name MultiPV value 3", "isready"]);
    expect(env.takeForwarded()).toEqual(["readyok"]);
  });
});
