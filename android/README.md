# Android (TWA)

GitHub Pages で公開した Web 版 (`docs/webapp/`) を Chrome の Trusted Web Activity で開く Android アプリ。
自分用。配布はしない。

- 開く URL: https://shitimitutoru.github.io/shogihome-Hate/webapp/
- パッケージ名: `io.github.shitimitutoru.shogihome`
- ビルド: `.github/workflows/android-twa.yml` (GitHub Actions)。PR では成果物 `shogihome-twa-apk` に APK を残す。
  `android/` を変えて main に入れると、番号つきのリリース (`android-v0.1.N`) を作って APK を載せる。
  中身の Web 版を変えるだけなら APK の更新は要らない (アプリは毎回 Pages を開くため)。Gradle は `gradle/wrapper/gradle-wrapper.properties` の版を公式から取ってくる (wrapper の jar は置いていない)。
- 雛形: `@bubblewrap/core` 1.28.1 の TwaGenerator で生成。設定は `twa-manifest.json`。

エンジン (Sunfish4-Lite) はマルチスレッドの wasm で cross-origin isolation が要るため、
WebView ではなく Chrome で動かす TWA にしている。

## 署名

リポジトリの Secrets に `TWA_KEYSTORE_BASE64` と `TWA_KEYSTORE_PASSWORD` を入れる。
無い場合はデバッグ鍵で署名される (毎回変わるので上書きインストールできない)。

## アドレスバーを消すには (任意)

`https://shitimitutoru.github.io/.well-known/assetlinks.json` に署名鍵の SHA-256 を書いた
Digital Asset Links を置く (`ShitimituToru.github.io` リポジトリが要る)。
置かない場合も動くが、画面上部に URL バーが出る。

## インストールと更新 (GitHub リリース + Obtainium)

小説ビューアと同じ手順。このリポジトリは公開なので、トークンは無くても取れる。

1. Obtainium の「アプリを追加」で URL に `https://github.com/ShitimituToru/shogihome-Hate` を入れる
2. 「追加」を押すと最新のリリースを見つけるので「インストール」を押す
3. 以後は Obtainium が新しいリリースを知らせる。署名の鍵は固定なので上書き更新できる

うまく取れないときは、このリポジトリの Releases から APK をダウンロードして直接開く。
