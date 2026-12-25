// エンジンの子プロセス 1 つ分。USI の行の入出力と、受け付けるコマンドの制限を担う。
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";

// quit を送ってから強制終了するまでの猶予。
const QUIT_GRACE_MS = 2000;

const COMMANDS_WITHOUT_ARGS = ["usi", "isready", "usinewgame", "stop", "ponderhit", "quit"];
const COMMANDS_WITH_ARGS = ["position", "go", "gameover"];

// クライアントが変更できるオプションの型。
// string / filename はファイルの読み書き先 (評価関数、定跡、ログなど) を変えられるため、
// G10 側の config.json でだけ指定できる。
const CLIENT_OPTION_TYPES = ["check", "spin", "combo", "button"];

function parseSetOption(line) {
  const matched = /^setoption name (.+?)(?: value (.*))?$/.exec(line);
  return matched ? { name: matched[1] } : undefined;
}

function parseOptionDeclaration(line) {
  const matched = /^option name (.+?) type (\S+)/.exec(line);
  return matched ? { name: matched[1], type: matched[2] } : undefined;
}

export class EngineProcess {
  #child;
  #optionTypes = new Map();
  #definition;
  #exited = false;
  #killTimer;

  /** エンジンのプロセスが終わると解決する。 */
  closed;

  constructor(definition, { onLine, onExit, log }) {
    this.#definition = definition;
    this.log = log;
    this.#child = spawn(definition.path, definition.args, {
      // 評価関数を相対パスで読むエンジンのため、実行ファイルの場所で起動する。
      cwd: path.dirname(definition.path),
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      shell: false,
    });
    createInterface({ input: this.#child.stdout }).on("line", (line) => {
      const option = parseOptionDeclaration(line);
      if (option) {
        this.#optionTypes.set(option.name, option.type);
      }
      onLine(this.#applyFixedDefault(line, option));
    });
    // 終了したエンジンへの書き込みは EPIPE になる。終了は close で扱うため無視する。
    this.#child.stdin.on("error", () => {});
    this.closed = new Promise((resolve) => {
      const finish = (reason) => {
        if (this.#exited) {
          return;
        }
        this.#exited = true;
        clearTimeout(this.#killTimer);
        resolve();
        onExit(reason);
      };
      this.#child.on("error", (e) => finish(`起動に失敗しました (${e.code || e.message})`));
      this.#child.on("close", (code, signal) =>
        finish(`エンジンが終了しました (${signal || `code ${code}`})`),
      );
    });
  }

  // config.json で固定したスレッド数などが、アプリの画面にもそのまま出るようにする。
  // string / filename は PC のパスを含むことがあるため知らせない。
  #applyFixedDefault(line, option) {
    if (
      !option ||
      !["check", "spin"].includes(option.type) ||
      !Object.hasOwn(this.#definition.options, option.name)
    ) {
      return line;
    }
    return line.replace(/ default \S+/, ` default ${this.#definition.options[option.name]}`);
  }

  // クライアントから届いた 1 行を検査してエンジンへ渡す。受け付けない行は捨てて false を返す。
  receive(line) {
    // 改行を混ぜて検査をすり抜けるのを防ぐ。
    if (/[\r\n\0]/.test(line)) {
      return false;
    }
    if (line.startsWith("setoption ")) {
      const option = parseSetOption(line);
      if (
        !option ||
        !CLIENT_OPTION_TYPES.includes(this.#optionTypes.get(option.name)) ||
        Object.hasOwn(this.#definition.options, option.name)
      ) {
        return false;
      }
    } else if (
      !COMMANDS_WITHOUT_ARGS.includes(line) &&
      !COMMANDS_WITH_ARGS.includes(line.split(" ", 1)[0])
    ) {
      return false;
    }
    if (line === "isready") {
      // config.json で固定したオプションは、初期化の直前に必ず上書きする。
      for (const [name, value] of Object.entries(this.#definition.options)) {
        this.#write(`setoption name ${name} value ${value}`);
      }
    }
    this.#write(line);
    return true;
  }

  #write(line) {
    if (!this.#exited && this.#child.stdin.writable) {
      this.#child.stdin.write(`${line}\n`);
    }
  }

  // エンジンを終わらせる。応答しなければ強制終了する。
  close() {
    if (!this.#exited && !this.#killTimer) {
      this.#write("stop");
      this.#write("quit");
      this.#child.stdin.end();
      this.#killTimer = setTimeout(() => this.kill(), QUIT_GRACE_MS);
    }
    return this.closed;
  }

  kill() {
    if (this.#exited || !this.#child.pid) {
      return;
    }
    if (process.platform === "win32") {
      // エンジンが起動した子プロセスも残さない。
      spawnSync("taskkill", ["/PID", String(this.#child.pid), "/T", "/F"], { windowsHide: true });
    } else {
      this.#child.kill("SIGKILL");
    }
  }
}
