'use strict';
// Quay lại một tin nhắn cũ: nút ↶ trên tin của bạn → khôi phục tệp về trước tin đó và / hoặc tách hội thoại từ đó để đi hướng khác.
// Hội thoại luôn tách sang session mới (session cũ còn nguyên); tệp được sao lưu trước nên hoàn tác được.
(() => {
  const api = window.api;
  const CG = window.CG;
  const { h, icon, toast, modal, basename } = CG;
  const S = () => CG.S;
  const A = () => CG.app;

  const can = (c) => c && !c.rs && !c.child && !c.nb && !c.btw;
  // nút trên bong bóng tin nhắn (app.js renderUser gọi)
  function button(conv, el, text, images) {
    if (!can(conv)) return null;
    return h('button', { class: 'icon-btn sm rw-btn', title: 'Quay lại trước tin này…', html: CG.svg('undo', 14), onclick: () => open(conv, el, text, images) });
  }
  const shortText = (t) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > 160 ? t.slice(0, 160) + '…' : t; };

  async function open(conv, el, text, images) {
    const uuid = el.dataset.uuid;
    if (!uuid) return toast('Tin này chưa có mã để quay lại — đóng rồi mở lại session là được.', true);
    if (conv.managed && conv.working) return toast('Session này đang do Autopilot chạy — dừng Plan trước.', true);
    if (conv.working) return toast('Claude đang làm việc trong session này. Dừng lại (Esc) rồi quay lại sau.', true);
    const body = h('div', { class: 'rw' }, h('div', { class: 'rw-msg', text: shortText(text) || '(ảnh)' }), h('div', { class: 'rw-load' }, h('span', { class: 'spinner' }), ' Đang xem tệp nào sẽ đổi…'));
    const m = modal('Quay lại trước tin nhắn này', body, [h('button', { class: 'btn', text: 'Đóng', onclick: () => m.close() })], { cls: 'rw-modal' });
    let pt = null, fx = null, err = '';
    try {
      pt = await api.rwPoint(conv.sid, conv.cwd, uuid);
      await conv.ensureProc(true);
      const r = await conv.ask({ subtype: 'rewind_files', user_message_id: uuid, dry_run: true });
      fx = r && r.canRewind ? r : null;
      if (r && !r.canRewind) err = /No file checkpoint/i.test(r.error || '') ? 'Tin này không còn điểm lưu tệp. Điểm lưu chỉ có với tin gửi từ Claude GUI 2.1.0 trở đi, và mất khi session đã nén context rồi mở lại.' : r.error || '';
    } catch (e) { err = e.message; }
    if (!body.isConnected) return;
    const files = (fx && fx.filesChanged) || [];
    const canFork = !!pt && !pt.compacted && !pt.far;
    // subagent sửa tệp nào thì CLI không có điểm lưu của tệp đó
    const key = (p) => String(p).replace(/\//g, '\\').toLowerCase(), inFx = new Set(files.map(key));
    const subs = (pt && pt.subs) || [], subOnly = subs.filter((p) => !inFx.has(key(p))), subBoth = subs.filter((p) => inFx.has(key(p)));
    const canFiles = files.length > 0;
    const opts = [
      { k: 'both', on: canFork && canFiles, t: 'Khôi phục tệp và tách hội thoại', d: 'Tệp về như trước tin này; mở session mới dừng ngay trước tin này, tin cũ nằm sẵn trong ô nhập để sửa.' },
      { k: 'fork', on: canFork, t: 'Chỉ tách hội thoại', d: 'Tệp giữ như bây giờ. Mở session mới từ điểm này để thử hướng khác.' },
      { k: 'files', on: canFiles, t: 'Chỉ khôi phục tệp', d: 'Ở lại session này, chỉ trả các tệp về như trước tin này.' },
    ];
    let pick = (opts.find((o) => o.on) || {}).k;
    body.querySelector('.rw-load').remove();
    const list = h('div', { class: 'rw-opts' });
    const go = h('button', { class: 'btn primary', text: 'Quay lại', disabled: !pick });
    const draw = () => {
      list.innerHTML = '';
      for (const o of opts) list.append(h('button', { class: 'rw-opt' + (pick === o.k ? ' on' : ''), disabled: !o.on, 'aria-pressed': String(pick === o.k), onclick: () => { pick = o.k; draw(); } }, h('b', { text: o.t }), h('span', { text: o.d })));
      fileBox.classList.toggle('dim', pick === 'fork');
    };
    const fileBox = h('div', { class: 'rw-files' });
    const rows = (L) => { for (const f of L.slice(0, 8)) fileBox.append(h('div', { class: 'rw-f ellipsis', title: f }, icon('file', 12), ' ', CG.shortPath ? CG.shortPath(f, conv.cwd) : f)); if (L.length > 8) fileBox.append(h('div', { class: 'muted', text: `và ${L.length - 8} tệp nữa` })); };
    if (canFiles) {
      fileBox.append(h('div', { class: 'rw-h' }, `${files.length} tệp sẽ đổi `, h('span', { class: 'add', text: '+' + (fx.insertions || 0) }), ' ', h('span', { class: 'del', text: '−' + (fx.deletions || 0) })));
      rows(files);
      fileBox.append(h('div', { class: 'note', text: 'Chỉ gồm tệp Claude chính sửa bằng công cụ Edit / Write. Thay đổi do lệnh (git, build, script…) hay do subagent tạo ra không hoàn lại được. Phần bạn tự sửa trong các tệp trên cũng bị thay. App sao lưu trước, có nút Hoàn tác.' }));
      if (subBoth.length) fileBox.append(h('div', { class: 'note warn', text: `Subagent cũng đã sửa ${subBoth.map(basename).join(', ')}, nên tệp này có thể không về đúng như trước tin nhắn.` }));
    } else if (err || !subOnly.length) fileBox.append(h('div', { class: 'note', text: err || 'Từ tin này tới giờ Claude chưa sửa tệp nào bằng Edit / Write.' }));
    if (subOnly.length) { fileBox.append(h('div', { class: 'rw-h warn', text: `${subOnly.length} tệp do subagent sửa, không khôi phục được` })); rows(subOnly); }
    draw();
    body.append(list, fileBox);
    if (!canFork) body.append(h('div', { class: 'note', text: pt && pt.compacted ? 'Sau tin này context đã được nén nên không tách hội thoại từ đây được nữa.' : pt ? 'Không tìm được điểm ngay trước tin này nên không tách hội thoại được.' : 'Chưa thấy tin này trong tệp session nên chưa tách hội thoại được.' }));
    m.box.querySelector('.modal-actions').append(go);
    go.onclick = async () => {
      go.disabled = true;
      let undoId = '', list2 = files, left = [];
      const dry = async () => { const r = await conv.ask({ subtype: 'rewind_files', user_message_id: uuid, dry_run: true }); return (r && r.canRewind && r.filesChanged) || []; };
      try {
        if (conv.working) throw new Error('Claude vừa chạy tiếp trong session này. Dừng lại (Esc) rồi thử lại.'); // vd vừa nhắn từ điện thoại
        if (pick !== 'fork') {
          // hộp thoại có thể mở đã lâu: tính lại, danh sách khác lúc xem thì cho xem lại trước khi làm
          list2 = await dry();
          if ([...list2].sort().join('\n') !== [...files].sort().join('\n')) { m.close(); toast('Danh sách tệp vừa đổi, bạn xem lại rồi bấm lần nữa.'); return open(conv, el, text, images); }
          undoId = await api.rwBackup(list2);
          const r = await conv.ask({ subtype: 'rewind_files', user_message_id: uuid }, 120000);
          if (!r || !r.canRewind) throw new Error((r && r.error) || 'CLI không khôi phục được tệp.');
          left = await dry().catch(() => []); // CLI bỏ qua tệp chỉ đọc / đang khoá mà không báo → hỏi lại xem còn tệp nào chưa về
          await api.rwMark(undoId);
        }
        m.close();
        const target = pick === 'files' ? conv : await fork(conv, pt, uuid, text, images, pick === 'fork');
        if (pick !== 'fork') doneNote(target, list2, undoId, conv, left);
        if (pick === 'files') target.noteNext = `Người dùng vừa khôi phục các tệp sau về trạng thái trước một tin nhắn cũ, nội dung trên đĩa đã khác với những gì bạn nhớ. Đọc lại trước khi sửa:\n${list2.join('\n')}`;
      } catch (e) {
        go.disabled = false; toast('Không quay lại được: ' + e.message, true);
        // đã động tới tệp rồi mới hỏng → vẫn phải có đường quay về
        if (undoId) { m.close(); await api.rwMark(undoId).catch(() => {}); doneNote(conv, list2, undoId, conv, [], e.message); }
      }
    };
    if (pick) go.focus();
  }
  const names = (L) => L.slice(0, 4).map(basename).join(', ') + (L.length > 4 ? ` và ${L.length - 4} tệp nữa` : '');
  function doneNote(conv, files, undoId, old, left, fail) {
    const b = h('button', { class: 'btn xs', text: 'Hoàn tác' }), t = h('span', {}), ic = h('span', { class: 'rw-ic' });
    const el = h('div', { class: 'rw-done' }, ic, t, b);
    const show = (icn, text, warn) => { ic.innerHTML = CG.svg(icn, 14); t.replaceChildren(text); if (warn) t.append(h('div', { class: 'rw-warn', text: warn })); };
    const ok = files.length - left.length;
    if (fail) show('undo', 'Khôi phục tệp bị dừng giữa chừng: ' + fail, `Có thể một số tệp đã đổi (${names(files)}). Bấm Hoàn tác để trả lại như trước.`);
    else show('undo', left.length ? `Đã khôi phục ${ok}/${files.length} tệp` : `Đã khôi phục ${files.length} tệp: ${names(files)}`, left.length ? `Chưa khôi phục được: ${names(left)}. Tệp đang chỉ đọc, bị khoá hoặc là liên kết.` : '');
    let id = undoId, undone = false;
    b.onclick = async () => {
      b.disabled = true;
      try {
        let r = await api.rwUndo(id);
        if (r.changed) {
          if (!(await CG.confirmDialog(undone ? 'Khôi phục lại lần nữa?' : 'Hoàn tác việc khôi phục?', `Sau đó đã có thay đổi mới trong: ${names(r.changed)}. Làm tiếp thì các thay đổi mới này bị thay bằng bản cũ hơn (vẫn được sao lưu, bấm lại nút này là lấy lại được).`, 'Làm tiếp'))) { b.disabled = false; return; }
          r = await api.rwUndo(id, true);
        }
        id = r.back; undone = !undone;
        const bad = r.failed.length ? `Chưa trả lại được: ${r.failed.map((x) => `${basename(x.p)} (${x.why})`).join(', ')}.` : '';
        show(undone ? 'check' : 'undo', undone ? 'Đã hoàn tác, các tệp trở lại như trước khi khôi phục.' : 'Đã khôi phục lại các tệp.', bad);
        b.textContent = undone ? 'Khôi phục lại' : 'Hoàn tác'; b.disabled = false;
        for (const c of new Set([conv, old])) c.noteNext = `Người dùng vừa đổi nội dung các tệp sau trên đĩa (hoàn tác hoặc khôi phục). Đọc lại trước khi sửa:\n${files.join('\n')}`;
        if (CG.git && CG.git.refresh) try { CG.git.refresh(); } catch {}
      } catch (e) { b.disabled = false; toast('Không hoàn tác được: ' + e.message, true); }
    };
    conv.append(el);
    if (CG.git && CG.git.refresh) try { CG.git.refresh(); } catch {}
  }
  // session mới: hiện lịch sử tới ngay trước tin đã chọn; CLI chỉ thật sự rẽ khi gửi tin đầu tiên
  async function fork(old, pt, uuid, text, images, keepFiles) {
    const id = await api.uuid();
    const c = A().rawConv({ key: id, sid: id, cwd: old.cwd, title: ('↶ ' + String(old.title || '').replace(/^(↶ )+/, '')).slice(0, 100) });
    Object.assign(c, { model: old.model, effort: old.effort, mode: old.mode, agent: old.agent, addDirs: old.addDirs, allowedTools: old.allowedTools });
    if (pt.parent) {
      c.forkOnce = { forkFrom: old.sid, forkAt: pt.parent };
      const tail = await api.rwTail(old.sid, old.cwd, pt.offset);
      c.loadHistory(tail.entries, 40);
      if (tail.offset > 0) c.fetchOlder({ id: old.sid, cwd: old.cwd }, tail.offset);
      c.closeTurn();
    }
    c.append(h('div', { class: 'divider', text: `Tách từ “${shortText(old.title).slice(0, 60)}” — phần sau của session cũ vẫn còn ở session đó` }));
    if (keepFiles && pt.parent) c.noteNext = 'Hội thoại vừa được tách lại từ một điểm cũ, nhưng tệp trên đĩa giữ nguyên như hiện tại nên có thể đã khác với những gì bạn nhớ. Đọc lại tệp trước khi sửa.';
    A().activate(c);
    c.draft = null;
    const inp = document.getElementById('input');
    inp.value = text || '';
    inp.dispatchEvent(new Event('input'));
    for (const u of images || []) { const mm = /^data:([^;]+);base64,(.+)$/.exec(u); if (mm) A().addAttachment({ kind: 'image', mime: mm[1], data: mm[2], url: u, name: 'ảnh' }); }
    inp.focus();
    return c;
  }
  CG.rewind = { button, open };
})();
