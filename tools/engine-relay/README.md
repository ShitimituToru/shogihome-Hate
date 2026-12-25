# ShogiHome エンジン中継プログラム

Windows PC にある USI エンジンを、スマホの ShogiHome (Web 版 / Android アプリ) から使うための中継プログラムです。
エンジン本体と評価関数は PC に置いたままで、やり取りするのは指し手や読み筋などの文字だけです。

```
スマホの ShogiHome --(https/wss, Tailscale)--> Tailscale Serve --> 中継プログラム (127.0.0.1:8765) --> エンジン
```

## 安全のための制限

- 待ち受けは `127.0.0.1` だけです。同じ LAN の機器からも直接はつながりません。
- 合言葉と、アクセス元のページ (Origin) の両方が合わないと使えません。合言葉を 1 分に 10 回間違えると、しばらく接続を断ります。
- 起動できるのは `config.json` に書いたエンジンだけです。スマホから渡せるのは USI の決まったコマンドだけで、
  ファイルの場所を指定するオプション (評価関数や定跡のパスなど) は変えられません。
- 接続が切れるとエンジンを終了します (回線が黙って切れた場合は 30 秒ほどかかります)。

**合言葉と自分の接続先は、このリポジトリ (公開) に書かないでください。**

## 1. 導入 (PC)

1. Node.js を入れます。

   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```

2. PowerShell を開き直し、このフォルダ (`tools/engine-relay`) で次を実行します。管理者権限は要りません。

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\windows\install.ps1 -EnginePath "C:\path\to\engine.exe" -Threads 4 -HashMB 1024
   ```

   - `-EnginePath`: エンジンの exe。CPU に合ったもの (AVX2 版、ZEN1 版など) を選びます。
   - `-Threads` / `-HashMB`: 使うスレッド数と置換表のメモリ。省くとエンジンの既定値です。
   - `-EngineName`: アプリに出る名前。既定は `水匠10 (G10)` です。

   エンジンの起動まで確かめてから、ログオン時の自動起動を登録します。最後に表示される**合言葉**を控えてください。
   合言葉は次のコマンドでもう一度見られます。

   ```powershell
   node "$env:LOCALAPPDATA\ShogiHomeEngineRelay\app\relay.mjs" token
   ```

3. PC がスリープすると使えません。使う間はスリープしない設定にします。自動起動は、再起動の後に
   Windows へサインインした時点で働きます。

## 2. 外からつなぐ (Tailscale)

1. PC とスマホの両方に [Tailscale](https://tailscale.com/download) を入れ、同じアカウントでログインします。
2. PC で次を実行します。初回は、HTTPS を有効にするためのページが案内されることがあります。

   ```powershell
   tailscale serve --bg --https=443 http://127.0.0.1:8765
   tailscale serve status
   ```

   表示された `https://<PC の名前>.<tailnet の名前>.ts.net` が接続先です。
   自分の Tailscale につながった機器からだけ使えます。**インターネット全体に公開する `tailscale funnel` は使わないでください。**

3. スマホの Tailscale をオンにして、Chrome で接続先を開きます。`ShogiHome engine relay` と出れば届いています
   (エラー 426 の扱いですが、これで正常です)。

## 3. アプリの設定 (スマホ)

1. ShogiHome のメニューから「遠隔エンジン」を開き、接続先と合言葉を入れて「接続して保存」を押します。
2. Chrome が**ローカルネットワークへのアクセス**の許可を尋ねたら「許可」を選びます。Tailscale の宛先は
   Chrome ではローカルネットワークとして扱われるため、許可しないとつながりません。
3. 「対局」や「検討」のエンジンに `水匠10 (G10)` が出ます。

対局中に回線が切れると自動でつなぎ直し、考えていた局面から再開します。つながらないときは画面の上に
「再接続」ボタンが出ます。「対局を中断」すれば、そこまでの棋譜は保存できます。

## 日常の操作

| したいこと           | コマンド (このフォルダで実行)                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| 止める               | `powershell -ExecutionPolicy Bypass -File .\windows\stop.ps1`                                    |
| もう一度動かす       | `powershell -ExecutionPolicy Bypass -File .\windows\start.ps1`                                   |
| 更新する             | 新しいこのフォルダで `install.ps1` を引数なしで実行 (設定と合言葉は残る)                         |
| 全て削除する         | `powershell -ExecutionPolicy Bypass -File .\windows\uninstall.ps1` (エンジン本体は残る)          |
| 外からの経路を閉じる | `tailscale serve --https=443 off`                                                                |
| 設定を変える         | `%LOCALAPPDATA%\ShogiHomeEngineRelay\config.json` を編集し、`stop.ps1` と `start.ps1` を順に実行 |

ログは `%LOCALAPPDATA%\ShogiHomeEngineRelay\relay.log` です。指し手と合言葉は記録しません。

## 設定ファイル

```json
{
  "port": 8765,
  "token": "自動で作られた合言葉",
  "allowedOrigins": ["https://shitimitutoru.github.io"],
  "maxSessions": 1,
  "engines": [
    {
      "id": "suisho10",
      "name": "水匠10 (G10)",
      "path": "C:\\path\\to\\engine.exe",
      "options": { "Threads": 4, "USI_Hash": 1024 }
    }
  ]
}
```

- `options` に書いた値は固定され、アプリからは変えられません。
- `maxSessions` は同時に動かすエンジンの数です。上限を超えると、古い接続を切って新しい接続を優先します。
- 合言葉を変えるときは `token` を 32 文字以上の別の文字列に書き換え、アプリでも入力し直します。

## Tailscale の代わりに Cloudflare Tunnel を使う場合

アプリは接続先の URL だけに依存しているので、`cloudflared` で `http://127.0.0.1:8765` を公開したホスト名を接続先に
入れれば同じように使えます。ただしこの場合はインターネット全体から届くため、守りは合言葉だけになります。
Cloudflare Access のログイン画面を挟むと、アプリからは接続できません。
