#!/bin/sh
# 層ごとに 1 つの PMTiles にする（道路だけの差し替えができるように分けておく）
set -e
T="tippecanoe -q -f -Z7 -z15 -d12 -D12 --no-tile-size-limit --no-feature-limit -S2 --no-tiny-polygon-reduction"
$T -l roads -o data/roads.pmtiles build/roads.geojsonl
$T -l names -o data/names.pmtiles build/names.geojsonl
$T -r1 -l signs -o data/signs.pmtiles build/signs.geojsonl
# 背景（build/bg-*.pmtiles は go-pmtiles extract で切り出しておく）
node tools/build-base.mjs
go-pmtiles convert build/base.mbtiles data/base.pmtiles
