'use strict';
// Các màn phụ của một session trên điện thoại: context, hỏi nhanh, xem trang Claude đang thao tác, duyệt thư mục, mở session mới từ bản tóm tắt.
window.CGThem = (X) => {
  // X: { h, I, api, toast, fail, sheet, closeSheet, go, md, KI, VW, grow, lop, sid(), cur(), chay(), compact(), chen(text), H() }
  const { h, I, api, toast, fail, sheet, closeSheet, go, md, KI, VW, grow, lop } = X;
  const gio = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const xoay = (t) => h('div', { class: 'st' }, h('span', { class: 'spin' }), t);

  // ---------- context ----------
  function context() {
    const c = X.cur(), v = c.cx || 0, ban = X.chay();
    sheet('Context', [h('div', { class: 'to1' }, KI.dongHo(v, 132)), h('p', { class: 'mut', style: 'text-align:center;margin:12px auto 18px;max-width:36ch', text: v >= 85 ? 'Gần đầy. Nén lại hoặc sang session mới kẻo Claude quên phần đầu.' : v >= 60 ? 'Đã dùng quá nửa. Claude vẫn nhớ hết, nhưng mỗi tin tốn giới hạn hơn.' : 'Còn rộng. Claude đang nhớ toàn bộ cuộc trò chuyện này.' }),
      h('div', { class: 'list' }, h('button', { class: 'it', disabled: ban, onclick: () => { closeSheet(); X.compact(); } }, h('span', { class: 'ft' }, I('pack', 20)), h('span', { class: 'b' }, h('span', { class: 't', text: 'Nén context' }), h('span', { class: 'm', text: 'Ở lại session này, phần cũ gộp thành bản tóm tắt' }))), h('button', { class: 'it', disabled: ban, onclick: () => tomTat() }, h('span', { class: 'ft' }, I('moi', 20)), h('span', { class: 'b' }, h('span', { class: 't', text: 'Mở session mới từ bản tóm tắt' }), h('span', { class: 'm', text: 'Bạn xem và sửa bản tóm tắt trước khi mở' })))), ban ? h('p', { class: 'mut', style: 'margin-top:10px', text: 'Claude đang chạy, xong lượt này mới làm được.' }) : null]);
  }

  // ---------- hỏi nhanh: bản rẽ nhánh chỉ đọc, session chính không bị thêm gì ----------
  function hoi() {
    const sid = X.sid(), ds = h('div', { class: 'hn' }), ta = h('textarea', { class: 'fld', rows: 1, placeholder: 'Hỏi về việc đang làm', 'aria-label': 'Câu hỏi' }), ok = h('button', { class: 'snd send', 'aria-label': 'Hỏi' }, I('send', 21, 2.3)), xoa = h('button', { class: 'btn t', text: 'Xoá cuộc hỏi này', style: 'display:none' }), o = h('div', {}, ds, h('div', { class: 'hno' }, ta, ok), xoa); let hen = 0, cu = '', mo = true;
    const goi = h('div', { class: 'dirs' }, ['Đang làm tới đâu rồi?', 'Vì sao chọn cách này?', 'Còn gì chưa làm?', 'Tôi cần kiểm tra gì?'].map((t) => h('button', { class: 'chip suggestion', text: t, onclick: () => { ta.value = t; gui(); } })));
    const ve = (r) => {
      const k = JSON.stringify(r); if (k === cu) return; cu = k; const cuoi = ds.scrollHeight - ds.scrollTop - ds.clientHeight < 60; ok.disabled = !!r.busy; xoa.style.display = r.qa.length && !r.busy ? '' : 'none';
      ds.replaceChildren(...(r.qa.length ? r.qa.flatMap((x, i) => { const a = h('div', { class: 'a md' }), het = i === r.qa.length - 1; if (x.a) md(a, x.a); return [h('div', { class: 'u', text: x.q }), x.a ? a : het && r.busy ? null : h('p', { class: 'mut', text: r.err || 'Không có câu trả lời.' }), het && r.busy ? xoay(r.act || 'Đang trả lời') : null]; }).filter(Boolean) : [h('p', { class: 'mut', text: 'Một Claude khác đọc cuộc trò chuyện này rồi trả lời bạn. Việc đang chạy không bị chen ngang, câu hỏi cũng không lưu vào session.' }), goi])); if (cuoi) ds.scrollTop = ds.scrollHeight;
    };
    const lay = async () => { clearTimeout(hen); if (!mo) return; let r = null; try { r = await api('btw?sid=' + sid); if (mo) ve(r); } catch {} if (mo) hen = setTimeout(lay, r && r.busy ? 1200 : 5000); };
    const gui = async () => { const q = ta.value.trim(); if (!q) return ta.focus(); if (ok.disabled) return; ok.disabled = true; ta.value = ''; grow(ta); try { ve(await api('btw', { sid, q })); clearTimeout(hen); hen = setTimeout(lay, 900); } catch (e) { ta.value = q; ok.disabled = false; fail(e); } };
    ta.oninput = () => grow(ta); ok.onclick = gui; xoa.onclick = async () => { try { await api('btw', { sid, act: 'bo' }); cu = ''; lay(); } catch (e) { fail(e); } };
    ds.append(xoay('Đang mở')); sheet('Hỏi nhanh', o, () => { mo = false; clearTimeout(hen); }); lay();
  }

  // ---------- trang Claude đang tự thao tác ----------
  function trang() {
    const sid = X.sid(), hinh = h('img', { alt: 'Trang Claude đang mở' }), khung = h('div', { class: 'tr-h' }, xoay('Đang lấy hình')), ten = h('b', { class: 'el', text: 'Trình duyệt của Claude' }), url = h('small', { class: 'el' }), nk = h('div', { class: 'tr-l' }), nut = h('button', { class: 'btn d', style: 'display:none' }); let mo = true, hen = 0, t = '', dung = false, to = false, cuNk = '';
    hinh.onclick = () => { to = !to; khung.classList.toggle('to', to); };
    const lay = async () => {
      clearTimeout(hen); if (!mo) return; if (document.hidden) { hen = setTimeout(lay, 2000); return; }
      try {
        const r = await api(`pv?sid=${sid}&t=${t}`); if (!mo) return; if (r.none) { khung.replaceChildren(h('div', { class: 'empty' }, I('mat', 34, 1.4), h('b', { text: 'Claude chưa mở trang nào' }), 'Khi Claude tự mở trang để kiểm tra, hình sẽ hiện ở đây.')); nut.style.display = 'none'; } else {
          t = String(r.t); if (r.d) { hinh.src = 'data:image/jpeg;base64,' + r.d; if (!hinh.isConnected) khung.replaceChildren(hinh); } ten.textContent = r.title || 'Trình duyệt của Claude'; url.textContent = r.done ? 'Đã đóng, đây là hình cuối' : r.url || ''; dung = r.halted; nut.style.display = r.done ? 'none' : ''; nut.textContent = dung ? 'Cho Claude thao tác tiếp' : 'Dừng thao tác'; nut.className = 'btn ' + (dung ? 'p primary' : 'd');
          const k = JSON.stringify(r.log); if (k !== cuNk) { const moi = cuNk !== ''; cuNk = k; nk.replaceChildren(...[...r.log].reverse().map((x) => h('div', { class: 'dt' }, h('small', { text: gio(x.t) }), h('p', { text: x.x })))); if (!r.log.length) nk.append(h('p', { class: 'mut', text: 'Chưa có thao tác nào.' })); if (moi && nk.firstElementChild) KI.vaoHang([nk.firstElementChild]); }
        }
      } catch (e) { if (!hinh.isConnected) khung.replaceChildren(h('p', { class: 'mut', text: e.message })); } if (mo) hen = setTimeout(lay, 1500);
    };
    nut.onclick = async () => { nut.disabled = true; try { await api('pvhalt', { sid, on: !dung }); toast(dung ? 'Claude thao tác tiếp' : 'Đã dừng, Claude không bấm gì nữa'); lay(); } catch (e) { fail(e); } finally { nut.disabled = false; } };
    let tat = null; const el = h('div', { class: 'vw tr1' }, h('header', { class: 'bar' }, h('button', { class: 'ib', 'aria-label': 'Đóng', onclick: () => tat && tat() }, I('back', 25)), h('div', { class: 'ttl' }, ten, url)), khung, h('div', { class: 'tr-n' }, h('div', { class: 'sec grp-head', text: 'Claude vừa làm' }), nk), h('div', { class: 'ft2' }, nut)); tat = lop(el, () => { mo = false; clearTimeout(hen); }); lay();
  }

  // ---------- duyệt thư mục dự án ----------
  function thuMuc(gan) {
    const sid = X.sid(), box = h('div', { class: 'tmuc' }), nho = 'at.' + sid; let at = thuMuc[nho] || [], luot = 0;
    const rel = (n) => [...at, n].join('/'), chen = (p) => { closeSheet(); X.chen(p); };
    const di = async (m, d) => {
      const my = ++luot, cho = setTimeout(() => { if (my === luot) box.replaceChildren(xoay('Đang mở')); }, 180); let r; try { r = await api(`ls?sid=${sid}&p=${encodeURIComponent(m.join('/'))}`); } catch (e) { clearTimeout(cho); if (my !== luot) return; if (m.length) { fail(e); return di([], -1); } return box.replaceChildren(h('p', { class: 'mut', text: e.message })); }
      clearTimeout(cho); if (my !== luot || !box.isConnected) return; at = thuMuc[nho] = r.at;
      const vet = h('div', { class: 'dirs vetd' }, [r.root, ...at].map((n, i, A) => h('button', { class: 'chip suggestion' + (i === A.length - 1 ? ' on' : ''), text: n, onclick: () => i < A.length - 1 && di(at.slice(0, i), -1) }))), ds = h('div', { class: 'list' },
        r.dirs.map((n) => h('button', { class: 'it', onclick: () => di([...at, n], 1) }, h('span', { class: 'ft tdir' }, I('folder', 20)), h('span', { class: 'b' }, h('span', { class: 't', text: n })), I('right', 16))), r.files.map((f) => VW.row(f, gan ? () => chen(rel(f.n)) : null)));
      box.replaceChildren(vet, r.dirs.length + r.files.length ? ds : h('div', { class: 'empty', text: 'Thư mục trống' }), ...(r.more ? [h('p', { class: 'mut', style: 'margin-top:10px', text: `Còn ${r.more} mục nữa không hiện hết ở đây.` })] : []), ...(gan && at.length ? [h('button', { class: 'btn w', style: 'margin-top:12px', text: `Nhắc tới cả thư mục ${at[at.length - 1]}`, onclick: () => chen(at.join('/') + '/') })] : []));
      vet.scrollLeft = 1e4; KI.hang(ds, d, '.it', 14);
    };
    box.append(xoay('Đang mở')); sheet(gan ? 'Nhắc tới tệp nào?' : 'Thư mục dự án', box); di(at, 1);
  }

  // ---------- mở session mới từ bản tóm tắt ----------
  function tomTat() {
    const sid = X.sid(), box = h('div', {}); let mo = true, hen = 0; const st = xoay('Claude đang đọc lại cuộc trò chuyện'), xem = h('div', { class: 'a md doc-s' });
    const loi = (m) => box.replaceChildren(h('p', { class: 'mut', style: 'margin-bottom:14px', text: m }), h('button', { class: 'btn p primary w', text: 'Viết lại', onclick: () => viet() }));
    const sua = (t) => { const ta = h('textarea', { class: 'fld', rows: 11, 'aria-label': 'Bản tóm tắt' }), vi = h('textarea', { class: 'fld', rows: 2, placeholder: 'Việc tiếp theo (để trống: làm tiếp theo bản tóm tắt)', 'aria-label': 'Việc tiếp theo', style: 'margin-top:9px' }), ok = h('button', { class: 'btn p primary', text: 'Mở session mới' }); ta.value = t; ok.onclick = async () => { ok.disabled = true; try { const r = await api('brief', { sid, act: 'mo', text: ta.value, viec: vi.value }); mo = false; closeSheet(); go('#/s/' + r.sid); toast('Đã mở session mới'); } catch (e) { ok.disabled = false; fail(e); } }; box.replaceChildren(h('p', { class: 'mut', style: 'margin-bottom:10px', text: 'Sửa được trước khi mở. Session cũ vẫn còn nguyên.' }), ta, vi, h('div', { class: 'btns', style: 'margin-top:14px' }, h('button', { class: 'btn', text: 'Viết lại', onclick: () => viet() }), ok)); };
    const lay = async () => { clearTimeout(hen); if (!mo) return; try { const r = await api('brief?sid=' + sid); if (!mo) return; if (r.none) return loi('Bản tóm tắt không còn trên máy tính.'); if (!r.busy) return r.err || !r.text ? loi(r.err || 'Chưa viết được bản tóm tắt.') : sua(r.text); st.lastChild.textContent = r.text ? `Đang viết, ${r.s} giây` : `Claude đang đọc lại cuộc trò chuyện, ${r.s} giây`; if (r.text) { md(xem, r.text); xem.scrollTop = xem.scrollHeight; } } catch {} hen = setTimeout(lay, 1000); };
    const viet = async () => { xem.replaceChildren(); box.replaceChildren(st, xem); try { await api('brief', { sid, act: 'viet' }); lay(); } catch (e) { if (mo) loi(e.message); } };
    sheet('Mở session mới từ bản tóm tắt', box, () => { mo = false; clearTimeout(hen); }); box.append(xoay('Đang mở')); api('brief?sid=' + sid).then((r) => { if (!mo) return; if (r.none) viet(); else if (!r.busy && r.text && !r.err) sua(r.text); else { box.replaceChildren(st, xem); lay(); } }).catch((e) => mo && loi(e.message));
  }
  return { context, hoi, trang, thuMuc, tomTat };
};
