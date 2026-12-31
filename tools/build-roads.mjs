// 経路計算と同じ道路網（best-drivable-route の区画）から、関東全域の「道路」「道路名」「規制・信号」の層を作る（M3）
// 使い方: node --max-old-space-size=6000 tools/build-roads.mjs <best-drivable-route の場所> [何番目/いくつに分けて] → build/part/*.geojsonl
//   先に python3 tools/osm-levels.py <kanto.osm.pbf> で build/levels.jsonl（橋・高架の階層）を作っておく
// 約 24 km 四方の区切りごとに、まわり 1 区画（約 2 km）を足して読み、始まりの点が区切りの中にある区間だけを書く
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { roadNo } from '../style/road-no.mjs';
const NAVI = path.resolve(process.argv[2] ?? '../best-drivable-route'), [PART, PARTS] = (process.argv[3] ?? '0/1').split('/').map(Number), REGION = process.env.REGION ?? 'shutoken', ONLY = process.env.TILES?.split(','); // TILES=x0,y0,x1,y1 で一部だけ
const imp = (p) => import(pathToFileURL(path.join(NAVI, p)).href);
const { fetchMapChunk, toLonLat } = await imp('app/loader.js');
const { displayWidthM, featuresOf } = await imp('app/mapdetail.js');
const { REGIONS } = await imp('app/regions.js');
const base = pathToFileURL(NAVI + '/').href, region = REGIONS.find((r) => r.id === REGION);
const fetchFn = async (u) => { try { return new Response(fs.readFileSync(new URL(u))); } catch { return new Response(null, { status: 404 }); } };
const idx = JSON.parse(fs.readFileSync(path.join(NAVI, `data/regions/${REGION}/index.json`))), have = new Set(idx.chunks);
const tile = (lon, lat, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; };
fs.mkdirSync('build/part', { recursive: true });
const fd = Object.fromEntries(['roads', 'names', 'signs'].map((k) => [k, fs.openSync(`build/part/${k}-${PART}.geojsonl`, 'w')])), buf = { roads: [], names: [], signs: [] };
const flush = (k) => { if (buf[k].length) fs.writeSync(fd[k], buf[k].join('')); buf[k] = []; };
const put = (k, geometry, properties, z, no) => { buf[k].push(JSON.stringify({ type: 'Feature', ...(no ? { id: no } : {}), geometry, properties, tippecanoe: { minzoom: z[0], maxzoom: z[1] ?? 14 } }) + '\n'); if (buf[k].length > 5000) flush(k); };

/** 道の格。高速・国道・県道は種別から、市道は広さから決める（広い: 11 m 以上か 3 車線以上、ふつう: すれ違える 5.5 m 以上、狭い: それ未満） */
const clsOf = (l, w) => l.roadClass === 'expressway' || l.roadClass === 'motorway' ? 'highway' : l.roadClass === 'national' ? 'national' : l.roadClass === 'prefectural' ? 'pref'
  : w >= 11 || (l.laneCount ?? 0) >= 3 ? 'wide' : w >= 5.5 ? 'normal' : 'narrow';
const CITY = ['narrow', 'normal', 'wide'];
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

// ---- 階層（要件 B5）
const KX = 90500, KY = 110950, CELL = 0.002, grid = new Map(), ways = [];
for (const l of fs.readFileSync('build/levels.jsonl', 'utf8').split('\n')) {
  if (!l) continue;
  const [hw, s, lv, p] = JSON.parse(l), w = { mw: /^motorway/.test(hw), foot: /^(track|pedestrian|footway|cycleway|path)/.test(hw), s, lv, p, m: 0 }, n = ways.push(w) - 1;
  for (let i = 2; i < p.length; i += 2) {
    w.m += Math.hypot((p[i] - p[i - 2]) * KX, (p[i + 1] - p[i - 1]) * KY);
    const [x0, x1] = [Math.min(p[i], p[i - 2]), Math.max(p[i], p[i - 2])].map((v) => Math.floor(v / CELL)), [y0, y1] = [Math.min(p[i + 1], p[i - 1]), Math.max(p[i + 1], p[i - 1])].map((v) => Math.floor(v / CELL));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 1e6 + y; (grid.get(k) ?? grid.set(k, []).get(k)).push(n, i); }
  }
}
/** 線の上の点から m メートル以内で、向きが近い（25 度以内）道のうち、いちばん近いもの */
function wayNear(lon, lat, ang, m, ok, turn = 0.44) {
  let best = null, bd = m; const X = Math.floor(lon / CELL), Y = Math.floor(lat / CELL);
  for (let a = X - 1; a <= X + 1; a++) for (let b = Y - 1; b <= Y + 1; b++) {
    const g = grid.get(a * 1e6 + b); if (!g) continue;
    for (let k = 0; k < g.length; k += 2) {
      const w = ways[g[k]], i = g[k + 1], p = w.p; if (!ok(w)) continue;
      const ax = (p[i - 2] - lon) * KX, ay = (p[i - 1] - lat) * KY, dx = (p[i] - p[i - 2]) * KX, dy = (p[i + 1] - p[i - 1]) * KY;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d >= bd) continue;
      let e = Math.abs(Math.atan2(dy, dx) - ang) % Math.PI; e = Math.min(e, Math.PI - e); if (e > turn) continue;
      bd = d; best = w;
    }
  }
  return best;
}
const tally = {}, crosses = new Map(); // 上下が決まらなかった交わり [区間 ID, 格, 経度, 緯度, その道の向き, 高速の向き, 長さ]
/** 区間の階層 [階層, トンネルか]。高速（OpenStreetMap から作った区間）は同じ線、ほかは橋・トンネルの印がある区間だけを近くの線と合わせる */
function levelOf(l, g) {
  const s = l.structure === 'bridge' ? 1 : l.structure === 'tunnel' ? -1 : 0, osm = l.id.startsWith('hw');
  const ok = osm ? (s ? (w) => w.s === s : (w) => w.s === 0) : s ? (w) => w.s === s && !w.mw && !w.foot : (w) => w.s === 1 && !w.mw && !w.foot && w.m < 200;
  const cum = [0]; for (let i = 1; i < g.length; i++) cum.push(cum[i - 1] + Math.hypot((g[i][0] - g[i - 1][0]) * KX, (g[i][1] - g[i - 1][1]) * KY));
  const L = cum[cum.length - 1], votes = new Map(); let hit = 0;
  for (const f of [0.15, 0.35, 0.5, 0.65, 0.85]) {
    let i = 1; while (i < g.length - 1 && cum[i] < f * L) i++;
    const t = (f * L - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), p = [0, 1].map((k) => g[i - 1][k] + (g[i][k] - g[i - 1][k]) * t);
    const w = wayNear(p[0], p[1], Math.atan2((g[i][1] - g[i - 1][1]) * KY, (g[i][0] - g[i - 1][0]) * KX), osm ? 3 : s ? 15 : 6, ok);
    if (w) { hit++; votes.set(w.lv, (votes.get(w.lv) ?? 0) + 1); }
  }
  const top = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
  const how = s ? (hit ? '線と一致' : '既定の値') : hit >= (osm ? 2 : 4) ? '印なし・線と一致' : '地上'; tally[how] = (tally[how] ?? 0) + 1;
  if (s) return [hit ? top : s, s < 0];
  return hit >= (osm ? 2 : 4) ? [top, false] : [0, false];
}
/** 高速と、節でつながらずに交わる一般道が同じ階層のままなら、交わる所の近く（25 m）にある橋・トンネルの階層を付ける（跨道橋や、高速の下をくぐる道） */
function resolve(ls, geom) {
  const G = new Map(), C = 0.0015, cells = (p, q, f) => { for (let x = Math.floor(Math.min(p[0], q[0]) / C); x <= Math.floor(Math.max(p[0], q[0]) / C); x++) for (let y = Math.floor(Math.min(p[1], q[1]) / C); y <= Math.floor(Math.max(p[1], q[1]) / C); y++) f(x * 1e6 + y); };
  for (const l of ls) if (l._cls === 'highway') { const g = geom.get(l.id); for (let i = 1; i < g.length; i++) cells(g[i - 1], g[i], (k) => (G.get(k) ?? G.set(k, []).get(k)).push([l, g[i - 1], g[i]])); }
  for (const l of ls) {
    if (l._cls === 'highway' || l._lv) continue;
    const g = geom.get(l.id); let done = false;
    for (let i = 1; i < g.length && !done; i++) { const [p, q] = [g[i - 1], g[i]]; cells(p, q, (k) => { if (!done) for (const [h, a, b] of G.get(k) ?? []) {
      if (h._lv || h.from === l.from || h.from === l.to || h.to === l.from || h.to === l.to) continue;
      const d = (q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0]); if (!d) continue;
      const t = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d, u = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const w = wayNear(p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), Math.atan2((q[1] - p[1]) * KY, (q[0] - p[0]) * KX), 25, (v) => !v.mw && v.lv !== 0, 0.6);
      if (w) { l._lv = w.lv; l._tn = w.s < 0; done = true; tally['交わりで決めた'] = (tally['交わりで決めた'] ?? 0) + 1; } else { tally['交わりで決まらない'] = (tally['交わりで決まらない'] ?? 0) + 1; const deg = (u, v) => Math.atan2((v[1] - u[1]) * KY, (v[0] - u[0]) * KX) * 180 / Math.PI; crosses.set(l.id, [l.id, l._cls, +(p[0] + t * (q[0] - p[0])).toFixed(6), +(p[1] + t * (q[1] - p[1])).toFixed(6), Math.round(deg(p, q)), Math.round(deg(a, b)), Math.round(l.lengthM)]); }
      return;
    } }); }
  }
}
/** 端がつながる区間を、枝分かれしない所までつないで 1 本の線にする */
function* join(ls, geom) {
  const at = new Map(), used = new Set();
  for (const l of ls) for (const q of [l.from, l.to]) (at.get(q) ?? at.set(q, []).get(q)).push(l);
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
    yield line;
  }
}
const group = (ls, f) => { const by = new Map(); for (const l of ls) { const k = f(l); if (k) (by.get(k) ?? by.set(k, []).get(k)).push(l); } return by; };

const B = 12, xy = idx.chunks.map((k) => k.split('-').map(Number)), blocks = [...new Set(xy.map(([x, y]) => `${Math.floor(x / B)}-${Math.floor(y / B)}`))].map((k) => k.split('-').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  .filter(([x, y], i) => i % PARTS === PART && (!ONLY || ((x + 1) * B > ONLY[0] && x * B <= ONLY[2] && (y + 1) * B > ONLY[1] && y * B <= ONLY[3])));
const total = {}, t0 = Date.now(); let nb = 0;
for (const [bx, by_] of blocks) {
  const nodes = new Map(), links = new Map(), signs = new Map();
  const jobs = [];
  for (let x = bx * B - 1; x <= bx * B + B; x++) for (let y = by_ * B - 1; y <= by_ * B + B; y++) if (have.has(`${x}-${y}`)) jobs.push(`${x}-${y}`);
  for (const key of jobs) {
    const c = await fetchMapChunk(base, `${base}data/regions/${REGION}/`, key, 14, fetchFn, region);
    for (const v of c.nodes) nodes.set(v.id, v);
    for (const v of c.links) links.set(v.id, v);
    for (const f of featuresOf(c, idx.origin)) signs.set(f.properties.key, f);
  }
  const inB = (lon, lat) => { const [x, y] = tile(lon, lat, 14); return Math.floor(x / B) === bx && Math.floor(y / B) === by_; };
  const geom = new Map(), mine = [];
  for (const l of links.values()) {
    const a = nodes.get(l.from), b = nodes.get(l.to);
    if (!a || !b) continue;
    geom.set(l.id, [[a.lon, a.lat], ...(l.shape || []).map((q) => toLonLat(idx.origin, q)), [b.lon, b.lat]].map(([p, q]) => [+p.toFixed(6), +q.toFixed(6)]));
    l._w = displayWidthM(l); l._cls = clsOf(l, l._w);
    if (inB(a.lon, a.lat)) mine.push(l);
  }
  smooth([...links.values()], geom);
  const all = [...links.values()].filter((l) => geom.has(l.id));
  for (const l of all) [l._lv, l._tn] = levelOf(l, geom.get(l.id));
  resolve(all, geom);
  for (const l of mine) {
    const cls = l._cls; total[cls] = (total[cls] || 0) + 1;
    put('roads', { type: 'LineString', coordinates: geom.get(l.id) }, {
      cls, w: l._w, ...(l._lv ? { lv: l._lv } : {}), ...(l._tn ? { tn: 1 } : {}),
      ...(l.oneway ? { ow: 1 } : {}), ...(l.ramp ? { rp: 1 } : {}), ...(l.closed ? { cl: 1 } : {}),
    }, [cls === 'narrow' || cls === 'normal' ? 14 : 13], roadNo(l.id));
  }
  // 縮めたとき（12 まで）は、区間をつないだ線で軽くする。番号は 13 から持つ
  for (const [k, ls] of group(mine, (l) => (l._cls === 'narrow' || l._cls === 'normal' ? null : `${l._cls}|${l._lv}|${l._tn ? 1 : ''}|${l.ramp ? 1 : ''}`))) {
    const [cls, lv, tn, rp] = k.split('|');
    for (const line of join(ls, geom)) put('roads', { type: 'LineString', coordinates: line }, { cls, w: 0, ...(+lv ? { lv: +lv } : {}), ...(tn ? { tn: 1 } : {}), ...(rp ? { rp: 1 } : {}) }, [rp ? 12 : { highway: 7, national: 7, pref: 9, wide: 12 }[cls], 12]);
  }
  // 道路名・番号: 同じ名前の区間をつなげて 1 本にする（文字が短い線に載らないため）
  for (const [k, ls] of group(mine.filter((l) => !l.ramp), (l) => {
    const name = l.name && !/^(市道|区道|町道|村道|県道|都道|国道|道路|私道|高速自動車国道等?)$/.test(l.name) && !/^(国道|県道|都道|府道)\d+号$/.test(l.name) ? l.name : '';
    return name || l.ref ? `${name}|${l.ref || ''}|${l._cls}` : null;
  })) {
    const [name, ref, cls] = k.split('|');
    const kind = /^E?\d+[A-Z]?$/.test(ref) || cls === 'highway' ? 'exp' : /^国道/.test(ref) ? 'nat' : ref ? 'pref' : '', num = (ref.match(/[A-Z]*\d+[A-Z]?/) || [''])[0];
    for (const line of join(ls, geom)) put('names', { type: 'LineString', coordinates: line }, { cls, ...(name ? { name } : {}), ...(num ? { num, kind } : {}) }, [cls === 'highway' || cls === 'national' ? 8 : cls === 'pref' ? 10 : 13]);
  }
  for (const f of signs.values()) if (inB(...f.geometry.coordinates)) { total[f.properties.kind] = (total[f.properties.kind] || 0) + 1; put('signs', f.geometry, { kind: f.properties.kind, ...(f.properties.name ? { name: f.properties.name } : {}), ...(f.properties.speed ? { v: f.properties.speed } : {}) }, [f.properties.kind === 'isec' ? 13 : 14]); }
  if (++nb % 10 === 0) console.error(`${nb}/${blocks.length} ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
}
for (const k of Object.keys(fd)) { flush(k); fs.closeSync(fd[k]); }
fs.writeFileSync(`build/part/cross-${PART}.json`, JSON.stringify([...crosses.values()]));
fs.writeFileSync(`build/part/count-${PART}.json`, JSON.stringify({ total, level: tally }));
console.log(blocks.length, '区切り', total, tally, ((Date.now() - t0) / 1000).toFixed(0), '秒');
