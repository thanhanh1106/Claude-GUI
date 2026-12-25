'use strict';
// Ổ cắm mod — phần chạy ở tiến trình main: tải kho về thư mục tạm, soi trước khi cài, rồi cài qua `claude plugin …`.
// Nguyên tắc: thứ được cài đúng là bản đã soi. Mỗi mod được chép vào một chợ riêng của app (userData/mods/market)
// và CLI cài từ đó, nên tác giả đổi kho trên GitHub cũng không làm mod trên máy đổi theo khi chưa soi lại.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MKT = 'claude-gui-mods';
const SITE = 'https://buildwithclaude.com';
const NAME_RE = /^[A-Za-z0-9][\w.-]{0,80}$/;

module.exports = ({ ipcMain, app, net, dialog, getWin, run, runCli, getSettings, patchSettings }) => {
  const root = () => path.join(app.getPath('userData'), 'mods');
  const market = () => path.join(root(), 'market');
  const mktFile = () => path.join(market(), '.claude-plugin', 'marketplace.json');
  const metaFile = () => path.join(market(), 'meta.json');
  const stages = new Map(); // id → { dir, from, commit, temp, plugins }
  let rev = 0; // tăng mỗi khi bộ mod đổi: phiên đang rảnh sẽ khởi động lại CLI ở lượt sau để nạp

  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return d; } };
  const writeJson = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2)); fs.renameSync(f + '.tmp', f); };
  const rm = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }); } catch {} };
  const inside = (base, p) => { const r = path.relative(base, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  const str = (v, n = 300) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const fail = (m) => { throw new Error(m); };
  // lệnh `claude plugin … --json`: một dòng JSON có outcome
  async function cli(args, timeout = 60000) {
    const r = await runCli(['plugin', ...args], { timeout });
    let j = null; try { j = JSON.parse(r.stdout.trim()); } catch { const m = /\{[\s\S]*\}|\[[\s\S]*\]/.exec(r.stdout); if (m) try { j = JSON.parse(m[0]); } catch {} }
    return { code: r.code, j, text: (r.stderr || r.stdout || r.error || '').trim().slice(0, 1200) };
  }
  async function cliOk(args, what) { const r = await cli(args); if (r.code !== 0 || (r.j && r.j.outcome && r.j.outcome !== 'ok')) fail(`${what}: ${(r.j && (r.j.message || r.j.error)) || r.text || 'CLI báo lỗi'}`); return r.j; }

  // ---------- Nguồn: "owner/repo", link https, thư mục trên máy, hoặc cả câu lệnh /plugin … ----------
  function parseSource(raw) {
    let s = String(raw || '').trim().replace(/^["']|["']$/g, '');
    const m = /--marketplace[= ]\s*(\S+)/.exec(s) || /plugin\s+marketplace\s+add\s+(\S+)/.exec(s);
    const want = (/plugin\s+(?:install|i)\s+([\w.-]+)/.exec(s) || [])[1] || '';
    if (m) s = m[1];
    if (/^[\w-]+\/[\w.-]+$/.test(s)) return { url: `https://github.com/${s.replace(/\.git$/, '')}`, want };
    if (/^https:\/\//i.test(s)) {
      let u; try { u = new URL(s); } catch { fail('Link không đúng.'); }
      if (u.username || u.password) fail('Link không được kèm mật khẩu.');
      const seg = u.pathname.split('/').filter(Boolean);
      if (seg.length < 2) fail('Link phải trỏ tới một kho, ví dụ https://github.com/ten/kho.');
      if (/(^|\.)github\.com$/i.test(u.hostname)) return { url: `https://github.com/${seg[0]}/${seg[1].replace(/\.git$/, '')}`, want };
      return { url: `https://${u.host}/${seg.join('/').replace(/\/-\/.*$/, '')}`, want };
    }
    if (path.isAbsolute(s) && fs.existsSync(s) && fs.statSync(s).isDirectory()) return { dir: path.resolve(s), want };
    fail('Dán link kho (https://github.com/ten/kho), dạng ten/kho, hoặc chọn thư mục trên máy.');
  }

  // Liệt kê plugin trong một kho đã tải
  function readRepo(dir) {
    const mk = readJson(path.join(dir, '.claude-plugin', 'marketplace.json'), null), own = readJson(path.join(dir, '.claude-plugin', 'plugin.json'), null);
    if (!mk && !own) fail('Kho này không có mod hay plugin nào cho Claude Code (thiếu .claude-plugin/marketplace.json và plugin.json).');
    const base = mk && mk.metadata && typeof mk.metadata.pluginRoot === 'string' ? path.resolve(dir, mk.metadata.pluginRoot) : dir;
    const list = mk && Array.isArray(mk.plugins) ? mk.plugins : [{ name: own.name, source: './' }];
    const out = [];
    for (const p of list.slice(0, 600)) {
      if (!p || !NAME_RE.test(p.name || '')) continue;
      if (typeof p.source !== 'string') { // nguồn nằm ở kho khác: phải soi kho đó
        const s = p.source || {}, ref = str(s.repo || s.url || '', 200);
        out.push({ name: p.name, desc: str(p.description), ext: s.path ? '' : ref, extOnly: true });
        continue;
      }
      const d = path.resolve(base, p.source);
      if (!inside(dir, d) || !fs.existsSync(d) || (fs.existsSync(d) && !inside(fs.realpathSync(dir), fs.realpathSync(d)))) continue;
      const man = readJson(path.join(d, '.claude-plugin', 'plugin.json'), {});
      out.push({ name: p.name, desc: str(p.description || man.description), dir: d, tags: kinds(d, man, p), entry: p });
    }
    if (!out.length) fail('Kho này không có plugin nào dùng được.');
    return { name: str(mk && mk.name, 80) || own.name, desc: str(mk && (mk.description || (mk.metadata && mk.metadata.description))), plugins: out };
  }
  const has = (d, n) => { try { return fs.readdirSync(path.join(d, n)).length > 0; } catch { return false; } };
  function hooksOf(d, man) { return readJson(path.join(d, 'hooks', 'hooks.json'), null) || (man && man.hooks && typeof man.hooks === 'object' && !Array.isArray(man.hooks) ? man.hooks : null) || {}; }
  function kinds(d, man, entry) {
    const hk = hooksOf(d, man), t = [];
    if (Array.isArray(hk.modules) && hk.modules.length) t.push('mod');
    if (hk.hooks && Object.keys(hk.hooks).length) t.push('hook');
    if (has(d, 'themes') || /theme/i.test((entry && entry.category) || '')) t.push('theme');
    if (has(d, 'skills') || fs.existsSync(path.join(d, 'SKILL.md'))) t.push('skill');
    if (has(d, 'commands')) t.push('lệnh');
    if (has(d, 'agents')) t.push('tác tử');
    if (fs.existsSync(path.join(d, '.mcp.json')) || (man && man.mcpServers)) t.push('MCP');
    return t;
  }

  // Tải kho về thư mục tạm. Không chạy hook git, không lấy submodule, không hỏi mật khẩu.
  async function fetchRepo(raw) {
    const src = parseSource(raw);
    for (const [id, s] of stages) if (Date.now() - s.at > 3600e3) drop(id);
    const id = crypto.randomBytes(6).toString('hex');
    let dir = src.dir, commit = '';
    if (src.url) {
      dir = path.join(root(), 'stage', id);
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_LFS_SKIP_SMUDGE: '1' };
      const r = await run('git', ['-c', 'core.hooksPath=' + path.join(root(), 'khong-co-hook'), '-c', 'core.symlinks=false', '-c', 'core.longpaths=true', '-c', 'protocol.file.allow=never', 'clone', '--depth', '1', '--single-branch', '--no-tags', '--', src.url, dir], { timeout: 180000, env });
      if (r.code !== 0) { rm(dir); fail(/ENOENT/.test(r.error || '') ? 'Máy chưa có git nên chưa tải được kho. Cài Git rồi thử lại.' : /not found|Authentication|could not read/i.test(r.stderr) ? 'Không tìm thấy kho này, hoặc kho riêng tư.' : 'Không tải được kho: ' + r.stderr.trim().split('\n').pop().slice(0, 300)); }
      commit = (await run('git', ['-C', dir, 'rev-parse', 'HEAD'], { timeout: 15000 })).stdout.trim();
    }
    try {
      const repo = readRepo(dir);
      stages.set(id, { dir, from: src.url || src.dir, commit, temp: !!src.url, plugins: repo.plugins, at: Date.now() });
      const mine = metas();
      return { id, from: src.url || src.dir, commit, name: repo.name, desc: repo.desc, want: src.want, plugins: repo.plugins.map((p) => ({ name: p.name, desc: p.desc, tags: p.tags || [], ext: p.ext || '', extOnly: !!p.extOnly, installed: !!mine[p.name] })) };
    } catch (e) { if (src.url) rm(dir); throw e; }
  }
  function drop(id) { const s = stages.get(id); stages.delete(id); if (s && s.temp) rm(s.dir); return true; }

  // ---------- Soi một mod: tệp, lệnh chạy kèm, và những gì mã mod gọi tới (claude plugin validate đọc mã, không chạy) ----------
  const BIN = /\.(exe|dll|bat|cmd|ps1|vbs|msi|scr|com|node|wasm|jar|so|dylib)$/i;
  function walk(d) {
    const files = []; let bytes = 0;
    const go = (p, rel, depth) => { if (depth > 12 || files.length > 4000) return; for (const e of fs.readdirSync(p, { withFileTypes: true })) { if (e.name === '.git') continue; const f = path.join(p, e.name), r = rel ? rel + '/' + e.name : e.name; if (e.isSymbolicLink()) { files.push({ f: r, link: true, n: 0 }); continue; } if (e.isDirectory()) go(f, r, depth + 1); else { const n = fs.statSync(f).size; bytes += n; files.push({ f: r, n }); } } };
    go(d, '', 0); return { files, bytes };
  }
  async function inspectDir(d, repoDir) {
    const man = readJson(path.join(d, '.claude-plugin', 'plugin.json'), {}), hk = hooksOf(d, man), w = walk(d);
    const v = await runCli(['plugin', 'validate', d, '--json'], { timeout: 60000 });
    let j = null; try { j = JSON.parse(v.stdout); } catch {}
    const uses = { events: [], calls: [], hosts: [], env: [], commands: [], tools: [], agents: [] }, errors = [], add = (k, a) => { for (const x of a || []) if (!uses[k].includes(String(x))) uses[k].push(String(x)); };
    for (const c of (j && j.contents) || []) {
      for (const e of c.errors || []) errors.push(str(typeof e === 'string' ? e : e.message || JSON.stringify(e), 300));
      for (const m of c.modules || []) { const u = m.uses || {}; add('events', u.events); add('calls', u.calls); add('hosts', u.hosts && u.hosts.named); if (u.hosts && (u.hosts.unread || []).length) add('hosts', ['địa chỉ tính lúc chạy']); add('env', u.env && [...(u.env.reads || []), ...(u.env.writes || [])]); if (u.registers) { add('commands', u.registers.command); add('tools', u.registers.tool); add('agents', u.registers.agent); } }
    }
    for (const e of (j && j.manifest && j.manifest.errors) || []) errors.push(str(typeof e === 'string' ? e : e.message || JSON.stringify(e), 300));
    const shell = [];
    for (const [ev, arr] of Object.entries(hk.hooks || {})) for (const g of Array.isArray(arr) ? arr : []) for (const x of (g && g.hooks) || []) shell.push({ on: ev, cmd: str(x.command || x.url || x.prompt || x.type, 400) });
    const mcp = [], ms = { ...((readJson(path.join(d, '.mcp.json'), {}) || {}).mcpServers || readJson(path.join(d, '.mcp.json'), {}) || {}), ...(man.mcpServers && typeof man.mcpServers === 'object' ? man.mcpServers : {}) };
    for (const [n, s] of Object.entries(ms)) if (s && typeof s === 'object') mcp.push({ name: str(n, 80), cmd: str(s.url || [s.command, ...(Array.isArray(s.args) ? s.args : [])].filter(Boolean).join(' '), 400) });
    const lic = str(man.license, 60) || (w.files.concat(repoDir && repoDir !== d ? fs.readdirSync(repoDir).map((f) => ({ f })) : []).some((x) => /^(licen[sc]e|copying)(\.|$)/i.test(x.f)) ? 'có tệp LICENSE' : '');
    return { ok: !!(j && j.success), checked: !!j, errors: errors.slice(0, 8), uses, shell: shell.slice(0, 40), mcp, license: lic, version: str(man.version, 40), author: str(man.author && (man.author.name || man.author), 80), desc: str(man.description, 600), tags: kinds(d, man),
      deps: Array.isArray(man.dependencies) ? man.dependencies.map((x) => str(typeof x === 'string' ? x : x && x.name, 80)).filter(Boolean) : [],
      files: w.files.length, bytes: w.bytes, bins: w.files.filter((x) => BIN.test(x.f) || x.link).map((x) => x.f).slice(0, 20) };
  }
  // dấu vân tay nội dung: bấm Cài mà thư mục đã khác lúc soi thì phải soi lại
  function hashDir(d) { const h = crypto.createHash('sha256'); for (const x of walk(d).files.sort((a, b) => (a.f < b.f ? -1 : 1))) { h.update(x.f + '\0'); if (!x.link) h.update(fs.readFileSync(path.join(d, x.f))); } return h.digest('hex'); }
  async function inspect(id, name) {
    const s = stages.get(id) || fail('Bản tải tạm đã hết hạn, hãy mở lại link.'), p = s.plugins.find((x) => x.name === name && x.dir) || fail('Không có mod này trong kho.');
    const r = await inspectDir(p.dir, s.dir); p.seen = hashDir(p.dir);
    const old = metas()[name] || null, all = (u) => (u ? Object.entries(u).flatMap(([k, a]) => (a || []).map((x) => k + ':' + x)) : []);
    const was = old ? new Set([...all(old.uses), ...(old.shell || []).map((x) => 'shell:' + x.cmd)]) : null;
    return { ...r, desc: r.desc || p.desc, tags: [...new Set([...(p.tags || []), ...r.tags])], name, from: s.from, commit: s.commit, dir: p.dir, installed: old ? { from: old.from, version: old.version, commit: old.commit } : null,
      fresh: was ? [...all(r.uses), ...r.shell.map((x) => 'shell:' + x.cmd)].filter((x) => !was.has(x)) : [] };
  }

  // ---------- Chợ riêng của app + cài / bật / gỡ ----------
  const metas = () => readJson(metaFile(), {}) || {};
  function saveMarket(m) {
    writeJson(metaFile(), m);
    writeJson(mktFile(), { name: MKT, owner: { name: 'Claude GUI' }, description: 'Mod cài qua Claude GUI', plugins: Object.entries(m).map(([name, x]) => ({ ...(x.entry || {}), name, source: './plugins/' + name })) });
  }
  // chỉ giữ các khoá mô tả vô hại của mục trong chợ gốc; khoá lạ (lệnh cài, headersHelper…) bỏ hết
  const safeEntry = (e) => { const o = {}; for (const k of ['description', 'category', 'version', 'keywords', 'tags']) if (e && e[k] != null) o[k] = e[k]; return o; };
  async function ensureMarket() {
    const r = await cli(['marketplace', 'list', '--json']), L = Array.isArray(r.j) ? r.j : [], hit = L.find((x) => x.name === MKT);
    const same = hit && hit.path && path.resolve(hit.path).toLowerCase() === path.resolve(market()).toLowerCase();
    if (same) await cliOk(['marketplace', 'update', MKT], 'Không cập nhật được danh sách mod');
    else { if (hit) await cliOk(['marketplace', 'remove', MKT], 'Không gỡ được danh sách mod cũ'); await cliOk(['marketplace', 'add', market(), '--json'], 'CLI không nhận danh sách mod'); }
  }
  let chain = Promise.resolve(); // cài / gỡ lần lượt, không chồng nhau
  const locked = (fn) => (...a) => { const r = chain.then(() => fn(...a)); chain = r.catch(() => {}); return r; };
  const install = locked(async (id, name, info) => {
    const s = stages.get(id) || fail('Bản tải tạm đã hết hạn, hãy mở lại link.'), p = s.plugins.find((x) => x.name === name && x.dir) || fail('Không có mod này trong kho.');
    if (!p.seen || hashDir(p.dir) !== p.seen) fail('Nội dung mod đã đổi so với lúc xem. Hãy xem lại trước khi cài.');
    const m = metas(), dst = path.join(market(), 'plugins', name), bak = dst + '.cu', had = fs.existsSync(dst);
    rm(bak); fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (had) fs.renameSync(dst, bak);
    const back = () => { rm(dst); if (had) try { fs.renameSync(bak, dst); } catch {} };
    try {
      fs.cpSync(p.dir, dst, { recursive: true, dereference: false, filter: (f) => path.basename(f) !== '.git' && !fs.lstatSync(f).isSymbolicLink() });
      const man = path.join(dst, '.claude-plugin', 'plugin.json');
      if (!fs.existsSync(man)) writeJson(man, { name, version: '0.0.0', description: p.desc });
      const next = { ...m, [name]: { from: s.from, commit: s.commit, at: Date.now(), hash: p.seen, version: info && info.version, uses: info && info.uses, shell: info && info.shell, tags: info && info.tags, desc: str((info && info.desc) || p.desc, 600), entry: safeEntry(p.entry) } };
      saveMarket(next);
      await ensureMarket();
      const st = (await listAll()).find((x) => x.id === `${name}@${MKT}`);
      if (st) await cliOk(['update', `${name}@${MKT}`], 'Không cập nhật được mod').catch(async () => { await cliOk(['uninstall', `${name}@${MKT}`, '--json'], 'Không thay được bản cũ'); await cliOk(['install', `${name}@${MKT}`, '--json'], 'CLI không cài được mod'); });
      else await cliOk(['install', `${name}@${MKT}`, '--json'], 'CLI không cài được mod');
    } catch (e) { back(); saveMarket(m); throw e; }
    rm(bak); rev++;
    if (getSettings().modSocket == null) patchSettings({ modSocket: true });
    return { ok: true };
  });
  async function listAll() { const r = await cli(['list', '--json']); const L = Array.isArray(r.j) ? r.j : (r.j && r.j.installed) || null; if (!L) fail('Không đọc được danh sách plugin của CLI: ' + (r.text || 'không rõ lỗi')); return L; }
  async function list() {
    const m = metas(), out = [];
    for (const x of await listAll()) {
      const [name, mk] = String(x.id || '').split('@'); if (!name || mk === 'builtin') continue;
      const mine = mk === MKT ? m[name] : null, dir = x.readFromFolder || x.installPath || '';
      const man = dir ? readJson(path.join(dir, '.claude-plugin', 'plugin.json'), {}) : {};
      out.push({ id: x.id, name, market: mk, scope: x.scope, enabled: !!x.enabled, version: str(x.folderVersion || x.version, 40), dir, mine: !!mine, from: mine ? mine.from : '', commit: mine ? mine.commit : '', desc: (mine && mine.desc) || str(man.description), tags: dir ? kinds(dir, man) : [], errors: (x.errors || []).map((e) => str(typeof e === 'string' ? e : JSON.stringify(e), 200)).slice(0, 3) });
    }
    return out;
  }
  const ID_RE = /^[\w.-]+@[\w.-]+$/, SCOPES = ['user', 'project', 'local'];
  const toggle = locked(async (id, on, scope) => { if (!ID_RE.test(id)) fail('Tên mod không đúng.'); await cliOk([on ? 'enable' : 'disable', id, ...(SCOPES.includes(scope) ? ['--scope', scope] : [])], on ? 'Không bật được' : 'Không tắt được'); rev++; return true; });
  const remove = locked(async (id) => {
    if (!ID_RE.test(id)) fail('Tên mod không đúng.'); const [name, mk] = id.split('@');
    if (mk !== MKT) fail('Mod này không cài qua Claude GUI. Gỡ bằng lệnh: claude plugin uninstall ' + id);
    await cliOk(['uninstall', id, '-y', '--json'], 'Không gỡ được');
    const m = metas(); delete m[name]; saveMarket(m); if (NAME_RE.test(name)) rm(path.join(market(), 'plugins', name));
    await cli(['marketplace', 'update', MKT]); rev++; return true;
  });
  // có bản mới trên kho gốc không (chỉ hỏi mã commit, không tải)
  async function check() {
    const m = metas(), by = new Map(); for (const [n, x] of Object.entries(m)) if (/^https:/.test(x.from || '') && x.commit) by.set(x.from, [...(by.get(x.from) || []), n]);
    const out = {};
    await Promise.all([...by].slice(0, 30).map(async ([u, names]) => { const r = await run('git', ['ls-remote', '--', u, 'HEAD'], { timeout: 20000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } }); const c = (/^[0-9a-f]{40}/.exec(r.stdout) || [])[0]; for (const n of names) out[n] = !c ? 'loi' : c === m[n].commit ? 'moi-nhat' : 'co-ban-moi'; }));
    return out;
  }

  // ---------- Tìm trên buildwithclaude.com (chỉ gửi đúng từ khoá) ----------
  async function search(q, offset) {
    const u = `${SITE}/api/search?type=plugin&q=${encodeURIComponent(String(q || '').slice(0, 100))}&offset=${Math.max(0, +offset || 0)}`;
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
    try {
      const r = await net.fetch(u, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' }, signal: ac.signal });
      if (!r.ok) fail('buildwithclaude.com trả lỗi ' + r.status + '.');
      const j = await r.json();
      return { total: +j.totalHits || 0, more: !!j.hasMore, hits: (j.hits || []).filter((x) => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+/.test(x.url || '')).map((x) => ({ name: str(x.name, 90), desc: str(x.description, 260), url: x.url, stars: +x.stars || 0, repo: x.url.replace(/^https:\/\/github\.com\//, '').split('/').slice(0, 2).join('/') })) };
    } catch (e) { fail(e.name === 'AbortError' ? 'buildwithclaude.com không trả lời.' : /trả lỗi/.test(e.message) ? e.message : 'Không vào được buildwithclaude.com (' + e.message + ').'); } finally { clearTimeout(t); }
  }

  // ---------- Theme do mod đặt: lưu thành theme riêng trong kho theme ----------
  function saveTheme(o) {
    const id = 'mod-' + String(o.plugin || '').replace(/[^\w-]/g, '').slice(0, 60) + (o.dark ? '' : '-sang');
    if (!/^[0-9a-f]{120}$/i.test(o.c || '')) fail('Bảng màu không đúng.');
    let svg = ''; if (o.svg) { if (typeof o.svg !== 'string' || o.svg.length > 4e6 || !/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(o.svg)) fail('Cảnh của mod không phải SVG.'); svg = path.join(root(), 'themes', id + '.svg'); fs.mkdirSync(path.dirname(svg), { recursive: true }); fs.writeFileSync(svg, o.svg); }
    const t = { id, name: str(o.name, 60) || id, by: 'mod ' + str(o.plugin, 60), dark: o.dark ? 1 : 0, c: o.c.toLowerCase(), svg, at: Date.now() };
    patchSettings({ modThemes: { ...(getSettings().modThemes || {}), [id]: t } });
    return t;
  }

  const wrap = (fn) => async (_e, ...a) => { try { return { ok: true, v: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; } };
  const on = (n, fn) => ipcMain.handle('mods:' + n, wrap(fn));
  on('fetch', fetchRepo); on('drop', drop); on('inspect', inspect); on('install', install); on('list', list); on('toggle', toggle); on('remove', remove); on('check', check); on('search', search); on('theme', saveTheme);
  on('pickDir', async () => { const r = await dialog.showOpenDialog(getWin(), { title: 'Chọn thư mục mod', properties: ['openDirectory'] }); return r.canceled ? '' : r.filePaths[0] || ''; });
  // dọn bản tải tạm còn sót của lần chạy trước
  setTimeout(() => { if (!stages.size) rm(path.join(root(), 'stage')); }, 8000);
  return { rev: () => rev };
};
