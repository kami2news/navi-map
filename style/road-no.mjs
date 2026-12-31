/** 道の番号（要件 B1）: 経路計算の区間 ID（文字列）から、地図の道の番号（53 ビットの整数）を出す。
 *  地図を作る側と、ナビの画面の両方がこの式を使う。文字列のままだとタイルが重くなるため（cyrb53、公開の式） */
export function roadNo(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
