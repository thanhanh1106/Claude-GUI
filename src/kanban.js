'use strict';
// Bảng session (Kanban): Đang chạy · Chờ bạn · Chờ soát · Xong. Hai cột đầu theo trạng thái thật, hai cột sau kéo thả được.
(() => {
  const CG = window.CG, K = window.CGKanban; if (!CG || !K) return;
  const { h, icon, svg, toast, relTime, basename, $ } = CG, S = () => CG.S;
  const COT = [['chay', 'Đang chạy', 'Chưa có session nào đang chạy.'], ['cho', 'Chờ bạn', 'Không ai chờ bạn cả.'], ['soat', 'Chờ soát', 'Claude làm xong thì session nằm ở đây.'], ['xong', 'Xong', 'Kéo thẻ vào đây khi bạn đã soát.']];
  const P = { el: null, mo: false, q: '', duAn: '', het: 25, keo: null, ve: 0, cu: '' };
  const marks = () => (S().settings && S().settings.kanban) || {};
  function dat(id, c) { CG.saveSettings({ kanban: K.gon({ ...marks(), [id]: [c, Date.now()] }) }).then(ve); ve(); }
  function ds() {
    const now = Date.now(), m = marks(), out = { chay: [], cho: [], soat: [], xong: [] };
    for (const it of CG.app.sessionItems(true)) {
      const c = it.conv, ext = S().extMap.get(it.id), t = { id: it.id, title: it.title, cwd: it.cwd, mtime: it.mtime, branch: it.branch, it, c, wait: !!(c && c.perms.size), run: !!((c && (c.working || c.busy)) || (ext && ext.status === 'busy')), err: !!(c && c.lastEnd && c.lastEnd.kind === 'error') };
      out[K.cot(t, m[it.id], now)].push(t);
    }
    return out;
  }
  const loc = (t) => (!P.duAn || t.cwd === P.duAn) && (!P.q || `${t.title} ${t.cwd || ''}`.toLowerCase().includes(P.q));
  function the(t, cot) {
    const c = t.c, dong = [];
    if (cot === 'cho' && c) for (const p of [...c.perms.values()].slice(0, 2)) {
      const r = (p.raw && p.raw.request) || {}, inp = r.input || {}, hoi = p.tool === 'AskUserQuestion', kh = p.tool === 'ExitPlanMode', viec = hoi ? ((inp.questions || [])[0] || {}).question || 'Claude có câu hỏi' : kh ? 'Claude trình kế hoạch' : CG.permTitle(p.tool, inp, t.cwd).replace(/^Claude muốn /, 'Muốn '), lenh = inp.command || inp.file_path || inp.url || '';
      dong.push(h('div', { class: 'kb-hoi' }, h('b', { text: viec }), lenh && !hoi ? h('code', { text: String(lenh).slice(0, 400), title: String(lenh) }) : null, !hoi && !kh && p.allow ? h('div', { class: 'kb-nut' }, h('button', { class: 'btn xs primary', text: 'Cho phép', onclick: (e) => { e.stopPropagation(); p.allow(); ve(); } }), h('button', { class: 'btn xs', text: 'Từ chối', onclick: (e) => { e.stopPropagation(); p.deny(); ve(); } })) : h('div', { class: 'kb-nut' }, h('button', { class: 'btn xs primary', text: 'Trả lời', onclick: (e) => { e.stopPropagation(); mo1(t, e); } }))));
    }
    if (cot === 'chay') dong.push(h('div', { class: 'kb-dang', 'data-dang': t.id, text: dang(t) }));
    if (t.err && cot !== 'chay') dong.push(h('div', { class: 'kb-loi', text: 'Lượt vừa rồi bị lỗi' }));
    let a = 0, d = 0; if (c && c.edits) for (const e of c.edits.values()) { a += e.add; d += e.del; }
    const tay = cot === 'soat' || cot === 'xong', e = h('div', { class: 'kb-the' + (S().active && S().active.sid === t.id && S().active.count ? ' on' : ''), tabindex: '0', role: 'button', 'data-id': t.id, title: `${t.title}\n${t.cwd || ''}`, draggable: tay ? 'true' : null },
      h('div', { class: 'kb-ten', text: t.title }), dong,
      h('div', { class: 'kb-chan' }, h('span', { class: 'ellipsis', text: t.cwd ? basename(t.cwd) : '' }), a || d ? h('span', { class: 'cnt' }, h('span', { class: 'add', text: '+' + a }), ' ', h('span', { class: 'del', text: '−' + d })) : null, h('span', { class: 'spacer' }), h('span', { text: relTime(t.mtime, true) }), tay ? h('button', { class: 'icon-btn sm', title: cot === 'soat' ? 'Đã soát, chuyển sang Xong' : 'Đưa về Chờ soát', html: svg(cot === 'soat' ? 'check' : 'undo', 14), onclick: (x) => { x.stopPropagation(); dat(t.id, cot === 'soat' ? 'xong' : 'soat'); } }) : null));
    e.onclick = (x) => mo1(t, x); e.onkeydown = (x) => { if (x.target === e && (x.key === 'Enter' || x.key === ' ')) { x.preventDefault(); mo1(t, x); } };
    e.oncontextmenu = (x) => { x.preventDefault(); CG.app.sessionMenu(t.it, CG.pointAnchor(x.clientX, x.clientY)); };
    if (tay) { e.ondragstart = (x) => { P.keo = t.id; x.dataTransfer.effectAllowed = 'move'; x.dataTransfer.setData('text/plain', t.title); requestAnimationFrame(() => { e.classList.add('keo'); P.el.classList.add('dang-keo'); }); }; e.ondragend = () => { P.keo = null; e.classList.remove('keo'); P.el.classList.remove('dang-keo'); P.el.querySelectorAll('.kb-cot').forEach((k) => k.classList.remove('nhan')); ve(); }; }
    return e;
  }
  const dang = (t) => { const c = t.c; if (!c) return 'Đang chạy ở terminal khác'; const s = Math.max(0, Math.floor((Date.now() - (c.turnStart || Date.now())) / 1000)), n = (c.runningTasks || []).length; return `${c.busy ? c.activity || c.verb || 'Đang làm' : 'Đang chờ tác vụ nền'}, ${s >= 60 ? Math.floor(s / 60) + ' phút ' + (s % 60) + ' giây' : s + ' giây'}${n ? `, ${n} tác vụ nền` : ''}`; };
  function mo1(t, x) { if (x && x.ctrlKey) return CG.app.openSide(t.it); CG.app.openSession(t.it); }
  function ve() {
    if (!P.el || !dangHien() || P.keo) return; const D = ds(), tat = Object.values(D).flat(), da = new Map(); for (const t of tat) if (t.cwd) da.set(t.cwd, Math.max(da.get(t.cwd) || 0, t.mtime));
    const sel = P.el.querySelector('.kb-da'), ds2 = [...da].sort((a, b) => b[1] - a[1]).slice(0, 40).map((x) => x[0]); const kDa = ds2.join('|') + P.duAn; if (sel.dataset.k !== kDa) { sel.dataset.k = kDa; sel.replaceChildren(h('option', { value: '', text: 'Mọi dự án' }), ...ds2.map((d) => h('option', { value: d, text: basename(d) || d }))); sel.value = P.duAn; }
    // chỉ dựng lại khi có gì đổi, để đang rê chuột / đang chọn thẻ không bị giật
    const ky = JSON.stringify([COT.map(([k]) => D[k].filter(loc).map((t) => [t.id, t.title, t.wait && [...t.c.perms.keys()], t.err, relTime(t.mtime, true), t.c && t.c.edits && t.c.edits.size])), P.het, S().active && S().active.sid]); if (ky === P.cu) return; P.cu = ky;
    const f = document.activeElement && P.el.contains(document.activeElement) && document.activeElement.dataset.id;
    for (const [k, , rong] of COT) {
      const e = P.el.querySelector(`.kb-cot[data-c="${k}"]`), l = D[k].filter(loc), b = e.querySelector('.kb-ds'), cuon = b.scrollTop, n = k === 'xong' || k === 'soat' ? P.het : 99;
      e.querySelector('.kb-so').textContent = l.length || ''; b.replaceChildren(...l.slice(0, n).map((t) => the(t, k)), ...(l.length > n ? [h('button', { class: 'btn sm', text: `Hiện thêm ${l.length - n}`, onclick: () => { P.het += 40; ve(); } })] : []), ...(l.length ? [] : [h('p', { class: 'kb-rong', text: P.q || P.duAn ? 'Không có thẻ nào khớp bộ lọc.' : rong })])); b.scrollTop = cuon;
    }
    if (f) { const e = P.el.querySelector(`.kb-the[data-id="${CSS.escape(f)}"]`); if (e) e.focus({ preventScroll: true }); }
  }
  function dung() {
    if (P.el) return P.el; const q = h('input', { class: 'text-input kb-q', placeholder: 'Lọc theo tên, dự án', spellcheck: 'false' }); q.oninput = () => { P.q = q.value.trim().toLowerCase(); ve(); };
    P.el = h('section', { id: 'kb-page', class: 'hidden' }, h('header', { class: 'kb-h' }, h('h2', { class: 'kb-t', text: 'Bảng session' }), h('select', { class: 'st-select kb-da', onchange: (e) => { P.duAn = e.target.value; ve(); } }), q, h('span', { class: 'spacer' }), h('button', { class: 'icon-btn kb-x', title: 'Về dạng danh sách (Ctrl+Shift+K)', html: svg('x', 16), onclick: () => bat(false) })),
      h('div', { class: 'kb-b' }, COT.map(([k, t]) => { const e = h('div', { class: 'kb-cot', 'data-c': k }, h('h3', {}, h('i', { class: 'st ' + ({ chay: 'run', cho: 'wait' }[k] || '') }), t, h('span', { class: 'kb-so' })), h('div', { class: 'kb-ds' })), nhan = k === 'soat' || k === 'xong';
        e.ondragover = (x) => { if (!P.keo) return; if (nhan) { x.preventDefault(); x.dataTransfer.dropEffect = 'move'; e.classList.add('nhan'); } }; e.ondragleave = (x) => { if (!e.contains(x.relatedTarget)) e.classList.remove('nhan'); }; e.ondrop = (x) => { x.preventDefault(); const id = P.keo; P.keo = null; if (id && nhan) dat(id, k); }; return e; })));
    $('#main').append(P.el); return P.el;
  }
  const dangHien = () => !!P.el && !P.el.classList.contains('hidden') && P.el.offsetWidth > 0;
  // hien: chỉ mở / đóng trang. bat: người dùng chọn kiểu xem → nhớ cho lần sau
  function hien(v) { dung(); if (CG.layout && CG.layout.on() && CG.layout.has('kb')) { P.mo = true; P.el.classList.remove('hidden'); P.cu = ''; return ve(); } P.mo = v; P.el.classList.toggle('hidden', !v); P.cu = ''; ve(); nut(); if (CG.skin) CG.skin.viTri(); }
  function bat(v) { CG.saveSettings({ sbView: v ? 'kb' : 'ds' }); if (v && CG.sched && CG.sched.close) CG.sched.close(); if (v && CG.skills) CG.skills.close(); hien(v); }
  function nut() { let b = $('#btn-kb'); if (!b) { const n = $('#btn-sb-filter'); if (!n) return; b = h('button', { id: 'btn-kb', class: 'icon-btn', html: svg('columns', 15), onclick: () => bat(!P.mo) }); n.before(b); } b.classList.toggle('on', P.mo); b.title = (P.mo ? 'Về dạng danh sách' : 'Xem session dạng bảng Kanban') + ' (Ctrl+Shift+K)'; }
  setInterval(() => { if (document.hidden || !dangHien()) return; ve(); for (const e of P.el.querySelectorAll('[data-dang]')) { const it = CG.app.sessionItems(true).find((x) => x.id === e.dataset.dang); if (it) { const s = dang({ c: it.conv }); if (e.textContent !== s) e.textContent = s; } } }, 1000);
  document.addEventListener('keydown', (e) => { if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); bat(!P.mo); } });
  // mở session nào thì nhường chỗ cho session đó (nút bảng vẫn ở thanh bên để quay lại)
  CG.kanban = { toggle: () => bat(!P.mo), show: hien, el: dung, refresh: ve, get open() { return P.mo; }, start() { nut(); if (S().settings.sbView === 'kb') hien(true); }, onActivate() { if (!P.san) { P.san = true; return; } if (P.mo && !(CG.layout && CG.layout.on() && CG.layout.has('kb'))) hien(false); P.cu = ''; } };
})();
