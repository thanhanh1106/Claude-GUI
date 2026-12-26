'use strict';
// Quản lý git worktree (tìm worktree rác, dọn, khôi phục) và trạng thái gộp dở (merge / rebase / cherry-pick). Chạy ở main process.
// Nguyên tắc: không bao giờ làm mất việc. Trước khi dọn luôn chụp lại toàn bộ thay đổi vào một ref ẩn (refs/cg-wt/...) để khôi phục được.
const fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process');

const DAY = 86400000;
const norm = (p) => path.normalize(String(p || '')).replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
const inside = (p, root) => { const a = norm(p), b = norm(root); return !!a && !!b && (a === b || a.startsWith(b + '\\')); };

module.exports = ({ env, trash } = {}) => {
  const git = (cwd, args, o = {}) => new Promise((ok) => {
    const p = execFile('git', ['-c', 'core.quotepath=false', '-c', 'color.ui=false', '-c', 'core.longpaths=true', ...args], { cwd, env: { ...(env ? env() : process.env), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', ...(o.env || {}) }, windowsHide: true, timeout: o.timeout || 30000, maxBuffer: 64 * 1024 * 1024 },
      (e, out, err) => ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out || ''), err: String(err || (e && e.message) || '') }));
    if (o.input != null) p.stdin.end(o.input);
  });
  const lines = (s) => s.split(/\r?\n/).filter(Boolean);
  // chạy song song có giới hạn để khỏi mở hàng chục tiến trình git một lúc
  async function each(list, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } })); return out; }

  // ---------- worktree ----------
  // thư mục của các session → các repo khác nhau (worktree của cùng một repo tính là một)
  async function repos(dirs) {
    const m = new Map();
    await each([...new Set(dirs.filter(Boolean))], 6, async (d) => {
      try { if (!fs.existsSync(d)) return; } catch { return; }
      const r = await git(d, ['rev-parse', '--path-format=absolute', '--git-common-dir'], { timeout: 8000 });
      if (r.code) return; const c = path.normalize(r.out.trim()); if (!m.has(norm(c))) m.set(norm(c), c);
    });
    return [...m.values()];
  }
  function parseList(txt) {
    const ds = []; let w = null;
    for (const l of txt.split(/\r?\n/)) {
      const [k, ...v] = l.split(' '), val = v.join(' ');
      if (k === 'worktree') ds.push(w = { path: path.normalize(val), head: '', branch: '', locked: false, prunable: false });
      else if (!w) continue; else if (k === 'HEAD') w.head = val; else if (k === 'branch') w.branch = val.replace(/^refs\/heads\//, ''); else if (k === 'locked') w.locked = val || true; else if (k === 'prunable') w.prunable = val || true; else if (k === 'bare') w.bare = true;
    }
    return ds;
  }
  // các nhánh chung mà việc ở worktree có thể đã được gộp vào
  async function bases(top, mainBranch) {
    const has = async (r) => (await git(top, ['rev-parse', '--verify', '--quiet', r + '^{commit}'])).code === 0, out = [];
    const h = (await git(top, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).out.trim();
    const lay = async (r) => lines((await git(top, ['for-each-ref', '--format=%(refname:short)', r])).out), xa = await lay('refs/remotes'), refs = [...xa, ...(await lay('refs/heads'))];
    const chung = (b) => /^(?:origin\/)?(?:main|master|develop|dev|trunk|staging|release)(?:$|[-_/])/i.test(b);
    // nhánh trên remote xét trước: gộp vào đó thì chắc chắn không mất
    for (const b of [h, ...refs.filter(chung), mainBranch]) if (b && !out.includes(b) && !/\/HEAD$/.test(b) && (await has(b))) out.push(b);
    return Object.assign(out.slice(0, 12), { remote: new Set(xa) });
  }
  // đã gộp vào nhánh chung nào chưa: tổ tiên trực tiếp, hoặc gộp kiểu squash (gộp thử mà không thêm gì mới)
  async function mergedInto(top, w, bs) {
    const own = new Set([w.branch, 'origin/' + w.branch]), ds = bs.filter((b) => !own.has(b));
    for (const b of ds) if ((await git(top, ['merge-base', '--is-ancestor', w.head, b])).code === 0) return { base: b, kind: 'merge', remote: bs.remote.has(b) };
    for (const b of ds) {
      const [t, m] = await Promise.all([git(top, ['rev-parse', b + '^{tree}']), git(top, ['merge-tree', '--write-tree', b, w.head])]);
      if (!t.code && !m.code && t.out.trim() && t.out.trim() === lines(m.out)[0]) return { base: b, kind: 'squash', remote: bs.remote.has(b) };
    }
    return null;
  }
  const gitDirOf = (p) => { try { const s = fs.statSync(path.join(p, '.git')); if (s.isDirectory()) return path.join(p, '.git'); const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(path.join(p, '.git'), 'utf8')); return m ? path.resolve(p, m[1].trim()) : ''; } catch { return ''; } };
  const mt = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
  async function info(top, w, bs, busy, now = Date.now()) {
    const o = { ...w, name: path.basename(w.path), exists: fs.existsSync(w.path), dirty: 0, ignored: [], unpushed: 0, merged: null, used: null, t: 0, junk: false, why: [], keep: [] };
    if (!o.exists) { o.junk = !w.locked; o.why.push('Thư mục không còn trên máy, git vẫn ghi nhớ'); if (w.locked) o.keep.push('Đang bị khoá (git worktree lock)'); return o; }
    const gd = gitDirOf(w.path);
    o.t = Math.max(mt(path.join(gd, 'index')), mt(path.join(gd, 'logs', 'HEAD')), mt(path.join(gd, 'HEAD')));
    o.born = mt(path.join(gd, 'gitdir')) || o.t;
    const [st, un, mg, last] = await Promise.all([
      git(w.path, ['status', '--porcelain', '-unormal', '--ignored=matching'], { timeout: 60000 }),
      git(w.path, ['rev-list', '--count', 'HEAD', '--not', '--remotes']), mergedInto(top, w, bs),
      git(w.path, ['log', '-1', '--format=%s%x1f%ct'])]);
    if (st.code) { o.err = st.err.trim().slice(0, 200); o.keep.push('Không đọc được trạng thái git'); return o; }
    const ds = lines(st.out); o.dirty = ds.filter((l) => !l.startsWith('!!')).length;
    // tệp bị ignore mà không phải thứ tạo lại được (vd .env, cấu hình máy) thì phải báo
    o.ignored = ds.filter((l) => l.startsWith('!!')).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/(^|\/)(node_modules|bin|obj|dist|build|out|target|Library|Temp|Logs|\.vs|\.idea|\.venv|venv|__pycache__|\.gradle|\.next|\.cache|coverage|packages)\/$/i.test(f) && !/\.(log|tmp|pyc|user|suo)$/i.test(f)).slice(0, 40);
    const hasRemote = lines((await git(top, ['remote'])).out).length > 0;
    o.unpushed = hasRemote ? +un.out.trim() || 0 : 0; o.noRemote = !hasRemote; o.merged = mg;
    const [msg, ct] = last.out.trim().split('\x1f'); o.msg = msg || ''; o.commitT = +ct * 1000 || 0;
    o.used = (busy || []).find((b) => inside(b.cwd, w.path)) || null;
    // luật rác: đã gộp VÀ không còn gì chưa commit / chưa đẩy VÀ không session nào đang dùng
    if (mg) o.why.push(mg.kind === 'squash' ? `Nội dung đã nằm hết trong ${mg.base}` : `Đã gộp vào ${mg.base}`);
    if (o.dirty) o.keep.push(`${o.dirty} tệp chưa commit`);
    if (!mg) o.keep.push('Chưa gộp vào nhánh chung nào');
    if (o.unpushed && !(mg && mg.remote)) o.keep.push(`${o.unpushed} commit chưa đẩy lên`);
    if (o.used) o.keep.push('Session đang chạy ở đây');
    if (w.locked) o.keep.push('Đang bị khoá (git worktree lock)');
    if (!o.keep.length && now - Math.max(o.born, o.t) < DAY) o.keep.push('Vừa dùng trong 24 giờ qua');
    o.junk = !o.keep.length;
    return o;
  }
  async function wtList({ dirs, busy }) {
    const ds = await repos(dirs || []);
    return each(ds, 3, async (common) => {
      const ls = await git(common, ['worktree', 'list', '--porcelain']), all = ls.code ? [] : parseList(ls.out), main = all[0];
      if (!main) return null;
      const top = main.bare ? common : main.path, rest = all.slice(1), bs = rest.length ? await bases(top, main.branch) : [];
      return { common, top, name: path.basename(main.bare ? common.replace(/[\\/]?\.git$/, '') : top), branch: main.branch, list: await each(rest, 4, (w) => info(top, w, bs, busy)), gone: await saved(top) };
    }).then((x) => x.filter(Boolean));
  }
  // dung lượng: đi hết cây thư mục, có hạn giờ để thư mục khổng lồ không treo
  async function wtSize(dir, ms = 6000) {
    const het = Date.now() + ms; let n = 0, thieu = false; const st = [dir];
    while (st.length) {
      if (Date.now() > het) { thieu = true; break; }
      const d = st.pop(); let es; try { es = await fs.promises.readdir(d, { withFileTypes: true }); } catch { continue; }
      await Promise.all(es.map(async (e) => { const p = path.join(d, e.name); if (e.isSymbolicLink()) return; if (e.isDirectory()) st.push(p); else try { n += (await fs.promises.stat(p)).size; } catch {} }));
    }
    return { size: n, more: thieu };
  }

  // chụp mọi thứ đang có (kể cả tệp chưa theo dõi) thành một commit riêng, không đụng index / nhánh của worktree
  async function snapshot(w) {
    const idx = path.join(os.tmpdir(), `cg-idx-${process.pid}-${Date.now()}`), E = { GIT_INDEX_FILE: idx, GIT_AUTHOR_NAME: 'Claude GUI', GIT_AUTHOR_EMAIL: 'gui@localhost', GIT_COMMITTER_NAME: 'Claude GUI', GIT_COMMITTER_EMAIL: 'gui@localhost' };
    try {
      let r = await git(w, ['read-tree', 'HEAD'], { env: E }); if (r.code) throw new Error(r.err);
      r = await git(w, ['add', '-A'], { env: E, timeout: 180000 }); if (r.code) throw new Error(r.err);
      const t = await git(w, ['write-tree'], { env: E }); if (t.code) throw new Error(t.err);
      const c = await git(w, ['commit-tree', t.out.trim(), '-p', 'HEAD', '-m', 'Claude GUI: chụp trước khi dọn worktree'], { env: E }); if (c.code) throw new Error(c.err);
      return c.out.trim();
    } finally { try { fs.unlinkSync(idx); } catch {} }
  }
  const REF = 'refs/cg-wt/';
  async function wtRemove({ top, path: p, busy, force, dropBranch, hard }) {
    const all = parseList((await git(top, ['worktree', 'list', '--porcelain'])).out), i = all.findIndex((x) => norm(x.path) === norm(p)), w = all[i];
    if (i < 0) return { ok: false, error: 'Git không còn ghi nhớ worktree này.' };
    if (i === 0) return { ok: false, error: 'Đây là thư mục chính của repo, không dọn được.' };
    // xem lại trạng thái ngay lúc xoá, không tin danh sách đã vẽ từ trước
    const o = await info(top, w, await bases(top, all[0].branch), busy);
    if (w.locked) return { ok: false, error: 'Worktree đang bị khoá (git worktree lock).' };
    if (o.used) return { ok: false, error: 'Đang có session chạy trong thư mục này. Dừng session đó trước.' };
    if (!o.junk && !force) return { ok: false, changed: true, error: 'Worktree này không còn là rác nữa: ' + o.keep.join(', ') };
    if (!o.exists) { const r = await git(top, ['worktree', 'prune']); return r.code ? { ok: false, error: r.err } : { ok: true, pruned: true }; }
    let snap; try { snap = o.dirty ? await snapshot(w.path) : w.head; } catch (e) { return { ok: false, error: 'Không chụp lại được thay đổi nên không dọn: ' + String(e.message).slice(0, 200) }; }
    const id = Date.now().toString(36) + '-' + o.name.replace(/[^\w.-]+/g, '-').slice(0, 60);
    const meta = JSON.stringify({ path: w.path, branch: w.branch, head: w.head, snap, dirty: o.dirty, t: Date.now() });
    // ref ẩn giữ commit khỏi bị git gc; ghi chú kèm theo để biết đường khôi phục
    let r = await git(top, ['update-ref', REF + id, snap]); if (r.code) return { ok: false, error: r.err };
    r = await git(top, ['hash-object', '-w', '--stdin'], { input: meta }); if (!r.code) r = await git(top, ['update-ref', REF + 'meta/' + id, r.out.trim()]);
    if (r.code) { await git(top, ['update-ref', '-d', REF + id]); return { ok: false, error: r.err }; }
    const huy = async (error) => { await git(top, ['update-ref', '-d', REF + id]); await git(top, ['update-ref', '-d', REF + 'meta/' + id]); return { ok: false, error }; };
    if (hard || !trash) {
      r = await git(top, ['worktree', 'remove', '--force', w.path], { timeout: 300000 });
      if (r.code && fs.existsSync(path.join(w.path, '.git'))) return huy('Không xoá được: ' + r.err.trim().slice(0, 300));
    } else {
      try { await trash(w.path); } catch (e) { return huy('Không chuyển được vào Thùng rác (có thể đang có chương trình mở tệp trong đó): ' + e.message); }
    }
    await git(top, ['worktree', 'prune']);
    let nhanh = false;
    if (dropBranch && w.branch && o.merged) nhanh = (await git(top, ['branch', '-D', w.branch])).code === 0;
    return { ok: true, id, dropped: nhanh, left: fs.existsSync(w.path) };
  }
  async function saved(top) {
    const r = await git(top, ['for-each-ref', '--format=%(refname)', REF + 'meta/']), out = [];
    for (const ref of lines(r.out).slice(-60)) { const c = await git(top, ['cat-file', 'blob', ref]); try { out.push({ id: ref.slice((REF + 'meta/').length), ...JSON.parse(c.out) }); } catch {} }
    return out.sort((a, b) => b.t - a.t);
  }
  async function wtRestore({ top, id }) {
    const m = (await saved(top)).find((x) => x.id === id); if (!m) return { ok: false, error: 'Không thấy bản lưu này.' };
    if (fs.existsSync(m.path) && fs.readdirSync(m.path).length) return { ok: false, error: 'Thư mục ' + m.path + ' đã có tệp, không ghi đè.' };
    await git(top, ['worktree', 'prune']);
    const co = m.branch && (await git(top, ['rev-parse', '--verify', '--quiet', 'refs/heads/' + m.branch])).code === 0;
    const r = await git(top, ['worktree', 'add', ...(!m.branch ? ['--detach', m.path, m.head] : co ? [m.path, m.branch] : ['-b', m.branch, m.path, m.head])], { timeout: 180000 });
    if (r.code) return { ok: false, error: r.err.trim().slice(0, 300) };
    if (m.dirty && m.snap !== m.head) { const x = await git(m.path, ['restore', '--no-overlay', '--source=' + m.snap, '--worktree', '--', '.'], { timeout: 180000 }); if (x.code) return { ok: false, error: 'Đã tạo lại worktree nhưng chưa trả được phần chưa commit (vẫn còn ở commit ' + m.snap.slice(0, 9) + '): ' + x.err.trim().slice(0, 200) }; }
    await git(top, ['update-ref', '-d', REF + id]); await git(top, ['update-ref', '-d', REF + 'meta/' + id]);
    return { ok: true, path: m.path };
  }
  async function wtForget({ top, id }) { if (!/^[\w.-]+$/.test(String(id))) return { ok: false }; await git(top, ['update-ref', '-d', REF + id]); await git(top, ['update-ref', '-d', REF + 'meta/' + id]); return { ok: true }; }

  // ---------- gộp dở ----------
  const CF = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);
  async function cfState(top) {
    const [st, gd] = await Promise.all([git(top, ['status', '--porcelain=v1', '-z', '-uno']), git(top, ['rev-parse', '--path-format=absolute', '--git-dir'])]);
    if (st.code) return { ok: false, error: st.err };
    const files = st.out.split('\0').filter((l) => l.length > 3 && CF.has(l.slice(0, 2))).map((l) => ({ path: l.slice(3), code: l.slice(0, 2) }));
    const d = gd.out.trim(), co = (f) => fs.existsSync(path.join(d, f)), doc = (f) => { try { return fs.readFileSync(path.join(d, f), 'utf8').trim(); } catch { return ''; } };
    const op = co('rebase-merge') || co('rebase-apply') ? 'rebase' : co('CHERRY_PICK_HEAD') ? 'cherry-pick' : co('REVERT_HEAD') ? 'revert' : co('MERGE_HEAD') ? 'merge' : '';
    if (!op && !files.length) return { ok: true, op: '', files: [] };
    const ten = async (r) => (await git(top, ['name-rev', '--name-only', '--refs=refs/heads/*', '--refs=refs/remotes/*', r])).out.trim().replace(/^remotes\//, '').replace(/[~^].*$/, '');
    const cur = (await git(top, ['branch', '--show-current'])).out.trim(); let a = cur || 'HEAD', b = '';
    if (op === 'merge') { const m = /Merge (?:remote-tracking )?branch(?:es)? '([^']+)'/.exec(doc('MERGE_MSG')); b = m ? m[1] : await ten('MERGE_HEAD'); }
    else if (op === 'rebase') { const nh = (doc('rebase-merge/head-name') || doc('rebase-apply/head-name')).replace(/^refs\/heads\//, ''); const on = doc('rebase-merge/onto') || doc('rebase-apply/onto'); a = (on && (await ten(on))) || 'nhánh đích'; b = nh || 'commit của bạn'; }
    else if (op) { const h = op === 'revert' ? 'REVERT_HEAD' : 'CHERRY_PICK_HEAD'; b = (await git(top, ['log', '-1', '--format=%h %s', h])).out.trim().slice(0, 60); }
    else { const m = /^(?:On|WIP on) (.+?):/.exec(''); b = m ? m[1] : 'thay đổi đang lấy lại (stash)'; }
    const buoc = op === 'rebase' ? { i: +doc('rebase-merge/msgnum') || +doc('rebase-apply/next') || 0, n: +doc('rebase-merge/end') || +doc('rebase-apply/last') || 0 } : null;
    return { ok: true, op, a, b, step: buoc, files };
  }
  const utf8 = (buf) => { const s = buf.toString('utf8'); return Buffer.from(s, 'utf8').equals(buf) ? s : null; };
  function trong(top, f) { const p = path.resolve(top, f); if (!inside(p, top) || norm(p) === norm(top)) throw new Error('Đường dẫn ngoài repo'); return p; }
  async function cfRead(top, f) {
    let p; try { p = trong(top, f); } catch (e) { return { ok: false, error: e.message }; }
    let buf; try { buf = fs.readFileSync(p); } catch { return { ok: true, gone: true }; }
    if (buf.length > 6 * 1024 * 1024 || buf.subarray(0, 8000).includes(0)) return { ok: true, binary: true };
    const t = utf8(buf); return t == null ? { ok: true, binary: true, enc: true } : { ok: true, text: t, stamp: fs.statSync(p).mtimeMs };
  }
  async function cfSave(top, f, text, stamp) {
    try { const p = trong(top, f); if (stamp && fs.statSync(p).mtimeMs !== stamp) return { ok: false, changed: true, error: 'Tệp vừa bị sửa ở chỗ khác. Tải lại rồi làm tiếp.' }; fs.writeFileSync(p, text); } catch (e) { return { ok: false, error: e.message }; }
    const r = await git(top, ['add', '--', f]); return r.code ? { ok: false, error: r.err } : { ok: true };
  }
  // lấy nguyên một bên (tệp nhị phân, tệp một bên đã xoá)
  async function cfTake(top, f, side) {
    trong(top, f); const st = side === 'a' ? 2 : 3, co = (await git(top, ['ls-files', '-u', '--', f])).out.split('\n').some((l) => new RegExp(`^\\d+ \\w+ ${st}\\t`).test(l));
    let r = co ? await git(top, ['checkout', side === 'a' ? '--ours' : '--theirs', '--', f]) : await git(top, ['rm', '-q', '-f', '--ignore-unmatch', '--', f]);
    if (!r.code && co) r = await git(top, ['add', '--', f]);
    return r.code ? { ok: false, error: r.err } : { ok: true, deleted: !co };
  }
  async function cfDone(top) {
    const s = await cfState(top); if (s.files.length) return { ok: false, error: `Còn ${s.files.length} tệp chưa gỡ.` };
    if (!s.op) return { ok: true, none: true };
    const E = { GIT_EDITOR: 'true', GIT_SEQUENCE_EDITOR: 'true' }, r = await git(top, s.op === 'merge' ? ['commit', '--no-edit'] : [s.op, '--continue'], { env: E, timeout: 180000 });
    const n = await cfState(top); if (r.code && !(n.op && n.files.length)) return { ok: false, error: (r.err || r.out).trim().slice(-400) };
    return { ok: true, more: n.files.length };
  }
  async function cfAbort(top) { const s = await cfState(top); if (!s.op) return { ok: false, error: 'Không có lần gộp nào đang dở.' }; const r = await git(top, [s.op, '--abort']); return r.code ? { ok: false, error: r.err.trim().slice(0, 300) } : { ok: true }; }

  return { wtList, wtSize, wtRemove, wtRestore, wtForget, cfState, cfRead, cfSave, cfTake, cfDone, cfAbort, _: { parseList, inside, snapshot, info, bases } };
};
