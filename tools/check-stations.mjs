// 駅名の検査（要件 B4）: 「駅駅」などの誤りがないか、主な駅がそろっているか。使い方: node tools/check-stations.mjs
import fs from 'node:fs';
const names = new Map();
for (const l of fs.readFileSync('build/part/points.geojsonl', 'utf8').split('\n')) if (l) { const p = JSON.parse(l).properties; if (p.kind === 'station') names.set(p.name, (names.get(p.name) ?? 0) + 1); }
const BIG = '横浜 渋谷 新宿 東京 大宮 千葉 宇都宮 高崎 水戸 川崎 立川 八王子 池袋 上野 品川 町田 柏 船橋 川越 熊谷 前橋 小田原 藤沢 大船 秋葉原 北千住 吉祥寺 鶴ケ峰 二俣川 海老名 つくば 土浦 小山 成田 木更津 新橋 有楽町 御茶ノ水 錦糸町 亀戸 新小岩 市川 西船橋 津田沼 蘇我 茂原 館山 銚子 佐原 我孫子 取手 牛久 石岡 日立 笠間 結城 栃木 佐野 足利 桐生 伊勢崎 太田 館林 久喜 春日部 越谷 草加 浦和 川口 赤羽 所沢 飯能 秩父 本庄 深谷 上尾 青梅 福生 拝島 国分寺 三鷹 荻窪 中野 蒲田 大森 目黒 恵比寿 五反田 自由が丘 武蔵小杉 溝の口 鷺沼 あざみ野 長津田 中央林間 大和 本厚木 秦野 平塚 茅ケ崎 鎌倉 逗子 横須賀中央 久里浜 戸塚 新横浜 桜木町 関内 日光 那須塩原 黒磯 鹿島神宮 勝浦'.split(' ');
const miss = BIG.filter((b) => !names.has(b + '駅') && ![...names.keys()].some((n) => n.startsWith(b.replace('ケ', 'ヶ')))), twice = [...names.keys()].filter((n) => /駅駅/.test(n));
console.log(`駅名 ${names.size} 種、主な ${BIG.length} 駅のうちない駅: ${miss.join('・') || 'なし'}、「駅駅」など: ${twice.join('・') || 'なし'}`); process.exitCode = miss.length > 3 || twice.length ? 1 : 0;
