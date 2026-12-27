'use strict';
// Giao diện và chuyển động của trang điện thoại: áp kiểu giao diện, theme, nền; chuyển cảnh, nhịp bấm, dải cảnh lúc Claude làm.
// Dùng lại đúng tệp của app trên máy tính (/skin/…): đổi ở đó thì ở đây đổi theo. Nạp sớm trong <head> để mở trang không bị nháy màu.
window.CGKieu = (() => {
  const G = document.documentElement, LS = { get: (k, d) => { try { const v = localStorage.getItem('cg.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('cg.' + k, JSON.stringify(v)); } catch {} } };
  // may: theo máy tính; id: kiểu ('' = Nguyên bản); v: bộ màu của từng kiểu; th: theme đã chọn { id, ten, pal, dark, canh }; nen: hiện nền; dong: '' = theo điện thoại
  const DEF = { may: true, id: '', v: {}, th: null, nen: true, dong: '' };
  const cfg = () => { const c = LS.get('kieu', {}); return { ...DEF, ...c, v: { ...(c.v || {}) } }; };
  const giamMay = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dong = () => cfg().dong || (giamMay() ? 'tat' : 'du');
  let PC = LS.get('kpc', null), N = { k: null, b: null, pal: null, nen: null }, san = false, luot = 0; // PC: giao diện máy tính báo về; N: thứ đang áp
  const SK = () => window.CGSkinList, T = () => window.CGTheme;
  // chieu.js, chieu2.js đọc công tắc giảm hiệu ứng ở đây
  window.CG = window.CG || { decor: { cfg: () => ({ reduceMotion: dong() !== 'du' }) } };

  // ---------- áp ngay bản lần trước ----------
  let tag = null, lk = null, lf = null;
  const datTag = (t) => { if (!tag) { tag = document.createElement('style'); tag.id = 'kc-mau'; document.head.append(tag); } tag.textContent = t; };
  const phong = () => { if (!lf) { lf = document.createElement('link'); lf.rel = 'stylesheet'; lf.href = '/skin/fonts.css'; document.head.append(lf); } }; // chữ của các kiểu: chỉ tải kiểu chữ nào có dùng
  function datKieu(id) {
    if (id) phong();
    if ((lk ? lk.dataset.id : '') === id) return Promise.resolve(); const cu = lk; if (!id) { if (cu) cu.remove(); lk = null; return Promise.resolve(); }
    return new Promise((ok) => { const l = (lk = document.createElement('link')); l.rel = 'stylesheet'; l.href = `/skin/k/${id}.css`; l.dataset.id = id; l.onload = l.onerror = () => { if (cu) cu.remove(); ok(); }; const m = document.querySelector('link[href="/kieu.css"]'); m ? m.before(l) : document.head.append(l); });
  }
  function datCo(o) { for (const k of ['skin', 'sv', 'dam', 'bang']) o[k] ? (G.dataset[k] = o[k]) : delete G.dataset[k]; G.classList.toggle('sk-theme', !!o.theme); const m = document.querySelector('meta[name=theme-color]'); if (m && o.mau) m.content = o.mau; }
  const nho = LS.get('kc', null); if (nho && nho.css) { datCo(nho.co); datTag(nho.css); datKieu(nho.co.skin || ''); } G.dataset.dong = dong();

  // ---------- tính giao diện phải áp ----------
  function tinh() {
    const c = cfg(), S = SK(); if (!S || !T()) return null; const o = { k: null, v: '', b: null, pal: null, dark: 0, nen: null, op: .5, sd: '', acc: '', ten: '' };
    if (c.may && PC) {
      const k = S.by[PC.id]; if (k) { o.k = k; o.v = PC.v; o.b = PC.v === 'theme' && PC.b ? PC.b : k.v[PC.v] || Object.values(k.v)[0]; } else if (PC.pal) { o.pal = PC.pal; o.dark = PC.dark; o.op = PC.op || .5; } else o.sd = PC.sd || '';
      o.nen = PC.nen || null; o.acc = PC.acc || ''; o.ten = PC.ten || '';
    } else if (!c.may) {
      const k = S.by[c.id]; if (k) { o.k = k; o.v = c.v[k.id] === 'theme' && k.th && c.th && c.th.pal ? 'theme' : k.v[c.v[k.id]] ? c.v[k.id] : Object.keys(k.v)[0]; o.b = o.v === 'theme' ? S.tuTheme(c.th.pal, c.th.ten) : k.v[o.v]; } else if (c.th && c.th.pal) { o.pal = c.th.pal; o.dark = c.th.dark; }
      if (c.th) { o.ten = c.th.ten; if (c.th.canh) o.nen = { k: 'canh', id: c.th.canh }; }
    }
    if (!c.nen) o.nen = null; return o;
  }
  const doi = new Set(); // ai cần biết khi giao diện đổi
  async function ap(vao) {
    const o = tinh(), my = ++luot; if (!o) return; const S = SK(); let css = '', co = { skin: '', sv: '', dam: '', bang: '' };
    if (o.k) { css = S.css(T(), o.k, o.b); co = { skin: o.k.id, sv: o.v === 'theme' ? S.svTheme(o.k, o.b) : o.v, dam: o.b.d ? '1' : '0', bang: '', mau: o.b.p[1], theme: o.v === 'theme' ? 1 : 0 }; } else if (o.pal) { css = T().css({ kind: 'color', dark: o.dark, c: S.c120(o.pal) }, 'html[data-bang][data-dam]'); co = { skin: '', sv: '', dam: o.dark ? '1' : '0', bang: '1', mau: o.pal.bg }; }
    if (!o.k && o.acc) css += `\nhtml{--accent:${o.acc}!important;--accent-ink:${window.CGMau ? window.CGMau.chuTren(o.acc) : '#fff'}!important;--accent-soft:color-mix(in srgb,${o.acc} 16%,transparent)!important}`;
    await datKieu(co.skin); if (my !== luot) return; datTag(css); datCo(co); G.dataset.dong = dong(); const dk = (N.k && N.k.id) !== (o.k && o.k.id) || N.v !== o.v; N = o; if (!co.mau) { const m = document.querySelector('meta[name=theme-color]'); requestAnimationFrame(() => { if (m) m.content = getComputedStyle(G).getPropertyValue('--bg').trim(); }); }
    LS.set('kc', css.length < 60000 ? { css, co } : null); veNen(); await napDong(); lieu(); for (const f of doi) try { f(vao, dk); } catch (e) { console.warn(e); }
  }
  let khoaPC = ''; function tuMay(l) { const k = JSON.stringify(l || {}); if (k === khoaPC) return; khoaPC = k; PC = l || {}; LS.set('kpc', k.length < 9000 ? PC : null); if (cfg().may) ap(); }
  function dat(o, vao) { const c = cfg(); LS.set('kieu', { ...c, ...o, v: { ...c.v, ...(o.v || {}) } }); return ap(vao); }

  // ---------- nền: vẽ một lần ra canvas (cảnh SVG động mà để chạy cả ngày thì nóng máy), rồi đo xem khung phải đặc cỡ nào để chữ đủ đọc ----------
  let lNen = null, khoaNen = '', dac = 1;
  const urlNen = (n) => (n.k === 'canh' ? `/canh/${n.id}.svg` : n.k === 'song' ? `/song/${n.id}.jpg` : `/api/nen?r=${n.id}`);
  const tai = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
  function datDac(a) { dac = a; G.style.setProperty('--dac', a.toFixed(3)); lieu(true); }
  async function veNen() {
    const n = N.nen, k = n ? JSON.stringify(n) + innerWidth + 'x' + innerHeight + (N.k ? N.k.id + N.v : N.pal ? N.pal.bg : G.dataset.theme || '') : ''; if (k === khoaNen) return; khoaNen = k;
    if (!n) { G.classList.remove('co-nen'); if (lNen) { lNen.remove(); lNen = null; } return datDac(1); }
    let im; try { im = await tai(urlNen(n)); } catch { if (n.k === 'canh') try { im = await tai(`/canh/${n.id}.webp`); } catch {} } if (k !== khoaNen) return; if (!im) { G.classList.remove('co-nen'); if (lNen) { lNen.remove(); lNen = null; } return datDac(1); }
    const W = innerWidth, H = innerHeight, r = Math.min(1.5, devicePixelRatio || 1), cv = document.createElement('canvas'), g = cv.getContext('2d'), iw = im.naturalWidth || 1600, ih = im.naturalHeight || 900; cv.width = Math.round(W * r); cv.height = Math.round(H * r);
    const s = Math.max(cv.width / iw, cv.height / ih), w = iw * s, h = ih * s, fx = (n.x == null ? 50 : n.x) / 100, fy = (n.y == null ? 50 : n.y) / 100; g.drawImage(im, Math.min(0, Math.max(cv.width - w, cv.width / 2 - w * fx)), Math.min(0, Math.max(cv.height - h, cv.height / 2 - h * fy)), w, h);
    if (!lNen) { lNen = document.createElement('div'); lNen.id = 'nen'; lNen.setAttribute('aria-hidden', 'true'); document.body.prepend(lNen); } lNen.replaceChildren(cv); G.classList.add('co-nen');
    let a = .94; try { // chữ thường phải đạt 4,5 ngay cả ở chỗ khó đọc nhất của ảnh
      if (!window.CGTrong) await nap('/skin/trong.js'); const q = 48, hh = Math.max(20, Math.round(q * H / W)), c2 = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c2.canvas.width = q; c2.canvas.height = hh; c2.drawImage(cv, 0, 0, q, hh); const d = c2.getImageData(0, 0, q, hh).data, px = new Uint8Array(q * hh * 3); for (let i = 0, j = 0; i < d.length; i += 4) { px[j++] = d[i]; px[j++] = d[i + 1]; px[j++] = d[i + 2]; }
      const S = SK(), cs = getComputedStyle(G), hex = (v) => (/^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : null), p = N.k ? S.pal(N.b) : N.pal, kh = N.k ? N.b.p[1] : p ? p.bg : hex(cs.getPropertyValue('--bg')), mau = ['--text-2', '--muted', '--accent-text', '--accent', '--err', '--ok'].map((v) => hex(cs.getPropertyValue(v))).filter((v) => v && S.ratio(v, kh) >= 4.8); if (p) mau.push(p.text2, p.muted);
      const luoi = { w: q, h: hh, px }; a = Math.min(.97, Math.max(...mau.map((m) => window.CGTrong.can(luoi, 1, [0, 0, 1, 1], kh, [m, m], .62))) + .02); // màn điện thoại nhỏ, hay xem ngoài trời: chữ phụ cũng phải đủ 4,5
    } catch {} if (k === khoaNen) datDac(a);
  }

  // ---------- nạp sau: chỉ khi kiểu cần tới ----------
  const NAP = new Map(); const nap = (src) => { if (!NAP.has(src)) NAP.set(src, new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { NAP.delete(src); no(new Error(src)); }; document.head.append(s); })); return NAP.get(src); };
  async function napDong() {
    if (!san || !N.k) return; try {
      await Promise.all(['/skin/tep.js', '/skin/gauge.js'].map(nap)); if (dong() !== 'du') return;
      await Promise.all([nap('/skin/man.js'), nap('/skin/shade.js'), nap('/skin/chieu.js').then(() => nap('/skin/chieu2.js'))]); if (N.k && window.CGMan) window.CGMan.chuan(N.k.id, N.b);
    } catch (e) { console.warn('[kieu]', e.message); }
  }

  // ---------- chất liệu khung bằng WebGL: chỉ chạy lúc đang dùng, để yên 14 giây thì đứng lại ----------
  let M = null, lLieu = null, khoaLieu = '', henNgu = 0;
  const mot = (x) => SK().hx(x).map((v) => v / 255);
  function lieu(chiKhung) {
    const S = window.CGShade, k = N.k, can = !!(san && k && S && S.MAT[k.id] && dong() !== 'nhe' && !document.hidden), kh = can ? k.id + '|' + N.v + '|' + N.b.p.join() + N.b.s.join() : '';
    if (kh !== khoaLieu) {
      khoaLieu = kh; if (M) { M.huy(); M = null; } G.classList.remove('co-lieu', 'lieu-tren'); if (lLieu) { lLieu.remove(); lLieu = null; } if (!can) return;
      const tren = k.id === 'kinh', b = N.b; lLieu = document.createElement('div'); lLieu.id = 'lieu'; lLieu.setAttribute('aria-hidden', 'true'); document.getElementById('app').before(lLieu);
      try { M = S.tao(lLieu, S.MAT[k.id], { u: { uK: (cfg().may && PC && PC.h != null ? PC.h : 100) / 100, uD: b.d ? 1 : 0, uN: mot(b.s[0]), uS: mot(b.s[1]), uG: mot(b.s[0]), uBo: 0, uCat: 0, uTren: tren ? 1 : 0 }, mat() { M = null; khoaLieu = ''; G.classList.remove('co-lieu', 'lieu-tren'); } }); } catch (e) { console.warn('[lieu]', e.message); M = null; }
      if (!M) { lLieu.remove(); lLieu = null; return; } G.classList.add(tren ? 'lieu-tren' : 'co-lieu');
    } else if (!chiKhung || !M) return;
    // mép khung lùi ra ngoài màn hình một chút: chỉ thấy chất liệu, không thấy viền
    M.khung([{ x: -3, y: -3, w: innerWidth + 6, h: innerHeight + 6, m: mot(N.b.p[1]), o: G.classList.contains('lieu-tren') ? 1 : dac, c: [0, 0, 0, 0], a: [1, 1, 1, 0] }]); thuc();
  }
  function thuc() { if (!M) return; clearTimeout(henNgu); if (dong() !== 'du' || document.hidden) return M.ngung(true); M.ngung(false); henNgu = setTimeout(() => M && M.ngung(true), 14000); }
  addEventListener('pointerdown', thuc, { passive: true, capture: true }); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (M) M.ngung(true); } else { lieu(true); thuc(); } });
  let hR = 0; addEventListener('resize', () => { clearTimeout(hR); hR = setTimeout(() => { if (Math.abs(innerWidth - (veNen.w || innerWidth)) > 40) khoaNen = ''; veNen.w = innerWidth; veNen(); lieu(true); }, 260); });

  // =====================================================================
  // Chuyển động
  // =====================================================================
  const man = () => (dong() === 'du' && N.k && window.CGMan && window.CGMan.san && !document.hidden ? window.CGMan : null);
  let cham = { x: innerWidth / 2, y: innerHeight / 2, t: -1e4 }; const tu = () => (performance.now() - cham.t < 900 ? [cham.x, cham.y] : null);
  const rec = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, goc = (e) => parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0;
  function mauNen(el) { const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(getComputedStyle(el).backgroundColor); return m && (m[4] == null || +m[4] > .8) ? [m[1] / 255, m[2] / 255, m[3] / 255] : mot(N.b.p[1]); }
  const mo = (el, o = {}) => { const m = man(); if (!m || !el) return false; const r = rec(el); if (r.w < 4 || r.h < 4) return false; return m.mo({ el, r, ms: 380, p: mauNen(el), bo: goc(el), g: tu(), ...o }); };
  const tan = (r, o = {}) => { const m = man(); return !!(m && r && r.w > 4 && r.h > 4 && m.tan({ r, ms: 280, p: mot(N.b.p[1]), g: tu(), ...o })); };
  const bam = (x, y, o) => { const m = man(); return m ? m.bam(x, y, o) : false; };
  // hàng trong danh sách lần lượt hiện ra; mỗi kiểu một dáng (tep.js). d: từ phải sang (1) hay từ trái (-1)
  function hang(goc0, d = 1, q = '.it, .pl, .tk, .lim, .set, .ask, .sec, .hang', toi = 16) {
    if (dong() === 'tat' || !goc0) return; const H = window.CGTep && window.CGTep.HANG, f = (dong() === 'du' && H && N.k && H[N.k.id]) || ((x) => [[{ opacity: 0, transform: `translate3d(${x * 16}px,10px,0)` }, { opacity: 1, transform: 'none' }], 300, 'cubic-bezier(.2,.85,.25,1)', 26]);
    let i = 0; for (const e of goc0.querySelectorAll(q)) { if (i >= toi) break; const r = e.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) continue; const [kf, ms, ez, tre] = f(d); e.animate(kf, { duration: ms, easing: ez, delay: i * Math.min(tre + 8, 34), fill: 'backwards' }); i++; }
  }
  const vaoHang = (els) => { const H = window.CGTep && window.CGTep.HANG, f = dong() === 'du' && H && N.k && H[N.k.id]; if (dong() === 'tat') return; els.slice(-4).forEach((e, i) => { const [kf, ms, ez] = f ? f(1) : [[{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 280, 'cubic-bezier(.2,.85,.25,1)']; e.animate(kf, { duration: ms, easing: ez, delay: i * 40, fill: 'backwards' }); }); };
  // nhịp gửi tin: từ ô nhập bay tới tin vừa gửi
  let thoiGui = null; function gui(A, B) { if (dong() !== 'du' || !N.k || !window.CGChieuChay || !B) return false; if (thoiGui) try { thoiGui(); } catch {} const a = rec(A), b = rec(B); if (b.w < 4) return false; thoiGui = window.CGChieuChay.gui(N.k, N.b, a, b); return true; }
  // dải cảnh lúc Claude làm: một canvas dùng lại giữa các lần vẽ, kẻo mỗi giây chạy lại từ đầu
  const DAI = new Map(); function dai(ten) { if (dong() !== 'du' || !N.k || !window.CGChieuChay) return null; const k = ten + '|' + N.k.id + '|' + N.v + N.b.a; let c = DAI.get(ten); if (!c || c.k !== k || !c.cv.isConnected) { c = { k, cv: window.CGChieuChay.dai(N.k, N.b) }; DAI.set(ten, c); } return c.cv; }
  // đồng hồ riêng của kiểu; Nguyên bản: vòng tròn mảnh
  function dongHo(v, to) {
    const e = document.createElement('span'); v = Math.max(0, Math.min(100, Math.round(v))); if (N.k && window.CGGauge) { const x = document.createElement('span'); window.CGGauge.draw(N.k.id, x, v, to); e.className = 'dh' + (to ? ' to' : ''); e.append(x); return e; }
    const r = to ? 44 : 9, w = to ? 7 : 2.6, s = (r + w) * 2, L = 2 * Math.PI * r; e.className = 'dh vong' + (to ? ' to' : ''); e.innerHTML = `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${w}"/><circle class="${v >= 85 ? 'hot' : ''}" cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${(L * v / 100).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 ${s / 2} ${s / 2})"/></svg><b>${v}<small>%</small></b>`; return e;
  }

  // theo dõi khung app: màn mới, tấm trượt, thông báo, thẻ xin quyền đều hiện ra theo chất của kiểu
  function theo($app) {
    const o = new WeakMap(), RO = new ResizeObserver((ds) => { for (const d of ds) if (d.target.isConnected) o.set(d.target, rec(d.target)); });
    new MutationObserver((rs) => {
      for (const r of rs) {
        for (const n of r.addedNodes) { if (n.nodeType !== 1) continue;
          if (n.classList.contains('view') && (n.classList.contains('push') || n.classList.contains('in') || n.classList.contains('lui'))) { const day = n.classList.contains('push') || n.classList.contains('lui'); if (day) mo(n, { ms: 460, bo: 0 }); hang(n, n._huong || (n.classList.contains('lui') ? -1 : 1)); }
          else if (n.matches('.sheet, .vw')) { o.set(n, rec(n)); RO.observe(n); mo(n, { ms: 420 }); if (n.matches('.sheet')) hang(n, 1, '.mi, .opt, .it, .cmd, .hang', 12); }
          else if (n.classList.contains('tbw')) mo(n.firstElementChild, { ms: 260 }); }
        for (const n of r.removedNodes) if (n.nodeType === 1 && n.matches('.sheet, .vw')) { RO.unobserve(n); const x = o.get(n); if (x && !n._im) tan(x, { bo: 12 }); }
      }
    }).observe($app, { childList: true });
    addEventListener('click', (e) => { if (!e.isTrusted || e.target.nodeType !== 1) return; const n = e.target.closest('button, a, [role=button], summary, label, input'); if (!n || n.disabled) return; const r = rec(n), phim = !e.clientX && !e.clientY; cham = { x: phim ? r.x + r.w / 2 : e.clientX, y: phim ? r.y + r.h / 2 : e.clientY, t: performance.now() }; bam(cham.x, cham.y, { z: n.matches('.p, .snd, .fab') ? .95 : .62, ms: 400 }); }, true);
  }
  function khoi($app) { san = true; theo($app); ap(); }
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => ap());
  return { cfg, dat, ap, phong, tuMay, khoi, dong, nap, get N() { return N; }, get PC() { return PC; }, get sd() { return N.sd || ''; }, mo, tan, bam, hang, vaoHang, gui, dai, dongHo, rec, khiDoi: (f) => doi.add(f), thuc, get lieu() { return M; }, get dac() { return dac; } };
})();
