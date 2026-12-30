// 背景: Protomaps の公開ベースマップ（OpenStreetMap）から、使う層と項目だけを残して 1 つの MBTiles にまとめる
// （pip 版 tippecanoe の tile-join は異常終了するので使わない）。このあと go-pmtiles convert で PMTiles にする
import fs from 'node:fs';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import * as PbfNs from 'pbf';
import vtpbf from 'vt-pbf';
const Pbf = PbfNs.PbfReader ?? PbfNs.default;
const LAYERS = { earth: ['kind'], water: ['kind', 'kind_detail'], landuse: ['kind', 'sort_rank'], buildings: ['kind', 'height'], places: ['kind', 'kind_detail', 'name', 'min_zoom', 'population_rank'], pois: ['kind', 'name', 'min_zoom'], roads: ['kind_detail', 'is_tunnel'] };
/** 残す地物: 道路は自前の層があるので、鉄道と船だけ。施設は運転に関わるものだけ。駅名の「駅」が二重にならないようここで外す */
const POI = new Set(['station', 'fuel', 'convenience', 'supermarket', 'parking', 'hospital', 'police', 'townhall', 'school', 'university', 'post_office', 'charging_station', 'park']);
const keep = { roads: (p) => p.kind === 'rail' && !p.service, // 車両基地や待避線は線の束になって目が疲れるので外す
  pois: (p) => POI.has(p.kind), buildings: (p) => p.kind === 'building', water: (p) => p.kind !== 'stream', landuse: (p) => !['pedestrian', 'platform', 'other'].includes(p.kind) };
const station = (s) => s.replace(/(駅)+$/, '') + '駅';
fs.rmSync('build/base.mbtiles', { force: true });
const db = new DatabaseSync('build/base.mbtiles');
db.exec('create table metadata(name text, value text); create table tiles(zoom_level int, tile_column int, tile_row int, tile_data blob, primary key(zoom_level,tile_column,tile_row)); begin');
const put = db.prepare('insert or replace into tiles values(?,?,?,?)');
class F { constructor(p) { this.b = fs.readFileSync(p); this.p = p; } getKey() { return this.p; } async getBytes(o, l) { return { data: this.b.buffer.slice(this.b.byteOffset + o, this.b.byteOffset + o + l) }; } }
/** 同じ駅名が会社ごとに何度も出ないよう、500 m 以内の同じ名前は 1 つにする。どの縮尺でも同じ点を残すため、先に z15 で決める */
const kept = new Map(), xy = (g, x, y, z, e) => { const q = g.loadGeometry()[0][0]; return [(x + q.x / e) / 2 ** z, (y + q.y / e) / 2 ** z]; };
const NEAR = 500 / (40075017 * 0.81);
const isKept = (name, [a, b], add) => { const l = kept.get(name) ?? kept.set(name, []).get(name); const o = l.find((q) => Math.hypot(q[0] - a, q[1] - b) < NEAR); if (!o) { if (add) l.push([a, b]); return !!add; } return Math.hypot(o[0] - a, o[1] - b) < 30 / (40075017 * 0.81); };
let n = 0, before = 0, after = 0; const B = [180, 90, -180, -90];
for (const f of fs.readdirSync('build').filter((v) => /^bg-.*pmtiles$/.test(v))) {
  const p = new PMTiles(new F(`build/${f}`)), h = await p.getHeader();
  B[0] = Math.min(B[0], h.minLon); B[1] = Math.min(B[1], h.minLat); B[2] = Math.max(B[2], h.maxLon); B[3] = Math.max(B[3], h.maxLat);
  for (let z = 15; z >= 7; z--) {
    const c = 2 ** z, X = (v) => Math.floor((v + 180) / 360 * c), Y = (v) => { const r = v * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * c); };
    for (let x = X(h.minLon); x <= X(h.maxLon); x++) for (let y = Y(h.maxLat); y <= Y(h.minLat); y++) {
      const t = await p.getZxy(z, x, y); if (!t) continue;
      const vt = new VectorTile(new Pbf(new Uint8Array(t.data))), layers = {};
      for (const [k, props] of Object.entries(LAYERS)) {
        const L = vt.layers[k]; if (!L) continue;
        const fs_ = [];
        for (let i = 0; i < L.length; i++) {
          const g = L.feature(i), q = g.properties;
          if (keep[k] && !keep[k](q)) continue;
          const o = {}; for (const a of props) if (q[a] !== undefined) o[a] = q[a];
          if (k === 'pois' && q.kind === 'station') { if (!o.name) continue; o.name = station(o.name); if (!isKept(o.name, xy(g, x, y, z, L.extent), z === 15)) continue; }
          fs_.push({ id: undefined, type: g.type, properties: o, loadGeometry: () => g.loadGeometry() });
        }
        if (fs_.length) layers[k] = { version: 2, name: k, extent: L.extent, length: fs_.length, feature: (i) => fs_[i] };
      }
      const b = zlib.gzipSync(Buffer.from(vtpbf.fromVectorTileJs({ layers })), { level: 9 });
      before += zlib.gzipSync(Buffer.from(t.data)).length; after += b.length; n++;
      put.run(z, x, c - 1 - y, b);
    }
  }
}
const m = db.prepare('insert into metadata values(?,?)');
for (const [k, v] of Object.entries({ name: 'base', format: 'pbf', minzoom: '7', maxzoom: '15', bounds: B.join(','), json: JSON.stringify({ vector_layers: Object.keys(LAYERS).map((id) => ({ id, fields: {} })) }) })) m.run(k, v);
db.exec('commit'); db.close();
console.log(`${n} 枚、${(before / 1e6).toFixed(1)} → ${(after / 1e6).toFixed(1)} MB`);
