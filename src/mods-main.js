'use strict';
// Plugin (gồm cả mod) — phần chạy ở tiến trình main: quét link (plugin-scan.js), tải kho về thư mục tạm, soi trước khi cài, rồi cài qua `claude plugin …`.
// Nguyên tắc: thứ được cài đúng là bản đã soi. Mỗi plugin được chép vào một chợ riêng của app (userData/mods/market)
// và CLI cài từ đó, nên tác giả đổi kho trên GitHub cũng không làm plugin trên máy đổi theo khi chưa soi lại.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MKT = 'claude-gui-mods';
const SITE = 'https://buildwithclaude.com';
const GIT_HOST = /(^|\.)(gitlab|bitbucket|codeberg|gitea)\./i;
const NAME_RE = /^[A-Za-z0-9][\w.-]{0,80}$/;

module.exports = ({ ipcMain, app, net, dialog, getWin, run, runCli, getSettings, patchSettings }) => {
  const P = require('./plugin-scan.js')({ net });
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
  // → { url, path?, sha?, ref?, want } (kho git) | { mk, want } (một plugin trong chợ) | { dir } | { page } (trang web phải quét)
  function parseSource(raw) {
    if (raw && typeof raw === 'object') {
      if (raw.stage) { const st = stages.get(raw.stage), p = st && st.plugins.find((x) => x.name === raw.name && x.spec); if (!p) fail('Bản tải tạm đã hết hạn, hãy mở lại link.'); return { ...p.spec, want: p.name, entry: p.entry, via: st.mk || '' }; }
      if (raw.mk) { if (!/^[\w-]+\/[\w.-]+$/.test(raw.mk) || !NAME_RE.test(raw.name || '')) fail('Nguồn không đúng.'); return { mk: raw.mk, want: raw.name }; }
      const x = P.extSpec({ source: 'url', ...raw }); if (!x) fail('Nguồn không đúng.'); return { ...x, want: str(raw.name, 90) };
    }
    let s = String(raw || '').trim().replace(/^["']|["']$/g, '');
    const m = /--marketplace[= ]\s*(\S+)/.exec(s) || /plugin\s+marketplace\s+add\s+(\S+)/.exec(s);
    const want = (/plugin\s+(?:install|i)\s+([\w.-]+)/.exec(s) || [])[1] || '';
    if (m) s = m[1];
    const at = !m && /plugin\s+(?:install|i)\s+([\w.-]+)@([\w.-]+)/.exec(s); // "/plugin install ten@cho" của chợ chính thức
    if (at) { if (!P.OFFICIAL[at[2]]) fail(`Chưa biết chợ “${at[2]}” ở đâu. Hãy dán cả lệnh /plugin marketplace add, hoặc link của chợ.`); return { mk: P.OFFICIAL[at[2]], want: at[1] }; }
    if (/^[\w-]+\/[\w.-]+$/.test(s)) return { url: `https://github.com/${s.replace(/\.git$/, '')}`, want };
    s = s.replace(/^http:\/\//i, 'https://'); if (/^[\w-]+(\.[\w-]+)+\/\S/.test(s)) s = 'https://' + s; // dán thiếu https://
    if (/^https:\/\//i.test(s)) {
      let u; try { u = new URL(s); } catch { fail('Link không đúng.'); }
      if (u.username || u.password) fail('Link không được kèm mật khẩu.');
      const seg = u.pathname.split('/').filter(Boolean);
      if (/^(www\.)?github\.com$/i.test(u.hostname)) {
        if (seg.length < 2) fail('Link phải trỏ tới một kho, ví dụ https://github.com/ten/kho.');
        const t = P.treeSrc(`https://github.com/${seg.join('/')}`); if (t && t.path) return { url: t.url, path: t.path, sha: t.sha, ref: t.ref, want };
        return { url: `https://github.com/${seg[0]}/${seg[1].replace(/\.git$/, '')}`, want };
      }
      if (!/\.git$/i.test(u.pathname) && !(GIT_HOST.test(u.hostname) && seg.length >= 2)) return { page: u.href };
      return { url: `https://${u.host}/${seg.join('/').replace(/\/-\/.*$/, '')}`, want };
    }
    if (path.isAbsolute(s) && fs.existsSync(s) && fs.statSync(s).isDirectory()) return { dir: path.resolve(s), want };
    fail('Dán link kho GitHub, link một trang plugin, dạng ten/kho, hoặc chọn thư mục trên máy.');
  }

  // Liệt kê plugin trong một kho đã tải
  function readRepo(dir) {
    const mk = readJson(path.join(dir, '.claude-plugin', 'marketplace.json'), null), own = readJson(path.join(dir, '.claude-plugin', 'plugin.json'), null);
    if (!mk && !own) fail('Kho này không có plugin nào cho Claude Code (thiếu .claude-plugin/marketplace.json và plugin.json).');
    const base = mk && mk.metadata && typeof mk.metadata.pluginRoot === 'string' ? path.resolve(dir, mk.metadata.pluginRoot) : dir;
    const list = mk && Array.isArray(mk.plugins) ? mk.plugins : [{ name: own.name, source: './' }];
    const out = [];
    for (const p of list.slice(0, 600)) {
      if (!p || !NAME_RE.test(p.name || '')) continue;
      if (typeof p.source !== 'string') { // nguồn nằm ở kho khác: phải soi kho đó
        const spec = P.extSpec(p.source);
        out.push({ name: p.name, desc: str(p.description), spec, ext: spec ? spec.url : '', extOnly: true, entry: p });
        continue;
      }
      const d = path.resolve(base, p.source);
      if (!inside(dir, d) || !fs.existsSync(d) || (fs.existsSync(d) && !inside(fs.realpathSync(dir), fs.realpathSync(d)))) continue;
      const man = readJson(path.join(d, '.claude-plugin', 'plugin.json'), {});
      out.push({ name: p.name, desc: str(p.description || man.description), dir: d, tags: kinds(d, merged(man, p), p), entry: p });
    }
    if (!out.length) fail('Kho này không có plugin nào dùng được.');
    return { name: str(mk && mk.name, 80) || own.name, desc: str(mk && (mk.description || (mk.metadata && mk.metadata.description))), plugins: out };
  }
  // Chợ được phép khai thêm thành phần cho plugin ngay trong mục của chợ → soi và cài đều phải tính cả phần đó
  const REL = (a) => (typeof a === 'string' ? [a] : Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && /^\.(\/|$)/.test(x) && !x.split(/[\\/]/).includes('..')), OBJ = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : null);
  function extras(e) { const o = {}; for (const k of ['skills', 'commands', 'agents']) if (REL(e && e[k]).length) o[k] = REL(e[k]); for (const k of ['lspServers', 'mcpServers', 'hooks']) if (OBJ(e && e[k])) o[k] = e[k]; return o; }
  const merged = (man, e) => { const x = extras(e), o = { ...man }; for (const k of Object.keys(x)) if (o[k] == null) o[k] = x[k]; else if (OBJ(o[k]) && OBJ(x[k])) o[k] = { ...x[k], ...o[k] }; return o; };
  // một thư mục plugin đơn lẻ (link trỏ thẳng, hoặc plugin nằm ở kho khác)
  function readOne(dir, sub, want, entry) {
    const d = sub ? path.resolve(dir, sub) : dir; if (!inside(dir, d) || !fs.existsSync(d) || !inside(fs.realpathSync(dir), fs.realpathSync(d))) fail('Thư mục của plugin không còn trong kho.');
    const man = readJson(path.join(d, '.claude-plugin', 'plugin.json'), null);
    if (!man && fs.existsSync(path.join(d, '.claude-plugin', 'marketplace.json')) && !entry) return readRepo(d);
    const eff = merged(man || {}, entry), tags = kinds(d, eff, entry); if (!man && !tags.length) fail('Thư mục này không có plugin nào cho Claude Code.');
    const slug = String(want || '').toLowerCase().replace(/[^\w.-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, ''), name = [entry && entry.name, man && man.name, slug, path.basename(d)].find((n) => NAME_RE.test(n || '')) || fail('Plugin này không có tên hợp lệ.');
    return { name, desc: str((entry && entry.description) || (man && man.description)), plugins: [{ name, desc: str((entry && entry.description) || (man && man.description)), dir: d, tags, entry: entry || null }] };
  }
  const has = (d, n) => { try { return fs.readdirSync(path.join(d, n)).length > 0; } catch { return false; } };
  function hooksOf(d, man) { return readJson(path.join(d, 'hooks', 'hooks.json'), null) || (man && man.hooks && typeof man.hooks === 'object' && !Array.isArray(man.hooks) ? man.hooks : null) || {}; }
  function kinds(d, man, entry) {
    const hk = hooksOf(d, man), t = [];
    if (Array.isArray(hk.modules) && hk.modules.length) t.push('mod');
    if (hk.hooks && Object.keys(hk.hooks).length) t.push('hook');
    if (has(d, 'themes') || /theme/i.test((entry && entry.category) || '')) t.push('theme');
    if (has(d, 'skills') || fs.existsSync(path.join(d, 'SKILL.md')) || (man && man.skills)) t.push('skill');
    if (has(d, 'commands') || (man && man.commands)) t.push('lệnh');
    if (has(d, 'agents') || (man && man.agents)) t.push('tác tử');
    if (fs.existsSync(path.join(d, '.mcp.json')) || (man && man.mcpServers)) t.push('MCP');
    if (fs.existsSync(path.join(d, '.lsp.json')) || (man && man.lspServers)) t.push('LSP');
    return t;
  }

  // Tải kho về thư mục tạm. Không chạy hook git, không lấy submodule, không hỏi mật khẩu.
  async function gitGet(src, dir) {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_LFS_SKIP_SMUDGE: '1' };
    const safe = ['-c', 'core.hooksPath=' + path.join(root(), 'khong-co-hook'), '-c', 'core.symlinks=false', '-c', 'core.longpaths=true', '-c', 'protocol.file.allow=never'];
    const git = async (a, timeout = 180000) => { const r = await run('git', [...safe, ...a], { timeout, env }); if (r.code !== 0) { rm(dir); fail(/ENOENT/.test(r.error || '') ? 'Máy chưa có git nên chưa tải được kho. Cài Git rồi thử lại.' : /not found|Authentication|could not read/i.test(r.stderr) ? 'Không tìm thấy kho này, hoặc kho riêng tư.' : 'Không tải được kho: ' + r.stderr.trim().split('\n').pop().slice(0, 300)); } return r; };
    if (!src.path && !src.sha && !src.ref) await git(['clone', '--depth', '1', '--single-branch', '--no-tags', '--', src.url, dir]);
    else { // đúng một commit / nhánh, và chỉ thư mục cần dùng
      await git(['init', '-q', dir]); const G = ['-C', dir]; await git([...G, 'remote', 'add', 'origin', src.url]);
      if (src.path) await git([...G, 'sparse-checkout', 'set', '--cone', '--', src.path]);
      await git([...G, 'fetch', '-q', '--depth', '1', '--no-tags', ...(src.path ? ['--filter=blob:none'] : []), 'origin', src.sha || src.ref || 'HEAD']);
      await git([...G, 'checkout', '-q', '--detach', 'FETCH_HEAD']);
    }
    return (await git(['-C', dir, 'rev-parse', 'HEAD'], 15000)).stdout.trim();
  }
  const sameSrc = (m, x) => (x.src.mk ? m.via === x.src.mk : String(m.from || '').toLowerCase() === x.src.url.toLowerCase() && (m.path || '') === (x.src.path || ''));
  function mark(items) { const M = Object.entries(metas()); return items.map((x) => ({ ...x, installed: M.some(([n, m]) => sameSrc(m, x) && (!x.src.mk || n === x.name)) })); }
  const asPage = (s) => ({ page: true, title: s.title, url: s.url, readme: !!s.readme, items: mark(s.items), repos: s.repos, more: s.more });
  async function probe(repos) { const r = await P.probe(repos); return { errs: r.errs, items: mark(r.found.flatMap((x) => x.items)) }; }
  async function fetchRepo(raw) {
    let src = parseSource(raw);
    if (src.page) { const s = await P.scan(src.page); if (!s.items.length && !s.repos.length) fail('Không thấy link plugin nào trên trang này. Có thể trang tải nội dung bằng JavaScript hoặc cần đăng nhập. Hãy dán link GitHub của plugin.'); return asPage(s); }
    if (src.url && !src.path && !src.sha && !src.ref && !src.entry && /^https:\/\/github\.com\//.test(src.url)) { // đọc mục lục của kho trước, khỏi tải cả kho
      const mk = src.url.slice(19), norm = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); let M = 1; try { M = await P.manifest(mk); } catch {}
      if (M && M.market) { const L = P.itemsOf(mk, M), hit = L.length === 1 ? L[0] : src.want ? L.find((x) => x.name === src.want) || L.find((x) => norm(x.name) === norm(src.want)) : null; if (hit) src = { mk, want: hit.name }; else if (L.length) return asPage({ title: mk, url: src.url, items: L, repos: [], more: 0 }); }
      else if (!M && !src.want) { const s = await P.readme(mk); if (s) return asPage(s); } // không phải plugin nhưng README liệt kê nhiều kho (awesome-…)
    }
    if (src.mk) { // plugin trong một chợ: đọc mục của nó rồi chỉ tải đúng phần cần
      const M = await P.manifest(src.mk).catch(() => null), e = M && M.market && M.market.plugins.find((p) => p && p.name === src.want), via = src.mk;
      if (!e) src = { url: 'https://github.com/' + via, want: src.want };
      else if (typeof e.source !== 'string') src = { ...(P.extSpec(e.source) || fail('Plugin này dùng kiểu cài riêng, app chưa hỗ trợ.')), want: src.want, entry: e, via };
      else { const pr = M.market.metadata && typeof M.market.metadata.pluginRoot === 'string' ? M.market.metadata.pluginRoot : '', q = path.posix.normalize(path.posix.join('/', pr.replace(/\\/g, '/'), e.source.replace(/\\/g, '/'))).replace(/^\/+|\/+$/g, ''); src = { url: 'https://github.com/' + via, path: q, want: src.want, entry: e, via }; }
    }
    for (const [id, s] of stages) if (Date.now() - s.at > 3600e3) drop(id);
    const id = crypto.randomBytes(6).toString('hex');
    let dir = src.dir, commit = '';
    if (src.url) {
      dir = path.join(root(), 'stage', id);
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      commit = await gitGet(src, dir);
    }
    try {
      const one = !!(src.path || src.entry), repo = one ? readOne(dir, src.path, src.want, src.entry) : readRepo(dir);
      const mk = !one && /^https:\/\/github\.com\//.test(src.url || '') ? src.url.slice(19) : '';
      stages.set(id, { dir, from: src.url || src.dir, path: src.path || '', via: src.via || '', mk, commit, temp: !!src.url, plugins: repo.plugins, at: Date.now() });
      const mine = metas();
      return { id, from: src.url || src.dir, commit, name: repo.name, desc: repo.desc, want: src.want, plugins: repo.plugins.map((p) => ({ name: p.name, desc: p.desc, tags: p.tags || [], ext: p.ext || '', extOnly: !!p.extOnly, can: !p.extOnly || !!p.spec, installed: !!mine[p.name] })) };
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
  async function inspectDir(d, repoDir, entry) {
    const own = readJson(path.join(d, '.claude-plugin', 'plugin.json'), {}), ex = extras(entry), man = merged(own, entry), w = walk(d);
    const hk = { ...hooksOf(d, own) }; if (ex.hooks) { const x = ex.hooks.hooks || ex.hooks; hk.hooks = { ...(hk.hooks || {}) }; for (const [k, a] of Object.entries(x)) if (Array.isArray(a)) hk.hooks[k] = [...(hk.hooks[k] || []), ...a]; }
    const noMan = !fs.existsSync(path.join(d, '.claude-plugin', 'plugin.json')); // plugin chỉ khai trong chợ: soi trên bản chép có plugin.json do app viết
    const vd = noMan ? path.join(root(), 'stage', 'soi-' + crypto.randomBytes(5).toString('hex')) : d; if (noMan) { copyPlugin(d, vd); writeManifest(vd, entry || {}, path.basename(d)); }
    const v = await runCli(['plugin', 'validate', vd, '--json'], { timeout: 60000 }); if (noMan) rm(vd);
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
    const ref = (v) => REL(v).reduce((o, f) => { const j = readJson(path.join(d, f), {}) || {}; return { ...o, ...(j.mcpServers || j.lspServers || j) }; }, {});
    if (!OBJ(man.mcpServers)) Object.assign(ms, ref(man.mcpServers));
    const lsp = Object.entries({ ...(readJson(path.join(d, '.lsp.json'), {}) || {}), ...(OBJ(man.lspServers) || ref(man.lspServers)) }).filter(([, s]) => OBJ(s)).map(([n, s]) => ({ name: str(n, 80), cmd: str([s.command, ...(Array.isArray(s.args) ? s.args : [])].filter(Boolean).join(' '), 400) }));
    for (const [n, s] of Object.entries(ms)) if (s && typeof s === 'object') mcp.push({ name: str(n, 80), cmd: str(s.url || [s.command, ...(Array.isArray(s.args) ? s.args : [])].filter(Boolean).join(' '), 400) });
    const lic = str(man.license, 60) || (w.files.concat(repoDir && repoDir !== d ? fs.readdirSync(repoDir).map((f) => ({ f })) : []).some((x) => /^(licen[sc]e|copying)(\.|$)/i.test(x.f)) ? 'có tệp LICENSE' : '');
    return { ok: !!(j && j.success), checked: !!j, errors: errors.slice(0, 8), uses, shell: shell.slice(0, 40), mcp, lsp, license: lic, version: str(man.version, 40), author: str(man.author && (man.author.name || man.author), 80), desc: str(man.description, 600), tags: kinds(d, man),
      deps: Array.isArray(man.dependencies) ? man.dependencies.map((x) => str(typeof x === 'string' ? x : x && x.name, 80)).filter(Boolean) : [],
      files: w.files.length, bytes: w.bytes, bins: w.files.filter((x) => BIN.test(x.f) || x.link).map((x) => x.f).slice(0, 20) };
  }
  // dấu vân tay nội dung: bấm Cài mà thư mục đã khác lúc soi thì phải soi lại
  function hashDir(d) { const h = crypto.createHash('sha256'); for (const x of walk(d).files.sort((a, b) => (a.f < b.f ? -1 : 1))) { h.update(x.f + '\0'); if (!x.link) h.update(fs.readFileSync(path.join(d, x.f))); } return h.digest('hex'); }
  async function inspect(id, name) {
    const s = stages.get(id) || fail('Bản tải tạm đã hết hạn, hãy mở lại link.'), p = s.plugins.find((x) => x.name === name && x.dir) || fail('Không có plugin này trong kho.');
    const r = await inspectDir(p.dir, s.dir, p.entry); p.seen = hashDir(p.dir);
    const old = metas()[name] || null, all = (u) => (u ? Object.entries(u).flatMap(([k, a]) => (a || []).map((x) => k + ':' + x)) : []);
    const was = old ? new Set([...all(old.uses), ...(old.shell || []).map((x) => 'shell:' + x.cmd)]) : null;
    return { ...r, desc: r.desc || p.desc, tags: [...new Set([...(p.tags || []), ...r.tags])], name, from: s.from, path: s.path, via: s.via, commit: s.commit, dir: p.dir, installed: old ? { from: old.from, version: old.version, commit: old.commit } : null,
      fresh: was ? [...all(r.uses), ...r.shell.map((x) => 'shell:' + x.cmd)].filter((x) => !was.has(x)) : [] };
  }

  // ---------- Chợ riêng của app + cài / bật / gỡ ----------
  const metas = () => readJson(metaFile(), {}) || {};
  function saveMarket(m) {
    writeJson(metaFile(), m);
    writeJson(mktFile(), { name: MKT, owner: { name: 'Claude GUI' }, description: 'Plugin cài qua Claude GUI', plugins: Object.entries(m).map(([name, x]) => ({ ...(x.entry || {}), name, source: './plugins/' + name })) });
  }
  // giữ các khoá mô tả vô hại và các thành phần đã cho xem ở màn soi (extras); khoá lạ (lệnh cài, headersHelper…) bỏ hết
  const safeEntry = (e, bare) => { const o = bare ? {} : extras(e); for (const k of ['description', 'category', 'version', 'keywords', 'tags']) if (e && e[k] != null) o[k] = e[k]; return o; };
  const copyPlugin = (from, to) => fs.cpSync(from, to, { recursive: true, dereference: false, filter: (f) => path.basename(f) !== '.git' && !fs.lstatSync(f).isSymbolicLink() });
  // plugin không có plugin.json: thành phần chợ khai được ghi vào plugin.json của bản chép
  function writeManifest(dst, e, name, desc) { writeJson(path.join(dst, '.claude-plugin', 'plugin.json'), { name: NAME_RE.test(e.name || '') ? e.name : name.replace(/[^\w.-]+/g, '-'), version: str(e.version, 40) || '0.0.0', description: str(e.description, 600) || desc || '', ...extras(e) }); }
  async function ensureMarket() {
    const r = await cli(['marketplace', 'list', '--json']), L = Array.isArray(r.j) ? r.j : [], hit = L.find((x) => x.name === MKT);
    const same = hit && hit.path && path.resolve(hit.path).toLowerCase() === path.resolve(market()).toLowerCase();
    if (same) await cliOk(['marketplace', 'update', MKT], 'Không cập nhật được danh sách plugin');
    else { if (hit) await cliOk(['marketplace', 'remove', MKT], 'Không gỡ được danh sách plugin cũ'); await cliOk(['marketplace', 'add', market(), '--json'], 'CLI không nhận danh sách plugin'); }
  }
  let chain = Promise.resolve(); // cài / gỡ lần lượt, không chồng nhau
  const locked = (fn) => (...a) => { const r = chain.then(() => fn(...a)); chain = r.catch(() => {}); return r; };
  const install = locked(async (id, name, info) => {
    const s = stages.get(id) || fail('Bản tải tạm đã hết hạn, hãy mở lại link.'), p = s.plugins.find((x) => x.name === name && x.dir) || fail('Không có plugin này trong kho.');
    if (!p.seen || hashDir(p.dir) !== p.seen) fail('Nội dung plugin đã đổi so với lúc xem. Hãy xem lại trước khi cài.');
    const m = metas(), dst = path.join(market(), 'plugins', name), bak = dst + '.cu', had = fs.existsSync(dst);
    rm(bak); fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (had) fs.renameSync(dst, bak);
    const back = () => { rm(dst); if (had) try { fs.renameSync(bak, dst); } catch {} };
    try {
      copyPlugin(p.dir, dst);
      const bare = !fs.existsSync(path.join(dst, '.claude-plugin', 'plugin.json')); if (bare) writeManifest(dst, { ...(p.entry || {}), name }, name, p.desc);
      const next = { ...m, [name]: { from: s.from, path: s.path, via: s.via || s.mk, commit: s.commit, at: Date.now(), hash: p.seen, version: info && info.version, uses: info && info.uses, shell: info && info.shell, tags: info && info.tags, desc: str((info && info.desc) || p.desc, 600), entry: safeEntry(p.entry, bare) } };
      saveMarket(next);
      await ensureMarket();
      const st = (await listAll()).find((x) => x.id === `${name}@${MKT}`);
      if (st) await cliOk(['update', `${name}@${MKT}`], 'Không cập nhật được plugin').catch(async () => { await cliOk(['uninstall', `${name}@${MKT}`, '--json'], 'Không thay được bản cũ'); await cliOk(['install', `${name}@${MKT}`, '--json'], 'CLI không cài được plugin'); });
      else await cliOk(['install', `${name}@${MKT}`, '--json'], 'CLI không cài được plugin');
    } catch (e) { back(); saveMarket(m); throw e; }
    rm(bak); rev++;
    if (getSettings().modSocket == null && info && Array.isArray(info.tags) && info.tags.includes('mod')) patchSettings({ modSocket: true });
    return { ok: true };
  });
  async function listAll() { const r = await cli(['list', '--json']); const L = Array.isArray(r.j) ? r.j : (r.j && r.j.installed) || null; if (!L) fail('Không đọc được danh sách plugin của CLI: ' + (r.text || 'không rõ lỗi')); return L; }
  async function list() {
    const m = metas(), out = [];
    for (const x of await listAll()) {
      const [name, mk] = String(x.id || '').split('@'); if (!name || mk === 'builtin') continue;
      const mine = mk === MKT ? m[name] : null, dir = x.readFromFolder || x.installPath || '';
      const man = dir ? readJson(path.join(dir, '.claude-plugin', 'plugin.json'), {}) : {};
      out.push({ id: x.id, name, market: mk, scope: x.scope, enabled: !!x.enabled, version: str(x.folderVersion || x.version, 40), dir, mine: !!mine, from: mine ? mine.from : '', path: mine ? mine.path || '' : '', again: !mine ? null : mine.via ? { mk: mine.via, name } : mine.path ? { url: mine.from, path: mine.path, name } : mine.from, commit: mine ? mine.commit : '', desc: (mine && mine.desc) || str(man.description), tags: dir ? kinds(dir, man) : [], errors: (x.errors || []).map((e) => str(typeof e === 'string' ? e : JSON.stringify(e), 200)).slice(0, 3) });
    }
    return out;
  }
  const ID_RE = /^[\w.-]+@[\w.-]+$/, SCOPES = ['user', 'project', 'local'];
  const toggle = locked(async (id, on, scope) => { if (!ID_RE.test(id)) fail('Tên plugin không đúng.'); await cliOk([on ? 'enable' : 'disable', id, ...(SCOPES.includes(scope) ? ['--scope', scope] : [])], on ? 'Không bật được' : 'Không tắt được'); rev++; return true; });
  const remove = locked(async (id) => {
    if (!ID_RE.test(id)) fail('Tên plugin không đúng.'); const [name, mk] = id.split('@');
    if (mk !== MKT) fail('Plugin này không cài qua Claude GUI. Gỡ bằng lệnh: claude plugin uninstall ' + id);
    await cliOk(['uninstall', id, '-y', '--json'], 'Không gỡ được');
    const m = metas(); delete m[name]; saveMarket(m); if (NAME_RE.test(name)) rm(path.join(market(), 'plugins', name));
    await cli(['marketplace', 'update', MKT]); rev++; return true;
  });
  // có bản mới trên kho gốc không (chỉ hỏi mã commit, không tải)
  async function check() {
    const m = metas(), by = new Map(); for (const [n, x] of Object.entries(m)) if (/^https:/.test(x.from || '') && x.commit) by.set(x.from, [...(by.get(x.from) || []), n]);
    const out = {};
    // plugin mà chợ ghim ở một commit: so với commit chợ đang ghim, không so với bản mới nhất của kho
    const pin = new Map(); await Promise.all([...new Set(Object.values(m).map((x) => x.via).filter(Boolean))].slice(0, 30).map(async (v) => { try { pin.set(v, await P.manifest(v)); } catch {} }));
    for (const [n, x] of Object.entries(m)) { const M = x.via && pin.get(x.via), e = M && M.market && M.market.plugins.find((p) => p && p.name === n), sp = e && typeof e.source !== 'string' ? P.extSpec(e.source) : null; if (sp && sp.sha) { out[n] = sp.sha === x.commit ? 'moi-nhat' : 'co-ban-moi'; for (const [u, L] of by) { const r = L.filter((y) => y !== n); if (r.length) by.set(u, r); else by.delete(u); } } }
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
  on('fetch', fetchRepo); on('probe', probe); on('drop', drop); on('inspect', inspect); on('install', install); on('list', list); on('toggle', toggle); on('remove', remove); on('check', check); on('search', search); on('theme', saveTheme);
  on('pickDir', async () => { const r = await dialog.showOpenDialog(getWin(), { title: 'Chọn thư mục plugin', properties: ['openDirectory'] }); return r.canceled ? '' : r.filePaths[0] || ''; });
  // dọn bản tải tạm còn sót của lần chạy trước
  setTimeout(() => { if (!stages.size) rm(path.join(root(), 'stage')); }, 8000);
  return { rev: () => rev };
};
