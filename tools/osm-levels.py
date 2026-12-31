#!/usr/bin/env python3
"""橋・トンネル・高架の階層（OpenStreetMap の layer）を取り出す。経路計算のデータは橋とトンネルの別しか持たないため（要件 B5）。
使い方: python3 tools/osm-levels.py <kanto.osm.pbf> → build/levels.jsonl（1 行に [車道の種別, 橋1/トンネル-1/なし0, 階層, [経度, 緯度, …]]）
階層のない橋は 1、トンネルは -1 とみなす（OpenStreetMap の決まり）"""
import json, re, sys
import osmium

ROAD = re.compile(r'^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|track|pedestrian|footway|cycleway|path)(_link)?$')  # 国土地理院では道路でも、OpenStreetMap では農道や歩道のことがある
n = 0
with open('build/levels.jsonl', 'w') as out:
    for w in osmium.FileProcessor(sys.argv[1]).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('highway')):
        t = w.tags
        if not ROAD.match(t.get('highway')):
            continue
        s = 1 if t.get('bridge', 'no') != 'no' else -1 if t.get('tunnel', 'no') != 'no' else 0
        try:
            lv = int(float(t.get('layer', '').split(';')[0]))
        except ValueError:
            lv = 0
        lv = lv or s
        if not s and not lv:
            continue
        p = [round(v, 6) for q in w.nodes if q.location.valid() for v in (q.location.lon, q.location.lat)]
        if len(p) >= 4:
            out.write(json.dumps([t.get('highway'), s, lv, p], separators=(',', ':')) + '\n'); n += 1
print(n, '本')
