'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const make = require('../src/phone-main.js');
const { countOf, inject, secret, cleanName, kindOf, shownIn } = require('../src/phone-files.js');
const SID = '00000000-0000-4000-8000-000000000001', SID2 = '00000000-0000-4000-8000-000000000002';
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', pdf: 'application/pdf', md: 'text/plain', txt: 'text/plain', mp4: 'video/mp4' };

// một dự án thật trong thư mục tạm + nhật ký session có ghi / sửa / đọc tệp
function world(set = {}) {
  const T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'cgph-'))), W = { T, asks: [], shots: [], settings: { phOn: true, ...set } }, P = (...a) => path.join(T, ...a);
  const put = (p, t) => { fs.mkdirSync(path.dirname(P(p)), { recursive: true }); fs.writeFileSync(P(p), t); return P(p); };
  W.P = P; W.put = put;
  put('du-an/demo.html', '<!doctype html><html><head><title>x</title></head><body><script src="lib/a.js"></script></body></html>'); put('du-an/lib/a.js', 'let a=1'); put('du-an/du-lieu.json', '{"a":1}'); put('du-an/.env', 'KEY=bimat'); put('du-an/.git/config', '[x]');
  put('du-an/README.md', '# Chào\n![](anh.png)'); put('du-an/bao-cao.pdf', '%PDF-1.4 0123456789'); put('du-an/anh.png', Buffer.from('89504e470d0a1a0a', 'hex')); put('du-an/xau.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'); put('du-an/src/a.cs', 'mot\nhai moi\nba\n'); put('du-an/nhi-phan.dat', Buffer.from([1, 0, 2]));
  put('ngoai/bi-mat.txt', 'khong duoc xem'); put('ngoai/duoc-doc.txt', 'session da doc'); put('ngoai2/ghi.html', '<b>ghi</b>'); put('ngoai2/canh.js', '1');
  const id = (n) => 'toolu_' + n, use = (n, name, input) => JSON.stringify({ type: 'assistant', timestamp: '2026-01-02T03:04:05Z', message: { content: [{ type: 'tool_use', id: id(n), name, input }] } }), res = (n, o = {}) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id(n), is_error: !!o.err, content: 'ok' }] }, ...(o.r ? { toolUseResult: o.r } : {}) });
  W.log = put(`log/${SID}.jsonl`, [use(1, 'Read', { file_path: P('ngoai/duoc-doc.txt') }), res(1), use(2, 'Write', { file_path: P('ngoai2/ghi.html'), content: '<b>ghi</b>\n' }), res(2),
    use(3, 'Edit', { file_path: P('du-an/src/a.cs'), old_string: 'hai', new_string: 'hai moi' }), res(3, { r: { structuredPatch: [{ oldStart: 1, newStart: 1, lines: [' mot', '-hai', '+hai moi', ' ba'] }] } }),
    use(4, 'Edit', { file_path: P('du-an/README.md'), old_string: 'a', new_string: 'b' }), res(4, { err: true })].join('\n') + '\n'); W.use = use; W.res = res;
  put(`log/${SID}/subagents/agent-x.jsonl`, [use(9, 'Write', { file_path: P('du-an/lib/a.js'), content: 'let a=1\nlet b=2\n' }), res(9)].join('\n') + '\n');
  const root = path.join(__dirname, '..');
  W.ph = make({ settings: () => W.settings, save: (o) => Object.assign(W.settings, o), ask: async (op, d) => { W.asks.push([op, d]); return op === 'find' ? { ok: true, a: [], b: d.hits } : { ok: true, sid: SID }; }, notify() {}, tail: async () => ({ entries: [] }), chunk: async () => ({ entries: [] }), subs() {}, names: () => ['pc'], tsIp: () => '', version: '1', dir: path.join(root, 'src/phone'), nm: path.join(root, 'node_modules'), assets: path.join(root, 'assets'),
    find: async () => ({ groups: [{ sid: SID, n: 2, hits: [{ pre: 'a', hit: 'b', post: 'c' }, {}] }] }),
    files: { sess: (sid) => (sid === SID ? { file: W.log, cwd: P('du-an') } : null), mime: MIME, staticCsp: "default-src 'self'; script-src 'none'", mayRun: (f) => W.run !== false && f.startsWith(P('du-an')), home: P('nha', 'toi'), thumb: () => null, upDir: P('nhan'),
      resolve: async (b, p, hints) => { for (const x of [path.resolve(b, p.replace(/:\d+$/, '')), ...hints.filter((y) => y.toLowerCase().endsWith(path.sep + p.toLowerCase()))]) { try { const st = fs.statSync(x); return { ok: true, path: x, isDir: st.isDirectory(), line: +((/:(\d+)$/.exec(p) || [])[1] || 0) }; } catch {} } return { ok: false }; },
      shot: async (u, w, h) => { const r = await W.req('GET', new URL(u).pathname); W.shots.push({ u, w, h, r }); return 'QUJD'; } } });
  W.srv = http.createServer(W.ph._handle);
  W.req = (method, p, { body, raw, cookie, headers = {} } = {}) => new Promise((ok, no) => { const port = W.srv.address().port, r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: '127.0.0.1:' + port, ...(cookie ? { Cookie: cookie } : {}), ...(body || raw != null ? { 'x-cg': '1' } : {}), ...headers } }, (s) => { const a = []; s.on('data', (c) => a.push(c)); s.on('end', () => { let b = Buffer.concat(a); if (s.headers['content-encoding'] === 'gzip') b = zlib.gunzipSync(b); const t = b.toString('utf8'); let j = null; try { j = JSON.parse(t); } catch {} ok({ st: s.statusCode, h: s.headers, t, j }); }); }); r.on('error', no); if (body) r.write(JSON.stringify(body)); if (raw != null) r.write(raw); r.end(); });
  W.end = () => { W.ph.stop(); W.srv.close(); W.srv.closeAllConnections(); fs.rmSync(T, { recursive: true, force: true }); };
  return new Promise((ok) => W.srv.listen(0, '127.0.0.1', async () => { const c = W.ph.newCode().code, r = await W.req('POST', '/api/pair', { body: { code: c, name: 'iPhone' } }); W.ck = String(r.h['set-cookie']).split(';')[0]; W.get = (p, o = {}) => W.req('GET', p, { cookie: W.ck, ...o }); W.file = (p, x = '') => W.get(`/api/file?sid=${SID}&p=${encodeURIComponent(p)}${x}`); ok(W); }));
}
const using = (name, fn, set) => test(name, async () => { const W = await world(set); try { await fn(W); } finally { W.end(); } });

test('đếm dòng thêm bớt, loại tệp, tên tệp nhận từ điện thoại', () => {
  assert.deepStrictEqual(countOf('Edit', { old_string: 'a\nb\nc', new_string: 'a\nX\nY\nc' }), [2, 1]);
  assert.deepStrictEqual(countOf('Write', { content: 'a\nb\n' }), [2, 0]);
  assert.deepStrictEqual(countOf('MultiEdit', { edits: [{ old_string: 'a', new_string: 'b' }, { old_string: '', new_string: 'c' }] }), [2, 1]);
  assert.deepStrictEqual(countOf('Edit', {}), [0, 0]);
  assert.deepStrictEqual(['a.HTML', 'b.pdf', 'c.md', 'd.png', 'e.mp4', 'f.cs'].map(kindOf), ['html', 'pdf', 'md', 'img', 'vid', 'code']);
  assert.strictEqual(cleanName('../../x/ảnh chụp.png'), 'ảnh chụp.png'); assert.strictEqual(cleanName('C:\\Windows\\a.txt'), 'a.txt'); assert.strictEqual(cleanName('.env'), 'env'); assert.strictEqual(cleanName('con.txt'), '_con.txt'); assert.strictEqual(cleanName('a?.pdf. '), 'a_.pdf'); assert.strictEqual(cleanName(''), 'tep');
  for (const x of ['.env', '.env.local', 'prod.env', 'a/.git/config', '.git-credentials', '.mcp.json', 'x/id_rsa', 'k.pem', '.claude/settings.local.json', 'secrets.json', 'db-password.txt', 'secrets/a.json', 'appsettings.Production.json']) assert.ok(secret(x), x);
  for (const x of ['a/environment.js', 'demo.html', 'forgot-password.html', 'gitlab.css', 'tokens.json']) assert.ok(!secret(x), x);
});
test('đoạn chèn vào demo nằm ngay sau <head>, trang không có head vẫn chạy', () => {
  const a = inject('<!doctype html><html lang="vi"><head data-x="1"><title>t</title></head>'); assert.match(a, /<head data-x="1"><script>\(function/); assert.ok(a.indexOf('<!doctype') === 0);
  assert.match(inject('<!doctype html><p>a'), /^<!doctype html><script>/); assert.match(inject('<p>a'), /^<script>/);
  const js = /<script>([\s\S]*)<\/script>/.exec(inject(''))[1]; assert.doesNotThrow(() => new Function(js)); assert.ok(!/<\/script/i.test(js));
});
using('chưa ghép máy thì không đọc được tệp nào', async (W) => {
  for (const p of [`/api/file?sid=${SID}&p=demo.html`, `/api/files?sid=${SID}`, `/api/diff?sid=${SID}&p=x`, `/api/raw?sid=${SID}&p=anh.png`, '/api/cmds', '/api/find?q=a']) assert.strictEqual((await W.req('GET', p)).st, 401, p);
  for (const p of ['/api/up?n=a', '/api/shot', '/api/files', '/api/pref', '/api/rename']) assert.strictEqual((await W.req('POST', p, { body: {} })).st, 401, p);
  assert.strictEqual((await W.req('GET', '/v/abc/demo.html')).st, 404);
});
using('chỉ mở được tệp trong phạm vi của session', async (W) => {
  assert.strictEqual((await W.file('demo.html')).j.k, 'html');
  assert.strictEqual((await W.file('README.md')).j.text.slice(0, 6), '# Chào');
  const c = (await W.file('src/a.cs:2')).j; assert.strictEqual(c.line, 2); assert.deepStrictEqual([c.add, c.del, c.d], [1, 1, 'src']);
  assert.strictEqual((await W.file(W.P('ngoai/duoc-doc.txt'))).j.text, 'session da doc', 'tệp session đã đọc');
  assert.strictEqual((await W.file('ghi.html')).j.k, 'html', 'tệp session đã ghi ở thư mục khác');
  assert.strictEqual((await W.file('nhi-phan.dat')).j.k, 'bin');
  for (const p of [W.P('ngoai/bi-mat.txt'), '../ngoai/bi-mat.txt', W.log, __filename]) { const r = await W.file(p); assert.strictEqual(r.st, 403, p); assert.ok(!r.t.includes('khong duoc')); }
  assert.strictEqual((await W.file('khong-co.txt')).st, 404); assert.strictEqual((await W.file('src')).st, 400);
  assert.strictEqual((await W.get(`/api/file?sid=${SID2}&p=${encodeURIComponent(W.P('du-an/demo.html'))}`)).st, 403, 'session khác');
  for (const p of ['file:////may-la/share/x.html', 'file%3A////may-la/share/x.html', 'FILE://may-la/x', '`file:////may-la/x`']) assert.strictEqual((await W.file(p)).st, 403, p);
  if (process.platform === 'win32') for (const p of ['\\\\may-la\\share\\x.html', '//may-la/share/x.html', '%5C%5Cmay-la%5Cshare%5Cx', '\\\\?\\C:\\Windows\\win.ini']) assert.strictEqual((await W.file(p)).st, 403, p);
});
using('ảnh, PDF Claude ghi đường dẫn đầy đủ trong câu trả lời thì mở được, dù do lệnh tạo ra', async (W) => {
  const A = W.put('chup/a.png', Buffer.from('89504e470d0a1a0a', 'hex')), B = W.put('chup/b.png', 'x'), C = W.put('chup/c.txt', 'chu'), D = W.put('chup/d.pdf', '%PDF-1.4'), E = W.put('chup/.env/e.png', 'x'), F = W.put('chup/f.png', 'x');
  const noi = (type, text, o = {}) => fs.appendFileSync(W.log, JSON.stringify({ type, ...o, message: { content: [{ type: 'text', text }] } }) + '\n');
  assert.strictEqual((await W.file(A)).st, 403, 'chưa nhắc tới');
  noi('user', 'xem `' + B + '`'); noi('assistant', 'xem `' + F + '`', { isSidechain: true }); noi('assistant', `Ảnh \`${A}\`, chữ \`${C}\`, [báo cáo](${D.replace(/\\/g, '/')}), \`${E}\``);
  assert.strictEqual((await W.file(A)).j.k, 'img'); assert.strictEqual((await W.file('a.png')).j.k, 'img', 'lần sau chỉ ghi tên'); assert.strictEqual((await W.file(D)).j.k, 'pdf');
  assert.strictEqual((await W.get(`/api/raw?sid=${SID}&p=${encodeURIComponent(A)}`)).st, 200);
  for (const p of [B, C, E, F]) assert.strictEqual((await W.file(p)).st, 403, p);
  if (process.platform === 'win32') { assert.deepStrictEqual(shownIn('`/c/x/a.png`'), ['C:\\x\\a.png']); assert.deepStrictEqual(shownIn('`\\\\may-la\\s\\a.png` `//may/s/a.png` `a.png` `C:\\x\\a.txt:b.png`'), []); }
});
using('ảnh nhắc tới là đường tắt sang tệp khác thì không theo', async (W) => {
  fs.symlinkSync(W.P('ngoai'), W.P('tat2'), 'junction'); W.put('ngoai/rieng.png', 'x'); const p = path.join(W.P('tat2'), 'rieng.png');
  fs.appendFileSync(W.log, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '`' + p + '`' }] } }) + '\n'); assert.strictEqual((await W.file(p)).st, 403);
});
using('đường tắt (junction) trỏ ra ngoài thì không theo', async (W) => {
  fs.symlinkSync(W.P('ngoai'), W.P('du-an/tat'), 'junction');
  assert.strictEqual((await W.file('tat/bi-mat.txt')).st, 403);
  const u = (await W.file('demo.html')).j.u; assert.strictEqual((await W.req('GET', u.replace('demo.html', 'tat/bi-mat.txt'))).st, 404);
});
using('demo HTML: chạy trong khung cách ly, lấy được tệp kèm, không lấy được tệp bí mật', async (W) => {
  const u = (await W.file('demo.html')).j.u; assert.match(u, /^\/v\/[\w-]{32}\/demo\.html$/);
  const r = await W.req('GET', u); assert.strictEqual(r.st, 200); assert.match(r.h['content-security-policy'], /^sandbox allow-scripts/); assert.ok(!/allow-same-origin|allow-top-navigation|allow-popups/.test(r.h['content-security-policy'])); assert.ok(!r.h['set-cookie']); assert.ok(r.t.includes("d.cg !== 'snap'"));
  const at = (p) => W.req('GET', u.replace('demo.html', p));
  const js = await at('lib/a.js'); assert.strictEqual(js.t, 'let a=1'); assert.strictEqual(js.h['access-control-allow-origin'], '*'); assert.match(js.h['content-type'], /javascript/);
  for (const p of ['.env', '.ENV', '.git/config', 'lib/%2e%2e/.env', '.env::$DATA', '.env.']) assert.ok([400, 403, 404].includes((await at(p)).st), p);
  for (const p of ['..%2fngoai%2fbi-mat.txt', '..%5cngoai%5cbi-mat.txt', '%2e%2e/%2e%2e/x', encodeURIComponent(W.P('ngoai/bi-mat.txt'))]) { const x = await at(p); assert.ok(x.st >= 400, p); assert.ok(!x.t.includes('khong duoc')); }
  assert.match((await at('xau.svg')).h['content-security-policy'], /^sandbox/);
  for (const p of ['src/a.cs', 'nhi-phan.dat', '.mcp.json', 'prod.env', 'secrets.json']) { if (!fs.existsSync(W.P('du-an', p))) W.put('du-an/' + p, 'bi mat'); assert.strictEqual((await at(p)).st, 403, p); }
  assert.strictEqual((await at('du-lieu.json')).st, 200);
  W.put('du-an/.claude/worktrees/x/demo2.html', '<p>'); W.put('du-an/.claude/worktrees/x/b.js', '1'); W.put('du-an/.claude/cau-hinh.json', '{}'); const u2 = (await W.file('.claude/worktrees/x/demo2.html')).j.u; assert.strictEqual((await W.req('GET', u2.replace('demo2.html', 'b.js'))).st, 200, 'demo trong thư mục ẩn vẫn lấy được tệp cạnh nó'); assert.strictEqual((await W.req('GET', u2.replace('worktrees/x/demo2.html', 'cau-hinh.json'))).st, 403);
  const g = await W.req('GET', u, { headers: { 'Accept-Encoding': 'gzip' } }); assert.strictEqual(g.h['content-encoding'], 'gzip'); assert.ok(g.t.includes('<title>x</title>'));
  assert.strictEqual((await W.req('POST', u, { body: {} })).st, 405);
});
using('từ trong demo không gọi được API ra lệnh', async (W) => {
  const n = W.asks.length;
  for (const headers of [{ Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) for (const p of ['/api/home', `/api/chat?sid=${SID}`, '/api/events', `/api/file?sid=${SID}&p=demo.html`]) assert.strictEqual((await W.get(p, { headers })).st, 403, p);
  assert.strictEqual((await W.req('POST', '/api/send', { cookie: W.ck, body: { sid: SID, text: 'x' }, headers: { Origin: 'null' } })).st, 403); assert.strictEqual(W.asks.length, n);
  assert.match((await W.req('GET', '/')).h['x-frame-options'], /DENY/);
});
using('gỡ điện thoại thì mọi đường dẫn tệp đang mở hết hiệu lực', async (W) => {
  const u = (await W.file('demo.html')).j.u; assert.strictEqual((await W.req('GET', u)).st, 200); W.ph.remove(Object.keys(W.settings.phDevs)[0]); assert.strictEqual((await W.req('GET', u)).st, 404);
});
using('mã mở tệp thường chỉ mở đúng tệp đó; demo không lấy được tệp người dùng mở riêng', async (W) => {
  const u = (await W.file('.env')).j.u, d = (await W.file('demo.html')).j.u; assert.strictEqual((await W.req('GET', u + '?dl=1')).t, 'KEY=bimat'); assert.strictEqual((await W.req('GET', u.replace('.env', 'demo.html'))).st, 403); assert.strictEqual((await W.req('GET', d.replace('demo.html', '.env'))).st, 403);
});
using('xin đọc / ghi mà bị từ chối thì không mở thêm phạm vi', async (W) => {
  const p = W.P('ngoai/bi-mat.txt'); fs.appendFileSync(W.log, [W.use(20, 'Read', { file_path: p }), W.res(20, { err: true }), W.use(21, 'Write', { file_path: W.P('ngoai/x.txt'), content: 'a' }), W.res(21, { err: true }), W.use(22, 'Read', { file_path: p })].join('\n') + '\n');
  assert.strictEqual((await W.file(p)).st, 403); fs.appendFileSync(W.log, W.res(22) + '\n'); assert.strictEqual((await W.file(p)).st, 200, 'đọc xong thật thì xem được');
});
using('gỡ điện thoại lúc đang tải tệp thì cắt ngay', async (W) => {
  W.put('du-an/to.bin', Buffer.alloc(40e6, 1)); const u = (await W.file('to.bin')).j.u; let n = 0;
  await new Promise((ok) => { const r = http.get({ host: '127.0.0.1', port: W.srv.address().port, path: u, headers: { Host: '127.0.0.1' } }, (s) => { s.on('data', (c) => { const f = !n; n += c.length; if (f) { s.pause(); W.ph.remove(Object.keys(W.settings.phDevs)[0]); setTimeout(() => s.resume(), 50); } }); s.on('error', ok); s.on('close', ok); }); r.on('error', ok); }); assert.ok(n < 40e6, 'nhận ' + n);
});
using('trang chưa được tin thì chỉ hiện tĩnh, bấm cho chạy mới có script', async (W) => {
  W.run = false; const a = (await W.file('demo.html')).j; assert.strictEqual(a.stat, 1); const r = await W.req('GET', a.u); assert.match(r.h['content-security-policy'], /script-src 'none'.*sandbox$/); assert.ok(!r.t.includes("'snap'"));
  const b = (await W.file('demo.html', '&run=1')).j; assert.ok(!b.stat); assert.notStrictEqual(a.u, b.u); assert.match((await W.req('GET', b.u)).h['content-security-policy'], /^sandbox allow-scripts/);
});
using('PDF đọc theo đoạn; lưu về có tên tệp', async (W) => {
  const u = (await W.file('bao-cao.pdf')).j.u, r = await W.req('GET', u, { headers: { Range: 'bytes=0-3' } }); assert.strictEqual(r.st, 206); assert.strictEqual(r.t, '%PDF'); assert.strictEqual(r.h['content-range'], 'bytes 0-3/19'); assert.strictEqual(r.h['content-type'], 'application/pdf');
  assert.strictEqual((await W.req('GET', u, { headers: { Range: 'bytes=-4' } })).t, '6789'); assert.strictEqual((await W.req('GET', u, { headers: { Range: 'bytes=99-' } })).st, 416);
  W.put('du-an/báo cáo.txt', 'x'); const d = await W.req('GET', (await W.file('báo cáo.txt')).j.u + '?dl=1'); assert.match(d.h['content-disposition'], /^attachment; .*filename\*=UTF-8''b%C3%A1o%20c%C3%A1o\.txt$/);
});
using('ảnh trong chat: chỉ trả ảnh, SVG không chạy script', async (W) => {
  const r = await W.get(`/api/raw?sid=${SID}&p=anh.png`); assert.strictEqual(r.st, 200); assert.strictEqual(r.h['content-type'], 'image/png');
  assert.match((await W.get(`/api/raw?sid=${SID}&p=xau.svg`)).h['content-security-policy'], /default-src 'none'.*sandbox$/);
  for (const p of ['demo.html', 'du-lieu.json', '.env']) assert.strictEqual((await W.get(`/api/raw?sid=${SID}&p=${p}`)).st, 415, p);
});
using('danh sách tệp và các lần sửa: bỏ lần hỏng, tính cả subagent, đọc tiếp phần mới', async (W) => {
  const L = (await W.get('/api/files?sid=' + SID)).j.files, by = (n) => L.find((f) => f.n === n); assert.deepStrictEqual(L.map((f) => f.n).sort(), ['a.cs', 'a.js', 'ghi.html']); assert.deepStrictEqual([by('a.js').add, by('a.cs').add, by('a.cs').del], [2, 1, 1]);
  const d = (await W.get(`/api/diff?sid=${SID}&p=${encodeURIComponent(W.P('du-an/src/a.cs'))}`)).j; assert.deepStrictEqual(d.h[0].x, [' mot', '-hai', '+hai moi', ' ba']); assert.strictEqual(d.h[0].l, 1);
  assert.strictEqual((await W.get(`/api/diff?sid=${SID}&p=${encodeURIComponent(W.P('ngoai/bi-mat.txt'))}`)).st, 404);
  const x = W.use(5, 'Write', { file_path: W.P('du-an/README.md'), content: '1\n2\n3\n' }) + '\n' + W.res(5) + '\n'; fs.appendFileSync(W.log, x.slice(0, 90)); await W.get('/api/files?sid=' + SID); fs.appendFileSync(W.log, x.slice(90)); // dòng ghi dở
  assert.strictEqual((await W.get('/api/files?sid=' + SID)).j.files.find((f) => f.n === 'README.md').add, 3);
  const y = W.use(8, 'Write', { file_path: W.P('du-an/README.md'), content: '1\n2\n3\n4\n' }) + '\n' + W.res(8, { r: { type: 'update', structuredPatch: [{ oldStart: 3, newStart: 3, lines: [' 3', '+4'] }] } }) + '\n'; fs.appendFileSync(W.log, y); assert.strictEqual((await W.get('/api/files?sid=' + SID)).j.files.find((f) => f.n === 'README.md').add, 4, 'ghi đè chỉ tính dòng thật sự đổi');
  const long = fs.readFileSync(W.log).length; fs.writeFileSync(W.P('du-an/dai.txt'), 'a'); fs.writeFileSync(W.log, W.use(7, 'Write', { file_path: W.P('du-an/dai.txt'), content: 'a'.repeat(long) }) + '\n' + W.res(7) + '\n'); assert.deepStrictEqual((await W.get('/api/files?sid=' + SID)).j.files.map((f) => f.n).sort(), ['a.js', 'dai.txt'], 'nhật ký bị thay bằng nội dung dài hơn');
  fs.writeFileSync(W.log, W.use(6, 'Write', { file_path: W.P('du-an/moi.txt'), content: 'a' }) + '\n' + W.res(6) + '\n'); fs.writeFileSync(W.P('du-an/moi.txt'), 'a');
  assert.deepStrictEqual((await W.get('/api/files?sid=' + SID)).j.files.map((f) => f.n).sort(), ['a.js', 'moi.txt'], 'nhật ký bị cắt ngắn thì đọc lại từ đầu');
  const m = (await W.req('POST', '/api/files', { cookie: W.ck, body: { sid: SID, ps: ['demo.html', 'khong-co.md', W.P('ngoai/bi-mat.txt')] } })).j.files; assert.deepStrictEqual(Object.keys(m), ['demo.html']);
});
using('gửi tệp: điện thoại chỉ đưa mã, máy chủ điền đường dẫn', async (W) => {
  const r = await W.req('POST', '/api/up?n=' + encodeURIComponent('../../hợp đồng.pdf'), { cookie: W.ck, raw: 'noi dung' }); assert.strictEqual(r.st, 200); assert.strictEqual(r.j.n, 'hợp đồng.pdf'); assert.ok(!r.t.includes(W.T.slice(3)));
  assert.strictEqual((await W.req('POST', '/api/send', { cookie: W.ck, body: { sid: SID, text: 'a', files: [r.j.id] } })).st, 200); const f = W.asks.at(-1)[1].files[0]; assert.ok(f.startsWith(W.P('nhan'))); assert.strictEqual(fs.readFileSync(f, 'utf8'), 'noi dung');
  for (const files of [['C:\\Windows\\win.ini'], ['abc']]) assert.strictEqual((await W.req('POST', '/api/send', { cookie: W.ck, body: { sid: SID, text: 'a', files } })).st, 400);
  assert.strictEqual((await W.req('POST', '/api/up?n=a', { cookie: W.ck, raw: '' })).st, 400, 'tệp trống');
  assert.strictEqual((await W.req('POST', '/api/up?n=a', { cookie: W.ck, raw: 'x', headers: { 'x-cg': '' } })).st, 403);
});
using('chụp màn demo: chỉ với trang mình đang mở, bản chụp không có script, dùng xong là mất', async (W) => {
  const u = (await W.file('demo.html')).j.u, r = await W.req('POST', '/api/shot', { cookie: W.ck, body: { u, html: '<html><head></head><body>đang xem</body></html>', w: 844, h: 390 } }); assert.deepStrictEqual(r.j, { ok: true, t: 'image/jpeg', d: 'QUJD' });
  const s = W.shots[0]; assert.deepStrictEqual([s.w, s.h], [844, 390]); assert.match(s.r.h['content-security-policy'], /script-src 'none'/); assert.ok(s.r.t.includes('đang xem')); assert.strictEqual((await W.req('GET', new URL(s.u).pathname)).st, 404);
  assert.strictEqual((await W.req('POST', '/api/shot', { cookie: W.ck, body: { u: '/v/' + 'a'.repeat(32) + '/demo.html', html: 'x' } })).st, 404);
});
using('tắt duyệt từ điện thoại: không nới được quyền của session', async (W) => {
  for (const p of ['/api/pref', '/api/new']) { for (const mode of ['bypassPermissions', 'acceptEdits', 'auto', 'x']) assert.strictEqual((await W.req('POST', p, { cookie: W.ck, body: { sid: SID, mode } })).st, 403, mode); assert.strictEqual((await W.req('POST', p, { cookie: W.ck, body: { sid: SID, mode: 'plan' } })).st, 200); assert.strictEqual((await W.req('POST', p, { cookie: W.ck, body: { sid: SID, model: 'opus' } })).st, 200); }
}, { phPerm: false });
using('tìm: gộp kết quả nội dung, chỉ một đoạn mỗi session', async (W) => {
  assert.deepStrictEqual((await W.get('/api/find?q=b')).j.b, [{ sid: SID, n: 2, hit: { pre: 'a', hit: 'b', post: 'c' } }]);
});
using('tệp của trình đọc PDF có đủ, đường dẫn lạ thì không', async (W) => {
  for (const p of ['/viewer.js', '/pdfjs/pdf.min.mjs', '/pdfjs/pdf.worker.min.mjs', '/pdfjs/fonts/LiberationSans-Regular.ttf', '/pdfjs/cmaps/UniJIS-UTF16-H.bcmap']) assert.strictEqual((await W.req('GET', p)).st, 200, p);
  assert.match((await W.req('GET', '/pdfjs/pdf.min.mjs')).h['content-type'], /javascript/);
  for (const p of ['/pdfjs/..%2fapp.js', '/pdfjs/../../main.js', '/pdfjs/x/y.js', '/pdfjs/LICENSE']) assert.strictEqual((await W.req('GET', p)).st, 404, p);
});
using('duyệt thư mục: chỉ trong thư mục của session, ẩn .git và node_modules', async (W) => {
  W.put('du-an/.git/config', 'x'); W.put('du-an/node_modules/a/b.js', '1'); const ls = async (p, sid = SID) => { const r = await W.req('GET', `/api/ls?sid=${sid}&p=${encodeURIComponent(p)}`, { cookie: W.ck }); return { st: r.st, j: JSON.parse(r.t) }; };
  const g = await ls(''); assert.strictEqual(g.st, 200); assert.strictEqual(g.j.root, 'du-an'); assert.deepStrictEqual(g.j.at, []); assert.ok(g.j.dirs.includes('lib') && g.j.dirs.includes('src')); assert.ok(!g.j.dirs.some((d) => /^(\.git|node_modules)$/.test(d))); assert.ok(g.j.files.some((f) => f.n === 'README.md'));
  assert.deepStrictEqual((await ls('src')).j.at, ['src']);
  for (const p of ['..', '../ngoai', 'lib/../../ngoai', 'C:\\Windows', '\\\\may\\chia', '/etc', W.P('ngoai')]) assert.ok((await ls(p)).st >= 400, p); assert.ok((await ls('khong-co')).st >= 400); assert.ok((await ls('', SID2)).st >= 400);
});
