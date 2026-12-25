'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const C = require('../src/ap-core.js'), R = path.join(__dirname, '..'), rd = (f) => fs.readFileSync(path.join(R, f), 'utf8');

test('nền sống: mỗi nền trong danh sách có ảnh thu nhỏ, bảng màu đủ 20 màu và cảnh thật trong mã', () => {
  const w = {}; vm.runInNewContext(rd('src/live/list.js'), { window: w }); const files = /const FILES = \[([^\]]+)\]/.exec(rd('src/live/live.js'))[1].match(/[\w-]+/g), src = files.map((f) => rd(`src/live/${f}.js`)).join('\n');
  assert.equal(new Set(w.CGLiveList.map((x) => x[0])).size, w.CGLiveList.length);
  for (const [k, name, dark, c] of w.CGLiveList) { assert.ok(fs.existsSync(path.join(R, `assets/live/${k}.jpg`)), 'thiếu ảnh ' + k); assert.match(c, /^[0-9a-f]{120}$/, name); assert.ok(dark === 0 || dark === 1); if (!/^(matrix|cosmos)$/.test(k)) assert.ok(src.includes(`CGLive.add('${k}'`), 'thiếu cảnh ' + k); }
});

test('gói mô hình: đọc được, đủ đỉnh và chỉ số không trỏ ra ngoài', (t) => {
  const D = path.join(R, 'assets/live/mo-hinh'), ten = fs.readdirSync(D).filter((f) => f.endsWith('.js')); assert.ok(ten.includes('xuong.js')); if (ten.length < 7) t.diagnostic('thiếu gói không nằm trong git, chỉ kiểm: ' + ten.join(', '));
  for (const f of ten) {
    let g = null; vm.runInNewContext(fs.readFileSync(path.join(D, f), 'utf8'), { CGLive: { nap: (...a) => { g = a; } } }); assert.equal(g[0] + '.js', f); const m = g[1], u = zlib.gunzipSync(Buffer.from(g[2], 'base64')); assert.equal(u.length, m.nv * 20 + m.ni * 4, f);
    let h = 0; for (let i = 0; i < m.ni; i++) { const v = (h - u.readUInt32LE(m.nv * 20 + i * 4)) >>> 0; if (v >= m.nv) assert.fail(`${f}: chỉ số ${i} = ${v}`); if (v === h) h++; }
    for (const s of [...g[3], ...g[4]]) assert.equal(Buffer.from(s.slice(0, 24), 'base64').toString('latin1', 8, 12), 'WEBP', f);
  }
});

test('Lắp dần: tiến độ lấy từ Plan đang chạy', () => {
  const P = (state, st, o = {}) => ({ kind: 'project', run: { state }, proj: { approved: true, tasks: st.map((x) => ({ st: x })) }, ...o });
  assert.equal(C.progress([]), null); assert.equal(C.progress([P('idle', ['wait', 'wait'])]), null); assert.equal(C.progress([P('done', ['done', 'done'])]), null);
  assert.equal(C.progress([P('running', ['done', 'skip', 'run', 'wait'])]), .5); assert.equal(C.progress([P('running', ['wait', 'wait'])]), 0);
  assert.equal(C.progress([P('paused', ['done', 'ask']), P('running', ['done', 'done', 'done', 'run'])]), .75, 'Plan đang chạy được ưu tiên'); assert.equal(C.progress([P('paused', ['done', 'ask'])]), .5); assert.equal(C.progress([P('paused', ['wait', 'wait'])]), null);
  assert.equal(C.progress([{ kind: 'prompt', run: { state: 'running' } }, { ...P('running', ['run']), proj: { approved: false, tasks: [{ st: 'run' }] } }]), null);
});
