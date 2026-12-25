'use strict';
// Claude GUI trên điện thoại. Dữ liệu: /api/home (việc, Plan, giới hạn) + luồng /api/events (đổi là đẩy) + /api/chat (nội dung một session).
(() => {
  // ---------- tiện ích ----------
  const h = (tag, a, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(a || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'svg') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c)); return e; };
  const IC = {
    chat: '<path d="M21 12a8 8 0 0 1-8 8H4l2.2-3A8 8 0 1 1 21 12z"/>', plan: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3 6 1.2 1.2L6.5 5M3 12l1.2 1.2L6.5 11M3 18l1.2 1.2L6.5 17"/>', pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 6 6 6-6 6"/>', more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>', send: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/>',
    img: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.7"/><path d="m4 18 5-5 4 4 3-3 4 4"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', shield: '<path d="M12 3 5 6v5c0 4.6 2.9 8.2 7 10 4.1-1.8 7-5.4 7-10V6z"/><path d="m9 12 2.2 2.2L15.2 10"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8M12 16.6v.1"/>', map: '<path d="M9 4 3.5 6.5v13L9 17l6 3 5.5-2.5v-13L15 7z"/><path d="M9 4v13M15 7v13"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>', tool: '<path d="m14.5 6.5 3-3a5 5 0 0 1-6.4 6.4L5 16a2.1 2.1 0 0 0 3 3l6.1-6.1A5 5 0 0 0 20.5 6.5l-3 3z"/>', folder: '<path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>', play: '<path d="M8 5.500v13l10.500-6.500z"/>', out: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>',
  };
  const ic = (n, s = 22, w = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  const I = (n, s, w) => { const e = h('span', { svg: ic(n, s, w) }); return e.firstChild; };
  const LOGO = '<svg width="62" height="62" viewBox="0 0 64 64" aria-hidden="true"><g stroke="currentColor" stroke-width="5.200" stroke-linecap="round">' + Array.from({ length: 12 }, (_, i) => { const a = i * 30 * Math.PI / 180, r = i % 2 ? 24 : 28; return `<path d="M${(32 + Math.cos(a) * 8).toFixed(1)} ${(32 + Math.sin(a) * 8).toFixed(1)}L${(32 + Math.cos(a) * r).toFixed(1)} ${(32 + Math.sin(a) * r).toFixed(1)}"/>`; }).join('') + '</g></svg>';
  const $app = document.getElementById('app');
  const LS = { get: (k, d) => { try { const v = localStorage.getItem('cg.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('cg.' + k, JSON.stringify(v)); } catch {} } };
  const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const buzz = (ms) => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch {} };
  function ago(t) { if (!t) return ''; const m = (Date.now() - t) / 60e3; if (m < 1) return 'vừa xong'; if (m < 60) return Math.floor(m) + ' phút'; if (m < 1440 && new Date(t).getDate() === new Date().getDate()) return new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); return new Date(t).toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric' }); }
  const dayOf = (t) => { const a = new Date(); a.setHours(0, 0, 0, 0); const d = Math.floor((a - t) / 864e5); return t >= +a ? 'Hôm nay' : d < 1 ? 'Hôm qua' : d < 7 ? '7 ngày qua' : 'Cũ hơn'; };
  const dur = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 60 ? s + ' giây' : s < 3600 ? Math.floor(s / 60) + ' phút' : Math.floor(s / 3600) + ' giờ ' + (Math.floor(s / 60) % 60) + ' phút'; };
  const when = (t) => { const d = new Date(t), hm = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? hm : hm + ' ngày ' + d.toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric' }); };

  // ---------- giao tiếp ----------
  let H = null, es = null, beat = 0, online = false, tries = 0, reT = 0;
  class Off extends Error {}
  async function api(p, body) {
    let r;
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), body && body.imgs && body.imgs.length ? 90000 : 25000);
    try { r = await fetch('/api/' + p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cg': '1' }, body: JSON.stringify(body), signal: ac.signal } : { signal: ac.signal }); } catch { throw new Off('Không nối được với máy tính. Kiểm tra Tailscale hoặc Wi-Fi rồi thử lại.'); } finally { clearTimeout(tm); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && p !== 'pair') { unpaired(); throw new Error(j.error || 'Chưa kết nối'); }
    if (!r.ok) throw new Error(j.error || 'Máy tính báo lỗi ' + r.status);
    return j;
  }
  function connect() {
    clearTimeout(reT); if (es) es.close();
    const sid = R.v === 's' ? R.id : ''; es = new EventSource('/api/events' + (sid ? '?sid=' + sid : '')); const me = es; me._sid = sid; beat = Date.now();
    es.onmessage = (e) => { if (es !== me) return; beat = Date.now(); if (!online || tries) { online = true; tries = 0; net(); } let m; try { m = JSON.parse(e.data); } catch { return; } onEvent(m, sid); };
    es.onerror = () => { if (es !== me) return; me.close(); online = false; tries++; net(); clearTimeout(reT); reT = setTimeout(() => { if (es === me) resync(); }, Math.min(8000, 700 * 2 ** Math.min(tries, 4))); };
  }
  // mở lại trang / có mạng lại: lấy lại từ đầu cho chắc (điện thoại ngủ thì luồng sự kiện đã đứt)
  async function resync() {
    if (PAIR) return;
    try { setHome(await api('home')); } catch (e) { if (PAIR) return; if (!(e instanceof Off)) { clearTimeout(reT); reT = setTimeout(resync, 3000); if (!H) splash(e.message); return; } online = false; tries = Math.max(1, tries); net(); clearTimeout(reT); reT = setTimeout(resync, 4000); if (!H) splash(e.message); return; }
    connect(); if (R.v === 's') loadChat(R.id, true);
  }
  setInterval(() => { if (!PAIR && !document.hidden && es && Date.now() - beat > 40000) resync(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !PAIR && (Date.now() - beat > 12000 || !es || es.readyState === 2)) resync(); });
  addEventListener('online', () => { if (!PAIR) resync(); });
  let netT = 0;
  function net() { clearTimeout(netT); const el = $app.querySelector('.net'); if (online) { if (el) el.remove(); const d = $app.querySelector('.hd .dot'); if (d) d.className = 'dot on'; return; } netT = setTimeout(() => { if (online || PAIR || $app.querySelector('.net')) return; $app.append(h('div', { class: 'net', role: 'status' }, h('div', {}, h('span', { class: 'spin' }), 'Mất kết nối, đang nối lại'))); const d = $app.querySelector('.hd .dot'); if (d) d.className = 'dot off'; }, 1800); }
  let toastT = 0;
  function toast(t, bad) { const o = $app.querySelector('.toast'); if (o) o.remove(); $app.append(h('div', { class: 'toast', role: 'status' }, h('div', { class: bad ? 'bad' : '', text: t }))); clearTimeout(toastT); toastT = setTimeout(() => { const x = $app.querySelector('.toast'); if (x) x.remove(); }, bad ? 5200 : 2600); }
  const fail = (e) => { buzz(60); toast(e.message, true); };

  // ---------- giao diện: chủ đề, cỡ chữ, bàn phím ảo ----------
  const root = document.documentElement;
  function look() { const t = LS.get('theme', ''), z = LS.get('size', ''); t ? (root.dataset.theme = t) : delete root.dataset.theme; z ? (root.dataset.size = z) : delete root.dataset.size; requestAnimationFrame(() => { const m = document.querySelector('meta[name=theme-color]'); m.content = getComputedStyle(root).getPropertyValue('--bg').trim(); }); }
  look(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', look);
  const vv = window.visualViewport;
  const fit = () => { root.style.setProperty('--vh', Math.round(vv ? vv.height : innerHeight) + 'px'); if (vv && vv.offsetTop) scrollTo(0, 0); };
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); } addEventListener('resize', fit); fit();

  // ---------- đường dẫn trong trang ----------
  let R = { v: 'home', id: '' }, PAIR = false, depth = 0;
  const parse = () => { const m = /^#\/(s|p|plan|may)(?:\/([\w-]+))?/.exec(location.hash); return m ? { v: m[1], id: m[2] || '' } : { v: 'home', id: '' }; };
  const go = (hash) => { depth++; location.hash = hash; };
  const back = () => { if (depth > 0) { depth--; history.back(); } else location.replace('#/'); };
  addEventListener('hashchange', () => { if (PAIR) return; closeSheet(); route(); });
  function route() {
    const o = R; R = parse(); if (R.v === 'p' && !R.id) R.v = 'plan';
    keepDraft();
    render(R.v === 's' || R.v === 'p' ? 'push' : 'in');
    const sid = R.v === 's' ? R.id : ''; if (es && es._sid !== sid) connect();
    if (sid && (o.v !== 's' || o.id !== sid)) loadChat(sid);
  }
  let hold = false, dirty = false; // đang chạm thì chưa vẽ lại, kẻo nút chạy mất dưới ngón tay
  addEventListener('pointerdown', () => { hold = true; }, true);
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => setTimeout(() => { hold = false; if (dirty) { dirty = false; soft(); } }, 60), true);
  function soft() {
    if (hold) { dirty = true; return; }
    if (PAIR || !H) return;
    if (R.v === 's') return softChat();
    const sc = $app.querySelector('.scroll'), y = sc ? sc.scrollTop : 0, a = document.activeElement, typing = a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && $app.contains(a) && !a.closest('.sheet');
    if (typing) return; render(''); const s2 = $app.querySelector('.scroll'); if (s2) s2.scrollTop = y;
  }
  function render(anim) {
    if (!H) return;
    const v = R.v === 's' ? viewChat() : R.v === 'p' ? viewPlan1() : rootView(R.v === 'plan' ? viewPlans() : R.v === 'may' ? viewPc() : viewHome());
    for (const e of [...$app.children]) if (!e.matches('.sheet,.shade,.toast,.net')) e.remove();
    if (anim) v.classList.add(anim);
    $app.prepend(v);
    if (R.v === 'home' && !needN()) $app.append(h('button', { class: 'fab', onclick: () => newSheet() }, I('plus', 22, 2.2), 'Việc mới'));
    title();
  }
  const needN = () => H.sess.reduce((n, s) => n + (s.asks || []).length, 0), planN = () => H.plans.filter((p) => p.need).length;
  const title = () => { const n = needN() + planN(); document.title = (n ? `(${n}) ` : '') + 'Claude GUI'; try { n ? navigator.setAppBadge && navigator.setAppBadge(n).catch(() => {}) : navigator.clearAppBadge && navigator.clearAppBadge().catch(() => {}); } catch {} };
  function rootView(kids) {
    const T = (v, hash, i, label, n) => h('button', { class: R.v === v ? 'on' : '', 'aria-current': R.v === v ? 'page' : null, onclick: () => { if (R.v !== v) { depth = 0; location.replace(hash); } else $app.querySelector('.scroll').scrollTo({ top: 0, behavior: 'smooth' }); } }, I(i, 23), label, n ? h('i', { text: n }) : null);
    return h('div', { class: 'view root' }, h('div', { class: 'scroll' }, kids), h('nav', { class: 'tabs' }, T('home', '#/', 'chat', 'Việc', needN()), T('plan', '#/plan', 'plan', 'Plan', planN()), T('may', '#/may', 'pc', 'Máy')));
  }

  // ---------- dữ liệu chung đổi ----------
  let seenAsk = null;
  function setHome(x) {
    const first = !H; H = { ...(H || {}), ...x };
    const ids = new Set(H.sess.flatMap((s) => (s.asks || []).map((a) => a.id)));
    if (seenAsk) { const fresh = H.sess.filter((s) => (s.asks || []).some((a) => !seenAsk.has(a.id))); if (fresh.length) { buzz([40, 60, 40]); if (R.v !== 'home' && !(R.v === 's' && fresh.some((s) => s.id === R.id))) toast(`Claude cần bạn ở “${cut(fresh[0].ti, 40)}”`); } }
    seenAsk = ids;
    if (first) route(); else soft();
  }
  function onEvent(m, sid) { if (m.k === 'home') return setHome(m.h); if (m.k === 'bye') return unpaired(); if (m.k === 'p' || m.k === 'hi') return; if (sid && R.v === 's' && R.id === sid) chatEvent(m); }

  // =====================================================================
  // VIỆC
  // =====================================================================
  let q = '', showN = 25;
  function viewHome() {
    const hr = new Date().getHours(), hi = hr < 11 ? 'Chào buổi sáng' : hr < 14 ? 'Chào buổi trưa' : hr < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
    const asks = H.sess.filter((s) => (s.asks || []).length), run = H.sess.filter((s) => s.st && s.st !== 'wait'), seen = LS.get('seen', {}), t0 = LS.get('t0', 0), nd = q.toLowerCase();
    const rest = H.sess.filter((s) => (nd ? s.ti.toLowerCase().includes(nd) || base(s.dir).toLowerCase().includes(nd) : !s.pid && !s.st));
    const out = [h('header', { class: 'hd' }, h('div', { class: 'sp' }, h('h1', { text: hi }), h('div', { class: 'sub' }, h('span', { class: 'dot ' + (online ? 'on' : 'off') }), h('span', { class: 'el', text: H.host || 'Máy tính' }))), asks.length ? h('button', { class: 'ib nb', 'aria-label': 'Việc mới', onclick: () => newSheet() }, I('plus', 23, 2.3)) : null)]; // có thẻ đang chờ thì không để nút nổi che nút trong thẻ
    if (!nd) {
      if (asks.length) out.push(h('div', { class: 'sec' }, h('b', { text: `Claude đang chờ bạn (${needN()})` })), asks.map((s) => askCard(s, s.asks[0], false)));
      if (run.length) out.push(h('div', { class: 'sec', text: 'Đang chạy' }), h('div', { class: 'list' }, run.map((s) => h('button', { class: 'it', onclick: () => go('#/s/' + s.id) }, h('span', { class: 'spin' }), h('span', { class: 'b' }, h('span', { class: 't', text: s.ti }), h('span', { class: 'm' }, h('span', { class: 'el', text: s.act || 'Đang làm' }))), s.since ? h('span', { class: 'tm', 'data-since': s.since, text: dur(Date.now() - s.since) }) : null))));
      if (!asks.length && !run.length && H.sess.length) out.push(h('div', { class: 'list', style: 'margin-top:6px' }, h('div', { class: 'it' }, h('span', { style: 'color:var(--ok)' }, I('check', 22, 2.2)), h('span', { class: 'b' }, h('span', { class: 't', text: 'Không có gì cần bạn' }), h('span', { class: 'm', text: 'Claude đang rảnh.' })))));
    }
    const si = h('input', { type: 'search', placeholder: 'Tìm việc cũ', 'aria-label': 'Tìm việc cũ', value: q, enterkeyhint: 'search' });
    const box = h('div', {});
    const fill = () => {
      box.innerHTML = ''; const nd = q.toLowerCase(), L = nd ? H.sess.filter((s) => s.ti.toLowerCase().includes(nd) || base(s.dir).toLowerCase().includes(nd)) : rest;
      if (!L.length) { box.append(h('div', { class: 'empty' }, I(nd ? 'search' : 'chat', 34, 1.4), h('b', { text: nd ? 'Không tìm thấy' : 'Chưa có việc nào' }), nd ? 'Thử vài chữ khác trong tên việc.' : 'Bấm Việc mới để giao cho Claude.')); return; }
      let day = '', ul = null;
      for (const s of L.slice(0, showN)) { const d = dayOf(s.mt); if (d !== day) { day = d; box.append(h('div', { class: 'sec', text: d })); ul = h('div', { class: 'list' }); box.append(ul); } const nw = s.end && s.end > (seen[s.id] || t0); ul.append(h('button', { class: 'it' + (nw ? ' new' : ''), onclick: () => go('#/s/' + s.id) }, h('span', { class: 'b' }, h('span', { class: 't', text: s.ti }), h('span', { class: 'm' }, h('span', { class: 'el', text: (s.err ? 'Dừng vì lỗi · ' : '') + (s.plan ? s.plan + ' · ' : '') + base(s.dir) }))), h('span', { class: 'tm', text: ago(s.mt) }), nw ? h('span', { class: 'nw', title: 'Vừa xong, chưa xem' }) : null)); }
      if (L.length > showN) box.append(h('button', { class: 'btn t w', text: 'Xem thêm', onclick: () => { showN += 30; fill(); } }));
    };
    si.oninput = () => { q = si.value.trim(); fill(); }; si.onblur = () => { if (!q) soft(); };
    fill();
    out.push(h('div', { class: 'srch', style: 'margin-top:22px' }, I('search', 19), si), box);
    return out;
  }
  setInterval(() => { for (const e of document.querySelectorAll('[data-since]')) e.textContent = dur(Date.now() - +e.dataset.since); }, 1000);

  // ---------- thẻ Claude đang chờ ----------
  const AS = new Map(); // id thẻ → { ans, msg } đang chọn dở (thẻ vẽ lại không mất)
  function codeBox(a) {
    const b = h('div', { class: 'code' }); if (a.file) b.append(h('div', { style: 'color:var(--muted)', text: a.file }));
    if (a.old != null || a.neu != null) { for (const [t, c, s] of [[a.old, 'o', '− '], [a.neu, 'n', '+ ']]) if (t) for (const l of t.split('\n')) b.append(h('span', { class: c, text: s + l })); } else b.append(a.code || '');
    b.onclick = () => { if (b.classList.contains('more')) b.classList.toggle('open'); };
    requestAnimationFrame(() => { if (b.scrollHeight > b.clientHeight + 4) b.classList.add('more'); });
    return b;
  }
  function askCard(s, a, full) {
    const st = AS.get(a.id) || {}; AS.set(a.id, st);
    const lock = H.perm === false, more = (s.asks || []).length - 1;
    const act = async (o, ok) => { if (st.busy) return; st.busy = true; el.querySelectorAll('button,input,textarea').forEach((x) => { x.disabled = true; }); buzz(12); try { await api('perm', { sid: s.id, id: a.id, ...o }); toast(ok); AS.delete(a.id); const x = H.sess.find((y) => y.id === s.id); if (x && x.asks) x.asks = x.asks.filter((y) => y.id !== a.id); soft(); } catch (e) { fail(e); el.querySelectorAll('button,input,textarea').forEach((x) => { x.disabled = false; }); } finally { st.busy = false; } };
    const el = h('section', { class: 'ask', 'data-ask': a.id });
    if (!full) el.append(h('button', { class: 'who', onclick: () => go('#/s/' + s.id) }, h('span', { class: 'el', text: s.ti }), h('span', { class: 'sp' }), I('right', 16)));
    const what = (i, t) => el.append(h('div', { class: 'what' }, I(i, 21), h('span', { text: t })));
    const say = (ph, label, fn, cls) => { const t = h('textarea', { class: 'fld', rows: 1, placeholder: ph, 'aria-label': ph }); t.value = st.msg || ''; t.oninput = () => { st.msg = t.value; grow(t); }; return h('div', { style: 'display:flex;gap:8px;align-items:flex-end' }, t, h('button', { class: 'btn ' + (cls || ''), text: label, onclick: () => (t.value.trim() ? fn(t.value.trim()) : t.focus()) })); };
    if (a.k === 'perm') {
      what('shield', a.title); if (a.desc) el.append(h('div', { class: 'why', text: a.desc })); el.append(codeBox(a)); for (const w of [a.warn, a.hid ? `Còn ${a.hid.toLocaleString('vi-VN')} ký tự không hiện hết ở đây. Nên xem đủ trên máy tính trước khi cho phép.` : '']) if (w) el.append(h('div', { class: 'why warn', text: w })); if (full && a.why) el.append(h('div', { class: 'why', text: a.why }));
      if (lock) el.append(h('div', { class: 'why', text: 'Máy tính đang đặt chỉ duyệt quyền tại máy tính.' }));
      else {
        el.append(h('div', { class: 'btns' }, h('button', { class: 'btn d', text: 'Từ chối', onclick: () => act({ act: 'deny' }, 'Đã từ chối') }), h('button', { class: 'btn p', text: 'Cho phép', onclick: () => act({ act: 'allow' }, 'Đã cho phép') })));
        if (full) { if (a.always) el.append(h('button', { class: 'btn w', text: a.always, onclick: () => act({ act: 'always' }, 'Đã cho phép, lần sau không hỏi') })); el.append(say('Bảo Claude làm khác đi', 'Gửi', (m) => act({ act: 'deny', msg: m }, 'Đã gửi'))); } else if (a.always) el.append(h('button', { class: 'btn t', text: 'Lựa chọn khác', style: 'align-self:flex-start;margin:-6px 0 -8px', onclick: () => go('#/s/' + s.id) }));
      }
    } else if (a.k === 'q') {
      if (!full && (a.qs.length > 1 || a.qs[0] && (a.qs[0].m || a.qs[0].o.length > 4))) { what('help', a.qs[0].q); el.append(h('button', { class: 'btn p w', text: a.qs.length > 1 ? `Trả lời ${a.qs.length} câu hỏi` : 'Trả lời', onclick: () => go('#/s/' + s.id) })); } else {
        const an = (st.ans = st.ans || a.qs.map(() => ({ on: [], t: '' })));
        if (!full) what('help', a.qs[0].q); else what('help', a.qs.length > 1 ? `Claude hỏi ${a.qs.length} câu` : 'Claude hỏi bạn');
        const send = () => { const ans = an.map((x) => [...x.on, x.t.trim()].filter(Boolean).join(', ')); if (ans.some((x) => !x)) return toast(a.qs.length > 1 ? 'Còn câu chưa trả lời' : 'Chọn một ý hoặc gõ câu trả lời'); act({ act: 'answer', answers: ans }, 'Đã trả lời'); };
        const one = full ? null : h('button', { class: 'btn p w', text: 'Gửi trả lời', disabled: !an[0].on.length, onclick: send });
        a.qs.forEach((Q, i) => {
          const box = h('div', {}, full ? h('div', { class: 'qh', text: Q.q }) : null), rows = [];
          for (const o of Q.o) { const b = h('button', { class: 'opt' + (Q.m ? ' sq' : '') + (an[i].on.includes(o.l) ? ' on' : ''), 'aria-pressed': an[i].on.includes(o.l) }, h('span', { class: 'mk' }, I('check', 14, 3)), h('span', {}, o.l, o.d ? h('small', { text: o.d }) : null)); b.onclick = () => { const on = an[i].on.includes(o.l); an[i].on = Q.m ? (on ? an[i].on.filter((x) => x !== o.l) : [...an[i].on, o.l]) : [o.l]; rows.forEach(([x, l]) => { const y = an[i].on.includes(l); x.classList.toggle('on', y); x.setAttribute('aria-pressed', y); }); buzz(8); if (one) one.disabled = false; }; rows.push([b, o.l]); box.append(b); }
          if (full) { const t = h('textarea', { class: 'fld', rows: 1, placeholder: 'Ý khác', 'aria-label': 'Ý khác', style: 'margin-top:7px' }); t.value = an[i].t; t.oninput = () => { an[i].t = t.value; grow(t); }; box.append(t); }
          el.append(box);
        });
        if (one) el.append(one); else el.append(h('div', { class: 'btns' }, h('button', { class: 'btn', style: 'flex:0 1 auto', text: 'Bỏ qua', onclick: () => act({ act: 'deny' }, 'Đã bỏ qua') }), h('button', { class: 'btn p', text: 'Gửi trả lời', onclick: send })));
        if (lock) el.replaceChildren(...[...el.children].slice(0, 2), h('div', { class: 'why', text: 'Máy tính đang đặt chỉ trả lời tại máy tính.' }));
      }
    } else {
      what('map', 'Claude đã lập xong Plan'); if (!full) el.append(h('div', { class: 'why', text: cut(a.md.replace(/[#*`_]/g, ''), 190) }), h('button', { class: 'btn p w', text: 'Xem Plan', onclick: () => go('#/s/' + s.id) }));
      else { const m = h('div', { class: 'a' }); md(m, a.md); el.append(h('div', { style: 'max-height:36vh;overflow:auto;overscroll-behavior:contain' }, m)); if (lock) el.append(h('div', { class: 'why', text: 'Máy tính đang đặt chỉ duyệt tại máy tính.' })); else el.append(h('button', { class: 'btn p w', text: 'Duyệt, tự sửa tệp luôn', onclick: () => act({ act: 'allow' }, 'Đã duyệt') }), h('button', { class: 'btn w', text: 'Duyệt, hỏi trước khi sửa', onclick: () => act({ act: 'ask' }, 'Đã duyệt') }), say('Góp ý để Claude sửa Plan', 'Gửi', (x) => act({ act: 'deny', msg: x }, 'Đã gửi góp ý'))); }
    }
    if (more > 0) el.append(h('div', { class: 'why', text: `Còn ${more} yêu cầu nữa sau yêu cầu này.` }));
    return el;
  }
  const grow = (t) => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, innerHeight * 0.34) + 'px'; };

  // =====================================================================
  // TRÒ CHUYỆN
  // =====================================================================
  let C = null; // { sid, items, off, end, loading, live, stick }
  const TN = { Bash: 'Chạy lệnh', PowerShell: 'Chạy lệnh', Read: 'Đọc', Write: 'Ghi', Edit: 'Sửa', MultiEdit: 'Sửa', NotebookEdit: 'Sửa', Grep: 'Tìm chữ', Glob: 'Tìm tệp', WebFetch: 'Đọc trang web', WebSearch: 'Tìm trên web', Task: 'Giao agent', Agent: 'Giao agent', TodoWrite: 'Cập nhật danh sách việc', Skill: 'Dùng skill', AskUserQuestion: 'Hỏi bạn', ExitPlanMode: 'Trình Plan', ToolSearch: 'Nạp công cụ' };
  const tn = (n) => TN[n] || ({ 'mcp__claude-gui__preview_open': 'Mở trang', 'mcp__claude-gui__preview_act': 'Thao tác trang', 'mcp__claude-gui__preview_read': 'Đọc trang', 'mcp__claude-gui__preview_screenshot': 'Chụp trang' })[n] || String(n).replace(/^mcp__(?:claude_ai_)?(.+?)__/, '$1: ').replace(/_/g, ' ');
  const ts = (i) => i.description || (i.file_path || i.notebook_path || i.path ? base(i.file_path || i.notebook_path || i.path) : '') || i.pattern || i.query || i.url || i.command || i.skill || i.prompt || i.title || '';
  marked.setOptions({ gfm: true, breaks: false });
  function md(el, t) {
    el.innerHTML = DOMPurify.sanitize(marked.parse(String(t || '')), { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'video', 'audio', 'svg', 'math'], FORBID_ATTR: ['style', 'id', 'class'] });
    for (const a of el.querySelectorAll('a')) { const u = a.getAttribute('href') || ''; if (/^https?:/i.test(u)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } else a.replaceWith(h('code', {}, ...a.childNodes)); }
    for (const i of el.querySelectorAll('img')) if (!/^data:/i.test(i.getAttribute('src') || '')) i.replaceWith(h('span', { class: 'mut', text: `[ảnh${i.alt ? ': ' + i.alt : ''}]` }));
    for (const p of el.querySelectorAll('pre')) { const w = h('div', { class: 'pre' }); p.replaceWith(w); w.append(p, h('button', { class: 'cp', 'aria-label': 'Sao chép', onclick: (e) => { copy(p.innerText); e.currentTarget.innerHTML = ic('check', 18, 2.4); } }, I('copy', 18))); }
    for (const x of el.querySelectorAll('table')) { const w = h('div', { class: 'tw' }); x.replaceWith(w); w.append(x); }
  }
  function copy(t) { const ok = () => toast('Đã sao chép'); if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(ok, () => {}); const x = h('textarea', { style: 'position:fixed;top:0;opacity:0' }); x.value = t; document.body.append(x); x.select(); try { document.execCommand('copy'); ok(); } catch {} x.remove(); }
  function split(t) { // tách dòng ẩn "bước tiếp theo", khối gửi Lark
    let nx = []; t = String(t).replace(/<!--\s*cg-next:\s*([\s\S]*?)-->/g, (_, x) => { nx = x.split('|').map((y) => y.trim()).filter(Boolean).slice(0, 3); return ''; }).replace(/<!--[\s\S]*?-->/g, '');
    let lark = ''; t = t.replace(/```lark-ask\s*([\s\S]*?)```/g, (_, x) => { try { lark = JSON.parse(x).to || ' '; } catch { lark = ' '; } return ''; });
    return { t: t.trim(), nx, lark };
  }
  const near = (sc) => sc.scrollHeight - sc.scrollTop - sc.clientHeight < 90;
  function viewChat() {
    const s = H.sess.find((x) => x.id === R.id) || {}, sc = h('div', { class: 'scroll' }), ms = h('div', { class: 'msgs', style: 'padding-left:0;padding-right:0' }), dock = h('div', { class: 'dock' });
    sc.append(ms);
    const v = h('div', { class: 'view' }, h('header', { class: 'bar' }, h('button', { class: 'ib', 'aria-label': 'Quay lại', onclick: back }, I('back', 25)), h('div', { class: 'ttl' }, h('b', { class: 'el', text: s.ti || (C && C.sid === R.id && C.title) || 'Đang mở' }), h('small', { class: 'el', text: base(s.dir || (C && C.dir)) })), h('button', { class: 'ib', 'aria-label': 'Tuỳ chọn', onclick: chatMenu }, I('more', 24, 2.4))), sc, dock);
    const down = h('button', { class: 'down', 'aria-label': 'Xuống cuối', style: 'display:none', onclick: () => { C.stick = true; sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' }); } }, I('down', 20));
    const asks = h('div', {}), ims = h('div', {}), ta = h('textarea', { rows: 1, placeholder: 'Nhắn cho Claude', 'aria-label': 'Nhắn cho Claude' }), file = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none' }), snd = h('button', { class: 'snd' });
    dock.append(down, asks, ims, h('div', { class: 'cmp' }, h('button', { class: 'ib', 'aria-label': 'Gửi ảnh', onclick: () => file.click() }, I('img', 23)), ta, snd), file);
    if (!C || C.sid !== R.id) C = { sid: R.id, items: null, stick: true, live: null, pend: [] };
    Object.assign(C, { sc, ms, asksEl: asks, ta, snd, down, imgs: C.imgs || [], ims });
    ta.value = LS.get('draft.' + C.sid, ''); requestAnimationFrame(() => grow(ta));
    ta.oninput = () => { grow(ta); btn(); if (C.stick) sc.scrollTop = sc.scrollHeight; };
    file.onchange = async () => { for (const f of [...file.files].slice(0, 4 - C.imgs.length)) { const x = await shrink(f).catch(() => null); if (x) C.imgs.push(x); else toast('Không đọc được ảnh này', true); } file.value = ''; pics(C, btn); btn(); };
    snd.onclick = () => (ta.value.trim() || C.imgs.length ? send(ta.value) : isRun() ? stop() : ta.focus());
    sc.onscroll = () => { C.stick = near(sc); down.style.display = C.stick || !C.items ? 'none' : 'grid'; if (sc.scrollTop < 500) older(); };
    if (C.items) paintAll(); else ms.append(h('div', { class: 'sk' }), h('div', { class: 'sk', style: 'height:120px' }), h('div', { class: 'sk', style: 'width:60%;margin-left:auto' }));
    pics(C, btn); btn(); paintAsks();
    return v;
  }
  const me = () => H.sess.find((x) => x.id === R.id) || {}, isRun = () => { const s = me(); return s.st === 'run' || s.st === 'wait'; };
  function btn() { if (!C || !C.snd) return; const has = C.ta.value.trim() || C.imgs.length, run = isRun(); if (C.snd._sure && (has || !run)) C.snd._sure = false; C.snd.className = 'snd' + (!has && run ? (C.snd._sure ? ' stop sure' : ' stop') : ''); C.snd.innerHTML = ''; if (C.snd._sure) C.snd.append('Dừng?'); else C.snd.append(I(!has && run ? 'stop' : 'send', 21, 2.3)); C.snd.setAttribute('aria-label', !has && run ? 'Dừng Claude' : 'Gửi'); C.snd.disabled = !has && !run; C.ta.placeholder = run ? 'Nhắn thêm cho Claude' : 'Nhắn cho Claude'; }
  function pics(X, cb) { X.ims.className = X.imgs.length ? 'ims' : ''; X.ims.innerHTML = ''; X.imgs.forEach((im, i) => X.ims.append(h('div', {}, h('img', { src: `data:${im.t};base64,${im.d}`, alt: 'Ảnh sẽ gửi' }), h('button', { 'aria-label': 'Bỏ ảnh', onclick: () => { X.imgs.splice(i, 1); pics(X, cb); cb(); } }, I('x', 14, 3))))); }
  // ảnh điện thoại rất nặng: thu về cạnh dài 1600px
  async function shrink(f) { const u = URL.createObjectURL(f); try { const im = await new Promise((ok, no) => { const x = new Image(); x.onload = () => ok(x); x.onerror = no; x.src = u; }); const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return { t: 'image/jpeg', d: c.toDataURL('image/jpeg', 0.84).split(',')[1] }; } finally { URL.revokeObjectURL(u); } }
  function keepDraft() { if (C && C.ta && C.ta.isConnected) { const v = C.ta.value; if (v.trim()) LS.set('draft.' + C.sid, v); else try { localStorage.removeItem('cg.draft.' + C.sid); } catch {} } }
  addEventListener('pagehide', keepDraft);
  const seenNow = (sid) => { const s = LS.get('seen', {}); s[sid] = Date.now(); const k = Object.keys(s); if (k.length > 200) for (const x of k.sort((a, b) => s[a] - s[b]).slice(0, 80)) delete s[x]; LS.set('seen', s); };

  async function loadChat(sid, quiet) {
    if (!C || C.sid !== sid) return; const X = C; if (X.loading) return; X.loading = true;
    try { const r = await api('chat?sid=' + sid); if (C !== X) return; const y = X.sc && X.sc.scrollTop, stick = X.stick || !X.items; Object.assign(X, { items: r.items, off: r.offset, end: null, title: r.title, dir: r.dir, live: null, noOld: !r.offset, exp: X.exp || new Set() }); X.pend = X.pend.filter((p) => !X.items.slice(-12).some((i) => i.k === 'u' && i.x === p.x)); for (const p of X.pend.filter((y) => y.first)) { X.pend.splice(X.pend.indexOf(p), 1); X.items.push({ ...p, id: 'first' }); } const bf = X.buf || []; X.buf = null; paintAll(); for (const e of bf) chatEvent(e); if (quiet && !stick) X.sc.scrollTop = y; const t = $app.querySelector('.bar .ttl'); if (t) { t.firstChild.textContent = r.title || t.firstChild.textContent; t.lastChild.textContent = base(r.dir); } seenNow(sid); } catch (e) { if (C === X && !X.items) { X.ms.innerHTML = ''; X.ms.append(h('div', { class: 'empty' }, I('chat', 34, 1.4), h('b', { text: 'Chưa mở được' }), e.message, h('div', { style: 'margin-top:14px' }, h('button', { class: 'btn', text: 'Thử lại', onclick: () => loadChat(sid) })))); } } finally { X.loading = false; if (X.buf && X.items) { const b = X.buf; X.buf = null; for (const e of b) chatEvent(e); } }
  }
  async function older() {
    const X = C; if (!X || !X.items || X.noOld || X.oldBusy || X.loading) return; X.oldBusy = true;
    try { const r = await api(`old?sid=${X.sid}&offset=${X.off}${X.end != null ? '&end=' + X.end : ''}`); if (C !== X) return; X.end = r.end; if (!r.end) X.noOld = true; if (r.items.length) { const b = X.sc.scrollHeight - X.sc.scrollTop; X.items = [...r.items, ...X.items]; paintAll(true); X.sc.scrollTop = X.sc.scrollHeight - b; } } catch { X.noOld = true; } finally { X.oldBusy = false; }
  }
  // dựng lại toàn bộ khung chat từ X.items (gom các bước công cụ liền nhau thành một dòng)
  function paintAll(keep) {
    const X = C, m = X.ms; if (!m) return; m.innerHTML = '';
    const res = new Map(); for (const i of X.items) if (i.k === 'r') res.set(i.id, i);
    let g = null, lastA = null; const seen = new Set();
    for (const i of X.items) {
      if (i.k === 'r') continue; if (i.id && i.k !== 'n') { if (seen.has(i.id)) continue; seen.add(i.id); }
      if (i.k === 't') { if (!g) { g = []; } g.push(i); continue; }
      if (g) { m.append(group(g, res, false)); g = null; }
      if (i.k === 'u') { m.append(bubble(i)); lastA = null; } else if (i.k === 'a') { const e = answer(i); if (e) { m.append(e.el); lastA = e; } } else if (i.k === 'n') m.append(h('div', { class: 'nt', text: i.x }));
    }
    if (g) { m.append(group(g, res, isRun())); lastA = null; }
    for (const p of X.pend) m.append(bubble(p, true));
    X.lv = h('div', { class: 'a live', style: 'display:none' }); X.stEl = h('div', { class: 'st', style: 'display:none' }); X.nxEl = h('div', {}); m.append(X.lv, X.stEl, X.nxEl);
    X.nx = lastA && !X.pend.length ? lastA.nx : [];
    if (!X.items.length && !X.pend.length) m.prepend(h('div', { class: 'empty', text: 'Chưa có tin nhắn nào.' }));
    status(); if (!keep && X.stick) toEnd();
  }
  const toEnd = () => { const X = C; X.sc.scrollTop = X.sc.scrollHeight; requestAnimationFrame(() => { if (C === X && X.stick) X.sc.scrollTop = X.sc.scrollHeight; }); };
  function bubble(i, wait) { const c = h('div', { class: 'cl', text: i.x || '' }), e = h('div', { class: 'u' + (wait ? ' wait' : '') }, i.img ? h('div', { class: 'img' }, I('img', 17), i.img > 1 ? i.img + ' ảnh' : 'Ảnh') : null, i.x ? c : null); requestAnimationFrame(() => { if (c.scrollHeight > c.clientHeight + 6) e.append(h('button', { class: 'btn t', style: 'min-height:36px;padding:4px 0 0', text: 'Xem hết', onclick: (ev) => { c.style.maxHeight = 'none'; ev.currentTarget.remove(); } })); }); return e; }
  function answer(i) { const p = split(i.x); if (!p.t && !p.lark) return null; const e = h('div', { class: 'a' }); md(e, p.t); if (p.lark) e.append(h('p', { class: 'mut', text: `Có tin Lark soạn sẵn${p.lark.trim() ? ' cho ' + p.lark : ''}, đang chờ bạn bấm gửi trên máy tính.` })); return { el: e, nx: p.nx }; }
  function group(g, res, live) {
    const bad = g.filter((t) => (res.get(t.id) || {}).ok === false).length, last = g[g.length - 1], id = g[0].id, open = C.exp && C.exp.has(id);
    const by = new Map(); for (const t of g) by.set(tn(t.n), (by.get(tn(t.n)) || 0) + 1);
    const txt = g.length === 1 ? `${tn(last.n)} ${cut(ts(last.i), 60)}` : `${g.length} bước: ` + [...by].slice(0, 3).map(([n, k]) => n.toLowerCase() + (k > 1 ? ` ×${k}` : '')).join(', ') + (by.size > 3 ? '…' : '');
    const box = h('div', { class: 'in' }), e = h('div', { class: 'tg' + (open ? ' open' : '') }, h('button', { 'aria-expanded': !!open, onclick: (ev) => { const o = e.classList.toggle('open'); ev.currentTarget.setAttribute('aria-expanded', o); if (o) { C.exp.add(id); fill(); } else C.exp.delete(id); } }, I('tool', 17), h('span', { class: 'el', text: txt }), bad ? h('span', { style: 'color:var(--err);white-space:nowrap', text: `${bad} lỗi` }) : null, h('span', { class: 'sp' }), I('right', 16)), box);
    const fill = () => { if (box.childNodes.length) return; for (const t of g) { const r = res.get(t.id), d = h('div', { class: 'tl' + (r && !r.ok ? ' bad' : '') }), b = h('button', {}, h('b', { text: tn(t.n) }), h('span', { class: 'el', text: cut(ts(t.i), 120) })); b.onclick = () => { const x = d.querySelector('.code'); if (x) return d.querySelectorAll('.code').forEach((y) => y.remove()); const inp = t.i.command || (t.i.old != null ? '− ' + t.i.old.split('\n').join('\n− ') + '\n+ ' + (t.i.neu || '').split('\n').join('\n+ ') : t.i.content || t.i.file_path || t.i.prompt || t.i.query || t.i.pattern || ''); if (inp) d.append(h('div', { class: 'code', text: inp })); d.append(h('div', { class: 'code', text: r ? r.x || '(không có kết quả)' : 'Chưa xong' })); }; d.append(b); box.append(d); } };
    if (open) fill(); return e;
  }
  let mdT = 0;
  function status() {
    const X = C; if (!X || !X.stEl) return; const s = me(), run = isRun();
    X.stEl.style.display = run && !(s.asks || []).length ? 'flex' : 'none';
    if (run) { X.stEl.innerHTML = ''; X.stEl.append(h('span', { class: 'spin' }), h('span', { class: 'el', text: X.act || s.act || 'Đang suy nghĩ' }), s.since ? h('span', { style: 'color:var(--faint);white-space:nowrap', 'data-since': s.since, text: dur(Date.now() - s.since) }) : null); }
    X.nxEl.innerHTML = ''; if (!run && X.nx && X.nx.length) X.nxEl.append(h('div', { class: 'next' }, h('small', { text: 'Bước tiếp theo' }), X.nx.map((t) => h('button', { class: 'chip', text: t, onclick: () => { C.ta.value = t; send(t); } }))));
    btn();
  }
  function paintAsks() { const X = C; if (!X || !X.asksEl) return; const s = me(), a = (s.asks || [])[0], cur = X.asksEl.firstChild; if (a && cur && cur.dataset.ask === a.id) return; X.asksEl.innerHTML = ''; if (a) { X.asksEl.append(askCard(s, a, true)); if (X.stick && X.items) requestAnimationFrame(toEnd); } }
  function softChat() { const s = me(), t = $app.querySelector('.bar .ttl b'); if (t && s.ti) t.textContent = s.ti; if (C && C.items) { if (!isRun() && C.live) { C.live = null; C.lv.style.display = 'none'; } status(); if (C.stick) toEnd(); } paintAsks(); btn(); title(); if (!isRun()) seenNow(R.id); }
  function chatEvent(m) {
    const X = C; if (!X) return; if (!X.items || X.loading) { (X.buf = X.buf || []).push(m); if (X.buf.length > 800) X.buf.shift(); return; } // đang tải: để dành, tải xong phát lại
    if (m.k === 's') { if (m.b === 'a') { X.live = ''; } else { X.act = m.b === 'h' ? 'Đang suy nghĩ' : 'Đang dùng: ' + tn(m.n).toLowerCase(); status(); } return; }
    if (m.k === 'd') { X.live = (X.live || '') + m.x; X.act = 'Đang trả lời'; if (!mdT) mdT = setTimeout(() => { mdT = 0; if (C !== X || X.live == null || !X.lv) return; X.lv.style.display = ''; md(X.lv, X.live.replace(/<!--[\s\S]*$/, '')); if (X.stick) toEnd(); }, 130); return; }
    if (m.k === 'busy') { X.act = ''; const s = me(); if (s.id) { if (m.v) { s.st = s.st || 'run'; s.since = s.since || Date.now(); } else delete s.st; } if (!m.v) X.live = null; return status(); }
    if (m.k === 'end') { X.act = ''; X.live = null; if (X.lv) X.lv.style.display = 'none'; clearTimeout(X.sy); X.sy = setTimeout(() => { if (C === X) loadChat(X.sid, true); }, 900); return status(); } // hết lượt: khớp lại với tệp trên máy tính
    if (m.k === 'u') { const i = X.pend.findIndex((p) => p.x === m.x); if (i >= 0) X.pend.splice(i, 1); }
    if (m.k === 'a') X.live = null; if (m.k === 't') X.act = tn(m.n) + ' ' + cut(ts(m.i), 60);
    if (m.id && m.k !== 'r' && X.items.some((x) => x.k === m.k && x.id === m.id)) return;
    X.items.push(m); clearTimeout(X.pT); X.pT = setTimeout(() => { if (C === X) { const y = X.sc.scrollTop; paintAll(); if (!X.stick) X.sc.scrollTop = y; } }, 40);
  }
  async function send(t) {
    const X = C, text = String(t || '').trim(), imgs = X.imgs.slice(); if (!text && !imgs.length) return; if (X.sending) return; X.sending = true; buzz(10);
    const p = { k: 'u', x: text, img: imgs.length }; X.pend.push(p); X.imgs.length = 0; X.ta.value = ''; X.ta.style.height = 'auto'; try { localStorage.removeItem('cg.draft.' + X.sid); } catch {} pics(X, btn); X.stick = true; X.nx = []; if (X.items) paintAll(); btn();
    try { await api('send', { sid: X.sid, text, imgs }); setTimeout(() => { if (X.pend.includes(p)) loadChat(X.sid, true); }, 2500); } catch (e) { const i = X.pend.indexOf(p); if (i >= 0) X.pend.splice(i, 1); if (C === X) { X.ta.value = text + (X.ta.value ? '\n' + X.ta.value : ''); X.imgs.push(...imgs); pics(X, btn); grow(X.ta); if (X.items) paintAll(); btn(); } fail(e); } finally { X.sending = false; }
  }
  async function stop() { const b = C.snd; if (!b._sure) { b._sure = true; btn(); setTimeout(() => { if (b._sure) { b._sure = false; btn(); } }, 3000); return; } b._sure = false; btn(); try { await api('stop', { sid: C.sid }); toast('Đã bảo Claude dừng'); } catch (e) { fail(e); } }
  function chatMenu() { const s = me(); sheet(null, h('div', {}, s.pid ? h('button', { class: 'mi', onclick: () => { closeSheet(); go('#/p/' + s.pid); } }, I('plan', 21), 'Xem Plan ' + cut(s.plan, 40)) : null, h('button', { class: 'mi', onclick: () => { closeSheet(); loadChat(R.id); } }, I('chat', 21), 'Tải lại cuộc trò chuyện'), h('button', { class: 'mi', onclick: () => { closeSheet(); newSheet(s.dir); } }, I('plus', 21), 'Việc mới trong ' + (base(s.dir) || 'thư mục này')), isRun() ? h('button', { class: 'mi d', onclick: async () => { closeSheet(); try { await api('stop', { sid: R.id }); toast('Đã bảo Claude dừng'); } catch (e) { fail(e); } } }, I('stop', 21), 'Dừng Claude') : null)); }

  // ---------- việc mới ----------
  function newSheet(dir) {
    let d = dir && H.dirs.some((x) => x.p === dir) ? dir : H.dir; const X = { imgs: [], ims: h('div', {}) };
    const ta = h('textarea', { class: 'fld', rows: 4, placeholder: 'Vd: chạy bộ test rồi sửa chỗ nào hỏng', 'aria-label': 'Việc cần làm' }), ok = h('button', { class: 'btn p w', text: 'Giao cho Claude' }), file = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none' });
    ta.value = LS.get('draft.new', ''); ta.oninput = () => LS.set('draft.new', ta.value);
    const dirs = h('div', { class: 'dirs' }); const paint = () => { dirs.innerHTML = ''; for (const x of [...H.dirs].sort((a, b) => (b.p === d) - (a.p === d))) dirs.append(h('button', { class: 'chip' + (x.p === d ? ' on' : ''), text: x.n, onclick: () => { d = x.p; [...dirs.children].forEach((c) => c.classList.toggle('on', c.textContent === x.n)); path.textContent = d; } })); };
    const path = h('div', { class: 'mut el', style: 'margin:-6px 0 14px', text: d }); paint();
    file.onchange = async () => { for (const f of [...file.files].slice(0, 4 - X.imgs.length)) { const x = await shrink(f).catch(() => null); if (x) X.imgs.push(x); } file.value = ''; pics(X, () => {}); };
    ok.onclick = async () => { const text = ta.value.trim(); if (!text && !X.imgs.length) return ta.focus(); ok.disabled = true; ok.textContent = 'Đang mở session…'; try { const r = await api('new', { dir: d, text, imgs: X.imgs }); LS.set('draft.new', ''); closeSheet(); C = { sid: r.sid, items: null, stick: true, live: null, pend: [{ k: 'u', x: text, img: X.imgs.length, first: true }] }; go('#/s/' + r.sid); } catch (e) { ok.disabled = false; ok.textContent = 'Giao cho Claude'; fail(e); } };
    sheet('Giao việc mới', h('div', {}, ta, h('div', { style: 'height:10px' }), X.ims, h('button', { class: 'btn t', onclick: () => file.click() }, I('img', 20), 'Thêm ảnh'), file, h('div', { class: 'lb', text: 'Làm ở thư mục' }), dirs, path, ok)); setTimeout(() => ta.focus(), 260);
  }
  function sheet(t, body) { closeSheet(); const c = () => closeSheet(), s = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'grab' }), t ? h('h2', { text: t }) : null, body); let y0 = null; s.addEventListener('touchstart', (e) => { y0 = s.scrollTop <= 0 && !e.target.closest('textarea,.dirs') ? e.touches[0].clientY : null; }, { passive: true }); s.addEventListener('touchmove', (e) => { if (y0 != null) { const d = e.touches[0].clientY - y0; s.style.transform = d > 0 ? `translateY(${d}px)` : ''; } }, { passive: true }); s.addEventListener('touchend', (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 90) c(); else s.style.transform = ''; }); $app.append(h('div', { class: 'shade', onclick: c }), s); }
  function closeSheet() { $app.querySelectorAll('.sheet,.shade').forEach((x) => x.remove()); }
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  // =====================================================================
  // PLAN
  // =====================================================================
  const pct = (p) => { const L = p.proj ? p.proj.tasks.filter((t) => t.st !== 'skip') : p.steps || [], d = L.filter((t) => t.st === 'done').length; return { d, n: L.length, w: L.length ? Math.round(d / L.length * 100) : 0 }; };
  const pill = (p) => { const x = pct(p); return p.need ? h('span', { class: 'pill wait', text: p.proj && !p.proj.approved ? 'Chờ duyệt' : 'Cần bạn' }) : p.busy || p.state === 'running' ? h('span', { class: 'pill run', text: 'Đang chạy' }) : p.state === 'done' || (x.n && x.d === x.n) ? h('span', { class: 'pill ok', text: 'Xong' }) : h('span', { class: 'pill', text: !p.on ? 'Đang tắt' : p.state === 'paused' ? 'Tạm dừng' : 'Chờ chạy' }); };
  const rank = (p) => (p.need ? 0 : p.busy || p.state === 'running' ? 1 : p.state === 'done' ? 3 : 2);
  function viewPlans() {
    const L = H.plans.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
    return [h('header', { class: 'hd' }, h('div', { class: 'sp' }, h('h1', { text: 'Plan' }), h('div', { class: 'sub', text: 'Autopilot chạy nhiều việc nối nhau' }))),
      L.length ? L.map((p) => { const x = pct(p), rt = p.proj && p.proj.tasks.find((t) => t.st === 'run'); return h('button', { class: 'pl' + (p.need ? ' need' : ''), onclick: () => go('#/p/' + p.id) }, h('div', { class: 'top' }, h('b', { text: p.name }), pill(p)), x.n ? h('div', { class: 'pb' }, h('i', { style: `width:${x.w}%` })) : null, h('small', { text: `${x.d}/${x.n} ${p.proj ? 'task' : 'bước'} xong` + (rt ? ` · ${cut(rt.title, 60)}` : p.note ? ' · ' + cut(p.note, 80) : '') })); })
        : h('div', { class: 'empty' }, I('plan', 34, 1.4), h('b', { text: 'Chưa có Plan nào' }), 'Giao việc mới bắt đầu bằng /autopilot, Claude sẽ chia thành nhiều task để bạn duyệt.')];
  }
  const TS = { wait: 'Đang chờ', run: 'Đang chạy', done: 'Xong', err: 'Lỗi', ask: 'Cần xem', part: 'Dừng giữa chừng', skip: 'Đã bỏ qua', pause: 'Tạm dừng' }, OT = new Set();
  function viewPlan1() {
    const p = H.plans.find((x) => x.id === R.id), top = (t) => h('header', { class: 'bar' }, h('button', { class: 'ib', 'aria-label': 'Quay lại', onclick: back }, I('back', 25)), h('div', { class: 'ttl' }, h('b', { class: 'el', text: t })));
    if (!p) return h('div', { class: 'view' }, top('Plan'), h('div', { class: 'empty', text: 'Plan này không còn trên máy tính.' }));
    const act = async (a, arg, ok, e) => { const b = e && e.currentTarget; if (b) b.disabled = true; buzz(10); try { await api('plan', { id: p.id, act: a, arg }); toast(ok || 'Đã gửi'); setTimeout(() => api('home').then(setHome).catch(() => {}), 500); } catch (x) { fail(x); } finally { if (b) b.disabled = false; } };
    const B = (t, a, arg, cls, ok) => (H.perm === false && /^(approve|apply|applyRun|arbApply)$/.test(a) ? h('div', { class: 'why', style: 'flex-basis:100%', text: `“${t}” chỉ bấm được trên máy tính (đang tắt duyệt từ điện thoại).` }) : h('button', { class: 'btn ' + (cls || ''), text: t, onclick: (e) => act(a, arg, ok || t, e) })), S1 = (sid, t) => (sid ? h('button', { class: 'btn', text: t, onclick: () => go('#/s/' + sid) }) : null);
    const P = p.proj, x = pct(p), out = [h('div', { style: 'display:flex;align-items:center;gap:10px;margin:18px 0 0' }, pill(p), h('span', { class: 'mut', text: `${x.d}/${x.n} ${P ? 'task' : 'bước'} xong` })), h('div', { class: 'pb' }, h('i', { style: `width:${x.w}%` }))];
    const card = (t, ...k) => out.push(h('section', { class: 'ask', style: 'margin-top:14px' }, h('div', { class: 'what' }, h('span', { text: t })), ...k)), btns = (...k) => h('div', { class: 'btns' }, ...k), qt = (t) => (t ? h('div', { class: 'quote', text: t }) : null), hd = P && P.hold;
    if (P) {
      const orch = S1(P.plannerSid, 'Mở Orchestrator');
      if (!P.approved) card('Plan đang chờ bạn duyệt', qt(P.goal), h('div', { class: 'why', text: `${P.tasks.length} task, ${P.phases.length} giai đoạn. Xem danh sách bên dưới trước khi duyệt.` }), btns(B('Duyệt và chạy', 'approve', null, 'p', 'Đã duyệt'), orch));
      for (const q of P.arbAsk || []) card('Arbiter đề xuất', h('div', { class: 'why', text: q.who }), qt(q.cause), h('div', { class: 'df' }, q.acts.map((y) => h('div', { text: '→ ' + y }))), btns(q.acts.length ? B('Áp dụng', 'arbApply', { id: q.id }, 'p', 'Đã áp dụng') : null, B('Bỏ qua', 'arbDrop', { id: q.id })));
      if (P.pending) card(P.pending.draft ? 'Claude gửi bản Plan mới' : 'Claude đề xuất sửa Plan', qt(P.pending.change), h('div', { class: 'df' }, P.pending.lines.map((l) => h('div', { class: l[0] === '+' ? 'p' : l[0] === '−' ? 'm' : '', text: l }))), P.pending.draft ? btns(B('Lấy bản mới', 'apply', null, 'p'), B('Giữ bản đang có', 'dropPending')) : btns(B('Áp dụng và chạy tiếp', 'applyRun', null, 'p'), B('Áp dụng, chưa chạy', 'apply'), B('Bỏ đề xuất', 'dropPending', null, 'd'), orch));
      else if (hd) {
        const T = { task: hd.task }, ses = S1(hd.sid, 'Mở session của task');
        ({ replan: () => card('Task xin đổi Plan', h('div', { class: 'why', text: hd.who }), qt(hd.reason), hd.proposal ? h('div', { class: 'why', text: 'Đề xuất: ' + hd.proposal }) : null, btns(B('Nhờ Claude sửa Plan', 'askPlanner', null, 'p'), B('Chạy lại task đó', 'taskRetry', T), B('Bỏ qua task', 'taskSkip', T), ses)),
          acc: () => card('Task chưa đạt tiêu chí', h('div', { class: 'why', text: `${hd.who} (tự chấm: ${hd.acc})` }), hd.text ? codeBox({ code: hd.text }) : null, btns(B('Coi như xong, chạy tiếp', 'taskDone', T, 'p'), B('Nhờ Arbiter xem', 'arbCall', T), B('Chạy lại', 'taskRetry', T), B('Nhờ Claude sửa Plan', 'askPlanner'), ses)),
          err: () => card('Task gặp lỗi', h('div', { class: 'why', text: hd.who || hd.text }), btns(hd.task ? B('Chạy lại', 'taskRetry', T, 'p') : B('Chạy tiếp', 'resume', null, 'p'), hd.task ? B('Bỏ qua task', 'taskSkip', T) : null, ses)),
          stopped: () => card('Task bị dừng giữa chừng', h('div', { class: 'why', text: hd.who }), btns(hd.sid ? B('Làm tiếp', 'taskCont', T, 'p') : null, B('Chạy lại từ đầu', 'taskRetry', T), B('Bỏ qua task', 'taskSkip', T), ses)),
          cp: () => card('Dừng để bạn xem', h('div', { class: 'why', text: `Vừa xong ${hd.who}.` }), btns(B('Chạy tiếp', 'resume', null, 'p'), ses)),
          designchg: () => card('Design đã đổi từ lúc lập Plan', h('div', { class: 'df' }, (hd.items || []).map((y) => h('div', { text: '~ ' + y }))), btns(B('Nhờ Claude sửa Plan', 'designAnalyze', null, 'p'), B('Bỏ qua, chạy tiếp', 'resume'), B('Ghi nhận, không sửa', 'designAccept'))),
          planning: () => card('Đang chờ Claude sửa Plan', qt(hd.reason), btns(orch, B('Kiểm tra lại', 'recheck'), B('Huỷ, chạy như cũ', 'resume'))),
          check: () => card('Đang kiểm tra design có đổi không', btns(P.checking ? null : B('Bỏ qua, chạy tiếp', 'skipCheck', null, 'p'))) }[hd.kind] || (() => card('Đang tạm dừng', h('div', { class: 'why', text: p.note || 'Một số task cần bạn xem.' }), btns(B('Chạy tiếp', 'resume', null, 'p')))))();
      } else if (P.approved) out.push(h('div', { class: 'btns', style: 'margin-top:12px' }, p.state === 'running' || (p.state === 'paused' && p.resumeAt) ? B('Dừng Plan', 'stop', null, '', 'Đã dừng') : x.d < x.n ? B('Chạy tiếp', 'run', null, 'p') : null, orch), p.note ? h('p', { class: 'mut', style: 'margin-top:10px', text: p.note }) : null);
      if (P.arbNow) out.push(h('div', { class: 'st', style: 'padding-top:14px' }, h('span', { class: 'spin' }), `Arbiter đang xem ${P.arbNow.who}`));
      for (const ph of P.phases) { const L = P.tasks.filter((t) => t.phase === ph.ph); if (!L.length) continue; out.push(h('div', { class: 'sec', text: ph.name }), h('div', { class: 'list' }, L.map((t) => { const open = OT.has(t.id), e = h('div', { class: 'tk' }, h('button', { 'aria-expanded': open, onclick: () => { open ? OT.delete(t.id) : OT.add(t.id); soft2(); } }, t.st === 'run' ? h('span', { class: 'spin' }) : h('span', { class: 'n s-' + t.st }, t.st === 'done' ? I('check', 15, 3) : String(t.no)), h('span', { style: 'min-width:0' }, h('span', { style: 'font-weight:500;line-height:1.35;display:block', text: t.title }), h('span', { class: 'mut', text: `${TS[t.st] || t.st} · ${t.model} ${t.effort || ''}` })))); if (open) e.append(t.why ? h('p', { class: 'mut', style: 'margin:6px 0 0 36px', text: t.why }) : '', h('div', { class: 'btns' }, S1(t.sid, 'Mở session'), !['run', 'wait'].includes(t.st) ? B('Chạy lại', 'taskRetry', { task: t.id, only: true }) : null, ['wait', 'ask', 'err', 'part'].includes(t.st) ? B('Bỏ qua', 'taskSkip', { task: t.id, only: true }) : null)); return e; }))); }
    } else {
      const run = ['running', 'waiting'].includes(p.state) || (p.state === 'paused' && p.resumeAt);
      if (p.missed) card('Plan này bị lỡ giờ chạy', btns(B('Chạy bù ngay', 'missedRun', null, 'p'), B('Bỏ qua lần này', 'missedSkip'))); else out.push(h('div', { class: 'btns', style: 'margin-top:12px' }, run ? B('Dừng', 'stop') : B(p.state === 'paused' ? 'Chạy tiếp' : 'Chạy ngay', 'run', null, 'p'), B(p.on ? 'Tắt Plan' : 'Bật Plan', 'toggle')));
      out.push(h('p', { class: 'mut', style: 'margin-top:12px', text: [p.trig, p.status, p.note].filter(Boolean).join(' · ') }), h('div', { class: 'sec', text: 'Các bước' }), h('div', { class: 'list' }, p.steps.map((s, i) => h('div', { class: 'tk' }, h('button', { onclick: () => s.sid && go('#/s/' + s.sid) }, s.st === 'run' ? h('span', { class: 'spin' }) : h('span', { class: 'n s-' + s.st, text: i + 1 }), h('span', { style: 'min-width:0' }, h('span', { style: 'display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden', text: s.prompt || '(chưa có nội dung)' }), h('span', { class: 'mut', text: TS[s.st] || '' })))))));
    }
    return h('div', { class: 'view' }, top(p.name), h('div', { class: 'scroll', style: 'padding-bottom:calc(var(--sb) + 30px)' }, out));
  }
  const soft2 = () => { const sc = $app.querySelector('.scroll'), y = sc.scrollTop; render(''); $app.querySelector('.scroll').scrollTop = y; };

  // =====================================================================
  // MÁY
  // =====================================================================
  function viewPc() {
    const seg = (k, opts) => h('div', { class: 'seg', role: 'group' }, opts.map(([v, t]) => h('button', { class: LS.get(k, '') === v ? 'on' : '', 'aria-pressed': LS.get(k, '') === v, text: t, onclick: () => { LS.set(k, v); look(); soft2(); } })));
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent), app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return [h('header', { class: 'hd' }, h('div', { class: 'sp' }, h('h1', { class: 'el', text: H.host || 'Máy tính' }), h('div', { class: 'sub' }, h('span', { class: 'dot ' + (online ? 'on' : 'off') }), online ? 'Đang kết nối' : 'Mất kết nối'))),
      h('div', { class: 'sec', style: 'margin-top:6px', text: 'Đã dùng' }), h('div', { class: 'list' }, H.lim.length ? H.lim.map((l) => h('div', { class: 'lim' }, h('div', { class: 'r' }, h('span', { text: l.g === 'session' ? 'Giới hạn 5 giờ' : 'Giới hạn tuần' + (l.l && l.l !== 'Tất cả model' ? ' · ' + l.l : '') }), h('b', { text: l.p + '%' })), h('div', { class: 'pb' }, h('i', { class: l.p >= 85 ? 'hot' : '', style: `width:${Math.min(100, l.p)}%` })), l.r ? h('span', { class: 'mut', text: 'Hồi lại lúc ' + when(l.r) }) : null)) : h('div', { class: 'lim mut', text: 'Chưa có số liệu. Máy tính sẽ cập nhật khi Claude chạy.' })),
      app ? null : [h('div', { class: 'sec', text: 'Đưa ra màn hình chính' }), h('div', { class: 'list' }, h('div', { class: 'set' }, ios ? 'Trong Safari, bấm nút Chia sẻ rồi chọn "Thêm vào MH chính". Nếu biểu tượng mới hỏi mã, lấy mã khác ở máy tính: Cài đặt › Điện thoại.' : 'Trong Chrome, bấm nút ⋮ ở góc trên rồi chọn "Thêm vào màn hình chính".'))],
      h('div', { class: 'sec', text: 'Giao diện' }), h('div', { class: 'list' }, h('div', { class: 'set' }, h('b', { text: 'Màu nền' }), seg('theme', [['', 'Theo máy'], ['light', 'Sáng'], ['dark', 'Tối']])), h('div', { class: 'set' }, h('b', { text: 'Cỡ chữ' }), seg('size', [['s', 'Nhỏ'], ['', 'Vừa'], ['l', 'Lớn']]))),
      h('div', { class: 'sec', text: 'Kết nối' }), h('div', { class: 'list' }, h('div', { class: 'set' }, h('b', { text: H.me ? H.me.name : 'Điện thoại này' }), h('p', { class: 'mut', text: 'Ai mở được trang này là ra lệnh được cho Claude trên máy tính. Hãy đặt khoá màn hình cho điện thoại.' })), h('button', { class: 'it', style: 'color:var(--err)', onclick: () => sheet('Ngắt điện thoại này?', h('div', {}, h('p', { class: 'mut', style: 'margin-bottom:16px', text: 'Muốn dùng lại thì lấy mã mới trên máy tính.' }), h('div', { class: 'btns' }, h('button', { class: 'btn', text: 'Để sau', onclick: closeSheet }), h('button', { class: 'btn d', text: 'Ngắt kết nối', onclick: async () => { try { await api('leave', {}); } catch {} closeSheet(); unpaired(); } })))) }, I('out', 21), 'Ngắt điện thoại này'))];
  }

  // =====================================================================
  // GHÉP MÁY
  // =====================================================================
  const guess = () => { const u = navigator.userAgent, m = /Android [\d.]+; ([^;)]+)/.exec(u); return /iPhone/.test(u) ? 'iPhone' : /iPad|Macintosh.*Mobile/.test(u) ? 'iPad' : m && !/^K$/.test(m[1].trim()) ? m[1].replace(/ Build.*/, '').trim() : /Android/.test(u) ? 'Điện thoại Android' : 'Trình duyệt'; };
  function unpaired() { if (PAIR) return; PAIR = true; if (es) es.close(); es = null; H = null; C = null; seenAsk = null; pairView(''); }
  function pairView(err) {
    const cd = h('input', { class: 'fld cd', maxlength: 9, placeholder: 'ABCD 2345', autocomplete: 'one-time-code', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Mã kết nối', enterkeyhint: 'go' }), er = h('div', { class: 'er', role: 'alert', text: err || '' }), ok = h('button', { class: 'btn p w', text: 'Kết nối' });
    const f = h('form', { onsubmit: (e) => { e.preventDefault(); if (cd.value.replace(/[^a-z0-9]/gi, '').length < 8) { er.textContent = 'Mã có 8 ký tự.'; return cd.focus(); } doPair(cd.value); } }, cd, er, ok);
    cd.oninput = () => { const v = cd.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); cd.value = v.length > 4 ? v.slice(0, 4) + ' ' + v.slice(4) : v; er.textContent = ''; if (v.length === 8) doPair(v); };
    const doPair = async (c) => { if (ok.disabled) return; ok.disabled = true; ok.textContent = 'Đang kết nối…'; try { await api('pair', { code: c, name: guess() }); cd.blur(); LS.set('t0', Date.now()); PAIR = false; splash(); start(); } catch (e) { ok.disabled = false; ok.textContent = 'Kết nối'; er.textContent = e.message; cd.value = ''; buzz(60); } };
    $app.replaceChildren(h('div', { class: 'pair' }, h('div', { class: 'logo', svg: LOGO }), h('h1', { text: 'Kết nối với máy tính' }), h('p', { text: 'Trên máy tính, mở Claude GUI, vào Cài đặt › Điện thoại rồi bấm Thêm điện thoại để lấy mã.' }), f, h('a', { class: 'btn t how', href: '/huong-dan/', text: 'Xem hướng dẫn' })));
    return doPair;
  }
  function splash(e) { $app.replaceChildren(h('div', { class: 'pair' }, h('div', { class: 'logo', svg: LOGO }), e ? [h('h1', { text: 'Chưa nối được' }), h('p', { text: e }), h('p', { style: 'margin-top:8px', text: 'Kiểm tra máy tính đang bật và Claude GUI đang mở. Trang tự thử lại.' })] : h('p', { text: 'Đang nối với máy tính…' }))); }
  async function start() { try { const x = await api('home'); online = true; setHome(x); connect(); } catch (e) { if (!PAIR) { splash(e.message); clearTimeout(reT); reT = setTimeout(start, 3000); } } }
  // mã nằm sau dấu # nên không đi lên máy chủ; đọc xong xoá khỏi thanh địa chỉ
  const pc = /[#&]p=([A-Z0-9]{8})/i.exec(location.hash);
  if (pc) { history.replaceState(null, '', '/'); splash(); (async () => { try { const x = await fetch('/api/home'); if (x.ok) return start(); } catch {} PAIR = true; pairView('')(pc[1]); })(); } else { splash(); start(); }
})();
