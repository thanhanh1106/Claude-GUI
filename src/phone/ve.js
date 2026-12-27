'use strict';
// Vẽ lên ảnh trước khi gửi, bằng ngón tay: bút, mũi tên, khung, số thứ tự, che kín. Một ngón vẽ, hai ngón phóng to và kéo.
// Thứ gửi đi là ảnh đã ghép nên chỗ che là che thật. Nét vẽ giữ kèm ảnh để mở lại sửa tiếp.
window.CGVe = (X, im, xong) => {
  const { h, I, $app, toast, lop } = X, MAU = ['#e5342b', '#ffb703', '#1f8fff', '#12a150', '#ffffff', '#111111'], CO = [1, 1.9, 3.2];
  const CU = [['but', 'Bút', 'pen'], ['ten', 'Mũi tên', 'goi'], ['khung', 'Khung', 'khung'], ['so', 'Đánh số', 'so'], ['che', 'Che kín', 'che']];
  const VE = { goi: '<path d="M4 20 19 5M10 5h9v9"/>', khung: '<rect x="4" y="5" width="16" height="14" rx="1"/>', so: '<circle cx="12" cy="12" r="8.5"/><path d="M10.500 9.500 12.500 8v8"/>', che: '<rect x="3" y="8" width="18" height="8" fill="currentColor"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>' };
  const hinh = (n) => h('span', { svg: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${VE[n]}</svg>` }).firstChild;
  const lum = (c) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * .3 + ((n >> 8) & 255) * .59 + (n & 255) * .11) / 255; };
  let nets = (im.nets || []).slice(), bo = [], cu = 'but', mau = MAU[0], co = CO[1], dang = null, z = 1, tx = 0, ty = 0, W = 0, H = 0, u = 1, anh = null, raf = 0; const goc = im.goc || im, ng = new Map(); let hai = null;
  const cv = h('canvas', { 'aria-label': 'Ảnh đang vẽ' }), san = h('div', { class: 'vsan' }, cv), g = cv.getContext('2d');

  function net(x, s) {
    x.save(); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = x.fillStyle = s.mau; const w = (x.lineWidth = u * 3.2 * s.co), [a, b] = s.p, vien = (f) => { x.save(); x.strokeStyle = lum(s.mau) > .6 ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.7)'; x.lineWidth = w + u * 2; f(); x.restore(); f(); };
    if (s.k === 'but') vien(() => { const p = s.p; x.beginPath(); x.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) x.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); const e = p[p.length - 1]; x.lineTo(e[0] + .01, e[1]); x.stroke(); });
    else if (s.k === 'so') { const r = u * 11 * (.7 + s.co * .3), c = lum(s.mau) > .6 ? '#111' : '#fff'; x.beginPath(); x.arc(a[0], a[1], r, 0, 7); x.fill(); x.lineWidth = u * 1.8; x.strokeStyle = c; x.stroke(); x.fillStyle = c; x.font = `700 ${r * 1.15}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(s.n), a[0], a[1] + r * .06); }
    else if (b && s.k === 'ten') { const q = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]) * .45, w * 4.2); vien(() => { x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); for (const d of [2.55, -2.55]) { x.moveTo(b[0], b[1]); x.lineTo(b[0] + L * Math.cos(q + d), b[1] + L * Math.sin(q + d)); } x.stroke(); }); }
    else if (b) { const r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]; if (s.k === 'che') { x.fillStyle = '#111'; x.fillRect(Math.floor(r[0]), Math.floor(r[1]), Math.ceil(r[2]) + 1, Math.ceil(r[3]) + 1); } else vien(() => x.strokeRect(...r)); }
    x.restore();
  }
  const ghep = (x) => { x.drawImage(anh, 0, 0, W, H); for (const s of [...nets].sort((a, b) => (b.k === 'che') - (a.k === 'che'))) net(x, s); }; // miếng che nằm dưới nét vẽ
  const ve = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; ghep(g); if (dang) net(g, dang); }); };
  const dat = () => { const w = san.clientWidth, c = san.clientHeight; if (!w || !W) return; const k = Math.min((w - 20) / W, (c - 20) / H); const mx = Math.max(0, (W * k * z - w) / 2 + 40), my = Math.max(0, (H * k * z - c) / 2 + 40); tx = z === 1 ? 0 : Math.max(-mx, Math.min(mx, tx)); ty = z === 1 ? 0 : Math.max(-my, Math.min(my, ty)); cv.style.width = W * k + 'px'; cv.style.height = H * k + 'px'; cv.style.transform = `translate(${tx}px,${ty}px) scale(${z})`; };
  const diem = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };

  san.addEventListener('pointerdown', (e) => {
    try { san.setPointerCapture(e.pointerId); } catch {} ng.set(e.pointerId, [e.clientX, e.clientY]);
    if (ng.size === 2) { dang = null; ve(); const [a, b] = [...ng.values()]; hai = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z, tx, ty }; return; } if (ng.size > 2 || !W) return;
    const p = diem(e); dang = { k: cu, mau: cu === 'che' ? '#111111' : mau, co, p: [p] }; if (cu === 'so') dang.n = 1 + Math.max(0, ...nets.filter((s) => s.k === 'so').map((s) => s.n)); ve();
  });
  san.addEventListener('pointermove', (e) => {
    if (!ng.has(e.pointerId)) return; ng.set(e.pointerId, [e.clientX, e.clientY]);
    if (hai && ng.size >= 2) { const [a, b] = [...ng.values()], r = san.getBoundingClientRect(), k = Math.max(1, Math.min(6, hai.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / hai.d)), cx = r.left + r.width / 2, cy = r.top + r.height / 2; z = k; tx = (a[0] + b[0]) / 2 - cx - (hai.x - cx - hai.tx) * k / hai.z; ty = (a[1] + b[1]) / 2 - cy - (hai.y - cy - hai.ty) * k / hai.z; return dat(); }
    if (!dang) return; const L = dang.k === 'but' && e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; for (const x of L.length ? L : [e]) { const p = diem(x); if (dang.k === 'but') { const q = dang.p[dang.p.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > u * .8) dang.p.push(p); } else if (dang.k === 'so') dang.p[0] = p; else dang.p[1] = p; } ve();
  });
  const nha = (e) => { ng.delete(e.pointerId); if (hai) { if (!ng.size) hai = null; return; } const s = dang; dang = null; if (!s) return; if (e.type === 'pointercancel') return ve(); if (s.k === 'but' || s.k === 'so' || (s.p[1] && Math.hypot(s.p[1][0] - s.p[0][0], s.p[1][1] - s.p[0][1]) > u * 6)) { nets.push(s); bo = []; } ve(); thanh(); };
  san.addEventListener('pointerup', nha); san.addEventListener('pointercancel', nha);

  // ---------- thanh công cụ ----------
  const dau = h('header', { class: 'bar' }), cc = h('div', { class: 'vcc' });
  const luu = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); ghep(x); const d = c.toDataURL('image/jpeg', .88).split(',')[1]; xong(nets.length ? { t: 'image/jpeg', d, goc: { t: goc.t, d: goc.d }, nets } : { t: goc.t, d: goc.d }); dong(); };
  function thanh() {
    dau.replaceChildren(h('button', { class: 'ib', 'aria-label': 'Đóng, không lưu', onclick: () => dong() }, I('x', 23)), h('div', { class: 'ttl' }, h('b', { text: 'Vẽ lên ảnh' })), h('button', { class: 'ib', 'aria-label': 'Hoàn tác', disabled: !nets.length, onclick: () => { bo.push(nets.pop()); ve(); thanh(); } }, I('undo', 22)), h('button', { class: 'ib lat', 'aria-label': 'Làm lại', disabled: !bo.length, onclick: () => { nets.push(bo.pop()); ve(); thanh(); } }, I('undo', 22)), h('button', { class: 'btn p primary', text: 'Lưu', onclick: luu }));
    cc.replaceChildren(h('div', { class: 'vm' + (cu === 'che' ? ' tat' : '') }, MAU.map((m) => h('button', { class: m === mau ? 'on' : '', 'aria-label': 'Màu', 'aria-pressed': m === mau, style: `--c:${m}`, onclick: () => { mau = m; thanh(); } })), h('span', { class: 'sp' }), CO.map((c, i) => h('button', { class: 'co' + (c === co ? ' on' : ''), 'aria-label': ['Nét mảnh', 'Nét vừa', 'Nét đậm'][i], 'aria-pressed': c === co, onclick: () => { co = c; thanh(); } }, h('i', { style: `width:${6 + i * 5}px;height:${6 + i * 5}px` })))),
      h('div', { class: 'vc' }, CU.map(([k, t, i]) => h('button', { class: k === cu ? 'on' : '', 'aria-pressed': k === cu, onclick: () => { cu = k; thanh(); } }, hinh(i), h('small', { text: t })))));
  }
  const el = h('div', { class: 'vw ve1' }, dau, san, cc), RO = new ResizeObserver(dat); let tat = null; const dong = () => { if (tat) tat(); };
  thanh(); tat = lop(el, () => RO.disconnect()); RO.observe(san); anh = new Image(); anh.onload = () => { W = cv.width = anh.naturalWidth; H = cv.height = anh.naturalHeight; u = Math.max(.9, Math.min(W, H * 1.8) / 420); dat(); ve(); }; anh.onerror = () => { toast('Không mở được ảnh này để vẽ', true); dong(); }; anh.src = `data:${goc.t};base64,${goc.d}`;
};
