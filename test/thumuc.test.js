'use strict';
// Khung trong, màu theo theme, điểm neo góc và Thư mục máy
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const T = require('../src/skin/trong'), SK = require('../src/skin/list'), M = require('../src/mau'), L = require('../src/layout-core'), { lietKe } = require('../src/tm-main');
const src = path.join(__dirname, '../src'), phang = (r, g, b) => ({ w: 32, h: 20, px: Uint8Array.from({ length: 32 * 20 * 3 }, (_, i) => [r, g, b][i % 3]) });
global.window = global.window || {}; require('../src/themes-data.js'); const D = global.window.CGT;

test('trong: nền tối hợp kiểu tối, nền sáng hợp kiểu sáng', () => {
  const den = phang(14, 16, 24), trang = phang(236, 238, 242); assert.ok(T.toi(den)); assert.ok(!T.toi(trang)); assert.ok(T.hop(den, 1) && !T.hop(den, 0) && T.hop(trang, 0) && !T.hop(trang, 1));
});
test('trong: mức đặc tính ra thì chữ luôn đủ tương phản, nền càng nghịch màu càng phải đặc', () => {
  const R = [0, 0, 1, 1], khung = '#101218', chu = ['#e9ecf2', '#9aa3b2'];
  const m = [[14, 16, 24], [90, 96, 110], [236, 238, 242]].map((c) => { const n = phang(...c), a = T.can(n, 0, R, khung, chu, .2); assert.ok(a >= .2 && a <= 1); assert.ok(T.doc(n, 0, R, khung, chu, a) >= T.DU - .01, `${c} ${a}`); return a; });
  assert.ok(m[0] <= m[1] && m[1] <= m[2] && m[2] > m[0], m.join());
  for (const c of [[14, 16, 24], [236, 238, 242]]) { const v = T.toiDa(phang(...c), 0, [[R, khung, chu]]); assert.ok(v >= 0 && v <= 88); if (v) assert.ok(T.doc(phang(...c), 0, R, khung, chu, 1 - v / 100) >= T.DU - .01); }
});
test('trong: "hai bên" giữ cột chữ đặc hơn chỗ trống', () => {
  const a = T.muc('ben', .8, false), b = T.muc('deu', .8, false); assert.ok(a.cot > a.le && a.dau > a.le); assert.equal(b.cot, b.le);
});
test('màu theo theme: mọi theme màu trên các kiểu nhận theme đều đủ tương phản', () => {
  assert.equal(SK.L.filter((k) => k.th).length, 11); const sai = [];
  for (const x of D.colors) { const p = M.docDuoc(Object.fromEntries(D.K.map((k, i) => [k, '#' + x[4].substr(i * 6, 6)]))), b = SK.tuTheme(p, x[0]), q = SK.pal(b); for (const k of ['text', 'text2', 'muted']) for (const n of ['bg', 'side']) if (q[k] && q[n] && M.ratio(q[k], q[n]) < 4.5) sai.push(`${x[0]} ${k}/${n} ${M.ratio(q[k], q[n]).toFixed(2)}`); if (M.ratio(b.on, b.a) < 4.5) sai.push(`${x[0]} on ${M.ratio(b.on, b.a).toFixed(2)}`); }
  assert.deepEqual(sai, []);
});
test('layout: tám điểm neo cho tám chỗ khác nhau, góc không chiếm hết cạnh', () => {
  const W = 1500, H = 900, thay = new Set();
  for (const z of ['tl', 'top', 'tr', 'left', 'right', 'bl', 'bottom', 'br']) {
    const o = { tree: L.clone(L.PRESETS.find((p) => p.id === 'keo-tep').tree) }; L.place(o, 'tm', { zone: z, edge: true }); const { gs } = L.measure(L.valid(o.tree), 0, 0, W, H), r = gs.find((q) => (q.n || q).tabs.includes('tm')); assert.ok(r, z); thay.add([r.x, r.y, r.w, r.h].map(Math.round).join());
    if (z.includes('t') && z.length === 2 || z === 'top') assert.ok(r.y < 1, z); if (z[0] === 'b') assert.ok(r.y + r.h > H - 1, z); if (z === 'tl' || z === 'bl' || z === 'left') assert.ok(r.x < 1, z); if (z === 'tr' || z === 'br' || z === 'right') assert.ok(r.x + r.w > W - 1, z);
    if (z.length === 2) assert.ok(r.w < W * .6 && r.h < H * .8, `${z} ${r.w}x${r.h}`); else assert.ok(z === 'left' || z === 'right' ? r.h > H - 2 : r.w > W - 2, z);
  }
  assert.equal(thay.size, 8);
});
test('thư mục máy: liệt kê đúng, giấu tệp hệ thống, thư mục mất thì báo rõ', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-tm-'));
  try {
    fs.mkdirSync(path.join(d, 'Ảnh cũ')); for (const f of ['báo giá.xlsx', '.git', 'desktop.ini', '~$bao.docx']) fs.writeFileSync(path.join(d, f), 'x');
    const r = await lietKe(d), a = await lietKe(d, { an: true }); assert.deepEqual(r.ds.map((x) => x.n).sort(), ['Ảnh cũ', 'báo giá.xlsx'].sort()); assert.equal(a.ds.length, 5); assert.ok(r.ds.find((x) => x.n === 'Ảnh cũ').d); assert.equal(r.ds.find((x) => x.e === 'xlsx').s, 1); assert.equal(r.cha, path.dirname(d));
    const m = await lietKe(path.join(d, 'không có')); assert.equal(m.ok, false); assert.ok(m.loi.length > 5);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('thư mục máy: kiểu nào cũng có hình thư mục riêng và chuyển động riêng', () => {
  const box = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(src, 'skin/tep.js'), 'utf8'), box); const E = box.window.CGTep, hinh = new Set(), css = fs.readFileSync(path.join(src, 'thumuc.css'), 'utf8');
  for (const k of SK.L) { assert.ok(E.THU[k.id], k.id); hinh.add(E.thu(k.id)); const [kf, ms, , tre] = E.HANG[k.id](1); assert.ok(kf.length > 1 && ms >= 150 && ms + tre * 25 <= 1300, `${k.id} ${ms}+${tre}`); assert.match(E.tep(k.id, 'pdf'), /l-pdf/); assert.ok(css.includes(`[data-skin="${k.id}"]`), 'css ' + k.id); }
  assert.equal(hinh.size, SK.L.length);
});
