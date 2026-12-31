#!/bin/sh
# 層ごとに 1 つの PMTiles にする（道路だけの差し替えができるように分けておく。要件 D2）。縮尺は 14 まで、線の細かさは約 50 cm（-d12）
set -e
T="tippecanoe -q -f -P -Z7 -z14 -d12 -D12 --no-tile-size-limit --no-feature-limit -S2 --no-tiny-polygon-reduction"
mkdir -p data
$T -l roads -o data/roads.pmtiles build/part/roads-*.geojsonl
# 文字と記号（道路名・規制と信号・駅と施設）は 1 つのファイルに 3 つの層で入れる（ファイルごとの読み始めの通信を減らすため）
cat build/part/names-*.geojsonl > build/part/all-names.geojsonl; cat build/part/signs-*.geojsonl > build/part/all-signs.geojsonl
$T -r1 -L names:build/part/all-names.geojsonl -L signs:build/part/all-signs.geojsonl -L points:build/part/points.geojsonl -o data/labels.pmtiles
# 背景（build/bg-*.pmtiles は go-pmtiles extract で切り出しておく）
node --max-old-space-size=6000 tools/build-base.mjs
go-pmtiles convert build/base.mbtiles data/base.pmtiles
# 配る形（4 MB ずつ）に分ける
node tools/split.mjs
ls -l data
