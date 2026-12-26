'use strict';
// Diễn hoạt riêng của từng kiểu (GSAP): lúc đổi kiểu, lúc xin quyền, trả lời, báo lỗi, dòng mới, xong lượt.
// Chỉ chạy khi có kiểu đang bật; "Nguyên bản" dùng chuyển động cũ trong motion.js. Chuyển động nào xong cũng trả lại style gốc.
(() => {
  const CG = window.CG, g = window.gsap; if (!CG || !CG.skin || !g) return;
  g.registerPlugin(...[window.SplitText, window.DrawSVGPlugin, window.CustomEase, window.ScrambleTextPlugin].filter(Boolean)); g.config({ nullTargetWarn: false });
  if (window.CustomEase) { CustomEase.create('ngam', '.16,1,.3,1'); CustomEase.create('dap', '.7,0,.84,0'); }
  const SKN = CG.skin, $ = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const sach = { clearProps: 'opacity,transform,filter,clipPath,visibility' }, r = (a, b) => a + Math.random() * (b - a);
  let L = [], T = [];
  const giu = (t) => (L.push(t), t), ft = (e, a, b) => giu(g.fromTo(e, a, b)), to = (e, v) => giu(g.to(e, v)), sau = (s, f) => giu(g.delayedCall(s, f));
  const dung = () => { for (const t of L) { const e = t.targets ? t.targets().filter((x) => x && x.nodeType) : []; t.kill(); if (e.length) g.set(e, sach); } L = []; T.forEach(tra); T = []; const p = $('#sk-phu'); if (p) p.remove(); };
  // tách chữ rồi hiện dần; xong trả nguyên văn. App vẽ lại chữ giữa chừng thì thôi, không ghi đè bằng chữ cũ
  const tra = (s) => { if (s.elements.some((e) => e.isConnected && e.querySelector('div'))) s.revert(); };
  const tach = (el, loai, a, b, each) => { if (!el || !el.offsetWidth || !window.SplitText || !el.textContent.trim()) return null; const s = SplitText.create(el, { type: loai === 'chars' ? 'words,chars' : loai, aria: 'none' }); T.push(s); return ft(s[loai], a, { ...b, stagger: { amount: Math.min(.9, s[loai].length * each) }, onComplete: () => { tra(s); T = T.filter((x) => x !== s); } }); };
  const phu = (html, giay) => { let p = $('#sk-phu'); if (!p) { p = document.createElement('div'); p.id = 'sk-phu'; p.setAttribute('aria-hidden', 'true'); document.body.append(p); } const e = document.createElement('div'); e.innerHTML = html; const x = e.firstElementChild; p.append(x); setTimeout(() => { x.remove(); if (!p.children.length) p.remove(); }, giay * 1000); return x; };
  const rect = (e) => e.getBoundingClientRect(), no = (e, mau) => { if (!e || !e.isConnected) return; const q = rect(e); SKN.no(q.left + Math.min(q.width / 2, 260), q.top + q.height / 2, mau); };
  const rung = (e, x = 5) => to(e, { keyframes: { x: [0, -x, x * .8, -x * .5, x * .3, 0] }, duration: .38, ease: 'none', ...sach });
  const chop = (e, d = .7) => ft(e, { opacity: 0 }, { keyframes: { opacity: [0, 1, .15, .9, .3, 1, .7, 1] }, duration: d, ease: 'none', clearProps: 'opacity' });
  const ben = () => $('#sidebar'), chinh = () => $('#main'), kh = () => [ben(), chinh()].filter((e) => e && e.offsetWidth);
  const muc = () => qa('#btn-new, #sidebar .search-wrap, #session-list .grp-head, #session-list .sess').filter((e) => { const b = rect(e); return b.height && b.top < innerHeight; }).slice(0, 34);
  const tieu = () => { const h = $('#main.hero #welcome-title'); return h || qa('.conv:not(.hidden) .msg-user.ngan .bubble').filter((e) => { const b = rect(e); return b.top > 40 && b.bottom < innerHeight && !e.children.length; }).pop() || null; };
  const noiDung = () => qa('#titlebar > *, .conv:not(.hidden) .turn:last-child > *, #composer, #hero-below > *').filter((e) => rect(e).height).slice(-26);
  const kimQuet = (d = 1.1) => { const b = $('#ctl-usage'), c = CG.S.active; if (!b || !c || !CG.app) return; const that = () => CG.app.ctxPct(CG.S.active) * 100, o = { v: 0 }, t = g.timeline({ delay: .3 }), ve = () => { if (CG.S.active === c) SKN.ring(b, o.v); else { t.kill(); SKN.ring(b, that()); } }; giu(t.to(o, { v: 100, duration: d * .45, ease: 'power2.in', onUpdate: ve }).to(o, { v: that(), duration: d * .55, ease: 'power3.out', onUpdate: ve, onComplete: () => SKN.ring(b, that()) })); };
  const deco = (s) => qa('#sk-deco ' + s);
  // dải sáng quét lộ chữ / hạt bay qua màn hình
  const mai = (ds, d) => ds.filter(Boolean).forEach((e) => { const M = (p) => `linear-gradient(100deg,#000 ${p - 22}%,transparent ${p}%)`, v = { p: 0 }; e.style.maskImage = M(0); to(v, { p: 125, duration: d, ease: 'sine.inOut', onUpdate: () => { e.style.maskImage = M(v.p); }, onComplete: () => { e.style.maskImage = ''; } }); });
  const hat = (n, d, ve) => { const x = phu('<div style="position:absolute;inset:0"></div>', d + .6); x.innerHTML = Array.from({ length: n }, (_, i) => ve(i)).join(''); return [...x.children]; };

  const CHUNG = {
    vao() { ft(kh(), { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: .5, stagger: .06, ease: 'ngam', ...sach }); kimQuet(); },
    the: (e) => ft(e, { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: .5, ease: 'ngam', ...sach }),
    duyet: (e) => ft(e, { opacity: .3, x: -8 }, { opacity: 1, x: 0, duration: .3, ease: 'power2.out', ...sach }),
    loi: (e) => rung(e), hien: (e) => ft(e, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .28, ease: 'power2.out', ...sach }),
    xong() { const b = qa('.conv:not(.hidden) .turn-box').pop() || $('#composer'); no(b); },
  };
  const PC = {
    kinh: {
      vao() { ft(ben(), { opacity: 0, x: -44 }, { opacity: 1, x: 0, duration: .55, ease: 'ngam', ...sach }); ft(chinh(), { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: .6, delay: .06, ease: 'ngam', ...sach }); ft(muc(), { opacity: 0, x: -14 }, { opacity: 1, x: 0, duration: .3, stagger: .018, delay: .14, ease: 'power2.out', ...sach }); kimQuet(1.3); CHUNG.xong(); },
      the: (e) => ft(e, { clipPath: 'polygon(118% -10%,118% -10%,106% 110%,106% 110%)', x: 26 }, { clipPath: 'polygon(-14% -10%,118% -10%,118% 110%,-26% 110%)', x: 0, duration: .6, ease: 'ngam', ...sach }), hien: (e) => ft(e, { opacity: 0, x: -16 }, { opacity: 1, x: 0, duration: .3, ease: 'power3.out', ...sach }),
    },
    son: {
      vao() { ft(kh(), { opacity: 0 }, { opacity: 1, duration: 1, stagger: .12, ease: 'sine.out', clearProps: 'opacity' }); mai([tieu(), $('#sidebar .brand')], 1.3); ft(muc(), { opacity: 0 }, { opacity: 1, duration: .7, stagger: .03, delay: .3, ease: 'sine.out', clearProps: 'opacity' }); kimQuet(2); },
      the: (e) => ft(e, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .8, ease: 'power2.out', ...sach, onComplete: () => no(e) }), hien: (e) => ft(e, { opacity: 0 }, { opacity: 1, duration: .6, ease: 'sine.out', clearProps: 'opacity' }), loi: (e) => ft(e, { opacity: .2 }, { opacity: 1, duration: .8, ease: 'sine.inOut', clearProps: 'opacity' }),
    },
    may: {
      vao() { ft(kh(), { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: .3, stagger: .09, ease: 'back.out(1.5)', ...sach }); ft(qa('#btn-new, #titlebar .icon-btn, #composer .ctl, .send, .suggestion, .btn').filter((e) => e.offsetWidth).slice(0, 40), { y: -7 }, { y: 0, duration: .22, stagger: .02, delay: .2, ease: 'back.out(3)', clearProps: 'transform' }); ft(qa('#session-list .st'), { opacity: 0 }, { opacity: 1, duration: .01, stagger: .06, delay: .25, clearProps: 'opacity' }); kimQuet(); },
      the: (e) => giu(g.timeline().fromTo(e, { y: 60, opacity: 0 }, { y: -3, opacity: 1, duration: .26, ease: 'power3.out' }).to(e, { y: 0, duration: .09, ease: 'power4.in', ...sach })), hien: (e) => ft(e, { opacity: 0, y: -5 }, { opacity: 1, y: 0, duration: .16, ease: 'steps(3)', ...sach }), loi: (e) => to(e, { keyframes: { opacity: [1, .15, 1, .15, 1] }, duration: .5, ease: 'steps(1)', clearProps: 'opacity' }),
      xong() { ft(qa('.conv:not(.hidden) .turn:last-child .turn-box'), { y: -6 }, { y: 0, duration: .24, ease: 'back.out(3)', clearProps: 'transform' }); },
    },
    mac: {
      vao() { ft(kh(), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .7, stagger: .08, ease: 'sine.out', ...sach }); tach(tieu(), 'chars', { opacity: 0, filter: 'blur(9px)', scale: 1.25 }, { opacity: 1, filter: 'blur(0px)', scale: 1, duration: .75, ease: 'power2.out' }, .05); ft(muc(), { opacity: 0, filter: 'blur(5px)' }, { opacity: 1, filter: 'blur(0px)', duration: .7, stagger: .03, delay: .15, ease: 'sine.out', ...sach }); kimQuet(1.6); },
      the: (e) => ft(e, { opacity: 0, clipPath: 'inset(-20px -20px 92% -20px)' }, { opacity: 1, clipPath: 'inset(-20px -20px -20px -20px)', duration: .95, ease: 'power2.inOut', ...sach }), hien: (e) => ft(e, { opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0px)', duration: .5, ease: 'sine.out', ...sach }), loi: (e) => ft(e, { filter: 'blur(5px)', opacity: .3 }, { filter: 'blur(0px)', opacity: 1, duration: .6, ...sach }),
    },
    cham: {
      vao() { ft(kh(), { opacity: 0, y: 18, rotation: (i) => [-.7, .5][i] }, { opacity: 1, y: 0, rotation: 0, duration: .55, stagger: .08, ease: 'back.out(1.3)', ...sach }); ft(muc(), { opacity: 0, x: (i) => (i % 2 ? 22 : -22) }, { opacity: 1, x: 0, duration: .4, stagger: .022, delay: .2, ease: 'power3.out', ...sach }); ft(deco('.khau rect'), { strokeDashoffset: 420 }, { strokeDashoffset: 0, duration: 1.8, ease: 'power2.out', clearProps: 'strokeDashoffset' }); kimQuet(); },
      hien: (e) => ft(e, { opacity: 0, x: 20 }, { opacity: 1, x: 0, duration: .35, ease: 'power3.out', ...sach }), the: (e) => ft(e, { opacity: 0, y: -34, rotation: -3 }, { opacity: 1, y: 0, rotation: 0, duration: .55, ease: 'back.out(1.5)', ...sach }), xong() { ft(deco('.khau rect'), { strokeDashoffset: 160 }, { strokeDashoffset: 0, duration: 1.4, ease: 'power2.out', clearProps: 'strokeDashoffset' }); },
    },
    hem: {
      vao() { ft(kh(), { opacity: 0 }, { opacity: 1, duration: .6, stagger: .06, clearProps: 'opacity' }); chop([tieu(), $('#sidebar .brand'), $('#sk-bien p')].filter(Boolean), 1); ft(muc(), { opacity: 0 }, { opacity: 1, duration: .3, stagger: .025, delay: .2, clearProps: 'opacity' }); kimQuet(); },
      the(e) { g.set(e, { transformOrigin: '50% -22px' }); return ft(e, { opacity: 0, y: -40, rotation: 3.2 }, { opacity: 1, y: 0, rotation: 0, duration: 1.3, ease: 'elastic.out(1,.42)', clearProps: 'opacity,transform,transformOrigin' }); }, loi: (e) => chop(e, .6), hien: (e) => ft(e, { opacity: 0 }, { opacity: 1, duration: .28, clearProps: 'opacity' }), bien: (e) => chop(e.querySelector('p'), .55),
    },
    ve: {
      vao() { qa('#sk-deco .sk-p').forEach((k, i) => { const n = qa('i', k); ft(n.slice(0, 2), { scaleX: 0 }, { scaleX: 1, duration: .75, delay: i * .1, ease: 'power3.inOut', clearProps: 'transform' }); ft(n.slice(2), { scaleY: 0 }, { scaleY: 1, duration: .75, delay: .1 + i * .1, ease: 'power3.inOut', clearProps: 'transform' }); }); ft(kh(), { opacity: 0 }, { opacity: 1, duration: .4, stagger: .1, clearProps: 'opacity' }); ft(muc().concat(noiDung()), { opacity: 0 }, { opacity: 1, duration: .25, stagger: .02, delay: .4, clearProps: 'opacity' }); kimQuet(1.3); },
      hien: (e) => ft(e, { opacity: 0, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0)', duration: .4, ease: 'power2.inOut', ...sach }), the: (e) => ft(e, { clipPath: 'inset(0 0 100% 0)', y: -10 }, { clipPath: 'inset(-30px -30px -30px -30px)', y: 0, duration: .55, ease: 'power3.inOut', ...sach }),
    },
    // Áp phích: mảng màu trượt theo trục, chữ lớn đẩy lên từng từ
    poster: {
      vao() { const b = phu('<div style="position:absolute;inset:0;background:var(--sk-a);transform-origin:0 0"></div>', 1.2); g.fromTo(b, { scaleY: 1 }, { scaleY: 0, duration: .7, ease: 'power4.inOut', transformOrigin: '50% 100%' }); ft(ben(), { x: -60 }, { x: 0, duration: .7, delay: .25, ease: 'ngam', clearProps: 'transform' }); tach(tieu(), 'words', { yPercent: 105, opacity: 0 }, { yPercent: 0, opacity: 1, duration: .7, delay: .35, ease: 'ngam' }, .07); ft(muc(), { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: .5, stagger: .016, delay: .35, ease: 'ngam', ...sach }); kimQuet(); },
      the: (e) => (ft([...e.children], { opacity: 0, x: -26 }, { opacity: 1, x: 0, duration: .45, stagger: .06, delay: .22, ease: 'ngam', ...sach }), ft(e, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: .5, ease: 'power4.inOut', clearProps: 'clipPath' })), hien: (e) => ft(e, { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: .35, ease: 'ngam', ...sach }),
      xong() { const m = rect(chinh()), b = phu(`<div style="position:absolute;left:${m.left}px;top:${m.top}px;width:${m.width}px;height:6px;background:var(--sk-a);transform-origin:0 0"></div>`, 1.4); giu(g.timeline().fromTo(b, { scaleX: 0 }, { scaleX: 1, duration: .55, ease: 'power4.inOut' }).to(b, { xPercent: 100, duration: .5, ease: 'power4.inOut' })); },
    },
    // Sổ tay: tờ giấy quăng ra bàn, giấy nhớ dán cái "bộp", xong thì khoanh dấu tích bằng tay
    so: {
      vao() { ft(kh(), { opacity: 0, y: -60, rotation: (i) => [-7, 5][i], scale: 1.05 }, { opacity: 1, y: 0, rotation: 0, scale: 1, duration: .55, stagger: .13, ease: 'back.out(1.2)', ...sach }); ft(deco('.bd'), { scale: 1.8, opacity: 0 }, { scale: 1, opacity: 1, duration: .22, stagger: .12, delay: .6, ease: 'dap', clearProps: 'scale,opacity,transform' }); tach(tieu(), 'chars', { opacity: 0 }, { opacity: 1, duration: .05, delay: .4 }, .028); kimQuet(); },
      the: (e) => ft(e, { opacity: 0, scale: 1.25, y: -20, rotation: 6 }, { opacity: 1, scale: 1, y: 0, rotation: 0, duration: .32, ease: 'dap', ...sach }), hien: (e) => ft(e, { opacity: 0, clipPath: 'inset(-4px 100% -4px 0)' }, { opacity: 1, clipPath: 'inset(-4px 0% -4px 0)', duration: .45, ease: 'power1.inOut', ...sach }),
      xong() { const m = rect(chinh()), s = phu(`<svg viewBox="0 0 120 100" style="position:absolute;left:${m.right - 176}px;top:${m.top + 70}px;width:120px;height:100px;fill:none;stroke:#c8402e;stroke-width:5;stroke-linecap:round;stroke-linejoin:round"><path d="M60 8C24 6 6 28 9 53c3 27 30 41 60 38 28-3 44-22 41-46C107 20 82 5 50 11"/><path d="M36 50l18 20 34-44"/></svg>`, 2.6); if (window.DrawSVGPlugin) giu(g.timeline().fromTo(s.children[0], { drawSVG: '0%' }, { drawSVG: '100%', duration: .6, ease: 'power1.inOut' }).fromTo(s.children[1], { drawSVG: '0%' }, { drawSVG: '100%', duration: .35, ease: 'power2.out' }, .55).to(s, { opacity: 0, duration: .5 }, 1.9)); },
    },
    // Đông Hồ: in ba lượt mực lệch nhau rồi mới khít
    dongho: {
      vao() { for (const [i, c] of ['#e5a823', '#2f7d5b', '#c8352b'].entries()) { const m = rect(chinh()), b = phu(`<div style="position:absolute;left:${m.left}px;top:${m.top}px;width:${m.width}px;height:${m.height}px;background:${c};opacity:0;mix-blend-mode:multiply;border-radius:6px"></div>`, 1.5); giu(g.timeline({ delay: i * .17 }).fromTo(b, { opacity: 0, scale: 1.05, x: 10 - i * 9, y: 8 - i * 5 }, { opacity: .8, scale: 1, duration: .16, ease: 'dap' }).to(b, { opacity: 0, x: 0, y: 0, duration: .4, ease: 'power2.out' })); } ft(kh(), { opacity: 0 }, { opacity: 1, duration: .5, delay: .3, stagger: .08, clearProps: 'opacity' }); ft(muc(), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .24, stagger: .02, delay: .5, ...sach }); kimQuet(1.3); },
      the: (e) => giu(g.timeline().fromTo(e, { opacity: 0, scale: 1.22, rotation: -2 }, { opacity: 1, scale: 1, rotation: 0, duration: .24, ease: 'dap' }).to(e, { keyframes: { y: [0, 4, -2, 0] }, duration: .26, ...sach })), duyet: (e) => ft(e, { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: .2, ease: 'dap', ...sach }),
      xong() { const m = rect(chinh()), s = phu(`<div style="position:absolute;right:${innerWidth - m.right + 44}px;top:${m.top + 76}px;padding:9px 15px;border:3.5px solid #c8352b;border-radius:7px;font:800 24px/1 var(--sk-h);color:#c8352b;background:rgba(255,250,235,.85);rotate:-9deg">Đã xong</div>`, 2.6); giu(g.timeline().fromTo(s, { scale: 2.4, opacity: 0 }, { scale: 1, opacity: 1, duration: .24, ease: 'dap' }).to(s, { opacity: 0, duration: .5 }, 1.9)); },
    },
    // Cyberpunk: nhiễu lát, chữ giải mã, thẻ quyền xé vào từ mép
    cyber: {
      vao() { nhieu(chinh(), .55); ft(ben(), { opacity: 0, x: -50, skewX: 6 }, { opacity: 1, x: 0, skewX: 0, duration: .4, ease: 'ngam', ...sach }); const t = tieu(); if (t && window.ScrambleTextPlugin && !t.children.length) { const s = t.textContent; to(t, { duration: .9, scrambleText: { text: s, chars: '01<>/#ĐẤẾỘ▚▞', speed: .7 }, onInterrupt: () => { t.textContent = s; } }); } ft(muc(), { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: .16, stagger: .014, delay: .12, ease: 'steps(3)', ...sach }); kimQuet(.9); },
      the: (e) => (sau(.22, () => nhieu(e, .3)), ft(e, { opacity: 0, x: 90, skewX: -10 }, { opacity: 1, x: 0, skewX: 0, duration: .34, ease: 'power4.out', clearProps: 'opacity,transform' })), hien: (e) => ft(e, { opacity: 0, x: -10, skewX: 8 }, { opacity: 1, x: 0, skewX: 0, duration: .18, ease: 'steps(4)', ...sach }), loi: (e) => nhieu(e, .5), duyet: (e) => nhieu(e, .22), xong() { nhieu(qa('.conv:not(.hidden) .turn-box').pop(), .35); CHUNG.xong(); },
    },
    // Băng từ 80: dải nhiễu đầu từ chạy dọc, hình lệch ngang rồi ổn định
    bang80: {
      vao() { bangTu(1.1); ft(kh(), { opacity: 0, x: (i) => [-30, 24][i], filter: 'saturate(2.4) hue-rotate(40deg)' }, { opacity: 1, x: 0, filter: 'saturate(1) hue-rotate(0deg)', duration: .8, ease: 'elastic.out(1,.6)', stagger: .06, ...sach }); ft(muc(), { opacity: 0 }, { opacity: 1, duration: .2, stagger: .02, delay: .2, clearProps: 'opacity' }); kimQuet(1.2); },
      the: (e) => ft(e, { opacity: 0, y: 50, rotationX: -70, transformPerspective: 700 }, { opacity: 1, y: 0, rotationX: 0, duration: .6, ease: 'back.out(1.4)', ...sach }), hien: (e) => ft(e, { opacity: 0, x: 26 }, { opacity: 1, x: 0, duration: .34, ease: 'power3.out', ...sach }), loi: (e) => { bangTu(.5); return rung(e, 9); }, xong() { bangTu(.7); CHUNG.xong(); },
    },
    // Phốt-pho: bật màn hình (vạch sáng nở ra), chữ gõ theo nấc
    crt: {
      vao() { ft(kh(), { scaleY: .006, scaleX: .4, filter: 'brightness(6)' }, { keyframes: [{ scaleX: 1, duration: .18, ease: 'power3.out' }, { scaleY: 1, filter: 'brightness(1)', duration: .32, ease: 'power3.out' }], ...sach }); ft(muc().concat(noiDung()), { opacity: 0 }, { opacity: 1, duration: .01, stagger: .022, delay: .5, clearProps: 'opacity' }); tach(tieu(), 'chars', { opacity: 0 }, { opacity: 1, duration: .01, delay: .5 }, .03); kimQuet(1); },
      the: (e) => ft(e, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: .38, ease: 'steps(9)', clearProps: 'clipPath' }), hien: (e) => ft(e, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: .24, ease: 'steps(14)', clearProps: 'clipPath' }), loi: (e) => to(e, { keyframes: { opacity: [1, 0, 1, 0, 1] }, duration: .5, ease: 'steps(1)', clearProps: 'opacity' }), duyet: (e) => ft(e, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: .2, ease: 'steps(10)', clearProps: 'clipPath' }),
      xong() { ft(qa('.conv:not(.hidden) .turn-box').slice(-1), { opacity: 0 }, { keyframes: { opacity: [0, 1, 0, 1] }, duration: .5, ease: 'steps(1)', clearProps: 'opacity' }); },
    },
    // Buồng lái: góc khung chạy từ xa vào khoá, đọc số
    lai: {
      vao() { for (const [i, d] of [[1, [-70, -70]], [2, [70, -70]], [3, [70, 70]], [4, [-70, 70]]]) ft(deco('.g' + i), { x: d[0], y: d[1], opacity: 0 }, { x: 0, y: 0, opacity: 1, duration: .5, delay: .1, ease: 'power4.out', clearProps: 'transform,opacity' }); ft(deco('.thn'), { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: .8, delay: .3, ease: 'steps(24)', clearProps: 'clipPath' }); ft(kh(), { opacity: 0, scale: 1.03 }, { opacity: 1, scale: 1, duration: .45, stagger: .08, ease: 'power3.out', ...sach }); chop(muc().slice(0, 18), .5); kimQuet(1.5); },
      the(e) { ft(e, { '--khep': '-74px' }, { '--khep': '-8px', duration: .5, ease: 'power4.in', clearProps: '--khep' }); return giu(g.timeline().fromTo(e, { opacity: 0 }, { opacity: 1, duration: .2 }).to(e, { keyframes: { filter: ['brightness(1)', 'brightness(2)', 'brightness(1)', 'brightness(1.7)', 'brightness(1)'] }, duration: .4, clearProps: 'opacity,filter' }, .5)); },
      hien: (e) => ft(e, { opacity: 0, clipPath: 'inset(0 50% 0 50%)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0%)', duration: .3, ease: 'power3.out', ...sach }), loi: (e) => chop(e, .5),
      xong() { for (const [i, d] of [[1, [-14, -14]], [2, [14, -14]], [3, [14, 14]], [4, [-14, 14]]]) ft(deco('.g' + i), { x: d[0], y: d[1] }, { x: 0, y: 0, duration: .45, ease: 'back.out(2)', clearProps: 'transform' }); CHUNG.xong(); },
    },
    // Đồng cỏ: nảy mềm, lá bay ngang, bảng gỗ đung đưa trên dây
    dong: {
      vao() { la(16, 2.6); ft(kh(), { opacity: 0, y: 40, scale: .97 }, { opacity: 1, y: 0, scale: 1, duration: .9, stagger: .1, ease: 'elastic.out(1,.75)', ...sach }); ft(muc(), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .5, stagger: .025, delay: .2, ease: 'back.out(2)', ...sach }); tach(tieu(), 'words', { opacity: 0, y: 18, rotation: -4 }, { opacity: 1, y: 0, rotation: 0, duration: .6, delay: .25, ease: 'back.out(1.8)' }, .08); kimQuet(1.4); },
      the: (e) => ft(e, { opacity: 0, y: -60, rotation: 5 }, { opacity: 1, y: 0, rotation: 0, duration: 1.5, ease: 'elastic.out(1,.38)', ...sach }), duyet: (e) => ft(e, { opacity: 0, scale: .8 }, { opacity: 1, scale: 1, duration: .5, ease: 'back.out(2)', ...sach }), hien: (e) => ft(e, { opacity: 0, y: 12, scale: .98 }, { opacity: 1, y: 0, scale: 1, duration: .45, ease: 'back.out(1.7)', ...sach }), xong() { la(12, 2.4); CHUNG.xong(); },
    },
    // Anime: vạch tốc độ, bật nảy, chữ nổ khi xong
    anime: {
      vao() { tocDo(.7); ft(kh(), { opacity: 0, scale: .82, rotation: (i) => [-3, 2][i] }, { opacity: 1, scale: 1, rotation: 0, duration: .42, stagger: .08, ease: 'back.out(2)', ...sach }); ft(muc(), { opacity: 0, scale: .7 }, { opacity: 1, scale: 1, duration: .24, stagger: .018, delay: .16, ease: 'back.out(2.4)', ...sach }); tach(tieu(), 'chars', { scale: 0, rotation: 20 }, { scale: 1, rotation: 0, duration: .34, delay: .24, ease: 'back.out(3)' }, .025); kimQuet(.9); },
      the: (e) => { g.set(e, { transformOrigin: '56px 100%' }); return ft(e, { opacity: 0, scale: .4, rotation: -5 }, { opacity: 1, scale: 1, rotation: 0, duration: .42, ease: 'back.out(2.2)', clearProps: 'opacity,transform,transformOrigin' }); }, duyet: (e) => ft(e, { scale: .7 }, { scale: 1, duration: .35, ease: 'back.out(3)', ...sach }), hien: (e) => ft(e, { opacity: 0, scale: .9, y: 8 }, { opacity: 1, scale: 1, y: 0, duration: .28, ease: 'back.out(2.4)', ...sach }), loi: (e) => rung(e, 10),
      xong(t) { no0(t === 'error' ? 'HỎNG!' : 'XONG!', t === 'error' ? 'var(--sk-s2)' : '#ffd23f'); },
    },
    // Hiệp sĩ: tối dần sang sáng như mở cửa điện, xong việc hiện dòng chữ lớn
    hiep: {
      vao() { const b = phu('<div style="position:absolute;inset:0;background:#000"></div>', 1.7); g.fromTo(b, { opacity: 1 }, { opacity: 0, duration: 1.5, ease: 'power2.inOut' }); ft(kh(), { scale: 1.015 }, { scale: 1, duration: 1.6, ease: 'power2.out', clearProps: 'transform' }); ft(deco('span'), { opacity: 0 }, { opacity: 1, duration: 1.2, delay: .5, clearProps: 'opacity' }); tach(tieu(), 'chars', { opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0px)', duration: .9, delay: .5, ease: 'sine.out' }, .035); kimQuet(1.8); },
      the: (e) => ft(e, { opacity: 0, scale: 1.05, filter: 'brightness(2.4) blur(3px)' }, { opacity: 1, scale: 1, filter: 'brightness(1) blur(0px)', duration: .7, ease: 'power2.out', ...sach }), hien: (e) => ft(e, { opacity: 0 }, { opacity: 1, duration: .5, ease: 'sine.out', clearProps: 'opacity' }), loi: (e) => ft(e, { opacity: .1, filter: 'brightness(3) saturate(2)' }, { opacity: 1, filter: 'brightness(1) saturate(1)', duration: .7, ...sach }),
      xong(t, giay) { if (giay < 8) return CHUNG.xong(); const e = phu(`<div class="sk-loa${t === 'error' ? ' hong' : ''}"><p>${t === 'error' ? 'Thất bại' : 'Đã xong việc'}</p></div>`, 3.2), p = e.firstElementChild; giu(g.timeline().fromTo(e, { opacity: 0 }, { opacity: 1, duration: .5, ease: 'sine.out' }).fromTo(p, { scale: .93, letterSpacing: '.0em' }, { scale: 1.04, letterSpacing: '.045em', duration: 2.7, ease: 'none' }, 0).to(e, { opacity: 0, duration: .7 }, 2.1)); },
    },
    // 8-bit: ô vuông tan dần, mọi thứ đi theo nấc
    pixel: {
      vao() { const n = 16, m = Math.ceil(n * innerHeight / innerWidth), o = hat(n * m, 1, (i) => `<i style="position:absolute;left:${(i % n) * 100 / n}%;top:${Math.floor(i / n) * 100 / m}%;width:${100.4 / n}%;height:${100.6 / m}%;background:#0b0a18"></i>`); g.to(o, { opacity: 0, duration: .01, stagger: { amount: .75, from: 'random' } }); ft(muc(), { opacity: 0, x: -16 }, { opacity: 1, x: 0, duration: .16, stagger: .03, delay: .5, ease: 'steps(3)', ...sach }); tach(tieu(), 'chars', { opacity: 0 }, { opacity: 1, duration: .01, delay: .6 }, .04); kimQuet(1.2); },
      the: (e) => ft(e, { clipPath: 'inset(46% -8px 46% -8px)' }, { clipPath: 'inset(-8px -8px -8px -8px)', duration: .32, ease: 'steps(5)', clearProps: 'clipPath' }), hien: (e) => ft(e, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .2, ease: 'steps(3)', ...sach }), loi: (e) => to(e, { keyframes: { x: [0, -8, 8, -4, 4, 0] }, duration: .36, ease: 'steps(1)', ...sach }), duyet: (e) => ft(e, { y: -12 }, { y: 0, duration: .24, ease: 'steps(3)', clearProps: 'transform' }),
      xong(t) { const m = rect(chinh()), e = phu(`<div style="position:absolute;left:${m.left + m.width / 2}px;top:${m.top + 84}px;translate:-50% 0;padding:12px 22px;background:#101040;color:#fff;font:400 25px/1 var(--sk-h);box-shadow:0 -4px 0 #fff,0 4px 0 #fff,-4px 0 0 #fff,4px 0 0 #fff">${t === 'error' ? 'Lượt này hỏng' : 'Qua màn!'}</div>`, 2.4); giu(g.timeline().fromTo(e, { y: -120 }, { y: 0, duration: .4, ease: 'steps(8)' }).to(e, { y: -200, duration: .4, ease: 'steps(8)' }, 1.8)); },
    },
    // Đồng thau: khung rơi khớp vào ngàm, bánh răng quay đà, hơi nước phì ra khi xong
    thau: {
      vao() { ft(kh(), { y: -innerHeight * .2, opacity: 0 }, { y: 0, opacity: 1, duration: .75, stagger: .12, ease: 'bounce.out', ...sach }); ft(deco('.rang'), { rotation: -300 }, { rotation: 0, duration: 2, ease: 'power3.out', clearProps: 'transform' }); sau(.4, () => hoi(8)); ft(muc(), { opacity: 0 }, { opacity: 1, duration: .25, stagger: .02, delay: .5, clearProps: 'opacity' }); kimQuet(1.6); },
      the: (e) => giu(g.timeline().fromTo(e, { opacity: 0, y: -70 }, { opacity: 1, y: 0, duration: .55, ease: 'bounce.out', ...sach }).add(() => hoi(5, e), .24)), hien: (e) => ft(e, { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: .26, ease: 'back.out(2)', ...sach }), duyet: (e) => ft(e, { rotationX: -90, transformPerspective: 500 }, { rotationX: 0, duration: .4, ease: 'back.out(1.6)', ...sach }), xong() { hoi(12); ft(deco('.rang'), { rotation: -120 }, { rotation: 0, duration: 1.4, ease: 'power3.out', clearProps: 'transform' }); },
    },
  };

  // ---------- mảnh dùng lại ----------
  // nhiễu lát: vài nấc cắt ngang lệch nhau
  function nhieu(e, d) { if (!e) return null; const n = Math.max(3, Math.round(d / .06)), k = Array.from({ length: n }, () => { const a = r(0, 80); return { x: r(-14, 14), clipPath: `inset(${a}% -20px ${Math.max(0, 80 - a - r(5, 30))}% -20px)`, filter: `hue-rotate(${r(-60, 60)}deg) saturate(1.8)`, duration: .001, delay: .055 }; }); return to(e, { keyframes: [...k, { x: 0, clipPath: 'inset(-20px -20px -20px -20px)', filter: 'none', duration: .001, delay: .05 }], ...sach }); }
  function bangTu(d) { const b = phu('<div style="position:absolute;left:0;right:0;top:0;height:120px;background:repeating-linear-gradient(0deg,rgba(255,255,255,.18) 0 1px,transparent 1px 3px),linear-gradient(180deg,transparent,rgba(255,255,255,.16) 40%,rgba(80,230,255,.2) 60%,transparent);mix-blend-mode:screen"></div>', d + .3); g.fromTo(b, { y: -130 }, { y: innerHeight + 10, duration: d, ease: 'none' }); }
  const LA = ['#8cba5a', '#6fa23f', '#c9b04a', '#e2a24a', '#a8c97a'];
  function la(n, d) { hat(n, d, () => `<svg viewBox="0 0 20 20" style="position:absolute;left:-30px;top:${r(-5, 80)}%;width:${r(12, 22)}px;height:${r(12, 22)}px"><path fill="${LA[Math.floor(r(0, 5))]}" d="M2 18C1 8 8 1 19 2c0 11-7 17-17 16z"/></svg>`).forEach((e) => { const t = r(d * .55, d); g.fromTo(e, { x: -20, y: 0, rotation: r(0, 360) }, { x: innerWidth + 60, y: r(60, 260), rotation: `+=${r(200, 620)}`, duration: t, delay: r(0, d - t), ease: 'sine.inOut' }); }); }
  function tocDo(d) { const c = Array.from({ length: 44 }, (_, i) => { const a = i / 44 * 360 + r(-3, 3), w = r(.5, 2.2); return `transparent ${a}deg,var(--text) ${a}deg ${a + w}deg,transparent ${a + w}deg`; }).join(','); const b = phu(`<div style="position:absolute;inset:-20%;background:conic-gradient(${c});mask-image:radial-gradient(closest-side,transparent 42%,#000 74%)"></div>`, d + .2); g.fromTo(b, { scale: .8, opacity: .85 }, { scale: 1.5, opacity: 0, duration: d, ease: 'power2.out' }); }
  function no0(chu, mau) { const m = rect(chinh()), n = 14, p = Array.from({ length: n * 2 }, (_, i) => { const a = i / (n * 2) * 6.283, q = i % 2 ? 33 + (i % 5) : 47 + (i % 3) * 1.5; return `${(50 + q * Math.cos(a) * 1.0).toFixed(1)},${(50 + q * Math.sin(a)).toFixed(1)}`; }).join(' '); const e = phu(`<div style="position:absolute;left:${m.right - 250}px;top:${m.top + 60}px;width:200px;height:140px;display:grid;place-items:center"><svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible"><polygon points="${p}" fill="${mau}" stroke="#17203f" stroke-width="2.4" stroke-linejoin="round"/></svg><b style="position:relative;font:400 32px/1 var(--sk-h);color:#17203f">${chu}</b></div>`, 2.1); giu(g.timeline().fromTo(e, { scale: 0, rotation: -24 }, { scale: 1, rotation: -7, duration: .4, ease: 'back.out(2.6)' }).to(e, { rotation: -4, duration: .9, ease: 'sine.inOut' }).to(e, { scale: 0, duration: .22, ease: 'back.in(2)' })); }
  function hoi(n, e) { const m = rect(e || chinh()), x0 = e ? m.left + 30 : m.right - 40, y0 = e ? m.top + 16 : m.bottom - 150; hat(n, 1.6, () => `<i style="position:absolute;left:${x0}px;top:${y0}px;width:44px;height:44px;margin:-22px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,250,240,.5),transparent)"></i>`).forEach((o) => g.fromTo(o, { scale: .3, opacity: .8 }, { scale: r(1.8, 3.4), x: r(-110, 30), y: r(-150, -40), opacity: 0, duration: r(.8, 1.5), delay: r(0, .3), ease: 'power2.out' })); }

  // ---------- cửa vào ----------
  const P = (n) => { const c = SKN.cur; return (c && PC[c.id] && PC[c.id][n]) || CHUNG[n]; };
  CG.skinFx = {
    run(n, e) {
      if (!SKN.on()) return false; const m = SKN.dong();
      if (m === 'tat' || document.hidden) return true;
      if (m === 'nhe') { ft(e, { opacity: 0 }, { opacity: 1, duration: .18, clearProps: 'opacity' }); return true; }
      if (L.length > 60) L = L.filter((t) => t.isActive && t.isActive());
      if (n === 'duyet') no(e); P(n)(e); return true;
    },
    // vừa đổi kiểu
    vao(doiKieu) { dung(); const m = SKN.dong(); if (m === 'tat' || !SKN.on()) return; SKN.poke(2400); if (m === 'nhe' || !doiKieu) { ft(kh(), { opacity: .4 }, { opacity: 1, duration: .22, clearProps: 'opacity' }); return; } P('vao')(); },
    bien(e) { if (SKN.dong() === 'du' && P('bien')) P('bien')(e); },
    // xong một lượt làm việc: ngắn, không che chữ đang đọc quá 3 giây
    xong(t, giay = 0) { if (SKN.dong() !== 'du' || !SKN.on() || document.querySelector('.modal-back, .modal')) return; P('xong')(t, giay); },
    dung,
  };
})();
