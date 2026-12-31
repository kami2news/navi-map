// data/*.pmtiles を小さく分けて data/parts/<名前>-<中身の印>/<番号>.bin に置き、一覧 data/parts.json を書く。読む側は web/parts.mjs
// 4 MB: 配信元のキャッシュにないときの待ちが、1 回 0.2 秒ほどに収まる見込みの大きさ（実測は 1 MB あたり約 40 ミリ秒）
import fs from 'node:fs'; import crypto from 'node:crypto';
const PART = 4 * 1024 * 1024, list = {};
fs.rmSync('data/parts', { recursive: true, force: true });
for (const name of ['base', 'roads', 'labels']) {
  const f = `data/${name}.pmtiles`, size = fs.statSync(f).size, h = crypto.createHash('sha256'), fd = fs.openSync(f), buf = Buffer.alloc(PART), tmp = `data/parts/${name}`;
  fs.mkdirSync(tmp, { recursive: true });
  let i = 0;
  for (let at = 0; at < size; at += PART, i++) { const n = fs.readSync(fd, buf, 0, PART, at), b = buf.subarray(0, n); if (n !== Math.min(PART, size - at)) throw new Error(`${f} を最後まで読めません`); h.update(b); fs.writeFileSync(`${tmp}/${i}.bin`, b); }
  fs.closeSync(fd);
  const dir = `${name}-${h.digest('hex').slice(0, 12)}`; fs.renameSync(tmp, `data/parts/${dir}`);
  list[name] = { dir, size, part: PART }; console.log(name, `${(size / 1e6).toFixed(0)} MB → ${i} 個`);
}
fs.writeFileSync('data/parts.json', JSON.stringify(list));
