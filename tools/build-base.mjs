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
const LAYERS = { water: ['kind'], landuse: ['kind'], buildings: [], places: ['kind', 'name', 'min_zoom'], roads: ['is_tunnel'] };
/** 縮尺 14 までを持ち、それより大きく見るときは 14 を引き伸ばす（15 まで持つと約 2 倍の重さになるため。M3） */
const ZMAX = 14, FROM = { buildings: 14 };
const GREEN = ['park', 'wood', 'forest', 'grass', 'grassland', 'garden', 'golf_course', 'cemetery', 'nature_reserve', 'national_park', 'recreation_ground', 'playground', 'pitch', 'scrub', 'meadow', 'protected_area'], BUILT = ['commercial', 'industrial', 'school', 'university', 'college', 'hospital', 'railway', 'military', 'aerodrome'];
/** 残す地物: 道路は自前の層があるので鉄道だけ。駅と施設は tools/osm-points.py が別に作る */
const keep = { roads: (p) => p.kind === 'rail' && !p.service, // 車両基地や待避線は線の束になって目が疲れるので外す
  buildings: (p) => p.kind === 'building', places: (p) => ['locality', 'borough', 'neighbourhood', 'macrohood'].includes(p.kind), water: (p) => p.kind !== 'stream', landuse: (p) => GREEN.includes(p.kind) || BUILT.includes(p.kind) };
fs.rmSync('build/base.mbtiles', { force: true });
const db = new DatabaseSync('build/base.mbtiles');
db.exec('create table metadata(name text, value text); create table tiles(zoom_level int, tile_column int, tile_row int, tile_data blob, primary key(zoom_level,tile_column,tile_row)); begin');
const put = db.prepare('insert or replace into tiles values(?,?,?,?)');
class F { constructor(p) { this.b = fs.readFileSync(p); this.p = p; } getKey() { return this.p; } async getBytes(o, l) { return { data: this.b.buffer.slice(this.b.byteOffset + o, this.b.byteOffset + o + l) }; } }
let n = 0, before = 0, after = 0; const B = [180, 90, -180, -90];
for (const f of fs.readdirSync('build').filter((v) => /^bg-.*pmtiles$/.test(v)).sort()) {
  const p = new PMTiles(new F(`build/${f}`)), h = await p.getHeader();
  B[0] = Math.min(B[0], h.minLon); B[1] = Math.min(B[1], h.minLat); B[2] = Math.max(B[2], h.maxLon); B[3] = Math.max(B[3], h.maxLat);
  for (let z = ZMAX; z >= 7; z--) {
    const c = 2 ** z, X = (v) => Math.floor((v + 180) / 360 * c), Y = (v) => { const r = v * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * c); };
    for (let x = X(h.minLon); x <= X(h.maxLon); x++) for (let y = Y(h.maxLat); y <= Y(h.minLat); y++) {
      const t = await p.getZxy(z, x, y); if (!t) continue;
      const vt = new VectorTile(new Pbf(new Uint8Array(t.data))), layers = {};
      for (const [k, props] of Object.entries(LAYERS)) {
        const L = vt.layers[k]; if (!L || z < (FROM[k] ?? 0)) continue;
        const fs_ = [];
        for (let i = 0; i < L.length; i++) {
          const g = L.feature(i), q = g.properties;
          if (keep[k] && !keep[k](q)) continue;
          const o = {}; for (const a of props) if (q[a] !== undefined) o[a] = q[a];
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
for (const [k, v] of Object.entries({ name: 'base', format: 'pbf', minzoom: '7', maxzoom: String(ZMAX), bounds: B.join(','), json: JSON.stringify({ vector_layers: Object.keys(LAYERS).map((id) => ({ id, fields: {} })) }) })) m.run(k, v);
db.exec('commit'); db.close();
console.log(`${n} 枚、${(before / 1e6).toFixed(1)} → ${(after / 1e6).toFixed(1)} MB`);
