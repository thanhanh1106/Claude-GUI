'use strict';
// Mở session mới từ bản tóm tắt: một bản rẽ nhánh của session cũ viết bản bàn giao, bạn sửa lại, rồi session mới bắt đầu với bản đó.
// Session cũ không bị thêm gì. Bản rẽ nhánh dùng chung cơ chế với Side question (ẩn khỏi danh sách).
(() => {
  const CG = window.CG, api = window.api; if (!CG) return;
  const { h, toast } = CG, S = () => CG.S;
  const DE = `Viết bản bàn giao để một session MỚI làm tiếp việc này. Session mới không đọc được cuộc trò chuyện, chỉ có bản này và mã nguồn. Viết bằng ngôn ngữ người dùng đang dùng, bỏ mục nào không có gì để viết, không kể lại quá trình, không mở đầu hay kết luận:
## Mục tiêu
## Đã chốt với người dùng
(quyết định, yêu cầu, điều cấm; giữ nguyên văn chỗ quan trọng)
## Đã làm
(tệp nào, đổi gì, đã kiểm bằng cách nào)
## Đang dở và bước kế tiếp
(cụ thể tới tệp, hàm, lệnh)
## Đã thử mà không được, dễ sai
## Tệp cần đọc trước
Chỉ trả lời bằng bản bàn giao, không gọi công cụ, không làm tiếp việc.`;
  const B = { conv: null, hen: 0 };
  function bo() { clearInterval(B.hen); const c = B.conv; B.conv = null; if (!c) return; c.root.remove(); S().convs.delete(c.key); don(c); }
  // tệp của bản rẽ nhánh hết việc thì ẩn khỏi danh sách rồi cho vào Thùng rác; chỉ xoá đúng tệp do lần viết này tạo ra
  async function don(c) {
    const sid = c.sid; await Promise.resolve(api.stop(c.key)).catch(() => {}); if (!sid || sid === c.btwParent || (c.briefCu && c.briefCu.has(sid))) return;
    if (CG.btw) CG.btw.remember(sid); setTimeout(() => api.deleteSession(sid).catch(() => {}), 1500);
  }
  const chu = (c) => { const m = [...c.root.querySelectorAll('.md')].filter((e) => e.closest('.turn') && !e.closest('.thinking')); return m.map((e) => e.dataset.raw || e.textContent).join('\n\n').trim(); };

  async function open(sid) {
    const p = sid ? await CG.app.convFor(sid) : S().active;
    if (!p || !p.sid || p.rs || p.child || (!p.started && !p.persisted)) return toast('Session này chưa có hội thoại để tóm tắt.', true);
    if (p.busy) return toast('Đợi Claude làm xong lượt này đã, rồi tóm tắt mới đủ.', true);
    const kieu = h('select', { class: 'st-select' }, h('option', { value: '', text: 'Model của session này' }), h('option', { value: 'sonnet', text: 'Sonnet' }), h('option', { value: 'haiku', text: 'Haiku' })); if ((p.ctx || 0) > 190000) kieu.lastChild.disabled = true;
    const ta = h('textarea', { class: 'br-ta', spellcheck: 'false', placeholder: 'Bản tóm tắt sẽ hiện ở đây, sửa được trước khi dùng.' }), sau = h('textarea', { class: 'br-sau', rows: 2, spellcheck: 'false', placeholder: 'Việc muốn làm tiếp ở session mới (có thể để trống)' }), tt = h('span', { class: 'br-tt' });
    const viet = h('button', { class: 'btn', text: 'Viết tóm tắt' }), mo = h('button', { class: 'btn primary', text: 'Mở session mới', disabled: true }); let m;
    const dong = () => { bo(); m.close(); };
    viet.onclick = async () => {
      if (B.conv) { bo(); viet.textContent = 'Viết lại'; tt.textContent = 'Đã dừng.'; mo.disabled = !ta.value.trim(); return; }
      ta.value = ''; mo.disabled = true; viet.textContent = 'Dừng'; const t0 = Date.now();
      const c = await CG.app.createConv({ cwd: p.cwd, model: kieu.value || p.model, effort: 'low', mode: 'default', title: 'Tóm tắt' });
      c.btw = true; c.btwParent = p.sid; c.briefCu = new Set((S().all || []).map((x) => x.id)); c.addDirs = p.addDirs || []; c.spawnOpts = { forkFrom: p.sid, tools: ['Read'], appendPrompt: 'You are writing a handoff note for a fresh session. Answer with the note only. Do not use tools, do not modify files, do not continue the task.', lean: true };
      B.conv = c; CG.app.placeConvs(); try { await c.send(DE, DE); } catch (e) { bo(); tt.textContent = 'Không chạy được: ' + e.message; viet.textContent = 'Thử lại'; return; }
      B.hen = setInterval(() => {
        if (!ta.isConnected) return bo(); if (B.conv !== c) return; const s = Math.round((Date.now() - t0) / 1000), v = chu(c); if (v && document.activeElement !== ta) { ta.value = v; ta.scrollTop = ta.scrollHeight; }
        if (c.busy || !c.lastEnd) { tt.textContent = `${v ? 'Đang viết' : 'Đang đọc lại session'}… ${s} giây`; return; }
        const loi = c.lastEnd.kind !== 'done'; ta.value = v; ta.scrollTop = 0; tt.textContent = loi ? 'Không viết được bản tóm tắt.' : `Xong sau ${s} giây${c.cost ? `, khoảng $${c.cost.toFixed(2)}` : ''}. Đọc lại rồi sửa chỗ thiếu.`; bo(); viet.textContent = 'Viết lại'; mo.disabled = !v;
      }, 400);
    };
    ta.oninput = () => { mo.disabled = !ta.value.trim() || !!B.conv; };
    mo.onclick = async () => {
      const tom = ta.value.trim(), viec = sau.value.trim(), ten = p.title || 'session cũ'; let f = ''; try { const r = await api.sessionFile(p.sid, p.cwd); f = typeof r === 'string' ? r : (r && r.file) || ''; } catch {}
      dong(); await CG.app.newSession(p.cwd); const c = S().active; if (!c || c.count) return;
      Object.assign(c, { model: p.model, effort: p.effort }); if (p.mode && p.mode !== 'plan') c.mode = p.mode;
      CG.app.addAttachment({ kind: 'ctx', name: 'Tóm tắt: ' + ten, text: `Bản bàn giao từ session trước (“${ten}”):\n\n${tom}${f ? `\n\nBản ghi đầy đủ của session trước, chỉ mở khi bản bàn giao thiếu chi tiết: ${f}` : ''}` });
      const i = document.getElementById('input'); i.value = viec || 'Làm tiếp theo bản bàn giao.'; i.dispatchEvent(new Event('input')); CG.app.updateComposer(); toast('Session mới đã sẵn sàng. Xem lại lời nhắn rồi bấm Gửi.');
    };
    m = CG.modal('Mở session mới từ bản tóm tắt', h('div', { class: 'br' }, h('p', { class: 'modal-text', text: `Claude đọc lại “${p.title || 'session này'}”${p.ctx ? ` (${Math.round(p.ctx / 1000)}k token)` : ''} và viết bản bàn giao. Session cũ giữ nguyên.` }), h('div', { class: 'br-r' }, kieu, viet, tt), ta, sau), [h('button', { class: 'btn', text: 'Đóng', onclick: dong }), mo], { cls: 'br-modal' });
    viet.focus();
  }
  // ---------- làm từ điện thoại: cùng cách viết, nhưng không mở hộp thoại ở máy này ----------
  const XA = new Map(); // sid session cũ → { c, t0, text, done, err }
  function xaBo(sid) { const x = XA.get(sid); if (!x) return; XA.delete(sid); if (x.c) { x.c.root.remove(); S().convs.delete(x.c.key); don(x.c); } }
  setInterval(() => { for (const [k, x] of XA) if (Date.now() - x.t0 > 30 * 60e3) xaBo(k); }, 60e3);
  async function xaViet(p) {
    if (!p || !p.sid || p.rs || p.child || (!p.started && !p.persisted)) return { ok: false, error: 'Session này chưa có hội thoại để tóm tắt' }; if (p.busy) return { ok: false, error: 'Đợi Claude làm xong lượt này đã' };
    xaBo(p.sid); const c = await CG.app.createConv({ cwd: p.cwd, model: p.model, effort: 'low', mode: 'default', title: 'Tóm tắt' });
    c.btw = true; c.btwParent = p.sid; c.briefCu = new Set((S().all || []).map((x) => x.id)); c.addDirs = p.addDirs || []; c.spawnOpts = { forkFrom: p.sid, tools: ['Read'], appendPrompt: 'You are writing a handoff note for a fresh session. Answer with the note only. Do not use tools, do not modify files, do not continue the task.', lean: true };
    XA.set(p.sid, { c, t0: Date.now(), text: '' }); CG.app.placeConvs(); try { await c.send(DE, DE); } catch (e) { xaBo(p.sid); return { ok: false, error: 'Không chạy được: ' + e.message }; }
    return { ok: true, ...xaXem(p.sid) };
  }
  function xaXem(sid) {
    const x = XA.get(sid); if (!x) return { none: 1 };
    if (x.c) { x.text = chu(x.c) || x.text; if (!x.c.busy && x.c.lastEnd) { x.done = 1; x.s = Math.round((Date.now() - x.t0) / 1000); if (x.c.lastEnd.kind !== 'done') x.err = 'Không viết được bản tóm tắt'; const c = x.c; x.c = null; c.root.remove(); S().convs.delete(c.key); don(c); } }
    return { busy: !x.done, s: x.s || Math.round((Date.now() - x.t0) / 1000), text: x.text, err: x.err || '' };
  }
  // mở session mới cùng thư mục, model, effort rồi gửi luôn bản bàn giao
  async function xaMo(p, tom, viec, mode) {
    tom = String(tom || '').trim().slice(0, 60000); viec = String(viec || '').trim().slice(0, 20000); if (!tom) return { ok: false, error: 'Bản tóm tắt đang trống' }; const ten = p.title || 'session cũ'; let f = ''; try { const r = await api.sessionFile(p.sid, p.cwd); f = typeof r === 'string' ? r : (r && r.file) || ''; } catch {}
    const c = await CG.app.createConv({ cwd: p.cwd, model: p.model, effort: p.effort, mode }), loi = viec || 'Làm tiếp theo bản bàn giao.'; xaBo(p.sid);
    await c.send(`Bản bàn giao từ session trước (“${ten}”):\n\n${tom}${f ? `\n\nBản ghi đầy đủ của session trước, chỉ mở khi bản bàn giao thiếu chi tiết: ${f}` : ''}\n\n${loi}`, `📎 Bản bàn giao từ “${ten}”\n\n${loi}`); return { ok: true, sid: c.sid };
  }
  CG.brief = { open, xa: { viet: xaViet, xem: xaXem, mo: xaMo, bo: xaBo } };
})();
