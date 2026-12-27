'use strict';
// Mỗi kiểu giao diện phải có đủ chuyển động riêng: cảnh lúc Claude làm, nhịp gửi tin, shader chuyển cảnh và nhịp bấm.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm'), SK = require('../src/skin/list');
const src = path.join(__dirname, '../src/skin'), doc = (f) => fs.readFileSync(path.join(src, f), 'utf8');
const w = { IntersectionObserver: class { observe() {} }, document: { addEventListener() {} } }; w.window = w; vm.createContext(w); for (const f of ['chieu.js', 'chieu2.js', 'man.js']) vm.runInContext(doc(f), w);
// canvas giả: nhận mọi lệnh vẽ, chỉ soi toạ độ có phải số không
function canvasGia() { const loi = []; const so = (n, a) => { for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) loi.push(n); }; const mau = { addColorStop: (v) => so('addColorStop', [v]) }; const c = new Proxy({ canvas: {} }, { get: (o, n) => (n in o ? o[n] : n === 'measureText' ? () => ({ width: 40 }) : /^create/.test(n) ? (...a) => (so(n, a), mau) : (...a) => so(n, a)), set: (o, n, v) => { o[n] = v; return true; } }); return { c, loi }; }
const mauCua = (k) => w.CGChieuChay.mauCua(k, Object.values(k.v)[0]);
test('chiêu: kiểu nào cũng có cảnh, nhịp gửi, shader; không kiểu nào dùng chung', () => {
  const thieu = SK.L.filter((k) => { const d = w.CGChieu[k.id], m = w.CGMan.F[k.id]; return !d || !d.n || !d.mo || !d.dang || !d.gui || !(d.d > 0 && d.d <= 1300) || !m || m.length !== 4; }).map((k) => k.id); assert.deepEqual(thieu, []);
  for (const i of [0, 1, 2]) { const ds = SK.L.map((k) => w.CGMan.F[k.id][i]); assert.equal(new Set(ds).size, ds.length); }
});
test('chiêu: vẽ ở mọi cỡ và mọi lúc đều không ra toạ độ hỏng', () => {
  const sai = []; for (const k of SK.L) { const m = mauCua(k), d = w.CGChieu[k.id];
    for (const W of [120, 330, 820, 1600]) for (let t = 0; t < 12; t += .37) { const { c, loi } = canvasGia(); d.dang(c, W, 52, t, m, 1); if (loi.length) sai.push(`${k.id} dang ${W} ${loi[0]}`); }
    for (const B of [{ x: 300, y: 90, w: 260, h: 40 }, { x: 20, y: 380, w: 40, h: 30 }, { x: 10, y: -20, w: 900, h: 320 }]) for (let u = 0; u < 1; u += .05) { const { c, loi } = canvasGia(); d.gui(c, u, { x: 20, y: 400, w: 700, h: 90 }, B, m); if (loi.length) sai.push(`${k.id} gui ${loi[0]}`); } }
  assert.deepEqual([...new Set(sai)], []);
});
test('chiêu: công tắc "Giảm hiệu ứng" của app tắt được chuyển động của kiểu', () => {
  for (const f of ['skin.js', 'chieu2.js']) assert.match(doc(f), /CG\.decor\.cfg\(\)\.reduceMotion/, f); assert.doesNotMatch(doc('skin.js') + doc('chieu2.js'), /decor\.reduced\b/); // decor.js không xuất hàm này
});
