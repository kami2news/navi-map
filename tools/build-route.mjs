// 見本の経路の近く（30 m 以内）にある信号・踏切・交差点名・目印だけを取り出す（運転用の地図は経路沿いしか出さない。要件 A1）
import fs from 'node:fs';
import { VectorTile } from '@mapbox/vector-tile';
import * as PbfNs from 'pbf';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';
const Pbf = PbfNs.PbfReader ?? PbfNs.default;
const routes = JSON.parse(fs.readFileSync('data/routes.json'));
const signs = fs.readFileSync('build/signs.geojsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const names = fs.readFileSync('build/names.geojsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.properties.num).flatMap((x) => (x.geometry.type === 'LineString' ? [x.geometry.coordinates] : x.geometry.coordinates).map((c) => ({ c, num: x.properties.num, kind: x.properties.kind })));
const db = new DatabaseSync('build/base.mbtiles'), pois = [];
for (const r of db.prepare('select * from tiles where zoom_level=15').iterate()) {
  const y = 2 ** 15 - 1 - r.tile_row, L = new VectorTile(new Pbf(new Uint8Array(zlib.gunzipSync(r.tile_data)))).layers.pois;
  for (let i = 0; L && i < L.length; i++) { const f = L.feature(i); if (['convenience', 'fuel'].includes(f.properties.kind)) pois.push({ ...f.toGeoJSON(r.tile_column, y, 15) }); }
}
const out = {};
for (const [id, r] of Object.entries(routes)) {
  const K = Math.cos(r.line[0][1] * Math.PI / 180) * 111320, M = 110950;
  const near = ([x, y], m) => { for (let i = 1; i < r.line.length; i++) { const [a, b] = [r.line[i - 1], r.line[i]], dx = (b[0] - a[0]) * K, dy = (b[1] - a[1]) * M, px = (x - a[0]) * K, py = (y - a[1]) * M; const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(px - t * dx, py - t * dy) < m) return true; } return false; };
  const hw = id === 'shutoko';
  const f = [{ type: 'Feature', properties: { kind: 'route' }, geometry: { type: 'LineString', coordinates: r.line } }];
  // 目印の店は、曲がる所（45 度以上）の近くだけ
  const turns = r.line.filter((p, i) => { if (!i || i === r.line.length - 1) return false; const A = Math.atan2((p[1] - r.line[i - 1][1]) * M, (p[0] - r.line[i - 1][0]) * K), B = Math.atan2((r.line[i + 1][1] - p[1]) * M, (r.line[i + 1][0] - p[0]) * K), e = Math.abs(A - B) % (2 * Math.PI); return Math.min(e, 2 * Math.PI - e) > 0.78; });
  if (!hw) {
    // 1 つの交差点に信号が何本もあるので、30 m 以内は 1 つにまとめ、交差点名があればそれに付ける
    const got = [];
    for (const kind of ['isec', 'signal', 'crossing']) for (const s of signs) {
      if (s.properties.kind !== kind || !near(s.geometry.coordinates, 18)) continue;
      const [x, y] = s.geometry.coordinates, o = got.find((g) => Math.hypot((g.x - x) * K, (g.y - y) * M) < 35);
      if (o) { if (kind === 'signal' && o.kind === 'isec') o.kind = 'signal'; continue; }
      got.push({ x, y, kind, name: s.properties.name });
    }
    for (const g of got) f.push({ type: 'Feature', properties: { kind: g.kind, ...(g.name ? { name: g.name } : {}) }, geometry: { type: 'Point', coordinates: [g.x, g.y] } });
    let last = [];
    for (const p of pois) { const c = p.geometry.coordinates; if (!near(c, 45) || !turns.some((q) => Math.hypot((q[0] - c[0]) * K, (q[1] - c[1]) * M) < 60) || last.some((q) => Math.hypot((q[0] - c[0]) * K, (q[1] - c[1]) * M) < 150)) continue; last.push(c); f.push({ type: 'Feature', properties: { kind: p.properties.kind === 'fuel' ? 'fuel' : 'store' }, geometry: { type: 'Point', coordinates: c } }); }
  }
  // 走っている道の番号を 280 m おきに（同じ向きの道の番号だけ。交差する道の番号は拾わない）
  const marks = f.filter((x) => ['signal', 'isec', 'crossing'].includes(x.properties.kind)).map((x) => x.geometry.coordinates), free = (p) => !marks.some((q) => Math.hypot((q[0] - p[0]) * K, (q[1] - p[1]) * M) < 60);
  let since = 200, n = 0;
  for (let i = 1; i < r.line.length; i++) {
    const [a, b] = [r.line[i - 1], r.line[i]], dx = (b[0] - a[0]) * K, dy = (b[1] - a[1]) * M, len = Math.hypot(dx, dy);
    for (let s = 0; s < len; s += 20) {
      since += Math.min(20, len - s); if (since < 280) continue;
      const p = [a[0] + (b[0] - a[0]) * s / len, a[1] + (b[1] - a[1]) * s / len]; if (!free(p)) continue; let best = null, bd = 14;
      for (const n of names) for (let j = 1; j < n.c.length; j++) {
        const [u, v] = [n.c[j - 1], n.c[j]], ex = (v[0] - u[0]) * K, ey = (v[1] - u[1]) * M, el = Math.hypot(ex, ey), px = (p[0] - u[0]) * K, py = (p[1] - u[1]) * M;
        if (Math.abs(px) > 3000 || Math.abs(py) > 3000 || !el || Math.abs(ex * dx + ey * dy) / (el * len) < 0.94) continue;
        const t = Math.max(0, Math.min(1, (px * ex + py * ey) / (el * el))), d = Math.hypot(px - t * ex, py - t * ey); if (d < bd) { bd = d; best = n; }
      }
      if (best) { since = 0; f.push({ type: 'Feature', properties: { kind: 'ref', type: best.kind, num: best.num, far: n++ % 4 === 0 }, geometry: { type: 'Point', coordinates: p } }); }
    }
  }
  out[id] = { km: r.km, ids: r.ids, data: { type: 'FeatureCollection', features: f } };
}
fs.writeFileSync('data/routes-map.json', JSON.stringify(out));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.data.features.length])));
