'use strict';
// Gỡ xung đột khi gộp nhánh / rebase / cherry-pick: xem hai bên cạnh nhau, chọn từng chỗ, lưu là tự stage, xong thì hoàn tất lần gộp.
(() => {
  const CG = window.CG, api = window.api, K = window.CGConflict; if (!CG || !K) return;
  const { h, icon, svg, toast, confirmDialog, basename } = CG;
  const OP = { merge: 'gộp', rebase: 'rebase', 'cherry-pick': 'cherry-pick', revert: 'revert' };
  const goi = (top, op, ...args) => api.gitMore(op, { top, args }).catch((e) => ({ ok: false, error: e.message }));
  const F = { top: '', st: null, f: '', files: new Map(), xong: new Set(), el: null, done: null };
  const n2 = (c) => ({ DU: 'Bên này đã xoá, bên kia có sửa', UD: 'Bên này có sửa, bên kia đã xoá', AA: 'Hai bên cùng thêm tệp này', DD: 'Hai bên cùng xoá', AU: 'Chỉ bên này thêm', UA: 'Chỉ bên kia thêm' }[c] || '');

  // dải báo ở đầu tab "Thay đổi"
  function strip(st, refresh) {
    const c = st.status && st.status.cf; if (!c) return null;
    const viec = c.op ? `Đang ${OP[c.op]} dở: ${c.b} vào ${c.a}` : 'Có tệp đang xung đột';
    return h('div', { class: 'cf-strip' }, h('div', {}, h('b', { text: viec }), h('span', { text: c.files.length ? `${c.files.length} tệp đang xung đột.` : 'Không còn tệp nào xung đột, chỉ cần hoàn tất.' })),
      h('div', { class: 'cf-sb' }, h('button', { class: 'btn sm primary', text: c.files.length ? 'Gỡ xung đột' : 'Hoàn tất', onclick: () => (c.files.length ? open(st.top, refresh) : hoan(st.top, refresh)) }), c.op ? h('button', { class: 'btn sm', text: 'Huỷ lần gộp', onclick: () => huy(st.top, refresh) }) : null));
  }
  async function hoan(top, xong) { const r = await goi(top, 'cfDone'); if (!r.ok) toast(r.error, true); else if (r.more) { toast(`Bước kế tiếp còn ${r.more} tệp xung đột.`); if (F.el && F.el.isConnected) return nap(); } else { toast('Đã hoàn tất, không còn gì dở dang.'); if (F.close) F.close(); } if (xong) xong(); return r; }
  async function huy(top, xong) { const lai = F.el && F.el.isConnected; if (!(await confirmDialog('Huỷ lần gộp?', 'Repo quay về đúng lúc trước khi gộp. Những chỗ bạn vừa gỡ sẽ mất.', 'Huỷ lần gộp', true))) { if (lai) open(top, F.done); return; } const r = await goi(top, 'cfAbort'); toast(r.ok ? 'Đã quay về trước khi gộp.' : r.error, !r.ok); if (xong) xong(); }

  function open(top, done) {
    if (F.top !== top) Object.assign(F, { files: new Map(), xong: new Set(), f: '' }); Object.assign(F, { top, done });
    const el = h('div', { class: 'cf' }, h('div', { class: 'cf-l' }), h('div', { class: 'cf-r' })); let m;
    F.close = () => { m.close(); if (F.done) F.done(); };
    m = CG.modal('Gỡ xung đột', el, [h('button', { class: 'btn', text: 'Huỷ lần gộp', onclick: () => huy(top, done) }), h('button', { class: 'btn', text: 'Nhờ Claude gỡ', title: 'Soạn sẵn lời nhắn trong ô nhập, bạn xem rồi mới gửi', onclick: nho }), h('span', { class: 'spacer' }), h('button', { class: 'btn', text: 'Đóng', onclick: () => F.close() }), h('button', { class: 'btn primary cf-xong', text: 'Hoàn tất', onclick: () => hoan(top, done) })], { cls: 'cf-modal' });
    F.el = m.box; nap();
  }
  function nho() {
    const s = F.st; if (!s || !CG.app) return;
    F.close(); CG.app.insertText(`Repo ${F.top} đang ${OP[s.op] || 'gộp'} dở (${s.b} vào ${s.a}), còn xung đột ở:\n${s.files.map((f) => '- ' + f.path).join('\n')}\nĐọc cả hai phía và lịch sử của từng chỗ rồi gỡ sao cho giữ đúng ý của cả hai. Gỡ xong tệp nào thì git add tệp đó, đừng commit. Chỗ nào hai bên thật sự trái nhau thì hỏi tôi trước. Cuối cùng liệt kê từng chỗ đã chọn thế nào và vì sao.`);
  }
  async function nap() {
    const s = await goi(F.top, 'cfState'); if (!s.ok) return toast(s.error, true);
    const cu = F.st; F.st = s; if (cu && cu.step && s.step && cu.step.i !== s.step.i) { F.files.clear(); F.xong.clear(); }
    if (!s.files.some((f) => f.path === F.f)) F.f = (s.files[0] || {}).path || ''; await mo(F.f);
  }
  async function mo(f) {
    F.f = f; const c = f && F.st.files.find((x) => x.path === f);
    if (c && !F.files.has(f)) { const r = await goi(F.top, 'cfRead', f); const o = { code: c.code, ...r }; if (r.ok && r.text != null) { o.p = K.parse(r.text); o.ds = K.conflicts(o.p); o.sel = o.ds.map(() => null); } F.files.set(f, o); }
    ve();
  }
  const con = (o) => (o && o.sel ? o.sel.filter((x) => x == null).length : 0);
  function ve() {
    const s = F.st, L = F.el.querySelector('.cf-l'), R = F.el.querySelector('.cf-r'), tt = F.el.querySelector('h2'); if (tt) tt.textContent = s.op ? `Gỡ xung đột: ${OP[s.op]} ${s.b} vào ${s.a}${s.step && s.step.n ? ` (bước ${s.step.i}/${s.step.n})` : ''}` : 'Gỡ xung đột';
    F.el.querySelector('.cf-xong').disabled = !!s.files.length;
    L.replaceChildren(...s.files.map((f) => { const o = F.files.get(f.path); return h('button', { class: 'cf-f' + (f.path === F.f ? ' on' : ''), title: f.path, onclick: () => mo(f.path) }, h('b', { class: 'ellipsis', text: basename(f.path) }), h('span', { class: 'ellipsis', text: o && o.sel ? (con(o) ? `còn ${con(o)}/${o.sel.length} chỗ` : 'chọn đủ, chưa lưu') : f.path.replace(/\/?[^/]+$/, '') || 'gốc repo' })); }),
      ...[...F.xong].map((f) => h('div', { class: 'cf-f xong', title: f }, h('b', { class: 'ellipsis', text: basename(f) }), h('span', { text: 'đã gỡ' }))));
    if (!F.f) return R.replaceChildren(h('div', { class: 'cf-het' }, h('b', { text: 'Không còn tệp nào xung đột.' }), h('p', { text: s.op ? `Bấm Hoàn tất để kết thúc lần ${OP[s.op]}.` : 'Các tệp đã được stage.' })));
    const o = F.files.get(F.f), tenA = s.a || 'Bên này', tenB = s.b || 'Bên kia', cuon = R.querySelector('.cf-ds') ? R.querySelector('.cf-ds').scrollTop : 0;
    const lay = (side, t) => h('button', { class: 'btn sm', text: t, onclick: () => mot(async () => { const r = await goi(F.top, 'cfTake', F.f, side); if (!r.ok) return toast(r.error, true); await xongTep(); }) });
    if (!o || !o.p || !o.ds.length) return R.replaceChildren(h('div', { class: 'cf-head' }, h('b', { class: 'ellipsis', text: F.f })), h('div', { class: 'cf-het' }, h('b', { text: n2(o && o.code) || (o && o.enc ? 'Tệp không phải UTF-8 nên không sửa từng chỗ ở đây được.' : o && o.binary ? 'Tệp nhị phân: phải chọn nguyên một bên.' : 'Tệp không còn dấu xung đột.') }), h('p', { text: 'Chọn giữ nguyên bản của một bên, hoặc mở tệp ra sửa tay rồi bấm Đã sửa xong.' }), h('div', { class: 'cf-cb' }, lay('a', `Giữ bản ${tenA}`), lay('b', `Giữ bản ${tenB}`), o && o.text != null ? h('button', { class: 'btn sm primary', text: 'Đã sửa xong', onclick: luu }) : null)));
    const dat = (i, v) => { o.sel[i] = v; ve(); }, de = o.ds.map(K.easy), nd = de.filter((x, i) => x && o.sel[i] == null).length; let k = 0;
    const khoi = (ls) => h('pre', { class: 'cf-code', text: ls.length ? ls.join('\n') : ' ' });
    const ds = o.p.segs.map((g, gi) => {
      if (g.t === 'ok') { const l = g.lines, dau = gi ? l.slice(0, 3) : [], cuoi = gi < o.p.segs.length - 1 ? l.slice(-3) : []; if (l.length <= 8) return h('pre', { class: 'cf-ok', text: l.join('\n') }); return h('div', { class: 'cf-ok' }, dau.length ? h('pre', { text: dau.join('\n') }) : null, h('div', { class: 'cf-an', text: `${l.length - dau.length - cuoi.length} dòng giống nhau` }), cuoi.length ? h('pre', { text: cuoi.join('\n') }) : null); }
      const i = k++, v = o.sel[i], ben = (x, ten, ls) => h('div', { class: 'cf-ben ' + x + (v === x || v === 'ab' || v === 'ba' ? ' on' : v != null ? ' off' : '') }, h('div', { class: 'cf-ten' }, h('b', { class: 'ellipsis', text: ten }), h('button', { class: 'btn xs', text: ls.length ? 'Giữ bên này' : 'Bỏ đoạn này', onclick: () => dat(i, x) })), khoi(ls));
      const tay = v && typeof v === 'object';
      return h('div', { class: 'cf-c' + (v != null ? ' da' : ''), 'data-i': i }, h('div', { class: 'cf-ch' }, h('b', { text: `Chỗ ${i + 1}/${o.ds.length}` }), de[i] && v == null ? h('span', { text: de[i].why }) : null, h('span', { class: 'spacer' }), h('button', { class: 'btn xs' + (v === 'ab' ? ' on' : ''), text: 'Giữ cả hai', title: `${tenA} trước, ${tenB} sau`, onclick: () => dat(i, 'ab') }), h('button', { class: 'btn xs' + (v === 'ba' ? ' on' : ''), text: 'Cả hai, đảo thứ tự', onclick: () => dat(i, 'ba') }), h('button', { class: 'btn xs', text: 'Sửa tay', onclick: () => dat(i, { text: (tay ? v.text : (K.PICK[v] ? K.PICK[v](g) : [...g.a, ...g.b]).join('\n')) }) }), v != null ? h('button', { class: 'btn xs', text: 'Chọn lại', onclick: () => dat(i, null) }) : null),
        tay ? (() => { const t = h('textarea', { class: 'cf-tay', spellcheck: 'false', rows: Math.min(22, v.text.split('\n').length + 1) }); t.value = v.text; t.oninput = () => { v.text = t.value; }; return t; })() : h('div', { class: 'cf-hai' }, ben('a', tenA, g.a), ben('b', tenB, g.b)));
    });
    R.replaceChildren(h('div', { class: 'cf-head' }, h('b', { class: 'ellipsis', text: F.f, title: F.f }), h('span', { text: con(o) ? `còn ${con(o)}/${o.sel.length} chỗ` : 'đã chọn đủ' }), h('span', { class: 'spacer' }), nd ? h('button', { class: 'btn sm', text: `Tự gỡ ${nd} chỗ dễ`, title: 'Hai bên giống nhau, chỉ khác khoảng trắng, hoặc chỉ một bên có sửa', onclick: () => { de.forEach((x, i) => { if (x && o.sel[i] == null) o.sel[i] = x.pick; }); ve(); } }) : null,
      h('button', { class: 'btn sm', text: 'Mở tệp', onclick: () => { F.close(); CG.viewer.openFile(F.top.replace(/[\\/]+$/, '') + '\\' + F.f.replace(/\//g, '\\')); } }), h('button', { class: 'btn sm primary', text: 'Lưu tệp này', disabled: con(o) > 0, title: con(o) ? 'Chọn hết các chỗ rồi mới lưu được' : 'Ghi tệp và stage', onclick: luu })), h('div', { class: 'cf-ds' }, ds));
    R.querySelector('.cf-ds').scrollTop = cuon;
  }
  // mỗi lúc một việc: bấm hai lần liền thì lần sau bỏ qua, không ghi nhầm sang tệp kế tiếp
  async function mot(fn) { if (F.ban || !F.f) return; F.ban = true; F.el.classList.add('dang'); try { await fn(); } finally { F.ban = false; F.el.classList.remove('dang'); } }
  const luu = () => mot(luuTep);
  async function luuTep() {
    const o = F.files.get(F.f); let text = o.p && o.ds.length ? K.build(o.p, o.sel) : null, stamp = o.stamp;
    if (text == null) { const r = await goi(F.top, 'cfRead', F.f); if (!r.ok || r.text == null) return toast('Không đọc được tệp.', true); if (K.conflicts(K.parse(r.text)).length) { F.files.delete(F.f); return mo(F.f); } text = r.text; stamp = r.stamp; }
    const r = await goi(F.top, 'cfSave', F.f, text, stamp); if (r.ok) return xongTep(); toast(r.error, true); if (r.changed) { F.files.delete(F.f); mo(F.f); }
  }
  async function xongTep() { F.xong.add(F.f); F.files.delete(F.f); F.f = ''; await nap(); }
  // repo của session có đang gộp dở không (để tab "Session này" cũng báo); nhớ 4 giây
  const nhin = new Map();
  function peek(top, doi) {
    const o = nhin.get(top) || { t: 0, cf: null, dau: '' }; nhin.set(top, o);
    if (Date.now() - o.t > 4000) { o.t = Date.now(); goi(top, 'cfState').then((r) => { const cf = r.ok && (r.op || r.files.length) ? r : null, dau = cf ? JSON.stringify([cf.op, cf.files, cf.step]) : ''; o.cf = cf; if (dau !== o.dau) { o.dau = dau; doi(); } }); }
    return o.cf ? strip({ top, status: { cf: o.cf } }, () => { o.t = 0; doi(); }) : null;
  }
  CG.conflict = { strip, peek, open, _F: F };
})();
