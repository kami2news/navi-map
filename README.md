# navi-map（ナビ開発の専用マップ）

「走りやすさナビ」（[best-drivable-route](https://github.com/kami2news/best-drivable-route)）のための地図。経路計算と同じ道路データから作り、「計画用」と「運転用」の 2 枚を持つ。範囲は**関東の 1 都 6 県**（M3）。

- 地図: https://kami2news.github.io/navi-map/
- 目が疲れないための決まり: [docs/eye-comfort.md](docs/eye-comfort.md)

表示は試作です。実際の運転では現地の標識に従ってください。

## 中身

| 場所 | 中身 |
|---|---|
| `style/` | 色と太さ（`tokens.mjs`）と、地図のスタイル（`style.mjs`） |
| `data/` | 見本の経路。地図の本体（`base`・`roads`・`labels` の PMTiles、合わせて約 260 MB）は、4 MB ずつに分けて（`tools/split.mjs`、読む側は `web/parts.mjs`）GitHub Actions が作って公開する。リポジトリには入れない |
| `assets/` | 書体（BIZ UDPGothic から作ったグリフ）と記号 |
| `tools/` | 作る・検査する道具 |
| `web/` | 見本のページの元と、描画の部品（MapLibre GL JS・PMTiles） |

## 作り直し方

`.github/workflows/build.yml` が、素材の取得から検査、公開までを 1 回で行う。毎月 1 日と、見た目や道具を変えたときに動く。手元で作るときも同じ順番でよい。

1. `best-drivable-route` を隣に置き、`npm ci`、`pip install osmium tippecanoe numpy pillow playwright`、go-pmtiles を入れる
2. 素材: OpenStreetMap の関東（`kanto-latest.osm.pbf`）と、Protomaps の公開ファイルから切り出した関東（`build/bg-kanto.pmtiles`、縮尺 14 まで）
3. `tools/osm-levels.py`（橋・高架の階層）→ `tools/osm-points.py`（駅と施設）→ `tools/build-roads.mjs`（道路・道路名・規制）→ `tools/build-tiles.sh`（最後に、配る形に分ける）
4. 検査: `check-ids.py`（番号の重なり）、`check-levels.mjs`（上下）、`check-stations.mjs`（駅名）、`check.mjs`（配色）、`regress.py`（120 枚の画面）、`weight.py`（1 画面の重さ）
5. 書体と記号: `python3 tools/build-glyphs.py`（`src/` に BIZ UDPGothic の TTF が要る）、`python3 tools/build-sprite.py`

## データの形（M2）

| 層 | 項目 |
|---|---|
| `roads` | `cls` 格（highway・national・pref・wide・normal・narrow）、`w` 幅（m）、`lv` 階層（−3〜5、地上は省く）、`tn` トンネル、`ow` 一方通行、`rp` 連絡路、`cl` 通行止め。縮尺 13 からは区間ごとで、番号（feature id）は `style/road-no.mjs` の式で経路計算の区間 ID から出せる。12 までは、つないだ線（番号なし） |
| `names` | 道路名 `name`、番号 `num`、番号の種類 `kind` |
| `signs` | 信号・一時停止・踏切・交差点名・速度 |
| `points` | 駅と、運転に関わる施設 |

階層は OpenStreetMap の `layer`。印のない橋は 1、トンネルは −1 とする。

## まだできていないこと

- 高速と一般道が交わる所の約 6% で、上下が決まらない（格の高い道を上に描く）。一部は、高速ができる前の古い道の線が残っている所（best-drivable-route の DEC-047 で 159 区間を外した）
- 見本の経路は簡単な計算で出したもので、ナビの経路とは違う
- 道路の線は最大で約 50 cm 丸めている

## 出典と条件

- 背景・施設・駅・信号・交差点名・道路名・階層: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）。背景は [Protomaps](https://protomaps.com/) の公開データから切り出した
- 道路の線と幅: 国土地理院のデータを加工して作成
- 規制: JARTIC 交通規制情報
- `data/` は ODbL 1.0 で公開する
- 書体: BIZ UDPGothic（SIL Open Font License 1.1）。描画: MapLibre GL JS（BSD-3-Clause）、PMTiles（BSD-3-Clause）
- そのほかのコードと絵のライセンスは未定
