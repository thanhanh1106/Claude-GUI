'use strict';
// Tạo mã QR (chế độ byte, mức sửa lỗi M, phiên bản 1–10) — đủ cho một địa chỉ web ngắn. Trả ma trận true/false.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.CGQR = make();
})(typeof self !== 'undefined' ? self : this, () => {
  // mỗi phiên bản ở mức M: [số byte sửa lỗi mỗi khối, số khối]; tổng số byte tính từ kích thước
  const EC = [null, [10, 1], [16, 1], [26, 1], [18, 2], [24, 2], [16, 4], [18, 4], [22, 4], [22, 5], [26, 5]];
  const raw = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return Math.floor(r / 8); };
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
  function divisor(n) { const r = Array(n).fill(0); r[n - 1] = 1; let g = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], g); if (j + 1 < n) r[j] ^= r[j + 1]; } g = mul(g, 2); } return r; }
  function rem(d, div) { const r = Array(div.length).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; }
  function make(text) {
    const data = [...new TextEncoder().encode(String(text))];
    let v = 1; for (; v <= 10; v++) { const cap = raw(v) - EC[v][0] * EC[v][1], head = 4 + (v < 10 ? 8 : 16); if (head + data.length * 8 <= cap * 8) break; }
    if (v > 10) throw new Error('Địa chỉ quá dài cho mã QR');
    const cap = raw(v) - EC[v][0] * EC[v][1], bits = [];
    const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1); };
    put(4, 4); put(data.length, v < 10 ? 8 : 16); for (const b of data) put(b, 8);
    put(0, Math.min(4, cap * 8 - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
    for (let p = 0xec; bits.length < cap * 8; p ^= 0xec ^ 0x11) put(p, 8);
    const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    // chia khối + sửa lỗi + trộn
    const [en, nb] = EC[v], total = raw(v), short = nb - (total % nb), sl = Math.floor(total / nb), div = divisor(en), bl = [];
    for (let i = 0, k = 0; i < nb; i++) { const d = cw.slice(k, k + sl - en + (i < short ? 0 : 1)); k += d.length; const e = rem(d, div); if (i < short) d.push(null); bl.push(d.concat(e)); }
    const all = []; for (let i = 0; i < bl[0].length; i++) for (const b of bl) if (b[i] != null) all.push(b[i]);
    // vẽ
    const n = v * 4 + 17, M = Array.from({ length: n }, () => Array(n).fill(false)), F = Array.from({ length: n }, () => Array(n).fill(false));
    const set = (x, y, d) => { M[y][x] = !!d; F[y][x] = true; };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    if (v > 1) { const c = Math.floor(v / 7) + 2, st = Math.ceil((n - 13) / (c * 2 - 2)) * 2, P = [6]; for (let p = n - 7; P.length < c; p -= st) P.splice(1, 0, p); P.forEach((x, i) => P.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === c - 1) || (i === c - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); })); }
    const fmt = (mask) => { const d = mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412, g = (i) => (b >>> i) & 1; /* mức M = 00 */
      for (let i = 0; i <= 5; i++) set(8, i, g(i)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, g(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, g(i)); set(8, n - 8, true); };
    fmt(0);
    if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, (b >>> i) & 1); set(c, a, (b >>> i) & 1); } }
    let i = 0;
    for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k; if (!F[y][x] && i < all.length * 8) { M[y][x] = !!((all[i >>> 3] >>> (7 - (i & 7))) & 1); i++; } } }
    const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
    const flip = (m) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!F[y][x] && MASK[m](x, y)) M[y][x] = !M[y][x]; };
    const score = () => {
      let s = 0, dark = 0;
      const line = (get) => { let run = 1; const a = []; for (let k = 0; k < n; k++) a.push(get(k)); for (let k = 1; k <= n; k++) { if (k < n && a[k] === a[k - 1]) run++; else { if (run >= 5) s += run - 2; run = 1; } } const t = a.map((z) => (z ? 1 : 0)).join(''); for (const p of ['10111010000', '00001011101']) for (let k = t.indexOf(p); k >= 0; k = t.indexOf(p, k + 1)) s += 40; };
      for (let y = 0; y < n; y++) { line((k) => M[y][k]); line((k) => M[k][y]); for (let x = 0; x < n; x++) { if (M[y][x]) dark++; if (x + 1 < n && y + 1 < n && M[y][x] === M[y][x + 1] && M[y][x] === M[y + 1][x] && M[y][x] === M[y + 1][x + 1]) s += 3; } }
      return s + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    };
    let best = 0, min = Infinity;
    for (let m = 0; m < 8; m++) { flip(m); fmt(m); const s = score(); if (s < min) { min = s; best = m; } flip(m); }
    flip(best); fmt(best);
    return M;
  }
  // chuỗi SVG (nền trắng, chừa lề 4 ô đúng chuẩn để máy ảnh đọc được)
  function svg(text, px = 220) {
    const M = make(text), n = M.length + 8; let d = '';
    M.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x]) { let w = 1; while (r[x + w]) w++; d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`; x += w; } });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="Mã QR"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#1f1e1d"/></svg>`;
  }
  return { make, svg };
});
