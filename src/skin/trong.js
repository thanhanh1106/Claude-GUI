'use strict';
// Độ trong của khung theo đúng ảnh nền đang dùng, không đụng DOM (dùng cho skin.js và test).
// Ảnh nền rút còn lưới màu nhỏ { w, h, px: [r, g, b…] }. Với mỗi vùng có chữ, tìm mức đặc nhỏ nhất để chữ vẫn đủ tương phản.
((root, make) => { if (typeof module === 'object' && module.exports) module.exports = make(); else root.CGTrong = make(); })(typeof self !== 'undefined' ? self : this, () => {
  const LIN = Array.from({ length: 256 }, (_, v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const lum = (r, g, b) => .2126 * LIN[r | 0] + .7152 * LIN[g | 0] + .0722 * LIN[b | 0], hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const DU = 4.5, MO = 3.2; // chữ thường cần 4,5; chữ mờ cỡ nhỏ (giờ, số) cần 3,2
  // nhoè lưới theo bán kính r ô (khớp với "Nhoè nền"); nhớ kết quả trên chính lưới
  function nhoe(n, r) {
    if (!r) return n.px; const k = '_m' + r; if (n[k]) return n[k]; const { w, h } = n; let v = n.px;
    for (const ngang of [1, 0, 1, 0]) { const o = new Float32Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0, m = 0; for (let d = -r; d <= r; d++) { const X = ngang ? x + d : x, Y = ngang ? y : y + d; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; s += v[(Y * w + X) * 3 + c]; m++; } o[(y * w + x) * 3 + c] = s / m; } v = o; }
    return (n[k] = v);
  }
  // tương phản của màu chữ ở chỗ tệ nhất (bỏ 0,6% ô cá biệt) trong vùng R = [x, y, rộng, cao] theo tỉ lệ 0..1, khi khung có độ đặc a
  function tp(n, r, R, khung, chu, a) {
    const g = nhoe(n, r), p = hx(khung), t = lum(...hx(chu)), x0 = Math.max(0, Math.floor(R[0] * n.w)), x1 = Math.min(n.w, Math.ceil((R[0] + R[2]) * n.w)), y0 = Math.max(0, Math.floor(R[1] * n.h)), y1 = Math.min(n.h, Math.ceil((R[1] + R[3]) * n.h));
    const giu = Math.floor(Math.max(0, x1 - x0) * Math.max(0, y1 - y0) * .006) + 1, be = [], b = 1 - a, q = [p[0] * a, p[1] * a, p[2] * a];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * n.w + x) * 3, l = lum(g[i] * b + q[0], g[i + 1] * b + q[1], g[i + 2] * b + q[2]), c = l > t ? (l + .05) / (t + .05) : (t + .05) / (l + .05);
      if (be.length < giu) { be.push(c); if (be.length === giu) be.sort((u, v) => u - v); } else if (c < be[giu - 1]) { let j = giu - 1; while (j > 0 && be[j - 1] > c) { be[j] = be[j - 1]; j--; } be[j] = c; }
    }
    return be.length ? Math.max(...be) : 21;
  }
  // chu = [chữ thường, chữ mờ]; trả tương phản quy về thang 4,5
  const doc = (n, r, R, khung, chu, a) => Math.min(tp(n, r, R, khung, chu[0], a), tp(n, r, R, khung, chu[1], a) * DU / MO);
  // mức đặc nhỏ nhất, không thấp hơn tu, để chữ trong vùng vẫn đọc được
  function can(n, r, R, khung, chu, tu) { let a = 1; for (let v = 1; v > tu - .001; v -= .04) { if (doc(n, r, R, khung, chu, v) < DU) break; a = v; } return a - tu < .045 && doc(n, r, R, khung, chu, tu) >= DU ? tu : a; }
  // độ sáng cảm nhận trung bình (L*): dưới 52 coi là ảnh tối
  function sang(n) { if (n.sang == null) { let s = 0; for (let i = 0; i < n.px.length; i += 3) s += Math.cbrt(lum(n.px[i], n.px[i + 1], n.px[i + 2])) * 116 - 16; n.sang = s / (n.px.length / 3); } return n.sang; }
  const toi = (n) => sang(n) < 52, hop = (n, dam) => toi(n) === !!dam; // ảnh tối hợp kiểu tối, ảnh sáng hợp kiểu sáng
  // trong được tới bao nhiêu phần trăm mà mọi vùng (R, khung, chu) vẫn đọc được
  function toiDa(n, r, vung) { let v = 0; for (let lo = 4; lo <= 88; lo += 4) { if (vung.some(([R, k, c]) => doc(n, r, R, k, c, 1 - lo / 100) < DU)) break; v = lo; } return v; }
  // độ đặc từng phần của một khung: le = chỗ trống, cot = chỗ có chữ, dau = dải tiêu đề. che: 'deu' | 'ben'; ben = khung danh sách (chữ kín khung)
  function muc(che, lo, ben) { const v = 1 - lo; return che === 'deu' ? { le: v, cot: v, dau: v } : ben ? { le: 1 - lo * .5, cot: 1 - lo * .5, dau: 1 - lo * .5 } : { le: v, cot: 1 - lo * .28, dau: 1 - lo * .55 }; }
  return { lum, nhoe, tp, doc, can, sang, toi, hop, toiDa, muc, DU };
});
