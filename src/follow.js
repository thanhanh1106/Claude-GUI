'use strict';
// Đi theo Claude: khung Preview tự mở đúng tệp, đúng đoạn Claude đang đọc hoặc sửa. Bật / tắt bằng nút ngắm ở khung Preview.
// Bạn cuộn hay bấm trong khung thì tạm dừng theo, để không bị giật khỏi chỗ đang xem; 30 giây không đụng tới hoặc sang lượt sau thì theo tiếp.
(() => {
  const CG = window.CG; if (!CG) return;
  const { h, svg, icon, toast, basename, $ } = CG, S = () => CG.S, on = () => !!(S().settings && S().settings.follow);
  const F = { ke: null, hen: 0, lan: 0, nghi: false, luot: 0, mo: false, chay: 0 }, NGHI = 480;
  const cung = (a, b) => String(a).replace(/\//g, '\\').toLowerCase() === String(b).replace(/\//g, '\\').toLowerCase();
  const kieu = { doc: 'Claude đang đọc', sap: 'Claude sắp sửa', sua: 'Claude vừa sửa' };
  // việc mới nhất thắng; mỗi chỗ dừng tối thiểu nửa giây để mắt kịp nhìn
  function xep(c, o) {
    if (!on() || !c || c !== S().active || !CG.viewer || !o.file) return;
    if (F.nghi && c.turnStart && c.turnStart !== F.luot) F.nghi = false;
    F.ke = { ...o, rs: (c.rs && c.rs.link) || '' }; if (F.nghi) return dai();
    if (!F.hen) F.hen = setTimeout(chay, Math.max(0, F.lan + NGHI - Date.now()));
  }
  async function chay() {
    F.hen = 0; const o = F.ke; if (!o || F.nghi || !on()) return; F.ke = null; F.lan = Date.now(); const my = ++F.chay;
    if (F.mo && !CG.viewer.state.open) { F.mo = false; F.nghi = true; F.luot = (S().active || {}).turnStart || 0; return; } // bạn vừa đóng khung thì thôi, đừng mở lại
    const doan = o.doan && o.doan.length ? o.doan.slice(0, 5) : [[o.tu || 0, o.den || 0]]; F.mo = true; F.cho = o;
    for (const [i, [a, b]] of doan.entries()) { if (i) await new Promise((r) => setTimeout(r, 620)); if (my !== F.chay || F.nghi) return; await CG.viewer.follow({ file: o.file, tu: a, den: b, kieu: o.kieu, rs: o.rs, tim: o.tim, lai: o.kieu === 'sua' && !i }); F.vt = [a, b]; dai(); }
    if (F.ke && !F.hen) F.hen = setTimeout(chay, NGHI);
  }
  // Claude bắt đầu dùng công cụ
  function tool(c, b) {
    const p = b.input || {}, f = p.file_path || p.notebook_path; if (!f || !['Read', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(b.name)) return viec(c, b); F.viec = null;
    if (b.name === 'Read') { const a = +p.offset || 1; xep(c, { file: f, tu: p.offset || p.limit ? a : 0, den: p.limit ? a + +p.limit - 1 : 0, kieu: 'doc' }); }
    else if (b.name === 'Edit' || b.name === 'MultiEdit') xep(c, { file: f, kieu: 'sap', tim: p.old_string || (p.edits && p.edits[0] && p.edits[0].old_string) || '' });
  }
  // việc không gắn với một tệp (chạy lệnh, tìm kiếm, mở web…): dải dưới khung vẫn nói Claude đang làm gì, thay vì im lặng
  function viec(c, b) { if (!on() || !c || c !== S().active || !CG.viewer) return; F.viec = { ten: CG.toolMeta(b.name).label, chu: CG.toolSummary(b.name, b.input || {}, c.cwd) || '' }; dai(); }
  // công cụ chạy xong: nhảy tới đúng các đoạn vừa đổi
  function done(c, card, tur) {
    if (!['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(card.name)) return; const p = card.input || {}, f = (tur && tur.filePath) || p.file_path || p.notebook_path;
    xep(c, { file: f, kieu: 'sua', doan: doanDoi(tur && tur.structuredPatch) });
  }
  function doanDoi(hs) {
    const out = []; for (const k of Array.isArray(hs) ? hs : []) { let n = k.newStart, a = 0, b = 0; for (const l of k.lines || []) { if (l[0] === '+') { a = a || n; b = n; n++; } else if (l[0] === '-') { if (!a) { a = n; b = n; } } else if (l[0] !== '\\') n++; } if (a) out.push([a, b]); } return out;
  }
  function nghi() { clearTimeout(F.tu); if (!on() || !F.cho || (F.nghi && !F.tu)) return; F.tu = setTimeout(() => { F.tu = 0; if (on() && F.nghi && F.cho && CG.viewer.state.open) tiep(); }, 30000); if (F.nghi) return; F.nghi = true; F.luot = (S().active || {}).turnStart || 0; clearTimeout(F.hen); F.hen = 0; dai(); }
  function tiep() { clearTimeout(F.tu); F.tu = 0; F.nghi = false; if (!F.ke) F.ke = F.cho; F.lan = 0; chay(); }
  // dải nhỏ dưới khung Preview nói Claude đang ở đâu
  function dai() {
    const vw = $('#viewer'); if (!vw) return; let e = $('#vw-follow-bar'); const o = F.cho, w = F.viec;
    if (!on() || (!o && !w)) { if (e) e.remove(); return; } if (!e) { e = h('div', { id: 'vw-follow-bar' }); vw.append(e); }
    const [a, b] = F.vt || [0, 0], moi = F.ke && F.nghi ? F.ke : o; e.classList.toggle('nghi', F.nghi);
    if (w && !F.nghi) return e.replaceChildren(h('span', { class: 'ellipsis', title: w.chu }, 'Claude đang dùng ', h('b', { text: w.ten }), w.chu ? `: ${w.chu}` : ''), h('button', { class: 'icon-btn sm', title: 'Tắt đi theo Claude', html: svg('x', 13), onclick: () => dat(false) }));
    e.replaceChildren(...[h('span', { class: 'ellipsis' }, F.nghi ? 'Đang dừng theo. ' : '', h('b', { text: kieu[moi.kieu] }), ` ${basename(moi.file)}${!F.nghi && a ? `, dòng ${a}${b > a ? `–${b}` : ''}` : ''}`), F.nghi ? h('button', { class: 'btn xs', text: 'Theo tiếp', onclick: tiep }) : null, h('button', { class: 'icon-btn sm', title: 'Tắt đi theo Claude', html: svg('x', 13), onclick: () => dat(false) })].filter(Boolean));
  }
  async function dat(v) { await CG.saveSettings({ follow: v }); F.nghi = false; F.cho = F.ke = F.viec = null; F.mo = false; nut(); dai(); toast(v ? 'Từ giờ Preview tự mở tệp Claude đang đọc và sửa.' : 'Đã tắt đi theo Claude.'); }
  function nut() { let b = $('#vw-follow'); if (!b) { const n = $('#vw-open'); if (!n) return; b = h('button', { id: 'vw-follow', class: 'icon-btn sm', html: svg('target', 15), onclick: () => dat(!on()) }); n.before(b); } b.classList.toggle('on', on()); b.title = on() ? 'Đang đi theo Claude. Bấm để tắt' : 'Đi theo Claude: tự mở tệp Claude đang đọc và sửa'; }
  const body = $('#vw-body'); if (body) for (const ev of ['wheel', 'pointerdown', 'keydown']) body.addEventListener(ev, (e) => { if (e.isTrusted) nghi(); }, { passive: true, capture: true });
  const tl = $('#vw-tablist'); if (tl) tl.addEventListener('pointerdown', (e) => { if (e.isTrusted) nghi(); }, true);
  addEventListener('load', () => setTimeout(nut, 600));
  CG.follow = { tool, done, on, toggle: () => dat(!on()), onActivate() { F.cho = F.ke = F.viec = null; clearTimeout(F.tu); F.tu = 0; F.mo = false; F.nghi = false; clearTimeout(F.hen); F.hen = 0; F.chay++; nut(); dai(); }, _doan: doanDoi, _F: F };
})();
