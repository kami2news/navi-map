# navi-map（ナビ開発の専用マップ）

「走りやすさナビ」（[best-drivable-route](https://github.com/kami2news/best-drivable-route)）のための地図。経路計算と同じ道路データから作り、「計画用」と「運転用」の 2 枚を持つ。いまは **3 地点の見本**（M1）。

- 見本: https://kami2news.github.io/navi-map/
- 目が疲れないための決まり: [docs/eye-comfort.md](docs/eye-comfort.md)

表示は見本です。実際の運転では現地の標識に従ってください。

## 中身

| 場所 | 中身 |
|---|---|
| `style/` | 色と太さ（`tokens.mjs`）と、地図のスタイル（`style.mjs`） |
| `data/` | 層ごとの PMTiles（背景・道路・道路名・規制と信号）と、見本の経路 |
| `assets/` | 書体（BIZ UDPGothic から作ったグリフ）と記号 |
| `tools/` | 作る・検査する道具 |
| `web/` | 見本のページの元と、描画の部品（MapLibre GL JS・PMTiles） |

## 作り直し方

1. `best-drivable-route` を隣に置き、`npm i`、`pip install tippecanoe scipy fonttools pillow playwright`
2. 背景を切り出す: `go-pmtiles extract https://build.protomaps.com/<日付>.pmtiles build/bg-<場所>.pmtiles --bbox=...`
3. `node tools/build-roads.mjs ../best-drivable-route` → `sh tools/build-tiles.sh` → `node tools/build-route.mjs`
4. 書体と記号: `python3 tools/build-glyphs.py`（`src/` に BIZ UDPGothic の TTF が要る）、`python3 tools/build-sprite.py`
5. 検査: `node tools/check.mjs`、`node tools/serve.mjs` を動かして `python3 tools/shots.py`

## まだできていないこと

- 範囲は 3 地点の周り（それぞれ約 15 × 12 km）だけ
- 高架が何層にも重なる所は「橋・地上・トンネル」の 3 段でしか分けていない
- 見本の経路は簡単な計算で出したもので、ナビの経路とは違う

## 出典と条件

- 背景・施設・駅・信号・交差点名・道路名: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）。背景は [Protomaps](https://protomaps.com/) の公開データから切り出した
- 道路の線と幅: 国土地理院のデータを加工して作成
- 規制: JARTIC 交通規制情報
- `data/` は ODbL 1.0 で公開する
- 書体: BIZ UDPGothic（SIL Open Font License 1.1）。描画: MapLibre GL JS（BSD-3-Clause）、PMTiles（BSD-3-Clause）
- そのほかのコードと絵のライセンスは未定
