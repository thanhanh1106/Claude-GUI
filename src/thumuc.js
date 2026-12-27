'use strict';
// Thư mục máy: duyệt thư mục trên máy ngay trong app rồi kéo tệp thẳng vào chat, terminal hay Preview, khỏi mở File Explorer.
// Hình thư mục, hình tệp và nhịp chuyển động vẽ theo kiểu giao diện đang dùng (skin/tep.js); phần đọc ổ đĩa ở tm-main.js. Chỉ đọc, không sửa hay xoá tệp.
(() => {
  const CG = window.CG, api = window.api, TEP = window.CGTep; if (!CG || !api || !TEP) return;
  const { $, h, svg, icon, toast, basename } = CG, S = () => CG.S, col = $('#tm-col'); if (!col) return;
  const DEF = { dir: '', xem: 'ds', sap: 'moi', an: false, ghim: [], mo: false, w: 330 };
  const cfg = () => ({ ...DEF, ...((S().settings && S().settings.tm) || {}) });
  let henLuu = 0, cho = {}; const luu = (p) => { cho = { ...cho, ...p }; S().settings = { ...S().settings, tm: { ...cfg(), ...p } }; clearTimeout(henLuu); henLuu = setTimeout(() => { const q = cho; cho = {}; CG.saveSettings({ tm: { ...cfg(), ...q } }); }, 300); };
  const T = { dir: '', cha: '', ds: [], hien: [], chon: new Set(), moc: 0, loc: '', loi: '', tong: 0, lt: null, luot: 0, ve: 0, moi: new Map(), dung: false };
  const kieu = () => (CG.skin && CG.skin.cur ? CG.skin.cur.id : ''), dong = () => !!(CG.motion && CG.motion.on()), hanh = () => (CG.skinHanh && CG.skinHanh.chay() ? CG.skinHanh : null);
  const mo = () => !col.classList.contains('hidden'), duAn = () => (S().active && S().active.cwd) || S().newCwd || '';
  const co = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',') + ' MB' : (b / 1073741824).toFixed(1).replace('.', ',') + ' GB');
  const luc = (t) => { const p = (Date.now() - t) / 60000; if (!t) return ''; if (p < 1) return 'vừa xong'; if (p < 60) return Math.floor(p) + ' phút'; if (p < 1440) return Math.floor(p / 60) + ' giờ'; if (p < 10080) return Math.floor(p / 1440) + ' ngày'; const d = new Date(t); return d.getDate() + '/' + (d.getMonth() + 1) + (d.getFullYear() === new Date().getFullYear() ? '' : '/' + d.getFullYear()); };
  const khongDau = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd'), so = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' }).compare;
  const SAP = { moi: ['Mới nhất trước', (a, b) => b.t - a.t], ten: ['Theo tên', (a, b) => so(a.n, b.n)], co: ['Lớn nhất trước', (a, b) => b.s - a.s || so(a.n, b.n)], loai: ['Theo loại', (a, b) => so(a.e, b.e) || so(a.n, b.n)] };

  // ---------- dựng khung một lần ----------
  const nut = (ic, t, fn) => h('button', { class: 'icon-btn sm', title: t, 'aria-label': t, html: svg(ic, 15), onclick: fn });
  const D = { len: nut('arrowUp', 'Lên thư mục cha (Backspace)', () => len()), duong: h('div', { class: 'tm-duong' }), loc: h('input', { class: 'text-input tm-loc', placeholder: 'Lọc tên…', spellcheck: 'false', 'aria-label': 'Lọc theo tên' }), xem: nut('image', 'Xem dạng ảnh nhỏ', () => { luu({ xem: cfg().xem === 'luoi' ? 'ds' : 'luoi' }); veDs(1); }), them: nut('moreH', 'Sắp xếp và tuỳ chọn', () => menuKhung()), dong: nut('x', 'Đóng (Ctrl+Shift+O)', () => bat(false)), tat: h('div', { class: 'tm-tat', role: 'toolbar', 'aria-label': 'Lối tắt' }), ds: h('div', { class: 'tm-ds', tabindex: '0', role: 'listbox', 'aria-multiselectable': 'true' }), chan: h('div', { class: 'tm-chan' }) };
  D.them.dataset.popAnchor = ''; D.dong.classList.add('tm-x'); col.append(h('div', { class: 'tm-dau' }, D.len, D.duong, h('label', { class: 'tm-tim', title: 'Lọc theo tên (Ctrl+F)' }, h('span', { html: svg('search', 14) }), D.loc), D.xem, D.them, D.dong), D.tat, D.ds, D.chan);
  let henLoc = 0; D.loc.oninput = () => { clearTimeout(henLoc); henLoc = setTimeout(() => { T.loc = D.loc.value.trim(); T.chon.clear(); veDs(0); }, 90); };
  D.loc.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'Escape' && D.loc.value) { e.stopPropagation(); D.loc.value = ''; T.loc = ''; veDs(0); } if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); D.ds.focus(); if (T.hien.length) chonMot(0); } };

  // ---------- đọc thư mục ----------
  async function vao(dir, huong = 1, tu) {
    if (!dir) return; const my = ++T.luot, cham = setTimeout(() => { if (my === T.luot) col.classList.add('tm-cho'); }, 160), r = await api.tmDs(dir, { an: cfg().an }); clearTimeout(cham); if (my !== T.luot) return; col.classList.remove('tm-cho');
    if (!r || !r.ok) { if (!T.dir) { T.loi = (r && r.loi) || 'Không đọc được thư mục.'; T.ds = []; veTat(); veDuong(); veDs(0); } else toast((r && r.loi) || 'Không đọc được thư mục.', true); return; }
    const cu = T.dir; Object.assign(T, { dir: r.dir, cha: r.cha, ds: r.ds, tong: r.tong, loi: '', loc: '' }); T.chon.clear(); T.moc = 0; T.moi.clear(); D.loc.value = ''; luu({ dir: r.dir }); api.tmTheo(r.dir); veDuong(); veTat(); veDs(huong, tu);
    if (huong < 0 && cu) { const i = T.hien.findIndex((x) => x.p === cu); if (i >= 0) { chonMot(i); } } // lên thư mục cha thì đứng ở thư mục vừa rời
  }
  const len = () => T.cha && vao(T.cha, -1);
  // tệp mới tải về, vừa chụp, vừa xoá: cập nhật tại chỗ, giữ nguyên chỗ cuộn và phần đang chọn
  async function docLai() {
    if (!mo() || !T.dir) return; const my = T.luot, r = await api.tmDs(T.dir, { an: cfg().an }); if (my !== T.luot || !r || !r.ok) return; const cu = new Map(T.ds.map((x) => [x.p, x])), nay = new Set(r.ds.map((x) => x.p)), them = r.ds.filter((x) => !cu.has(x.p)), H = hanh();
    for (const x of T.ds) if (!nay.has(x.p)) { T.chon.delete(x.p); T.moi.delete(x.p); const e = hang(x.p); if (e && H) H.tan(rec(e), e, { ms: 260, trong: D.ds }); }
    if (!them.length && nay.size === cu.size && r.ds.every((x) => { const c = cu.get(x.p); return c.t === x.t && c.s === x.s; })) return;
    for (const x of them) T.moi.set(x.p, Date.now()); T.ds = r.ds; T.tong = r.tong; const y = D.ds.scrollTop; veDs(0); D.ds.scrollTop = y; for (const x of them.slice(0, 6)) { const e = hang(x.p); if (e) vaoHang(e); }
  }
  const rec = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, hang = (p) => [...D.ds.children].find((e) => e._x && e._x.p === p), vaoHang = (e) => { const H = hanh(); if (H) H.mo(e, { ms: 420, trong: D.ds }); else if (dong()) e.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], 240); };

  // ---------- vẽ ----------
  function veDuong() {
    const p = T.dir.replace(/[\\/]+$/, '').split(/[\\/]/), o = []; let q = ''; p.forEach((x, i) => { q += (i ? '\\' : '') + x; o.push([x, i ? q : q + '\\']); }); const ngan = o.slice(-3);
    D.duong.replaceChildren(...(o.length > 3 ? [h('button', { text: '…', title: T.dir, 'data-pop-anchor': '', onclick: (e) => CG.menu(e.currentTarget, o.slice(0, -3).reverse().map(([n, d]) => ({ label: n, icon: 'folder', onClick: () => vao(d, -1) }))) }), h('i', { text: '›' })] : []), ...ngan.flatMap(([n, d], i) => [i ? h('i', { text: '›' }) : null, h('button', { class: i === ngan.length - 1 ? 'nay' : '', text: n, title: d, onclick: () => (d === T.dir ? docLai() : vao(d, -1)) })].filter(Boolean))); D.len.disabled = !T.cha;
  }
  const trung = (a, b) => a && b && a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase();
  function veTat() {
    if (!T.lt) return; const c = cfg(), da = duAn(), o = [...(da ? [['Dự án', da, 'folder', da]] : []), ...c.ghim.map((p) => [basename(p) || p, p, 'star', p]), ...T.lt.ds.map((x) => [x.n, x.p, '', x.p]), ...T.lt.o.map((x) => [x.n, x.p, '', x.p])], ky = JSON.stringify([o, T.dir, kieu()]); if (D.tat._k === ky) return; D.tat._k = ky; let coOn = false;
    D.tat.replaceChildren(...o.map(([n, p, i, t]) => { const on = !coOn && trung(p, T.dir); if (on) coOn = true; const b = h('button', { class: on ? 'on' : '', title: t, onclick: () => vao(p, 1, b) }, i ? icon(i, 12) : null, h('span', { text: n })); if (i === 'star') b.oncontextmenu = (e) => { e.preventDefault(); CG.menu(CG.pointAnchor(e.clientX, e.clientY), [{ label: 'Bỏ ghim', icon: 'x', onClick: () => ghim(p) }]); }; return b; })); const on = $('.on', D.tat); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function ghim(p) { const g = cfg().ghim, co1 = g.some((x) => trung(x, p)); luu({ ghim: co1 ? g.filter((x) => !trung(x, p)) : [...g, p].slice(-12) }); veTat(); toast(co1 ? 'Đã bỏ ghim.' : `Đã ghim ${basename(p) || p} vào lối tắt.`); }
  // ảnh nhỏ: chỉ xin khi hàng lọt vào tầm nhìn
  const IO = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { IO.unobserve(e.target); const x = e.target._x; api.tmAnh(x.p, cfg().xem === 'luoi' ? 240 : 64).then((u) => { const f = u && e.target.isConnected && $('.tm-hinh', e.target); if (!f) return; const im = new Image(); im.alt = ''; im.draggable = false; im.src = u; im.onload = () => { f.replaceChildren(im); f.classList.add('anh'); if (dong()) im.animate([{ opacity: 0 }, { opacity: 1 }], 160); }; }); } }, { root: D.ds, rootMargin: '200px' });
  const cuoi = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) themHang(); }, { root: D.ds, rootMargin: '400px' });
  function mot(x, i) {
    const k = kieu(), r = h('div', { class: 'tm-r' + (x.d ? ' thu' : ''), role: 'option', title: x.p, 'aria-selected': 'false' }, h('span', { class: 'tm-hinh', html: x.d ? TEP.thu(k) : TEP.tep(k, x.e) }), h('b', { text: x.n }), T.moi.has(x.p) && Date.now() - T.moi.get(x.p) < 60000 ? h('em', { text: 'mới' }) : null, h('small', { text: x.d ? '' : co(x.s) }), h('small', { class: 'g', text: luc(x.t) }), h('button', { class: 'tm-them', tabindex: '-1', title: 'Đính kèm vào chat (Enter)', 'aria-label': 'Đính kèm ' + x.n, html: svg('plus', 13) })); r._x = x; r._i = i;
    if (/^(anh|phim|pdf)$/.test(TEP.loai(x.e)) && !x.d) IO.observe(r); return r;
  }
  function themHang() { const n = D.ds.querySelector('.tm-cuoi'), a = T.hien.slice(T.ve, T.ve + 240); if (!a.length) { if (n) { cuoi.unobserve(n); n.remove(); } return; } const f = document.createDocumentFragment(); a.forEach((x, i) => f.append(mot(x, T.ve + i))); T.ve += a.length; n ? n.before(f) : D.ds.append(f); to(); if (T.ve < T.hien.length && !n) { const m = h('div', { class: 'tm-cuoi' }); D.ds.append(m); cuoi.observe(m); } }
  // huong: 1 đi vào, -1 đi ra, 0 vẽ lại tại chỗ; tu: phần tử vừa bấm để màn chuyển cảnh toả ra từ đó
  function veDs(huong, tu) {
    D.loc.parentElement.classList.toggle('co', !!D.loc.value);
    IO.disconnect(); cuoi.disconnect(); const c = cfg(), q = khongDau(T.loc), f = SAP[c.sap] ? SAP[c.sap][1] : SAP.moi[1]; T.hien = T.ds.filter((x) => !q || khongDau(x.n).includes(q)).sort((a, b) => b.d - a.d || f(a, b)); T.ve = 0; D.ds.classList.toggle('luoi', c.xem === 'luoi'); D.xem.classList.toggle('on', c.xem === 'luoi'); D.ds.setAttribute('aria-label', 'Tệp trong ' + (basename(T.dir) || T.dir)); D.ds.replaceChildren(); if (huong) D.ds.scrollTop = 0;
    if (!T.hien.length) D.ds.append(h('div', { class: 'tm-rong' }, h('span', { class: 'tm-hinh to', html: TEP.thu(kieu()) }), h('p', { text: T.loi || (q ? `Không có tệp nào tên chứa “${T.loc}”.` : 'Thư mục trống.') }))); themHang(); to(); if (huong) hienDs(huong, tu);
  }
  function hienDs(huong, tu) {
    if (!dong()) return; const H = hanh(), hs = [...D.ds.children].filter((e) => e._x).slice(0, 26), [kf, ms, easing, tre] = (H ? TEP.HANG[kieu()] || TEP.HANG[''] : TEP.HANG[''])(huong);
    if (H) { const g = tu && tu.isConnected ? rec(tu) : null; H.mo(D.ds, { ms: 420, ...(g ? { g: [g.x + g.w / 2, g.y + g.h / 2] } : {}) }); } hs.forEach((e, i) => e.animate(kf, { duration: ms, easing, delay: i * tre, fill: 'backwards' }));
  }
  function to() {
    for (const e of D.ds.children) if (e._x) { const on = T.chon.has(e._x.p); if (e.classList.contains('on') !== on) { e.classList.toggle('on', on); e.setAttribute('aria-selected', String(on)); } } const a = dangChon(), nang = a.reduce((s, x) => s + x.s, 0);
    D.chan.replaceChildren(...(a.length ? [h('span', { text: `Đã chọn ${a.length}${nang ? ' · ' + co(nang) : ''}` }), h('button', { class: 'btn sm primary', text: 'Đính kèm', title: 'Đính kèm vào chat (Enter)', onclick: () => dinhKem(a) })] : [h('span', { text: T.tong > T.ds.length ? `${T.ds.length} trên ${T.tong} mục, lọc tên để tìm nhanh` : `${T.hien.length} mục` })]));
  }
  const dangChon = () => T.hien.filter((x) => T.chon.has(x.p)), chonMot = (i) => { const x = T.hien[i]; if (!x) return; T.moc = i; T.chon = new Set([x.p]); while (T.ve <= i && T.ve < T.hien.length) themHang(); to(); const e = hang(x.p); if (e) e.scrollIntoView({ block: 'nearest' }); };

  // ---------- đính kèm, mở, dán ----------
  // ảnh nhỏ hơn 5 MB gửi thẳng ảnh như khi dán; tệp khác và thư mục gửi đường dẫn cho Claude tự đọc
  async function dinhKem(a, tu, P) {
    if (!a.length) return; if (P) { const i = P.inp; i.value = (i.value ? i.value.replace(/\s*$/, ' ') : '') + a.map((x) => `"${x.p}"`).join(' ') + ' '; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); return; }
    const co1 = new Set((S().attachments || []).map((x) => x.path).filter(Boolean)), moi = a.filter((x) => !co1.has(x.p)), goc = tu || moi.map((x) => hang(x.p)).filter(Boolean).slice(0, 1).map(rec)[0]; if (!moi.length) return toast('Tệp này đã đính kèm rồi.');
    for (const x of moi.slice(0, 40)) { let k = null; if (/^(png|jpe?g|gif|webp)$/.test(x.e) && x.s < 5242880) { const d = await api.fileDataUrl(x.p); if (d) k = { kind: 'image', mime: d.mime, data: d.data, url: `data:${d.mime};base64,${d.data}`, name: x.n, path: x.p }; } CG.app.addAttachment(k || { kind: 'file', path: x.p, name: x.n, dir: x.d ? 1 : undefined }); }
    if (moi.length > 40) toast('Mỗi lần đính kèm tối đa 40 mục.'); const chip = $('#attachments > :last-child'), H = hanh(); if (goc && chip) { if (H) H.bay(goc, chip); else bay(goc, chip, moi[0]); }
  }
  // không dùng shader: hình tệp bay từ hàng tới chỗ đính kèm
  function bay(A, el, x) { if (!dong()) return; const B = rec(el), e = h('span', { class: 'tm-bay', html: x.d ? TEP.thu(kieu()) : TEP.tep(kieu(), x.e) }); document.body.append(e); e.animate([{ transform: `translate(${A.x + 8}px,${A.y}px)`, opacity: 1 }, { transform: `translate(${(A.x + B.x) / 2}px,${Math.min(A.y, B.y) - 40}px) scale(1.25)`, opacity: 1, offset: .5 }, { transform: `translate(${B.x + 6}px,${B.y + 4}px) scale(.7)`, opacity: .2 }], { duration: 380, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => e.remove(); setTimeout(() => e.remove(), 600); }
  function moMuc(x, e) { if (x.d) { if (e) e.classList.add('mo'); return vao(x.p, 1, e); } if (/^(goi|khac|nhac|bang)$/.test(TEP.loai(x.e)) || /^(docx?|pptx?|odt|psd|ai|fig)$/.test(x.e)) return api.openPath(x.p); CG.viewer.openFile(x.p); }
  const chep = (a) => navigator.clipboard.writeText(a.map((x) => x.p).join('\n')).then(() => toast(a.length > 1 ? `Đã chép ${a.length} đường dẫn.` : 'Đã chép đường dẫn.')), dan = (a) => CG.app.termPaste(a.map((x) => (/[\s&()']/.test(x.p) ? `"${x.p}"` : x.p)).join(' ') + ' ');
  function menuMuc(neo, a) {
    const x = a[0], mot1 = a.length === 1;
    CG.menu(neo, [{ header: mot1 ? x.n : `${a.length} mục` }, { label: 'Đính kèm vào chat', icon: 'plus', kbd: 'Enter', onClick: () => dinhKem(a) }, mot1 && x.d ? { label: 'Mở thư mục', icon: 'folder', onClick: () => moMuc(x, hang(x.p)) } : null, mot1 && !x.d ? { label: 'Xem ở Preview', icon: 'eye', kbd: 'Space', onClick: () => CG.viewer.openFile(x.p) } : null, mot1 && !x.d ? { label: 'Mở bằng ứng dụng mặc định', icon: 'external', onClick: () => api.openPath(x.p) } : null, '-',
      { label: 'Dán đường dẫn vào Terminal', icon: 'terminal', onClick: () => dan(a) }, { label: 'Chép đường dẫn', icon: 'copy', kbd: 'Ctrl C', onClick: () => chep(a) }, mot1 ? { label: 'Hiện trong File Explorer', icon: 'folderOpen', onClick: () => api.showItem(x.p) } : null, ...(mot1 && x.d ? ['-', { label: cfg().ghim.some((p) => trung(p, x.p)) ? 'Bỏ ghim khỏi lối tắt' : 'Ghim vào lối tắt', icon: 'star', onClick: () => ghim(x.p) }, { label: 'Mở session mới ở thư mục này', icon: 'message', onClick: () => CG.app.newSession(x.p) }] : [])].filter(Boolean));
  }
  function menuKhung() {
    const c = cfg(); CG.menu(D.them, [{ header: 'Sắp xếp' }, ...Object.entries(SAP).map(([k, [n]]) => ({ label: n, checked: c.sap === k, onClick: () => { luu({ sap: k }); veDs(1); } })), '-', { label: 'Hiện mục ẩn', checked: c.an, onClick: () => { luu({ an: !c.an }); vao(T.dir, 1); } }, { label: 'Làm mới', onClick: () => vao(T.dir, 1) }, '-', { label: cfg().ghim.some((p) => trung(p, T.dir)) ? 'Bỏ ghim thư mục này' : 'Ghim thư mục này', onClick: () => ghim(T.dir) }, { label: 'Mở trong File Explorer', onClick: () => api.openPath(T.dir) }, { label: 'Mở session mới ở đây', onClick: () => CG.app.newSession(T.dir) }], { checks: true });
  }

  // ---------- chuột và bàn phím ----------
  const ofR = (e) => { const r = e.target.closest && e.target.closest('.tm-r'); return r && r._x ? r : null; };
  D.ds.addEventListener('pointerdown', (e) => {
    if (e.button) return; const r = ofR(e); if (!r) { if (T.chon.size && !e.ctrlKey && !e.shiftKey && e.offsetX < D.ds.clientWidth) { T.chon.clear(); to(); } return; } if (e.target.closest('.tm-them')) return; const x = r._x, i = T.hien.indexOf(x), cu = T.chon.has(x.p);
    if (e.shiftKey) { e.preventDefault(); T.chon = new Set(T.hien.slice(Math.min(T.moc, i), Math.max(T.moc, i) + 1).map((y) => y.p)); } else if (e.ctrlKey) { cu ? T.chon.delete(x.p) : T.chon.add(x.p); T.moc = i; } else if (!cu) { T.chon = new Set([x.p]); T.moc = i; } to(); keo(e, () => dangChon(), () => { if (cu && !e.ctrlKey && !e.shiftKey) { T.chon = new Set([x.p]); T.moc = i; to(); } });
  });
  D.ds.addEventListener('click', (e) => { const r = ofR(e); if (r && e.target.closest('.tm-them')) { e.stopPropagation(); dinhKem([r._x], rec(r)); } });
  D.ds.addEventListener('dblclick', (e) => { const r = ofR(e); if (r && !e.target.closest('.tm-them')) moMuc(r._x, r); });
  D.ds.addEventListener('contextmenu', (e) => { e.preventDefault(); const r = ofR(e); if (!r) return menuKhung(); if (!T.chon.has(r._x.p)) { T.chon = new Set([r._x.p]); T.moc = r._i; to(); } menuMuc(CG.pointAnchor(e.clientX, e.clientY), dangChon()); });
  let go = '', henGo = 0;
  D.ds.addEventListener('keydown', (e) => {
    const n = T.hien.length, cot = cfg().xem === 'luoi' && D.ds.children[0] ? Math.max(1, Math.floor((D.ds.clientWidth - 12) / (D.ds.children[0].offsetWidth + 5))) : 1, b = { ArrowDown: cot, ArrowUp: -cot, ArrowRight: cot > 1 ? 1 : 0, ArrowLeft: cot > 1 ? -1 : 0, PageDown: 12, PageUp: -12, Home: -1e6, End: 1e6 }[e.key], a = dangChon();
    if (e.key === 'ArrowRight' && cot === 1 && a.length === 1 && a[0].d) { e.preventDefault(); return moMuc(a[0], hang(a[0].p)); } if (e.key === 'ArrowLeft' && cot === 1) { e.preventDefault(); return len(); }
    if (b && n) { e.preventDefault(); const i = Math.max(0, Math.min(n - 1, T.chon.size ? (e.shiftKey ? T.dau ?? T.moc : T.moc) + b : 0)); if (e.shiftKey && T.chon.size) { const m = T.moc; T.dau = i; T.chon = new Set(T.hien.slice(Math.min(m, i), Math.max(m, i) + 1).map((x) => x.p)); to(); const q = hang(T.hien[i].p); if (q) q.scrollIntoView({ block: 'nearest' }); } else { T.dau = null; chonMot(i); } return; }
    if (e.key === 'Enter' && a.length) { e.preventDefault(); if (a.length === 1 && a[0].d && !e.ctrlKey) moMuc(a[0], hang(a[0].p)); else dinhKem(a); } else if (e.key === ' ' && a.length === 1) { e.preventDefault(); if (!a[0].d) CG.viewer.openFile(a[0].p); } else if (e.key === 'Backspace') { e.preventDefault(); len(); } else if (e.key === 'F5') { e.preventDefault(); vao(T.dir, 1); }
    else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); T.chon = new Set(T.hien.map((x) => x.p)); to(); } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'c' && a.length) { e.preventDefault(); chep(a); } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); D.loc.focus(); } else if (e.key === 'Escape' && T.chon.size) { e.stopPropagation(); T.chon.clear(); to(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.altKey) { go += khongDau(e.key); clearTimeout(henGo); henGo = setTimeout(() => { go = ''; }, 700); const i = T.hien.findIndex((x) => khongDau(x.n).startsWith(go)); if (i >= 0) chonMot(i); } // gõ chữ là nhảy tới tên bắt đầu bằng chữ đó
  });

  // ---------- kéo thả ----------
  // chỗ nhận: chat (đính kèm), khung chat phụ (chèn đường dẫn), terminal (dán đường dẫn), Preview (mở xem)
  function choNhan(x, y, a) {
    const e = document.elementFromPoint(x, y); if (!e || col.contains(e)) return null; const g = (q) => e.closest(q); let r = g('.split-col'); if (r) { const P = CG.app.sidePanes().find((q) => q.col === r); return P && P.conv ? { el: r, ten: 'Chèn đường dẫn vào ô chat này', lam: () => dinhKem(a, null, P) } : null; }
    if ((r = g('#chat-col'))) return { el: r, ten: a.length > 1 ? `Đính kèm ${a.length} mục` : 'Đính kèm vào chat', lam: () => dinhKem(a, { x: x - 20, y: y - 12, w: 40, h: 24 }) }; if ((r = g('#term-panel'))) return { el: r, ten: 'Dán đường dẫn', lam: () => dan(a) };
    if ((r = g('#viewer'))) return { el: r, ten: 'Mở ở Preview', lam: () => { const t = a.find((q) => !q.d); if (t) CG.viewer.openFile(t.p); else vao(a[0].p); } }; return null;
  }
  function keo(e, lay, bam) {
    const x0 = e.clientX, y0 = e.clientY; let ma = null, dich = null, vung = null, lx = x0, ly = y0, a = null; const boVung = () => { if (vung) { vung.remove(); vung = null; } dich = null; };
    const mv = (v) => {
      if (!ma) { if (Math.hypot(v.clientX - x0, v.clientY - y0) < 6) return; a = lay(); if (!a.length) return het(); ma = h('div', { class: 'tm-ma' }, ...a.slice(0, 3).reverse().map((x, i, q) => h('span', { class: 'tm-hinh', style: { '--i': q.length - 1 - i }, html: x.d ? TEP.thu(kieu()) : TEP.tep(kieu(), x.e) })), h('b', { text: a.length > 1 ? `${a[0].n} và ${a.length - 1} mục nữa` : a[0].n })); document.body.append(ma); document.body.classList.add('tm-keo', 'lay-keo'); for (const x of a) { const r = hang(x.p); if (r) r.classList.add('nhac'); } const H = hanh(); if (H) H.mo(ma, { ms: 260 }); else if (dong()) ma.animate([{ scale: .7, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.3,1.5,.5,1)' }); }
      ma.style.transform = `translate(${v.clientX + 14}px,${v.clientY + 10}px)`; const nghieng = Math.max(-9, Math.min(9, (v.clientX - lx) * .5)); ma.style.setProperty('--ng', nghieng + 'deg'); const H = hanh(); if (H && Math.hypot(v.clientX - lx, v.clientY - ly) > 46) H.bam(v.clientX, v.clientY, { z: .42, ms: 300 }); if (Math.hypot(v.clientX - lx, v.clientY - ly) > 46 || !H) { lx = v.clientX; ly = v.clientY; }
      const d = choNhan(v.clientX, v.clientY, a); if ((d && d.el) !== (dich && dich.el)) { boVung(); if (d) { const r = d.el.getBoundingClientRect(); vung = h('div', { class: 'tm-tha', style: { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' } }, h('span', { text: d.ten })); document.body.append(vung); if (H) H.mo($('span', vung), { ms: 260 }); } } dich = d; ma.classList.toggle('duoc', !!d);
    };
    const het = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', huy); removeEventListener('keydown', phim, true); document.body.classList.remove('tm-keo', 'lay-keo'); for (const r of D.ds.querySelectorAll('.nhac')) r.classList.remove('nhac'); if (ma) { const m = ma; ma = null; m.remove(); } const d = dich; boVung(); return d; };
    const up = (v) => { const da = !!ma, d = het(); if (!da) return bam(); const H = hanh(); if (d) { if (H) H.bam(v.clientX, v.clientY, { z: 1.7, ms: 600 }); d.lam(); } }, huy = () => het(), phim = (v) => { if (v.key === 'Escape' && ma) { v.preventDefault(); v.stopPropagation(); het(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', huy); addEventListener('keydown', phim, true);
  }

  // ---------- mở / đóng khung ----------
  async function khoiDong() {
    if (T.dung) return; T.dung = true; T.lt = await api.tmLoiTat() || { ds: [], o: [], nha: '' }; const c = cfg(), dau = [c.dir, (T.lt.ds.find((x) => x.k === 'downloads') || {}).p, T.lt.nha].filter(Boolean);
    for (const p of dau) { if (T.dir) break; await vao(p, 1); } veTat();
  }
  function bat(v, im) {
    const lay = CG.layout && CG.layout.on(), M = CG.motion; if (v == null) v = !mo(); if (v === mo()) return; const thanh = $('#tm-resize');
    if (lay && !im) { CG.layout.toggle('tm'); return; }
    if (v) { const a = M && M.paneWillOpen ? M.paneWillOpen(col) : false; col.classList.remove('hidden'); if (a && M.paneIn) M.paneIn(col); if (T.dung) { if (T.dir) { api.tmTheo(T.dir); docLai(); veTat(); } } else khoiDong(); } else { api.tmTheo(''); const an = () => col.classList.add('hidden'); if (M && M.paneOut) M.paneOut(col, an); else an(); }
    thanh.classList.toggle('hidden', !v); $('#btn-tm').classList.toggle('on', v); luu({ mo: v });
  }
  $('#btn-tm').onclick = () => bat(); document.addEventListener('keydown', (e) => { if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') { e.preventDefault(); bat(); if (mo()) setTimeout(() => D.ds.focus(), 60); } });
  $('#tm-resize').addEventListener('mousedown', (e) => { e.preventDefault(); const x0 = e.clientX, w0 = col.offsetWidth; document.body.classList.add('resizing-h'); const mv = (v) => { col.style.width = Math.max(240, Math.min(760, w0 - (v.clientX - x0))) + 'px'; }, up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); document.body.classList.remove('resizing-h'); luu({ w: col.offsetWidth }); }; addEventListener('mousemove', mv); addEventListener('mouseup', up); });
  api.onTmDoi((d) => { if (trung(d, T.dir)) docLai(); }); addEventListener('focus', () => { if (mo() && T.dung) docLai(); });
  // khung hẹp thì bớt cột; đổi kiểu giao diện thì vẽ lại hình; đổi session thì lối tắt Dự án đổi theo
  new ResizeObserver(() => { const w = col.offsetWidth; col.classList.toggle('hep', w > 0 && w < 330); col.classList.toggle('rat-hep', w > 0 && w < 250); }).observe(col);
  new MutationObserver(() => { if (T.dung && mo()) { D.tat._k = ''; veTat(); veDs(0); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] }); setInterval(() => { if (mo() && T.dung && !document.hidden) veTat(); }, 1500);
  CG.thuMuc = { show: (v) => bat(v, true), toggle: bat, vao, get T() { return T; }, start() { col.style.width = cfg().w + 'px'; if (cfg().mo && !(CG.layout && CG.layout.on())) bat(true, true); } };
})();
