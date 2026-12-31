// 配色の検査（要件 A2・A3・A4 と、目の疲れの決まり E1〜E5）。外れたら 1 で終わる
import { COLORS, CLASSES, WEIGHT, MINZOOM } from '../style/tokens.mjs';
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const chroma = (h) => { const [r, g, b] = rgb(h).map(lin), f = Math.cbrt; const l = f(0.4122 * r + 0.5363 * g + 0.0515 * b), m = f(0.2119 * r + 0.6807 * g + 0.1074 * b), s = f(0.0883 * r + 0.2817 * g + 0.63 * b); return Math.hypot(1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s); };
let bad = 0;
const t = (id, name, v, ok) => { if (!ok) bad++; console.log(`${ok ? 'OK ' : 'NG '} ${id} ${name}: ${typeof v === 'number' ? v.toFixed(3) : v}`); };
for (const [k, C] of Object.entries(COLORS)) {
  const night = k.endsWith('night'); console.log(`\n[${k}]`);
  const vis = (c) => Math.max(ratio(C[c], C.ground), C.case ? ratio(C.case[c], C.ground) : 0);
  const low = CLASSES.filter((c) => c !== 'narrow').map((c) => [vis(c), c]).sort((a, b) => a[0] - b[0])[0];
  t('A2', `道と地の明暗差が最小（${low[1]}）≥ 3`, low[0], low[0] >= 3);
  const rt = CLASSES.map((c) => [ratio(C.route, C[c]), c]).sort((a, b) => a[0] - b[0])[0];
  t('A3', `経路線と道の明暗差が最小（${rt[1]}）≥ 3`, rt[0], rt[0] >= 3);
  const tx = ['text', 'sub', 'station', 'water_t'].map((c) => [Math.min(ratio(C[c], C.ground), ratio(C[c], C.green)), c]).sort((a, b) => a[0] - b[0])[0];
  t('A4', `文字の明暗差が最小（${tx[1]}）≥ 4.5`, tx[0], tx[0] >= 4.5);
  t('E1', `地の明るさ（昼 0.7〜0.88、夜 0.005〜0.015）`, lum(C.ground), night ? lum(C.ground) >= 0.005 && lum(C.ground) <= 0.015 : lum(C.ground) >= 0.7 && lum(C.ground) <= 0.88);
  const ch = ['ground', 'water', 'green', 'built'].map((c) => [chroma(C[c]), c]).sort((a, b) => b[0] - a[0])[0];
  t('E2', `広い面の彩度が最大（${ch[1]}）≤ 0.035`, ch[0], ch[0] <= 0.035);
  if (night) { const b = ['ground', 'route', 'text', ...CLASSES].map((c) => { const [r, , bl] = rgb(C[c]).map(lin); return [bl / Math.max(r, 1e-6), c]; }).sort((a, b) => b[0] - a[0])[0]; t('E3', `夜の青の割合（青÷赤）が最大（${b[1]}）≤ 1.8`, b[0], b[0] <= 1.8); }
  t('E4', `文字の明暗差は上げすぎない ≤ 13`, ratio(C.text, C.ground), ratio(C.text, C.ground) <= 13);
}
const w = CLASSES.slice(1).map((c, i) => WEIGHT[c] / WEIGHT[CLASSES[i]]);
console.log(); t('A2', '隣の格との太さの比が最小 ≥ 1.3', Math.min(...w), Math.min(...w) >= 1.3);
t('A1', '運転用で幅 5.5 m 未満の道を出し始める縮尺 ≥ 16', Math.min(MINZOOM.drive.normal, MINZOOM.drive.narrow), MINZOOM.drive.normal >= 16 && MINZOOM.drive.narrow >= 16);
process.exitCode = bad ? 1 : 0;
