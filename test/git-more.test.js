'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const C = require('../src/conflict-core'), G = require('../src/git-more')({});
const tam = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'cg-git-')));
const E = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'cg-khong-co-gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
const g = (d, ...a) => execFileSync('git', a, { cwd: d, env: E, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ghi = (d, f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
const repo = () => { const d = tam(), o = path.join(d, 'goc.git'), r = path.join(d, 'app'); fs.mkdirSync(o); g(o, 'init', '-q', '--bare', '-b', 'main'); fs.mkdirSync(r); g(r, 'init', '-q', '-b', 'main'); g(r, 'config', 'user.name', 't'); g(r, 'config', 'user.email', 't@t'); g(r, 'config', 'core.autocrlf', 'false'); ghi(r, 'a.txt', 'mot\nhai\nba\n'); ghi(r, '.gitignore', 'node_modules/\n.env\n'); g(r, 'add', '-A'); g(r, 'commit', '-qm', 'dau'); g(r, 'remote', 'add', 'origin', o); g(r, 'push', '-qu', 'origin', 'main'); return { d, r }; };
const cu = (r, ten) => { const p = path.join(r, '.git', 'worktrees', ten), t = new Date(Date.now() - 3 * 86400000); for (const f of ['index', 'HEAD', 'gitdir', 'logs/HEAD']) try { fs.utimesSync(path.join(p, f), t, t); } catch {} };
const don = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {} };

test('xung đột: tách rồi ghép giữ nguyên tệp, giữ CRLF, chọn từng bên', () => {
  const t = 'dau\r\n<<<<<<< HEAD\r\nA1\r\nA2\r\n||||||| goc\r\nG\r\n=======\r\nB1\r\n>>>>>>> nhanh-x\r\ncuoi\r\n', p = C.parse(t);
  assert.equal(p.eol, '\r\n'); assert.equal(C.conflicts(p).length, 1); const c = C.conflicts(p)[0];
  assert.deepEqual([c.a, c.base, c.b, c.la, c.lb], [['A1', 'A2'], ['G'], ['B1'], 'HEAD', 'nhanh-x']);
  assert.equal(C.build(p, ['a']), 'dau\r\nA1\r\nA2\r\ncuoi\r\n'); assert.equal(C.build(p, ['ba']), 'dau\r\nB1\r\nA1\r\nA2\r\ncuoi\r\n'); assert.equal(C.build(p, ['none']), 'dau\r\ncuoi\r\n');
  assert.equal(C.build(p, [{ text: 'X\nY' }]), 'dau\r\nX\r\nY\r\ncuoi\r\n'); assert.match(C.build(p, []), /<<<<<<< HEAD[\s\S]+>>>>>>> nhanh-x/);
});
test('xung đột: dấu lẻ trong tài liệu không bị coi là xung đột; chỗ dễ được nhận ra', () => {
  const t = 'Huong dan:\n<<<<<<< HEAD\nkhong co dong dong\n'; assert.equal(C.conflicts(C.parse(t)).length, 0); assert.equal(C.build(C.parse(t), []), t);
  const e = (a, b, base = null) => C.easy({ a, b, base });
  assert.equal(e(['x'], ['x']).pick, 'a'); assert.equal(e(['x'], ['y'], ['x']).pick, 'b'); assert.equal(e(['  x'], ['x ']).pick, 'a'); assert.equal(e([], ['y']).pick, 'b'); assert.equal(e(['x'], ['y'], ['z']), null);
});
test('worktree: chỉ là rác khi đã gộp, sạch, đã đẩy, không ai dùng', async () => {
  const { d, r } = repo(); try {
    const wt = (n) => { const p = path.join(d, n); g(r, 'worktree', 'add', '-q', '-b', n, p); return p; };
    const xong = wt('xong'); ghi(xong, 'b.txt', 'b\n'); g(xong, 'add', '-A'); g(xong, 'commit', '-qm', 'b');
    const gop = wt('squash'); ghi(gop, 'c.txt', 'c1\n'); g(gop, 'add', '-A'); g(gop, 'commit', '-qm', 'c1'); ghi(gop, 'c.txt', 'c2\n'); g(gop, 'commit', '-qam', 'c2');
    const ban = wt('ban'); ghi(ban, 'moi.txt', 'chua commit\n');
    const rieng = wt('rieng'); ghi(rieng, 'e.txt', 'e\n'); g(rieng, 'add', '-A'); g(rieng, 'commit', '-qm', 'e');
    const dung = wt('dung');
    g(r, 'merge', '-q', '--no-ff', '-m', 'gop', 'xong'); g(r, 'merge', '-q', '--squash', 'squash'); g(r, 'commit', '-qm', 'squash'); g(r, 'push', '-q');
    for (const n of ['xong', 'squash', 'ban', 'rieng', 'dung']) cu(r, n);
    const [x] = await G.wtList({ dirs: [r, xong], busy: [{ cwd: path.join(dung, 'con') }] }), m = Object.fromEntries(x.list.map((w) => [w.branch, w]));
    assert.equal(x.list.length, 5); assert.equal(m.xong.junk, true, m.xong.keep.join()); assert.equal(m.squash.junk, true, m.squash.keep.join()); assert.equal(m.squash.merged.kind, 'squash');
    assert.equal(m.ban.junk, false); assert.equal(m.ban.dirty, 1); assert.equal(m.rieng.junk, false); assert.equal(m.rieng.unpushed, 1); assert.equal(m.dung.junk, false); assert.ok(m.dung.used);
  } finally { don(d); }
});
test('worktree: dọn rồi khôi phục, phần chưa commit trở lại nguyên vẹn', async () => {
  const { d, r } = repo(); try {
    const p = path.join(d, 'lam-do'); g(r, 'worktree', 'add', '-q', '-b', 'lam-do', p); ghi(p, 'a.txt', 'da sua\n'); ghi(p, 'thu muc/tep moi.txt', 'chữ có dấu\n');
    assert.equal((await G.wtRemove({ top: r, path: p })).ok, false, 'không ép thì không được dọn worktree còn việc dở');
    assert.equal((await G.wtRemove({ top: r, path: r, force: true })).ok, false, 'không bao giờ dọn thư mục chính');
    const x = await G.wtRemove({ top: r, path: p, force: true, hard: true }); assert.equal(x.ok, true, x.error); assert.equal(fs.existsSync(p), false);
    const y = await G.wtRestore({ top: r, id: x.id }); assert.equal(y.ok, true, y.error);
    assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8'), 'da sua\n'); assert.equal(fs.readFileSync(path.join(p, 'thu muc/tep moi.txt'), 'utf8'), 'chữ có dấu\n');
    assert.equal(g(p, 'branch', '--show-current'), 'lam-do'); assert.equal(g(r, 'for-each-ref', 'refs/cg-wt/'), '');
  } finally { don(d); }
});
test('gộp dở: đọc trạng thái, lưu, hoàn tất, huỷ', async () => {
  const { d, r } = repo(); try {
    g(r, 'checkout', '-qb', 'x'); ghi(r, 'a.txt', 'mot\nX\nba\n'); g(r, 'commit', '-qam', 'x'); g(r, 'checkout', '-q', 'main'); ghi(r, 'a.txt', 'mot\nM\nba\n'); g(r, 'commit', '-qam', 'm');
    const gop = () => { try { g(r, 'merge', '-q', 'x'); } catch {} }; gop();
    let s = await G.cfState(r); assert.deepEqual([s.op, s.a, s.b, s.files.length, s.files[0].code], ['merge', 'main', 'x', 1, 'UU']);
    assert.equal((await G.cfDone(r)).ok, false); assert.equal((await G.cfAbort(r)).ok, true); assert.equal((await G.cfState(r)).op, ''); gop();
    const f = await G.cfRead(r, 'a.txt'), p = C.parse(f.text); assert.equal(C.conflicts(p).length, 1);
    assert.equal((await G.cfSave(r, '../ngoai.txt', 'x')).ok, false, 'không ghi ra ngoài repo');
    assert.equal((await G.cfSave(r, 'a.txt', C.build(p, ['ab']), f.stamp)).ok, true); const k = await G.cfDone(r); assert.equal(k.ok, true, k.error);
    assert.equal(fs.readFileSync(path.join(r, 'a.txt'), 'utf8'), 'mot\nM\nX\nba\n'); assert.equal((await G.cfState(r)).op, ''); assert.equal(g(r, 'log', '-1', '--format=%P').split(' ').length, 2);
  } finally { don(d); }
});
