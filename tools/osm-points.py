#!/usr/bin/env python3
"""駅と、運転に関わる施設を OpenStreetMap から取り出す（要件 B4）。背景の素材（Protomaps）は縮尺 14 で駅や店の一部を省くため。
使い方: python3 tools/osm-points.py <kanto.osm.pbf> → build/part/points.geojsonl"""
import collections, json, math, re, sys
import osmium

AMEN = {'fuel', 'charging_station', 'hospital', 'police', 'townhall', 'post_office', 'parking'}
SHOP = {'convenience', 'supermarket'}


def kind(t):
    if t.get('railway') in ('station', 'halt', 'tram_stop') and t.get('station') not in ('funicular', 'miniature') and 'disused' not in t.get('railway'):
        return 'station'
    a, s = t.get('amenity'), t.get('shop')
    if a == 'parking':
        return 'parking' if t.get('name') and t.get('access') not in ('private', 'no', 'customers') else None  # 名前のあるものだけ
    return a if a in AMEN else s if s in SHOP else None


out, st, n = open('build/part/points.geojsonl', 'w'), collections.defaultdict(list), collections.Counter()
for o in osmium.FileProcessor(sys.argv[1]).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.NODE | osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('railway', 'amenity', 'shop')):
    k = kind(o.tags)
    if not k:
        continue
    if o.is_node():
        x, y = o.location.lon, o.location.lat
    else:
        p = [(q.location.lon, q.location.lat) for q in o.nodes if q.location.valid()]
        if not p:
            continue
        x, y = (sum(v) / len(p) for v in zip(*p))
    name = o.tags.get('name', '')
    if k == 'station':
        if not name:
            continue
        name = name if name.endswith('駅') and not name.endswith('駅前') else name + '駅'
        # 同じ駅名が会社ごとに何度も出ないよう、500 m 以内は 1 つにする
        if any(math.hypot((a - x) * 90500, (b - y) * 110950) < 500 for a, b in st[name]):
            continue
        st[name].append((x, y))
    n[k] += 1
    out.write(json.dumps({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [round(x, 6), round(y, 6)]}, 'properties': {'kind': k, **({'name': name} if name else {})}, 'tippecanoe': {'minzoom': 11 if k == 'station' else 14}}, ensure_ascii=False, separators=(',', ':')) + '\n')
print(dict(n), '駅名', len(st), '種')
