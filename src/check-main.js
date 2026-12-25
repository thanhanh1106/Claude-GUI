'use strict';
// Autopilot — run_check: chạy build / test cho MỘT task mà không dính code đang viết dở của task khác, có hàng đợi chung.
// Cây riêng = git worktree (detached) ở thư mục tạm: HEAD + thay đổi chưa commit của thư mục chính, TRỪ tệp thuộc Scope của
// task khác chưa xong. Chỉ đọc thư mục chính, không commit gì. Giữ lại giữa các lần chạy để build tăng dần.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { owns, slash } = require('./ap-core.js');

const MAX_FILES = 80000, MAX_BYTES = 2.5e9, MAX_COPY = 200 * 1024 * 1024;
const SKIP = /(^|\/)(\.claude-gui|\.claude\/worktrees|node_modules)(\/|$)/;

module.exports = ({ base, env = () => process.env, bash = () => '', slots = () => 3 }) => {
  function git(cwd, args, o = {}) {
    return new Promise((resolve) => {
      const p = execFile('git', ['-c', 'core.quotepath=false', '-c', 'core.longpaths=true', ...args], { cwd, windowsHide: true, maxBuffer: 256 * 1024 * 1024, timeout: o.timeout || 60000, env: { ...env(), GIT_OPTIONAL_LOCKS: '0' } },
        (e, out, err) => resolve({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out || ''), err: String(err || (e && e.message) || '') }));
      if (o.input != null) p.stdin.end(o.input);
    });
  }
  const z = (s) => s.split('\0').filter(Boolean);
  const under = (p) => { const r = path.relative(base, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
  const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };

  // ---------- hàng đợi: tối đa slots() lượt cùng lúc; cùng "lock" (cổng, DB test…) thì lần lượt ----------
  const waiting = [], active = new Set(), locks = new Set();
  function pump() {
    for (let i = 0; i < waiting.length && active.size < Math.max(1, slots());) {
      const j = waiting[i];
      if (j.lock && locks.has(j.lock)) { i++; continue; }
      waiting.splice(i, 1); active.add(j); if (j.lock) locks.add(j.lock);
      j.go();
    }
  }
  const acquire = (lock) => new Promise((res) => {
    const j = { lock: lock || '' };
    j.go = () => res(() => { if (!active.delete(j)) return; if (j.lock) locks.delete(j.lock); pump(); });
    waiting.push(j); pump();
  });

  // ---------- cây riêng ----------
  const tooBig = new Map();
  const busyTree = new Map(); // khoá task → lượt đang dùng cây của nó (một task gọi nhiều lượt thì lần lượt)
  const treeOf = (root, key) => path.join(base, crypto.createHash('sha1').update(path.normalize(root).toLowerCase() + '|' + key).digest('hex').slice(0, 10));
  const metaOf = (tree) => tree + '.json';
  const readMeta = (tree) => { try { return JSON.parse(fs.readFileSync(metaOf(tree), 'utf8')); } catch { return null; } };
  async function big(root) {
    if (tooBig.has(root)) return tooBig.get(root);
    const r = await git(root, ['ls-tree', '-r', '-l', '-z', 'HEAD'], { timeout: 120000 });
    let n = 0, b = 0; for (const l of z(r.out)) { n++; b += +(/^\S+ \S+ \S+\s+(\d+)\t/.exec(l) || [])[1] || 0; }
    const v = n > MAX_FILES || b > MAX_BYTES ? `repo quá lớn để tạo cây riêng (${n} tệp, ${(b / 1e9).toFixed(1)} GB)` : '';
    tooBig.set(root, v);
    return v;
  }
  // đường dẫn trong cây có đi qua một junction không (đụng vào đó là đụng tệp thật ở thư mục chính)
  function viaLink(tree, rel) {
    let d = tree;
    for (const x of path.normalize(rel).split(path.sep).slice(0, -1)) { d = path.join(d, x); if (isLink(d)) return true; }
    return false;
  }
  // tìm mọi junction trong cây (không đi xuyên qua chúng) — dùng khi tệp ghi chú bị hỏng, không biết đã nối những gì
  async function findLinks(dir, out = [], rel = '') {
    let L; try { L = await fs.promises.readdir(path.join(dir, rel), { withFileTypes: true }); } catch { return out; }
    for (const e of L) { const r = path.join(rel, e.name); if (e.isSymbolicLink() || isLink(path.join(dir, r))) out.push(r); else if (e.isDirectory() && r !== '.git') await findLinks(dir, out, r); }
    return out;
  }
  const writeMeta = (tree, meta) => { const t = metaOf(tree) + '.tmp'; fs.writeFileSync(t, JSON.stringify(meta)); fs.renameSync(t, metaOf(tree)); };
  function copyIfDiff(a, b) {
    const st = fs.statSync(a);
    if (!st.isFile() || st.size > MAX_COPY) return false;
    const buf = fs.readFileSync(a);
    try { const s2 = fs.statSync(b); if (s2.size === st.size && fs.readFileSync(b).equals(buf)) return false; } catch {} // giống hệt → giữ mtime để build tăng dần
    fs.mkdirSync(path.dirname(b), { recursive: true });
    fs.writeFileSync(b, buf);
    return true;
  }
  // thư mục không nằm trong git mà build cần (submodule, node_modules, plan.json khai "check.link") → junction về thư mục chính
  function link(root, tree, rel, links) {
    const a = path.join(root, rel), b = path.join(tree, rel);
    try {
      if (!fs.statSync(a).isDirectory() || isLink(b)) { if (isLink(b) && !links.includes(rel)) links.push(rel); return; }
      if (fs.existsSync(b)) { if (fs.readdirSync(b).length) return; fs.rmdirSync(b); }
      fs.mkdirSync(path.dirname(b), { recursive: true });
      fs.symlinkSync(a, b, 'junction');
      links.push(rel);
    } catch {}
  }
  async function sync(o) {
    const t = await git(o.dir, ['rev-parse', '--show-toplevel']);
    if (t.code !== 0) return { isolated: false, cwd: o.dir, why: 'thư mục dự án không phải repo git' };
    const root = path.normalize(t.out.trim());
    const head = (await git(root, ['rev-parse', 'HEAD'])).out.trim();
    if (!/^[0-9a-f]{40,64}$/.test(head)) return { isolated: false, cwd: o.dir, why: 'repo chưa có commit nào' };
    const b = await big(root);
    if (b) return { isolated: false, cwd: o.dir, why: b };
    const tree = treeOf(root, o.key);
    let meta = readMeta(tree);
    if (!meta || !fs.existsSync(path.join(tree, '.git'))) {
      fs.mkdirSync(base, { recursive: true });
      if (fs.existsSync(tree)) await drop(tree, root);
      await git(root, ['worktree', 'prune']);
      const r = await git(root, ['worktree', 'add', '--detach', '--force', tree, head], { timeout: 15 * 60e3 });
      if (r.code !== 0) return { isolated: false, cwd: o.dir, why: 'không tạo được cây riêng: ' + r.err.trim().slice(0, 300) };
      meta = { root, key: o.key, files: [], links: [] };
    } else if ((await git(tree, ['rev-parse', 'HEAD'])).out.trim() !== head) {
      const r = await git(tree, ['checkout', '--quiet', '--detach', '--force', head], { timeout: 10 * 60e3 });
      if (r.code !== 0) return { isolated: false, cwd: o.dir, why: 'không đưa được cây riêng về HEAD mới: ' + r.err.trim().slice(0, 300) };
    }
    // tệp đang đổi ở thư mục chính → lấy / để lại
    const s = await git(root, ['status', '--porcelain=v1', '-z', '-uall', '--no-renames', '--ignore-submodules=all'], { timeout: 120000 });
    if (s.code !== 0) return { isolated: false, cwd: o.dir, why: 'git status lỗi: ' + s.err.trim().slice(0, 200) };
    const take = new Set(), held = new Map();
    const lk = [...meta.links, ...(o.link || [])].map((x) => slash(path.normalize(String(x))).replace(/\/+$/, '').toLowerCase()).filter(Boolean);
    const linked = (f) => { const x = f.toLowerCase(); return lk.some((l) => x === l || x.startsWith(l + '/')); };
    const withT = (o.busy || []).filter((x) => (o.with || []).includes(x.id)), away = (o.busy || []).filter((x) => !(o.with || []).includes(x.id));
    // Scope tính theo thư mục dự án; dự án là thư mục con của repo thì đường dẫn git dài hơn — owns() khớp ở ranh giới thư mục nên vẫn đúng
    for (const l of z(s.out)) {
      const f = slash(l.slice(3));
      if (!f || f.endsWith('/') || SKIP.test(f) || linked(f) || viaLink(tree, f)) continue;
      const own = owns(o.me, f) || withT.some((x) => owns(x, f)) ? null : away.find((x) => owns(x, f));
      if (own) held.set(f, own.id); else take.add(f);
    }
    // tệp lượt trước đã chép mà nay không lấy nữa → trả về đúng HEAD
    const back = meta.files.filter((f) => !take.has(f) && !viaLink(tree, f));
    if (back.length) {
      const inHead = new Set(z((await git(tree, ['ls-files', '-z'], { timeout: 60000 })).out));
      const re = back.filter((f) => inHead.has(f));
      for (const f of back) if (!inHead.has(f)) try { fs.rmSync(path.join(tree, f), { force: true }); } catch {}
      if (re.length) await git(tree, ['checkout', '--quiet', '--force', 'HEAD', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: re.map((f) => ':(literal)' + f).join('\0'), timeout: 120000 });
    }
    meta.files = [...take]; // ghi trước khi chép: dở giữa chừng thì lượt sau vẫn biết để dọn
    writeMeta(tree, meta);
    for (const f of take) {
      const a = path.join(root, f), c = path.join(tree, f);
      try { if (fs.existsSync(a)) copyIfDiff(a, c); else fs.rmSync(c, { force: true }); } catch (e) { if (e.code !== 'ENOENT') return { isolated: false, cwd: o.dir, why: `không chép được ${f}: ${e.message}` }; }
    }
    const links = meta.links;
    const sub = await git(root, ['config', '-f', '.gitmodules', '--get-regexp', '\\.path$']);
    if (sub.code === 0) for (const l of sub.out.split(/\r?\n/)) { const p = l.replace(/^\S+\s+/, '').trim(); if (p) link(root, tree, p, links); }
    for (const f of z((await git(root, ['ls-files', '-z', '--', 'package.json', '*/package.json'])).out).slice(0, 40)) { const d = path.join(path.dirname(f), 'node_modules'); if (fs.existsSync(path.join(root, d))) link(root, tree, d, links); }
    const safeRel = (p) => { const r = path.normalize(String(p || '')); return r && !path.isAbsolute(r) && !r.startsWith('..') ? r : ''; };
    for (const p of o.link || []) if (safeRel(p)) link(root, tree, safeRel(p), links);
    for (const p of o.copy || []) if (safeRel(p)) try { copyIfDiff(path.join(root, safeRel(p)), path.join(tree, safeRel(p))); } catch {}
    writeMeta(tree, meta);
    const rel = path.relative(root, path.normalize(o.cwd || o.dir));
    const cwd = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? path.join(tree, rel) : tree;
    return { isolated: true, root, tree, head, cwd: fs.existsSync(cwd) ? cwd : tree, took: take.size, held };
  }
  // xoá cây: gỡ junction TRƯỚC (không để lệnh xoá đi xuyên sang thư mục chính), rồi mới bỏ worktree
  async function drop(tree, root) {
    if (!under(tree)) return false;
    const meta = readMeta(tree), links = [...new Set([...((meta && meta.links) || []), ...(await findLinks(tree))])];
    for (const l of links) { const p = path.join(tree, l); if (isLink(p)) try { fs.unlinkSync(p); } catch { try { fs.rmdirSync(p); } catch {} } }
    if (links.some((l) => isLink(path.join(tree, l)))) return false; // còn nối với thư mục chính → không xoá
    root = root || (meta && meta.root);
    try { await fs.promises.rm(tree, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); fs.rmSync(metaOf(tree), { force: true }); } catch {}
    if (root && fs.existsSync(root)) await git(root, ['worktree', 'prune']);
    return !fs.existsSync(tree);
  }
  // cây của các Plan đã xong / app tắt giữa chừng
  async function sweep(days = 3) {
    let L = []; try { L = fs.readdirSync(base); } catch { return 0; }
    let n = 0;
    for (const f of L.filter((x) => /^[0-9a-f]{10}\.json$/.test(x))) { const tree = path.join(base, f.slice(0, -5)); try { const k = (readMeta(tree) || {}).key; if (!busyTree.has(k) && Date.now() - fs.statSync(path.join(base, f)).mtimeMs > days * 864e5 && (await drop(tree))) n++; } catch {} }
    return n;
  }

  // ---------- chạy ----------
  // đường dẫn thư mục chính trong lệnh → cây riêng (trừ .claude-gui); trong kết quả thì đổi ngược để Claude mở đúng tệp thật
  function forms(p) { const f = slash(p).replace(/\/+$/, ''); const m = /^([a-z]):\/(.*)$/i.exec(f); return m ? [f.replace(/\//g, '\\'), f, `/${m[1].toLowerCase()}/${m[2]}`] : [f]; }
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function swap(s, from, to, keepGui) { const a = forms(from), b = forms(to); a.forEach((x, i) => { s = s.replace(new RegExp(esc(x) + (keepGui ? '(?![\\w.-])(?![\\\\/]+\\.claude-gui)' : '(?![\\w.-])'), 'gi'), () => b[i]); }); return s; }
  function exec(command, cwd, o, log) {
    return new Promise((resolve) => {
      const t0 = Date.now(), sh = bash();
      let file, args, opt = {};
      if (o.shell === 'powershell') { file = 'powershell.exe'; args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command]; }
      else if (o.shell !== 'cmd' && sh) { file = sh; args = ['-c', command]; }
      else if (process.platform === 'win32') { file = process.env.ComSpec || 'cmd.exe'; args = ['/d', '/s', '/c', `"${command}"`]; opt = { windowsVerbatimArguments: true }; }
      else { file = '/bin/sh'; args = ['-c', command]; }
      const p = spawn(file, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', ...opt,
        env: { ...env(), CG_CHECK: '1', CG_TASK: o.me.id, MSBUILDDISABLENODEREUSE: '1', DOTNET_CLI_USE_MSBUILD_SERVER: '0' } });
      const chunks = []; let size = 0, timedOut = false;
      const ws = log ? fs.createWriteStream(log) : null;
      if (ws) ws.on('error', () => {});
      const on = (d) => { if (ws) ws.write(d); chunks.push(d); size += d.length; while (size > 6e6 && chunks.length > 1) size -= chunks.shift().length; };
      p.stdout.on('data', on); p.stderr.on('data', on);
      const kill = () => { if (process.platform === 'win32') execFile('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {}); else try { process.kill(-p.pid, 'SIGKILL'); } catch {} };
      const timer = setTimeout(() => { timedOut = true; kill(); }, o.timeoutMs);
      if (o.onKill) o.onKill(kill);
      let done = false;
      const end = (code, extra) => { if (done) return; done = true; clearTimeout(timer); if (ws) ws.end(); resolve({ code, timedOut, ms: Date.now() - t0, text: Buffer.concat(chunks).toString('utf8') + (extra || '') }); };
      p.on('error', (e) => end(-1, '\n' + e.message));
      p.on('close', (c) => end(c == null ? -1 : c));
      // tiến trình con giữ ống (server test không tắt) → không chờ mãi
      p.on('exit', (c) => setTimeout(() => end(c == null ? -1 : c), 5000));
    });
  }
  const kills = new Map(); // khoá task → huỷ lượt đang chạy
  async function run(o) {
    o = { timeoutMs: 20 * 60e3, me: { id: '?', touches: [] }, busy: [], ...o };
    const tq = Date.now();
    const cancel = { on: false };
    const list = kills.get(o.key) || new Set(); kills.set(o.key, list);
    const me = () => { cancel.on = true; if (cancel.kill) cancel.kill(); };
    list.add(me);
    const prev = busyTree.get(o.key) || Promise.resolve();
    let unlock, free = () => {}; const mine = new Promise((r) => { unlock = r; }), tail = prev.then(() => mine);
    busyTree.set(o.key, tail);
    try {
      await prev; // cùng một task: lượt sau chờ lượt trước (chung một cây) — chờ ở đây, không giữ chỗ trong hàng đợi
      free = await acquire(o.lock);
      if (cancel.on) return { ok: false, error: 'Đã huỷ.' };
      const waited = Date.now() - tq;
      const s = o.isolate === false ? { isolated: false, cwd: o.cwd || o.dir, why: o.why || '' } : await sync(o);
      if (cancel.on) return { ok: false, error: 'Đã huỷ.' };
      let log = '';
      if (o.logDir) try { fs.mkdirSync(o.logDir, { recursive: true }); log = path.join(o.logDir, `${o.me.id}-${new Date().toISOString().slice(5, 19).replace(/[-:T]/g, '')}.log`); } catch {}
      const r = await exec(s.isolated ? swap(o.command, s.root, s.tree, true) : o.command, s.cwd, { ...o, onKill: (k) => { cancel.kill = k; } }, log);
      return { ok: true, code: r.code, timedOut: r.timedOut, cancelled: cancel.on, ms: r.ms, waited, log, isolated: s.isolated, why: s.why || '', head: (s.head || '').slice(0, 9), took: s.took || 0,
        held: s.held ? [...s.held].map(([f, id]) => ({ f, id })) : [], text: s.isolated ? swap(r.text, s.tree, s.root, false) : r.text };
    } finally { list.delete(me); if (!list.size) kills.delete(o.key); free(); unlock(); if (busyTree.get(o.key) === tail) busyTree.delete(o.key); }
  }
  return {
    run, sweep,
    cancel: (key) => { for (const f of [...(kills.get(key) || [])]) f(); },
    drop: async (dir, key) => { if (busyTree.has(key)) await busyTree.get(key); const t = await git(dir, ['rev-parse', '--show-toplevel']); if (t.code !== 0) return false; const root = path.normalize(t.out.trim()), tree = treeOf(root, key); return fs.existsSync(tree) || fs.existsSync(metaOf(tree)) ? drop(tree, root) : true; },
    status: () => ({ running: active.size, waiting: waiting.length }),
  };
};
