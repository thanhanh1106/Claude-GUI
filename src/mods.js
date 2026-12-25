'use strict';
// Ổ cắm mod — phần giao diện. App gắn vào CLI như một "bề mặt desktop" (ui_attach) rồi vẽ những gì mod đưa ra:
// dòng trạng thái dưới ô nhập, dải trên ô nhập, bảng bên phải, và theme do mod đặt.
// Mod chạy trong CLI, không chạy trong app: app chỉ nhận cây thành phần (Box, Text, Button…) và tự dựng DOM theo danh sách cho phép.
// Giao thức này CLI ghi là nội bộ, có thể đổi: CLI từ chối thì app bỏ qua, phiên vẫn chạy bình thường.
(() => {
  const api = window.api, CG = window.CG;
  const { $, h, icon, svg, toast } = CG;
  const S = () => CG.S, CID = 'claude-gui', SF = 'desktop';
  const on = () => !!(S().settings && S().settings.modSocket);
  const view = () => ({ columns: Math.max(40, Math.round(($('#chat-col') ? $('#chat-col').clientWidth : 900) / 8)), rows: Math.max(12, Math.round(innerHeight / 20)) });

  // ---------- Nói chuyện với CLI ----------
  let seq = 0; const waits = new Map();
  function req(c, request, ms = 12000) {
    return new Promise((ok) => {
      const id = 'mod-' + ++seq, t = setTimeout(() => { waits.delete(id); ok(null); }, ms);
      waits.set(id, (r) => { clearTimeout(t); ok(r.subtype === 'success' ? r.response || {} : { error: r.error || 'lỗi' }); });
      Promise.resolve(api.write(c.key, { type: 'control_request', request_id: id, request: { client_id: CID, surface: SF, ...request } })).then((w) => { if (w === false && waits.has(id)) { waits.delete(id); clearTimeout(t); ok(null); } });
    });
  }
  // app.js chuyển phản hồi có mã "mod-…" vào đây; trả true nếu đã nhận
  function onResponse(c, r) { const id = String((r && r.request_id) || ''); if (!id.startsWith('mod-')) return false; const f = waits.get(id); if (f) { waits.delete(id); f(r); } return true; }
  const usable = (c) => c && !c.rs && !c.nb && !c.btw && !(c.spawnOpts && c.spawnOpts.lean);
  const fresh = () => ({ on: false, status: new Map(), above: null, panes: [], shown: null, pane: null, hide: false, theme: null });
  async function attach(c) {
    if (!on() || !usable(c)) return;
    const m = (c.mod = { ...fresh(), ...(c.mod ? { hide: c.mod.hide, status: c.mod.status, panes: c.mod.panes, shown: c.mod.shown } : {}) });
    const r = await req(c, { subtype: 'ui_attach', viewport: view(), draws: ['Input', 'Progress', 'Select', 'Theme'], answers: [] });
    if (c.mod !== m) return;
    if (!r || r.error) { m.err = (r && r.error) || 'CLI không trả lời'; draw(); return; }
    m.on = true; ask(c, 'above'); ask(c, 'pane'); ask(c, 'theme');
  }
  async function detach(c) { const m = c.mod; if (!m) return; if (m.on) await req(c, { subtype: 'ui_detach' }, 3000); if (c.mod === m) c.mod = { ...fresh(), hide: m.hide, status: m.status, panes: m.panes, shown: m.shown }; draw(); }
  function onExit(c) { if (c.mod) { c.mod = null; draw(); } }

  // Xin vẽ lại một chỗ; gộp các lần xin dồn dập, cửa sổ ẩn hoặc phiên không xem thì để dành
  function ask(c, what) { const m = c.mod; if (!m || !m.on) return; m.want = m.want || new Set(); m.want.add(what); if (!m.t) m.t = setTimeout(() => pump(c, m), Math.max(0, 90 - (Date.now() - (m.last || 0)))); }
  async function pump(c, m) {
    if (c.mod !== m) return;
    if (document.hidden || c !== S().active) { m.t = 0; return; }
    const w = [...m.want]; m.want.clear();
    for (const k of w) {
      if (k === 'above') { const r = await req(c, { subtype: 'ui_render', component: 'AbovePrompt', instance_id: 'above', props: {}, viewport: view() }); m.above = real(r) ? r.tree : null; }
      else if (k === 'pane') { const id = m.shown; if (!id) { m.pane = null; continue; } const r = await req(c, { subtype: 'ui_render', component: 'Pane', instance_id: id, props: {}, viewport: { columns: 42, rows: view().rows } }); if (m.shown === id) m.pane = real(r) ? { id, tree: r.tree } : null; }
      else if (k === 'theme') await grabTheme(c, m);
    }
    m.last = Date.now(); m.t = 0; if (c.mod === m) { draw(); if (m.want.size) ask(c, [...m.want][0]); }
  }
  const real = (r) => !!(r && r.tree && r.tree.type !== 'engine');

  function onSystem(c, m) {
    if (!/^ui_/.test(m.subtype)) return false;
    if (!usable(c)) return true; // ổ cắm đang tắt vẫn ghi nhớ để bật lên là có ngay
    const x = c.mod || (c.mod = fresh());
    if (m.subtype === 'ui_status') { if (m.text == null || /^no attached desktop or mobile client/.test(m.text)) x.status.delete(m.plugin); else x.status.set(String(m.plugin), String(m.text).slice(0, 300)); draw(); }
    else if (m.subtype === 'ui_panes') { x.panes = (m.panes || []).slice(0, 12).map((p) => ({ id: String(p.id), title: String(p.title || p.id).slice(0, 60), plugin: String(p.plugin || '') })); const was = x.shown; x.shown = m.shown_id || null; if (x.shown !== was) { x.pane = null; if (m.focus_requested_id) x.hide = false; } ask(c, 'pane'); draw(); }
    else if (m.subtype === 'ui_invalidate') for (const i of m.instances || []) { if (i.surface !== SF) continue; if (i.component === 'AbovePrompt') ask(c, 'above'); else if (i.component === 'Pane' && i.instance_id === x.shown) ask(c, 'pane'); else if (i.component === 'Theme') ask(c, 'theme'); }
    return true;
  }

  // ---------- Dựng cây thành phần thành DOM ----------
  const NAMES = { success: '--ok', error: '--err', danger: '--err', warning: '--warn', claude: '--accent', suggestion: '--accent', permission: '--accent', promptBorder: '--border-strong', userMessageBackground: '--user-bg', subtle: '--faint', inactive: '--muted', text: '--text', background: '--bg',
    'surface-0': '--bg', 'surface-1': '--surface', 'surface-2': '--surface-2', 'surface-3': '--active', 'text-primary': '--text', 'text-secondary': '--text-2', 'text-muted': '--muted', 'text-disabled': '--faint', 'fill-primary': '--text', 'on-primary': '--bg', border: '--border', 'border-strong': '--border-strong', 'border-stronger': '--muted', 'fill-accent': '--accent', 'text-accent': '--accent', 'bg-accent': '--accent-soft', 'on-accent': '--on-accent' };
  function color(v) {
    if (typeof v !== 'string') return '';
    if (NAMES[v]) return `var(${NAMES[v]})`;
    if (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/a-z]+\)|transparent)$/i.test(v)) return v;
    const k = v.toLowerCase(), g = /bg|background/.test(k) ? '-bg' : '';
    if (/success|green|added/.test(k)) return g ? 'var(--add-bg)' : 'var(--ok)';
    if (/danger|error|red|removed/.test(k)) return g ? 'var(--del-bg)' : 'var(--err)';
    if (/warn|yellow|orange/.test(k)) return 'var(--warn)';
    if (/blue|cyan|info/.test(k)) return 'var(--blue)';
    if (/accent|claude|pro|purple|magenta/.test(k)) return g ? 'var(--accent-soft)' : 'var(--accent)';
    return '';
  }
  const SP = { xs: 4, sm: 8, md: 12, lg: 18, xl: 26 };
  const space = (v) => (typeof v === 'number' && isFinite(v) ? Math.max(-40, Math.min(80, v * 8)) + 'px' : SP[v] ? SP[v] + 'px' : '');
  const size = (v, unit) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(4000, v * unit)) + 'px' : /^\d{1,3}(\.\d+)?%$/.test(v || '') ? v : '');
  const pick1 = (v, L) => (L.includes(v) ? v : '');
  const FLEX = ['flex-start', 'center', 'flex-end', 'stretch', 'auto', 'space-between', 'space-around', 'space-evenly'];
  function boxStyle(p, st) {
    st.display = p.display === 'none' ? 'none' : 'flex'; st.flexDirection = pick1(p.flexDirection, ['row', 'column', 'row-reverse', 'column-reverse']) || 'row';
    for (const k of ['alignItems', 'alignSelf', 'justifyContent']) if (p[k]) st[k] = pick1(p[k], FLEX);
    if (p.flexWrap) st.flexWrap = pick1(p.flexWrap, ['nowrap', 'wrap', 'wrap-reverse']);
    for (const k of ['flexGrow', 'flexShrink']) if (typeof p[k] === 'number') st[k] = String(Math.max(0, Math.min(20, p[k])));
    for (const k of ['gap', 'columnGap', 'rowGap']) if (p[k] != null) st[k] = space(p[k]);
    for (const b of ['margin', 'padding']) { if (p[b] != null) st[b] = space(p[b]); for (const [s, L] of [['X', ['Left', 'Right']], ['Y', ['Top', 'Bottom']]]) if (p[b + s] != null) L.forEach((q) => { st[b + q] = space(p[b + s]); }); for (const q of ['Top', 'Bottom', 'Left', 'Right']) if (p[b + q] != null) st[b + q] = space(p[b + q]); }
    for (const [k, u] of [['width', 8], ['minWidth', 8], ['height', 20], ['minHeight', 20]]) if (p[k] != null) st[k] = size(p[k], u);
    if (p.position === 'absolute') { st.position = 'absolute'; for (const [k, u] of [['top', 20], ['bottom', 20], ['left', 8], ['right', 8]]) if (typeof p[k] === 'number') st[k] = Math.max(-2000, Math.min(4000, p[k] * u)) + 'px'; } else if (p.position === 'relative') st.position = 'relative';
    if (p.backgroundColor) { st.backgroundColor = color(p.backgroundColor); if (typeof p.height === 'number' && p.height < 1) st.borderRadius = '99px'; }
    if (p.borderStyle) { st.border = '1px ' + (/dash/i.test(p.borderStyle) ? 'dashed' : 'solid') + ' ' + (color(p.borderColor) || 'var(--border-strong)'); st.borderRadius = /round/i.test(p.borderStyle) ? '10px' : '5px'; }
  }
  const FS = { caption: '11.5px', footnote: '12px', body: '13.5px', heading: '15px', title: '18px' };
  // Dựng DOM từ cây; C = { conv, comp, inst, n } — n đếm số nút để cây quá lớn không treo app
  function build(nd, C, depth = 0) {
    if (nd == null || nd === false || nd === true) return null;
    if (typeof nd === 'string' || typeof nd === 'number') return document.createTextNode(String(nd).slice(0, 20000));
    if (Array.isArray(nd)) { const f = document.createDocumentFragment(); nd.forEach((x) => { const e = build(x, C, depth + 1); if (e) f.append(e); }); return f; }
    if (typeof nd !== 'object' || depth > 40 || ++C.n > 3000) return null;
    const p = nd.props || {}, kids = (e) => { for (const x of [].concat(nd.children || [])) { const k = build(x, C, depth + 1); if (k) e.append(k); } return e; };
    const t = String(nd.type || ''), press = nd.press && Number.isInteger(nd.press.handle) ? nd.press : null;
    if (t === 'Text') {
      const e = h('span', { class: 'mt' + (p.dimColor ? ' dim' : '') }), st = e.style, tr = /truncate|clip|end|middle/.test(p.wrap || '');
      if (p.color) st.color = color(p.color); if (p.backgroundColor) st.backgroundColor = color(p.backgroundColor); if (FS[p.size]) st.fontSize = FS[p.size];
      const w = { regular: 400, medium: 500, semibold: 600, bold: 700 }[p.weight] || (p.bold ? 700 : 0); if (w) st.fontWeight = w; if (p.italic) st.fontStyle = 'italic';
      const deco = [p.underline && 'underline', p.strikethrough && 'line-through'].filter(Boolean).join(' '); if (deco) st.textDecoration = deco; if (p.mono) e.classList.add('mono'); if (p.tabular) st.fontVariantNumeric = 'tabular-nums';
      if (p.inverse) { st.backgroundColor = p.color ? color(p.color) : 'var(--text)'; st.color = 'var(--bg)'; } if (tr) e.classList.add('cut');
      return kids(e);
    }
    if (t === 'Button') {
      const e = h('button', { class: p.plain ? 'mb plain' : 'btn sm' + (p.variant === 'primary' ? ' primary' : ''), type: 'button', 'data-k': p.key || '' }); if (p.dimColor) e.classList.add('dim');
      kids(e); if (!e.textContent.trim() && !e.querySelector('img')) e.textContent = String(p.label || p.key || 'Bấm').slice(0, 200); else if (p.label) e.title = String(p.label).slice(0, 200);
      e.onclick = () => press && act(C, 'ui_press', press, { ...(p.key ? { key: String(p.key) } : {}) }); return e;
    }
    if (t === 'Input') {
      const multi = +p.rows > 1, i = h(multi ? 'textarea' : 'input', { class: 'text-input', placeholder: p.placeholder || '', spellcheck: 'false', 'data-k': 'i:' + (p.key || ''), ...(multi ? { rows: Math.min(12, +p.rows) } : { type: 'text' }), maxlength: 16000 }); i.value = p.value == null ? '' : String(p.value); let tm;
      const send = (kind) => press && act(C, 'ui_input', press, { key: String(p.key || ''), kind, value: i.value });
      i.oninput = () => { clearTimeout(tm); tm = setTimeout(() => send('change'), 180); };
      i.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing && (!multi || e.ctrlKey)) { e.preventDefault(); clearTimeout(tm); send('submit'); } };
      return h('label', { class: 'mi' }, p.label ? h('span', { class: 'dim', text: String(p.label) }) : null, h('span', { class: 'mi-row' }, i, p.submitLabel ? h('button', { class: 'btn sm', type: 'button', text: String(p.submitLabel).slice(0, 60), onclick: (e) => { e.preventDefault(); clearTimeout(tm); send('submit'); } }) : null));
    }
    if (t === 'Select') {
      const s = h('select', { class: 'st-select', 'data-k': 's:' + (p.key || '') }, (Array.isArray(p.options) ? p.options : []).slice(0, 300).map((o) => h('option', { value: String(o.value), text: String(o.label || o.value).slice(0, 200) }))); if (p.value != null) s.value = String(p.value);
      s.onchange = () => press && act(C, 'ui_select', press, { key: String(p.key || ''), value: s.value });
      return h('label', { class: 'mi' }, p.label ? h('span', { class: 'dim', text: String(p.label) }) : null, s);
    }
    if (t === 'Progress') { const mx = +p.max || 100, v = p.value == null ? null : Math.max(0, Math.min(1, +p.value / mx)); return h('div', { class: 'mp' }, h('div', { class: 'mp-t' }, h('span', { text: String(p.label || '') }), h('span', { class: 'dim', text: String(p.valueText || (v == null ? '' : Math.round(v * 100) + '%')) })), h('div', { class: 'mp-b' }, h('i', { class: v == null ? 'run' : '', style: { width: v == null ? '35%' : v * 100 + '%', backgroundColor: color(p.color) || 'var(--accent)' } }))); }
    if (t === 'Svg') { const s = String(p.source || ''); if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(s) || s.length > 3e6) return null; const im = h('img', { alt: String(p.alt || ''), src: 'data:image/svg+xml,' + encodeURIComponent(s) }); im.style.maxWidth = '100%'; if (+p.width > 0) im.style.width = Math.min(2000, +p.width) + 'px'; if (+p.height > 0) im.style.height = Math.min(2000, +p.height) + 'px'; return im; }
    if (t === 'Image') { const s = p.source && (p.source.data ? `data:${/^image\/(png|jpeg|gif|webp)$/.test(p.source.mediaType || p.source.media_type) ? p.source.mediaType || p.source.media_type : 'image/png'};base64,${String(p.source.data).replace(/[^A-Za-z0-9+/=]/g, '')}` : ''); if (!s) return h('span', { class: 'mt dim', text: '[' + String(p.alt || 'hình') + ']' }); const im = h('img', { alt: String(p.alt || ''), src: s }); im.style.maxWidth = '100%'; if (+p.columns > 0) im.style.width = Math.min(2000, p.columns * 8) + 'px'; return im; }
    if (t === 'Link') { const u = String(p.href || ''), ok = /^https?:\/\//i.test(u), a = h('a', { class: 'ml', href: '#', title: u.slice(0, 300) }); kids(a); if (!a.textContent.trim()) a.textContent = String(p.label || u).slice(0, 300); a.onclick = (e) => { e.preventDefault(); if (ok) api.openExternal(u); }; return a; }
    if (t === 'Code') { const pre = h('pre', { class: 'code hljs' }), s = String(p.source || '').slice(0, 60000), lang = p.format === 'diff' ? 'diff' : p.language; try { pre.innerHTML = lang && hljs.getLanguage(lang) ? hljs.highlight(s, { language: lang }).value : CG.esc ? CG.esc(s) : ''; if (!pre.innerHTML) pre.textContent = s; } catch { pre.textContent = s; } return pre; }
    if (t === 'Markdown') { const d = h('div', { class: 'md' + (p.dimColor ? ' dim' : '') }); try { CG.renderMd(d, String(p.text || '').slice(0, 60000)); } catch { d.textContent = String(p.text || ''); } return d; }
    if (t === 'engine' || t === 'Client' || t === 'Shader' || t === 'Raster') return null; // chưa hỗ trợ
    const e = h('div', { class: 'mx' + (p.mono ? ' mono' : '') }); if (p.key) e.dataset.k = 'b:' + p.key; boxStyle(p, e.style); return kids(e);
  }
  async function act(C, subtype, press, more) {
    const r = await req(C.conv, { subtype, plugin: String(press.plugin || ''), component: C.comp, instance_id: C.inst, handle: press.handle, ...more });
    if (r && r.error) toast('Mod báo lỗi: ' + String(r.error).slice(0, 200), true);
    else if (r && r.handled === false) ask(C.conv, C.comp === 'Pane' ? 'pane' : 'above'); // nút cũ (cây vừa đổi) → lấy cây mới
  }

  // ---------- Đặt vào khung app ----------
  let slots = null, shownKey = '';
  function ensure() {
    if (slots && slots.band.isConnected) return slots;
    const comp = $('#composer'), ws = document.querySelector('.workspace'); if (!comp || !ws) return null;
    slots = { band: h('div', { id: 'mod-band', class: 'mod-host hidden' }), status: h('div', { id: 'mod-status', class: 'hidden' }), pane: h('aside', { id: 'mod-pane', class: 'hidden' }) };
    comp.before(slots.band); comp.after(slots.status); ws.append(slots.pane); return slots;
  }
  function put(host, tree, C) {
    const f = document.activeElement && host.contains(document.activeElement) ? document.activeElement : null, k = f && f.dataset.k, val = f && 'value' in f ? f.value : null, sel = f && f.selectionStart != null ? [f.selectionStart, f.selectionEnd] : null, top = host.scrollTop;
    const e = build(tree, { ...C, n: 0 }); host.replaceChildren(...(e ? [e] : [])); host.scrollTop = top;
    if (k) { const g = [...host.querySelectorAll('[data-k]')].find((x) => x.dataset.k === k); if (g) { if (val != null && g.tagName !== 'SELECT' && f.tagName !== 'BUTTON') g.value = val; g.focus({ preventScroll: true }); if (sel && g.setSelectionRange) try { g.setSelectionRange(...sel); } catch {} } }
  }
  function draw() {
    const c = S().active, m = c && c.mod, s = ensure(); if (!s) return;
    const live = !!(m && on());
    const showBand = live && !!m.above; s.band.classList.toggle('hidden', !showBand);
    if (!showBand) s.band.replaceChildren(); else if (s.band._t !== m.above || s.band._c !== c) put(s.band, m.above, { conv: c, comp: 'AbovePrompt', inst: 'above' });
    s.band._t = showBand ? m.above : null; s.band._c = c;
    const chips = live && m.panes.length && (m.hide || !m.shown) ? m.panes : [];
    const st = live ? [...m.status] : [], key = JSON.stringify([st, chips.map((p) => p.id + p.title)]);
    if (key !== shownKey) { shownKey = key; s.status.replaceChildren(...st.map(([p, x]) => h('span', { class: 'ellipsis', title: p + ': ' + x, text: x })), ...chips.map((p) => h('button', { class: 'mb plain', title: 'Mở bảng của mod ' + p.plugin }, icon('panelRight', 13), ' ' + p.title))); [...s.status.querySelectorAll('button')].forEach((b, i) => { b.onclick = () => openPane(S().active, chips[i].id); }); }
    s.status.classList.toggle('hidden', !st.length && !chips.length);
    const showPane = live && !m.hide && !!m.shown && m.panes.some((p) => p.id === m.shown); s.pane.classList.toggle('hidden', !showPane);
    if (!showPane) { s.pane.replaceChildren(); s.pane._k = ''; return; }
    const pk = JSON.stringify([c.key, m.panes, m.shown]);
    if (s.pane._k !== pk) {
      s.pane._k = pk; s.pane._t = null;
      s.pane.replaceChildren(h('div', { class: 'mod-ph' }, h('div', { class: 'mod-tabs' }, m.panes.map((p) => h('button', { class: p.id === m.shown ? 'on' : '', title: 'Mod ' + p.plugin, text: p.title, onclick: () => openPane(c, p.id) }))),
        h('button', { class: 'icon-btn sm', title: 'Thu gọn (mở lại ở dòng dưới ô nhập)', html: svg('minus', 15), onclick: () => { if (c.mod) c.mod.hide = true; draw(); } }),
        h('button', { class: 'icon-btn sm', title: 'Đóng bảng này', html: svg('x', 15), onclick: () => c.mod && req(c, { subtype: 'ui_close', id: c.mod.shown }) })), h('div', { class: 'mod-host mod-pb' }));
    }
    const tr = m.pane && m.pane.id === m.shown ? m.pane.tree : null, pb = s.pane.lastChild;
    if (s.pane._t !== tr) { s.pane._t = tr; if (tr) put(pb, tr, { conv: c, comp: 'Pane', inst: m.shown }); else pb.replaceChildren(); }
  }
  async function openPane(c, id) { const m = c && c.mod; if (!m) return; m.hide = false; if (m.shown !== id) { const r = await req(c, { subtype: 'ui_pane_show', id }); if (r && r.error) return toast(r.error, true); if (c.mod === m && m.shown !== id) { m.shown = id; m.pane = null; } } ask(c, 'pane'); draw(); }
  let lastC = null;
  function sync() { // đổi phiên / cửa sổ hiện lại → vẽ phần đang chờ
    const c = S().active; if (!c) return; if (c !== lastC) { lastC = c; draw(); }
    if (c.mod && c.mod.on && c.mod.want && c.mod.want.size && !c.mod.t && !document.hidden) ask(c, [...c.mod.want][0]);
  }
  setInterval(() => { if (on() || (slots && lastC !== S().active)) sync(); }, 600);

  // ---------- Theme do mod đặt → một theme trong kho theme ----------
  const hx = (s) => [1, 3, 5].map((i) => parseInt(s.substr(i, 2), 16)), toHex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, k) => { const A = hx(a), B = hx(b); return toHex(A.map((v, i) => v * k + B[i] * (1 - k))); };
  const lum = (s) => { const [r, g, b] = hx(s).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const lift = (c, bg, need, to) => { for (let i = 0; i < 12 && cr(c, bg) < need; i++) c = mix(c, to, 0.86); return c; };
  function palette(c, dark) {
    const ok6 = (v) => (/^#[0-9a-f]{6}/i.test(v || '') ? v.slice(0, 7).toLowerCase() : ''), g = (n) => ok6(c['gray-' + n]), r = (k, d) => ok6(c['role-' + k]) || d;
    if (!g(0) || !g(900)) return '';
    const p = dark ? { bg: g(840), side: g(900), surf: g(800), surf2: g(820), text: g(50) || g(0), text2: g(200) || g(100), muted: g(350) || g(300), faint: g(500), border: g(750), border2: g(650) } : { bg: g(20) || g(0), side: g(50) || g(20), surf: g(0), surf2: g(30) || g(20), text: g(900), text2: g(800), muted: g(550), faint: g(350), border: g(100), border2: g(200) };
    if (Object.values(p).some((v) => !v)) return '';
    const to = dark ? '#ffffff' : '#000000', a = dark ? '400' : '600';
    Object.assign(p, { acc: r('accent-fill', dark ? '#d97757' : '#c96442'), user: mix(p.surf, p.border, 0.6), code: mix(p.side, p.bg, 0.6), ok: r('success-' + a, dark ? '#7ee787' : '#1a7f37'), err: r('danger-' + a, dark ? '#ff7b72' : '#cf222e'), warn: r('warning-' + a, dark ? '#e3b341' : '#9a6700'), blue: r('accent-' + a, dark ? '#79c0ff' : '#0969da'), pro: r('pro-' + a, dark ? '#d2a8ff' : '#8250df') }); p.cyan = mix(p.blue, p.ok, 0.5);
    p.acc = lift(p.acc, p.bg, 3, to); p.text = lift(p.text, p.bg, 8, to); p.text2 = lift(p.text2, p.bg, 6, to); p.muted = lift(p.muted, p.bg, 4.5, to); p.faint = lift(p.faint, p.bg, 2.6, to); for (const k of ['ok', 'err', 'warn', 'blue', 'pro', 'cyan']) p[k] = lift(p[k], p.code, 4.5, to);
    p.on = cr(p.acc, '#ffffff') >= 3.2 ? '#ffffff' : mix(p.acc, '#000000', 0.12);
    return window.CGT.K.map((k) => p[k].slice(1)).join('');
  }
  async function grabTheme(c, m) {
    const r = await req(c, { subtype: 'ui_render', component: 'Theme', instance_id: 'theme', props: {}, viewport: view() }), x = r && r.props; if (!x || !x.plugin || !x.colors || !x.colors.inputs) { m.theme = null; return; }
    const b = await req(c, { subtype: 'ui_render', component: 'Theme', instance_id: 'backdrop', props: {}, viewport: view() }), src = b && b.tree && b.tree.type === 'Svg' && b.tree.props ? String(b.tree.props.source || '') : '';
    const dark = x.overrideColorScheme ? x.overrideColorScheme === 'dark' : x.colors.inputs.dark ? matchMedia('(prefers-color-scheme: dark)').matches || !x.colors.inputs.light : false, inp = x.colors.inputs[dark ? 'dark' : 'light']; if (!inp) { m.theme = null; return; }
    const pal = palette(inp, dark); if (!pal) { m.theme = null; return; }
    m.theme = { plugin: String(x.plugin), name: String(x.colors.label || x.plugin).slice(0, 60), dark, c: pal, svg: src };
    const seen = (S().settings.modThemeSeen || []);
    if (!seen.includes(m.theme.plugin)) { await CG.saveSettings({ modThemeSeen: [...seen, m.theme.plugin].slice(-60) }); offerTheme(m.theme); }
  }
  async function useTheme(t) { const r = await api.mods('theme', t); if (!r.ok) return toast(r.error, true); S().settings = await api.getSettings(); CG.themes.addMod(r.v); CG.themes.pick('x:' + r.v.id); toast('Đã dùng theme của mod ' + t.plugin + '.'); }
  function offerTheme(t) { const m = CG.modal('Mod vừa cắm có theme riêng', h('p', { class: 'modal-text', text: `Mod “${t.plugin}” đặt theme “${t.name}”${t.svg ? ' kèm cảnh nền' : ''}. Dùng theme này cho cả app? Lúc khác vẫn đổi được trong Kho theme, mục Từ mod.` }), [h('button', { class: 'btn', text: 'Để sau', onclick: () => m.close() }), h('button', { class: 'btn primary', text: 'Dùng theme này', onclick: () => { m.close(); useTheme(t); } })]); }

  // bật / tắt ổ cắm: phiên đang chạy gắn / tháo ngay
  async function setOn(v) { await CG.saveSettings({ modSocket: !!v }); for (const c of S().convs.values()) { if (!v) await detach(c); else if (await api.running(c.key)) attach(c); } draw(); }
  CG.mods = { onInit: attach, onSystem, onResponse, onExit, sync, setOn, useTheme, build, get enabled() { return on(); } };
})();
