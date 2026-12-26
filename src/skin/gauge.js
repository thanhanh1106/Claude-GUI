'use strict';
// Đồng hồ ngữ cảnh riêng của từng kiểu: draw(kiểu, phần tử, phần trăm đã dùng, bản to?) và dấu hiệu nhỏ cạnh tên app.
window.CGGauge = (() => {
  const { cos: C, sin: S, PI, round: R } = Math;
  const so = (v) => `<span class="sk-so"><b>${R(v)}</b>%</span>`, f1 = (x) => (+x).toFixed(1);
  const rnd = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const cung = (cx, cy, r, a0, a1) => { const p = (a) => `${f1(cx + r * C(a))} ${f1(cy + r * S(a))}`; return `M${p(a0)}A${r} ${r} 0 ${a1 - a0 > PI ? 1 : 0} 1 ${p(a1)}`; };
  // trăng cẩn vỏ trứng (dấu hiệu của Sơn mài)
  function trang(g, cx, cy, r, o, seed) {
    const Q = rnd(seed), W = Math.ceil(r * 2 + 4), m = W / 2, im = g.getImageData(cx - m, cy - m, W, W), D = im.data, n = Math.ceil(r / o) + 2, Z = 2 * n + 1, px = new Float32Array(Z * Z), py = new Float32Array(Z * Z), t1 = new Float32Array(Z * Z);
    for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) { const k = y * Z + x; px[k] = (x - n + .5 + (Q() - .5) * .92) * o; py[k] = (y - n + .5 + (Q() - .5) * .92) * o; t1[k] = .84 + Q() * .16; }
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = i - m + .5, y = j - m + .5, q = Math.hypot(x, y), mep = Math.min(1, Math.max(0, r - q + .5)); if (!mep) continue;
      const gx = Math.floor(x / o) + n, gy = Math.floor(y / o) + n; let a = 1e9, b = 1e9, w = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const k = (gy + v) * Z + gx + u, d = Math.hypot(px[k] - x, py[k] - y); if (d < a) { b = a; a = d; w = k; } else if (d < b) b = d; }
      const ke = Math.min(1, Math.max(0, (b - a - o * .035) / (o * .07 + .35))), l = t1[w] * (1 - .12 * (q / r) ** 6), z = (j * W + i) * 4;
      D[z] = 255 * l * (ke * .75 + .25); D[z + 1] = 239 * l * (ke * .82 + .18); D[z + 2] = 206 * l * (ke * .88 + .12); D[z + 3] = 255 * mep * (.30 + .70 * ke);
    }
    g.putImageData(im, cx - m, cy - m);
  }
  const TIM = 'M2 1h3v1h2V1h3v1h1v1h1v3h-1v1h-1v1h-1v1H8v1H7v1H5v-1H4V9H3V8H2V7H1V6H0V3h1V2h1z';
  const D = {
    // kim quay trên thang vạch
    kinh(el, v, to) { const n = to ? 27 : 13, r = 44, a0 = -220, sp = 260; let s = ''; for (let i = 0; i < n; i++) { const p = i / (n - 1), a = (a0 + sp * p) * PI / 180, l = i % (to ? 5 : 3) ? 7 : 12; s += `<line x1="${f1(50 + r * C(a))}" y1="${f1(50 + r * S(a))}" x2="${f1(50 + (r - l) * C(a))}" y2="${f1(50 + (r - l) * S(a))}" class="${p > .84 ? 'do' : ''} ${p * 100 <= v ? 'on' : ''}"/>`; } el.innerHTML = `<svg viewBox="0 0 100 ${to ? 86 : 90}">${s}<path class="kimn" transform="rotate(${a0 + sp * v / 100} 50 50)" d="M46 48.6 L86 49.6 L86 50.4 L46 51.4z"/><circle class="truc" cx="50" cy="50" r="${to ? 5 : 8}"/></svg>${so(v)}`; },
    // trăng khuyết dần tròn
    son(el, v, to) { const s = to ? 96 : 24, d = Math.min(2, devicePixelRatio || 1); let c = el.querySelector('canvas'); if (!c) { el.innerHTML = '<canvas></canvas>' + so(v); c = el.firstChild; c.width = c.height = s * d; c.style.width = c.style.height = s + 'px'; } const g = c.getContext('2d'), W = s * d, r = W / 2 - W * .06, k0 = W / 2, p = Math.min(.999, Math.max(.001, v / 100)); g.clearRect(0, 0, W, W); g.lineWidth = Math.max(1, W * .035); g.strokeStyle = 'rgba(224,180,100,.75)'; g.fillStyle = 'rgba(224,180,100,.10)'; g.beginPath(); g.arc(k0, k0, r, 0, 7); g.fill(); g.stroke(); if (v > 0) { const k = C(PI * p), Q = r - W * .05; g.fillStyle = '#f4e8d0'; g.beginPath(); g.arc(k0, k0, Q, -PI / 2, PI / 2); g.ellipse(k0, k0, Math.abs(k) * Q, Q, 0, PI / 2, -PI / 2, k > 0); g.fill(); } el.querySelector('b').textContent = R(v); },
    may(el, v, to) { if (!to) { el.innerHTML = '<span class="den">' + Array.from({ length: 10 }, (_, i) => `<i class="${i * 10 < v ? 'on' : ''} ${i > 7 ? 'do' : ''}"></i>`).join('') + '</span>' + so(v); return; } let s = ''; for (let i = 0; i <= 30; i++) { const a = (-225 + 270 * i / 30) * PI / 180, r = i % 5 ? 50 : 47; s += `<line x1="${f1(60 + 55 * C(a))}" y1="${f1(60 + 55 * S(a))}" x2="${f1(60 + r * C(a))}" y2="${f1(60 + r * S(a))}" class="${i / 30 * 100 <= v ? 'on' : ''}"/>`; } el.innerHTML = `<svg viewBox="0 0 120 108">${s}</svg><span class="num" style="--g:${-135 + 270 * v / 100}deg"></span>${so(v)}`; },
    // một nét bút tròn, bút càng đi càng khô
    mac(el, v, to) { const vong = (p, cls) => { const n = 72, m = Math.max(2, R(n * p)), a = [], b = []; for (let i = 0; i <= m; i++) { const t = i / n, g = -2.2 + t * PI * 2 * .97, w = (to ? 6.5 : 9) * (.35 + .75 * S(Math.min(1, t * 5 + .25) * 1.57)) * (1 - .62 * t) * (.9 + .16 * S(i * 1.9) + .08 * S(i * 4.7)), r = 38 + 1.2 * S(t * 7); a.push(`${f1(50 + (r + w / 2) * C(g))} ${f1(50 + (r + w / 2) * S(g))}`); b.unshift(`${f1(50 + (r - w / 2) * C(g))} ${f1(50 + (r - w / 2) * S(g))}`); } return `<path class="${cls}" d="M${a.join('L')}L${b.join('L')}z"/>`; }; el.innerHTML = `<svg viewBox="0 0 100 100">${vong(1, 'nhat')}${v > 0 ? vong(v / 100, 'dam') : ''}</svg>${so(v)}`; },
    // hàng mũi khâu quả trám
    cham(el, v, to) { const n = to ? 24 : 10; if (!to) { el.innerHTML = '<span class="mui">' + Array.from({ length: n }, (_, i) => `<i class="${i * 10 < v ? 'on' : ''}"></i>`).join('') + '</span>' + so(v); return; } let s = ''; for (let i = 0; i < n; i++) s += `<g transform="rotate(${i / n * 360 - 90} 50 50) translate(90 50)" class="${i / n * 100 < v ? 'on' : ''}"><path d="M-7 0 0-4.200 7 0 0 4.200z"/></g>`; el.innerHTML = `<svg viewBox="0 0 100 100">${s}</svg>${so(v)}`; },
    // ống đèn uốn tròn
    hem(el, v) { const L = 2 * PI * 40, d = L * .78; el.innerHTML = `<svg viewBox="0 0 100 100"><g transform="rotate(130 50 50)"><circle class="tat" cx="50" cy="50" r="40" stroke-dasharray="${d} ${L}"/><circle class="sang" cx="50" cy="50" r="40" stroke-dasharray="${Math.max(.01, d * v / 100)} ${L}"/></g></svg>${so(v)}`; },
    // thước kẻ có con chạy
    ve(el, v, to) { const w = to ? 232 : 64, n = to ? 40 : 10, y = to ? 34 : 18; let s = ''; for (let i = 0; i <= n; i++) { const x = 2 + (w - 4) * i / n, h = to ? (i % 10 ? i % 5 ? 6 : 10 : 15) : i % 5 ? 5 : 9; s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - h}"/>`; } const x = f1(2 + (w - 4) * v / 100); el.innerHTML = `<svg viewBox="0 0 ${w} ${to ? 50 : 22}" width="${w}" height="${to ? 50 : 22}"><line x1="2" y1="${y}" x2="${w - 2}" y2="${y}"/>${s}<line class="chi" x1="2" y1="${y}" x2="${x}" y2="${y}"/><path class="chay" d="M${x} ${y - (to ? 4 : 2)}l${to ? -5 : -3.5} ${to ? -11 : -8}h${to ? 10 : 7}z"/></svg>${so(v)}`; },
    // Áp phích: số thật to, mảng đặc
    poster(el, v, to) { el.innerHTML = to ? `${so(v)}<svg viewBox="0 0 100 100"><circle class="nen" cx="50" cy="50" r="50"/><path class="mieng" d="M50 50L50 0A50 50 0 ${v > 50 ? 1 : 0} 1 ${f1(50 + 50 * S(v / 50 * PI))} ${f1(50 - 50 * C(v / 50 * PI))}z"/></svg>` : `<span class="thanh"><i style="width:${v}%"></i></span>${so(v)}`; },
    // Sổ tay: bút chì mòn dần, phần còn lại là chỗ còn trống
    so(el, v, to) { const w = to ? 210 : 58, h = to ? 26 : 12, d = h * 1.05, L = (w - d - h * .9) * (1 - v / 100) + 1, x0 = h * .9; el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect class="tay" x="0" y=".6" width="${h * .55}" height="${h - 1.2}" rx="${h * .2}"/><rect class="dai" x="${h * .55}" y=".6" width="${h * .35}" height="${h - 1.2}"/><rect class="than" x="${x0}" y=".6" width="${f1(L)}" height="${h - 1.2}"/><path class="soc" d="M${x0} ${h * .35}h${f1(L)}M${x0} ${h * .67}h${f1(L)}"/><path class="go" d="M${f1(x0 + L)} .6L${f1(x0 + L + d)} ${h / 2}L${f1(x0 + L)} ${h - .6}z"/><path class="ngoi" d="M${f1(x0 + L + d * .66)} ${h * .335}L${f1(x0 + L + d)} ${h / 2}L${f1(x0 + L + d * .66)} ${h * .665}z"/></svg>${so(v)}`; },
    // Đông Hồ: bông sen in từng cánh
    dongho(el, v, to) { const n = to ? 16 : 8; let s = ''; for (let i = 0; i < n; i++) s += `<path transform="rotate(${i / n * 360} 50 50)" class="${i / n * 100 < v ? 'on' : ''}" d="${to ? 'M50 22C43 14 44 6 50 1c6 5 7 13 0 21z' : 'M50 40C34 24 36 10 50 2c14 8 16 22 0 38z'}"/>`; el.innerHTML = `<svg viewBox="-2 -2 104 104">${s}</svg>${so(v)}`; },
    // Cyberpunk: dãy ô xiên
    cyber(el, v, to) { const n = to ? 24 : 8; el.innerHTML = `<span class="o">${Array.from({ length: n }, (_, i) => `<i class="${i / n * 100 < v ? 'on' : ''} ${i / n > .82 ? 'do' : ''}"></i>`).join('')}</span>${so(v)}`; },
    // Băng cát-xét: băng chạy từ cuộn trái sang cuộn phải theo phần đã dùng
    bang80(el, v, to) {
      if (!to) { el.innerHTML = `<span class="vu">${Array.from({ length: 7 }, (_, i) => `<i class="${i / 7 * 100 < v ? 'on' : ''}"></i>`).join('')}</span>${so(v)}`; return; }
      const r = (p) => f1(Math.sqrt(100 + p * 5.2)), tr = (x) => `<g class="truc" style="transform-origin:${x}px 52px"><circle cx="${x}" cy="52" r="8.500"/>${[0, 60, 120, 180, 240, 300].map((a) => `<rect x="${x - 1.2}" y="44" width="2.400" height="4" transform="rotate(${a} ${x} 52)"/>`).join('')}</g>`;
      el.innerHTML = `<svg class="cas" viewBox="0 0 200 118"><rect class="vo" x="1.500" y="1.500" width="197" height="115" rx="9"/><path class="nhan" d="M14 12h172v72H14z"/><path class="s1" d="M14 62h172v5H14z"/><path class="s2" d="M14 69h172v5H14z"/><path class="s3" d="M14 76h172v5H14z"/><rect class="cua" x="42" y="34" width="116" height="36" rx="18"/><svg x="42" y="34" width="116" height="36" viewBox="42 34 116 36"><circle class="bg" cx="66" cy="52" r="${r(100 - v)}"/><circle class="bg" cx="134" cy="52" r="${r(v)}"/></svg>${tr(66)}${tr(134)}<path class="day" d="M46 116l7-20h94l7 20z"/><circle class="oc" cx="10" cy="10" r="2"/><circle class="oc" cx="190" cy="10" r="2"/><circle class="oc" cx="10" cy="108" r="2"/><circle class="oc" cx="190" cy="108" r="2"/><text x="22" y="27">Mặt A</text><text x="178" y="27" text-anchor="end">${R(v)}%</text></svg>`;
    },
    crt(el, v, to) { const n = to ? 24 : 8, k = R(v / 100 * n); el.innerHTML = `<span class="day">[<i>${'#'.repeat(k)}</i><u>${'·'.repeat(n - k)}</u>]</span>${so(v)}`; },
    // Buồng lái: vòng chia khấc, vòng trong quay
    lai(el, v, to) { const n = to ? 60 : 12, r = 46; let s = ''; for (let i = 0; i < n; i++) { const a = -PI / 2 + i / n * 2 * PI, l = to ? 9 : 14; s += `<line x1="${f1(50 + r * C(a))}" y1="${f1(50 + r * S(a))}" x2="${f1(50 + (r - l) * C(a))}" y2="${f1(50 + (r - l) * S(a))}" class="${i / n * 100 < v ? 'on' : ''} ${i / n > .84 ? 'do' : ''}"/>`; } el.innerHTML = `<svg viewBox="0 0 100 100">${s}${to ? '<g class="quay"><path d="' + cung(50, 50, 31, 0, 1.4) + '"/><path d="' + cung(50, 50, 31, 2.1, 3.5) + '"/><path d="' + cung(50, 50, 31, 4.2, 5.6) + '"/></g><path class="chu" d="M50 6v-6M50 94v6M6 50H0M94 50h6"/>' : ''}</svg>${so(v)}`; },
    // Đồng cỏ: mặt trời đi qua ngọn đồi trong một ngày
    dong(el, v, to) {
      if (!to) { el.innerHTML = `<svg viewBox="0 0 24 24"><defs><clipPath id="la${el._id = el._id || 'g' + R(performance.now() * 10)}"><rect x="0" y="${f1(24 - v * .24)}" width="24" height="24"/></clipPath></defs><path class="la" d="M4 21C2 10 9 3 21 3c0 12-6 19-15 17z"/><path class="la on" clip-path="url(#la${el._id})" d="M4 21C2 10 9 3 21 3c0 12-6 19-15 17z"/><path class="gan" d="M3 22C8 15 12 11 17 8"/></svg>${so(v)}`; return; }
      const a = PI + v / 100 * PI, x = 110 + 88 * C(a), y = 88 + 74 * S(a); el.innerHTML = `<svg viewBox="0 0 220 112"><path class="duong" d="M22 88A88 74 0 0 1 198 88"/><path class="duong di" d="M22 88A88 74 0 0 1 ${f1(x)} ${f1(y)}"/><g class="mt" transform="translate(${f1(x)} ${f1(y)})">${Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${i * 45})" d="M0-15v-5"/>`).join('')}<circle r="10.500"/></g><path class="doi2" d="M0 96C34 70 62 72 96 88s74 6 124-10v34H0z"/><path class="doi" d="M0 104c44-20 86-14 122-4s66 0 98-8v20H0z"/><path class="co" d="M150 97l-3-9M153 97l0-11M156 97l3-9M58 95l-3-8M61 95l1-10M64 95l4-7"/></svg>${so(v)}`;
    },
    // Anime: thanh năng lượng xiên, bản to là miếng tròn viền đậm
    anime(el, v, to) { el.innerHTML = to ? `<svg viewBox="-4 -4 112 112"><circle class="bong" cx="55" cy="55" r="48"/><circle class="nen" cx="50" cy="50" r="48"/><path class="mieng" d="M50 50L50 2A48 48 0 ${v > 50 ? 1 : 0} 1 ${f1(50 + 48 * S(v / 50 * PI))} ${f1(50 - 48 * C(v / 50 * PI))}z"/><circle class="vien" cx="50" cy="50" r="48"/><circle class="trong" cx="50" cy="50" r="29"/></svg>${so(v)}` : `<span class="thanh"><i style="width:${v}%"></i></span>${so(v)}`; },
    // Hiệp sĩ: thanh máu cổ, hai đầu chạm
    hiep(el, v, to) { const w = to ? 226 : 66, h = to ? 20 : 12, m = h / 2, a = to ? 15 : 7; el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path class="khung" d="M${a} ${m - m * .5}H${w - a}V${m + m * .5}H${a}z"/><rect class="day" x="${a + 1}" y="${f1(m - m * .5 + 1)}" width="${f1((w - 2 * a - 2) * v / 100)}" height="${f1(m - 2)}"/><path class="dau" d="M${a} ${m - m * .5}L${a * .45} ${m}L${a} ${m + m * .5}M${w - a} ${m - m * .5}L${w - a * .45} ${m}L${w - a} ${m + m * .5}"/><path class="nhon" d="M0 ${m}l${a * .3}-${a * .3} ${a * .3} ${a * .3}-${a * .3} ${a * .3}zM${w} ${m}l-${a * .3}-${a * .3}-${a * .3} ${a * .3} ${a * .3} ${a * .3}z"/></svg>${so(v)}`; },
    // Game: tim là chỗ còn trống
    pixel(el, v, to) { const n = to ? 10 : 4, k = (100 - v) / 100 * n; let s = ''; for (let i = 0; i < n; i++) { const t = Math.max(0, Math.min(1, k - i)), u = t > .75 ? 12 : t > .25 ? 6 : 0; s += `<svg viewBox="0 0 12 11" class="tim"><path class="vien" d="${TIM}"/>${u ? `<svg width="${u}" height="11" viewBox="0 0 ${u} 11"><path class="day" d="${TIM}"/><path class="sang" d="M3 3h2v1H4v1H3z"/></svg>` : ''}</svg>`; } el.innerHTML = `<span class="tims">${s}</span><span class="sk-so">còn <b>${R(100 - v)}</b>%</span>`; },
    // Đồng thau: đồng hồ áp suất mặt men
    thau(el, v, to) { const a0 = -225, sp = 270, g = a0 + sp * v / 100; let s = ''; const n = to ? 30 : 6; for (let i = 0; i <= n; i++) { const a = (a0 + sp * i / n) * PI / 180, l = to ? (i % 5 ? 4 : 8) : 8; s += `<line x1="${f1(50 + 38 * C(a))}" y1="${f1(50 + 38 * S(a))}" x2="${f1(50 + (38 - l) * C(a))}" y2="${f1(50 + (38 - l) * S(a))}" class="${i / n > .82 ? 'do' : ''}"/>`; if (to && !(i % 10)) s += `<text x="${f1(50 + 23 * C(a))}" y="${f1(53.2 + 23 * S(a))}">${R(i / n * 100)}</text>`; } el.innerHTML = `<svg viewBox="0 0 100 100"><circle class="vanh" cx="50" cy="50" r="48"/><circle class="men" cx="50" cy="50" r="41"/>${s}<g transform="rotate(${g} 50 50)"><path class="kimn" d="M38 48.200L84 49.700v.6L38 51.800z"/></g><circle class="truc" cx="50" cy="50" r="${to ? 4.5 : 7}"/></svg>${so(v)}`; },
  };
  const sv = (s, x = '') => `<svg viewBox="0 0 26 26" ${x}>${s}</svg>`;
  const mark = {
    kinh: '<i class="soc"></i>',
    may: '<i class="den"></i>',
    ve: sv('<circle cx="13" cy="13" r="8"/><path d="M13 1v24M1 13h24M7.300 7.300l11.400 11.400"/>', 'fill="none" stroke="currentColor" stroke-width="1.300"'),
    poster: sv('<path d="M0 0h26v26H0z" fill="var(--sk-a)"/><circle cx="13" cy="13" r="7.500" fill="var(--bg)"/>'),
    so: sv('<path d="M4 22.500l1.600-6L18.200 3.900a2.300 2.300 0 0 1 3.300 0l.6.6a2.300 2.300 0 0 1 0 3.300L9.600 20.700z" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linejoin="round"/><path d="M15.800 6.300l4 4" stroke="currentColor" stroke-width="1.700"/>'),
    mac: sv('<rect x="1" y="1" width="24" height="24" rx="2.500" fill="var(--sk-a)"/><path d="M18 8.500C15 5.800 8.200 6.800 8 13s6.600 7.600 10.200 4.600" fill="none" stroke="var(--on-accent)" stroke-width="2.600" stroke-linecap="round"/>'),
    cham: sv('<g>' + [0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => `<path transform="rotate(${a} 13 13)" fill="${i % 2 ? '#e2543f' : 'currentColor'}" d="M13 13 9.900 6.500 13 .6l3.100 5.900z"/>`).join('') + '</g>'),
    dongho: sv('<circle cx="13" cy="13" r="4.200" fill="var(--sk-a)"/>' + Array.from({ length: 10 }, (_, i) => `<path transform="rotate(${i * 36} 13 13)" d="M13 7.200C10.900 5 11.200 2.600 13 .8c1.800 1.800 2.100 4.200 0 6.400z" fill="currentColor"/>`).join('')),
    hem: sv('<path d="M20.500 8.200A9 9 0 1 0 20.500 17.800" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/><circle cx="21.500" cy="13" r="1.700" fill="var(--accent)"/>'),
    cyber: sv('<path d="M3 1h20v15l-7 9H3z" fill="var(--sk-a)"/><path d="M8 8h10M8 13h6" stroke="var(--on-accent)" stroke-width="2.400"/>'),
    bang80: sv('<defs><linearGradient id="sk80" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--sk-s1)"/><stop offset="1" stop-color="#ffc45c"/></linearGradient></defs><path d="M13 2a11 11 0 0 1 11 11H2A11 11 0 0 1 13 2zM2.400 15h21.200l-.5 2H2.900zM3.800 19h18.400l-1.300 1.700H5.100zM7 22.500h12l-3 1.300h-6z" fill="url(#sk80)"/>'),
    crt: '<i class="nhay"></i>',
    lai: sv('<path d="M1 8V1h7M18 1h7v7M25 18v7h-7M8 25H1v-7M13 6v5M13 15v5M6 13h5M15 13h5"/>', 'fill="none" stroke="currentColor" stroke-width="1.700"'),
    dong: sv('<path d="M13 25V13" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M13 14C13 7 8 4 2 4c0 6 4 10 11 10zM13 17c0-6 4-9 11-9 0 6-5 9-11 9z" fill="currentColor"/>'),
    anime: sv('<path d="M13 .8l3 7.200 7.800-1.300-4.700 6.300 4.700 6.300L16 18l-3 7.200L10 18l-7.800 1.300L6.900 13 2.200 6.700 10 8z" fill="var(--sk-s2)" stroke="var(--text)" stroke-width="1.700" stroke-linejoin="round"/>'),
    hiep: sv('<path d="M13 1v17M8.500 18h9M13 18v6M10.500 24.500h5" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="square"/><path d="M13 1l2 3v13h-4V4z" fill="currentColor" opacity=".85"/><path d="M5 22c-1-3 1-4 1-6 2 1 3 4 2 6M21 22c1-3-1-4-1-6-2 1-3 4-2 6" fill="var(--sk-a)"/>'),
    pixel: sv('<path d="M5 4h6v3h4V4h6v3h3v7h-3v3h-3v3h-3v3h-4v-3H8v-3H5v-3H2V7h3z" fill="#ff5b6e"/><path d="M6 7h4v2H8v3H6z" fill="#fff"/>', 'shape-rendering="crispEdges"'),
    thau: sv(Array.from({ length: 10 }, (_, i) => `<rect x="11.200" y="0" width="3.600" height="6" rx=".8" transform="rotate(${i * 36} 13 13)" fill="currentColor"/>`).join('') + '<circle cx="13" cy="13" r="7.200" fill="none" stroke="currentColor" stroke-width="4"/>'),
  };
  function putMark(id, el) {
    if (id === 'son') { const c = document.createElement('canvas'); c.width = c.height = 78; trang(c.getContext('2d', { willReadFrequently: true }), 39, 39, 37, 9.5, 5); el.replaceChildren(c); return; }
    el.innerHTML = mark[id] || '';
  }
  return { draw: (id, el, v, to) => { el.className = 'sk-dh dh-' + id + (to ? ' to' : ''); el.dataset.v = v; (D[id] || D.kinh)(el, Math.max(0, Math.min(100, v)), !!to); }, putMark };
})();
