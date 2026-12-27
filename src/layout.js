'use strict';
// Layout tự xếp (kiểu Unity): kéo tab để dời khung, ghép tab, đổi cỡ, mẫu có sẵn, lưu mẫu riêng. Phần tính toán ở layout-core.js.
// Không chuyển phần tử sang chỗ khác (webview sẽ tải lại, terminal mất cỡ): mọi khung giữ nguyên chỗ trong DOM, chỉ đặt vị trí bằng
// biến CSS. "Mặc định" = tắt hẳn, app chạy đúng như trước. Khung đang đóng vẫn giữ chỗ trong cây, mở lại là về đúng chỗ cũ.
(() => {
  const CG = window.CG, L = window.CGLayoutCore; if (!CG || !L) return;
  const { $, h, svg, icon, toast } = CG, S = () => CG.S, goc = document.documentElement;
  const Y = { bat: false, tree: null, id: '', khoa: false, max: null, hist: [], view: null, rects: [], khung: new Map(), no: 0, luot: 0, mo: '', truoc: null, phien: {}, san: false, keo: false };
  const app = $('#app'), main = $('#main'), A = () => CG.app;
  const an = (e) => !e || e.classList.contains('hidden') || e.classList.contains('cg-mini');
  const phu = (id) => { const i = +id[4] - 2, ds = A().sidePanes(); while (ds.length <= i) A().addSidePane(); return ds[i]; };
  const phuCo = (id) => A().sidePanes()[+id[4] - 2];

  const PHANG = new Set(['dong', 'bang80', 'hem']); // chất liệu vẽ cảnh ở chân khung: dải tiêu đề thấp quá nên để phẳng

  // ---------- các khung ----------
  const K = {
    sess: { ten: 'Session', ic: 'list', el: () => $('#sidebar'), mo: () => !app.classList.contains('sb-hidden'), dat: (v) => app.classList.toggle('sb-hidden', !v) },
    chat: { ten: 'Chat', ic: 'message', el: () => $('#chat-col'), mo: () => true, dat() {} },
    prev: { ten: 'Preview', ic: 'eye', el: () => $('#viewer'), dat: (v) => CG.viewer && CG.viewer.setOpen(v) },
    ct: { ten: 'Chi tiết', ic: 'fileDiff', el: () => $('#details'), dat: (v) => { S().settings.showDetails = v; $('#details').classList.toggle('hidden', !v); A().toggleDetails(v); } },
    term: { ten: 'Terminal', ic: 'terminal', el: () => $('#term-panel'), dat: (v) => A().toggleTerminal(v) },
    nb: { ten: 'Sổ tài liệu', ic: 'book', el: () => $('#nb-col'), dat: (v) => CG.nb && CG.nb.toggle(v) },
    kb: { ten: 'Kanban', ic: 'columns', el: () => $('#kb-page'), dat: (v) => CG.kanban && CG.kanban.show(v, true) },
    auto: { ten: 'Autopilot', ic: 'clock', el: () => $('#sched-page'), dat: (v) => CG.sched && (v ? CG.sched.open() : CG.sched.close(true)) },
    tm: { ten: 'Thư mục máy', ic: 'folder', el: () => $('#tm-col'), dat: (v) => CG.thuMuc && CG.thuMuc.show(v) },
    mod: { ten: 'Mod', ic: 'plug', el: () => $('#mod-pane'), dat: () => {} },
  };
  for (const id of ['chat2', 'chat3', 'chat4']) K[id] = { ten: 'Chat', ic: 'message', el: () => (phuCo(id) ? phuCo(id).col : null), dat: (v) => { const P = v ? phu(id) : phuCo(id); if (!P) return; if (!v) return A().closeSide(P); P.giu = true; A().updateSide(P, true); } };
  const mo = (id) => { const k = K[id]; return k.mo ? k.mo() : !an(k.el()); };
  const conv = (id) => (id === 'chat' ? S().active : L.isChat(id) ? (phuCo(id) || {}).conv : null);
  const ten = (id) => { const c = conv(id); return c ? c.title || (c.count ? 'Session' : 'Session mới') : id === 'chat' ? 'Chat' : L.isChat(id) ? 'Chọn session' : K[id].ten; };
  const cham = (id) => { const c = conv(id); return !c ? '' : c.busy ? (c.perms.size ? 'wait' : 'run') : c.perms.size ? 'wait' : 'co'; };
  const trang = (id) => id === 'kb' || id === 'auto'; // trang phủ: chỉ thành khung khi layout có chỗ cho nó

  // ---------- lưu ----------
  const own = () => ((S().settings.layout || {}).own || []), tatCa = () => [...L.PRESETS, ...own()], goi = () => tatCa().find((x) => x.id === Y.id);
  let hen = 0;
  const luuNgay = (p) => CG.saveSettings({ layout: { ...(S().settings.layout || {}), ...p } });
  function luu() { clearTimeout(hen); hen = setTimeout(() => luuNgay({ id: Y.bat ? Y.id : '', bat: Y.bat, tree: Y.bat ? Y.tree : null, khoa: Y.khoa, mo: Y.bat ? L.ids(Y.tree).filter(mo) : [], phien: Y.phien, truoc: Y.truoc }), 350); }
  const khac = () => { if (!Y.bat) return false; const b = goi(); return !b || L.shape(L.valid(b.tree)) !== L.shape(Y.tree); };

  // ---------- lịch sử ----------
  const chup = () => ({ bat: Y.bat, id: Y.id, tree: Y.tree && L.clone(Y.tree), mo: Y.bat ? L.PANES.filter((x) => K[x].el() && mo(x)) : null });
  function nho() { Y.hist.push(chup()); if (Y.hist.length > 40) Y.hist.shift(); }
  function sua(fn) { nho(); Y.max = null; const o = { tree: Y.tree }; fn(o); Y.tree = L.valid(o.tree); nhanKhung(); ve(true); luu(); }
  function undo() { const x = Y.hist.pop(); if (!x) return; Y.luot++; if (!x.bat) return tat(); Y.max = null; if (!Y.bat) bat(); Y.tree = x.tree; Y.id = x.id; nhanKhung(); dongBo(x.mo); ve(true); luu(); }
  // khung nào đang ở nhóm nào thì nhóm mới dùng lại khung vỏ cũ → khung trượt sang chỗ mới thay vì nháy
  function nhanKhung() { const cu = new Map(); for (const [g, f] of Y.khung) cu.set(f.dataset.on, [g, f]); const moi = new Map(); for (const g of L.groups(Y.tree)) { const x = Y.khung.has(g) ? [g, Y.khung.get(g)] : cu.get(g.on); if (x && ![...moi.values()].includes(x[1])) moi.set(g, x[1]); } for (const [, f] of Y.khung) if (![...moi.values()].includes(f)) f.remove(); Y.khung = moi; }

  // ---------- bật / tắt / áp mẫu ----------
  let lop = null, tren = null;
  function bat() {
    if (Y.bat) return; Y.truoc = ['sess', 'prev', 'ct', 'term', 'nb', 'tm', 'chat2'].filter((x) => K[x].el() && mo(x)); Y.bat = true;
    lop = h('div', { id: 'lay' }); tren = h('div', { id: 'lay-tren' }); app.prepend(lop); app.append(tren); goc.classList.add('lay'); if (CG.skin) CG.skin.viTri();
  }
  function tat(im) {
    if (!Y.bat) return; Y.luot++; Y.bat = false; Y.id = ''; Y.tree = null; Y.max = null; goc.classList.remove('lay'); lop.remove(); tren.remove(); lop = tren = null; Y.khung.clear(); Y.rects = [];
    for (const id of L.PANES) { const e = K[id].el(); if (e) { e.classList.remove('lay-p', 'lay-an'); for (const v of ['x', 'y', 'w', 'h']) e.style.removeProperty('--l' + v); } }
    const t = Y.truoc || ['sess']; for (const P of A().sidePanes()) if (P.giu || (P.i && P.conv)) A().closeSide(P);
    if (CG.kanban) CG.kanban.show(false); if (CG.sched) CG.sched.close(true); for (const id of ['sess', 'prev', 'ct', 'term', 'nb', 'tm']) if (K[id].el() && mo(id) !== t.includes(id)) K[id].dat(t.includes(id));
    Y.mo = ''; nut(); if (CG.skin) CG.skin.viTri(); dispatchEvent(new Event('resize')); if (CG.skinHanh) CG.skinHanh.layout(); luu(); if (!im) toast('Đã về layout mặc định.');
  }
  // mở đúng các khung có trong danh sách, đóng khung còn lại
  function dongBo(ds) { for (const id of L.PANES) { if (id === 'chat' || id === 'mod') continue; const v = ds.includes(id); if (v !== !!(K[id].el() && mo(id))) K[id].dat(v); } }
  function apply(m, o = {}) {
    if (!m.id) { if (Y.bat) { nho(); tat(true); thongBao(m.name); } return; }
    nho(); Y.luot++; const moiBat = !Y.bat; bat(); Y.max = null; Y.id = m.id; Y.tree = L.valid(L.clone(m.tree)); nhanKhung(); const ids = L.ids(Y.tree); dongBo(ids); ve(!moiBat); if (!(CG.skinHanh && CG.skinHanh.layout()) && moiBat && CG.motion && CG.motion.on()) for (const f of Y.khung.values()) f.animate([{ opacity: 0 }, { opacity: 1 }], 260);
    dienChat(ids); luu(); if (!o.im) thongBao(m.name);
  }
  const thongBao = (t) => { document.querySelectorAll('.toast.lay-bao').forEach((x) => x.remove()); toast(`Đã chuyển sang “${t}”`, 'lay-bao', { label: 'Hoàn tác', fn: undo }); };
  // khung chat còn trống thì tự đưa session vào: đang chạy / chờ bạn trước, rồi mới nhất
  // đổi mẫu khác trong lúc còn đang nạp thì thôi, đừng nhét session của mẫu cũ vào mẫu mới
  async function dienChat(ids) {
    const my = Y.luot, con = () => Y.bat && my === Y.luot;
    for (const id of ids) { if (!con()) return; if (!L.isChat(id) || id === 'chat') continue; const P = phu(id); if (P.conv) continue; const co = new Set([S().active, ...A().sidePanes().map((x) => x.conv)].filter(Boolean).map((c) => c.sid)); const ds = A().sessionItems(true).filter((it) => !co.has(it.id)).sort((a, b) => !!(b.conv && (b.conv.busy || b.conv.perms.size)) - !!(a.conv && (a.conv.busy || a.conv.perms.size)) || b.mtime - a.mtime); const it = Y.phien[id] && ds.find((x) => x.id === Y.phien[id]) || ds[0]; if (it) await A().openSide(it, P, () => con() && P.giu && !P.conv).catch(() => {}); else A().updateSide(P, true); }
  }
  // xếp từ màn hình đang thấy (đang ở mặc định mà muốn tự kéo)
  function tuManHinh() {
    const r = (id) => { const e = K[id].el(); return e && mo(id) ? e.offsetWidth : 0; }, giua = ['chat', 'chat2', 'nb', 'tm', 'prev', 'ct'].filter((id) => r(id)), hang = giua.length > 1 ? L.row(giua.map(r), ...giua.map((x) => L.g(x))) : L.g('chat');
    const t = r('term'), cot = t ? L.col([main.offsetHeight - K.term.el().offsetHeight, K.term.el().offsetHeight], hang, L.g('term')) : hang; return r('sess') ? L.row([r('sess'), innerWidth - r('sess')], L.g('sess'), cot) : cot;
  }

  // ---------- vẽ ----------
  const dat = (e, x, y, w, H) => { const s = e.style; s.setProperty('--lx', Math.round(x) + 'px'); s.setProperty('--ly', Math.round(y) + 'px'); s.setProperty('--lw', Math.max(0, Math.round(x + w) - Math.round(x)) + 'px'); s.setProperty('--lh', Math.max(0, Math.round(y + H) - Math.round(y)) + 'px'); };
  function ve(dong) {
    if (!Y.bat) return; const W = app.clientWidth, H = app.clientHeight; if (!W || !H) return;
    for (const id of L.PANES) if (!trang(id) && K[id].el() && mo(id) && !L.groupOf(Y.tree, id)) { const o = { tree: Y.tree }; L.add(o, id); Y.tree = o.tree; }
    const le = Math.max(6, Math.min(14, parseFloat(getComputedStyle(goc).getPropertyValue('--le')) || 6)), khe = Y.khe = Math.max(L.GAP, Math.round(le * .75)), TB = 42, dinh = le + TB + khe, dem = parseFloat(getComputedStyle(goc).getPropertyValue('--lay-dem')) || 0; // dem: bề dày viền của kiểu (đồng thau, đường khâu…)
    const cu = new Map(); if (dong && CG.motion && CG.motion.on()) for (const r of Y.rects) cu.set(r.goc, r);
    Y.view = L.open(Y.tree, (id) => !!K[id].el() && mo(id)) || { ...L.g('chat'), goc: L.groupOf(Y.tree, 'chat') };
    let { gs, sp } = L.measure(Y.view, le, dinh, W - le * 2, H - dinh - le, khe); const mx = Y.max && gs.find((r) => r.n.goc === Y.max); if (mx) { gs = [{ n: mx.n, x: le, y: dinh, w: W - le * 2, h: H - dinh - le }]; sp = []; } else Y.max = null;
    let dau = lop.querySelector('.lay-dau'); if (!dau) { dau = h('div', { class: 'lay-g lay-dau', id: 'lay-g-dau' }); lop.append(dau); } dat(dau, le, le, W - le * 2, TB); dat($('#titlebar'), le, le, W - le * 2, TB);
    const thay = new Set(), mot = gs.length === 1 && gs[0].n.tabs.length === 1 && !mx, HE = (mot ? 0 : L.HEAD) + dem; Y.rects = gs.map((r) => ({ ...r, goc: r.n.goc }));
    for (const r of Y.rects) {
      let f = Y.khung.get(r.goc); if (!f) { f = h('section', { class: 'lay-g', id: 'lay-g-' + ++Y.no }); Y.khung.set(r.goc, f); lop.append(f); } if (!f.isConnected) lop.append(f);
      f.dataset.k = L.isChat(r.n.on) ? 'chat' : r.n.on; f.dataset.on = r.n.on; f.classList.toggle('sk-ben', r.n.on === 'sess'); f.classList.toggle('tran', mot); dat(f, r.x, r.y, r.w, r.h); dauKhung(f, r, mot);
      for (const id of r.n.tabs) { const e = K[id].el(); thay.add(id); e.classList.add('lay-p'); e.classList.toggle('lay-an', id !== r.n.on); dat(e, r.x + 1 + dem, r.y + HE, r.w - 2 - dem * 2, r.h - HE - 1 - dem); }
      const c = cu.get(r.goc); if (c && (Math.abs(c.x - r.x) > 3 || Math.abs(c.y - r.y) > 3)) for (const e of [f, K[r.n.on].el()]) e.animate([{ transform: `translate(${c.x - r.x}px,${c.y - r.y}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    for (const [g, f] of Y.khung) if (!Y.rects.some((r) => r.goc === g)) f.remove();
    for (const id of L.PANES) if (!thay.has(id)) { const e = K[id].el(); if (e) { e.classList.toggle('lay-an', e.classList.contains('lay-p') && !trang(id) && mo(id)); if (trang(id)) e.classList.remove('lay-p', 'lay-an'); } }
    lop.querySelectorAll('.lay-sp').forEach((x) => { if (x !== Y.sp) x.remove(); }); if (!Y.keo) for (const s of sp) lop.append(vach(s)); else Y.vachMoi = sp;
    lop.classList.toggle('khoa', Y.khoa);
    // các trang phủ (Autopilot, Skill, Kanban khi chưa có chỗ riêng) che vùng làm việc, chừa lại khung Session nếu nó nằm sát mép
    const ss = Y.rects.find((r) => r.n.on === 'sess' && r.h > H - dinh - le - 4), v = { x: le, w: W - le * 2 }; if (ss && ss.x < le + 2) { v.x += ss.w + khe; v.w -= ss.w + khe; } else if (ss && ss.x + ss.w > W - le - 2) v.w -= ss.w + khe;
    for (const [n, val] of [['--ox', v.x], ['--oy', dinh], ['--ow', v.w], ['--oh', H - dinh - le]]) main.style.setProperty(n, Math.round(val) + 'px');
    Y.mo = ky(); nut(); if (CG.skin) CG.skin.poke(dong ? 420 : 120);
    // đang ở cuối cuộc trò chuyện thì đổi cỡ xong vẫn ở cuối
    if (S().stick) { const s = $('#scroller'); s.scrollTop = s.scrollHeight; } for (const P of A().sidePanes()) if (P.conv && P.stick) P.sc.scrollTop = P.sc.scrollHeight;
  }
  function dauKhung(f, r, mot) {
    const k = mot ? '' : JSON.stringify([r.n.tabs.map((id) => [id, ten(id), cham(id)]), r.n.on, !!Y.max, Y.khoa]); if (f._k === k) return; f._k = k; if (mot) { f.replaceChildren(); return; }
    const phuNay = L.isChat(r.n.on) && r.n.on !== 'chat' ? phuCo(r.n.on) : null, nutNho = (ic, t, fn, cls = '') => h('button', { class: 'icon-btn sm ' + cls, title: t, html: svg(ic, 14), onclick: fn });
    const more = nutNho('moreH', 'Dời, tách, đóng khung này', () => menuKhung(r.n.on, r, more)); more.dataset.popAnchor = '';
    f.replaceChildren(h('div', { class: 'lay-h' }, h('div', { class: 'lay-tabs', role: 'tablist' }, r.n.tabs.map((id) => {
      const d = cham(id), b = h('button', { class: 'lay-tab', role: 'tab', 'aria-selected': String(r.n.on === id), 'data-id': id, title: ten(id) + '\nKéo để dời khung, bấm đúp để phóng to, chuột phải để xem thêm' }, d && d !== 'co' ? h('span', { class: 'st ' + d }) : icon(K[id].ic, 13), h('span', { class: 'ellipsis', text: ten(id) }));
      b.onpointerdown = (e) => keoTab(e, id, b); b.onclick = () => { if (b._keo) return; if (r.goc.on !== id) { r.goc.on = id; ve(); luu(); } }; b.ondblclick = () => phongTo(r.goc); b.oncontextmenu = (e) => { e.preventDefault(); menuKhung(id, r, CG.pointAnchor(e.clientX, e.clientY)); }; return b;
    })), phuNay && phuNay.conv ? [nutNho('swap', 'Đưa session này sang khung chat chính', () => A().activate(phuNay.conv)), (() => { const b = nutNho('list', 'Đổi session trong khung này', () => A().sideMenu(b, phuNay)); b.dataset.popAnchor = ''; return b; })()] : null, more, nutNho(Y.max ? 'minus' : 'maximize', Y.max ? 'Thu lại' : 'Phóng to khung này', () => phongTo(r.goc))));
  }
  const phongTo = (g) => { Y.max = Y.max ? null : g; ve(true); };
  // tên session, chấm trạng thái đổi → chỉ vẽ lại đầu khung
  function nhip() { if (!Y.bat || document.hidden || Y.keo) return; const mot = Y.rects.length === 1 && Y.rects[0].n.tabs.length === 1 && !Y.max; for (const r of Y.rects) { const f = Y.khung.get(r.goc); if (f) dauKhung(f, r, mot); } nut(); }
  setInterval(nhip, 600);

  // ---------- vạch chia ----------
  function vach(s) {
    const e = h('div', { class: 'lay-sp ' + (s.row ? 'x' : 'y'), role: 'separator', tabindex: Y.khoa ? '-1' : '0', 'aria-orientation': s.row ? 'vertical' : 'horizontal', title: 'Kéo để đổi cỡ, bấm đúp để chia đều' }); dat(e, s.x, s.y, s.w, s.h); e._s = s;
    e.onpointerdown = (ev) => {
      if (Y.khoa || ev.button) return; ev.preventDefault(); nho(); const s0 = e._s, p0 = s0.row ? ev.clientX : ev.clientY, cls = s0.row ? 'resizing-h' : 'resizing-v'; document.body.classList.add(cls, 'lay-keo'); Y.keo = true; Y.sp = e; let raf = 0, p = p0;
      const mv = (x) => { p = s0.row ? x.clientX : x.clientY; if (!raf) raf = requestAnimationFrame(() => { raf = 0; L.resize(s0.n, s0.i, s0.px, s0.px[s0.i] + p - p0); ve(); const m = (Y.vachMoi || []).find((q) => q.n.goc === s0.n.goc && q.i === s0.i); if (m) dat(e, m.x, m.y, m.w, m.h); }); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); cancelAnimationFrame(raf); if (p !== p0) L.resize(s0.n, s0.i, s0.px, s0.px[s0.i] + p - p0); else Y.hist.pop(); document.body.classList.remove(cls, 'lay-keo'); Y.keo = false; Y.sp = null; e.remove(); ve(); luu(); dispatchEvent(new Event('resize')); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
    const chinh = (a) => { nho(); L.resize(s.n, s.i, s.px, a); ve(); luu(); };
    e.ondblclick = () => { if (!Y.khoa) chinh((s.px[s.i] + s.px[s.i + 1]) / 2); };
    e.onkeydown = (ev) => { const d = { ArrowLeft: -24, ArrowUp: -24, ArrowRight: 24, ArrowDown: 24 }[ev.key]; if (!d || Y.khoa) return; ev.preventDefault(); const i = [...lop.querySelectorAll('.lay-sp')].indexOf(e); chinh(s.px[s.i] + d); const x = lop.querySelectorAll('.lay-sp')[i]; if (x) x.focus(); };
    return e;
  }

  // ---------- kéo tab ----------
  // 8 đích ở mép cửa sổ (4 cạnh, 4 góc) hiện ra khi đang kéo; thả lên một khung thì ghép tab hoặc đặt cạnh khung đó
  const NEO = { tl: 'Góc trên trái', top: 'Cả cạnh trên', tr: 'Góc trên phải', left: 'Cả cạnh trái', right: 'Cả cạnh phải', bl: 'Góc dưới trái', bottom: 'Cả cạnh dưới', br: 'Góc dưới phải' }, CANH = { left: 'Đặt bên trái', right: 'Đặt bên phải', top: 'Đặt phía trên', bottom: 'Đặt phía dưới' };
  const DW = 46, DH = 40, vungCay = () => { const a = Y.rects, x = Math.min(...a.map((r) => r.x)), y = Math.min(...a.map((r) => r.y)); return { x, y, w: Math.max(...a.map((r) => r.x + r.w)) - x, h: Math.max(...a.map((r) => r.y + r.h)) - y }; };
  const viTriNeo = () => { const v = vungCay(), k = 7, X = [v.x + k, v.x + (v.w - DW) / 2, v.x + v.w - DW - k], T = [v.y + k, v.y + (v.h - DH) / 2, v.y + v.h - DH - k]; return { tl: [X[0], T[0]], top: [X[1], T[0]], tr: [X[2], T[0]], left: [X[0], T[1]], right: [X[2], T[1]], bl: [X[0], T[2]], bottom: [X[1], T[2]], br: [X[2], T[2]] }; };
  // xem trước = thử đặt trên bản sao của cây rồi đo lại, nên ô sáng luôn đúng chỗ khung sẽ nằm
  function thuDat(id, d) {
    const o = { tree: L.clone(Y.tree) }, moc = d.grp && d.grp.tabs.find((t) => t !== id); if (d.grp && !moc) return null; L.place(o, id, { ...d, grp: moc ? L.groupOf(o.tree, moc) : null }); const g = L.groupOf(o.tree, id), v = vungCay(), khe = Y.khe || L.GAP;
    const r = L.measure(L.open(o.tree, (x) => x === id || (!!K[x].el() && mo(x))), v.x, v.y, v.w, v.h, khe).gs.find((q) => q.n.goc === g); return r ? [r.x, r.y, r.w, r.h] : null;
  }
  function dich(x, y, id) {
    const W = app.clientWidth, H = app.clientHeight, a = Y.rects; if ((a.length === 1 && a[0].n.tabs.length === 1) || x < -20 || y < 0 || x > W + 20 || y > H + 20) return null;
    const v = vungCay(), N = viTriNeo(), G = 8, E = 14, z = Object.keys(N).find((k) => x > N[k][0] - G && x < N[k][0] + DW + G && y > N[k][1] - G && y < N[k][1] + DH + G) || (x < v.x + E ? 'left' : x > v.x + v.w - E ? 'right' : y > v.y + v.h - E ? 'bottom' : y < v.y && y > v.y - 26 ? 'top' : '');
    if (z) { const d = { zone: z, edge: true }, box = thuDat(id, d); return box && { ...d, box: [...box, NEO[z]] }; }
    const r = a.find((q) => x >= q.x - 5 && x <= q.x + q.w + 5 && y >= q.y - 5 && y <= q.y + q.h + 5); if (!r) return null; const minh = r.n.tabs.length === 1 && r.n.tabs[0] === id;
    if (y < r.y + L.HEAD) { if (minh) return null; let at = 0, lx = r.x + 4; for (const t of Y.khung.get(r.goc).querySelectorAll('.lay-tab')) { const b = t.getBoundingClientRect(); if (x > b.left + b.width / 2) { at = r.goc.tabs.indexOf(t.dataset.id) + 1; lx = b.right + 1; } } return { zone: 'tab', grp: r.goc, at, box: [lx - 2, r.y + 4, 4, L.HEAD - 8, ''] }; }
    if (minh) return null; const u = (x - r.x) / r.w, t = (y - r.y - L.HEAD) / (r.h - L.HEAD), [c, m] = Object.entries({ left: u, right: 1 - u, top: t, bottom: 1 - t }).sort((p, q) => p[1] - q[1])[0];
    if (m > .28) return { zone: 'tab', grp: r.goc, box: [r.x, r.y, r.w, r.h, 'Ghép thành tab'] }; const box = thuDat(id, { zone: c, grp: r.goc }); return box && { zone: c, grp: r.goc, box: [...box, CANH[c]] };
  }
  const hinhNeo = (z) => h('i', { class: 'lay-nh n-' + z });
  function keoTab(e, id, b) {
    if (e.button) return; const x0 = e.clientX, y0 = e.clientY; b._keo = false; let ma = null, vung = null, cur = null, neo = {}; const hanh = CG.skinHanh;
    const mv = (ev) => {
      if (!ma) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; if (Y.khoa) { xong(); return toast('Layout đang khoá.', '', { label: 'Mở khoá', fn: () => khoa(false) }); }
        b._keo = true; if (Y.max) { Y.max = null; ve(); } ma = h('div', { class: 'lay-ma' }, icon(K[id].ic, 13), h('span', { class: 'ellipsis', text: ten(id) })); vung = h('div', { class: 'lay-vung' }, h('span')); tren.append(vung, ma); for (const [k, p] of Object.entries(viTriNeo())) { neo[k] = h('div', { class: 'lay-neo', style: { left: p[0] + 'px', top: p[1] + 'px' } }, hinhNeo(k)); tren.append(neo[k]); if (hanh && hanh.chay()) hanh.mo(neo[k], { ms: 260 }); } document.body.classList.add('lay-keo');
      }
      ma.style.transform = `translate(${ev.clientX + 12}px,${ev.clientY + 10}px)`; cur = dich(ev.clientX, ev.clientY, id); vung.style.display = cur ? '' : 'none'; if (cur) { dat(vung, ...cur.box); vung.firstChild.textContent = cur.box[4]; vung.classList.toggle('kim', !cur.box[4]); } for (const k in neo) neo[k].classList.toggle('on', !!cur && !!cur.edge && cur.zone === k);
    };
    const xong = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', huy); removeEventListener('keydown', phim, true); if (ma) { ma.remove(); vung.remove(); for (const k in neo) neo[k].remove(); neo = {}; } document.body.classList.remove('lay-keo'); setTimeout(() => { b._keo = false; }, 0); };
    const up = () => { const d = cur, was = ma; xong(); if (was && d) sua((o) => L.place(o, id, d)); }, huy = () => { cur = null; xong(); }, phim = (ev) => { if (ev.key === 'Escape' && ma) { ev.preventDefault(); ev.stopPropagation(); huy(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', huy); addEventListener('keydown', phim, true);
  }

  // ---------- menu của một khung ----------
  // bảng 8 hướng trong menu: đặt khung không cần kéo, dùng được bằng bàn phím
  const luoiNeo = (id, off) => h('div', { class: 'lay-8' }, ['tl', 'top', 'tr', 'left', '', 'right', 'bl', 'bottom', 'br'].map((z) => (z ? h('button', { title: NEO[z], 'aria-label': NEO[z], disabled: off, onclick: () => { CG.closePopover(); sua((o) => L.place(o, id, { zone: z, edge: true })); } }, hinhNeo(z)) : h('span'))));
  // khung b vào đúng chỗ khung a đang nằm
  function doiKhung(a, b) { nho(); const g = L.groupOf(Y.tree, a); if (!g) return; const cu = L.groupOf(Y.tree, b); if (cu) L.detach({ tree: Y.tree }, b); g.tabs[g.tabs.indexOf(a)] = b; g.on = b; Y.tree = L.valid(Y.tree); nhanKhung(); K[a].dat(false); K[b].dat(true); ve(true); luu(); }
  function menuKhung(id, r, neo) {
    const mot = r.goc.tabs.length === 1, le1 = Y.rects.length === 1 && r.n.tabs.length === 1, off = Y.khoa;
    const canh = (t, z) => ({ label: t, disabled: off || mot, onClick: () => sua((o) => L.place(o, id, { zone: z, grp: r.goc })) });
    CG.menu(neo, [{ header: ten(id) }, { label: Y.max ? 'Thu lại' : 'Phóng to', icon: 'maximize', kbd: 'bấm đúp', onClick: () => phongTo(r.goc) }, ...(mot ? [] : ['-', { header: 'Tách khỏi nhóm tab' }, canh('Sang trái', 'left'), canh('Sang phải', 'right'), canh('Xuống dưới', 'bottom')]), '-', { header: 'Đặt ở cạnh hoặc góc cửa sổ' }, { element: luoiNeo(id, off || le1) }, ...(id === 'term' && !mo('tm') ? ['-', { label: 'Đổi khung này thành Thư mục máy', icon: 'folder', disabled: off, onClick: () => doiKhung(id, 'tm') }] : id === 'tm' && !mo('term') ? ['-', { label: 'Đổi khung này thành Terminal', icon: 'terminal', disabled: off, onClick: () => doiKhung(id, 'term') }] : []), '-', { label: 'Đóng khung', icon: 'x', disabled: id === 'chat', onClick: () => dong(id) }]);
  }
  function dong(id) { nho(); if (trang(id)) { const o = { tree: Y.tree }; L.detach(o, id); Y.tree = L.valid(o.tree); nhanKhung(); } K[id].dat(false); ve(true); luu(); toast(`Đã đóng ${K[id].ten}.`, '', { label: 'Mở lại', fn: undo }); }
  function moKhung(id) { if (!Y.bat) return K[id].dat(true); nho(); const o = { tree: Y.tree }; L.add(o, id); Y.tree = o.tree; L.groupOf(Y.tree, id).on = id; Y.max = null; K[id].dat(true); ve(true); if (L.isChat(id)) dienChat([id]); luu(); }
  function khoa(v) { Y.khoa = v; ve(); luu(); toast(v ? 'Đã khoá layout: không kéo nhầm khung nữa, vẫn đổi mẫu được.' : 'Đã mở khoá layout.'); }

  // ---------- nút trên thanh tiêu đề + bộ sưu tập ----------
  const HINH = { chat2: 'chat', chat3: 'chat', chat4: 'chat' };
  function hinh(t, nho1) {
    const e = h('div', { class: 'lay-hinh' + (nho1 ? ' nho' : ''), 'aria-hidden': 'true' }), f = (n, x, y, w, H) => { if (n.tabs) { const id = n.on || n.tabs[0], m = nho1 ? .8 : 1.5; e.append(h('i', { 'data-k': HINH[id] || id, style: `left:calc(${x}% + ${m}px);top:calc(${y}% + ${m}px);width:calc(${w}% - ${m * 2}px);height:calc(${H}% - ${m * 2}px)`, html: nho1 ? '' : svg(K[id].ic, 13) })); return; } const s = n.size.reduce((a, b) => a + b, 0); let p = 0; n.kids.forEach((k, i) => { const v = n.size[i] / s; n.dir === 'row' ? f(k, x + p * w, y, v * w, H) : f(k, x, y + p * H, w, v * H); p += v; }); }; f(t, 0, 0, 100, 100); return e;
  }
  let nutCu = '';
  function nut() {
    let b = $('#btn-lay'); if (!b) { b = h('button', { id: 'btn-lay', class: 'icon-btn', 'data-pop-anchor': '', onclick: () => kho() }); $('#btn-nb').before(b); $('#btn-changes').before(h('button', { id: 'lay-cho', class: 'tb-btn hidden', 'data-pop-anchor': '', onclick: choMenu })); }
    const ds = choDs(), k = [Y.bat && L.shape(Y.tree), Y.id, khac(), ds.length].join('|'); if (k === nutCu) return; nutCu = k;
    b.replaceChildren(hinh(Y.bat ? Y.tree : L.PRESETS[0].tree, true)); b.classList.toggle('on', Y.bat); const g = goi(); b.title = `Layout: ${!Y.bat ? 'Mặc định' : g ? g.name + (khac() ? ' (đã chỉnh)' : '') : 'Tự xếp'}\nCtrl+Shift+1…9 để đổi nhanh`;
    const c = $('#lay-cho'); c.classList.toggle('hidden', !ds.length); c.replaceChildren(h('span', { class: 'st wait' }), h('span', { text: `${ds.length} chờ bạn` })); c.title = 'Session đang chờ bạn trả lời mà khung danh sách đang ẩn';
  }
  // khung Session bị ẩn thì vẫn phải báo được là có việc đang chờ
  function choDs() { if (!Y.bat || (mo('sess') && !$('#sidebar').classList.contains('lay-an')) || Y.rects.some((r) => r.n.on === 'kb')) return []; const thay = new Set(Y.rects.filter((r) => L.isChat(r.n.on)).map((r) => conv(r.n.on))); return A().convs().filter((c) => c.perms && c.perms.size && !thay.has(c)); }
  function choMenu(e) { CG.menu(e.currentTarget, [{ header: 'Đang chờ bạn' }, ...choDs().map((c) => ({ label: c.title || 'Session', desc: CG.basename(c.cwd || ''), icon: 'alert', onClick: () => A().activate(c) }))]); }

  function kho() {
    CG.popover($('#btn-lay'), (el, close, st) => { const veLai = () => { ve1(el, close, veLai); st.reposition(); }; ve1(el, close, veLai); }, { cls: 'lay-kho', align: 'right' });
  }
  function ve1(el, close, veLai) {
    const O = own(), b = goi(), cua = O.includes(b), dang = (m) => (Y.bat ? Y.id === m.id : !m.id);
    const the = (m, i) => h('button', { class: 'lay-the', 'aria-pressed': String(dang(m)), onclick: () => { close(); apply(m); } }, hinh(m.tree), h('b', {}, h('span', { class: 'ellipsis', text: m.name }), i < 9 ? h('kbd', { text: String(i + 1), title: `Ctrl+Shift+${i + 1}` }) : null), m.why ? h('small', { text: m.why }) : null);
    const inp = h('input', { class: 'text-input', placeholder: 'Đặt tên để lưu layout đang dùng', maxlength: '30' }), ghi = async () => { const n = inp.value.trim(); if (!n) return inp.focus(); const m = { id: 'u' + Date.now(), name: n, tree: L.clone(Y.bat ? Y.tree : tuManHinh()) }; await luuNgay({ own: [...own(), m] }); if (Y.bat) { Y.id = m.id; nutCu = ''; nut(); luu(); } veLai(); toast(`Đã lưu layout “${n}”.`); }; inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ghi(); };
    const cuaToi = (m) => { const x = h('div', { class: 'lay-cua' }, the(m, 99), h('div', { class: 'lay-cc' }, h('button', { class: 'icon-btn sm', title: 'Đổi tên', html: svg('pencil', 12), onclick: () => doiTen(m, x) }), h('button', { class: 'icon-btn sm', title: 'Xoá layout này', html: svg('trash', 12), onclick: async () => { const cu = own(); await luuNgay({ own: cu.filter((q) => q.id !== m.id) }); veLai(); toast(`Đã xoá “${m.name}”.`, '', { label: 'Hoàn tác', fn: () => luuNgay({ own: cu }) }); } }))); return x; };
    const doiTen = (m, x) => { const i = h('input', { class: 'text-input lay-dt', value: m.name, maxlength: '30' }); x.append(i); i.focus(); i.select(); let het = false; const ok = async (co) => { if (het) return; het = true; const n = i.value.trim(); if (co && n) await luuNgay({ own: own().map((q) => (q.id === m.id ? { ...q, name: n } : q)) }); nutCu = ''; nut(); veLai(); }; i.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); ok(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ok(false); } }; i.onblur = () => ok(true); };
    const chip = (id) => { const co = !!(K[id].el() && mo(id)); return h('button', { class: 'lay-chip' + (co ? ' on' : ''), 'aria-pressed': String(co), disabled: id === 'chat', onclick: () => { co ? dong(id) : moKhung(id); veLai(); } }, icon(K[id].ic, 13), L.isChat(id) ? 'Chat ' + id[4] : K[id].ten); };
    el.replaceChildren(...[O.length ? h('div', { class: 'menu-header', text: 'Của bạn' }) : null, O.length ? h('div', { class: 'lay-luoi' }, O.map(cuaToi)) : null, h('div', { class: 'menu-header', text: 'Mẫu có sẵn' }), h('div', { class: 'lay-luoi' }, L.PRESETS.map(the)),
      Y.bat ? h('div', { class: 'menu-header', text: 'Bật, tắt khung' }) : null, Y.bat ? h('div', { class: 'lay-chips' }, ['sess', 'prev', 'ct', 'term', 'tm', 'nb', 'kb', 'auto', 'chat2', 'chat3', 'chat4'].map(chip)) : null,
      h('div', { class: 'lay-chan' }, inp, h('button', { class: 'btn sm primary', text: 'Lưu', onclick: ghi }), Y.bat && khac() && cua ? h('button', { class: 'btn sm', text: 'Lưu đè', title: `Cập nhật “${b.name}” theo màn hình hiện tại`, onclick: async () => { await luuNgay({ own: own().map((q) => (q.id === b.id ? { ...q, tree: L.clone(Y.tree) } : q)) }); nutCu = ''; nut(); veLai(); toast(`Đã cập nhật “${b.name}”.`); } }) : null, Y.bat && khac() && b ? h('button', { class: 'btn sm', text: 'Trả về mẫu', onclick: () => { close(); apply(b); } }) : null),
      h('div', { class: 'lay-chan' }, !Y.bat ? h('button', { class: 'btn sm', text: 'Tự xếp từ màn hình này', title: 'Giữ nguyên các khung đang mở, từ đó kéo thả theo ý bạn', onclick: () => { close(); const t = tuManHinh(); apply({ id: 'tu-xep', name: 'Tự xếp', tree: t }); } }) : [h('button', { class: 'btn sm', text: 'Hoàn tác', disabled: !Y.hist.length, onclick: () => { undo(); veLai(); } }), h('button', { class: 'btn sm', text: 'Lật trái phải', onclick: () => { sua((o) => { L.mirror(o.tree); }); veLai(); } }), h('button', { class: 'btn sm' + (Y.khoa ? ' on' : ''), text: Y.khoa ? 'Mở khoá' : 'Khoá layout', title: 'Khoá để không kéo nhầm khung', onclick: () => { khoa(!Y.khoa); veLai(); } })], h('span', { class: 'spacer' }), h('small', { text: Y.bat ? 'Kéo tab ở đầu khung để dời, thả vào giữa khung khác để ghép tab.' : '' }))].filter(Boolean));
  }

  // ---------- theo dõi khung mở / đóng từ nơi khác (phím tắt, Preview tự bật, đổi session…) ----------
  const ky = () => L.PANES.filter((id) => K[id].el() && mo(id)).join();
  function doi() { if (!Y.bat) return; const k = ky(); if (k === Y.mo) return; const cu = new Set(Y.mo.split(',')); for (const id of k.split(',')) if (!cu.has(id)) { const g = L.groupOf(Y.tree, id); if (g && Y.san) g.on = id; } if (Y.max && !L.groups(Y.tree).includes(Y.max)) Y.max = null; ve(true); luu(); }
  const mt = new MutationObserver(doi), xem = new WeakSet();
  function ngo() { for (const id of L.PANES) { const e = K[id].el(); if (e && !xem.has(e)) { xem.add(e); mt.observe(e, { attributes: true, attributeFilter: ['class'] }); } } if (!xem.has(app)) { xem.add(app); mt.observe(app, { attributes: true, attributeFilter: ['class'] }); } }
  const con = new MutationObserver(() => { ngo(); doi(); });
  addEventListener('resize', () => { if (Y.bat && !Y.keo) ve(); });
  document.addEventListener('keydown', (e) => { if (!e.ctrlKey || !e.shiftKey || e.altKey || !/^Digit[1-9]$/.test(e.code) || !$('#btn-lay')) return; e.preventDefault(); const m = L.PRESETS[+e.code[5] - 1]; if (m) { CG.closePopover(); apply(m); } });

  CG.layout = {
    on: () => Y.bat, has: (id) => Y.bat && !!L.groupOf(Y.tree, id), keep: (id) => Y.bat && !!K[id].el() && mo(id), apply, off: () => tat(true), undo, open: kho, toggle: (id) => (K[id].el() && mo(id) ? dong(id) : moKhung(id)), ve, PRESETS: L.PRESETS, _Y: Y,
    // khung cho kiểu giao diện vẽ chất liệu và hoạ tiết; dải tiêu đề và khung nhỏ thì không gắn hoạ tiết
    panels: () => [...(PHANG.has(goc.dataset.skin) ? [] : [['chinh', $('#lay-g-dau'), 'tron']]), ...Y.rects.map((r) => [r.n.on === 'sess' ? 'ben' : L.isChat(r.n.on) || trang(r.n.on) || goc.dataset.skin === 'cham' ? 'chinh' : 'ct', Y.khung.get(r.goc), r.w < 300 || r.h < 170 ? 'tron' : ''])],
    // session ở khung chat phụ vừa đổi → nhớ để lần sau mở lại
    sides() { if (!Y.bat) return; Y.phien = {}; for (const P of A().sidePanes()) if (P.conv && P.conv.persisted) Y.phien[P.id] = P.conv.sid; nhip(); luu(); },
    onActivate() { if (!Y.san) { Y.san = true; return; } if (!Y.bat) return; const g = L.groupOf(Y.tree, 'chat'); if (g && g.on !== 'chat') { g.on = 'chat'; ve(); } if (Y.max && !Y.max.tabs.includes('chat')) { Y.max = null; ve(); } CG.layout.sides(); },
    start() {
      ngo(); for (const e of [main, $('.workspace')]) con.observe(e, { childList: true }); const c = S().settings.layout || {}; Y.khoa = !!c.khoa; Y.phien = c.phien || {};
      if (c.bat && c.tree) { bat(); Y.truoc = c.truoc || ['sess']; Y.id = c.id || 'tu-xep'; Y.tree = L.valid(c.tree); dongBo(c.mo || L.ids(Y.tree)); ve(); let n = 0; const cho = setInterval(() => { if (!Y.bat || n++ > 40) return clearInterval(cho); if (!(S().all || []).length) return; clearInterval(cho); dienChat(L.ids(Y.tree).filter((id) => (c.mo || []).includes(id))); }, 250); }
      nut();
    },
  };
})();
