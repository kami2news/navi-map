"""道の番号の検査（要件 B1）: 全区間で番号が重ならないか。使い方: python3 tools/check-ids.py build/part/roads-*.geojsonl"""
import re, sys
n, seen, dup = 0, set(), 0
for f in sys.argv[1:]:
    for t in open(f):
        m = re.search(r'"id":(\d+)', t)
        if not m: continue
        n += 1; v = int(m[1]); dup += v in seen; seen.add(v)
print(f'{n} 区間、番号の重なり {dup}'); sys.exit(1 if dup else 0)
