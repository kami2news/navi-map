// 手元で見るための小さなサーバー（PMTiles は範囲を指定した読み込みが要る）
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const T = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
http.createServer((q, r) => { let f = path.join(process.cwd(), path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(process.cwd()) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const n = fs.statSync(f).size, h = { 'content-type': T[path.extname(f)] ?? 'application/octet-stream', 'accept-ranges': 'bytes' }, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? '');
  if (m) { const a = +m[1], b = Math.min(n - 1, m[2] ? +m[2] : n - 1); r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${n}`, 'content-length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(r); } else { r.writeHead(200, { ...h, 'content-length': n }); fs.createReadStream(f).pipe(r); }
}).listen(+(process.argv[2] ?? 8770));
