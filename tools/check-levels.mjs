// 道の上下の検査（要件 B5）: 節でつながらずに交わる 2 本の線は、上下が違うはず。同じ階層のままの所を数える
// 使い方: node tools/check-levels.mjs <build/part/roads-*.geojsonl …>
import fs from 'node:fs';
import readline from 'node:readline';
const KX = 90500, KY = 110950, CELL = 0.0015, L = [], grid = new Map();
for (const f of process.argv.slice(2)) for await (const t of readline.createInterface({ input: fs.createReadStream(f) })) {
  if (!t.includes('"id":')) continue;
  const o = JSON.parse(t), p = o.properties, n = L.push({ c: p.cls, lv: p.lv ?? 0, tn: p.tn ?? 0, rp: p.rp, g: o.geometry.coordinates }) - 1, g = o.geometry.coordinates;
  // 高速どうしと、階層のある線だけを調べる
  if (p.cls !== 'highway' && !p.lv) continue;
  for (let i = 1; i < g.length; i++) { const [x0, x1] = [Math.min(g[i][0], g[i - 1][0]), Math.max(g[i][0], g[i - 1][0])].map((v) => Math.floor(v / CELL)), [y0, y1] = [Math.min(g[i][1], g[i - 1][1]), Math.max(g[i][1], g[i - 1][1])].map((v) => Math.floor(v / CELL)); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 1e6 + y; (grid.get(k) ?? grid.set(k, []).get(k)).push([n, i]); } }
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1], ends = (g) => [g[0], g[g.length - 1]];
const out = {}, bad = [], seen = new Set();
L.forEach((a, n) => { for (let i = 1; i < a.g.length; i++) {
  const [p, q] = [a.g[i - 1], a.g[i]], cells = new Set(); const [x0, x1] = [Math.min(p[0], q[0]), Math.max(p[0], q[0])].map((v) => Math.floor(v / CELL)), [y0, y1] = [Math.min(p[1], q[1]), Math.max(p[1], q[1])].map((v) => Math.floor(v / CELL));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (const [m, j] of grid.get(x * 1e6 + y) ?? []) {
    if (m === n || cells.has(m * 1000 + j)) continue; cells.add(m * 1000 + j);
    const b = L[m], [r, s] = [b.g[j - 1], b.g[j]], d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]); if (!d) continue;
    const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
    if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) continue;
    if (ends(a.g).some((v) => ends(b.g).some((w) => same(v, w)))) continue;
    const k = Math.min(n, m) + '-' + Math.max(n, m); if (seen.has(k)) continue; seen.add(k);
    const kind = a.c === 'highway' && b.c === 'highway' ? '高速どうし' : a.c === 'highway' || b.c === 'highway' ? '高速と一般道' : '一般道どうし', ok = a.lv !== b.lv;
    (out[kind] ??= { 交わり: 0, 同じ階層: 0 }).交わり++; if (!ok) { out[kind].同じ階層++; bad.push([kind, a.c, b.c, a.lv, b.lv, a.tn, b.tn, +(p[0] + t * (q[0] - p[0])).toFixed(5), +(p[1] + t * (q[1] - p[1])).toFixed(5)]); }
  }
} });
for (const [k, v] of Object.entries(out)) console.log(k, v, `${(100 - v.同じ階層 / v.交わり * 100).toFixed(2)}% で上下が決まる`);
fs.writeFileSync('build/levels-bad.json', JSON.stringify(bad));
for (const k of Object.keys(out)) console.log(k, bad.filter((b) => b[0] === k).slice(0, 8).map((b) => b.slice(1).join(' ')));
// 止める条件: 高速どうしは 98%、一般道どうしは 98%、高速と一般道は 90% を下回ったら誤りとする（残りの多くは、高速ができる前の古い道の線）
const LOW = { 高速どうし: 98, 一般道どうし: 98, 高速と一般道: 90 }; for (const [k, v] of Object.entries(out)) if (100 - v.同じ階層 / v.交わり * 100 < LOW[k]) { console.log('NG', k); process.exitCode = 1; }
