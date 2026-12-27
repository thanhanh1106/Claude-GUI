'use strict';
// Claude tự thao tác trang web đang làm: mỗi session có một trang ẩn riêng (offscreen) điều khiển qua CDP — chạy được cả khi
// người dùng đang xem session khác hoặc thu nhỏ cửa sổ. Khung Preview hiện hình trực tiếp của trang đó (pv.js), có nút Dừng.
// Chỉ vào được trang trên máy này (localhost) + tệp trong thư mục session + tên máy người dùng tự cho phép.
const path = require('path');

// ---------- luật địa chỉ ----------
const LOOP = (h) => h === 'localhost' || h.endsWith('.localhost') || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) || h === '::1' || h === '0.0.0.0';
// '' = được vào; chuỗi khác = lý do chặn
function checkUrl(u, { hosts = [], ports = [] } = {}) {
  let x; try { x = new URL(String(u)); } catch { return 'not a valid URL'; }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') return `${x.protocol} pages are not allowed (only http/https)`;
  const host = x.hostname.toLowerCase().replace(/^\[|\]$/g, ''), port = +x.port || (x.protocol === 'https:' ? 443 : 80);
  if (LOOP(host)) return ports.includes(port) ? 'that port belongs to Claude GUI itself' : '';
  if (hosts.some((h) => { h = String(h).trim().toLowerCase(); return h && (h === host || h === `${host}:${port}` || (h.startsWith('*.') && host.endsWith(h.slice(1)))); })) return '';
  return `${host} is not a page on this machine. Only localhost and files in the session folder are allowed; the user can allow more hosts in Settings > General > Preview`;
}
const normUrl = (s) => {
  s = String(s || '').trim();
  if (/^\d+$/.test(s)) s = 'http://localhost:' + s;
  else if (!/^[a-z][a-z\d+.-]*:\/\//i.test(s)) s = 'http://' + s;
  return s.replace(/^(https?:\/\/)0\.0\.0\.0(?=[:/]|$)/i, '$1localhost');
};
const inside = (p, d) => { const r = path.relative(path.resolve(d), path.resolve(p)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

// ---------- phím ----------
const VK = { enter: ['Enter', 13, '\r'], tab: ['Tab', 9], escape: ['Escape', 27], esc: ['Escape', 27], backspace: ['Backspace', 8], delete: ['Delete', 46], space: [' ', 32, ' '], home: ['Home', 36], end: ['End', 35], pageup: ['PageUp', 33], pagedown: ['PageDown', 34],
  arrowleft: ['ArrowLeft', 37], arrowup: ['ArrowUp', 38], arrowright: ['ArrowRight', 39], arrowdown: ['ArrowDown', 40], left: ['ArrowLeft', 37], up: ['ArrowUp', 38], right: ['ArrowRight', 39], down: ['ArrowDown', 40] };
function parseKey(s) {
  s = String(s || '');
  const parts = s === '+' ? ['+'] : s.split('+').map((x) => x.trim()).filter(Boolean);
  let mod = 0, k = '';
  for (const p of parts) { const l = p.toLowerCase(); if (l === 'alt') mod |= 1; else if (l === 'ctrl' || l === 'control') mod |= 2; else if (l === 'meta' || l === 'cmd') mod |= 4; else if (l === 'shift') mod |= 8; else k = p; }
  if (!k) return null;
  const v = VK[k.toLowerCase()];
  if (v) return { mod, key: v[0], code: v[0] === ' ' ? 'Space' : v[0], vk: v[1], text: mod & 7 ? undefined : v[2] };
  if (/^f([1-9]|1[0-2])$/i.test(k)) return { mod, key: k.toUpperCase(), code: k.toUpperCase(), vk: 111 + +k.slice(1) };
  if ([...k].length !== 1) return null;
  const up = k.toUpperCase(), ch = mod & 8 ? up : k;
  return { mod, key: ch, code: /[A-Z]/.test(up) ? 'Key' + up : /\d/.test(up) ? 'Digit' + up : '', vk: /[A-Z0-9]/.test(up) ? up.charCodeAt(0) : 0, text: mod & 7 ? undefined : ch };
}

// ---------- mã chạy trong trang (thế giới riêng: trang không thấy, không sửa được) ----------
const PAGE = `(() => {
  if (window.__cgpv) return;
  const W = { n: 0, by: new Map(), id: new WeakMap() };
  const ref = (el) => { let r = W.id.get(el); if (!r) { r = 'e' + (++W.n); W.id.set(el, r); W.by.set(r, new WeakRef(el)); } return r; };
  const cut = (s, n) => { s = String(s || '').replace(/\\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const q = (s) => JSON.stringify(s);
  const vis = (el) => { if (!el.checkVisibility || !el.checkVisibility({ visibilityProperty: true, opacityProperty: false })) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 || el.children.length > 0 || getComputedStyle(el).display === 'contents'; };
  const INP = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', image: 'button', range: 'slider', number: 'spinbutton', file: 'file input' };
  const role = (el) => {
    const r = el.getAttribute('role'); if (r && !/^(presentation|none|generic)$/.test(r)) return r.split(' ')[0];
    const t = el.localName;
    if (t === 'a') return el.hasAttribute('href') ? 'link' : '';
    if (t === 'input') return el.type === 'hidden' ? 'skip' : INP[el.type] || 'textbox';
    return { button: 'button', textarea: 'textbox', select: 'combobox', summary: 'button', nav: 'navigation', main: 'main', dialog: 'dialog', form: 'form', table: 'table', tr: 'row', li: 'listitem', video: 'video', canvas: 'canvas', iframe: 'iframe', img: 'img' }[t] || (/^h[1-6]$/.test(t) ? 'heading' : '');
  };
  const ACT = new Set(['link', 'button', 'textbox', 'searchbox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'file input', 'combobox', 'listbox', 'option', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem', 'gridcell']);
  const clicky = (el) => { if (el.isContentEditable && !(el.parentElement && el.parentElement.isContentEditable)) return true; if (el.hasAttribute('onclick') || el.tabIndex >= 0 && el.hasAttribute('tabindex')) return true; const c = getComputedStyle(el).cursor; return c === 'pointer' && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer'); };
  const name = (el) => {
    const by = el.getAttribute('aria-labelledby');
    let s = el.getAttribute('aria-label') || (by && by.split(/\\s+/).map((i) => (el.getRootNode().getElementById(i) || {}).textContent || '').join(' ')) || '';
    if (!s.trim() && el.labels && el.labels.length) s = [...el.labels].map((l) => { const c = l.cloneNode(true); c.querySelectorAll('input,select,textarea,button').forEach((x) => x.remove()); return c.textContent; }).join(' ');
    if (!s.trim() && /^(input|textarea)$/.test(el.localName)) s = /^(button|submit|reset)$/.test(el.type) ? el.value || el.type : el.placeholder || el.name || '';
    if (!s.trim() && el.localName === 'select') s = el.name || '';
    if (!s.trim() && el.localName === 'img') s = el.alt || (el.getAttribute('src') || '').split('/').pop().slice(0, 60);
    if (!s.trim() && !/^(input|textarea|select|img)$/.test(el.localName)) s = el.innerText || '';
    if (!s.trim()) { const i = el.querySelector && el.querySelector('img[alt],svg title,[aria-label]'); s = i ? i.getAttribute('alt') || i.getAttribute('aria-label') || i.textContent : ''; }
    return cut(s.trim() ? s : el.title || '', 120);
  };
  const state = (el) => {
    const o = [], a = (k) => el.getAttribute(k);
    if (el.disabled || a('aria-disabled') === 'true') o.push('disabled');
    if (el.checked || a('aria-checked') === 'true') o.push('checked');
    if (a('aria-selected') === 'true') o.push('selected');
    if (a('aria-expanded')) o.push(a('aria-expanded') === 'true' ? 'expanded' : 'collapsed');
    if (a('aria-invalid') === 'true') o.push('invalid');
    if (el.getRootNode().activeElement === el) o.push('focused');
    return o.length ? ' (' + o.join(', ') + ')' : '';
  };
  const value = (el) => {
    if (el.localName === 'select') return ' = ' + q(cut([...el.selectedOptions].map((x) => x.text).join(', '), 60)) + ' options: ' + [...el.options].slice(0, 15).map((x) => cut(x.text, 40)).join(' | ') + (el.options.length > 15 ? ' | …' : '');
    if (el.localName === 'textarea' || el.localName === 'input' && !/^(checkbox|radio|button|submit|reset|image|file)$/.test(el.type)) return el.value ? ' = ' + q(el.type === 'password' ? '•'.repeat(Math.min(8, el.value.length)) : cut(el.value, 120)) : ' (empty)';
    return '';
  };
  const doc = (f) => { try { return f.contentDocument; } catch { return null; } };
  const kids = (el) => (el.shadowRoot ? [...el.shadowRoot.childNodes] : el.localName === 'slot' && el.assignedNodes().length ? el.assignedNodes() : [...el.childNodes]);
  W.read = (sel) => {
    const out = []; let size = 0, cutAt = false, txt = '', txtD = 0;
    const put = (d, s) => { if (out.length >= 420 || size > 17000) { cutAt = true; return; } const l = '  '.repeat(Math.min(d, 10)) + s; out.push(l); size += l.length; };
    const flush = () => { const s = cut(txt, 400); txt = ''; if (s) put(txtD, s); };
    const walk = (n, d) => {
      if (cutAt) return;
      if (n.nodeType === 3) { if (n.data.trim()) { if (!txt) txtD = d; txt += (/^\\s/.test(n.data) ? ' ' : '') + n.data; } return; }
      if (n.nodeType !== 1 || /^(script|style|noscript|template|link|meta|head|title|br|wbr)$/.test(n.localName)) return;
      if (!vis(n)) return;
      const r = role(n); if (r === 'skip') return;
      if (n.localName === 'label' && n.control && vis(n.control)) { flush(); if (n.contains(n.control)) walk(n.control, d); for (const c of n.querySelectorAll('a[href],button')) if (c !== n.control) walk(c, d); return; }
      if (n.localName === 'svg' && !r) { const t = n.getAttribute('aria-label') || (n.querySelector('title') || {}).textContent; if (t) { flush(); put(d, 'img ' + q(cut(t, 80))); } return; }
      const act = ACT.has(r) || (!/^(table|row|listitem|main|navigation|dialog|form|heading|img|iframe)$/.test(r) && n !== document.body && clicky(n));
      if (act) {
        flush();
        const nm = name(n), inner = n.querySelectorAll('a[href],button,input,select,textarea,[role=button],[onclick]').length;
        put(d, '[' + ref(n) + '] ' + (r || (n.isContentEditable ? 'editable' : 'clickable')) + (nm ? ' ' + q(nm) : '') + value(n) + state(n) + (r === 'link' ? ' -> ' + cut(n.getAttribute('href'), 90) : ''));
        if (inner && n.localName !== 'select') for (const c of kids(n)) if (c.nodeType === 1) walk(c, d + 1);
        flush(); return;
      }
      if (r === 'heading') { flush(); put(d, '#'.repeat(+n.localName[1] || +n.getAttribute('aria-level') || 2) + ' ' + cut(n.innerText, 160)); for (const c of n.querySelectorAll('a[href],button')) walk(c, d + 1); return; }
      if (r === 'img') { const nm = name(n); flush(); const r2 = n.getBoundingClientRect(); if (r2.width >= 24 || nm) put(d, 'img ' + q(nm) + (n.localName === 'img' && n.complete && !n.naturalWidth ? ' (BROKEN: did not load)' : '')); return; }
      if (r === 'canvas' || r === 'video') { flush(); const b = n.getBoundingClientRect(); put(d, '[' + ref(n) + '] ' + r + ' ' + Math.round(b.width) + 'x' + Math.round(b.height)); return; }
      if (r === 'iframe') { flush(); const D = doc(n); put(d, 'iframe ' + q(cut(n.title || n.src, 100)) + (D ? '' : ' (other site, not readable)')); if (D && D.body) walk(D.body, d + 1); flush(); return; }
      const block = !/^(inline|contents)/.test(getComputedStyle(n).display) || !!r;
      if (block) flush();
      let nd = d;
      if (r === 'row') { const cells = [...n.children]; if (cells.length && !n.querySelector('a[href],button,input,select,textarea,[onclick],[role=button]')) { put(d, '| ' + cells.map((c) => cut(c.innerText, 80)).join(' | ')); return; } put(d, 'row'); nd = d + 1; }
      else if (r && r !== 'listitem' && r !== 'table') { const nm = cut(n.getAttribute('aria-label') || '', 80); put(d, r + (nm ? ' ' + q(nm) : '')); nd = d + 1; }
      else if (r === 'listitem') { txtD = d; txt = '- '; }
      for (const c of kids(n)) walk(c, nd);
      if (txt === '- ') txt = '';
      if (block) flush();
    };
    let root = document.body;
    if (sel) { root = pick({ selector: sel, ref: /^e\\d+$/.test(sel) ? sel : undefined }); if (!root) return { error: 'Nothing matches ' + sel }; }
    if (root) walk(root, 0); flush();
    const e = document.scrollingElement || document.documentElement;
    return { text: out.join('\\n'), cut: cutAt, h: e.scrollHeight, y: Math.round(e.scrollTop), vh: innerHeight, vw: innerWidth };
  };
  const all = (root, f) => { for (const el of root.querySelectorAll('*')) { if (f(el)) return el; if (el.shadowRoot) { const x = all(el.shadowRoot, f); if (x) return x; } if (el.localName === 'iframe') { const D = doc(el), x = D && all(D, f); if (x) return x; } } return null; };
  function pick(o) {
    if (o.ref) { const w = W.by.get(String(o.ref).replace(/[\\[\\]]/g, '')), el = w && w.deref(); return el && el.isConnected ? el : null; }
    if (o.selector) { try { const el = [...document.querySelectorAll(o.selector)].find(vis) || document.querySelector(o.selector); if (el) return el; return all(document, (x) => x.matches(o.selector) && vis(x)); } catch { return null; } }
    if (o.text) {
      const t = String(o.text).trim().toLowerCase(), nm = (el) => name(el).toLowerCase();
      const can = (el) => (ACT.has(role(el)) || clicky(el)) && vis(el);
      const leaf = (el) => vis(el) && el.innerText && el.innerText.trim().toLowerCase() === t && ![...el.children].some((c) => c.innerText && c.innerText.trim().toLowerCase() === t);
      return all(document, (el) => can(el) && nm(el) === t) || all(document, leaf) || all(document, (el) => can(el) && nm(el).includes(t));
    }
    return null;
  }
  W.pick = pick;
  const desc = (el) => { const r = role(el) || el.localName, n = name(el); return r + (n ? ' ' + q(cut(n, 60)) : el.id ? '#' + el.id : ''); };
  // vị trí thật trên khung nhìn, kể cả phần tử nằm trong iframe cùng gốc
  const off = (el) => { let x = 0, y = 0, w = el.ownerDocument.defaultView; while (w && w !== window && w.frameElement) { const r = w.frameElement.getBoundingClientRect(); x += r.left + w.frameElement.clientLeft; y += r.top + w.frameElement.clientTop; w = w.parent; } return [x, y]; };
  const hitAt = (D, x, y) => { let h = D.elementFromPoint(x, y); while (h && h.shadowRoot) { const g = h.shadowRoot.elementFromPoint(x, y); if (!g || g === h) break; h = g; } return h; };
  const holds = (a, b) => { for (let n = b; n; n = n.parentNode || n.host) if (n === a) return true; return false; };
  W.at = (o) => {
    const el = pick(o); if (!el) return { error: 'Element not found: ' + (o.ref || o.selector || o.text) + (o.ref ? ' (the page changed — call preview_read again)' : '') };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), D = el.ownerDocument, V = D.defaultView, [ox, oy] = off(el);
    if (!r.width || !r.height) return { error: desc(el) + ' has no size on screen (hidden?)' };
    const L = Math.max(0, r.left), T = Math.max(0, r.top), R = Math.min(V.innerWidth, r.right), B = Math.min(V.innerHeight, r.bottom);
    let hit = null;
    for (const [fx, fy] of [[.5, .5], [.25, .5], [.75, .5], [.5, .25], [.5, .75]]) {
      const x = L + (R - L) * fx, y = T + (B - T) * fy, h = hitAt(D, x, y); if (!hit) hit = h;
      if (h && (holds(el, h) || (el.labels && [...el.labels].some((l) => holds(l, h))) || (h.localName === 'label' && h.control === el))) return { x: x + ox, y: y + oy, desc: desc(el), tag: el.localName, type: el.type || '', edit: el.isContentEditable, disabled: !!el.disabled };
    }
    return { x: L + (R - L) / 2 + ox, y: T + (B - T) / 2 + oy, desc: desc(el), tag: el.localName, type: el.type || '', edit: el.isContentEditable, disabled: !!el.disabled, cover: hit ? desc(hit) : '' };
  };
  const setVal = (el, v) => { const P = el.localName === 'textarea' ? HTMLTextAreaElement : el.localName === 'select' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  W.set = (o, v) => { const el = pick(o); if (!el) return { error: 'gone' }; el.focus(); setVal(el, v); return { v: el.value }; };
  W.sel = (o) => { const el = pick(o); if (!el) return false; el.focus(); if (el.select) el.select(); else { const s = el.ownerDocument.getSelection(); s.selectAllChildren(el); } return true; };
  W.val = (o) => { const el = pick(o); return el ? (el.type === 'password' ? '•'.repeat(Math.min(8, el.value.length)) : cut(el.value != null ? el.value : el.innerText, 200)) : null; };
  W.opt = (o, v) => { const el = pick(o); if (!el) return { error: 'Element not found' }; if (el.localName !== 'select') return { error: desc(el) + ' is not a <select>; click it and then click the option' }; const s = String(v).trim().toLowerCase(), x = [...el.options].find((p) => p.value.toLowerCase() === s || p.text.trim().toLowerCase() === s) || [...el.options].find((p) => p.text.toLowerCase().includes(s)); if (!x) return { error: 'No option ' + q(v) + '. Options: ' + [...el.options].slice(0, 30).map((p) => p.text.trim()).join(' | ') }; el.focus(); setVal(el, x.value); return { v: x.text.trim(), desc: desc(el) }; };
  W.box = (o) => { const el = pick(o); if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(), [ox, oy] = off(el); return { x: r.left + ox + scrollX, y: r.top + oy + scrollY, width: r.width, height: r.height }; };
  W.has = (o) => !!(o.text && !o.selector ? all(document, (el) => vis(el) && el.innerText && el.innerText.toLowerCase().includes(String(o.text).toLowerCase())) : pick(o));
  window.__cgpv = W;
})()`;
const WORLD = 1207;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cut = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

module.exports = ({ BrowserWindow, app, send, settings, previewUrl, dirsOf, ownPorts, home }) => {
  const PS = new Map(); // khoá session → trang
  const HALT = new Set(); // session bị người dùng bấm Dừng
  const watch = new Set();
  const CUOI = new Map(); // khoá session → { jpg, t, st }: hình cuối, giữ cả sau khi trang đóng để mở lại tab vẫn có cái mà xem
  const opts = () => ({ hosts: settings().previewCtlHosts || [], ports: ownPorts() });
  const bad = (u) => checkUrl(u, opts());
  const ours = (wc) => { for (const P of PS.values()) if (!P.win.isDestroyed() && P.win.webContents === wc) return P; return null; };
  let wired = false;
  // trang HTML mà cài đặt "Tải nội dung web" chưa cho chạy script → mở dạng tĩnh, đi sang trang khác cùng thư mục cũng vậy
  const statics = new Set(); // gốc http://127.0.0.1:cổng/mã/
  const asStatic = (u) => { for (const r of statics) if (String(u).startsWith(r)) { const x = new URL(u); if (x.searchParams.get('cg-static') !== '1') { x.searchParams.set('cg-static', '1'); return x.toString(); } } return u; };
  function mayRun(f, cwd) {
    const s = settings(), pol = s.previewWebPolicy || 'local';
    cwd = cwd && path.resolve(cwd); if (cwd && (cwd === path.parse(cwd).root || cwd.toLowerCase() === path.resolve(home).toLowerCase())) cwd = ''; // cả ổ đĩa / thư mục người dùng thì không coi là thư mục dự án
    return pol === 'always' || (s.trustedPreviewDirs || []).some((d) => inside(f, d)) || (pol === 'local' && !!cwd && inside(f, cwd));
  }
  function wire(ses) {
    if (wired) return; wired = true;
    // trang ẩn: không hỏi quyền (camera, vị trí…), không tải tệp về
    ses.setPermissionRequestHandler((wc, _p, cb) => cb(!ours(wc)));
    ses.on('will-download', (e, item, wc) => { const P = ours(wc); if (P) { e.preventDefault(); P.notes.push(`Download blocked: ${cut(item.getURL(), 160)}`); } });
    // khung nhúng (iframe) cũng theo danh sách địa chỉ: will-navigate chỉ báo cho khung chính
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'], types: ['subFrame'] }, (d, cb) => {
      const P = d.webContents && ours(d.webContents), why = P && bad(d.url);
      if (why) P.notes.push(`Frame ${cut(d.url, 160)} was blocked: ${why}`);
      cb({ cancel: !!why });
    });
    app.on('certificate-error', (e, wc, u, _err, _c, cb) => { if (ours(wc) && !bad(u)) { e.preventDefault(); cb(true); } });
  }
  const push = (P, type, o = {}) => send('pv:ev', { key: P.key, type, ...o });
  const st = (P) => ({ url: P.win.isDestroyed() ? '' : P.win.webContents.getURL(), title: P.win.isDestroyed() ? '' : P.win.webContents.getTitle(), vw: P.vw, vh: P.vh, halted: HALT.has(P.key), log: P.log.slice(-40) });
  const giu = (P, jpg) => { P.hinh = Date.now(); CUOI.delete(P.key); CUOI.set(P.key, { jpg, t: P.hinh, st: st(P) }); while (CUOI.size > 8) CUOI.delete(CUOI.keys().next().value); };
  // trạng thái gửi cho tab: kèm hình gần nhất; trang đã đóng thì trả hình cuối + dong
  function xem(key) { const P = PS.get(key), c = CUOI.get(key), song = P && !P.win.isDestroyed(); return song || c ? { ...(song ? st(P) : { ...c.st, dong: true }), ...(c ? { jpg: c.jpg, t: c.t } : {}) } : null; }
  // Lấy cho được một hình mới. Trang đứng yên thì trình duyệt ẩn không tự vẽ lại, nên đợi một chút không thấy hình thì chụp thẳng.
  async function layHinh(P) {
    if (P.win.isDestroyed() || P.dead) return;
    if (watch.has(P.key)) { P.wc.invalidate(); await sleep(300); if (P.win.isDestroyed()) return; }
    // khung vẽ vừa tới có thể vẫn là hình trước thao tác nên luôn chụp thêm một lần, trừ khi trang vẽ tiếp trong lúc chụp
    const t1 = Date.now();
    const r = await cdp(P, 'Page.captureScreenshot', { format: 'jpeg', quality: 62 }, 6000).catch(() => null);
    if (!r || P.win.isDestroyed() || P.hinh > t1) return; const jpg = Buffer.from(r.data, 'base64'); giu(P, jpg); if (watch.has(P.key)) push(P, 'frame', { jpg });
  }
  // người dùng đọc nhật ký: tên loại phần tử bằng tiếng Việt
  const VI = { button: 'nút', link: 'liên kết', textbox: 'ô', searchbox: 'ô tìm', combobox: 'ô chọn', checkbox: 'ô đánh dấu', radio: 'lựa chọn', switch: 'công tắc', slider: 'thanh kéo', spinbutton: 'ô số', tab: 'tab', menuitem: 'mục', option: 'mục', heading: 'tiêu đề', listitem: 'dòng', row: 'dòng', img: 'ảnh', clickable: 'chỗ' };
  const act = (P, text, at) => { text = text.replace(/(^| )([a-z]+) "([^"]*)"/g, (m, a, r, n) => (VI[r] ? `${a}${VI[r]} “${n}”` : m)); P.log.push({ t: Date.now(), text }); if (P.log.length > 200) P.log.splice(0, 100); push(P, 'act', { ...st(P), text, at }); };

  async function make(key) {
    for (const [k, P] of PS) if (P.win.isDestroyed()) PS.delete(k);
    if (PS.size >= 4) close([...PS.values()].filter((p) => !p.busy).sort((a, b) => a.used - b.used)[0]);
    const win = new BrowserWindow({ show: false, frame: false, skipTaskbar: true, width: 1280, height: 800, title: 'Claude GUI preview', webPreferences: { offscreen: true, partition: 'persist:preview', sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
    const wc = win.webContents, P = { key, win, wc, vw: 1280, vh: 800, log: [], con: [], net: new Map(), notes: [], dlg: null, lastNet: 0, fly: new Set(), used: Date.now(), busy: 0, q: Promise.resolve() };
    PS.set(key, P);
    wire(wc.session);
    wc.setAudioMuted(true);
    wc.setFrameRate(watch.has(key) ? 10 : 1);
    wc.on('paint', (_e, _r, img) => { if (!watch.has(key) || !img || img.isEmpty() || wc.getURL() === 'about:blank') return; const jpg = img.toJPEG(62); giu(P, jpg); push(P, 'frame', { jpg }); });
    const guard = (e, u) => { const url = u || e.url, why = bad(url); if (why && url !== 'about:blank') { e.preventDefault(); P.notes.push(`Navigation to ${cut(url, 160)} was blocked: ${why}`); } else if (asStatic(url) !== url) { e.preventDefault(); setTimeout(() => { if (!win.isDestroyed()) wc.loadURL(asStatic(url)).catch(() => {}); }, 0); } };
    wc.on('will-navigate', guard); wc.on('will-redirect', (e, u, _i, main) => { if (e.isMainFrame !== undefined ? e.isMainFrame : main) guard(e, u); });
    wc.setWindowOpenHandler(({ url }) => { const why = bad(url); if (why) P.notes.push(`New window ${cut(url, 160)} was blocked: ${why}`); else { P.notes.push(`The page opened a new window; it was loaded in the same page: ${cut(url, 160)}`); setTimeout(() => { if (!win.isDestroyed()) wc.loadURL(asStatic(url)).catch(() => {}); }, 0); } return { action: 'deny' }; });
    wc.on('did-navigate', (_e, u) => { if (u !== 'about:blank' && bad(u)) { P.notes.push(`Left ${cut(u, 120)}: not allowed`); wc.loadURL('about:blank').catch(() => {}); } push(P, 'state', st(P)); });
    wc.on('did-navigate-in-page', () => push(P, 'state', st(P)));
    wc.on('page-title-updated', () => push(P, 'state', st(P)));
    wc.on('render-process-gone', (_e, d) => { P.notes.push('The page crashed: ' + d.reason); P.dead = true; });
    win.on('closed', () => { if (PS.get(key) === P) PS.delete(key); send('pv:ev', { key, type: 'closed' }); });
    await wc.loadURL('about:blank');
    const d = wc.debugger; d.attach('1.3');
    d.on('message', (_e, m, p) => onCdp(P, m, p));
    for (const m of ['Page.enable', 'Runtime.enable', 'Network.enable', 'Log.enable']) await cdp(P, m);
    await cdp(P, 'Emulation.setFocusEmulationEnabled', { enabled: true });
    return P;
  }
  const cdp = (P, m, p, ms = 15000) => { let t; return Promise.race([P.wc.debugger.sendCommand(m, p || {}), new Promise((_, r) => { t = setTimeout(() => r(new Error(m + ' timed out')), ms); })]).finally(() => clearTimeout(t)); };
  const val = (a) => (a.value !== undefined ? (typeof a.value === 'object' ? JSON.stringify(a.value) : String(a.value)) : a.description || a.type);
  function con(P, lv, text, where) {
    if (/Electron Security Warning/.test(text)) return;
    const last = P.con[P.con.length - 1];
    if (last && last.lv === lv && last.text === text) { last.n++; last.t = Date.now(); return; }
    P.con.push({ t: Date.now(), lv, text: String(text).slice(0, 1500), where: where || '', n: 1 });
    if (P.con.length > 300) P.con.splice(0, 100);
  }
  function onCdp(P, m, p) {
    if (m === 'Runtime.consoleAPICalled') { const f = p.stackTrace && p.stackTrace.callFrames[0]; con(P, p.type === 'warning' ? 'warn' : p.type, p.args.map(val).join(' '), f ? `${f.url.split('/').pop()}:${f.lineNumber + 1}` : ''); }
    else if (m === 'Runtime.exceptionThrown') { const x = p.exceptionDetails; con(P, 'error', 'Uncaught ' + ((x.exception && (x.exception.description || val(x.exception))) || x.text), x.url ? `${x.url.split('/').pop()}:${x.lineNumber + 1}` : ''); }
    else if (m === 'Log.entryAdded') { const e = p.entry; if (e.level === 'error' || e.level === 'warning') con(P, e.level === 'warning' ? 'warn' : 'error', e.text, e.url || ''); }
    else if (m === 'Page.javascriptDialogOpening') {
      const yes = p.type === 'alert' || p.type === 'beforeunload' || P.dlg === 'accept';
      P.notes.push(`${p.type}(${JSON.stringify(cut(p.message, 200))}) appeared and was ${yes ? 'accepted' : 'dismissed (add "dialog":"accept" to that action to accept it)'}`);
      cdp(P, 'Page.handleJavaScriptDialog', { accept: yes }).catch((e) => P.notes.push('Could not answer the dialog: ' + e.message));
    } else if (m === 'Network.requestWillBeSent') {
      if (/^(data|blob):/.test(p.request.url)) return;
      P.net.set(p.requestId, { id: p.requestId, m: p.request.method, url: p.request.url, type: p.type, t: Date.now(), post: p.request.postData }); P.fly.add(p.requestId); P.lastNet = Date.now();
      if (P.net.size > 250) for (const k of [...P.net.keys()].slice(0, 100)) P.net.delete(k);
    } else if (m === 'Network.responseReceived') { const r = P.net.get(p.requestId); if (r) { r.st = p.response.status; r.mime = p.response.mimeType; } if (p.type === 'EventSource' || p.type === 'WebSocket') P.fly.delete(p.requestId); }
    else if (m === 'Network.loadingFinished' || m === 'Network.loadingFailed') { const r = P.net.get(p.requestId); if (r) { r.ms = Date.now() - r.t; if (p.errorText) r.err = p.errorText; } P.fly.delete(p.requestId); P.lastNet = Date.now(); }
  }
  const run = async (P, code) => { await P.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: PAGE }]); return P.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]); };
  const W = (P, fn, ...a) => run(P, `window.__cgpv.${fn}(${a.map((x) => JSON.stringify(x === undefined ? null : x)).join(',')})`);
  // chờ trang yên: tải xong, mạng lặng (bỏ qua kết nối giữ lâu), tối đa max ms
  async function settle(P, max = 5000) {
    const t0 = Date.now(); await sleep(80);
    while (Date.now() - t0 < max && !P.win.isDestroyed()) { if (!P.wc.isLoadingMainFrame() && (!P.fly.size || Date.now() - P.lastNet > 700)) { await sleep(60); if (!P.wc.isLoadingMainFrame()) break; } await sleep(50); }
  }
  async function size(P, w, h, mobile) {
    P.vw = Math.max(240, Math.min(2560, Math.round(+w) || P.vw)); P.vh = Math.max(240, Math.min(2000, Math.round(+h) || P.vh));
    P.win.setContentSize(P.vw, P.vh);
    await cdp(P, 'Emulation.setDeviceMetricsOverride', { width: P.vw, height: P.vh, deviceScaleFactor: 1, mobile: !!mobile });
    await cdp(P, 'Emulation.setTouchEmulationEnabled', { enabled: !!mobile });
  }
  const theme = (P, t) => cdp(P, 'Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: t === 'dark' || t === 'light' ? t : '' }] });
  async function mouse(P, type, x, y, o = {}) { await cdp(P, 'Input.dispatchMouseEvent', { type, x, y, ...o }); }
  async function click(P, x, y, { button = 'left', n = 1 } = {}) {
    const b = { left: 1, right: 2, middle: 4 }[button] || 1;
    await mouse(P, 'mouseMoved', x, y);
    for (let i = 1; i <= n; i++) { await mouse(P, 'mousePressed', x, y, { button, buttons: b, clickCount: i }); await mouse(P, 'mouseReleased', x, y, { button, buttons: 0, clickCount: i }); }
  }
  async function press(P, s) {
    const k = parseKey(s); if (!k) throw new Error('Unknown key ' + s);
    const o = { modifiers: k.mod, key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
    await cdp(P, 'Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...o, ...(k.text ? { text: k.text } : {}) });
    await cdp(P, 'Input.dispatchKeyEvent', { type: 'keyUp', ...o });
  }
  const T = (a) => ({ ref: a.ref || undefined, selector: a.selector || undefined, text: a.do === 'type' || a.do === 'select' ? a.label || undefined : a.text || undefined });
  const SETV = /^(date|time|datetime-local|month|week|color|range)$/;
  async function one(P, a) {
    const need = async () => { if (a.x != null && a.y != null) return { x: +a.x, y: +a.y, desc: `(${Math.round(a.x)}, ${Math.round(a.y)})`, tag: '', type: '' }; const o = T(a); if (!o.ref && !o.selector && !o.text) throw new Error(`"${a.do}" needs ref, selector, ${a.do === 'type' || a.do === 'select' ? 'label' : 'text'} or x/y`); const r = await W(P, 'at', o); if (r.error) throw new Error(r.error); return r; };
    P.dlg = a.dialog || null;
    switch (a.do) {
      case 'click': case 'double_click': case 'right_click': {
        const r = await need();
        if (r.disabled) throw new Error(`${r.desc} is disabled`);
        if (r.cover) throw new Error(`${r.desc} is covered by ${r.cover}, so a user could not click it`);
        act(P, `${a.do === 'click' ? 'Bấm' : a.do === 'double_click' ? 'Bấm đúp' : 'Bấm chuột phải'} ${r.desc}`, [r.x, r.y]);
        await click(P, r.x, r.y, { button: a.do === 'right_click' ? 'right' : 'left', n: a.do === 'double_click' ? 2 : 1 });
        return `clicked ${r.desc}`;
      }
      case 'hover': { const r = await need(); act(P, `Rê chuột tới ${r.desc}`, [r.x, r.y]); await mouse(P, 'mouseMoved', r.x, r.y); return `hovering ${r.desc}`; }
      case 'type': {
        const v = String(a.text == null ? '' : a.text);
        if (a.ref || a.selector || a.label || a.x != null) {
          const r = await need(), o = T(a);
          if (r.disabled) throw new Error(`${r.desc} is disabled`);
          act(P, `Gõ ${r.type === 'password' ? 'mật khẩu' : '“' + cut(v, 50) + '”'} vào ${r.desc}`, [r.x, r.y]);
          if (r.type === 'file') throw new Error('File inputs cannot be filled from here');
          if (r.tag === 'input' && SETV.test(r.type)) { const s = await W(P, 'set', o, v); return `${r.desc} = ${JSON.stringify(s.v)}`; }
          if (r.cover) throw new Error(`${r.desc} is covered by ${r.cover}`);
          await click(P, r.x, r.y);
          if (a.append !== true && (o.ref || o.selector || o.text)) await W(P, 'sel', o);
          if (v) await cdp(P, 'Input.insertText', { text: v }); else await press(P, 'Delete');
          if (a.enter) { await press(P, 'Enter'); return `typed into ${r.desc} and pressed Enter`; }
          return `${r.desc} = ${JSON.stringify(o.ref || o.selector || o.text ? await W(P, 'val', o) : v)}`;
        }
        act(P, `Gõ “${cut(v, 50)}”`); await cdp(P, 'Input.insertText', { text: v }); if (a.enter) await press(P, 'Enter');
        return 'typed into the focused element';
      }
      case 'press': act(P, `Nhấn ${a.key || a.text}`); await press(P, a.key || a.text); return `pressed ${a.key || a.text}`;
      case 'select': { const r = await W(P, 'opt', T(a), a.value != null ? a.value : a.text); if (r.error) throw new Error(r.error); act(P, `Chọn “${cut(r.v, 50)}” ở ${r.desc}`); return `${r.desc} = ${JSON.stringify(r.v)}`; }
      case 'scroll': {
        if (a.ref || a.selector || a.text) { const r = await need(); act(P, `Cuộn tới ${r.desc}`, [r.x, r.y]); return `scrolled to ${r.desc}`; }
        const dy = +a.dy || 600; act(P, dy > 0 ? 'Cuộn xuống' : 'Cuộn lên'); await mouse(P, 'mouseWheel', a.x != null ? +a.x : P.vw / 2, a.y != null ? +a.y : P.vh / 2, { deltaX: +a.dx || 0, deltaY: dy }); await sleep(250); return `scrolled by ${dy}`;
      }
      case 'drag': {
        const r = await need(), to = a.to_x != null ? { x: +a.to_x, y: +a.to_y, desc: `(${a.to_x}, ${a.to_y})` } : await W(P, 'at', { ref: a.to });
        if (to.error) throw new Error(to.error);
        act(P, `Kéo ${r.desc} tới ${to.desc}`, [r.x, r.y]);
        await mouse(P, 'mouseMoved', r.x, r.y); await mouse(P, 'mousePressed', r.x, r.y, { button: 'left', buttons: 1, clickCount: 1 });
        for (let i = 1; i <= 8; i++) { await mouse(P, 'mouseMoved', r.x + (to.x - r.x) * i / 8, r.y + (to.y - r.y) * i / 8, { button: 'left', buttons: 1 }); await sleep(16); }
        await mouse(P, 'mouseReleased', to.x, to.y, { button: 'left', buttons: 0, clickCount: 1 });
        return `dragged ${r.desc} to ${to.desc}`;
      }
      case 'wait': {
        const o = { selector: a.selector || undefined, text: a.text || undefined, ref: a.ref || undefined };
        if (!o.selector && !o.text && !o.ref) { await sleep(Math.min(20000, Math.max(0, +a.ms || 1000))); return 'waited'; }
        const till = Date.now() + Math.min(30000, +a.ms || 10000);
        for (;;) { const has = await W(P, 'has', o); if (has !== !!a.gone) return `${a.gone ? 'gone' : 'appeared'}: ${o.selector || o.text || o.ref}`; if (HALT.has(P.key)) throw new Error('stopped by the user'); if (Date.now() > till) throw new Error(`timed out waiting for ${o.selector || o.text || o.ref}${a.gone ? ' to go away' : ''}`); await sleep(150); }
      }
      case 'back': case 'forward': { const H = P.wc.navigationHistory; if (a.do === 'back' ? !H.canGoBack() : !H.canGoForward()) throw new Error('no page to go ' + a.do); act(P, a.do === 'back' ? 'Quay lại trang trước' : 'Tới trang sau'); a.do === 'back' ? H.goBack() : H.goForward(); return 'went ' + a.do; }
      case 'reload': act(P, 'Tải lại trang'); P.wc.reloadIgnoringCache(); return 'reloaded';
      case 'resize': await size(P, a.width, a.height, a.mobile); if (a.theme) await theme(P, a.theme); act(P, `Đổi khung ${P.vw}×${P.vh}${a.mobile ? ' (điện thoại)' : ''}${a.theme ? ' · ' + a.theme : ''}`); push(P, 'state', st(P)); return `viewport ${P.vw}x${P.vh}`;
      case 'eval': {
        act(P, 'Chạy JS: ' + cut(a.js || a.text, 70));
        const r = await cdp(P, 'Runtime.evaluate', { expression: String(a.js || a.text || ''), awaitPromise: true, returnByValue: true, userGesture: true, replMode: true, timeout: 8000 });
        if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
        const v = r.result; return 'result: ' + String(v.value !== undefined ? JSON.stringify(v.value) : v.description || v.type).slice(0, 6000);
      }
      default: throw new Error(`Unknown action "${a.do}"`);
    }
  }
  async function shot(P, a = {}) {
    let clip, beyond = false;
    if (a.selector || a.ref) { const b = await W(P, 'box', { selector: a.selector || undefined, ref: a.ref || undefined }); if (!b || !b.width || !b.height) throw new Error('Nothing to capture for ' + (a.selector || a.ref)); clip = { ...b, scale: Math.min(1, 1500 / Math.max(b.width, b.height)) }; beyond = true; }
    else if (a.full_page) { const m = await cdp(P, 'Page.getLayoutMetrics'), s = m.cssContentSize || m.contentSize, hh = Math.min(s.height, 8000); clip = { x: 0, y: 0, width: s.width, height: hh, scale: Math.min(1, 1500 / Math.max(s.width, hh)) }; beyond = true; }
    P.wc.invalidate();
    const r = await cdp(P, 'Page.captureScreenshot', { format: 'jpeg', quality: 80, ...(clip ? { clip } : {}), captureBeyondViewport: beyond });
    return { type: 'image', data: r.data, mimeType: 'image/jpeg' };
  }
  // những gì xảy ra từ lần trước mà Claude cần biết
  function news(P, from) {
    const e = P.con.filter((x) => x.t >= from && x.lv === 'error'), out = P.notes.splice(0).slice(0, 8);
    if (e.length) out.push(`New console errors:\n${e.slice(-6).map((x) => `  ${cut(x.text, 300)}${x.where ? ' (' + cut(x.where, 80) + ')' : ''}${x.n > 1 ? ' x' + x.n : ''}`).join('\n')}`);
    return out.length ? '\n' + out.join('\n') : '';
  }
  const head = (P) => `${P.wc.getURL()} — ${JSON.stringify(P.wc.getTitle())} — viewport ${P.vw}x${P.vh}`;
  async function readText(P, a = {}) {
    if (a.what === 'console') { const c = P.con.slice(-60); return c.length ? c.map((x) => `[${x.lv}] ${x.text}${x.where ? ' (' + x.where + ')' : ''}${x.n > 1 ? ' x' + x.n : ''}`).join('\n').slice(0, 16000) : 'The console is empty.'; }
    if (a.what === 'network') {
      const l = [...P.net.values()].filter((r) => !a.match || r.url.includes(a.match));
      if (!l.length) return a.match ? `No request matches "${a.match}".` : 'No requests yet.';
      let s = l.slice(-50).map((r) => `${r.m} ${r.st || (r.err ? 'FAILED ' + r.err : '…')} ${cut(r.url, 200)}${r.ms != null ? ` ${r.ms}ms` : ''}`).join('\n');
      if (a.match) for (const r of l.slice(-2)) { const b = await cdp(P, 'Network.getResponseBody', { requestId: r.id }).catch(() => null); s += `\n\n--- ${r.m} ${cut(r.url, 160)}${r.post ? '\nrequest body: ' + String(r.post).slice(0, 1500) : ''}\nresponse body: ${b ? (b.base64Encoded ? '(binary)' : b.body.slice(0, 4000)) : '(not available)'}`; }
      return s;
    }
    const r = await W(P, 'read', a.selector || a.ref || '');
    if (r.error) throw new Error(r.error);
    return `${head(P)}${r.h > r.vh + 4 ? `, page height ${r.h}, scrolled to ${r.y}` : ''}\n${r.text || '(nothing visible)'}${r.cut ? '\n… cut here. Pass selector (or a ref) to read one part.' : ''}`;
  }

  async function open(key, a) {
    let url;
    a = { ...a, path: a.path || a.file || a.file_path, url: a.url || a.uri }; // Claude có khi gọi trước khi đọc mô tả tham số
    if (a.path) {
      const dirs = dirsOf(key), f = path.resolve(dirs[0] || home, String(a.path));
      const d = dirs.filter((x) => path.resolve(x) !== path.parse(path.resolve(x)).root && path.resolve(x).toLowerCase() !== path.resolve(home).toLowerCase()).find((x) => inside(f, x));
      if (!d) throw new Error('That file is outside the session folder, so it cannot be opened here.');
      if (!require('fs').existsSync(f)) throw new Error('No such file: ' + f);
      url = await previewUrl(f, d);
      const root = url.split('/').slice(0, 4).join('/') + '/';
      if (mayRun(f, dirs[0])) statics.delete(root); else statics.add(root);
    } else if (a.url) url = normUrl(a.url); else throw new Error('Pass url or path');
    url = asStatic(url);
    const why = bad(url); if (why) throw new Error(`Cannot open ${cut(url, 160)}: ${why}.`);
    let P = PS.get(key); if (P && (P.dead || P.win.isDestroyed())) { close(P); P = null; }
    const first = !P; if (!P) P = await make(key);
    P.used = Date.now();
    if (a.width || a.height || a.mobile) await size(P, a.width || (a.mobile ? 390 : P.vw), a.height || (a.mobile ? 844 : P.vh), a.mobile);
    if (a.theme) await theme(P, a.theme);
    P.con = []; P.net.clear(); P.fly.clear();
    act(P, 'Mở ' + cut(a.path || url, 90)); if (first) push(P, 'open', st(P));
    const e = await P.wc.loadURL(url).then(() => '', (x) => (/ERR_ABORTED/.test(x.message) ? '' : x.message));
    if (e) { P.notes.length = 0; throw new Error(`Could not load ${cut(url, 160)}: ${e.replace(/ loading .*/, '')}. Is the server running?`); }
    if (/[?&]cg-static=1/.test(url)) P.notes.push('Scripts on this page are off: the user\'s preview setting asks before running pages from this folder. To allow it, the user can open this file in Preview and trust the folder from the bar at the top.');
    await settle(P, 8000); push(P, 'state', st(P));
    return P;
  }
  async function call(key, name, a) {
    if (HALT.has(key)) throw new Error('The user pressed Stop on the page you were controlling. Do not use the preview tools again in this session until the user says so; tell them what you still wanted to check.');
    if (name === 'preview_open') { const P = await open(key, a); const s = (await readText(P)) + news(P, 0); return a.screenshot ? { content: [{ type: 'text', text: s }, await shot(P)] } : s; }
    const P = PS.get(key);
    if (!P || P.dead || P.win.isDestroyed()) throw new Error('No page is open in this session. Call preview_open first.');
    P.used = Date.now();
    if (name === 'preview_read') return (await readText(P, a)) + news(P, Date.now());
    if (name === 'preview_screenshot') { act(P, 'Chụp màn hình'); const im = await shot(P, a); return { content: [im, { type: 'text', text: head(P) + news(P, Date.now()) }] }; }
    const list = (Array.isArray(a.actions) ? a.actions : a.do ? [a] : []).slice(0, 30);
    if (!list.length) throw new Error('actions is empty');
    const from = Date.now(), done = []; let fail = '';
    for (const [i, x] of list.entries()) {
      if (HALT.has(key)) { fail = 'The user pressed Stop.'; break; }
      try { done.push(`${i + 1}. ${await one(P, x || {})}`); await settle(P); } catch (e) { fail = `${i + 1}. ${x && x.do} FAILED: ${e.message}`; break; }
      if (P.win.isDestroyed()) { fail = 'The page was closed.'; break; }
      if (P.dead) { fail = 'The page crashed.'; break; }
    }
    let s = done.join('\n') + (fail ? (done.length ? '\n' : '') + fail + (list.length > done.length + 1 ? '\nThe remaining actions were not run.' : '') : '');
    if (P.win.isDestroyed()) return { error: s };
    s += `\nNow at ${head(P)}` + news(P, from);
    push(P, 'state', st(P));
    if (a.then === 'read' && !P.dead) s += '\n\n' + await readText(P);
    if (a.then === 'screenshot' && !P.dead) return { content: [{ type: 'text', text: s }, await shot(P)], isError: !!fail };
    return fail ? { error: s } : s;
  }
  function close(P) { if (!P) return; const c = CUOI.get(P.key); if (c && !P.win.isDestroyed()) c.st = st(P); PS.delete(P.key); if (!P.win.isDestroyed()) P.win.destroy(); }
  // trang để không 15 phút thì đóng cho nhẹ máy
  const idle = setInterval(() => { for (const P of [...PS.values()]) if (!P.busy && Date.now() - P.used > 15 * 60e3) close(P); }, 60e3);
  if (idle.unref) idle.unref();
  return {
    mayRun, // cài đặt "Tải nội dung web" có cho tệp này chạy script không
    // mỗi session làm tuần tự: hai lời gọi cùng lúc không giẫm nhau
    call(key, name, a) {
      const prev = QS.get(key) || Promise.resolve();
      const p = prev.then(async () => { const P0 = PS.get(key); if (P0) P0.busy++; try { return await call(key, name, a || {}); } catch (e) { const P = PS.get(key); return { error: e.message + (P && !P.win.isDestroyed() ? news(P, Date.now() - 1500) : '') }; } finally { if (P0) P0.busy--; const P1 = PS.get(key); if (P1 && name !== 'preview_read') layHinh(P1).catch(() => {}); } });
      QS.set(key, p.catch(() => {}));
      return p;
    },
    watch(key, on) { const P = PS.get(key); if (on) watch.add(key); else watch.delete(key); if (P && !P.win.isDestroyed()) { P.wc.setFrameRate(on ? 10 : 1); if (on) layHinh(P).catch(() => {}); } return on ? xem(key) : null; },
    halt(key, on) { if (on) HALT.add(key); else HALT.delete(key); const P = PS.get(key); if (P) { if (on && !P.win.isDestroyed()) P.wc.stop(); push(P, 'state', st(P)); } return true; },
    state: xem,
    // điện thoại xem: không giữ truyền hình liên tục, mỗi lần hỏi chụp một hình (thưa nhất 0,9 giây một lần)
    async chup(key) { const P = PS.get(key); if (P && !P.win.isDestroyed() && Date.now() - (P.hinh || 0) > 900) await layHinh(P).catch(() => {}); return xem(key); },
    close: (key) => { HALT.delete(key); QS.delete(key); close(PS.get(key)); CUOI.delete(key); },
    closeAll: () => { for (const P of [...PS.values()]) close(P); },
  };
};
const QS = new Map();
module.exports.checkUrl = checkUrl;
module.exports.normUrl = normUrl;
module.exports.parseKey = parseKey;
module.exports.PAGE = PAGE;
