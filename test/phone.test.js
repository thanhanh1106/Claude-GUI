'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const make = require('../src/phone-main.js');
const { itemsOf, liveOf, userText, ipOk, hostOk, isPublicIp } = make;

test('chỉ nhận máy trong Tailscale, chính máy này; Wi-Fi nội bộ khi bật', () => {
  for (const ip of ['127.0.0.1', '::1', '100.100.20.30', '100.64.0.1', 'fd7a:115c:a1e0::1']) assert.ok(ipOk(ip, false), ip);
  for (const ip of ['192.168.1.5', '10.0.0.2', '172.16.0.1']) { assert.ok(!ipOk(ip, false), ip); assert.ok(ipOk(ip, true), ip); }
  for (const ip of ['8.8.8.8', '100.63.0.1', '100.128.0.1', '172.32.0.1', '192.169.0.1', '']) assert.ok(!ipOk(ip, true), ip);
});
test('chụp demo chỉ lấy ảnh / font từ máy chủ công khai', () => {
  for (const ip of ['8.8.8.8', '151.101.1.229', '2606:4700::1111']) assert.ok(isPublicIp(ip), ip);
  for (const ip of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '172.20.0.1', '100.100.20.30', '169.254.169.254', '0.0.0.0', '224.0.0.1', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'fd7a:115c:a1e0::1', 'fe80::1', '', 'a.com']) assert.ok(!isPublicIp(ip), ip);
});
test('Host lạ (tên miền trỏ về máy này) bị từ chối', () => {
  for (const x of ['100.100.20.30:8768', 'localhost:8768', '192.168.1.9:8768', '[::1]:8768', 'may-cong-ty:8768', 'may-cong-ty.tail1.ts.net']) assert.ok(hostOk(x, ['may-cong-ty', 'may-cong-ty.tail1.ts.net']), x);
  for (const x of ['evil.com', 'evil.com:8768', '100.100.20.30.evil.com', '8.8.8.8', '', undefined]) assert.ok(!hostOk(x, ['may-cong-ty', '']), String(x));
});
test('tin người dùng: bỏ phần ẩn, giữ lệnh', () => {
  assert.strictEqual(userText('<system-reminder>x</system-reminder>\nchào'), 'chào');
  assert.strictEqual(userText('[Gửi thêm trong lúc bạn đang làm] nhanh lên'), 'nhanh lên');
  assert.strictEqual(userText('[Claude GUI · /autopilot] làm X\n<cg-autopilot>dài</cg-autopilot>'), '/autopilot làm X');
  assert.strictEqual(userText('<command-name>/compact</command-name><command-args>gọn</command-args>'), '/compact gọn');
  for (const x of ['<local-command-stdout>a</local-command-stdout>', '[Request interrupted by user]', '<task-notification>x', '']) assert.strictEqual(userText(x), '');
});
test('lịch sử và sự kiện trực tiếp ra cùng một dạng; subagent, tin meta bị bỏ', () => {
  const a = { type: 'assistant', uuid: 'A', message: { content: [{ type: 'thinking', thinking: 'bí mật' }, { type: 'text', text: 'Xong' }, { type: 'tool_use', id: 'T1', name: 'Bash', input: { command: 'x'.repeat(9000) } }] } };
  const it = itemsOf(a);
  assert.deepStrictEqual(it.map((x) => x.k), ['a', 't']);
  assert.ok(it[1].i.command.length < 1600);
  assert.ok(!JSON.stringify(it).includes('bí mật'));
  assert.deepStrictEqual(liveOf(a), it);
  assert.deepStrictEqual(itemsOf({ ...a, isSidechain: true }), []);
  assert.deepStrictEqual(liveOf({ ...a, parent_tool_use_id: 'T0' }), []);
  assert.deepStrictEqual(itemsOf({ type: 'user', isMeta: true, message: { content: 'x' } }), []);
  const r = itemsOf({ type: 'user', uuid: 'U', message: { content: [{ type: 'tool_result', tool_use_id: 'T1', is_error: true, content: [{ type: 'text', text: 'hỏng' }] }] } });
  assert.deepStrictEqual(r, [{ k: 'r', id: 'T1', ok: false, x: 'hỏng' }]);
  const w = itemsOf({ type: 'user', uuid: 'U', toolUseResult: { type: 'update', structuredPatch: [{ lines: [' a', '-b', '+c', '+d'] }] }, message: { content: [{ type: 'tool_result', tool_use_id: 'T1', content: 'ok' }] } }); assert.deepStrictEqual(w[0].d, [2, 1]);
  assert.strictEqual(itemsOf({ type: 'user', toolUseResult: { type: 'create', structuredPatch: [] }, message: { content: [{ type: 'tool_result', tool_use_id: 'T1', content: 'ok' }] } })[0].d, undefined);
  assert.deepStrictEqual(liveOf({ type: 'stream_event', event: { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'a' } } }), [{ k: 'd', i: 1, x: 'a' }]);
  assert.deepStrictEqual(liveOf({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'a' } } }), []);
});

// ----- máy chủ thật trên cổng tạm -----
const SID = '00000000-0000-4000-8000-000000000001';
function boot(set = {}) {
  const W = { settings: { phOn: true, ...set }, asks: [], notes: [], subs: new Set() };
  const root = path.join(__dirname, '..');
  W.ph = make({ settings: () => W.settings, save: (o) => Object.assign(W.settings, o), ask: async (op, d) => { W.asks.push([op, d]); return op === 'home' ? { ok: true, sess: [], plans: [], dirs: [], lim: [] } : op === 'chat' ? (d.sid === SID ? { ok: true, title: 'x' } : { ok: false, error: 'không có' }) : { ok: true }; }, notify: (k, d) => W.notes.push([k, d]),
    tail: async () => ({ entries: [{ type: 'user', uuid: 'u', message: { content: 'chào' } }], offset: 0 }), chunk: async () => ({ start: 0, entries: [] }), subs: (_s, s, on) => (on ? W.subs.add(s) : W.subs.delete(s)), names: () => ['pc'], tsIp: () => '', version: '1', dir: path.join(root, 'src/phone'), nm: path.join(root, 'node_modules'), assets: path.join(root, 'assets') });
  W.srv = http.createServer(W.ph._handle);
  W.req = (method, p, { body, cookie, headers = {}, host } = {}) => new Promise((ok, no) => { const port = W.srv.address().port, r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: host || '127.0.0.1:' + port, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json', 'x-cg': '1' } : {}), ...headers } }, (s) => { let t = ''; if (!headers['Accept-Encoding']) s.setEncoding('utf8'); if (p.startsWith('/api/events')) return ok({ st: s.statusCode, s, r }); s.on('data', (c) => { t += c; }); s.on('end', () => { let j = null; try { j = JSON.parse(t); } catch {} ok({ st: s.statusCode, h: s.headers, t, j }); }); }); r.on('error', no); if (body) r.write(JSON.stringify(body)); r.end(); });
  W.pair = async (name = 'iPhone') => { const c = W.ph.newCode().code, r = await W.req('POST', '/api/pair', { body: { code: c, name } }); return { r, code: c, cookie: String(r.h['set-cookie'] || '').split(';')[0] }; };
  return new Promise((ok) => W.srv.listen(0, '127.0.0.1', () => ok(W)));
}
const end = (W) => { W.ph.stop(); W.srv.close(); W.srv.closeAllConnections(); };

test('chưa ghép thì chỉ xem được trang tĩnh; ghép xong mới vào được', async () => {
  const W = await boot(); try {
    assert.strictEqual((await W.req('GET', '/')).st, 200);
    for (const p of ['/api/home', '/api/chat?sid=' + SID, '/api/old?sid=' + SID]) assert.strictEqual((await W.req('GET', p)).st, 401, p);
    for (const p of ['/api/send', '/api/new', '/api/perm', '/api/stop', '/api/plan', '/api/leave']) assert.strictEqual((await W.req('POST', p, { body: { sid: SID } })).st, 401, p);
    assert.strictEqual(W.asks.length, 0, 'chưa ghép thì không chạm tới cửa sổ chính');
    const { r, cookie } = await W.pair();
    assert.strictEqual(r.st, 200); assert.match(r.h['set-cookie'][0], /HttpOnly; SameSite=Strict/);
    assert.ok(!r.t.includes('cgp_'), 'khoá không nằm trong nội dung trả về');
    assert.ok(!JSON.stringify(W.settings).includes(cookie.slice(5)), 'máy tính chỉ giữ mã băm');
    assert.strictEqual((await W.req('GET', '/api/home', { cookie })).st, 200);
    const c = await W.req('GET', '/api/chat?sid=' + SID, { cookie }); assert.strictEqual(c.j.items[0].x, 'chào');
    assert.strictEqual((await W.req('GET', '/api/chat?sid=../../x', { cookie })).st, 400);
    assert.strictEqual((await W.req('GET', '/api/home', { cookie: cookie.slice(0, -1) + 'x' })).st, 401);
  } finally { end(W); }
});
test('mã dùng một lần, sai 5 lần thì huỷ, sai 10 lần thì chặn máy đó', async () => {
  const W = await boot(); try {
    const { code } = await W.pair();
    assert.strictEqual((await W.req('POST', '/api/pair', { body: { code } })).st, 401, 'mã đã dùng');
    const c2 = W.ph.newCode().code;
    for (let i = 0; i < 5; i++) assert.strictEqual((await W.req('POST', '/api/pair', { body: { code: 'AAAAAAAA' } })).st, 401);
    assert.strictEqual((await W.req('POST', '/api/pair', { body: { code: c2 } })).st, 401, 'mã bị huỷ sau 5 lần đoán');
    for (let i = 0; i < 4; i++) await W.req('POST', '/api/pair', { body: { code: 'BBBBBBBB' } });
    assert.strictEqual((await W.req('POST', '/api/pair', { body: { code: W.ph.newCode().code } })).st, 429);
  } finally { end(W); }
});
test('trang lạ không mượn được cookie: thiếu x-cg, Origin khác, Host khác', async () => {
  const W = await boot(); try {
    const { cookie } = await W.pair(), body = { sid: SID, text: 'x' }, n = W.asks.length;
    assert.strictEqual((await W.req('POST', '/api/send', { cookie, body, headers: { 'x-cg': '' } })).st, 403);
    assert.strictEqual((await W.req('POST', '/api/send', { cookie, body, headers: { Origin: 'http://evil.com' } })).st, 403);
    assert.strictEqual((await W.req('POST', '/api/send', { cookie, body, headers: { Origin: 'null' } })).st, 403);
    assert.strictEqual((await W.req('GET', '/api/home', { cookie, host: 'evil.com' })).st, 421);
    assert.strictEqual(W.asks.length, n);
    assert.strictEqual((await W.req('POST', '/api/send', { cookie, body })).st, 200);
    assert.strictEqual(W.asks.at(-1)[1].from, 'iPhone');
  } finally { end(W); }
});
test('tắt duyệt quyền từ điện thoại thì máy chủ từ chối, không chỉ ẩn nút', async () => {
  const W = await boot({ phPerm: false }); try { const { cookie } = await W.pair(); assert.strictEqual((await W.req('POST', '/api/perm', { cookie, body: { sid: SID, id: 'x', act: 'allow' } })).st, 403); assert.ok(!W.asks.some((a) => a[0] === 'perm')); } finally { end(W); }
});
test('đường dẫn lạ không đọc được tệp trên máy', async () => {
  const W = await boot(); try { for (const p of ['/../main.js', '/..%2fmain.js', '/huong-dan/../../package.json', '/huong-dan/..%5c..%5cpackage.json', '/app.js/../../package.json', '/package.json']) assert.strictEqual((await W.req('GET', p)).st, 404, p); assert.match((await W.req('GET', '/')).h['content-security-policy'], /default-src 'none'/); } finally { end(W); }
});
test('gỡ điện thoại: ngắt ngay luồng đang mở và cookie hết hiệu lực', async () => {
  const W = await boot(); try {
    const { cookie } = await W.pair(), e = await W.req('GET', '/api/events?sid=' + SID, { cookie });
    let t = ''; e.s.on('data', (c) => { t += c; }); const closed = new Promise((ok) => e.s.on('close', ok));
    await new Promise((r) => setTimeout(r, 40)); assert.strictEqual(W.subs.size, 1);
    [...W.subs][0].phone({ type: 'gui_busy', v: true }); W.ph.push({ sess: [], a: 1 }); await new Promise((r) => setTimeout(r, 40));
    assert.match(t, /"k":"busy","v":true/); assert.match(t, /"k":"home"/);
    W.ph.remove(Object.keys(W.settings.phDevs)[0]); await closed;
    assert.match(t, /"k":"bye"/); assert.strictEqual((await W.req('GET', '/api/home', { cookie })).st, 401);
    await new Promise((r) => setTimeout(r, 20)); assert.strictEqual(W.subs.size, 0);
  } finally { end(W); }
});
test('luồng nén gzip vẫn báo "đã gỡ" trước khi đóng', async () => {
  const W = await boot(); try {
    const { cookie } = await W.pair(), e = await W.req('GET', '/api/events', { cookie, headers: { 'Accept-Encoding': 'gzip' } });
    assert.strictEqual(e.s.headers['content-encoding'], 'gzip');
    const z = require('node:zlib').createGunzip(); let t = ''; z.on('data', (c) => { t += c; }); const closed = new Promise((ok) => z.on('close', ok)); e.s.pipe(z);
    await new Promise((r) => setTimeout(r, 40)); W.ph.remove(Object.keys(W.settings.phDevs)[0]); await closed;
    assert.match(t, /"k":"hi"/); assert.match(t, /"k":"bye"/);
  } finally { end(W); }
});
test('hướng dẫn mở được khi chưa ghép, ảnh trong trang đều có thật', async () => {
  const W = await boot(); try {
    const r = await W.req('GET', '/huong-dan'); assert.strictEqual(r.st, 302); assert.strictEqual(r.h.location, '/huong-dan/');
    const g = await W.req('GET', '/huong-dan/'); assert.strictEqual(g.st, 200); assert.ok(!/<script/i.test(g.t));
    const imgs = [...g.t.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]); assert.ok(imgs.length >= 6);
    for (const i of imgs) assert.strictEqual((await W.req('GET', '/huong-dan/' + i)).st, 200, i);
    for (const a of g.t.matchAll(/href="#([^"]+)"/g)) assert.ok(g.t.includes('id="' + a[1] + '"'), a[1]);
  } finally { end(W); }
});
test('tắt duyệt từ điện thoại thì cũng không duyệt được Plan; thao tác khác vẫn được', async () => {
  const W = await boot({ phPerm: false }); try {
    const { cookie } = await W.pair();
    for (const act of ['approve', 'apply', 'applyRun', 'arbApply', 'taskEdit', 'taskAdd', 'setArb']) assert.strictEqual((await W.req('POST', '/api/plan', { cookie, body: { id: 'p', act } })).st, 403, act);
    assert.strictEqual(W.asks.length, 0);
    for (const act of ['stop', 'dropPending', 'taskPause', 'taskMsg', 'setPar']) assert.strictEqual((await W.req('POST', '/api/plan', { cookie, body: { id: 'p', act } })).st, 200, act);
  } finally { end(W); }
});
