'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const make = require('../src/check-main.js');
const bash = 'C:\\Program Files\\Git\\bin\\bash.exe', hasBash = fs.existsSync(bash);

function repo(opt = {}) {
  const box = fs.mkdtempSync(path.join(os.tmpdir(), 'cgc-')), root = path.join(box, 'repo');
  fs.mkdirSync(root);
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', '-c', 'protocol.file.allow=always', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const w = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };
  g('init', '-q', '-b', 'main'); g('config', 'core.autocrlf', 'false');
  w('a/x.txt', 'a0\n'); w('b/y.txt', 'b0\n'); w('c/z.txt', 'c0\n'); w('.gitignore', 'node_modules/\n.claude-gui/\nout/\n'); w('package.json', '{}');
  if (opt.sub) { const s = path.join(box, 'sub'); fs.mkdirSync(s); const gs = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: s, stdio: 'ignore' }); gs('init', '-q'); fs.writeFileSync(path.join(s, 'cfg.txt'), 'cfg'); gs('add', '-A'); gs('commit', '-qm', 's'); g('submodule', 'add', '-q', s.replace(/\\/g, '/'), 'conf'); }
  g('add', '-A'); g('commit', '-qm', 'm');
  const C = make({ base: path.join(box, 'trees'), bash: () => (hasBash ? bash : ''), slots: () => opt.slots || 3 });
  const run = (o) => C.run({ key: 'p:t1', dir: root, me: { id: 't1', touches: ['a/**'] }, busy: [{ id: 't2', touches: ['b/**'] }], timeoutMs: 30000, ...o });
  return { box, root, g, w, C, run, end: async () => { await C.drop(root, 'p:t1'); await C.drop(root, 'p:t2'); fs.rmSync(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } };
}
const cat = 'cat a/x.txt b/y.txt c/z.txt';

test('cây riêng: có thay đổi của mình và của task đã xong, không có code dở của task đang chạy', async () => {
  const R = repo();
  R.w('a/x.txt', 'a1\n'); R.w('a/new.txt', 'moi\n'); R.w('b/y.txt', 'b-DO-DANG\n'); R.w('b/rac.txt', 'rac'); R.w('c/z.txt', 'c1\n');
  let r = await R.run({ command: cat + ' a/new.txt; ls b' });
  assert.equal(r.isolated, true, r.why);
  assert.equal(r.text, 'a1\nb0\nc1\nmoi\ny.txt\n');
  assert.deepEqual(r.held.map((x) => x.id + ':' + x.f).sort(), ['t2:b/rac.txt', 't2:b/y.txt']);
  // xin lấy kèm t2
  r = await R.run({ command: cat, with: ['t2'] });
  assert.equal(r.text, 'a1\nb-DO-DANG\nc1\n');
  // lượt sau không xin nữa → t2 trở lại đúng HEAD, tệp mới của t2 biến mất
  r = await R.run({ command: cat + '; ls b' });
  assert.equal(r.text, 'a1\nb0\nc1\ny.txt\n');
  // t2 xong → tự có code của t2
  r = await R.run({ command: cat, busy: [] });
  assert.equal(r.text, 'a1\nb-DO-DANG\nc1\n');
  // mình hoàn tác + xoá tệp
  R.w('a/x.txt', 'a0\n'); fs.rmSync(path.join(R.root, 'a/new.txt')); fs.rmSync(path.join(R.root, 'c/z.txt'));
  r = await R.run({ command: 'cat a/x.txt; ls a c 2>&1 | tr "\\n" " "' });
  assert.match(r.text, /^a0\n/); assert.ok(!/new\.txt|z\.txt/.test(r.text), r.text);
  // commit ở thư mục chính → cây theo HEAD mới
  R.g('add', '-A'); R.g('commit', '-qm', 'm2');
  r = await R.run({ command: 'git log -1 --format=%s; cat b/y.txt', busy: [] });
  assert.equal(r.text, 'm2\nb-DO-DANG\n');
  assert.equal(R.g('status', '--porcelain').trim(), '', 'thư mục chính không bị đụng');
  assert.equal(await R.C.drop(R.root, 'p:t1'), true);
  assert.ok(!/trees/.test(R.g('worktree', 'list')));
  await R.end();
});

test('xoá cây không đụng node_modules / submodule thật (junction)', async () => {
  const R = repo({ sub: true });
  R.w('node_modules/lib/i.js', 'quan trong');
  const r = await R.run({ command: 'cat node_modules/lib/i.js conf/cfg.txt' });
  assert.equal(r.text, 'quan trongcfg', r.why);
  assert.equal(await R.C.drop(R.root, 'p:t1'), true);
  assert.equal(fs.readFileSync(path.join(R.root, 'node_modules/lib/i.js'), 'utf8'), 'quan trong');
  assert.equal(fs.readFileSync(path.join(R.root, 'conf/cfg.txt'), 'utf8'), 'cfg');
  await R.end();
});

test('tệp ghi chú của cây bị hỏng (app tắt giữa chừng) → xoá cây vẫn không đụng tệp thật', async () => {
  const R = repo({ sub: true });
  R.w('node_modules/lib/i.js', 'quan trong');
  await R.run({ command: 'echo ok' });
  const T = path.join(R.box, 'trees'), j = fs.readdirSync(T).find((x) => x.endsWith('.json'));
  assert.ok(fs.lstatSync(path.join(T, j.slice(0, -5), 'node_modules')).isSymbolicLink());
  fs.writeFileSync(path.join(T, j), '{"root": "C:');
  assert.equal(await R.C.drop(R.root, 'p:t1'), true);
  assert.equal(fs.readFileSync(path.join(R.root, 'node_modules/lib/i.js'), 'utf8'), 'quan trong');
  assert.equal(fs.readFileSync(path.join(R.root, 'conf/cfg.txt'), 'utf8'), 'cfg');
  await R.end();
});

test('thư mục nối (check.link) không nằm trong .gitignore: tệp trong đó không bao giờ bị xoá xuyên qua cây', async () => {
  const R = repo(), link = ['libs'];
  fs.mkdirSync(path.join(R.root, 'libs'));
  await R.run({ command: 'ls', link });
  R.w('libs/x.bin', 'that');
  assert.equal((await R.run({ command: 'cat libs/x.bin', link })).text, 'that');
  await R.run({ command: 'ls', link, busy: [{ id: 't2', touches: ['libs/**'] }] });
  await R.run({ command: 'ls', busy: [{ id: 't2', touches: ['libs/**'] }] });
  assert.equal(fs.readFileSync(path.join(R.root, 'libs/x.bin'), 'utf8'), 'that');
  assert.equal(await R.C.drop(R.root, 'p:t1'), true);
  assert.equal(fs.readFileSync(path.join(R.root, 'libs/x.bin'), 'utf8'), 'that');
  await R.end();
});

test('đường dẫn thư mục chính trong lệnh → cây riêng, kết quả đổi ngược về tệp thật; .claude-gui giữ nguyên', { skip: !hasBash }, async () => {
  const R = repo();
  R.w('b/y.txt', 'b-DO\n'); R.w('.claude-gui/runs/r/s.txt', 'RUN');
  const p = R.root.replace(/\\/g, '/'), px = '/' + p[0].toLowerCase() + p.slice(2);
  const r = await R.run({ command: `cat "${p}/b/y.txt" "${px}/b/y.txt" "${p}/.claude-gui/runs/r/s.txt"; echo; pwd -W` });
  assert.equal(r.text.trim().toLowerCase(), `b0\nb0\nRUN\n${p}`.toLowerCase());
  await R.end();
});

test('hàng đợi: không quá số slot; cùng lock thì lần lượt; mã lỗi + quá giờ', async () => {
  const R = repo({ slots: 2 });
  const f = path.join(R.box, 'n.txt').replace(/\\/g, '/');
  const job = (i, lock) => R.C.run({ key: 'k' + i, dir: R.root, me: { id: 't' + i }, isolate: false, lock, timeoutMs: 20000, command: `echo + >> "${f}"; sleep 0.5; echo - >> "${f}"` });
  const peak = () => { let c = 0, m = 0; for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { if (l.trim() === '+') m = Math.max(m, ++c); if (l.trim() === '-') c--; } return m; };
  await Promise.all([1, 2, 3, 4].map((i) => job(i))); assert.equal(peak(), 2);
  fs.rmSync(f); await Promise.all([1, 2, 3].map((i) => job(i, 'db'))); assert.equal(peak(), 1);
  const e = await R.C.run({ key: 'z', dir: R.root, me: { id: 't9' }, isolate: false, command: 'echo loi; exit 3', logDir: path.join(R.box, 'logs') });
  assert.equal(e.code, 3); assert.match(fs.readFileSync(e.log, 'utf8'), /loi/);
  const t0 = Date.now(), q = await R.C.run({ key: 'z', dir: R.root, me: { id: 't9' }, isolate: false, timeoutMs: 700, command: 'sleep 30' });
  assert.equal(q.timedOut, true); assert.ok(Date.now() - t0 < 9000);
  setTimeout(() => R.C.cancel('z'), 400);
  const c = await R.C.run({ key: 'z', dir: R.root, me: { id: 't9' }, isolate: false, command: 'sleep 30' });
  assert.equal(c.cancelled, true);
  assert.deepEqual(R.C.status(), { running: 0, waiting: 0 });
  await R.end();
});

test('không phải repo git → chạy thẳng, nói rõ lý do', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cgn-'));
  const C = make({ base: path.join(d, 'trees'), bash: () => (hasBash ? bash : '') });
  const r = await C.run({ key: 'a', dir: d, me: { id: 't1' }, command: 'echo ok' });
  assert.equal(r.isolated, false); assert.match(r.why, /không phải repo git/); assert.match(r.text, /ok/);
  fs.rmSync(d, { recursive: true, force: true });
});
