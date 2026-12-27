'use strict';
// Claude GUI trên điện thoại: máy chủ web nhỏ riêng (cổng 8768), mặc định chỉ nghe ở địa chỉ Tailscale + máy này.
// Ghép máy bằng mã 8 ký tự (QR) dùng một lần → cookie khoá thiết bị; máy tính chỉ giữ mã băm, gỡ là hết hiệu lực ngay.
// Việc thật (gửi tin, duyệt quyền, dừng) do cửa sổ chính làm như khi người dùng bấm (src/phone.js) — ở đây chỉ kiểm và chuyển.
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const { countOf } = require('./phone-files.js');

const PORT = 8768;
const PLAN_OK = new Set(['approve', 'apply', 'applyRun', 'arbApply', 'taskEdit', 'taskAdd', 'setArb']); // duyệt Plan = cho nhiều task tự chạy → theo chung công tắc duyệt quyền
const MODE_OK = new Set(['default', 'plan']); // tắt duyệt từ điện thoại thì cũng không được nới quyền của session từ điện thoại
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // bỏ I, L, O, 0, 1 cho dễ gõ
const sha = (t) => crypto.createHash('sha256').update(String(t || '')).digest('hex');
const cutS = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };
const isTs = (ip) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip);
const isLan = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const isMe = (ip) => /^127\./.test(ip) || ip === '::1';
// địa chỉ ngoài Internet (không phải máy này, mạng nội bộ, Tailscale, địa chỉ đặc biệt)
function isPublicIp(ip) {
  ip = String(ip || '').toLowerCase().replace(/^::ffff:(?=\d+\.)/, ''); const v = require('net').isIP(ip); if (!v) return false;
  if (v === 6) return /^[23]/.test(ip);
  const [a, b] = ip.split('.').map(Number); return !(isLan(ip) || isTs(ip) || a === 0 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)));
}
// máy nào được nói chuyện: Tailscale + chính máy này; thêm Wi-Fi nội bộ khi người dùng bật
const ipOk = (ip, lan) => isMe(ip) || isTs(ip) || /^fd7a:115c:a1e0:/i.test(ip) || (!!lan && isLan(ip));
// Host phải là địa chỉ của chính máy này — trang web lạ trỏ tên miền của nó về đây (DNS rebinding) thì từ chối
function hostOk(host, names) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (require('net').isIP(h)) return isMe(h) || isTs(h) || isLan(h) || /^fd7a:115c:a1e0:/.test(h);
  return h === 'localhost' || names.some((n) => n && n.toLowerCase() === h);
}

// ---------- tin trong tệp phiên / sự kiện CLI → dạng gọn cho điện thoại ----------
const HIDE = [/<system-reminder>[\s\S]*?<\/system-reminder>/g, /<cg-autopilot>[\s\S]*?<\/cg-autopilot>/g];
const MID = '[Gửi thêm trong lúc bạn đang làm]', APT = '[Claude GUI · /autopilot]', STOP = '[Claude GUI · dừng giữa chừng]';
function userText(t) {
  t = String(t || '');
  for (const r of HIDE) t = t.replace(r, '');
  t = t.trim();
  if (t.startsWith(MID)) t = t.slice(MID.length).trim();
  if (t.startsWith(APT)) t = '/autopilot ' + t.slice(APT.length).trim();
  if (!t || t.startsWith(STOP) || /^\s*<(local-command|bash-|task-notification)/.test(t) || /^\[Request interrupted/.test(t)) return '';
  const c = /<command-name>([\s\S]*?)<\/command-name>/.exec(t);
  if (c) { const a = /<command-args>([\s\S]*?)<\/command-args>/.exec(t); return (c[1].trim() + ' ' + (a ? a[1].trim() : '')).trim(); }
  return t;
}
// vài trường đủ để ghi "đang làm gì", không gửi cả tệp qua mạng
const KEYS = ['description', 'command', 'file_path', 'notebook_path', 'path', 'pattern', 'query', 'url', 'prompt', 'skill', 'subject', 'title'];
function toolInput(inp, name) {
  const o = {};
  for (const k of KEYS) if (inp && typeof inp[k] === 'string') o[k] = cutS(inp[k], k === 'command' || k === 'prompt' ? 1500 : /_path$/.test(k) ? 1000 : 300);
  if (inp && /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(name || '')) o.d = countOf(name, inp); // số dòng thêm, bớt
  if (inp && typeof inp.old_string === 'string') { o.old = cutS(inp.old_string, 1500); o.neu = cutS(inp.new_string, 1500); }
  if (inp && typeof inp.content === 'string') o.content = cutS(inp.content, 1500);
  if (inp && Array.isArray(inp.todos)) o.todos = inp.todos.slice(0, 40).map((t) => ({ s: t.status, t: cutS(t.content, 200) }));
  if (inp && Array.isArray(inp.actions)) o.n = inp.actions.length;
  return o;
}
const resText = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x && x.type === 'text' ? x.text : x && x.type === 'image' ? '[hình ảnh]' : '')).filter(Boolean).join('\n') : '');
function itemsOf(m) {
  if (!m) return [];
  if (m.subtype === 'compact_boundary') return [{ k: 'n', id: m.uuid || '', x: 'Đã nén bớt phần trước của cuộc trò chuyện' }];
  if (!m.message || m.isMeta || m.isSidechain || m.isCompactSummary || m.parent_tool_use_id) return [];
  const c = m.message.content, id = m.uuid || '', t = m.timestamp ? Date.parse(m.timestamp) || 0 : 0, out = [];
  if (m.type === 'assistant') {
    (Array.isArray(c) ? c : [{ type: 'text', text: String(c || '') }]).forEach((b, i) => {
      if (b.type === 'text' && b.text && b.text.trim() && b.text.trim() !== '(no content)') out.push({ k: 'a', id: id + ':' + i, t, x: b.text });
      else if (b.type === 'tool_use' || b.type === 'server_tool_use') out.push({ k: 't', id: b.id, n: b.name, i: toolInput(b.input, b.name) });
    });
  } else if (m.type === 'user') {
    if (typeof c === 'string') { const x = userText(c); if (x) out.push({ k: 'u', id, t, x }); return out; }
    let x = '', img = 0;
    for (const b of Array.isArray(c) ? c : []) {
      if (b.type === 'tool_result') { const p = m.toolUseResult, sp = p && Array.isArray(p.structuredPatch) && (p.structuredPatch.length || p.type === 'update') ? p.structuredPatch.flatMap((h) => h.lines || []) : null; out.push({ k: 'r', id: b.tool_use_id, ok: !b.is_error, x: cutS(resText(b.content), 2500), ...(sp ? { d: [sp.filter((l) => l[0] === '+').length, sp.filter((l) => l[0] === '-').length] } : {}) }); } // d: số dòng thật sự đổi (Write đè tệp cũ)
     
      else if (b.type === 'text') { const y = userText(b.text); if (y) x += (x ? '\n' : '') + y; } else if (b.type === 'image') img++;
    }
    if (x || img) out.push({ k: 'u', id, t, x, img });
  }
  return out;
}
// sự kiện trực tiếp của phiên → { k:'d' chữ đang gõ | 's' bắt đầu khối | item | 'end' }
function liveOf(m) {
  if (!m || m.parent_tool_use_id) return [];
  if (m.type === 'stream_event') {
    const e = m.event || {};
    if (e.type === 'content_block_start') { const b = e.content_block || {}; return [{ k: 's', i: e.index, b: b.type === 'text' ? 'a' : b.type === 'thinking' ? 'h' : 't', n: b.name || '' }]; }
    if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta') return [{ k: 'd', i: e.index, x: e.delta.text }];
    return [];
  }
  if (m.type === 'gui_user') { const x = userText(m.text); return x || (m.images || []).length ? [{ k: 'u', id: 'g' + Date.now(), t: Date.now(), x, img: (m.images || []).length, me: m.via || '' }] : []; }
  if (m.type === 'gui_busy') return [{ k: 'busy', v: !!m.v }];
  if (m.type === 'gui_perm_done') return [{ k: 'n', id: 'p' + m.request_id, x: m.label, ok: !!m.ok }];
  if (m.type === 'result') return [{ k: 'end', ok: !m.is_error }];
  if (m.type === 'assistant' || m.type === 'user') return itemsOf(m).filter((x) => x.k !== 'u'); // tin người dùng đi bằng gui_user
  if (m.type === 'system' && m.subtype === 'compact_boundary') return itemsOf(m);
  return [];
}

module.exports = (D) => {
  // D: { settings(), save(patch), ask(op, data, ms), notify(kind, data), tail, chunk, subs, live, names(), tsIp(), version, dir, nm, assets, find(q), files: xem phone-files.js }
  let srvs = [], err = '', timer = null, code = null;
  const FX = D.files ? require('./phone-files.js')(D.files) : null; // tệp của session
  const S = () => D.settings();
  const port = () => +S().phPort || PORT;
  const devs = () => S().phDevs || {};
  const seen = new Map(); // id -> lần cuối
  const conns = new Set(); // { res, id, sid, sub, name }
  const fails = new Map(); // ip -> { n, t }
  let home = null; // ảnh chụp gần nhất

  // ---- mã ghép ----
  function newCode() { let c = ''; for (const b of crypto.randomBytes(8)) c += ABC[b % ABC.length]; code = { c, exp: Date.now() + 5 * 60e3, bad: 0 }; return codeInfo(); }
  const codeInfo = () => (code && code.exp > Date.now() ? { code: code.c, exp: code.exp } : null);
  function pair(b, ip) {
    const f = fails.get(ip) || { n: 0, t: Date.now() };
    if (Date.now() - f.t > 10 * 60e3) { f.n = 0; f.t = Date.now(); }
    if (f.n >= 10) return { code: 429, error: 'Sai mã quá nhiều lần. Chờ 10 phút rồi thử lại.' };
    const c = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), cur = codeInfo();
    const ok = cur && c.length === cur.code.length && crypto.timingSafeEqual(Buffer.from(c), Buffer.from(cur.code));
    if (!ok) {
      f.n++; fails.set(ip, f);
      if (code && ++code.bad >= 5) code = null; // đoán mò 5 lần → huỷ mã
      return { code: 401, error: cur ? 'Mã không đúng. Xem lại mã đang hiện trên máy tính.' : 'Mã đã hết hạn. Bấm "Thêm điện thoại" trên máy tính để lấy mã mới.' };
    }
    code = null; fails.delete(ip);
    const id = crypto.randomBytes(6).toString('hex'), key = 'cgp_' + crypto.randomBytes(32).toString('base64url');
    const name = cutS(String(b.name || 'Điện thoại').replace(/[\u0000-\u001f<>]/g, '').trim() || 'Điện thoại', 40);
    D.save({ phDevs: { ...devs(), [id]: { hash: sha(key), name, t: Date.now(), last: Date.now() } } });
    D.notify('paired', { id, name });
    return { code: 200, key, name };
  }
  function devOf(req) {
    const m = /(?:^|;\s*)cgph=([\w-]{20,})/.exec(req.headers.cookie || '');
    if (!m) return null;
    const hs = sha(m[1]);
    for (const [id, d] of Object.entries(devs())) if (d.hash === hs) return { id, ...d };
    return null;
  }
  function drop(id) { if (FX) FX.drop(id); for (const c of [...conns]) if (c.id === id) { sendTo(c, { k: 'bye' }); try { c.out.end(); } catch {} } } // out: luồng nén phải đẩy hết rồi mới đóng
  function remove(id) { const a = { ...devs() }; delete a[id]; D.save({ phDevs: a }); drop(id); }

  // ---- tệp tĩnh ----
  const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', json: 'application/manifest+json; charset=utf-8', jpg: 'image/jpeg', mjs: 'text/javascript; charset=utf-8', woff2: 'font/woff2', svg: 'image/svg+xml; charset=utf-8', webp: 'image/webp' };
  const FILES = { '/': ['dir', 'index.html'], '/app.js': ['dir', 'app.js'], '/viewer.js': ['dir', 'viewer.js'], '/kieu.js': ['dir', 'kieu.js'], '/kieu-chon.js': ['dir', 'kieu-chon.js'], '/plan.js': ['dir', 'plan.js'], '/ve.js': ['dir', 've.js'], '/them.js': ['dir', 'them.js'], '/app.css': ['dir', 'app.css'], '/kieu.css': ['dir', 'kieu.css'], '/plan.css': ['dir', 'plan.css'], '/manifest.json': ['dir', 'manifest.json'], '/icon.png': ['assets', 'icon-256.png'],
    '/marked.js': ['nm', 'marked/lib/marked.umd.js'], '/purify.js': ['nm', 'dompurify/dist/purify.min.js'], '/mau.js': ['dir', '../mau.js'], '/theme-core.js': ['dir', '../theme-core.js'], '/themes-data.js': ['dir', '../themes-data.js'], '/huong-dan/': ['assets', 'huong-dan/index.html'] };
  const CSP = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; font-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  const cache = new Map();
  function file(p) {
    const guide = /^\/huong-dan\/([\w-]+\.(?:jpg|png))$/.exec(p);
    const pj = /^\/pdfjs\/((?:cmaps|fonts|wasm)\/)?([\w.-]+\.(?:mjs|js|bcmap|pfb|ttf))$/.exec(p); // trình đọc PDF
    // kiểu giao diện, phông, cảnh nền: dùng chung tệp với app trên máy tính
    const sk = /^\/skin\/(k\/[a-z0-9]{2,12}\.css|chu\/[a-z0-9-]{3,80}\.woff2|(?:list|man|chieu|chieu2|gauge|tep|shade|trong)\.js|fonts\.css)$/.exec(p), cn = /^\/canh\/([\w-]{2,60})\.(svg|webp)$/.exec(p), lv = /^\/song\/([a-z]{2,20})\.jpg$/.exec(p);
    const f = sk ? ['dir', '../skin/' + sk[1]] : cn ? ['assets', `themes/${cn[2] === 'svg' ? 'scenes' : 'thumbs'}/${cn[1]}.${cn[2]}`] : lv ? ['assets', `live/${lv[1]}.jpg`] : guide ? ['assets', 'huong-dan/' + guide[1]] : pj && !pj[2].startsWith('.') ? ['dir', 'pdfjs/' + (pj[1] || '') + pj[2]] : FILES[p];
    if (!f) return null;
    if (cache.has(p) && !D.dev) return cache.get(p);
    try { const buf = fs.readFileSync(path.join(D[f[0]], f[1])); const r = { buf, gz: /\.(png|jpg|webp|woff2)$/.test(f[1]) ? null : zlib.gzipSync(buf, { level: 7 }), type: TYPES[f[1].split('.').pop()] || 'application/octet-stream', tag: '"' + sha(buf).slice(0, 20) + '"' }; cache.set(p, r); return r; } catch { return null; }
  }
  const body = (req, max) => new Promise((ok, no) => { let n = 0; const a = []; req.on('data', (c) => { n += c.length; if (n > max) { no(Object.assign(new Error('Ảnh hoặc tin quá lớn'), { code: 413 })); req.destroy(); } else a.push(c); }); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(a).toString('utf8') || '{}')); } catch { no(Object.assign(new Error('Dữ liệu gửi lên bị hỏng'), { code: 400 })); } }); req.on('error', no); });
  const SID = /^[0-9a-f-]{36}$/i;
  const sameOrigin = (req) => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };
  const sendTo = (c, o) => { try { c.out.write('data: ' + JSON.stringify(o) + '\n\n'); } catch {} };

  async function handle(req, res) {
    const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    const base = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
    const gzOk = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
    const json = (st, o, hd = {}) => { let b = Buffer.from(JSON.stringify(o)); const h = { ...base, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...hd }; if (gzOk && b.length > 1200) { b = zlib.gzipSync(b, { level: 5 }); h['Content-Encoding'] = 'gzip'; } h['Content-Length'] = b.length; res.writeHead(st, h); res.end(b); };
    try {
      if (!ipOk(ip, S().phLan)) { res.writeHead(403, base); return res.end(); }
      if (!hostOk(req.headers.host, D.names())) return json(421, { error: 'Địa chỉ không đúng' });
      const u = new URL(req.url, 'http://x'), p = u.pathname;
      if (p.startsWith('/v/') && FX) return await FX.serve(req, res, u, (id) => !!devs()[id]); // demo và tệp đang mở: vào bằng mã trong đường dẫn, không dùng cookie
      if ((req.method === 'GET' || req.method === 'HEAD') && !p.startsWith('/api/')) {
        if (p === '/huong-dan') { res.writeHead(302, { ...base, Location: '/huong-dan/' }); return res.end(); } // ảnh trong trang dùng đường dẫn tương đối
        const f = file(p); if (!f) { res.writeHead(404, base); return res.end(); }
        const h = { ...base, 'Content-Type': f.type, 'Cache-Control': /^\/(skin\/chu|canh|song)\//.test(p) ? 'public, max-age=604800' : 'no-cache', ETag: f.tag, 'Content-Security-Policy': p === '/huong-dan/' ? "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'" : CSP };
        if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, h); return res.end(); }
        const b = f.gz && gzOk ? (h['Content-Encoding'] = 'gzip', f.gz) : f.buf; h['Content-Length'] = b.length;
        res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : b);
      }
      if (req.method === 'POST') { // trang khác không gửi được thẻ x-cg nếu không qua kiểm tra nguồn; kiểm thêm Origin cho chắc
        if (req.headers['x-cg'] !== '1' || !sameOrigin(req)) return json(403, { error: 'Yêu cầu không hợp lệ' });
      } else if (req.method !== 'GET') return json(405, { error: 'Không hỗ trợ' });
      else if (!sameOrigin(req) || /^(cross-site|same-site)$/.test(String(req.headers['sec-fetch-site'] || ''))) return json(403, { error: 'Yêu cầu không hợp lệ' }); // demo chạy trong khung (gốc mờ) không đọc được API
      if (p === '/api/pair' && req.method === 'POST') {
        const r = pair(await body(req, 4000), ip);
        return r.key ? json(200, { ok: true, name: r.name, host: os.hostname() }, { 'Set-Cookie': `cgph=${r.key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${180 * 86400}` }) : json(r.code, { error: r.error });
      }
      const dev = devOf(req);
      if (!dev) return json(401, { error: 'Điện thoại này chưa được kết nối', host: os.hostname() });
      seen.set(dev.id, Date.now());
      const q = (k) => u.searchParams.get(k) || '';
      if (req.method === 'GET') {
        if (p === '/api/home') { const h = await fresh(); return json(h.ok === false ? 503 : 200, h.ok === false ? { error: h.error } : { ...h, me: { id: dev.id, name: dev.name } }); }
        if (p === '/api/events') {
          const sid = SID.test(q('sid')) ? q('sid') : '';
          res.writeHead(200, { ...base, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', ...(gzOk ? { 'Content-Encoding': 'gzip' } : {}) });
          let out = res; if (gzOk) { out = zlib.createGzip({ flush: zlib.constants.Z_SYNC_FLUSH, level: 5 }); out.on('error', () => {}); out.pipe(res); }
          const c = { res, out, id: dev.id, sid, name: dev.name }; conns.add(c); count();
          sendTo(c, { k: 'hi', v: D.version });
          if (home) sendTo(c, { k: 'home', h: home });
          if (sid) { c.sub = { phone: (m) => { for (const x of liveOf(m)) sendTo(c, x); }, name: '📱 ' + dev.name, dev: 'ph:' + dev.id, res: { write() {}, end() {} } }; D.subs(sid, c.sub, true); }
          const ping = setInterval(() => sendTo(c, { k: 'p' }), 15000);
          res.on('close', () => { clearInterval(ping); conns.delete(c); if (c.sub) D.subs(c.sid, c.sub, false); if (out !== res) try { out.end(); } catch {} count(); });
          return;
        }
        if (p === '/api/chat') {
          if (!SID.test(q('sid'))) return json(400, { error: 'Thiếu session' });
          const st = await D.ask('chat', { sid: q('sid') }, 15000);
          if (!st.ok) return json(404, { error: st.error });
          const r = await D.tail(q('sid'));
          return json(200, { ...st, items: (r.entries || []).flatMap(itemsOf), offset: r.offset || 0 });
        }
        if (p === '/api/old') {
          if (!SID.test(q('sid'))) return json(400, { error: 'Thiếu session' });
          const st = await D.ask('chat', { sid: q('sid') }, 15000); if (!st.ok) return json(404, { error: st.error });
          const r = await D.chunk(q('sid'), +q('offset') || 0, q('end') ? +q('end') : Infinity);
          return json(200, { items: (r.entries || []).flatMap(itemsOf), end: r.start || 0 });
        }
        const hoi = async (op, d, ms) => { const v = await D.ask(op, d, ms || 15000); return json(v.ok ? 200 : 400, v.ok ? v : { error: v.error || 'Không làm được' }); };
        // ảnh nền đang dùng trên máy tính, đã thu nhỏ. Điện thoại không gửi và cũng không nhận đường dẫn
        if (p === '/api/nen') {
          const r = D.nen ? await D.nen() : null; if (!r) return json(404, { error: 'Máy tính không đặt ảnh nền' });
          const h = { ...base, 'Content-Type': r.type, 'Cache-Control': 'private, no-cache', ETag: `"${r.tag}"`, 'Content-Security-Policy': "default-src 'none'; sandbox" }; if (req.headers['if-none-match'] === h.ETag) { res.writeHead(304, h); return res.end(); }
          h['Content-Length'] = r.buf.length; res.writeHead(200, h); return res.end(r.buf);
        }
        if (p === '/api/plan') return hoi('planView', { id: q('id').slice(0, 80) });
        if (p === '/api/plantext') return hoi('planView', { id: q('id').slice(0, 80), k: q('k').slice(0, 20), task: q('task').slice(0, 60) });
        if (p === '/api/btw' || p === '/api/brief') return SID.test(q('sid')) ? hoi(p.slice(5), { sid: q('sid'), act: 'get' }) : json(400, { error: 'Thiếu session' });
        // trang Claude đang tự thao tác: hình gần nhất và nhật ký bấm. t = hình điện thoại đang có, chưa đổi thì khỏi gửi lại
        if (p === '/api/pv') {
          if (!SID.test(q('sid'))) return json(400, { error: 'Thiếu session' });
          const k = await D.ask('pvKey', { sid: q('sid') }, 10000); if (!k.ok) return json(400, { error: k.error });
          const v = k.key && D.pv ? await D.pv(k.key) : null; if (!v) return json(200, { ok: true, none: 1 });
          return json(200, { ok: true, url: cutS(v.url, 400), title: cutS(v.title, 200), w: v.vw, h: v.vh, halted: !!v.halted, done: !!v.dong, t: v.t || 0, log: (v.log || []).slice(-30).map((x) => ({ t: x.t, x: cutS(x.text, 300) })), ...(v.jpg && String(v.t) !== q('t') ? { d: Buffer.from(v.jpg).toString('base64') } : {}) });
        }
        if (p === '/api/ls' && FX) return SID.test(q('sid')) ? json(200, await FX.ls(q('sid'), q('p'))) : json(400, { error: 'Thiếu session' });
        if (p === '/api/cmds') { const v = await D.ask('cmds', { sid: SID.test(q('sid')) ? q('sid') : '' }, 10000); return json(v.ok ? 200 : 400, v); }
        if (p === '/api/find') { const v = D.find ? await D.find(q('q').slice(0, 200)) : { groups: [] }; const r = await D.ask('find', { q: q('q').slice(0, 200), hits: (v.groups || []).map((g) => ({ sid: g.sid, n: g.n, hit: (g.hits || [])[0] || null })) }, 10000); return json(r.ok ? 200 : 400, { ...r, off: !!v.off }); }
        if (/^\/api\/(file|files|diff|raw)$/.test(p) && FX) {
          if (!SID.test(q('sid'))) return json(400, { error: 'Thiếu session' });
          if (p === '/api/raw') return await FX.raw(req, res, q('sid'), q('p'), +q('w') || 0, dev.id);
          return json(200, p === '/api/file' ? await FX.info(dev.id, q('sid'), q('p'), { run: q('run') === '1', src: q('src') === '1' }) : p === '/api/files' ? await FX.list(q('sid')) : await FX.diff(q('sid'), q('p')));
        }
        return json(404, { error: 'Không có' });
      }
      const OPS = { '/api/send': 'send', '/api/new': 'new', '/api/perm': 'perm', '/api/stop': 'stop', '/api/plan': 'plan', '/api/seen': 'seen', '/api/pref': 'pref', '/api/rename': 'rename', '/api/btw': 'btw', '/api/brief': 'brief' };
      if (p === '/api/leave') { remove(dev.id); D.notify('left', { name: dev.name }); return json(200, { ok: true }, { 'Set-Cookie': 'cgph=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' }); }
      if (FX && p === '/api/up') return json(200, await FX.upload(dev.id, q('n'), req));
      if (FX && p === '/api/shot') return json(200, await FX.shot(dev.id, req.socket.localPort, await body(req, 24e6)));
      if (FX && p === '/api/files') { const b = await body(req, 200e3); return SID.test(b.sid) ? json(200, await FX.many(b.sid, b.ps)) : json(400, { error: 'Thiếu session' }); }
      if (p === '/api/pvhalt') { const b = await body(req, 2000); if (!SID.test(b.sid)) return json(400, { error: 'Thiếu session' }); const k = await D.ask('pvKey', { sid: b.sid }, 10000); if (!k.ok || !k.key || !D.pvHalt) return json(400, { error: 'Claude không mở trang nào ở session này' }); D.pvHalt(k.key, !!b.on); return json(200, { ok: true }); }
      if (!OPS[p]) return json(404, { error: 'Không có' });
      const b = await body(req, 9e6);
      if (p === '/api/perm' && S().phPerm === false) return json(403, { error: 'Máy tính đang đặt: chỉ duyệt quyền tại máy tính.' });
      if (p === '/api/plan' && S().phPerm === false && PLAN_OK.has(String(b.act))) return json(403, { error: 'Máy tính đang đặt: chỉ duyệt Plan tại máy tính.' });
      if ((p === '/api/pref' || p === '/api/new') && b.mode != null && S().phPerm === false && !MODE_OK.has(String(b.mode))) return json(403, { error: 'Máy tính đang đặt: chỉ nới quyền tại máy tính.' });
      if (b.sid != null && !SID.test(b.sid)) return json(400, { error: 'Session không đúng' });
      const files = FX && b.files ? FX.takeUp(dev.id, b.files) : [];
      const v = await D.ask(OPS[p], { ...b, files, from: dev.name, dev: dev.id }, 45000);
      return json(v.ok ? 200 : 400, v.ok ? v : { error: v.error || 'Không làm được' });
    } catch (e) { try { if (!res.headersSent) json(e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message }); else res.end(); } catch {} }
  }
  const count = () => D.notify('count', { n: conns.size, names: [...new Set([...conns].map((c) => c.name))] });
  async function fresh() { const h = await D.ask('home', {}, 10000); if (h.ok) { const { ok, ...rest } = h; home = rest; return rest; } return home || h; }

  // ---- bật / tắt ----
  const want = () => (S().phLan ? ['0.0.0.0'] : ['127.0.0.1', D.tsIp()].filter(Boolean));
  function stop() { for (const s of srvs) { try { s.srv.close(); } catch {} } srvs = []; for (const c of [...conns]) { try { c.res.destroy(); } catch {} } conns.clear(); }
  function apply() {
    clearInterval(timer);
    if (FX && S().phOn) FX.tidy();
    if (!S().phOn) { if (srvs.length) { stop(); count(); } err = ''; home = null; return; }
    const W = want(), pt = port();
    for (const s of [...srvs]) if (!W.includes(s.addr) || s.port !== pt) { try { s.srv.close(); s.srv.closeAllConnections(); } catch {} srvs.splice(srvs.indexOf(s), 1); }
    for (const addr of W) {
      if (srvs.some((s) => s.addr === addr)) continue;
      const srv = http.createServer({ requestTimeout: 20 * 60e3, // gửi tệp 60 MB qua 4G chậm mất nhiều phút; đầu yêu cầu vẫn bị giới hạn 15 giây
        headersTimeout: 15e3, maxHeaderSize: 16384 }, handle), it = { addr, port: pt, srv };
      srv.on('error', (e) => { const i = srvs.indexOf(it); if (i >= 0) srvs.splice(i, 1); err = e.code === 'EADDRINUSE' ? `Cổng ${pt} đang bị chương trình khác dùng` : e.message; D.notify('state', {}); });
      srv.on('listening', () => { err = ''; D.notify('state', {}); });
      srv.listen(pt, addr); srvs.push(it);
    }
    // Tailscale bật sau app, hoặc đổi địa chỉ → nghe thêm ở địa chỉ mới
    timer = setInterval(() => { const w = want(); if (w.some((a) => !srvs.some((s) => s.addr === a)) || srvs.some((s) => !w.includes(s.addr))) apply(); }, 20e3);
    if (timer.unref) timer.unref();
  }
  return {
    apply, stop: () => { clearInterval(timer); stop(); }, newCode, remove, port,
    push(h) { home = h; for (const c of conns) sendTo(c, { k: 'home', h }); },
    info: () => ({ on: srvs.some((s) => s.srv.listening), want: !!S().phOn, lan: !!S().phLan, perm: S().phPerm !== false, port: port(), error: err, at: srvs.filter((s) => s.srv.listening).map((s) => s.addr), code: codeInfo(),
      devs: Object.entries(devs()).map(([id, d]) => ({ id, name: d.name, t: d.t, last: seen.get(id) || d.last || 0, live: [...conns].some((c) => c.id === id) })) }),
    flushSeen() { const a = { ...devs() }; let ch = false; for (const [id, t] of seen) if (a[id] && t - (a[id].last || 0) > 60e3) { a[id] = { ...a[id], last: t }; ch = true; } if (ch) D.save({ phDevs: a }); },
    _pair: pair, _handle: handle, _fx: FX,
  };
};
Object.assign(module.exports, { itemsOf, liveOf, userText, ipOk, hostOk, isPublicIp, PORT });
