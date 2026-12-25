'use strict';
// Quét một trang web (hoặc README) để tìm plugin của Claude Code. Chỉ đọc chữ: không chạy script của trang, không gửi cookie.
//   scan(url)    → { title, items: plugin đã biết chắc nguồn, repos: các kho còn phải hỏi xem có plugin không }
//   probe(repos) → hỏi từng kho trên GitHub có .claude-plugin/ không, trả plugin tìm thấy
//   manifest(mk) → marketplace.json / plugin.json của một kho GitHub (nhớ 10 phút)
const NAME_RE = /^[A-Za-z0-9][\w.-]{0,80}$/, REPO_RE = /^[A-Za-z0-9][\w-]{0,38}\/[\w.-]{1,100}$/;
const OFFICIAL = { 'claude-plugins-official': 'anthropics/claude-plugins-official' };
// github.com/<đây>/… không phải tên người dùng
const NOT_OWNER = new Set('topics features sponsors orgs about login join marketplace collections trending search settings explore apps enterprise pricing security site contact customer-stories readme new notifications user-attachments assets stars users codespaces copilot'.split(' '));
const KIND = { mcp_server: 'MCP', skill: 'skill', command: 'lệnh', hook: 'hook', agent: 'tác tử', lsp_server: 'LSP', theme: 'theme', mod: 'mod' };
const MAX_REPOS = 400;

module.exports = ({ net }) => {
  const str = (v, n = 300) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const fail = (m) => { throw new Error(m); };
  const ent = (s) => s.replace(/&(amp|quot|lt|gt|#39|#x27|nbsp);/g, (_, k) => ({ amp: '&', quot: '"', lt: '<', gt: '>', '#39': "'", '#x27': "'", nbsp: ' ' }[k]));
  const unq = (s) => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };
  const cleanRepo = (s) => { const [o, r] = s.replace(/^\/+/, '').split('/'); const x = `${o}/${(r || '').replace(/[.]+$/, '').replace(/\.git$/i, '')}`; return REPO_RE.test(x) && !NOT_OWNER.has(o.toLowerCase()) ? x : ''; };

  async function get(url, ms, max) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await net.fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html,application/json,text/plain,*/*' }, credentials: 'omit', signal: ac.signal });
      if (!r.ok) return { status: r.status, text: '' };
      if (+(r.headers.get('content-length') || 0) > max) return { status: 413, text: '' };
      const text = await r.text(); return text.length > max ? { status: 413, text: '' } : { status: 200, text };
    } catch (e) { return { status: 0, text: '', error: e.name === 'AbortError' ? 'không trả lời' : e.message }; } finally { clearTimeout(t); }
  }

  // ---------- Kho GitHub ----------
  const raw = (mk, f) => `https://raw.githubusercontent.com/${mk}/HEAD/${f}`, cache = new Map();
  async function manifest(mk) {
    if (!REPO_RE.test(mk)) return null;
    const c = cache.get(mk); if (c && Date.now() - c.at < 600e3) return c.p;
    const p = (async () => {
      const rd = async (f) => { const r = await get(raw(mk, '.claude-plugin/' + f), 12000, 8e6); if (r.status === 200) try { return JSON.parse(r.text.replace(/^\uFEFF/, '')); } catch { return null; } if (r.status !== 404) throw new Error('mạng'); return null; };
      const m = await rd('marketplace.json'); if (m && Array.isArray(m.plugins)) return { market: m };
      const own = await rd('plugin.json'); return own && NAME_RE.test(own.name || '') ? { own } : null;
    })();
    cache.set(mk, { at: Date.now(), p }); p.catch(() => cache.delete(mk)); return p;
  }
  // Nguồn của một mục trong chợ khi plugin nằm ở kho khác → { url, path, ref, sha }; null = loại app không cài được
  function extSpec(s) {
    if (!s || typeof s !== 'object') return null;
    let url = s.source === 'github' || (!s.url && s.repo) ? s.repo : s.url; if (typeof url !== 'string' || !['github', 'url', 'git', 'git-subdir', undefined].includes(s.source)) return null;
    if (/^[\w-]+\/[\w.-]+$/.test(url)) url = 'https://github.com/' + url;
    let u; try { u = new URL(url); } catch { return null; } if (u.protocol !== 'https:' || u.username || u.password) return null;
    const path = typeof s.path === 'string' ? s.path.replace(/\\/g, '/').replace(/^\.?\/+|\/+$/g, '').replace(/^\.$/, '') : ''; if (path.split('/').includes('..')) return null;
    return { url: u.href.replace(/\/+$/, '').replace(/^(https:\/\/github\.com\/.*)\.git$/i, '$1'), path, ref: typeof s.ref === 'string' && /^[\w][\w./-]{0,150}$/.test(s.ref) ? s.ref : '', sha: /^[0-9a-f]{40}$/i.test(s.sha || '') ? s.sha : '' };
  }
  function itemsOf(mk, m) {
    if (!m) return [];
    if (m.own) return [{ name: m.own.name, desc: str(m.own.description), where: mk, src: { url: 'https://github.com/' + mk, name: m.own.name } }];
    return m.market.plugins.slice(0, 1500).filter((p) => p && NAME_RE.test(p.name || '') && (typeof p.source === 'string' || extSpec(p.source))).map((p) => ({ name: p.name, desc: str(p.description), where: mk, src: { mk, name: p.name } }));
  }
  async function probe(repos) {
    const list = [...new Set((Array.isArray(repos) ? repos : []).map(String).filter((r) => REPO_RE.test(r)))].slice(0, 40), out = [], errs = []; let i = 0;
    await Promise.all(Array.from({ length: 10 }, async () => { while (i < list.length) { const r = list[i++]; try { out.push({ repo: r, items: itemsOf(r, await manifest(r)) }); } catch { errs.push(r); } } }));
    return { found: list.map((r) => out.find((x) => x.repo === r)).filter((x) => x && x.items.length), errs: errs.length };
  }

  // ---------- Đọc một trang ----------
  // https://github.com/a/b/tree/<ref>/<thư mục> → nguồn cụ thể
  function treeSrc(u) { const m = /^https:\/\/github\.com\/([\w-]+\/[\w.-]+?)(?:\.git)?(?:\/tree\/(\w[\w.-]*)(?:\/([^?#"'<>\s]*))?)?\/?(?:[?#].*)?$/.exec(u || ''), mk = m && cleanRepo(m[1]); if (!mk) return null; const p = decodeURIComponent(m[3] || '').replace(/\/+$/, ''); if (p.split('/').includes('..')) return null; const sha = /^[0-9a-f]{40}$/i.test(m[2] || ''); return { mk, url: 'https://github.com/' + mk, path: p, sha: sha ? m[2] : '', ref: m[2] && !sha ? m[2] : '' }; }
  async function read(text, pageUrl) {
    const flat = text.replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/\\"/g, '"'), items = [], seen = new Set();
    const slug = pageUrl ? decodeURIComponent(new URL(pageUrl).pathname.split('/').filter(Boolean).pop() || '').toLowerCase() : '';
    const add = (x) => { const k = (x.src.mk ? 'm:' + x.src.mk + ':' + x.src.name : 'u:' + x.src.url + ':' + x.src.path).toLowerCase(); if (seen.has(k)) return; seen.add(k); items.push(x); };
    const h1 = str(ent(((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(text) || [])[1] || '').replace(/<[^>]+>/g, '')), 80), title = str(ent((/<title[^>]*>([^<]*)/i.exec(text) || [])[1] || ''), 120);
    let known = false; // trang có dữ liệu plugin rõ ràng: không cần dò mọi link kho nữa
    // 1. claude.com: bản ghi plugin nằm trong dữ liệu Next.js, kèm kho + thư mục + mã commit
    let fl = ''; for (const m of text.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) try { fl += JSON.parse(m[1]); } catch {}
    for (const l of fl.split('\n')) {
      const m = /^[0-9a-f]+:([[{].*)$/.exec(l); if (!m || !m[1].includes('"sourceUrl"')) continue; let j; try { j = JSON.parse(m[1]); } catch { continue; }
      (function walk(x, d) {
        if (!x || typeof x !== 'object' || d > 60) return; if (Array.isArray(x)) { for (const y of x) walk(y, d + 1); return; }
        const s = typeof x.sourceUrl === 'string' ? treeSrc(x.sourceUrl) : null;
        if (s && (x.title || x.name)) { known = true; const nm = str(x.title || x.name, 90); add({ name: nm, desc: str(x.subheading || x.description), where: s.mk, tags: (Array.isArray(x.componentTypes) ? x.componentTypes : []).map((k) => KIND[k]).filter(Boolean), src: { url: s.url, path: s.path, sha: s.sha, ref: s.ref, name: nm }, main: !!slug && String(x.slug || '').toLowerCase() === slug, n: +x.installs || 0 }); }
        for (const k in x) walk(x[k], d + 1);
      })(j, 0);
    }
    // trang riêng của một plugin: nút "xem mã nguồn" trỏ thẳng tới thư mục ở một commit
    const pins = [...new Set([...text.matchAll(/href="(https:\/\/github\.com\/[^"]+\/tree\/[0-9a-f]{40}[^"]*)"/g)].map((m) => ent(m[1])))];
    if (pins.length === 1) { const s = treeSrc(pins[0]); if (s) { known = true; const k = items.find((x) => x.where === s.mk && x.src.path === s.path); if (k) k.main = true; else add({ name: h1 || s.path.split('/').pop() || s.mk.split('/')[1], desc: str(ent((/<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(text) || [])[1] || '')), where: s.mk, src: { url: s.url, path: s.path, sha: s.sha, ref: '', name: slug }, main: true }); } }
    // 2. claudemarketplaces.com: marketplaceRepo + name
    for (const m of flat.matchAll(/(?:"?description"?:"((?:[^"\\]|\\.){0,1200})",(?:"?\w+"?:"[^"]{0,300}",){0,4})?"?marketplaceRepo"?:"([\w-]+\/[\w.-]+)","?name"?:"([\w.-]+)"/g)) { const mk = cleanRepo(m[2]); if (!mk || !NAME_RE.test(m[3])) continue; known = true; add({ name: m[3], desc: str(unq(m[1] || '')), where: mk, src: { mk, name: m[3] }, main: !!slug && m[3].toLowerCase() === slug && pageUrl.toLowerCase().includes('/' + mk.replace('/', '-').toLowerCase() + '/') }); }
    // 3. lệnh cài viết trong trang: "/plugin marketplace add a/b" + "/plugin install x@cho"
    const plain = ent(flat.replace(/<[^>]{0,2000}>/g, ' ')), adds = [...new Set([...plain.matchAll(/plugin\s+marketplace\s+add\s+(?:https:\/\/github\.com\/)?([\w-]+\/[\w.-]+)/g)].map((m) => cleanRepo(m[1])).filter(Boolean))].slice(0, 40);
    const ins = [...new Set([...plain.matchAll(/plugin\s+install\s+([\w.-]+@[\w.-]+)/g)].map((m) => m[1].replace(/\.+$/, '')))].slice(0, 60);
    if (ins.length) {
      const by = { ...OFFICIAL }; let i = 0;
      await Promise.all(Array.from({ length: 10 }, async () => { while (i < adds.length) { const r = adds[i++]; try { const m = await manifest(r); if (m && m.market && typeof m.market.name === 'string') by[m.market.name] = r; } catch {} } }));
      await Promise.all(ins.map(async (x) => { const [n, k] = x.split('@'), mk = by[k]; if (!mk || !NAME_RE.test(n)) return; let hit = null; try { hit = itemsOf(mk, await manifest(mk)).find((y) => y.name === n); } catch {} if (!hit) return; const same = items.find((y) => y.main || (y.src.mk === mk && y.name === n)); if (same && (same.main || !slug)) return; if (same) { same.main = n.toLowerCase() === slug; return; } add({ ...hit, main: n.toLowerCase() === slug || ins.length === 1 }); }));
    }
    // trang không kèm mô tả thì lấy trong chợ
    await Promise.all(items.filter((x) => !x.desc && x.src.mk).slice(0, 12).map(async (x) => { try { const y = itemsOf(x.src.mk, await manifest(x.src.mk)).find((z) => z.name === x.name); if (y) x.desc = y.desc; } catch {} }));
    // 4. mọi link kho GitHub còn lại: phải hỏi từng kho
    const repos = known ? [] : [...new Set([...adds, ...[...flat.matchAll(/github\.com\/([\w-]+\/[\w.-]+)/g)].map((m) => cleanRepo(m[1])).filter(Boolean)])];
    if (slug && h1 && !items.some((x) => x.main)) { const k = items.find((x) => x.name.toLowerCase() === h1.toLowerCase()); if (k) k.main = true; }
    items.sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
    return { title: h1 && title.length > 70 ? h1 : title || h1, items: items.slice(0, 5000), repos: repos.slice(0, MAX_REPOS), more: Math.max(0, repos.length - MAX_REPOS) };
  }
  async function scan(url) {
    const u = new URL(url); if (u.protocol !== 'https:' || /^(localhost|\[|[\d.]+$)/i.test(u.hostname) || !u.hostname.includes('.')) fail('Chỉ quét được trang web công khai (https).');
    const r = await get(u.href, 25000, 14e6);
    if (r.status !== 200) fail(r.status === 413 ? 'Trang quá lớn, không quét được.' : r.status === 401 || r.status === 403 || r.status === 429 ? `Trang không cho app đọc (lỗi ${r.status}). Hãy dán link GitHub của plugin.` : r.status ? `Trang trả lỗi ${r.status}.` : `Không mở được trang (${r.error}).`);
    return { ...(await read(r.text, u.href)), url: u.href };
  }
  // kho GitHub không phải plugin nhưng README liệt kê nhiều kho khác (kiểu awesome-…)
  async function readme(mk) {
    for (const f of ['README.md', 'readme.md']) { const r = await get(raw(mk, f), 15000, 14e6); if (r.status !== 200) continue; const x = await read(r.text, ''); x.repos = x.repos.filter((y) => y.toLowerCase() !== mk.toLowerCase()); return x.repos.length + x.items.length >= 3 ? { ...x, title: mk, url: 'https://github.com/' + mk, readme: true } : null; }
    return null;
  }
  return { scan, probe, manifest, itemsOf, readme, extSpec, treeSrc, NAME_RE, OFFICIAL };
};
