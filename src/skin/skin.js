'use strict';
// Bộ điều khiển kiểu giao diện: áp màu + phông + CSS của kiểu, vẽ chất liệu và hoạ tiết quanh khung, đồng hồ ngữ cảnh, trang chọn kiểu.
// Kiểu và nền tách rời: đổi kiểu không đụng nền, đổi nền không đụng kiểu. "Nguyên bản" (id rỗng) = tắt hết, app như trước 3.0.
(() => {
  const CG = window.CG, T = window.CGTheme, SK = window.CGSkinList, GA = window.CGGauge, SH = window.CGShade;
  if (!CG || !SK || !T) return;
  const { $, h, icon } = CG, S = () => CG.S, goc = document.documentElement;
  const DEF = { id: '', v: {}, dong: 'du', hieu: 100, lo: 30, cot: 'tu', tin: true };
  const cfg = () => { const s = (S().settings && S().settings.skin) || {}; return { ...DEF, ...s, v: { ...(s.v || {}) } }; };
  const lite = () => !!(S().settings && S().settings.liteMode), reduced = () => !!(CG.decor && CG.decor.cfg().reduceMotion);
  const rgb3 = (x) => SK.hx(x).join(' '), rgb1 = (x) => SK.hx(x).map((v) => v / 255);
  let K = null, B = null, vid = ''; // kiểu, biến thể đang áp
  const on = () => !!K;
  const bienOf = (k, c = cfg()) => (k.v[c.v[k.id]] ? c.v[k.id] : Object.keys(k.v)[0]);
  // mức chuyển động thật: Giảm hiệu ứng / chế độ nhẹ luôn thắng
  const dong = () => (reduced() || lite() ? 'tat' : cfg().dong);

  // ---------- màu + phông ----------
  const themeOf = (k, b) => ({ kind: 'color', dark: b.d ? 1 : 0, c: SK.c120({ ...SK.pal(b), acc: accText(SK.pal(b), b.vet) }) });
  // --accent cũng là màu chữ (liên kết, nhãn) nên phải đủ tương phản; nút chính vẫn dùng màu gốc (--sk-a)
  const accText = (p, vet) => { let c = p.acc, i = 0; const to = SK.lum(p.bg) < .18 ? '#ffffff' : '#000000', kho = [p.bg, p.user, ...(vet ? [vet] : []), ...(SK.ratio(p.text, p.side) > 6 ? [p.side] : [])]; while (i++ < 20 && kho.some((x) => SK.ratio(c, x) < 4.5)) c = SK.mix(c, to, .05); return c; };
  function css(k, b) {
    const R = 'html[data-skin][data-skin]', p = SK.pal(b), t = themeOf(k, b), P = b.p;
    let s = T.css(t, R).replace(/--(accent|accent-hover|accent-soft|on-accent|logo):([^;}]+)/g, '--$1:$2 !important');
    s += `\n${R}{--font:${k.f},"Segoe UI",sans-serif;--sk-h:${k.h},"Segoe UI",sans-serif;--serif:var(--sk-h);--mono:${k.mono};--adj:${k.adj || '.5'};--p-ben:${rgb3(P[0])};--p-chinh:${rgb3(P[1])};--p-ct:${rgb3(P[2])};--tron:${b.nen};--sk-a:${b.a};--sk-s1:${b.s[0]};--sk-s2:${b.s[1]};--term-bg:${p.code}}`;
    if (b.ben) { const q = SK.pal(b, 'ben'), t2 = { kind: 'color', dark: 1, c: SK.c120(q) }; s += '\n' + T.css(t2, `${R} :is(#sidebar,.sk-ben)`).split('\n')[0].replace(/color-scheme:\w+/, 'color-scheme:dark;color:' + q.text).replace(/--(accent|accent-hover|accent-soft|on-accent|logo):([^;}]+)/g, '--$1:$2 !important').replace('}', `;--sk-a:${q.acc}}`); }
    return s;
  }
  let tag = null, link = null;
  function napCss(id) {
    return new Promise((ok) => {
      if (link && link.dataset.id === id) return ok();
      const l = h('link', { rel: 'stylesheet', href: `skin/k/${id}.css`, 'data-id': id }), cu = link;
      link = l; const xong = () => { if (cu) cu.remove(); ok(); };
      l.onload = xong; l.onerror = xong; document.head.append(l);
    });
  }

  // ---------- áp ----------
  let luot = 0;
  async function apply(o = {}) {
    const c = cfg(), k = SK.by[c.id] || null, my = ++luot;
    if (!k) { if (K) tat(); return; }
    const bv = bienOf(k, c), doiKieu = !K || K.id !== k.id, doiBien = doiKieu || vid !== bv;
    if (doiKieu) { await napCss(k.id); if (my !== luot) return; }
    if (!tag) { tag = h('style', { id: 'sk-mau' }); document.head.append(tag); }
    if (doiBien) tag.textContent = css(k, k.v[bv]);
    K = k; B = k.v[bv]; vid = bv;
    goc.dataset.skin = k.id; goc.dataset.sv = bv; goc.dataset.dam = B.d ? '1' : '0';
    if (k.tin && c.tin !== false) goc.dataset.tin = 'to'; else delete goc.dataset.tin;
    goc.style.setProperty('--lo', c.lo / 100);
    document.body.dataset.skDong = dong();
    if (doiBien || o.lieu) lieu(); else if (M) M.u.uK = c.hieu / 100;
    if (M) M.ngung(dong() === 'tat');
    if (doiKieu) { hieu(); trangTri(); }
    viTri(); dongHo(); if (CG.vua) CG.vua.lai(); poke(900); if (CG.layout) CG.layout.ve(); // lề và viền mỗi kiểu một khác
    if (doiBien && CG.applyTheme && !o.tuTheme) CG.applyTheme(S().settings.theme);
    dongCu = dong(); if (api0.khiDoi) api0.khiDoi();
    if (o.vao && CG.skinFx) CG.skinFx.vao(doiKieu);
  }
  function tat() {
    K = B = null; vid = '';
    for (const a of ['skin', 'sv', 'tin', 'dam']) delete goc.dataset[a];
    goc.classList.remove('sk-sh'); goc.style.removeProperty('--lo'); delete document.body.dataset.skDong;
    document.body.classList.remove('sk-hep', 'sk-giua');
    if (M) { M.huy(); M = null; }
    for (const id of ['sk-lieu', 'sk-deco', 'sk-bien']) { const e = document.getElementById(id); if (e) e.remove(); }
    lDeco = lLieu = null; if (tag) tag.textContent = ''; if (link) { link.remove(); link = null; }
    document.querySelectorAll('.sk-hieu, .sk-dhto').forEach((e) => e.remove());
    if (CG.app && CG.app.updateComposer) CG.app.updateComposer();
    if (CG.layout) CG.layout.ve();
    if (api0.khiDoi) api0.khiDoi();
    if (CG.applyTheme && S().settings) CG.applyTheme(S().settings.theme);
  }

  // ---------- chất liệu khung ----------
  let M = null, lLieu = null;
  function lieu() {
    if (M) { M.huy(); M = null; }
    const c = cfg(); goc.classList.remove('sk-sh');
    if (!c.hieu || lite() || !SH.MAT[K.id]) { if (lLieu) lLieu.replaceChildren(); return; }
    if (!lLieu) { lLieu = h('div', { id: 'sk-lieu', 'aria-hidden': 'true' }); document.body.insertBefore(lLieu, $('#app')); }
    const tren = K.id === 'kinh', cs = getComputedStyle(goc);
    lLieu.className = tren ? 'tren' : '';
    try {
      M = SH.tao(lLieu, SH.MAT[K.id], { u: { uK: c.hieu / 100, uD: B.d ? 1 : 0, uN: rgb1(B.s[0]), uS: rgb1(B.s[1]), uG: rgb1(B.s[0]), uBo: parseFloat(cs.getPropertyValue('--bok')) || 0, uCat: K.cat || 0, uTren: tren ? 1 : 0, uAl: tren ? 1 : 1 - (c.lo / 100) * (parseFloat(cs.getPropertyValue('--lomax')) || 0) },
        mat() { M = null; goc.classList.remove('sk-sh'); } }); // mất ngữ cảnh WebGL: khung quay về màu đặc bằng CSS
    } catch (e) { console.warn('[skin]', e.message); M = null; }
    if (M && !tren) goc.classList.add('sk-sh');
    cuRect = ''; poke(600);
  }

  // ---------- theo dõi vị trí khung: chỉ đọc khi vừa có thay đổi (kéo, mở khung, chuyển cảnh) ----------
  const khungDs = () => (CG.layout && CG.layout.on() ? CG.layout.panels() : [['ben', $('#sidebar')], ['chinh', $('#main')]]);
  let den = 0, raf = 0, cuRect = '';
  function poke(ms = 700) { den = Math.max(den, performance.now() + ms); if (!raf && K) raf = requestAnimationFrame(tick); }
  function tick() {
    raf = 0; if (!K) return;
    const ds = [], mau = { ben: rgb1(B.p[0]), chinh: rgb1(B.p[1]), ct: rgb1(B.p[2]) };
    for (const [m, el, tron] of khungDs()) { if (!el || !el.isConnected) continue; const r = el.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.right < 2 || r.left > innerWidth - 2) continue; ds.push({ key: el.id, m: mau[m] || mau.chinh, x: r.left, y: r.top, w: r.width, h: r.height, o: el.style.opacity === '' ? 1 : +el.style.opacity, ben: m, tron: !!tron }); }
    const s = ds.map((d) => [d.key, Math.round(d.x * 2), Math.round(d.y * 2), Math.round(d.w * 2), Math.round(d.h * 2), d.o].join()).join('|');
    if (s !== cuRect) { cuRect = s; den = Math.max(den, performance.now() + 120); if (M) M.khung(ds); veDeco(ds.filter((d) => !d.tron)); }
    if (performance.now() < den) raf = requestAnimationFrame(tick);
  }

  // ---------- hoạ tiết quanh khung (chỉ để nhìn, không nhận chuột) ----------
  const goc4 = (s) => `<span class="g1">${s}</span><span class="g2">${s}</span><span class="g3">${s}</span><span class="g4">${s}</span>`;
  const RANG = (n) => `<svg viewBox="0 0 100 100"><path d="${Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, w = Math.PI / n, p = (r, q) => `${(50 + r * Math.cos(q)).toFixed(1)} ${(50 + r * Math.sin(q)).toFixed(1)}`; return (i ? 'L' : 'M') + p(40, a - w * .9) + 'L' + p(49, a - w * .5) + 'L' + p(49, a + w * .5) + 'L' + p(40, a + w * .9); }).join('')}zM50 30a20 20 0 1 0 .01 0z" fill-rule="evenodd"/>${[0, 60, 120].map((a) => `<rect x="47" y="28" width="6" height="44" transform="rotate(${a} 50 50)"/>`).join('')}<circle cx="50" cy="50" r="7"/></svg>`;
  const DECO = {
    cham: () => '<svg class="khau"><rect/></svg>',
    ve: () => '<i></i><i></i><i></i><i></i>',
    son: () => goc4('<svg viewBox="0 0 40 40"><path d="M2 38V8a6 6 0 0 1 6-6h30M7 30V13a6 6 0 0 1 6-6h17M12 22v-5a5 5 0 0 1 5-5h5"/></svg>'),
    cyber: (b) => `<span class="cat1"></span><span class="cat2"></span>${b === 'chinh' ? '<span class="soc"></span>' : ''}`,
    lai: () => goc4('') + '<span class="thn"></span><span class="thd"></span>',
    so: (b) => (b === 'ben' ? '<span class="bd b1"></span><span class="lo"></span>' : '<span class="bd b2"></span><span class="bd b3"></span>'),
    dongho: () => '<span class="vien"></span>',
    hiep: () => goc4('<svg viewBox="0 0 54 54"><path d="M2 52V14L14 2h38M8 44V18L18 8h26"/><path class="dac" d="M8 8l9 4-5 5z"/></svg>'),
    thau: (b) => (b === 'chinh' ? `<span class="rang r1">${RANG(18)}</span><span class="rang r2">${RANG(12)}</span>` : ''),
    dongco: null,
  };
  let lDeco = null;
  function trangTri() {
    if (lDeco) { lDeco.remove(); lDeco = null; }
    if (DECO[K.id]) { lDeco = h('div', { id: 'sk-deco', 'aria-hidden': 'true' }); document.body.append(lDeco); }
    // biển đèn ống báo trạng thái (Hẻm đêm)
    const cu = $('#sk-bien'); if (cu) cu.remove();
    if (K.bien) { const b = h('div', { id: 'sk-bien', class: 'sk-bien' }, h('span', { class: 'ong' }), h('p', { text: 'Đang mở' })); $('.sb-foot').before(b); }
    cuRect = ''; poke(300);
  }
  function veDeco(ds) {
    if (!lDeco) return;
    const co = new Set();
    for (const d of ds) {
      co.add(d.key); let e = lDeco.querySelector(`[data-p="${d.key}"]`);
      if (!e) { e = h('div', { class: 'sk-p' + (d.ben === 'ben' && B.ben ? ' sk-ben' : ''), 'data-p': d.key, 'data-m': d.ben }); e.innerHTML = DECO[K.id](d.ben); lDeco.append(e); }
      e.style.cssText = `transform:translate(${d.x}px,${d.y}px);width:${d.w}px;height:${d.h}px;opacity:${d.o}`;
    }
    for (const e of [...lDeco.children]) if (!co.has(e.dataset.p)) e.remove();
  }

  // ---------- dấu hiệu cạnh tên app + đồng hồ ngữ cảnh ----------
  function hieu() {
    const br = $('#sidebar .brand'); if (!br) return; let e = br.querySelector('.sk-hieu');
    if (!e) { e = h('span', { class: 'sk-hieu' }); br.prepend(e); }
    GA.putMark(K.id, e);
  }
  const pct = () => { const c = S().active; return CG.app && c ? CG.app.ctxPct(c) * 100 : 0; };
  // app.js gọi mỗi khi vẽ lại vòng ngữ cảnh; trả true = kiểu tự vẽ
  function ring(b, v) { if (!K) return false; let e = b.firstElementChild; if (!e || !e.classList.contains('sk-dh')) { b.replaceChildren(e = h('span')); } GA.draw(K.id, e, v, false); return true; }
  function big(v) { if (!K) return null; const e = h('span'); GA.draw(K.id, e, v, true); return h('div', { class: 'sk-dhto', title: 'Phần ngữ cảnh đã dùng của session này' }, e); }
  function dongHo() { const b = $('#ctl-usage'); if (b && K) ring(b, pct()); const d = $('.sk-dhto > .sk-dh'); if (d && K) GA.draw(K.id, d, pct(), true); }

  // ---------- vị trí khung chat khi không mở khung nào khác ----------
  const PHU = ['#split-col', '#nb-col', '#viewer', '#details', '#term-panel'];
  function viTri() {
    if (!K) return;
    const m = $('#main'), b = document.body.classList, c = cfg(), lay = CG.layout && CG.layout.on();
    const mo = PHU.some((q) => { const e = $(q); return e && !e.classList.contains('hidden') && !e.classList.contains('cg-mini'); }) || !!m.querySelector(':scope > :is(.sched, .skp, #kb-page), :scope > .workspace > :is(.sched, .skp, #kb-page, #mod-pane)') || !!$('#theme-dock');
    const hep = !lay && !mo && c.cot !== 'tran';
    b.toggle('sk-hep', hep); b.toggle('sk-giua', hep && (c.cot === 'giua' || (c.cot === 'tu' && !(CG.themes && CG.themes.scene() && CG.themes.scene().live))));
    poke(500);
  }
  let hen = 0; const viTriSau = () => { clearTimeout(hen); hen = setTimeout(viTri, 0); };
  function nghe() {
    const mo = new MutationObserver(viTriSau), at = { attributes: true, attributeFilter: ['class'] };
    for (const q of [...PHU, '#app']) { const e = $(q); if (e) mo.observe(e, at); }
    for (const q of ['#main', '.workspace', '#app']) { const e = $(q); if (e) new MutationObserver(viTriSau).observe(e, { childList: true }); }
    const ro = new ResizeObserver(() => poke(200)); for (const q of ['#sidebar', '#main']) ro.observe($(q));
    addEventListener('resize', () => poke(300));
    for (const ev of ['transitionrun', 'animationstart']) $('#app').addEventListener(ev, (e) => { if (e.target.id === 'sidebar' || e.target.id === 'main') poke(600); }, true);
    setInterval(nhip, 600);
  }

  // ---------- nhịp làm việc: báo cho chất liệu, biển đèn, bánh răng ----------
  const DANG = { idle: 'Đang mở', busy: 'Đang làm', wait: 'Chờ bạn', done: 'Xong rồi', error: 'Hỏng' };
  function trangThai() { const c = S().active; if (!c) return 'idle'; if (c.perms && c.perms.size) return 'wait'; if (c.busy) return 'busy'; if (c.lastEnd && Date.now() - c.lastEnd.t < 20000) return c.lastEnd.kind === 'error' ? 'error' : 'done'; return 'idle'; }
  let ttCu = '', tuLuc = 0, dongCu = '';
  function nhip() {
    if (!K || document.hidden) return; const t = trangThai(), dn = dong();
    if (dn !== dongCu) { dongCu = dn; document.body.dataset.skDong = dn; if (M) M.ngung(dn === 'tat'); if (api0.khiDoi) api0.khiDoi(); } // vừa bật / tắt Giảm hiệu ứng, chế độ nhẹ
    if (M) M.u.uV += ((t === 'busy' ? .9 : t === 'wait' ? .12 : .15) - M.u.uV) * .5;
    if (t === ttCu) return; const tu = ttCu; ttCu = t; if (t === 'busy' && tu !== 'wait') tuLuc = Date.now(); document.body.dataset.skTt = t;
    const b = $('#sk-bien'); if (b) { b.className = 'sk-bien ' + t; b.querySelector('p').textContent = DANG[t]; if (tu && CG.skinFx) CG.skinFx.bien(b); }
    if (CG.skinFx && tu === 'busy' && (t === 'done' || t === 'error') && !document.hidden) CG.skinFx.xong(t, (Date.now() - tuLuc) / 1000);
  }

  // ---------- đổi kiểu ----------
  async function save(p) { const c = cfg(); S().settings = await window.api.setSettings({ skin: { ...c, ...p, v: { ...c.v, ...(p.v || {}) } } }); }
  // kiểu mới mở tròn ra từ chỗ bấm
  async function pick(p, ev) {
    const cu = cfg().id; await save(p);
    const chay = () => apply({ vao: 'id' in p && p.id !== cu, lieu: true });
    if (p.id) await napTruoc(p.id);
    if (dong() !== 'du' || !document.startViewTransition || document.hidden) { await chay(); return; }
    const x = ev && ev.clientX ? ev.clientX : innerWidth / 2, y = ev && ev.clientX ? ev.clientY : 0, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const t = document.startViewTransition(chay);
    t.ready.then(() => goc.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 620, easing: 'cubic-bezier(.65,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
    await t.updateCallbackDone.catch(() => {});
  }
  // nạp sẵn phông của kiểu để khỏi trống chữ một nhịp
  async function napTruoc(id) { const k = SK.by[id]; if (!k) return; const f = [k.f, k.h].flatMap((n) => [`400 16px ${n}`, `600 16px ${n}`]); await Promise.race([Promise.allSettled(f.map((x) => document.fonts.load(x, 'Aạđ'))), new Promise((r) => setTimeout(r, 900))]); }

  // ---------- Cài đặt › Giao diện ----------
  function settings({ group, row, render }) {
    const c = cfg(), k = SK.by[c.id];
    const o = (id, n, m) => { const im = h('img', { alt: '', loading: 'lazy', src: `skin/mau/${id || 'goc'}.jpg` }); im.onerror = () => { im.remove(); }; return h('button', { class: 'sk-o' + (c.id === id ? ' on' : ''), 'data-kieu': id, 'aria-pressed': String(c.id === id), onclick: (e) => pick({ id }, e).then(render) }, h('span', { class: 'sk-anh' }, im), h('b', { text: n }), h('small', { text: m })); };
    const luoi = h('div', { style: 'padding:14px 16px 18px' }, h('div', { class: 'sk-luoi' }, o('', 'Nguyên bản', 'Giao diện của các bản trước')),
      Object.entries(SK.NHOM).map(([g, ten]) => [h('div', { class: 'sk-nhom', text: ten }), h('div', { class: 'sk-luoi' }, SK.L.filter((x) => x.g === g).map((x) => o(x.id, x.n, x.m)))]));
    const seg = (opts, v, fn) => h('div', { class: 'seg' }, opts.map(([x, l]) => h('button', { class: x === v ? 'on' : '', text: l, onclick: () => fn(x) })));
    const keo = (key, min) => { const out = h('output', { text: c[key] + '%' }), i = h('input', { type: 'range', class: 'plain-range', min, max: 100, step: 5, value: c[key] }); i.oninput = () => { out.textContent = i.value + '%'; if (key === 'lo') goc.style.setProperty('--lo', i.value / 100); else if (M) M.u.uK = i.value / 100; }; i.onchange = () => save({ [key]: +i.value }).then(() => apply({ lieu: true })); return h('div', { class: 'sk-keo' }, i, out); };
    const out = [group('Kiểu giao diện', 'Đổi khung, chữ, màu, đồng hồ và chuyển động của cả app. Kiểu nào cũng ghép được với mọi ảnh nền, cảnh động và nền sống.', luoi)];
    if (k) {
      const bv = bienOf(k, c);
      out.push(group(k.n, null,
        row('Màu', null, h('div', { class: 'sk-mauds' }, Object.entries(k.v).map(([v, b]) => h('button', { class: 'sk-mau' + (v === bv ? ' on' : ''), onclick: (e) => pick({ v: { [k.id]: v } }, e).then(render) }, h('i', { style: { background: `linear-gradient(135deg,${b.p[1]} 0 48%,${b.a} 48%)` } }), b.n)))),
        row('Chuyển động', reduced() ? 'Đang bật Giảm hiệu ứng nên mọi chuyển động đều tắt.' : 'Đủ: mở, đóng, bấm, gửi tin, đổi session đều chạy theo chất của kiểu. Nhẹ: chuyển động chung, không dùng shader.', seg([['du', 'Đủ'], ['nhe', 'Nhẹ'], ['tat', 'Tắt']], c.dong, (v) => save({ dong: v }).then(() => { apply(); render(); }))),
        c.dong === 'du' && !reduced() && window.CGChieu && CGChieu[k.id] ? h('div', { class: 'st-row stack' }, h('div', { class: 'st-text' }, h('div', { class: 'st-label', text: CGChieu[k.id].n }), h('div', { class: 'st-desc', text: CGChieu[k.id].mo + '. Chạy trong khung chat lúc Claude làm.' })), CGChieuChay.dai(k, k.v[bv])) : null,
        row('Chất liệu khung', 'Vân giấy, đá, vải, ánh đèn trên mặt khung. Kéo về 0 thì khung là màu trơn, nhẹ máy nhất.', keo('hieu', 0)),
        row('Độ trong của khung', 'Cho thấy nền phía sau nhiều hơn. Có chặn trên để chữ luôn đọc được.', keo('lo', 0)),
        row('Vị trí khung chat', 'Áp dụng khi không mở Preview, Chi tiết hay Terminal. Tự động: nền sống thì nép trái, còn lại ở giữa.', seg([['tu', 'Tự động'], ['trai', 'Trái'], ['giua', 'Giữa'], ['tran', 'Tràn']], c.cot, (v) => save({ cot: v }).then(() => { apply(); render(); }))),
        k.tin ? row('Tin ngắn hiện như tiêu đề', 'Yêu cầu một dòng của bạn thành tiêu đề của lượt, dễ tìm khi cuộn lại. Tin dài vẫn hiện bình thường.', (() => { const i = h('input', { type: 'checkbox' }); i.checked = c.tin !== false; i.onchange = () => save({ tin: i.checked }).then(() => apply()); return h('label', { class: 'switch' }, i, h('span', { class: 'slider' })); })()) : null));
    }
    return out;
  }

  const api0 = {
    on, apply, pick, save, settings, ring, big, poke, viTri, dong, cfg, trangThai,
    // cho theme-core / terminal / cửa sổ tách riêng
    theme: () => (K ? themeOf(K, B) : null), pal: () => (K ? SK.pal(B) : null), cssText: () => (K ? css(K, B) : ''),
    no: (x, y, mau) => { if (M && dong() === 'du') M.no(x, y, mau); }, get mat() { return M; }, get cur() { return K ? { id: K.id, v: vid, k: K, b: B } : null; },
  };
  CG.skin = api0;
  nghe();
})();
