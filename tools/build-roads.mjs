// 経路計算と同じ道路網（best-drivable-route の区画）から、地図の「道路」「規制・信号」「道路名」の層を作る
// 使い方: node tools/build-roads.mjs <best-drivable-route の場所>  → build/*.geojsonl と data/routes.json
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const NAVI = path.resolve(process.argv[2] ?? '../best-drivable-route');
const imp = (p) => import(pathToFileURL(path.join(NAVI, p)).href);
const { fetchMapChunk, toLonLat } = await imp('app/loader.js');
const { displayWidthM, featuresOf } = await imp('app/mapdetail.js');
const base = pathToFileURL(NAVI + '/').href;
const fetchFn = async (u) => { try { return new Response(fs.readFileSync(new URL(u))); } catch { return new Response(null, { status: 404 }); } };
const spots = JSON.parse(fs.readFileSync('spots.json'));
const dir = path.join(NAVI, 'data/regions/shutoken');
const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json')));
const have = new Set(idx.chunks);
const HALF = [0.085, 0.055]; // 見本の範囲（中心から東西・南北、度）
const tile = (lon, lat, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; };
fs.mkdirSync('build', { recursive: true });
const out = Object.fromEntries(['roads', 'names', 'signs'].map((k) => [k, fs.createWriteStream(`build/${k}.geojsonl`)]));
/** 道の番号: 経路計算の区間 ID（文字列）を 48 ビットの整数にする。文字列のままだとタイルが重くなるため。同じ ID からはいつも同じ番号になる */
import { createHash } from 'node:crypto';
const taken = new Map();
export const roadNo = (id) => { const n = createHash('sha256').update(id).digest().readUIntBE(0, 6); if ((taken.get(n) ?? id) !== id) throw new Error(`番号が重なった: ${id}`); taken.set(n, id); return n; };
const put = (k, geometry, properties, minzoom, no) => out[k].write(JSON.stringify({ type: 'Feature', ...(no ? { id: no } : {}), geometry, properties, tippecanoe: { minzoom } }) + '\n');

/** 道の格。高速・国道・県道は種別から、市道は広さから決める（広い: 11 m 以上か 3 車線以上、ふつう: すれ違える 5.5 m 以上、狭い: それ未満） */
const clsOf = (l, w) => l.roadClass === 'expressway' || l.roadClass === 'motorway' ? 'highway' : l.roadClass === 'national' ? 'national' : l.roadClass === 'prefectural' ? 'pref'
  : w >= 11 || (l.laneCount ?? 0) >= 3 ? 'wide' : w >= 5.5 ? 'normal' : 'narrow';
const CITY = ['narrow', 'normal', 'wide'];
const MINZ = { highway: 7, national: 7, pref: 9, wide: 11, normal: 12, narrow: 14 };
/** 同じ道の途中で格が変わらないようにする: まっすぐ続く区間を 1 本とみなし、150 m に満たない短い変化は長い側にそろえる */
function smooth(links, geom) {
  const at = new Map(), dir = (g, end) => { const [p, q] = end ? [g[g.length - 1], g[g.length - 2]] : [g[0], g[1]]; return Math.atan2((q[0] - p[0]) * 0.81, q[1] - p[1]); };
  const L = links.filter((l) => geom.has(l.id) && CITY.includes(l._cls));
  for (const l of L) for (const e of [0, 1]) { const k = e ? l.to : l.from; (at.get(k) ?? at.set(k, []).get(k)).push([l, e, dir(geom.get(l.id), e)]); }
  const mate = new Map();
  for (const a of at.values()) {
    const c = [];
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { let d = Math.abs(a[i][2] - a[j][2]); d = Math.abs(Math.PI - (d > Math.PI ? 2 * Math.PI - d : d)); if (d < 0.6) c.push([d, i, j]); }
    const used = new Set();
    for (const [, i, j] of c.sort((x, y) => x[0] - y[0])) if (!used.has(i) && !used.has(j)) { used.add(i).add(j); mate.set(a[i][0].id + a[i][1], a[j]); mate.set(a[j][0].id + a[j][1], a[i]); }
  }
  const seen = new Set(); let n = 0;
  for (const l0 of L) {
    if (seen.has(l0.id)) continue;
    let start = [l0, 0]; const back = new Set([l0.id]);
    for (;;) { const m = mate.get(start[0].id + start[1]); if (!m || back.has(m[0].id)) break; back.add(m[0].id); start = [m[0], 1 - m[1]]; }
    const chain = []; let [l, e] = start;
    while (l && !seen.has(l.id)) { seen.add(l.id); chain.push(l); const m = mate.get(l.id + (1 - e)); if (!m) break; [l, e] = m; }
    const runs = [];
    for (const v of chain) { const r = runs[runs.length - 1]; if (r?.c === v._cls) { r.l.push(v); r.m += v.lengthM; } else runs.push({ c: v._cls, l: [v], m: v.lengthM }); }
    while (runs.length > 1) {
      let i = 0; for (let j = 1; j < runs.length; j++) if (runs[j].m < runs[i].m) i = j;
      if (runs[i].m >= 150) break;
      const a = runs[i - 1], b = runs[i + 1], t = !b || (a && a.m >= b.m) ? a : b;
      t.l.push(...runs[i].l); t.m += runs[i].m; n += runs[i].l.length; for (const v of runs[i].l) v._cls = t.c;
      runs.splice(i, 1);
      for (let j = runs.length - 1; j > 0; j--) if (runs[j].c === runs[j - 1].c) { runs[j - 1].l.push(...runs[j].l); runs[j - 1].m += runs[j].m; runs.splice(j, 1); }
    }
  }
  return n;
}
const routes = {}, stats = {};

for (const [id, s] of Object.entries(spots)) {
  const [w, so, e, n] = [s.center[0] - HALF[0], s.center[1] - HALF[1], s.center[0] + HALF[0], s.center[1] + HALF[1]];
  const [x0, y0] = tile(w, n, 14), [x1, y1] = tile(e, so, 14);
  const nodes = new Map(), links = new Map(), signs = new Map();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const key = `${x}-${y}`;
    if (!have.has(key)) continue;
    const c = await fetchMapChunk(base, 'data/regions/shutoken/', key, 14, fetchFn).catch(async () => fetchMapChunk(base, new URL('data/regions/shutoken/', base).href, key, 14, fetchFn));
    for (const v of c.nodes) nodes.set(v.id, v);
    for (const v of c.links) links.set(v.id, v);
    for (const f of featuresOf(c, idx.origin)) signs.set(f.properties.key, f);
  }
  const geom = new Map(), count = {};
  for (const l of links.values()) {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    if (!a || !b) continue;
    const pts = [[a.lon, a.lat], ...(l.shape || []).map((q) => toLonLat(idx.origin, q)), [b.lon, b.lat]].map(([p, q]) => [+p.toFixed(6), +q.toFixed(6)]);
    geom.set(l.id, pts);
    l._w = displayWidthM(l); l._cls = clsOf(l, l._w);
  }
  const smoothed = smooth([...links.values()], geom);
  for (const l of links.values()) {
    if (!geom.has(l.id)) continue;
    const cls = l._cls;
    count[cls] = (count[cls] || 0) + 1;
    put('roads', { type: 'LineString', coordinates: geom.get(l.id) }, {
      cls, w: l._w, s: l.structure === 'bridge' ? 1 : l.structure === 'tunnel' ? -1 : 0,
      ...(l.oneway ? { ow: 1 } : {}), ...(l.laneCount ? { ln: l.laneCount } : {}), ...(l.ramp ? { rp: 1 } : {}), ...(l.closed ? { cl: 1 } : {}),
    }, l.ramp ? 12 : MINZ[cls], roadNo(l.id));
  }
  // 道路名・番号: 同じ名前の区間をつなげて 1 本にする（文字が短い線に載らないため）
  const by = new Map();
  for (const l of links.values()) {
    if (!geom.has(l.id) || l.ramp) continue;
    const name = l.name && !/^(市道|区道|町道|村道|県道|都道|国道|道路|私道|高速自動車国道等?)$/.test(l.name) && !/^(国道|県道|都道|府道)\d+号$/.test(l.name) ? l.name : '';
    if (!name && !l.ref) continue;
    const k = `${name}|${l.ref || ''}|${l._cls}`;
    (by.get(k) ?? by.set(k, []).get(k)).push(l);
  }
  for (const [k, ls] of by) {
    const [name, ref, cls] = k.split('|');
    const at = new Map();
    for (const l of ls) for (const q of [l.from, l.to]) (at.get(q) ?? at.set(q, []).get(q)).push(l);
    const used = new Set();
    for (const l0 of ls) {
      if (used.has(l0.id)) continue;
      used.add(l0.id);
      let line = [...geom.get(l0.id)];
      for (const fwd of [true, false]) {
        let q = fwd ? l0.to : l0.from;
        for (;;) {
          const nx = at.get(q).filter((l) => !used.has(l.id));
          if (nx.length !== 1) break;
          const l = nx[0]; used.add(l.id);
          let g = geom.get(l.id); const far = l.from === q ? l.to : l.from;
          if (fwd) { if (l.from !== q) g = [...g].reverse(); line.push(...g.slice(1)); } else { if (l.to !== q) g = [...g].reverse(); line.unshift(...g.slice(0, -1)); }
          q = far;
        }
      }
      const kind = /^E?\d+[A-Z]?$/.test(ref) || cls === 'highway' ? 'exp' : /^国道/.test(ref) ? 'nat' : ref ? 'pref' : '';
      const num = (ref.match(/[A-Z]*\d+[A-Z]?/) || [''])[0];
      put('names', { type: 'LineString', coordinates: line }, { cls, ...(name ? { name } : {}), ...(num ? { num, kind } : {}) }, cls === 'highway' || cls === 'national' ? 8 : cls === 'pref' ? 10 : 13);
    }
  }
  for (const f of signs.values()) put('signs', f.geometry, { kind: f.properties.kind, ...(f.properties.name ? { name: f.properties.name } : {}), ...(f.properties.speed ? { v: f.properties.speed } : {}) }, f.properties.kind === 'isec' ? 13 : 14);

  // 見本に載せる経路（所要時間が最短の道。見本用の簡単な計算で、ナビの経路とは違う）
  const adj = new Map(), add = (a, l, b, r) => (adj.get(a) ?? adj.set(a, []).get(a)).push([l, b, r]);
  const cost = (l) => l.lengthM / Math.max(5, l.speedKmh || 20) * ({ narrow: 6, normal: 2 }[l._cls] || 1) * (s.hw && l._cls !== 'highway' ? 30 : 1);
  for (const l of links.values()) { if (!geom.has(l.id)) continue; add(l.from, l, l.to, false); if (!l.oneway) add(l.to, l, l.from, true); }
  const near = ([lon, lat], hw) => { let best = null, bd = 1e9; for (const l of links.values()) { if (!geom.has(l.id) || (l._cls === 'highway') !== !!hw || l._cls === 'narrow') continue; const v = nodes.get(l.from); const d = Math.hypot((v.lon - lon) * 0.81, v.lat - lat); if (d < bd && adj.has(v.id)) { bd = d; best = v.id; } } return best; };
  const A = near(s.from, s.hw), B = near(s.to, s.hw);
  const D = new Map([[A, 0]]), P = new Map(), Q = [[0, A]], done = new Set();
  const up = (i) => { while (i > 0) { const p = (i - 1) >> 1; if (Q[p][0] <= Q[i][0]) break; [Q[p], Q[i]] = [Q[i], Q[p]]; i = p; } };
  const pop = () => { const r = Q[0], z = Q.pop(); if (Q.length) { Q[0] = z; let i = 0; for (;;) { const c = 2 * i + 1; if (c >= Q.length) break; const m = c + 1 < Q.length && Q[c + 1][0] < Q[c][0] ? c + 1 : c; if (Q[i][0] <= Q[m][0]) break; [Q[m], Q[i]] = [Q[i], Q[m]]; i = m; } } return r; };
  while (Q.length) {
    const q = pop()[1];
    if (done.has(q)) continue;
    done.add(q);
    if (q === B) break;
    for (const [l, v, r] of adj.get(q) || []) { const c = D.get(q) + cost(l); if (c < (D.get(v) ?? 1e12)) { D.set(v, c); P.set(v, [q, l, r]); Q.push([c, v]); up(Q.length - 1); } }
  }
  const line = []; let u = B, len = 0; const ids = [];
  while (P.has(u)) { const [p, l, r] = P.get(u); const g = r ? [...geom.get(l.id)].reverse() : geom.get(l.id); line.unshift(...(line.length ? g.slice(0, -1) : g)); ids.unshift(l.id); len += l.lengthM; u = p; }
  routes[id] = { line, ids: ids.map(roadNo), km: +(len / 1000).toFixed(2), ok: u === A };
  stats[id] = { links: links.size, ...count, smoothed, km: routes[id].km, ok: routes[id].ok };
}
for (const s of Object.values(out)) s.end();
fs.writeFileSync('data/routes.json', JSON.stringify(routes));
console.log(stats);
