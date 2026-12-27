'use strict';
// Tệp của session cho điện thoại: tìm tệp Claude nhắc tới, danh sách tệp đã sửa kèm thay đổi, đọc nội dung, chạy demo HTML.
// CHỈ ĐỌC, chỉ trong: thư mục của session, thư mục có tệp session (và subagent) đã ghi / sửa, đúng các tệp session đã đọc, và đúng các
// ảnh / PDF / video / âm thanh mà Claude ghi đường dẫn đầy đủ trong câu trả lời (tệp do lệnh tạo ra, vd ảnh chụp màn hình).
// Demo HTML là mã lạ đối với trang điện thoại: chạy ở gốc mờ (CSP sandbox), lấy tệp bằng mã ngẫu nhiên trong đường dẫn, không đụng được
// cookie hay API ra lệnh cho Claude.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const WIN = process.platform === 'win32';
const wkey = (p) => (WIN ? String(p).toLowerCase() : String(p));
const underDir = (k, d) => k === d || k.startsWith(d.endsWith(path.sep) ? d : d + path.sep);
const TEXT_MAX = 600 * 1024, HTML_MAX = 12e6, FILE_MAX = 600e6, UP_MAX = 60e6, TK_MS = 6 * 3600e3;
const WRITES = /^(Write|Edit|MultiEdit|NotebookEdit)$/;
const IMG = { png: 1, jpg: 1, jpeg: 1, gif: 1, webp: 1, bmp: 1, ico: 1, svg: 1, avif: 1 };
const kindOf = (p) => { const e = path.extname(p).slice(1).toLowerCase(); return /^html?$/.test(e) ? 'html' : e === 'pdf' ? 'pdf' : /^(md|markdown|mdx)$/.test(e) ? 'md' : IMG[e] ? 'img' : /^(mp4|webm|mov|m4v)$/.test(e) ? 'vid' : /^(mp3|wav|ogg|m4a)$/.test(e) ? 'aud' : 'code'; };
// demo chạy trên điện thoại chỉ lấy được loại tệp mà trang web cần, không lấy tệp ẩn hay tệp bí mật; người dùng tự bấm mở thì vẫn xem được
const SECRET = /^(\..+|.*\.env|env\.(json|txt|ya?ml)|secrets?|credentials?|(.*[-_.])?(secrets?|credentials?|passwords?)([-_.].*)?\.(json|txt|csv|xml|ya?ml)|id_(rsa|dsa|ecdsa|ed25519).*|appsettings.*\.json|service[-_]?account.*\.json|google-services\.json|settings\.local\.json|web\.config|.*\.(pem|key|pfx|p12|keystore|jks|ppk|kdbx|ovpn))$/i;
const secret = (rel) => rel.split(/[\\/]/).some((s) => SECRET.test(s));
// đường dẫn đầy đủ tới ảnh, PDF, video, âm thanh trong câu trả lời: `C:\x\a.png`, [ảnh](C:/x/a.png), ![](/c/x/a.png). Không nhận đường dẫn mạng
const SHOWN = /\.(png|jpe?g|gif|webp|bmp|avif|pdf|mp4|webm|mov|m4v|mp3|wav|ogg|m4a)$/i;
function shownIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/`([^`\n]{4,400})`|\]\(<?([^)>\n]{4,400})>?\)/g)) {
    let p = (m[1] || m[2]).trim(); if (m[2]) { try { p = decodeURIComponent(p); } catch {} }
    if (WIN) p = p.replace(/^\/(?:mnt\/)?([a-z])\//i, (_, d) => d.toUpperCase() + ':/');
    if (!SHOWN.test(p) || /^[\\/]{2}/.test(p) || !(WIN ? /^[a-z]:[\\/]/i : /^\//).test(p) || p.slice(2).includes(':')) continue;
    p = path.resolve(p); if (!secret(p)) out.push(p);
  }
  return out;
}
const cleanName = (n) => { n = path.basename(String(n || '').replace(/\\/g, '/')).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').replace(/^\.+/, '').replace(/[. ]+$/, '').slice(-90) || 'tep'; return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? '_' + n : n; };
const SANDBOX = 'sandbox allow-scripts allow-modals allow-forms allow-pointer-lock';

// ---------- số dòng thêm / bớt của một lần sửa ----------
const lines = (s) => { s = String(s == null ? '' : s).replace(/\r\n/g, '\n'); if (!s) return []; const a = s.split('\n'); if (a[a.length - 1] === '') a.pop(); return a; };
function trimDiff(a, b) { let i = 0, j = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++; return { pre: a.slice(Math.max(0, i - 2), i), del: a.slice(i, a.length - j), add: b.slice(i, b.length - j), post: a.slice(a.length - j, a.length - j + 2) }; }
const hunkOf = (o, n) => { const d = trimDiff(lines(o), lines(n)); return { l: 0, add: d.add.length, del: d.del.length, x: [...d.pre.map((s) => ' ' + s), ...d.del.map((s) => '-' + s), ...d.add.map((s) => '+' + s), ...d.post.map((s) => ' ' + s)] }; };
function hunksOf(name, inp) {
  if (name === 'Edit') return [hunkOf(inp.old_string, inp.new_string)];
  if (name === 'MultiEdit') return (Array.isArray(inp.edits) ? inp.edits : []).map((e) => hunkOf(e && e.old_string, e && e.new_string));
  if (name === 'Write') return [{ ...hunkOf('', inp.content), nw: 1 }];
  if (name === 'NotebookEdit') return [hunkOf('', inp.new_source)];
  return [];
}
const countOf = (name, inp) => hunksOf(name, inp || {}).reduce((s, h) => [s[0] + h.add, s[1] + h.del], [0, 0]);
const HK_LINES = 400; // mỗi lần sửa giữ tối đa bằng này dòng để xem lại
const slim = (h) => (h.x.length > HK_LINES ? { ...h, x: h.x.slice(0, HK_LINES).map((s) => s.slice(0, 1000)), cut: h.x.length - HK_LINES } : { ...h, x: h.x.map((s) => s.slice(0, 1000)) });
const fromPatch = (sp) => sp.map((p) => { const x = (p.lines || []).filter((l) => typeof l === 'string' && l[0] !== '\\'); return { l: p.newStart || p.oldStart || 0, add: x.filter((l) => l[0] === '+').length, del: x.filter((l) => l[0] === '-').length, x }; });

// ---------- phần chạy trong demo ----------
// 1) Gốc mờ thì localStorage / cookie ném lỗi làm hỏng nhiều demo → thay bằng bộ nhớ tạm. 2) Khi người dùng bấm Góp ý: gói trạng thái
// trang đang thấy (chữ đã gõ, canvas, vị trí cuộn) gửi cho trang ngoài để máy tính chụp lại đúng màn đó.
const INJECT = '<script>(' + function () {
  var W = window, D = document;
  var mk = function () {
    var m = new Map(), F = { getItem: function (k) { k = String(k); return m.has(k) ? m.get(k) : null; }, setItem: function (k, v) { m.set(String(k), String(v)); }, removeItem: function (k) { m.delete(String(k)); }, clear: function () { m.clear(); }, key: function (i) { return Array.from(m.keys())[i] || null; } };
    return new Proxy({}, { get: function (_, k) { return k === 'length' ? m.size : F[k] || (m.has(k) ? m.get(k) : undefined); }, set: function (_, k, v) { m.set(String(k), String(v)); return true; }, deleteProperty: function (_, k) { m.delete(k); return true; }, has: function (_, k) { return m.has(k) || k in F; }, ownKeys: function () { return Array.from(m.keys()); }, getOwnPropertyDescriptor: function (_, k) { return m.has(k) ? { value: m.get(k), enumerable: true, configurable: true, writable: true } : undefined; } });
  };
  ['localStorage', 'sessionStorage'].forEach(function (n) { try { W[n].getItem('x'); } catch (e) { try { Object.defineProperty(W, n, { value: mk(), configurable: true }); } catch (_) {} } });
  try { void D.cookie; } catch (e) { try { Object.defineProperty(D, 'cookie', { get: function () { return ''; }, set: function () {}, configurable: true }); } catch (_) {} }
  function snap() {
    var de = D.documentElement, c = de.cloneNode(true), A = [de].concat(Array.from(de.getElementsByTagName('*'))), B = [c].concat(Array.from(c.getElementsByTagName('*'))), kill = [];
    A.forEach(function (a, i) {
      var b = B[i], t = a.tagName; if (!b) return;
      if (t === 'SCRIPT' || t === 'NOSCRIPT' || t === 'BASE') { kill.push(b); return; }
      if (t === 'CANVAS') { try { var r = a.getBoundingClientRect(), im = D.createElement('img'); for (var k = 0; k < a.attributes.length; k++) if (!/^(width|height|on.*)$/i.test(a.attributes[k].name)) im.setAttribute(a.attributes[k].name, a.attributes[k].value); im.setAttribute('src', a.toDataURL()); im.style.width = (a.clientWidth || r.width) + 'px'; im.style.height = (a.clientHeight || r.height) + 'px'; b.replaceWith(im); b = im; } catch (_) {} }
      else if (t === 'INPUT') { if (/^(checkbox|radio)$/.test(a.type)) { a.checked ? b.setAttribute('checked', '') : b.removeAttribute('checked'); } else if (a.type !== 'password' && a.type !== 'file') b.setAttribute('value', a.value); }
      else if (t === 'TEXTAREA') b.textContent = a.value;
      else if (t === 'OPTION') { a.selected ? b.setAttribute('selected', '') : b.removeAttribute('selected'); }
      else if (t === 'STYLE') { try { var s = Array.from(a.sheet.cssRules).map(function (x) { return x.cssText; }).join('\n'); if (s) b.textContent = s; } catch (_) {} }
      if (a.shadowRoot) { var tp = D.createElement('template'); tp.setAttribute('shadowrootmode', 'open'); tp.innerHTML = a.shadowRoot.innerHTML; b.insertBefore(tp, b.firstChild); }
      if (a !== de && (a.scrollTop || a.scrollLeft)) b.setAttribute('data-cgs', Math.round(a.scrollLeft) + ',' + Math.round(a.scrollTop));
    });
    kill.forEach(function (x) { x.remove(); });
    c.setAttribute('data-cgs', Math.round(W.scrollX) + ',' + Math.round(W.scrollY));
    return (D.compatMode === 'CSS1Compat' ? '<!doctype html>' : '') + c.outerHTML;
  }
  W.addEventListener('message', function (e) {
    var d = e.data; if (!d || d.cg !== 'snap' || e.source !== W.parent) return; e.stopImmediatePropagation();
    var o = { cg: 'snap', id: d.id, w: W.innerWidth, h: W.innerHeight }; try { o.html = snap(); } catch (x) { o.err = String(x && x.message); } W.parent.postMessage(o, '*');
  });
  D.currentScript.remove();
} + ')()</script>';
function inject(html) {
  const m = /<head(?:\s[^>]*)?>/i.exec(html.slice(0, 20000)) || /<html(?:\s[^>]*)?>/i.exec(html.slice(0, 20000)) || /^\s*<!doctype[^>]*>/i.exec(html);
  const at = m ? m.index + m[0].length : 0;
  return html.slice(0, at) + INJECT + html.slice(at);
}
// bản chụp: hiệu ứng vào màn coi như đã chạy xong
const SNAP_CSS = '<style>*,*::before,*::after{animation-delay:-100s!important;transition:none!important;caret-color:transparent!important}</style>';
const SNAP_CSP = "default-src 'self' data: blob: https:; script-src 'none'; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'; style-src 'self' 'unsafe-inline' data: https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; sandbox";

module.exports = (D) => {
  // D: { sess(sid) -> { file, cwd } | null, resolve(base, p, hints), mime, staticCsp, mayRun(file, cwd), home, thumb(p, w) -> Buffer|null, shot(url, w, h) -> base64, upDir }
  const err = (msg, code = 400) => Object.assign(new Error(msg), { code });
  const broad = (d) => { const r = wkey(path.resolve(d)); return r === wkey(path.parse(path.resolve(d)).root) || underDir(wkey(D.home), r); };

  // =====================================================================
  // Tệp session đã đụng tới: đọc dần nhật ký, chỉ đọc phần mới thêm
  // =====================================================================
  const SC = new Map(); // sid -> { logs: Map(tệp -> { size, rem, pend }), files, dirs, edits, run }
  const blank = () => ({ logs: new Map(), files: new Map(), shown: new Map(), dirs: new Set(), edits: new Map() });
  function oneLine(s, L, l) {
    if (/"type":\s*"assistant"/.test(l) && /"type":\s*"text"/.test(l) && !/"isSidechain":\s*true/.test(l)) { let m; try { m = JSON.parse(l); } catch {} if (m && m.type === 'assistant') for (const b of (m.message && Array.isArray(m.message.content) ? m.message.content : [])) if (b && b.type === 'text') for (const p of shownIn(b.text)) s.shown.set(wkey(p), p); }
    if (l.includes('"tool_use"') && (l.includes('"file_path"') || l.includes('"notebook_path"'))) {
      let m; try { m = JSON.parse(l); } catch { return; }
      for (const b of m && m.message && Array.isArray(m.message.content) ? m.message.content : []) {
        if (!b || b.type !== 'tool_use' || !b.input) continue;
        const f = b.input.file_path || b.input.notebook_path;
        if (typeof f !== 'string' || !path.isAbsolute(f)) continue;
        const w = WRITES.test(b.name); L.pend.set(b.id, { p: path.resolve(f), w, h: w ? hunksOf(b.name, b.input).map(slim) : null, t: Date.parse(m.timestamp) || 0 }); if (L.pend.size > 400) L.pend.delete(L.pend.keys().next().value);
      }
    } else if (L.pend.size && l.includes('"tool_use_id"')) {
      // chỉ mở phạm vi khi công cụ đã chạy xong và thành công: Claude xin đọc / ghi mà bị từ chối thì tệp đó vẫn ngoài phạm vi
      const ids = [...l.matchAll(/"tool_use_id":\s*"([\w-]+)"/g)].map((x) => x[1]).filter((k) => L.pend.has(k)); if (!ids.length) return;
      if (ids.every((k) => !L.pend.get(k).w)) { const bad = /"is_error":\s*true/.test(l); for (const k of ids) { const p = L.pend.get(k).p; L.pend.delete(k); if (!bad) s.files.set(wkey(p), p); } return; } // kết quả đọc có thể rất dài, khỏi phân tích
      let m; try { m = JSON.parse(l); } catch { return; }
      for (const b of m && m.message && Array.isArray(m.message.content) ? m.message.content : []) {
        const w = b && b.type === 'tool_result' && L.pend.get(b.tool_use_id); if (!w) continue;
        L.pend.delete(b.tool_use_id); if (b.is_error) continue; // sửa hỏng / bị từ chối thì không tính
        s.files.set(wkey(w.p), w.p); if (!w.w) continue; if (!broad(path.dirname(w.p))) s.dirs.add(wkey(path.dirname(w.p)));
        const tr = m.toolUseResult, sp = tr && Array.isArray(tr.structuredPatch) ? tr.structuredPatch : [], same = tr && tr.type === 'update' && !sp.length;
        const h = same ? [] : sp.length ? fromPatch(sp).map(slim) : w.h, k = wkey(w.p), e = s.edits.get(k) || { p: w.p, add: 0, del: 0, n: 0, t: 0, h: [] };
        for (const x of h) { e.add += x.add; e.del += x.del; } e.n++; e.t = Math.max(e.t, w.t); e.h.push(...h.map((x) => ({ ...x, t: w.t }))); if (e.h.length > 60) e.h.splice(0, e.h.length - 60);
        s.edits.set(k, e);
      }
    }
  }
  async function readLog(s, f) {
    let fd; try { fd = await fs.promises.open(f, 'r'); } catch { return true; }
    try {
      const size = (await fd.stat()).size; let L = s.logs.get(f);
      if (L && size < L.size) return false; // tệp bị cắt ngắn (khôi phục về tin cũ) → đọc lại từ đầu
      if (!L) s.logs.set(f, (L = { size: 0, rem: Buffer.alloc(0), end: Buffer.alloc(0), pend: new Map() }));
      if (size > L.size && L.end.length) { const x = Buffer.alloc(L.end.length); await fd.read(x, 0, x.length, L.size - x.length); if (!x.equals(L.end)) return false; } // bị ghi lại bằng nội dung khác dài hơn
      const CH = 4 << 20;
      while (L.size < size) {
        const buf = Buffer.alloc(Math.min(CH, size - L.size)), { bytesRead } = await fd.read(buf, 0, buf.length, L.size); if (!bytesRead) break;
        L.size += bytesRead; L.end = Buffer.from(Buffer.concat([L.end, buf.subarray(0, bytesRead)]).subarray(-64)); const all = Buffer.concat([L.rem, buf.subarray(0, bytesRead)]), cut = all.lastIndexOf(10) + 1; L.rem = Buffer.from(all.subarray(cut));
        if (cut) for (const l of all.toString('utf8', 0, cut).split('\n')) if (l) oneLine(s, L, l);
        await new Promise((r) => setImmediate(r));
      }
      return true;
    } finally { await fd.close().catch(() => {}); }
  }
  async function scan(sid) {
    const S = D.sess(sid); if (!S || !S.file) return { ...blank(), cwd: (S && S.cwd) || '' };
    let s = SC.get(sid); if (!s) s = blank(); SC.delete(sid); SC.set(sid, s); while (SC.size > 6) SC.delete(SC.keys().next().value);
    const job = async () => {
      const sd = path.join(path.dirname(S.file), sid, 'subagents'); let subs = []; try { subs = (await fs.promises.readdir(sd)).filter((n) => n.endsWith('.jsonl')).map((n) => path.join(sd, n)); } catch {}
      for (let k = 0; k < 2; k++) { let ok = true; for (const f of [S.file, ...subs]) if (!(await readLog(s, f))) { ok = false; break; } if (ok) break; Object.assign(s, blank()); }
    };
    s.run = (s.run || Promise.resolve()).then(job, job); await s.run;
    s.cwd = S.cwd ? path.resolve(S.cwd) : ''; return s;
  }

  // ---- phạm vi được xem ----
  const inScope = (s, p) => { const k = wkey(path.resolve(p)); if (s.files.has(k) || s.shown.has(k)) return true; if (s.cwd && !broad(s.cwd) && underDir(k, wkey(s.cwd))) return true; for (const d of s.dirs) if (underDir(k, d)) return true; return false; };
  // đường dẫn thật (theo junction / symlink, tên 8.3, dấu chấm cuối) cũng phải nằm trong phạm vi
  function real(s, p) {
    if (!inScope(s, p)) return null; let r; try { r = fs.realpathSync.native(p); } catch { return null; }
    if (inScope(s, r)) return r;
    for (const d of [s.cwd && !broad(s.cwd) ? s.cwd : '', ...s.dirs]) if (d && underDir(wkey(path.resolve(p)), wkey(d))) { try { const rd = fs.realpathSync.native(d); if (!broad(rd) && underDir(wkey(r), wkey(rd))) return r; } catch {} } // chính thư mục dự án là junction
    return null;
  }
  const OUT = 'Tệp này nằm ngoài thư mục của session. Ở ngoài đó, điện thoại chỉ mở được tệp Claude đã đọc hoặc sửa, và ảnh, PDF, video Claude ghi đường dẫn đầy đủ trong câu trả lời.';
  const odd = (p) => /[\0]/.test(p) || p.replace(/^[a-z]:/i, '').includes(':'); // luồng phụ NTFS (tệp::$DATA)
  async function find(s, raw) {
    const p = String(raw || '').slice(0, 2000).trim(); if (!p) throw err('Thiếu tên tệp');
    let dec = p; try { dec = decodeURIComponent(p); } catch {}
    for (const x of [p, dec]) { const y = x.replace(/^["'`<([\s]+/, ''); if (/^file:/i.test(y) || (/^[\\/]{2}/.test(y) && !inScope(s, y))) throw err(OUT, 403); } // không để máy tính tự nối tới máy lạ
    const r = await D.resolve(s.cwd, p, [...s.shown.values(), ...s.files.values()]);
    if (!r || !r.ok) throw err('Không thấy tệp này trên máy tính.', 404);
    if (odd(r.path)) throw err('Đường dẫn không hợp lệ');
    const f = real(s, r.path); if (!f) throw err(OUT, 403);
    if (r.isDir) throw err('Đây là thư mục, chưa mở được trên điện thoại.');
    return { p: f, line: r.line || 0 };
  }
  const brief = (s, p, st) => { const e = s.edits.get(wkey(p)), r = s.cwd ? path.relative(s.cwd, p) : ''; return { p, n: path.basename(p), d: r && !r.startsWith('..') && !path.isAbsolute(r) ? path.dirname(r).replace(/^\.$/, '') : path.dirname(p), k: kindOf(p), size: st.size, mt: Math.round(st.mtimeMs), ...(e ? { add: e.add, del: e.del } : {}) }; };

  // =====================================================================
  // Mã mở tệp: /v/<mã>/<đường dẫn trong thư mục gốc>
  // =====================================================================
  const TK = new Map(); // mã -> { dev, sid, root, run, one, dirs, t, snaps }; one: chỉ mở đúng tệp này (không phải demo)
  const LIVE = new Map(); // dev -> các tệp đang gửi dở, gỡ máy là cắt
  const track = (dev, res) => { let S = LIVE.get(dev); if (!S) LIVE.set(dev, (S = new Set())); S.add(res); res.on('close', () => { S.delete(res); if (!S.size && LIVE.get(dev) === S) LIVE.delete(dev); }); };
  function token(dev, sid, root, run, one) {
    const now = Date.now(); for (const [k, t] of TK) if (now - t.t > TK_MS) TK.delete(k);
    for (const [k, t] of TK) if (t.dev === dev && t.sid === sid && t.root === root && t.run === run && t.one === one) { t.t = now; return k; }
    while (TK.size >= 80) TK.delete(TK.keys().next().value);
    const k = crypto.randomBytes(24).toString('base64url'); TK.set(k, { dev, sid, root, run, one, dirs: new Set(), t: now, snaps: new Map() }); return k;
  }
  const rootOf = (s, f) => { let c = s.cwd; if (c && !broad(c)) { try { c = fs.realpathSync.native(c); } catch {} if (underDir(wkey(f), wkey(c))) return c; } return path.dirname(f); };
  const urlOf = (tk, root, f) => `/v/${tk}/` + path.relative(root, f).split(path.sep).map(encodeURIComponent).join('/');

  async function info(dev, sid, raw, o = {}) {
    const s = await scan(sid), { p, line } = await find(s, raw), st = await fs.promises.stat(p), b = brief(s, p, st), root = rootOf(s, p);
    const run = b.k !== 'html' || !!o.run || !!D.mayRun(p, s.cwd), tk = token(dev, sid, root, run, b.k === 'html' ? '' : wkey(p)), out = { ok: true, ...b, line, u: urlOf(tk, root, p) };
    if (b.k === 'html') TK.get(tk).dirs.add(path.dirname(p)); // demo nằm trong thư mục ẩn (.claude/worktrees/…) vẫn lấy được tệp cạnh nó
    if (b.k === 'html' && !run) out.stat = 1; // cài đặt trên máy tính chưa cho trang này chạy script
    if (b.k === 'md' || b.k === 'code' || o.src) {
      const fd = await fs.promises.open(p, 'r');
      try { const n = Math.min(st.size, TEXT_MAX), buf = Buffer.alloc(n), { bytesRead } = await fd.read(buf, 0, n, 0), x = buf.subarray(0, bytesRead); if (x.subarray(0, 8192).includes(0)) out.k = 'bin'; else { out.text = x.toString('utf8').replace(/^\ufeff/, ''); if (st.size > n) out.cut = st.size - n; } } finally { await fd.close(); }
    }
    return out;
  }
  // nhiều tên cùng lúc (câu trả lời nhắc tới tệp nào) — tên không có thật thì bỏ qua
  async function many(sid, ps) {
    const s = await scan(sid), out = {};
    for (const x of [...new Set((Array.isArray(ps) ? ps : []).map(String))].slice(0, 60)) { try { const { p, line } = await find(s, x); out[x] = { ...brief(s, p, await fs.promises.stat(p)), ...(line ? { line } : {}) }; } catch {} await new Promise((r) => setImmediate(r)); } // dò tên trong dự án lớn: nhường lượt giữa các tên
    return { ok: true, files: out };
  }
  async function list(sid) {
    const s = await scan(sid), out = [];
    for (const e of [...s.edits.values()].sort((a, b) => b.t - a.t).slice(0, 300)) { try { const st = await fs.promises.stat(e.p); if (st.isFile() && real(s, e.p)) out.push({ ...brief(s, e.p, st), t: e.t, ed: e.n }); } catch { out.push({ p: e.p, n: path.basename(e.p), d: '', k: kindOf(e.p), add: e.add, del: e.del, t: e.t, ed: e.n, gone: 1 }); } }
    return { ok: true, files: out };
  }
  // xem thư mục của session: chỉ liệt kê một cấp, trong đúng phạm vi mở được tệp
  async function ls(sid, raw) {
    const s = await scan(sid); if (!s.cwd || broad(s.cwd)) throw err('Session này không gắn với một thư mục dự án riêng nên không duyệt được.', 403);
    const rel = String(raw || '').slice(0, 2000); if (odd(rel) || /^[\\/]{2}/.test(rel)) throw err('Đường dẫn không hợp lệ');
    const p = path.resolve(s.cwd, rel), r = real(s, p); if (!r || !underDir(wkey(p), wkey(s.cwd))) throw err('Thư mục này nằm ngoài thư mục của session.', 403);
    let L; try { L = await fs.promises.readdir(r, { withFileTypes: true }); } catch (e) { throw err(e.code === 'ENOTDIR' ? 'Đây không phải thư mục' : 'Không mở được thư mục này', 404); }
    const BO = /^(\.git|node_modules|\$recycle\.bin|system volume information|desktop\.ini|thumbs\.db)$/i, sx = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
    const ds = [], fs2 = []; for (const x of L) { if (BO.test(x.name)) continue; let dir = x.isDirectory(), file = x.isFile(); if (x.isSymbolicLink()) { const q = real(s, path.join(p, x.name)); if (!q) continue; try { const st = fs.statSync(q); dir = st.isDirectory(); file = st.isFile(); } catch { continue; } } if (dir) ds.push(x.name); else if (file) fs2.push(x.name); }
    ds.sort(sx.compare); fs2.sort(sx.compare); const cat = 400, F = await Promise.all(fs2.slice(0, cat).map(async (n) => { const f = path.join(p, n); try { return brief(s, f, await fs.promises.stat(f)); } catch { return null; } }));
    return { ok: true, root: path.basename(s.cwd), at: path.relative(s.cwd, p).split(path.sep).filter(Boolean), dirs: ds.slice(0, 600), files: F.filter(Boolean), more: Math.max(0, fs2.length - cat) + Math.max(0, ds.length - 600) };
  }
  async function diff(sid, p) {
    const s = await scan(sid), e = s.edits.get(wkey(path.resolve(String(p || '')))); if (!e) throw err('Session này chưa sửa tệp đó.', 404);
    return { ok: true, p: e.p, n: path.basename(e.p), add: e.add, del: e.del, ed: e.n, h: [...e.h].reverse() };
  }

  // ---- gửi nội dung tệp ----
  function stream(req, res, p, st, hd) {
    const h = { ...hd, 'Accept-Ranges': 'bytes' }, m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '')); let a = 0, b = st.size - 1, code = 200;
    if (m && (m[1] || m[2]) && st.size) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, st.size - +m[2]); if (a > b) { res.writeHead(416, { ...h, 'Content-Range': `bytes */${st.size}` }); return res.end(); } code = 206; h['Content-Range'] = `bytes ${a}-${b}/${st.size}`; }
    h['Content-Length'] = Math.max(0, b - a + 1); res.writeHead(code, h); if (req.method === 'HEAD' || !st.size) return res.end();
    const r = fs.createReadStream(p, { start: a, end: b }); r.on('error', () => res.destroy()); res.on('close', () => r.destroy()); r.pipe(res);
  }
  const webOk = (t, f) => { const near = [...t.dirs].filter((d) => underDir(wkey(f), wkey(d))).sort((a, b) => b.length - a.length)[0]; return !!D.mime[path.extname(f).slice(1).toLowerCase()] && !secret(path.relative(near || t.root, f)); };
  const typeOf = (p) => { const t = D.mime[path.extname(p).slice(1).toLowerCase()] || 'application/octet-stream'; return /^(text|application\/(json|javascript|xml))/.test(t) ? t + '; charset=utf-8' : t; };
  const text = (res, code, base, t) => { res.writeHead(code, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }); res.end(t); };
  async function serve(req, res, u, alive) {
    const base = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Content-Security-Policy': SANDBOX };
    const parts = u.pathname.split('/'), t = TK.get(parts[2]);
    if (!t || Date.now() - t.t > TK_MS || !alive(t.dev)) return text(res, 404, base, 'Đường dẫn đã hết hạn. Đóng tệp rồi mở lại từ cuộc trò chuyện.');
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, base, '');
    t.t = Date.now(); let rel; try { rel = decodeURIComponent(parts.slice(3).join('/')); } catch { return text(res, 400, base, ''); }
    const sn = /(?:^|\/)__cg_snap_([a-f0-9]{16})\.html$/.exec(rel);
    if (sn) { const x = t.snaps.get(sn[1]); if (!x) return text(res, 404, base, ''); res.writeHead(200, { ...base, 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': SNAP_CSP }); return res.end(x); }
    if (odd(rel)) return text(res, 400, base, '');
    let p = path.resolve(t.root, rel); if (!underDir(wkey(p), wkey(t.root))) return text(res, 403, base, 'Tệp nằm ngoài thư mục của trang này');
    const s = await scan(t.sid); let f = real(s, p), st = null; try { st = f && fs.statSync(f); if (st && st.isDirectory()) { p = path.join(p, 'index.html'); f = real(s, p); st = f && fs.statSync(f); } } catch { st = null; }
    if (!f || !st) return text(res, 404, base, 'Không có tệp này trong thư mục của session');
    if (t.one ? wkey(f) !== t.one : !webOk(t, f)) return text(res, 403, base, 'Tệp này không mở qua demo được');
    track(t.dev, res);
    if (st.size > FILE_MAX) return text(res, 413, base, 'Tệp quá lớn');
    const type = typeOf(f), h = { ...base, 'Content-Type': type, ETag: `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"` };
    if (!t.run) h['Content-Security-Policy'] = D.staticCsp + '; sandbox'; else if (type === 'application/pdf') delete h['Content-Security-Policy']; // trình xem PDF của điện thoại không chạy trong sandbox; PDF không có script chạm được trang
    if (u.searchParams.get('dl') === '1') { h['Content-Disposition'] = `attachment; filename="${path.basename(f).replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(path.basename(f)).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`; return stream(req, res, f, st, h); }
    if (req.headers['if-none-match'] === h.ETag) { res.writeHead(304, h); return res.end(); }
    const html = /^text\/html/.test(type) && t.run;
    if (!req.headers.range && st.size < HTML_MAX && (html || (/charset=utf-8|svg/.test(type) && st.size > 1200))) {
      let b = await fs.promises.readFile(f); if (html) b = Buffer.from(inject(b.toString('utf8').replace(/^\ufeff/, '')));
      if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) { b = await new Promise((ok, no) => zlib.gzip(b, { level: 5 }, (e, r) => (e ? no(e) : ok(r)))); h['Content-Encoding'] = 'gzip'; }
      h['Content-Length'] = b.length; res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : b);
    }
    return stream(req, res, f, st, h);
  }
  // ảnh trong khung chat / tài liệu md: có cookie, chỉ ảnh; w = thu nhỏ cho nhẹ mạng
  async function raw(req, res, sid, p, w, dev) {
    const base = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, no-cache', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox" };
    const s = await scan(sid), { p: f } = await find(s, p); if (kindOf(f) !== 'img') throw err('Không phải ảnh', 415);
    track(dev, res); const st = await fs.promises.stat(f); if (st.size > 60e6) throw err('Ảnh quá lớn', 413);
    const h = { ...base, 'Content-Type': typeOf(f), ETag: `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}-${w || 0}"` };
    if (req.headers['if-none-match'] === h.ETag) { res.writeHead(304, h); return res.end(); }
    if (w && st.size > 60e3) { const b = D.thumb && D.thumb(f, Math.min(2000, w)); if (b && b.length < st.size) { res.writeHead(200, { ...h, 'Content-Type': b[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Content-Length': b.length }); return res.end(b); } }
    stream(req, res, f, st, h);
  }

  // =====================================================================
  // Chụp màn demo đang xem, nhận tệp từ điện thoại
  // =====================================================================
  let shotQ = Promise.resolve(), shotN = 0;
  async function shot(dev, port, b) {
    const m = /^\/v\/([\w-]{20,60})\/([^?#]*)/.exec(String(b.u || '')), t = m && TK.get(m[1]); if (!t || t.dev !== dev) throw err('Trang này đã hết hạn, mở lại rồi thử.', 404);
    const html = String(b.html || ''); if (!html || html.length > 20e6) throw err('Trang quá nặng nên không chụp được', 413);
    if (shotN >= 3) throw err('Đang chụp ảnh khác, chờ một chút', 429);
    const w = Math.max(200, Math.min(2000, Math.round(+b.w) || 390)), hh = Math.max(200, Math.min(2000, Math.round(+b.h) || 800)), id = crypto.randomBytes(8).toString('hex');
    const hd = /<head(?:\s[^>]*)?>/i.exec(html.slice(0, 20000)), at = hd ? hd.index + hd[0].length : 0, dir = m[2].replace(/[^/]*$/, '');
    t.snaps.set(id, html.slice(0, at) + '<meta charset="utf-8">' + SNAP_CSS + html.slice(at)); shotN++;
    const job = shotQ.then(() => D.shot(`http://127.0.0.1:${port}/v/${m[1]}/${dir}__cg_snap_${id}.html`, w, hh)); shotQ = job.catch(() => {});
    try { return { ok: true, t: 'image/jpeg', d: await job }; } finally { shotN--; t.snaps.delete(id); }
  }
  const UP = new Map(); // mã -> { dev, path, name }
  function upload(dev, name, req) {
    return new Promise((ok, no) => {
      const n = cleanName(name), id = crypto.randomBytes(9).toString('hex'), dir = path.join(D.upDir, new Date().toISOString().slice(0, 10) + '-' + id.slice(0, 6)), p = path.join(dir, n); let size = 0, dead = false;
      if (+req.headers['content-length'] > UP_MAX) { req.resume(); return no(err('Tệp lớn quá 60 MB', 413)); }
      try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return no(err(e.message, 500)); }
      const out = fs.createWriteStream(p, { flags: 'wx' }), die = (e) => { if (dead) return; dead = true; out.destroy(); fs.rm(dir, { recursive: true, force: true }, () => {}); no(e); };
      req.on('data', (c) => { size += c.length; if (size > UP_MAX) { die(err('Tệp lớn quá 60 MB', 413)); req.destroy(); } }); req.on('aborted', () => die(err('Mất kết nối khi đang gửi tệp', 499))); req.on('error', die); out.on('error', die);
      out.on('finish', () => { if (dead) return; if (!size) return die(err('Tệp trống')); UP.set(id, { dev, path: p, name: n }); while (UP.size > 200) UP.delete(UP.keys().next().value); ok({ ok: true, id, n, size }); });
      req.pipe(out);
    });
  }
  // điện thoại chỉ gửi mã tệp nó vừa tải lên, không gửi đường dẫn
  const takeUp = (dev, ids) => (Array.isArray(ids) ? ids : []).slice(0, 10).map((id) => { const x = UP.get(String(id)); if (!x || x.dev !== dev) throw err('Tệp đính kèm đã hết hạn, chọn lại tệp.'); return x.path; });
  function tidy() { try { for (const n of fs.readdirSync(D.upDir)) { const d = path.join(D.upDir, n), m = /^(\d{4}-\d\d-\d\d)-[a-f0-9]{6}$/.exec(n); if (m && Date.now() - Date.parse(m[1]) > 30 * 864e5) fs.rmSync(d, { recursive: true, force: true }); } } catch {} }

  return { info, many, list, ls, diff, serve, raw, shot, upload, takeUp, tidy, drop: (dev) => { for (const r of LIVE.get(dev) || []) r.destroy(); LIVE.delete(dev); for (const [k, t] of TK) if (t.dev === dev) TK.delete(k); for (const [k, x] of UP) if (x.dev === dev) UP.delete(k); }, _scan: scan };
};
Object.assign(module.exports, { shownIn, kindOf, countOf, inject, secret, cleanName, INJECT });
