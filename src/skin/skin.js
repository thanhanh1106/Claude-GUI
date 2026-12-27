'use strict';
// Bộ điều khiển kiểu giao diện: áp màu + phông + CSS của kiểu, vẽ chất liệu và hoạ tiết quanh khung, đồng hồ ngữ cảnh, trang chọn kiểu.
// Kiểu và nền tách rời: đổi kiểu không đụng nền, đổi nền không đụng kiểu. "Nguyên bản" (id rỗng) = tắt hết, app như trước 3.0.
(() => {
  const CG = window.CG, T = window.CGTheme, SK = window.CGSkinList, GA = window.CGGauge, SH = window.CGShade, TR = window.CGTrong;
  if (!CG || !SK || !T) return;
  const { $, h, icon } = CG, S = () => CG.S, goc = document.documentElement;
  // tr: cách lộ nền (tu = tự động theo ảnh, ben, deu, dac); trg: độ trong; mob: nhoè nền (px); giu: chỗ có chữ tự đặc thêm cho đủ đọc
  const DEF = { id: '', v: {}, dong: 'du', hieu: 100, tr: 'tu', trg: 80, mob: 4, giu: true, cot: 'tu', tin: true };
  const cfg = () => { const s = (S().settings && S().settings.skin) || {}; return { ...DEF, ...s, v: { ...(s.v || {}) } }; };
  const lite = () => !!(S().settings && S().settings.liteMode), reduced = () => !!(CG.decor && CG.decor.cfg().reduceMotion);
  const rgb3 = (x) => SK.hx(x).join(' '), rgb1 = (x) => SK.hx(x).map((v) => v / 255);
  let K = null, B = null, vid = ''; // kiểu, biến thể đang áp
  const on = () => !!K;
  const bienOf = (k, c = cfg()) => (k.v[c.v[k.id]] ? c.v[k.id] : c.v[k.id] === 'theme' && k.th && palTheme() ? 'theme' : Object.keys(k.v)[0]);
  const boMau = (k, bv) => (bv === 'theme' ? SK.tuTheme(palTheme(), palTheme().ten) : k.v[bv]);
  // bảng màu của theme đang chọn: theme trong kho có sẵn đủ màu, theme có sẵn của app thì đọc từ CSS; theme hệ thống (sáng / tối) không có màu riêng → null
  let ptKhoa = '', pt = null;
  function palTheme() {
    if (!S().settings) return null; const id = CG.decor ? CG.decor.resolveTheme(S().settings.theme || 'system') : S().settings.theme, x = T.get(id), khoa = id + '|' + ((x && x.rev) || 0); if (khoa === ptKhoa) return pt; ptKhoa = khoa;
    if (x) return (pt = { ...T.pal(x), ten: x.name, canh: x.kind !== 'color' }); pt = null;
    if (/^(system|light|dark)$/.test(id)) return null;
    for (const s of document.styleSheets) { let ds; try { ds = s.cssRules; } catch { continue; } for (const r of ds) if (r.selectorText === `:root[data-theme="${id}"]`) {
      const g = (n) => { const v = r.style.getPropertyValue('--' + n).trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : ''; }, bg = g('bg'), text = g('text'), acc = g('accent'); if (!bg || !text || !acc) return null;
      const ok = g('ok') || '#4caf7a', err = g('err') || '#e5736b', blue = g('blue') || acc; return (pt = { bg, side: g('sidebar') || bg, text, text2: g('text-2') || text, muted: g('muted') || text, acc, on: g('on-accent') || '#ffffff', ok, err, warn: g('warn') || '#d9a441', blue, pro: g('logo') || acc, cyan: blue, ten: tenTheme(id) }); } }
    return null;
  }
  const tenTheme = (id) => { const t = CG.themeTen && CG.themeTen(id); return t || id; };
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
  let luot = 0, khTheme = '';
  // phần CSS riêng của bộ màu gốc gần nhất (kính sáng, vỏ máy tối, giấy can) dùng lại cho theme cùng sáng / tối
  const svTheme = (k, b) => ({ kinh: ['suong', ''], may: ['', 'toi'], ve: ['can', ''] }[k.id] || ['', ''])[b.d ? 1 : 0] || 'theme';
  async function apply(o = {}) {
    const c = cfg(), k = SK.by[c.id] || null, my = ++luot;
    if (!k) { if (K) tat(); return; }
    const bv = bienOf(k, c), doiKieu = !K || K.id !== k.id; let doiBien = doiKieu || vid !== bv;
    if (doiKieu) { await napCss(k.id); if (my !== luot) return; }
    if (!tag) { tag = h('style', { id: 'sk-mau' }); document.head.append(tag); }
    const moi = boMau(k, bv), kh = bv === 'theme' ? ptKhoa : ''; if (kh !== khTheme) { khTheme = kh; doiBien = true; }
    if (doiBien) tag.textContent = css(k, moi);
    K = k; B = moi; vid = bv;
    goc.dataset.skin = k.id; goc.dataset.sv = bv === 'theme' ? svTheme(k, B) : bv; goc.dataset.dam = B.d ? '1' : '0'; goc.classList.toggle('sk-theme', bv === 'theme');
    if (k.tin && c.tin !== false) goc.dataset.tin = 'to'; else delete goc.dataset.tin;
    document.body.dataset.skDong = dong();
    if (doiBien || o.lieu) lieu(); else if (M) M.u.uK = c.hieu / 100;
    if (M) M.ngung(dong() === 'tat');
    if (doiKieu) { hieu(); trangTri(); }
    trongLai(); viTri(); dongHo(); if (CG.vua) CG.vua.lai(); poke(900); if (CG.layout) CG.layout.ve(); // lề và viền mỗi kiểu một khác
    if (doiBien && CG.applyTheme && !o.tuTheme) CG.applyTheme(S().settings.theme);
    dongCu = dong(); if (api0.khiDoi) api0.khiDoi();
    if (o.vao && CG.skinFx) CG.skinFx.vao(doiKieu);
  }
  function tat() {
    K = B = null; vid = '';
    for (const a of ['skin', 'sv', 'tin', 'dam']) delete goc.dataset[a];
    goc.classList.remove('sk-sh', 'sk-trong', 'sk-theme'); khTheme = ''; TT.che = 'dac'; if (lMo) { lMo.remove(); lMo = null; } delete document.body.dataset.skDong;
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
      M = SH.tao(lLieu, SH.MAT[K.id], { u: { uK: c.hieu / 100, uD: B.d ? 1 : 0, uN: rgb1(B.s[0]), uS: rgb1(B.s[1]), uG: rgb1(B.s[0]), uBo: parseFloat(cs.getPropertyValue('--bok')) || 0, uCat: K.cat || 0, uTren: tren ? 1 : 0 },
        mat() { M = null; goc.classList.remove('sk-sh'); } }); // mất ngữ cảnh WebGL: khung quay về màu đặc bằng CSS
    } catch (e) { console.warn('[skin]', e.message); M = null; }
    if (M && !tren) goc.classList.add('sk-sh');
    cuRect = ''; poke(600);
  }

  // ---------- độ trong: cho thấy ảnh nền, mức đặc của từng khung tính theo đúng ảnh đang hiện (trong.js) ----------
  const TT = { nen: null, khoa: '', che: 'dac', luot: 0, nho: new Map() }; let lMo = null, cvDo = null;
  // các phần tử đang vẽ nền, từ dưới lên
  const lopNen = () => { const l = $('#bg-layer'); return l ? [...l.querySelectorAll('#bg-media > .bg-fill, #bg-media > .bg-el:not(.bg-guard), #bg-scene img, #bg-scene canvas, #bg-scene video')].filter((e) => e.tagName !== 'IMG' || (e.complete && e.naturalWidth)) : []; };
  // nền sống vẽ bằng WebGL đọc lại chỉ ra màu đen → lấy ảnh mẫu của chính nền đó
  let anhSong = null;
  function mauSong(e) {
    if (e.tagName !== 'CANVAS' || e.getContext('2d')) return e; const x = T.get(CG.decor ? CG.decor.resolveTheme(S().settings.theme || 'system') : S().settings.theme), k = x && x.live; if (!k) return null;
    if (!anhSong || anhSong._k !== k) { anhSong = new Image(); anhSong._k = k; anhSong.onload = () => trongLai(true); anhSong.src = `../assets/live/${k}.jpg`; } return anhSong.complete && anhSong.naturalWidth ? anhSong : null;
  }
  function docNen() {
    const ds = lopNen(); if (!ds.length) return null; const w = 96, hh = Math.max(20, Math.round(w * innerHeight / innerWidth)), s = w / innerWidth;
    if (!cvDo) cvDo = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const g = cvDo; if (g.canvas.width !== w || g.canvas.height !== hh) { g.canvas.width = w; g.canvas.height = hh; }
    g.fillStyle = B.p[1]; g.fillRect(0, 0, w, hh);
    try {
      for (const e of ds) { if (e.tagName === 'VIDEO' && e.readyState < 2) continue; const a = mauSong(e); if (!a) return null; const r = e.getBoundingClientRect(), iw = a.naturalWidth || a.videoWidth || a.width, ih = a.naturalHeight || a.videoHeight || a.height, f = a === e ? getComputedStyle(e).objectFit : 'cover'; let { left: x, top: y, width: W, height: H } = r; if (f === 'cover' && iw && ih) { const k = Math.max(W / iw, H / ih); x += (W - iw * k) / 2; y += (H - ih * k) / 2; W = iw * k; H = ih * k; } g.drawImage(a, x * s, y * s, W * s, H * s); }
      const v = $('#bg-veil'), m = v ? +getComputedStyle(v).opacity || 0 : 0; if (m) { g.globalAlpha = m; g.fillStyle = SK.pal(B).bg; g.fillRect(0, 0, w, hh); g.globalAlpha = 1; }
      const d = g.getImageData(0, 0, w, hh).data, px = new Uint8Array(w * hh * 3); for (let i = 0, j = 0; i < d.length; i += 4) { px[j++] = d[i]; px[j++] = d[i + 1]; px[j++] = d[i + 2]; } return { w, h: hh, px };
    } catch (e) { g.globalAlpha = 1; cvDo = null; return null; } // ảnh bị khoá đọc điểm ảnh → coi như chưa đo được
  }
  // đọc lại nền khi đổi ảnh, đổi cỡ cửa sổ; nền động thì đọc mỗi 4 giây. Đọc trong khung hình kế tiếp, sau lượt vẽ của nền sống
  const khoaNen = () => lopNen().map((e) => (e.src || e.tagName) + e.className).join('|') + '|' + innerWidth + 'x' + innerHeight + '|' + getComputedStyle(goc).getPropertyValue('--bg-veil');
  function trongLai(ep) {
    if (!K) return; const dongNen = lopNen().some((e) => e.tagName !== 'IMG' || /\.gif/i.test(e.src)), k = khoaNen(); if (!ep && k === TT.khoa && TT.nen && !dongNen) { cheDo(); return; }
    setTimeout(() => requestAnimationFrame(() => { if (!K) return; const n = docNen(); TT.khoa = khoaNen(); if (n || !lopNen().length) TT.nen = n; TT.nho.clear(); cheDo(); }), 0);
  }
  function cheDo() {
    const c = cfg(), hop = !!TT.nen && TR.hop(TT.nen, B.d), che = !TT.nen || lite() ? 'dac' : c.tr === 'tu' ? (!hop ? 'dac' : B.d ? 'ben' : 'deu') : c.tr; // cột sáng giữa ảnh sáng trông như tấm khăn nên kiểu sáng thì trong đều
    if (che !== TT.che) TT.che = che; goc.classList.toggle('sk-trong', che !== 'dac'); goc.style.setProperty('--mob', c.mob + 'px');
    if (che === 'dac' || !c.mob) { if (lMo) { lMo.remove(); lMo = null; } } else if (!lMo) { lMo = h('div', { id: 'sk-mo', 'aria-hidden': 'true' }); document.body.insertBefore(lMo, lLieu && lLieu.isConnected && !lLieu.classList.contains('tren') ? lLieu : $('#app')); }
    cuRect = ''; poke(200);
  }
  const chuCua = (k, b, ben) => { const p = SK.pal(b, ben && b.ben ? 'ben' : ''); return [p.text2, p.muted]; };
  // độ đặc từng phần của một khung → { c, a } cho shader và dải màu CSS (kiểu Kính, máy không có WebGL)
  function dacKhung(m, el, r) {
    if (TT.che === 'dac') return { c: [0, 0, 0, 0], a: [1, 1, 1, 0] };
    const c = cfg(), lo = c.trg / 100, ben = m === 'ben', W = innerWidth, H = innerHeight, ro = Math.round(c.mob / (W / 96)), mau = ben ? B.p[0] : m === 'ct' ? B.p[2] : B.p[1], chu = chuCua(K, B, ben), a = TR.muc(TT.che, lo, ben);
    let x0 = r.left, x1 = r.right, x2 = 0, x3 = 0, dau = 0, chat = null; const lay = el.dataset.k;
    if (el.id === 'main') { const q = $('#chat-col').getBoundingClientRect(); chat = q; dau = $('#titlebar').offsetHeight; if (q.left > r.left + 20) { x2 = r.left; x3 = q.left; } else if (q.right < r.right - 20) { x2 = q.right; x3 = r.right; } } else if (lay === 'chat') { chat = r; dau = 34; }
    if (chat && chat.width > 40) { const cot = Math.min(chat.width - 24, (parseFloat(getComputedStyle(goc).getPropertyValue('--cot')) || 820) + 20), g = chat.left + chat.width / 2; x0 = g - cot / 2; x1 = g + cot / 2; } else if (chat) { x0 = r.left; x1 = r.right; }
    const giu = (x, y, w, h2, tu) => (c.giu && w > 4 && h2 > 4 ? TR.can(TT.nen, ro, [x / W, y / H, w / W, h2 / H], mau, chu, tu) : tu);
    a.cot = giu(x0, r.top + dau, x1 - x0, r.height - dau, a.cot); if (x3 > x2) a.cot = Math.max(a.cot, giu(x2, r.top + dau, x3 - x2, r.height - dau, a.cot)); if (dau) a.dau = giu(r.left, r.top, r.width, dau, a.dau);
    if (TT.che === 'deu') a.le = a.dau = a.cot = Math.max(a.cot, dau ? a.dau : 0); else if (!chat) a.le = a.cot;
    return { c: [x0, x1, x2, x3], a: [a.le, a.cot, a.dau, chat ? dau : 0] };
  }
  function daiMau(d, m) { const p = rgb3(m === 'ben' ? B.p[0] : m === 'ct' ? B.p[2] : B.p[1]), v = (a) => `rgb(${p} / ${a.toFixed(3)})`, X = (x) => Math.round(x - d.x) + 'px', [x0, x1, x2, x3] = d.c, [le, cot, dau, hd] = d.a; const kia = x3 > x2 ? (x2 <= d.x + 2 ? [`${v(cot)} 0 ${X(x3)}`, `${v(le)} ${X(x3)} ${X(Math.max(x3, x0 - 90))}`] : [`${v(le)} 0 ${X(x0 - 90)}`]) : [`${v(le)} 0 ${X(x0 - 90)}`]; const s = `linear-gradient(90deg,${kia.join()},${v(cot)} ${X(x0 - 16)} ${X(x1 + 16)},${v(le)} ${X(x1 + 90)}${x3 > x2 && x2 > d.x + 2 ? `,${v(le)} ${X(x2)},${v(cot)} ${X(x2)}` : ''})`; return hd && dau > le ? `linear-gradient(180deg,${v((dau - le) / Math.max(.02, 1 - le))} 0 ${hd}px,transparent ${hd + 26}px),${s}` : s; }

  // ---------- theo dõi vị trí khung: chỉ đọc khi vừa có thay đổi (kéo, mở khung, chuyển cảnh) ----------
  const khungDs = () => (CG.layout && CG.layout.on() ? CG.layout.panels() : [['ben', $('#sidebar')], ['chinh', $('#main')]]);
  let den = 0, raf = 0, cuRect = '';
  function poke(ms = 700) { den = Math.max(den, performance.now() + ms); if (!raf && K) raf = requestAnimationFrame(tick); }
  function tick() {
    raf = 0; if (!K) return;
    const ds = [], mau = { ben: rgb1(B.p[0]), chinh: rgb1(B.p[1]), ct: rgb1(B.p[2]) };
    for (const [m, el, tron] of khungDs()) { if (!el || !el.isConnected) continue; const r = el.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.right < 2 || r.left > innerWidth - 2) continue; ds.push({ key: el.id, el, r, m: mau[m] || mau.chinh, x: r.left, y: r.top, w: r.width, h: r.height, o: el.style.opacity === '' ? 1 : +el.style.opacity, ben: m, tron: !!tron }); }
    const s = ds.map((d) => [d.key, Math.round(d.x * 2), Math.round(d.y * 2), Math.round(d.w * 2), Math.round(d.h * 2), d.o].join()).join('|');
    if (s !== cuRect) { cuRect = s; den = Math.max(den, performance.now() + 120);
      for (const d of ds) { const kk = [d.key, d.el.dataset.k, Math.round(d.x / 6), Math.round(d.y / 6), Math.round(d.w / 6), Math.round(d.h / 6)].join(); let v = TT.nho.get(kk); if (!v) { v = dacKhung(d.ben, d.el, d.r); if (TT.nho.size > 60) TT.nho.clear(); TT.nho.set(kk, v); } d.c = v.c; d.a = v.a; if (TT.che !== 'dac' && !goc.classList.contains('sk-sh')) d.el.style.setProperty('--nen-k', daiMau(d, d.ben)); }
      if (lMo) { while (lMo.children.length > ds.length) lMo.lastChild.remove(); ds.forEach((d, i) => { const e = lMo.children[i] || lMo.appendChild(h('i')); e.style.cssText = `transform:translate(${d.x}px,${d.y}px);width:${d.w}px;height:${d.h}px;opacity:${d.o}`; }); }
      if (M) M.khung(ds); veDeco(ds.filter((d) => !d.tron)); }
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
  const PHU = ['#split-col', '#nb-col', '#tm-col', '#viewer', '#details', '#term-panel'];
  function viTri() {
    if (!K) return;
    const m = $('#main'), b = document.body.classList, c = cfg(), lay = CG.layout && CG.layout.on();
    const mo = PHU.some((q) => { const e = $(q); return e && !e.classList.contains('hidden') && !e.classList.contains('cg-mini'); }) || !!m.querySelector(':scope > :is(.sched, .skp, #kb-page), :scope > .workspace > :is(.sched, .skp, #kb-page, #mod-pane)') || !!$('#theme-dock');
    const hep = !lay && !mo && c.cot !== 'tran';
    b.toggle('sk-hep', hep); b.toggle('sk-giua', hep && (c.cot === 'giua' || (c.cot === 'tu' && !(CG.themes && CG.themes.scene() && CG.themes.scene().live))));
    trongLai(); poke(500);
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
    setInterval(() => { if (K && !document.hidden && cfg().tr !== 'dac') trongLai(); }, 4000);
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
  let loc = '';
  const chipTheme = (k, bv, render) => { if (!k.th) return null; const p = palTheme(); return h('button', { class: 'sk-mau' + (bv === 'theme' ? ' on' : ''), title: p ? 'Lấy màu của theme đang chọn; đổi theme thì kiểu đổi theo' : 'Theme hệ thống không có màu riêng. Bấm để mở Kho theme', onclick: (e) => (p ? pick({ v: { [k.id]: 'theme' } }, e).then(render) : CG.themes && CG.themes.open && CG.themes.open()) }, p ? h('i', { style: { background: `linear-gradient(135deg,${p.bg} 0 48%,${p.acc} 48%)` } }) : icon('palette', 15), p ? `Theo theme: ${p.ten}` : 'Theo theme…'); };
  function settings({ group, row, render }) {
    const c = cfg(), k = SK.by[c.id], nen = TT.nen, ro = Math.round(c.mob / (innerWidth / 96));
    // mỗi kiểu để trong được tới đâu trên ảnh nền đang dùng: đo ở cột chat và thanh bên với đúng bộ màu đang chọn của kiểu đó
    const nhan = (x) => { if (!nen) return null; const b = boMau(x, bienOf(x, c)), hop = TR.hop(nen, b.d), v = hop ? TR.toiDa(nen, ro, [[[.24, .08, .7, .9], b.p[1], chuCua(x, b)], [[.01, .02, .17, .96], b.p[0], chuCua(x, b, true)]]) : 0; return h('span', { class: 'sk-nh' + (hop ? ' hop' : ''), title: hop ? 'Trong hơn mức này thì vài chỗ khó đọc; bật "Giữ chữ luôn đọc được" thì app tự lo' : 'Sáng tối lệch với ảnh nền, để trong sẽ bệch hoặc xỉn màu', text: hop ? `Hợp nền, trong tới ${v}%` : 'Nên để đặc' }); };
    const o = (id, n, m) => { const im = h('img', { alt: '', loading: 'lazy', src: `skin/mau/${id || 'goc'}.jpg` }); im.onerror = () => { im.remove(); }; return h('button', { class: 'sk-o' + (c.id === id ? ' on' : ''), 'data-kieu': id, 'aria-pressed': String(c.id === id), onclick: (e) => pick({ id }, e).then(render) }, h('span', { class: 'sk-anh' }, im), h('b', { text: n }), h('small', { text: m }), id ? nhan(SK.by[id]) : null); };
    const seg = (opts, v, fn) => h('div', { class: 'seg' }, opts.map(([x, l]) => h('button', { class: x === v ? 'on' : '', text: l, onclick: () => fn(x) })));
    if (loc === 'hop' && !nen) loc = '';
    const qua = (x) => (loc === 'hop' ? TR.hop(nen, boMau(x, bienOf(x, c)).d) : loc === 'th' ? !!x.th : true);
    const luoi = h('div', { style: 'padding:14px 16px 18px' }, h('div', { class: 'sk-loc' }, seg([['', 'Tất cả'], ...(nen ? [['hop', 'Hợp nền đang dùng']] : []), ['th', 'Đổi màu theo theme']], loc, (v) => { loc = v; render(); }), nen ? h('small', { text: TR.toi(nen) ? 'Nền đang tối, hợp với kiểu tối.' : 'Nền đang sáng, hợp với kiểu sáng.' }) : null),
      loc ? null : h('div', { class: 'sk-luoi' }, o('', 'Nguyên bản', 'Giao diện của các bản trước')),
      Object.entries(SK.NHOM).map(([g, ten]) => { const ds = SK.L.filter((x) => x.g === g && qua(x)); return ds.length ? [h('div', { class: 'sk-nhom', text: ten }), h('div', { class: 'sk-luoi' }, ds.map((x) => o(x.id, x.n, x.m)))] : null; }));
    const keo = (key, min, max = 100, step = 5, dv = '%') => { const out = h('output', { text: c[key] + dv }), i = h('input', { type: 'range', class: 'plain-range', min, max, step, value: c[key] }); i.oninput = () => { out.textContent = i.value + dv; if (key === 'hieu') { if (M) M.u.uK = i.value / 100; } else { S().settings = { ...S().settings, skin: { ...c, [key]: +i.value } }; TT.nho.clear(); cheDo(); } }; i.onchange = () => save({ [key]: +i.value }).then(() => apply({ lieu: true })); return h('div', { class: 'sk-keo' }, i, out); };
    const out = [group('Kiểu giao diện', 'Đổi khung, chữ, màu, đồng hồ và chuyển động của cả app. Kiểu nào cũng ghép được với mọi ảnh nền, cảnh động và nền sống.', luoi)];
    if (k) {
      const bv = bienOf(k, c);
      out.push(group(k.n, null,
        row('Màu', null, h('div', { class: 'sk-mauds' }, Object.entries(k.v).map(([v, b]) => h('button', { class: 'sk-mau' + (v === bv ? ' on' : ''), onclick: (e) => pick({ v: { [k.id]: v } }, e).then(render) }, h('i', { style: { background: `linear-gradient(135deg,${b.p[1]} 0 48%,${b.a} 48%)` } }), b.n)), chipTheme(k, bv, render))),
        k.th ? null : h('div', { class: 'st-row' }, h('div', { class: 'st-text' }, h('div', { class: 'st-desc', text: `${k.n} giữ màu riêng vì màu chính là chất liệu của kiểu. Theme chỉ đổi phần nền.` }))),
        row('Chuyển động', reduced() ? 'Đang bật Giảm hiệu ứng nên mọi chuyển động đều tắt.' : 'Đủ: mở, đóng, bấm, gửi tin, đổi session đều chạy theo chất của kiểu. Nhẹ: chuyển động chung, không dùng shader.', seg([['du', 'Đủ'], ['nhe', 'Nhẹ'], ['tat', 'Tắt']], c.dong, (v) => save({ dong: v }).then(() => { apply(); render(); }))),
        c.dong === 'du' && !reduced() && window.CGChieu && CGChieu[k.id] ? h('div', { class: 'st-row stack' }, h('div', { class: 'st-text' }, h('div', { class: 'st-label', text: CGChieu[k.id].n }), h('div', { class: 'st-desc', text: CGChieu[k.id].mo + '. Chạy trong khung chat lúc Claude làm.' })), CGChieuChay.dai(k, k.v[bv])) : null,
        row('Chất liệu khung', 'Vân giấy, đá, vải, ánh đèn trên mặt khung. Kéo về 0 thì khung là màu trơn, nhẹ máy nhất.', keo('hieu', 0)),
        row('Lộ nền', !nen ? 'Chưa có ảnh nền hay cảnh nền nên khung để đặc. Chọn nền ở mục Ảnh nền hoặc Kho theme.' : c.tr === 'tu' ? (TR.hop(nen, B.d) ? `Tự động: nền này hợp với kiểu nên đang để ${B.d ? 'lộ hai bên cột chữ' : 'trong đều cả khung'}.` : 'Tự động: nền này lệch sáng tối với kiểu nên đang để đặc.') : c.tr === 'ben' ? 'Hai bên cột chữ trong hẳn, chỗ có chữ đặc hơn.' : c.tr === 'deu' ? 'Cả khung cùng trong một mức.' : 'Khung che kín nền.', seg([['tu', 'Tự động'], ['ben', 'Hai bên'], ['deu', 'Trong đều'], ['dac', 'Đặc']], c.tr, (v) => save({ tr: v }).then(() => { trongLai(true); setTimeout(render, 60); }))),
        ...(nen && TT.che !== 'dac' ? [row('Độ trong', 'Kéo lên để thấy nền nhiều hơn.', keo('trg', 0)), row('Nhoè nền sau khung', 'Nền rối thì tăng lên cho dễ đọc. Về 0 thì nền nét như ngoài khung, nhẹ máy nhất.', keo('mob', 0, 40, 1, 'px')),
          row('Giữ chữ luôn đọc được', 'Chỗ có chữ tự đặc thêm vừa đủ, đo theo đúng ảnh đang hiện.', (() => { const i = h('input', { type: 'checkbox' }); i.checked = c.giu !== false; i.onchange = () => save({ giu: i.checked }).then(() => { TT.nho.clear(); cheDo(); }); return h('label', { class: 'switch' }, i, h('span', { class: 'slider' })); })())] : []),
        row('Vị trí khung chat', 'Áp dụng khi không mở Preview, Chi tiết hay Terminal. Tự động: nền sống thì nép trái, còn lại ở giữa.', seg([['tu', 'Tự động'], ['trai', 'Trái'], ['giua', 'Giữa'], ['tran', 'Tràn']], c.cot, (v) => save({ cot: v }).then(() => { apply(); render(); }))),
        k.tin ? row('Tin ngắn hiện như tiêu đề', 'Yêu cầu một dòng của bạn thành tiêu đề của lượt, dễ tìm khi cuộn lại. Tin dài vẫn hiện bình thường.', (() => { const i = h('input', { type: 'checkbox' }); i.checked = c.tin !== false; i.onchange = () => save({ tin: i.checked }).then(() => apply()); return h('label', { class: 'switch' }, i, h('span', { class: 'slider' })); })()) : null));
    }
    return out;
  }

  const api0 = {
    on, apply, pick, save, settings, ring, big, poke, viTri, dong, cfg, trangThai,
    // vừa chọn một bộ màu trong Kho theme: kiểu nào nhận màu theme thì đổi theo ngay
    async nhanTheme() { if (!K) return; if (!K.th) return CG.toast(`Kiểu ${K.n} giữ màu riêng, theme chỉ đổi phần nền.`); if (!palTheme()) return; await save({ v: { [K.id]: 'theme' } }); await apply({ lieu: true }); },
    // app vừa đổi theme (chọn tay hoặc tự đổi theo giờ) mà kiểu đang theo theme
    theoTheme() { if (K && cfg().v[K.id] === 'theme' && (bienOf(K) !== vid || (palTheme(), ptKhoa !== khTheme))) apply({ lieu: true, tuTheme: true }); },
    get trong() { return { che: TT.che, nen: TT.nen }; }, trongLai,
    // cho theme-core / terminal / cửa sổ tách riêng
    theme: () => (K ? themeOf(K, B) : null), pal: () => (K ? SK.pal(B) : null), cssText: () => (K ? css(K, B) : ''),
    no: (x, y, mau) => { if (M && dong() === 'du') M.no(x, y, mau); }, get mat() { return M; }, get cur() { return K ? { id: K.id, v: vid, k: K, b: B } : null; },
  };
  CG.skin = api0;
  nghe();
})();
