'use strict';
// Mọi thao tác trong app đều chạy theo chất của kiểu giao diện: nối hành động (mở, đóng, bấm, gửi, đổi session…) với
// màn chuyển cảnh (man.js) và dải cảnh lúc Claude làm (chieu.js). Chỉ chạy khi mục Chuyển động là "Đủ";
// các mức khác, "Nguyên bản" hay máy không có WebGL thì trả false để app dùng chuyển động chung ở motion.js.
(() => {
  const CG = window.CG, S = CG && CG.skin, MAN = window.CGMan, CH = window.CGChieuChay; if (!S || !MAN || !CH) return;
  const $ = (q, r = document) => r.querySelector(q), goc = document.documentElement, laEl = (n) => n && n.nodeType === 1;
  const du = () => S.on() && S.dong() === 'du', chay = () => du() && MAN.san && !document.hidden;
  const px = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), rec = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  let chuot = { x: innerWidth / 2, y: innerHeight / 2, t: 0 };
  const batDau = () => (performance.now() - chuot.t < 900 ? [chuot.x, chuot.y] : null); // chuyển cảnh toả ra từ chỗ vừa bấm

  // màu che = màu nền thật của phần tử; khung trong suốt (chất liệu vẽ bằng shader) thì lấy màu khung của kiểu
  function nen(el) {
    const b = S.cur.b;
    for (let e = el, i = 0; laEl(e) && i < 7; e = e.parentElement, i++) {
      const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(getComputedStyle(e).backgroundColor); if (m && (m[4] == null || +m[4] > .8)) return [m[1] / 255, m[2] / 255, m[3] / 255];
      if (e.id === 'sidebar' || (e.dataset && e.dataset.on === 'sess')) return px(b.p[0]); if (e.id === 'details') return px(b.p[2]); if (e.id === 'main') break;
    }
    return px(b.p[1]);
  }
  const boGoc = (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const nhip = (r) => { const a = Math.max(r.w, r.h); return a > 520 ? 520 : a > 240 ? 400 : a > 90 ? 300 : 240; };
  const mo = (el, o = {}) => { if (!chay() || !laEl(el)) return false; const r = rec(el); if (r.w < 4 || r.h < 4) return false; return MAN.mo({ el, r, ms: nhip(r), p: nen(el), bo: boGoc(el), g: batDau(), ...o }); };
  // phần tử đang giãn ra từ 0: màn che bám theo từng khung hình
  const gian = (el, ms, trong) => chay() && laEl(el) && MAN.mo({ el, r: rec(el), ms, p: nen(el), bo: boGoc(el), g: batDau(), trong });
  const tan = (r, el, o = {}) => (chay() && r && r.w > 3 && r.h > 3 ? MAN.tan({ r, ms: nhip(r) * .8, p: el ? nen(el) : null, bo: el ? boGoc(el) : 0, g: batDau(), ...o }) : false);
  const giua = (el) => { const r = rec(el); return [r.x + r.w / 2, r.y + r.h / 2]; };
  const bam = (x, y, o) => (chay() ? MAN.bam(x, y, o) : false), diem = (el, o) => (laEl(el) && el.isConnected ? bam(...giua(el), o) : false);

  // ---------- bấm: mọi thứ bấm được ----------
  const NUT = 'button, a, summary, label.switch, select, input[type=checkbox], input[type=radio], input[type=range], [role=button], [role=tab], [role=option], .sess, .grp-head, .menu-item, .tool-head, .vw-tab, .kb-the, .hero-rec, .steps-chip';
  addEventListener('click', (e) => {
    if (!e.isTrusted || !laEl(e.target)) return; const n = e.target.closest(NUT); if (!n || n.disabled) return; const phim = !e.detail || (!e.clientX && !e.clientY), [x, y] = phim ? giua(n) : [e.clientX, e.clientY];
    chuot = { x, y, t: performance.now() }; const w = n.offsetWidth, h = n.offsetHeight; if (!w) return;
    bam(x, y, { z: n.matches('.send, #btn-new, .primary, .danger-solid') ? 1.35 : w < 34 && h < 34 ? .72 : 1 });
  }, true);
  addEventListener('drop', (e) => bam(e.clientX, e.clientY, { z: 1.6, ms: 620 }), true);

  // ---------- khung, trang: mở và đóng ----------
  const cho = new Map(), dang = new WeakSet(); // ô cuối cùng thấy được của từng khung (đóng rồi thì không đo được nữa)
  const hien = (e) => !e.classList.contains('hidden') && !e.classList.contains('lay-an');
  const luu = (e) => { if (hien(e)) { const r = rec(e); if (r.w > 4 && r.h > 4) cho.set(e, r); } };
  const RO = new ResizeObserver((ds) => { for (const d of ds) luu(d.target); });
  function theo(e) {
    if (!e || dang.has(e)) return; dang.add(e); let cu = hien(e); RO.observe(e);
    new MutationObserver(() => { const v = hien(e); if (v === cu) return; cu = v; if (v) { if (mo(e)) { luu(e); requestAnimationFrame(() => luu(e)); } } else tan(cho.get(e), null); }).observe(e, { attributes: true, attributeFilter: ['class'] });
  }
  const TRANG = '#sched-page, #skills-page, #rsched-page, #kb-page, #mod-pane';
  function timKhung() { for (const q of ['#viewer', '#details', '#nb-col', '#tm-col', '#split-col', '#term-panel']) theo($(q)); for (const e of document.querySelectorAll(TRANG)) theo(e); }
  for (const q of ['#main', '.workspace']) { const e = $(q); if (e) new MutationObserver((rs) => { for (const r of rs) for (const n of r.addedNodes) if (laEl(n) && n.matches(TRANG) && !dang.has(n)) { theo(n); if (hien(n)) mo(n); } }).observe(e, { childList: true }); }
  timKhung();
  // thanh bên trượt ra / vào: màn che chạy theo đúng chỗ nó đang trượt
  const app = $('#app'), sb = $('#sidebar'); let anSb = app.classList.contains('sb-hidden');
  if (sb) { RO.observe(sb); new MutationObserver(() => { const v = app.classList.contains('sb-hidden'); if (v === anSb) return; anSb = v; if (!v) mo(sb, { ms: 460 }); else if (goc.classList.contains('lay')) tan(cho.get(sb), null, { p: S.cur && px(S.cur.b.p[0]) }); else if (chay()) MAN.phu({ el: sb, r: rec(sb), ms: 300, p: nen(sb) }); }).observe(app, { attributes: true, attributeFilter: ['class'] }); }

  // ---------- menu, hộp thoại, thông báo, trang Cài đặt ----------
  const xem = (e, fn, o = { childList: true }) => { if (e) new MutationObserver(fn).observe(e, o); };
  xem(document.body, (rs) => { for (const r of rs) for (const n of r.addedNodes) { if (!laEl(n)) continue; if (n.classList.contains('popover')) mo(n, { ms: 250 }); else if (n.matches('.lightbox, .an, .sc-drawer')) mo(n); } });
  xem($('#modal-root'), (rs) => { for (const r of rs) for (const n of r.addedNodes) if (laEl(n) && n.classList.contains('modal-bg')) { const b = $('.modal', n); if (b) mo(b, { ms: 420 }); } });
  xem($('#toasts'), (rs) => { for (const r of rs) { if (r.type === 'childList') { for (const n of r.addedNodes) if (laEl(n)) mo(n, { ms: 320 }); } else if (r.target.classList.contains('m-out') && !/\bm-out\b/.test(r.oldValue || '')) tan(rec(r.target), r.target, { ms: 260 }); } }, { childList: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
  xem($('#settings-root'), (rs) => {
    for (const r of rs) {
      for (const n of r.addedNodes) if (laEl(n) && n.classList.contains('settings')) { mo(n, { ms: 520 }); n.addEventListener('click', (e) => { const b = laEl(e.target) && e.target.closest('.st-nav button'); if (b) requestAnimationFrame(() => mo($('.st-content', n), { ms: 360 })); }); }
      for (const n of r.removedNodes) if (laEl(n) && n.classList.contains('settings') && !n.isConnected && !$('#settings-root .settings')) tan({ x: 0, y: 0, w: innerWidth, h: innerHeight }, null, { ms: 420 });
    }
  });
  // đổi tab trong Preview: nội dung mới lộ ra
  xem($('#vw-body'), (rs) => { if (rs.some((r) => /\boff\b/.test(r.oldValue || '') && !r.target.classList.contains('off') && r.target.parentElement === $('#vw-body')) && !cheVw()) mo($('#vw-body'), { ms: 320 }); }, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
  const cheVw = () => { const v = $('#viewer'); return !v || !hien(v); };

  // ---------- dải cảnh lúc Claude làm ----------
  const ind = $('#indicator'); let kyDai = '';
  function dai() {
    if (!ind) return; const c = S.cur, ky = c && du() ? c.id + '.' + c.v : ''; if (ky === kyDai) return; kyDai = ky; ind.querySelectorAll('.sk-dai').forEach((e) => e.remove()); if (!ky) return;
    const cv = CH.dai(c.k, c.b, () => ((S.trangThai && S.trangThai()) === 'wait' ? .22 : 1)); ind.prepend(cv); // chờ bạn trả lời thì cảnh chạy chậm lại
  }

  // dải vừa hiện mà người dùng đang ở cuối cuộc trò chuyện thì cuộn theo, khỏi nằm khuất dưới mép
  xem(ind, () => { const s = $('#scroller'); if (!ind.classList.contains('hidden') && CG.S.stick && s && $('.sk-dai', ind)) s.scrollTop = s.scrollHeight; }, { attributes: true, attributeFilter: ['class'] });

  // ---------- mở app ----------
  let daMo = false;
  function moApp() {
    if (daMo) return; daMo = true; const p = S.cur.b.p[1], che = document.createElement('div'); che.id = 'sk-che'; che.style.background = p; document.body.append(che); let xong = false;
    const bo = () => { if (xong) return; if (document.hidden) { document.addEventListener('visibilitychange', bo, { once: true }); return; } xong = true; if (chay()) MAN.mo({ r: { x: 0, y: 0, w: innerWidth, h: innerHeight }, ms: 900, p: px(p), g: [innerWidth / 2, innerHeight / 2] }); che.remove(); }; khiSan.push(bo); setTimeout(bo, 900);
  }
  let khiSan = [];
  // gọi mỗi lần áp kiểu / màu / mức chuyển động
  function doiKieu() {
    dai(); goc.classList.toggle('sk-du', false); if (!S.on() || !du()) { MAN.dung(); return; }
    moApp(); const c = S.cur; MAN.chuan(c.id, c.b, () => { goc.classList.toggle('sk-du', du()); const ds = khiSan; khiSan = []; ds.forEach((f) => f()); });
  }

  MAN.khiMat = window.CGShade.hoi(() => { doiKieu(); if (du() && !MAN.san) setTimeout(() => { if (du() && !MAN.san) MAN.khiMat(); }, 3000); });

  CG.skinHanh = {
    doiKieu, chay, mo, tan, bam, diem,
    // đổi session: nội dung chat lộ ra từ chỗ vừa bấm
    doi() { if (!chay()) return false; const sc = $('#scroller'); mo(sc, { ms: 430 }); const t = $('#chat-title'); if (t) mo(t, { ms: 300 }); return true; },
    // tin vừa gửi: chiêu của kiểu chạy từ ô nhập tới đúng phần chữ của tin
    gui(el) {
      if (!chay()) return false; const b = el.querySelector('.bubble') || el, cp = $('#composer'), c = S.cur, B0 = rec(b); if (!cp || !B0.h || B0.y > innerHeight || B0.y + B0.h < 0) return false;
      const rg = document.createRange(); rg.selectNodeContents(b); const q = rg.getBoundingClientRect(), hep = q.width && B0.w > q.width + 60 ? { x: q.left - 10, y: q.top - 5, w: q.width + 20, h: q.height + 10 } : B0; hep.h = Math.min(hep.h, 320); CH.gui(c.k, c.b, rec(cp), hep); S.no(hep.x + hep.w / 2, hep.y + hep.h / 2); return true;
    },
    menuRa(el, hop) { return chay() ? tan(rec(hop || el), hop || el, { ms: hop ? 340 : 230 }) : false; },
    // tệp vừa đính kèm: chiêu gửi của kiểu chạy từ hàng tệp (ô A) tới chip trong ô nhập
    bay(A, el) { if (!chay()) return false; const c = S.cur, B = rec(el); CH.gui(c.k, c.b, A, B); mo(el, { ms: 420 }); return true; },
    khungVao: () => chay(), khungRa(el, an) { if (!chay()) return false; cho.set(el, rec(el)); an(); return true; },
    the(than, mo1) { if (!chay()) return; if (mo1) gian(than, 380, $('#scroller')); else MAN.phu({ el: than, r: rec(than), ms: 230, p: nen(than), trong: $('#scroller') }); },
    dong: (el) => mo(el, { ms: 420, trong: $('#session-list') }), dongRa: (el) => tan(rec(el), el, { ms: 380, trong: $('#session-list') }),
    nhom(els) { const a = els[0], z = els[els.length - 1]; if (!chay() || !a) return false; const p = rec(a), q = rec(z); return MAN.mo({ r: { x: p.x, y: p.y, w: p.w, h: q.y + q.h - p.y }, ms: 380, p: nen(a), g: batDau(), trong: $('#session-list') }); },
    gian, vao: (el, ms) => mo(el, { ms: ms || 300 }), ra: (el) => tan(rec(el), el, { ms: 240 }),
    chinh() { return mo($('#chat-col'), { ms: 620 }); },
    // cho phép / từ chối, lỗi: nhịp bấm lớn, nhuộm màu trạng thái
    bao(el, tot) { if (!chay() || !MAN.mau) return; const r = rec(el); MAN.bam(r.x + Math.min(r.w / 2, 130), r.y + Math.min(r.h / 2, 60), { z: 2, ms: 640, a: tot ? MAN.mau.o : MAN.mau.e }); },
    // áp mẫu layout: các khung lộ ra lần lượt; về layout mặc định thì cả vùng làm việc
    layout() { if (!chay() || !CG.layout) return false; if (CG.layout.on()) CG.layout.panels().forEach(([, el], i) => mo(el, { ms: 520, tre: i * 60 })); else for (const el of [sb, $('#main')]) mo(el, { ms: 560 }); return true; },
  };
  S.khiDoi = doiKieu; if (S.on()) doiKieu();
})();
