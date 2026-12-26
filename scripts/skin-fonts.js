'use strict';
// Chép phông chữ của các kiểu giao diện vào src/skin/chu và ghi fonts.css.
// Dùng: node scripts/skin-fonts.js <thư mục chứa .woff2> [<thư mục khác> …] --lic <thư mục giấy phép>
// Phông lấy từ fontsource (bản Google Fonts, giấy phép SIL OFL). Chỉ lấy hai bộ ký tự latin + vietnamese.
const fs = require('fs'), path = require('path');
const av = process.argv.slice(2), li = av.indexOf('--lic'), LIC = li < 0 ? '' : av[li + 1], DIRS = (li < 0 ? av : av.slice(0, li));
const OUT = path.join(__dirname, '..', 'src', 'skin', 'chu');
const LAT = 'U+0000-00FF,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212', VIE = 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB';
// [tên dùng trong CSS, mã fontsource, tệp, độ đậm, thêm]
const L = [];
const f = (n, id, ...ws) => { for (const w of ws) L.push([n, id, w + '-normal', w]); };
const v = (n, id, range, ax = 'wght', x = '') => L.push([n, id, ax + '-normal', range, x]);
f('Be Vietnam Pro', 'be-vietnam-pro', 400, 500, 600); v('Saira', 'saira', '100 900', 'wdth', 'font-stretch:50% 125%;'); v('Alegreya', 'alegreya', '400 900'); f('Alegreya Sans', 'alegreya-sans', 400, 500, 700);
v('JetBrains Mono', 'jetbrains-mono', '100 800'); v('Literata', 'literata', '200 900'); f('Charm', 'charm', 700); v('Reddit Sans', 'reddit-sans', '200 900'); v('Bricolage Grotesque', 'bricolage-grotesque', '200 800');
v('Onest', 'onest', '100 900'); v('Phudu', 'phudu', '300 900'); f('Barlow', 'barlow', 400, 500, 600); f('Barlow Condensed', 'barlow-condensed', 500, 600); v('Hanken Grotesk', 'hanken-grotesk', '100 900');
f('Chakra Petch', 'chakra-petch', 400, 500, 600, 700); v('Nunito', 'nunito', '200 1000'); f('Mali', 'mali', 500, 700); f('M PLUS Rounded 1c', 'm-plus-rounded-1c', 400, 500, 700); f('Dela Gothic One', 'dela-gothic-one', 400); f('Bangers', 'bangers', 400);
v('EB Garamond', 'eb-garamond', '400 800'); v('Grenze Gotisch', 'grenze-gotisch', '100 900'); f('VT323', 'vt323', 400); v('Handjet', 'handjet', '100 900'); v('Exo 2', 'exo-2', '100 900'); L.push(['Kanit', 'kanit', '800-italic', 800, 'font-style:italic;']);
f('Yeseva One', 'yeseva-one', 400); v('Vollkorn', 'vollkorn', '400 900'); v('Archivo', 'archivo', '100 900', 'wdth', 'font-stretch:62% 125%;'); f('Patrick Hand', 'patrick-hand', 400); v('Fraunces', 'fraunces', '100 900'); f('IBM Plex Mono', 'ibm-plex-mono', 400, 500, 600);
const find = (n) => { for (const d of DIRS) { const p = path.join(d, n); if (fs.existsSync(p)) return p; } throw Error('thiếu ' + n); };
fs.mkdirSync(OUT, { recursive: true });
let css = '/* Tạo bằng scripts/skin-fonts.js. Mọi phông: SIL Open Font License 1.1, giấy phép ở chu/OFL.txt */\n', kb = 0;
for (const [n, id, file, w, x = ''] of L) for (const sub of ['latin', 'vietnamese']) {
  const nm = `${id}-${sub}-${file}.woff2`; fs.copyFileSync(find(nm), path.join(OUT, nm)); kb += fs.statSync(path.join(OUT, nm)).size;
  css += `@font-face{font-family:"${n}";src:url(chu/${nm}) format("woff2");font-weight:${w};${x}font-display:swap;unicode-range:${sub === 'latin' ? LAT : VIE}}\n`;
}
fs.writeFileSync(path.join(OUT, '..', 'fonts.css'), css);
if (LIC) {
  const ids = [...new Set(L.map((q) => q[1]))]; let body = '';
  const head = 'Phông chữ dùng cho các kiểu giao diện. Mỗi phông giữ nguyên bản quyền của tác giả, phát hành theo SIL Open Font License 1.1.\n\n';
  let ofl = '';
  for (const id of ids) { const t = fs.readFileSync(path.join(LIC, id + '.txt'), 'utf8'); if (!/SIL OPEN FONT LICENSE/i.test(t)) throw Error('không phải OFL: ' + id); body += id + ': ' + (t.split('\n').find((s) => /copyright/i.test(s)) || '').trim() + '\n'; if (!ofl) ofl = t.slice(t.search(/This Font Software is licensed|-{5,}\s*\n\s*SIL OPEN/i)); }
  fs.writeFileSync(path.join(OUT, 'OFL.txt'), head + body + '\n' + ofl);
}
console.log(L.length, 'kiểu chữ,', Math.round(kb / 1024), 'KB');
