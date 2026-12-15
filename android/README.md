# Android (TWA)

GitHub Pages で公開した Web 版 (`docs/webapp/`) を Chrome の Trusted Web Activity で開く Android アプリ。
自分用。配布はしない。

- 開く URL: https://shitimitutoru.github.io/shogihome-Hate/webapp/
- パッケージ名: `io.github.shitimitutoru.shogihome`
- ビルド: `.github/workflows/android-twa.yml` (GitHub Actions)。成果物 `shogihome-twa-apk` が APK。Gradle は `gradle/wrapper/gradle-wrapper.properties` の版を公式から取ってくる (wrapper の jar は置いていない)。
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
