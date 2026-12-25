// USI のやり取りを覚えておき、つなぎ直した先の新しいエンジンを同じ状態まで進める。
//
// 接続が切れると中継側はエンジンを終わらせるため、再接続のたびにエンジンは初期状態に戻る。
// 上位の USI セッション (wasm-engine/session.ts) からは、切断が無かったように見せる。

enum Phase {
  // 接続していない。送信は記録だけして、つながった後にまとめて反映する。
  OFFLINE,
  // usi を送って usiok を待っている。
  WAITING_FOR_USIOK,
  // 再接続後に isready を送って readyok を待っている。
  WAITING_FOR_READYOK,
  ONLINE,
}

type Search = {
  position: string;
  go: string;
  stop: boolean;
};

function optionNameOf(line: string): string | undefined {
  return /^setoption name (.+?) value /.exec(line)?.[1];
}

export class USIReplayer {
  private phase = Phase.OFFLINE;
  private usiSent = false;
  private usiOkReceived = false;
  private readySent = false;
  private readyOkReceived = false;
  private options = new Map<string, string>();
  private position = "";
  // 応答 (bestmove / checkmate) を待っている探索。
  private search?: Search;

  constructor(
    private output: (line: string) => void,
    private forward: (line: string) => void,
  ) {}

  /** 新しいエンジンにつながった。 */
  online(): void {
    this.phase = Phase.ONLINE;
    if (this.usiSent) {
      this.phase = Phase.WAITING_FOR_USIOK;
      this.output("usi");
    }
  }

  offline(): void {
    this.phase = Phase.OFFLINE;
  }

  /** 上位からエンジンへの 1 行。 */
  send(line: string): void {
    this.record(line);
    switch (this.phase) {
      case Phase.ONLINE:
        this.output(line);
        break;
      case Phase.WAITING_FOR_READYOK:
        // オプションは isready の前に送り終えているので、後から届いた分はここで送る。
        // それ以外は readyok の後に記録から送られる。
        if (line.startsWith("setoption ")) {
          this.output(line);
        }
        break;
    }
    if (line === "usi" && this.phase === Phase.ONLINE) {
      this.phase = Phase.WAITING_FOR_USIOK;
    }
  }

  private record(line: string): void {
    if (line === "usi") {
      this.usiSent = true;
    } else if (line === "isready") {
      this.readySent = true;
      this.readyOkReceived = false;
      this.search = undefined;
    } else if (line.startsWith("setoption ")) {
      const name = optionNameOf(line);
      // 値の無いもの (ボタン) は一度きりの操作なので再現しない。
      if (name) {
        this.options.set(name, line);
      }
    } else if (line.startsWith("position ")) {
      this.position = line;
    } else if (line.startsWith("go")) {
      this.search = { position: this.position, go: line, stop: false };
    } else if (line === "ponderhit" && this.search) {
      this.search.go = this.search.go.replace(/^go ponder\b/, "go");
    } else if (line === "stop" && this.search) {
      this.search.stop = true;
    } else if (line.startsWith("gameover")) {
      this.search = undefined;
    }
  }

  /** エンジンからの 1 行。 */
  receive(line: string): void {
    switch (this.phase) {
      case Phase.OFFLINE:
        return;
      case Phase.WAITING_FOR_USIOK:
        if (line === "usiok") {
          this.onUSIOk();
        } else if (!this.usiOkReceived) {
          this.forward(line);
        }
        return;
      case Phase.WAITING_FOR_READYOK:
        if (line === "readyok") {
          this.onReadyOk();
        }
        return;
    }
    if (line === "readyok") {
      this.readyOkReceived = true;
    } else if (line.startsWith("bestmove ") || line.startsWith("checkmate ")) {
      this.search = undefined;
    }
    this.forward(line);
  }

  private onUSIOk(): void {
    this.phase = Phase.ONLINE;
    if (!this.usiOkReceived) {
      this.usiOkReceived = true;
      this.forward("usiok");
      return;
    }
    for (const line of this.options.values()) {
      this.output(line);
    }
    if (this.readySent) {
      this.phase = Phase.WAITING_FOR_READYOK;
      this.output("isready");
    }
  }

  private onReadyOk(): void {
    this.phase = Phase.ONLINE;
    if (!this.readyOkReceived) {
      this.readyOkReceived = true;
      this.forward("readyok");
      return;
    }
    this.output("usinewgame");
    if (this.search) {
      this.output(this.search.position);
      this.output(this.search.go);
      if (this.search.stop) {
        this.output("stop");
      }
    }
  }
}
