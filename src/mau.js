'use strict';
// Màu đọc được: tính tương phản (WCAG) và nâng màu chữ của một bảng màu tới khi đọc rõ trên mọi nền nó nằm lên.
// Nhiều theme trong kho có chữ phụ quá chìm (chỉ 2–3:1); sửa ở đây một lần thì mọi theme, kể cả theme từ mod, đều đạt.
(() => {
  const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), th = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = hx(a), y = hx(b); return th(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = (h) => { const [r, g, b] = hx(h).map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const thap = (c, nen) => Math.min(...nen.map((n) => ratio(c, n)));
  // đẩy dần màu c về trắng / đen tới khi đạt mức tối thiểu trên mọi nền
  const nang = (c, nen, min, to) => { let k = c, i = 0; while (i++ < 25 && thap(k, nen) < min) k = mix(c, to, i * .04); return k; };
  // chữ trên một mảng màu đặc: giữ màu của theme nếu đủ rõ, không thì chọn trắng / đen, bên nào rõ hơn
  const chuTren = (n, c = '#ffffff', min = 4.5) => (ratio(c, n) >= min ? c : ratio('#ffffff', n) >= ratio('#14110f', n) ? '#ffffff' : '#14110f');
  const MUC = { text: 7, text2: 5.8, muted: 5.2, faint: 4.6, acc: 4.6, ok: 4.6, err: 4.6, warn: 4.6, blue: 4.6, pro: 4.6, cyan: 4.6 };
  const nho = new Map();
  // p: bảng màu theo tên của kho theme (bg, side, surf, surf2, text, text2, muted, faint, acc, on, user, code, ok, err, warn, blue, pro, cyan)
  function docDuoc(p) {
    const key = Object.values(p).join(); if (nho.has(key)) return { ...nho.get(key) };
    const o = { ...p }, to = lum(p.text) >= lum(p.bg) ? '#ffffff' : '#000000', cung = (n) => /^#[0-9a-f]{6}$/i.test(n || '') && (lum(p.text) >= lum(n)) === (to === '#ffffff') && ratio(p.text, n) >= 2.5;
    // chữ chính phải rõ cả trên hàng đang chọn (nền pha 12% màu chữ); thanh bên ngược sáng tối với khung chính thì có bảng màu riêng
    const nen = [p.bg, p.side, p.surf, p.surf2].filter(cung), chon = cung(p.side) ? [mix(p.side, p.text, .12)] : [];
    if (!nen.length) return o;
    if (cung(p.user)) { let i = 0; while (i++ < 20 && ratio(o.text, o.user) < 6) o.user = mix(p.user, p.bg, i * .05); }
    const mang = mix(cung(p.surf) ? p.surf : p.bg, p.text, .08); // nhãn nhỏ có nền phủ nhẹ
    for (const [k, min] of Object.entries(MUC)) if (o[k]) o[k] = nang(p[k], /^text2?$/.test(k) ? [...nen, ...chon] : /^(muted|faint)$/.test(k) ? nen : [...nen, mang, ...(cung(p.code) ? [p.code] : [])], min, to);
    if (o.on) o.on = chuTren(o.acc, p.on);
    nho.set(key, o); if (nho.size > 400) nho.delete(nho.keys().next().value);
    return { ...o };
  }
  const API = { hx, mix, lum, ratio, nang, chuTren, docDuoc, thap };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else window.CGMau = API;
})();
