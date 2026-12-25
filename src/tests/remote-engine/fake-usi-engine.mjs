/* eslint-disable no-console */
// 遠隔エンジンのテスト用 USI エンジン。受け取った行を第 1 引数のファイルに記録する。
import fs from "node:fs";
import { createInterface } from "node:readline";

const [logFile] = process.argv.slice(2);
const log = (line) => logFile && fs.appendFileSync(logFile, `${line}\n`);
log("[start]");

let moves = 0;
createInterface({ input: process.stdin })
  .on("line", (line) => {
    log(line);
    if (line === "usi") {
      console.log("id name FakeEngine");
      console.log("id author test");
      console.log("option name Threads type spin default 1 min 1 max 64");
      console.log("option name MultiPV type spin default 1 min 1 max 10");
      console.log("option name EvalDir type string default eval");
      console.log("usiok");
    } else if (line === "isready") {
      console.log("readyok");
    } else if (line.startsWith("position ")) {
      moves = (line.split(" moves ")[1] || "").split(" ").filter((move) => move).length;
    } else if (line === "go infinite" || line.startsWith("go ponder")) {
      console.log("info depth 1 score cp 42 pv 7g7f");
    } else if (line === "go btime 1 wtime 1 byoyomi 666") {
      process.exit(3);
    } else if (line.startsWith("go ")) {
      console.log("info depth 1 score cp 42 pv 3c3d");
      setTimeout(() => console.log(`bestmove ${moves % 2 ? "3c3d" : "7g7f"}`), 300);
    } else if (line === "stop") {
      console.log("bestmove 7g7f");
    } else if (line === "quit") {
      process.exit(0);
    }
  })
  .on("close", () => {
    log("[eof]");
    process.exit(0);
  });
