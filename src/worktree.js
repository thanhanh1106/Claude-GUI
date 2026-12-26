'use strict';
// Quản lý worktree: liệt kê worktree của mọi repo có session, chỉ ra cái nào là rác, dọn và khôi phục.
// Rác = đã gộp vào nhánh chung VÀ không còn gì chưa commit / chưa đẩy VÀ không session nào đang chạy ở đó (tính ở src/git-more.js).
(() => {
  const CG = window.CG, api = window.api; if (!CG) return;
  const { h, icon, svg, toast, relTime, confirmDialog, basename } = CG, S = () => CG.S;
  const more = (op, o) => api.gitMore(op, o).catch((e) => ({ ok: false, error: e.message }));
  const dai = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(0) + ' MB' : (n / 1073741824).toFixed(1).replace('.', ',') + ' GB');
  const W = { el: null, data: null, chon: new Set(), size: new Map(), dang: false, luot: 0 };
  const key = (r, w) => r.top + '|' + w.path;
  // thư mục đang có tiến trình Claude chạy (kể cả session mở ở terminal ngoài)
  const busy = () => [...(CG.app ? CG.app.convs() : []).filter((c) => c.busy || c.pid).map((c) => ({ cwd: c.cwd, title: c.title })), ...(S().ext || []).map((x) => ({ cwd: x.cwd, title: '' }))].filter((x) => x.cwd);
  const dirs = () => [...new Set([...(S().all || []).map((x) => x.cwd), ...(CG.app ? CG.app.convs() : []).map((c) => c.cwd), ...(S().settings.recentDirs || [])].filter(Boolean))].slice(0, 150);

  async function load() {
    const my = ++W.luot; W.dang = true; draw();
    const r = await api.gitMore('wtList', { dirs: dirs(), busy: busy() }).catch((e) => ({ error: e.message })); if (my !== W.luot) return;
    W.dang = false; W.data = Array.isArray(r) ? r.filter((x) => x.list.length || x.gone.length).sort((a, b) => b.list.length - a.list.length) : null; W.loi = Array.isArray(r) ? '' : r.error || 'Không đọc được';
    W.chon = new Set((W.data || []).flatMap((x) => x.list.filter((w) => w.junk).map((w) => key(x, w))));
    draw();
    // dung lượng tính sau cùng, từng cái một, để danh sách hiện ngay
    for (const x of W.data || []) for (const w of x.list) { if (my !== W.luot || !W.el || !W.el.isConnected) return; if (!w.exists || W.size.has(w.path)) continue; const s = await more('wtSize', { path: w.path }); W.size.set(w.path, s); const e = W.el.querySelector(`[data-wt="${CSS.escape(key(x, w))}"] .wt-sz`); if (e) e.textContent = chuSz(w); tong(); }
  }
  const chuSz = (w) => { const s = W.size.get(w.path); return !w.exists ? '' : s && s.size != null ? (s.more ? 'hơn ' : '') + dai(s.size) : '…'; };
  const rac = () => (W.data || []).flatMap((r) => r.list.filter((w) => W.chon.has(key(r, w))).map((w) => ({ r, w })));
  function tong() {
    if (!W.el || !W.el.isConnected) return; const ds = rac(), b = W.el.querySelector('.wt-don'), n = ds.reduce((a, x) => a + ((W.size.get(x.w.path) || {}).size || 0), 0);
    b.disabled = !ds.length; b.textContent = ds.length ? `Dọn ${ds.length} worktree${n ? ` (${dai(n)})` : ''}` : 'Dọn worktree đã chọn';
  }
  function dong(r, w) {
    const k = key(r, w), cb = h('input', { type: 'checkbox', disabled: !w.junk, title: w.junk ? 'Chọn để dọn' : 'Chưa phải rác nên không chọn hàng loạt được' }); cb.checked = W.chon.has(k); cb.onchange = () => { cb.checked ? W.chon.add(k) : W.chon.delete(k); tong(); };
    const nut = [w.exists ? h('button', { class: 'btn sm', text: 'Mở session', title: 'Mở session mới trong worktree này', onclick: () => { CG.closeModalNow(); CG.app.newSession(w.path); } }) : null, w.exists ? h('button', { class: 'icon-btn sm', title: 'Mở thư mục', html: svg('folderOpen', 15), onclick: () => api.openPath(w.path) }) : null,
      !w.junk && !w.used && !w.locked ? h('button', { class: 'icon-btn sm', title: 'Dọn dù chưa phải rác…', html: svg('trash', 15), onclick: () => ep(r, w) }) : null];
    return h('div', { class: 'wt-row' + (w.junk ? ' rac' : ''), 'data-wt': k }, cb,
      h('div', { class: 'wt-t' }, h('div', { class: 'wt-n' }, h('b', { class: 'ellipsis', text: w.branch || '(không nhánh)' }), h('span', { class: 'wt-p ellipsis', text: w.path, title: w.path })),
        w.msg ? h('div', { class: 'wt-m ellipsis', text: w.msg }) : null,
        h('div', { class: 'wt-w' }, w.why.map((t) => h('span', { class: 'ok', text: t })), w.keep.map((t) => h('span', { class: 'giu', text: t })), w.ignored && w.ignored.length ? h('span', { class: 'giu', text: `Có ${w.ignored.length} tệp git bỏ qua, vd ${basename(w.ignored[0].replace(/\/$/, ''))}`, title: w.ignored.join('\n') }) : null)),
      h('span', { class: 'wt-sz', text: chuSz(w) }), h('span', { class: 'wt-time', text: w.t ? relTime(w.t, true) : '' }), h('span', { class: 'wt-a' }, nut));
  }
  function draw() {
    if (!W.el) return; const D = W.data || [], tatCa = D.flatMap((r) => r.list), n = tatCa.filter((w) => w.junk).length;
    W.el.querySelector('.wt-sub').textContent = W.dang ? 'Đang xem các repo…' : W.loi ? W.loi : !tatCa.length ? 'Không có worktree nào ngoài thư mục chính của các repo.' : `${tatCa.length} worktree trong ${D.filter((r) => r.list.length).length} repo. ${n ? `${n} cái là rác, dọn được ngay.` : 'Không có cái nào là rác.'}`;
    const b = W.el.querySelector('.wt-ds'), cuon = b.scrollTop; b.replaceChildren(...D.map((r) => h('section', {}, h('h3', {}, icon('folder', 15), h('span', { text: r.name }), h('small', { class: 'ellipsis', text: `${r.top} · đang ở ${r.branch || 'HEAD'}` })),
      ...[...r.list].sort((x, y) => (y.junk - x.junk) || y.t - x.t).map((w) => dong(r, w)),
      r.gone.length ? h('details', { class: 'wt-gone' }, h('summary', { text: `Đã dọn ${r.gone.length} cái, khôi phục được` }), r.gone.map((g) => h('div', { class: 'wt-row' }, h('div', { class: 'wt-t' }, h('div', { class: 'wt-n' }, h('b', { class: 'ellipsis', text: g.branch || g.head.slice(0, 9) }), h('span', { class: 'wt-p ellipsis', text: g.path, title: g.path })), g.dirty ? h('div', { class: 'wt-m', text: `Có giữ ${g.dirty} tệp chưa commit` }) : null), h('span', { class: 'wt-time', text: relTime(g.t, true) }),
        h('span', { class: 'wt-a' }, h('button', { class: 'btn sm', text: 'Khôi phục', onclick: async (e) => { e.target.disabled = true; const x = await more('wtRestore', { top: r.top, id: g.id }); toast(x.ok ? 'Đã khôi phục ' + x.path : x.error, !x.ok); load(); } }), h('button', { class: 'icon-btn sm', title: 'Bỏ hẳn bản lưu này', html: svg('x', 14), onclick: async () => { if (!(await hoi('Bỏ bản lưu?', 'Sau khi bỏ thì không khôi phục được worktree này từ đây nữa.', 'Bỏ bản lưu', true))) return; await more('wtForget', { top: r.top, id: g.id }); load(); } }))))) : null)));
    b.scrollTop = cuon; tong();
  }
  // hộp hỏi thay chỗ hộp đang mở, xong thì mở lại đúng chỗ cũ
  async function hoi(...a) { const r = await confirmDialog(...a); mo(true); return r; }
  async function xoa(ds, force) {
    const hard = W.el.querySelector('.wt-hard').checked, br = W.el.querySelector('.wt-br').checked; let ok = 0; const loi = [];
    for (const { r, w } of ds) { const e = W.el.querySelector(`[data-wt="${CSS.escape(key(r, w))}"]`); if (e) e.classList.add('dang'); const x = await more('wtRemove', { top: r.top, path: w.path, busy: busy(), force, hard, dropBranch: br }); if (x.ok) { ok++; if (e) e.classList.add('di'); } else { loi.push(`${w.branch || w.name}: ${x.error}`); if (e) e.classList.remove('dang'); } }
    toast(loi.length ? `Đã dọn ${ok}, còn ${loi.length} cái chưa được.\n${loi.slice(0, 3).join('\n')}` : `Đã dọn ${ok} worktree. Cần lại thì bấm Khôi phục ở cuối danh sách.`, !!loi.length); await load();
  }
  async function ep(r, w) { const mat = [...w.keep, w.ignored.length ? `${w.ignored.length} tệp git bỏ qua sẽ không được lưu lại (${w.ignored.slice(0, 3).join(', ')})` : ''].filter(Boolean).join('. '); if (await hoi(`Dọn ${w.branch || w.name}?`, `Worktree này chưa phải rác: ${mat}. App chụp lại phần chưa commit trước khi dọn, khôi phục được từ danh sách "Đã dọn".`, 'Vẫn dọn', true)) xoa([{ r, w }], true); }

  function mo(giu) {
    const tuy = (cls, t, tip, on) => { const i = h('input', { type: 'checkbox', class: cls }); i.checked = !!on; return h('label', { class: 'wt-tuy', title: tip }, i, t); };
    const cu = W.el; W.el = h('div', { class: 'wt' }, h('p', { class: 'wt-sub' }), h('div', { class: 'wt-ds' }),
      h('div', { class: 'wt-opt' }, tuy('wt-br', 'Xoá luôn nhánh local đã gộp', 'Nhánh đã nằm trong nhánh chung nên không mất gì; khôi phục sẽ tạo lại nhánh', cu && cu.querySelector('.wt-br').checked), tuy('wt-hard', 'Xoá hẳn thay vì vào Thùng rác', 'Giải phóng ổ đĩa ngay. Phần git theo dõi vẫn khôi phục được, tệp git bỏ qua thì không', cu && cu.querySelector('.wt-hard').checked)));
    let m; const dongLai = () => m.close(); CG.closeModalNow = () => { W.luot++; dongLai(); };
    const fetch = h('button', { class: 'btn', text: 'Cập nhật từ remote', title: 'git fetch từng repo để biết nhánh nào vừa được gộp', onclick: async () => { fetch.disabled = true; fetch.textContent = 'Đang cập nhật…'; for (const r of W.data || []) await api.gitAct(r.top, 'fetch').catch(() => {}); fetch.disabled = false; fetch.textContent = 'Cập nhật từ remote'; load(); } });
    m = CG.modal('Worktree', W.el, [fetch, h('span', { class: 'spacer' }), h('button', { class: 'btn', text: 'Đóng', onclick: () => CG.closeModalNow() }), h('button', { class: 'btn primary wt-don', text: 'Dọn worktree đã chọn', onclick: () => xoa(rac(), false) })], { cls: 'wt-modal' });
    W.el = m.box; if (giu && W.data) draw(); else load();
  }
  CG.worktree = { open: () => mo(false), _W: W };
})();
