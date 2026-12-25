# shogihome-Hate の配布物 (水匠5 入り)

このフォーク (shogihome-Hate) の Web 版は、本家の組み込みエンジン (Sunfish4-Lite) に加えて
**やねうら王 + 水匠5 (WebAssembly 版)** を組み込んで GitHub Pages から配る。

## 置き場所

```
distribution/
├── profile.json                      ビルドプロファイル (specs/build-profile.md)
└── engines/yaneuraou-suisho5/        エンジンの成果物
    ├── engine.json                   上流のウェブ版のものから assetBaseURL を外し、レベルを足したもの
    ├── yaneuraou.halfkp.{js,worker.js,wasm}
    ├── LICENSE.txt                   GPL-3.0 全文
    └── package.json                  {"type": "commonjs"}。適合性テストを Node で走らせるため
```

本家の `public/engines/` に置かないのは、GPL のエンジンを本家の MIT の配布物と分けておくためと、
`public/engines/` の成果物のサイズ上限 (8MB、適合性テスト) を超えるため (wasm が約 59MB)。

## ビルド

- wasm: `.github/workflows/build-yaneuraou-wasm.yml` が sunfish-shogi/YaneuraOu の固定コミットから
  ビルドして、push されたブランチに commit する (ワークフローを変更して push すると走る)。
  上流の配信元 (assets.shogihome.com) は CORS で利用先が制限されているため、自前でビルドして置く。
- Web 版: `npm run build:hate` (プロファイルを渡した `npm run build`)。出力の `docs/webapp/` を commit する。
- 適合性テスト: `SHOGIHOME_BUILD_PROFILE=distribution/profile.json npx vitest run src/tests/engines/`
  (CI の test.yml でも走る)。

## 遠隔エンジン

PC に置いたままのエンジンを使う「遠隔エンジン」([remote-engine.md](./remote-engine.md)) を有効にしている。
**支援者向けなど再配布できないエンジンは、本体も評価関数もこのリポジトリ・Pages・Releases に置かない。**

## ライセンス

GPL-3.0 のエンジンを組み込むため、配布物全体が GPL-3.0 の条件に従う。プロファイルの
`license.distribution` でライセンス表示に「shogihome-Hate (GPLv3)」とソースの入手先を出し、
エンジンの `licenses[].source` でやねうら王のビルドに使ったソースを示す。
