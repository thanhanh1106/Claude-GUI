'use strict';
// Giao diện điện thoại: tệp nạp đủ, dùng chung đúng tệp kiểu của app, màu đủ rõ, các chỗ từng hỏng.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const make = require('../src/phone-main.js');
const S = require('../src/skin/list.js');
const R = path.join(__dirname, '..'), P = path.join(R, 'src/phone'), doc = (f) => fs.readFileSync(path.join(P, f), 'utf8');

function boot() {
  const W = { settings: { phOn: true } };
  W.ph = make({ settings: () => W.settings, save: (o) => Object.assign(W.settings, o), ask: async () => ({ ok: true, key: '' }), notify() {}, tail: async () => ({}), chunk: async () => ({}), subs() {}, names: () => [], tsIp: () => '', version: '0', dir: P, nm: path.join(R, 'node_modules'), assets: path.join(R, 'assets'), nen: async () => ({ tag: 'a', type: 'image/jpeg', buf: Buffer.from('x') }) });
  W.srv = http.createServer(W.ph._handle);
  W.get = (p, ck) => new Promise((ok, no) => { const port = W.srv.address().port; http.get({ host: '127.0.0.1', port, path: p, headers: { Host: '127.0.0.1:' + port, ...(ck ? { Cookie: ck } : {}) } }, (r) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => ok({ st: r.statusCode, h: r.headers, t: Buffer.concat(c).toString() })); }).on('error', no); });
  W.end = () => { W.ph.stop(); W.srv.close(); W.srv.closeAllConnections(); };
  return new Promise((ok) => W.srv.listen(0, '127.0.0.1', () => ok(W)));
}

test('điện thoại: mọi tệp trang cần đều có, đọc được khi chưa ghép', async () => {
  const W = await boot(); try {
    const g = (await W.get('/')).t, can = [...g.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]); assert.ok(can.length > 12);
    for (const f of ['kieu.js', 'app.js', 'kieu-chon.js']) for (const m of doc(f).matchAll(/nap\('(\/[^']+)'\)/g)) can.push(m[1]); assert.ok(can.includes('/skin/shade.js'));
    for (const k of S.L) can.push(`/skin/k/${k.id}.css`); can.push('/skin/fonts.css', '/themes-data.js', '/canh/an-aurora.webp', '/canh/an-aurora.svg', '/song/terrain.jpg');
    for (const u of new Set(can)) assert.strictEqual((await W.get(u)).st, 200, u);
    const chu = [...(await W.get('/skin/fonts.css')).t.matchAll(/url\(["']?([^"')]+)/g)].map((m) => m[1]); assert.ok(chu.length > 10); for (const u of chu.slice(0, 4)) assert.strictEqual((await W.get(new URL(u, 'http://x/skin/fonts.css').pathname)).st, 200, u);
  } finally { W.end(); }
});
test('điện thoại: đường dẫn lạ trong thư mục kiểu, cảnh, nền sống bị từ chối; ảnh nền của máy phải ghép mới xem được', async () => {
  const W = await boot(); try {
    for (const p of ['/skin/skin.js', '/skin/k/../skin.css', '/skin/k/..%2fskin.css', '/skin/chu/..%2f..%2f..%2fpackage.json', '/canh/..%2f..%2ficon.png', '/song/..%2ficon.jpg', '/skin/hanh.js']) assert.strictEqual((await W.get(p)).st, 404, p);
    for (const p of ['/api/nen', '/api/plan?id=a', '/api/plantext?id=a&k=plan', '/api/btw?sid=a', '/api/brief?sid=a', '/api/pv?sid=a', '/api/ls?sid=a']) assert.strictEqual((await W.get(p)).st, 401, p);
  } finally { W.end(); }
});
test('điện thoại: các tệp script đúng cú pháp, chú thích // không nuốt mất lệnh phía sau', () => {
  for (const f of fs.readdirSync(P).filter((x) => x.endsWith('.js'))) new vm.Script(doc(f), { filename: f });
  // từng có dòng "…; // ghi chú await gui(…); return …": lệnh nằm trong chú thích nên không bao giờ chạy
  const sai = []; for (const f of [...fs.readdirSync(P).filter((x) => x.endsWith('.js')).map((x) => 'phone/' + x), 'btw.js', 'brief.js', 'phone.js', 'phone-main.js', 'phone-files.js', 'pv.js'])
    fs.readFileSync(path.join(R, 'src', f), 'utf8').split(/\r?\n/).forEach((l, i) => { const m = /;\s*\/\/ [^'"`]*?\b(?:await [\w.]+\(|return \{)/.exec(l); if (m) sai.push(`${f}:${i + 1}`); });
  assert.deepStrictEqual(sai, []);
});
test('điện thoại: giá trị mặc định không đè màu riêng của kiểu', () => {
  const k = doc('kieu.css'), dau = [...k.matchAll(/([^{}]+)\{([^{}]*--k-xin:[^{}]*)\}/g)]; assert.strictEqual(dau.length, 1); assert.match(dau[0][1], /:where\(html\[data-skin\]\)\s*$/);
  assert.match(k, /html\[data-skin\]\[data-dam\], html\[data-bang\]\[data-dam\] \{ --border-2:/); // phải nặng hơn bảng màu tối trong app.css
  assert.ok(doc('kieu.js').includes("'html[data-bang][data-dam]'"));
});
test('điện thoại: chữ không dưới 11px, chữ trên mảng nhấn không cứng trắng, không theo cài đặt giảm chuyển động bằng CSS', () => {
  const sai = []; for (const f of ['app.css', 'plan.css', 'kieu.css']) { const s = doc(f);
    for (const m of s.matchAll(/[^{}]*\{[^{}]*background: var\(--(?:accent|sk-a)\)[^{}]*\}/g)) if (/[^-]color: (#fff|white)\b/.test(m[0])) sai.push(`${f}: ${m[0].trim().slice(0, 80)}`);
    for (const m of s.matchAll(/font(?:-size)?:[^;{}]*?\b(\d+(?:\.\d+)?)px/g)) if (+m[1] < 11 && !m[0].includes("calc(")) sai.push(`${f}: ${m[0]}`);
    if (/prefers-reduced-motion/.test(s)) sai.push(f + ': người dùng chọn mức chuyển động trong app, đừng ép bằng media query'); }
  assert.deepStrictEqual(sai, []);
});
test('điện thoại: CSS màu của mọi kiểu dựng được khi chưa tải kho theme', () => {
  const g = {}; g.window = g; g.document = { documentElement: { dataset: {} } }; g.CGMau = require('../src/mau.js'); const c = vm.createContext(g); vm.runInContext(fs.readFileSync(path.join(R, 'src/theme-core.js'), 'utf8'), c); assert.ok(g.CGTheme && !g.CGT);
  for (const k of S.L) for (const [v, b] of Object.entries(k.v)) { const s = S.css(g.CGTheme, k, b); assert.ok(s.includes('html[data-skin][data-skin]{') && /--accent:#[0-9a-f]{6}/i.test(s) && s.includes('--sk-a:') && !/undefined|NaN/.test(s), k.id + ' ' + v); }
});
test('điện thoại: ảnh đã vẽ chỉ gửi bản ghép, không kèm ảnh gốc còn chỗ chưa che', () => {
  const a = doc('app.js'); assert.match(a, /const sach = \(L\) => L\.map\(\(\{ t, d \}\) => \(\{ t, d \}\)\)/); assert.match(a, /api\('send', \{[^}]*imgs: sach\(imgs\)/); assert.match(a, /api\('new', \{[^}]*imgs: sach\(X\.imgs\)/);
});
