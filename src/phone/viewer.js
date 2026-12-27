'use strict';
// Xem tệp trên điện thoại: demo HTML (tự nằm ngang, kể cả khi điện thoại khoá xoay), PDF, Markdown, ảnh, phim, code và các lần sửa.
// Demo chạy trong khung cách ly: không có cookie, không gọi được API của trang này (xem phone-files.js).
window.CGViewer = (X) => {
  // X: { h, I, api, toast, fail, sheet, closeSheet, md, send(text, imgs), busy() -> đang gửi dở tin khác (đã tự báo), sid(), $app }
  const { h, I, api, toast, fail, sheet, closeSheet, $app } = X;
  let V = null; // { el, f, kind, fit, frame, reload }
  const NAME = { html: 'Trang chạy được', pdf: 'PDF', md: 'Tài liệu', img: 'Ảnh', vid: 'Video', aud: 'Âm thanh', code: 'Code', bin: 'Tệp' }, ICON = { html: 'play', pdf: 'file', md: 'file', img: 'img', vid: 'play', aud: 'play', code: 'code', bin: 'file' };
  const size = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB');
  const dl = (f) => (f.add || f.del ? `+${f.add || 0} −${f.del || 0}` : '');
  const sub = (f) => (f.gone ? 'Đã xoá hoặc đổi chỗ' : (f.k === 'code' && dl(f)) || NAME[f.k] + (f.k === 'html' ? '' : ', ' + size(f.size || 0)));

  // ---------- thẻ tệp dưới câu trả lời ----------
  const page = () => h('span', { class: 'pg' }, h('i'), h('i'), h('i'), h('i'), h('i'), h('i'));
  function thumb(f) {
    if (f.k === 'img') { const im = h('img', { src: `/api/raw?sid=${X.sid()}&w=320&p=${encodeURIComponent(f.p)}`, alt: '', loading: 'lazy' }); im.onerror = () => im.replaceWith(I('img', 30, 1.5)); return h('span', { class: 'th' }, im); }
    if (f.k === 'html') return h('span', { class: 'th web' }, h('span', { class: 'wb' }, h('i'), h('i'), h('i')), h('span', { class: 'go' }, I('play', 16, 2.2)));
    if (f.k === 'pdf' || f.k === 'md') return h('span', { class: 'th' }, page());
    return h('span', { class: 'th' }, I(ICON[f.k] || 'file', 30, 1.5));
  }
  const card = (f) => h('button', { class: 'fc', onclick: () => open(f.p) }, thumb(f), h('span', { class: 'tx' }, h('b', { class: 'el', text: f.n }), h('small', { class: 'el', text: sub(f) })));
  const row = (f, on) => h('button', { class: 'it', disabled: !!f.gone && !on, onclick: () => { closeSheet(); on ? on(f) : open(f.p); } }, h('span', { class: 'ft' }, I(ICON[f.k] || 'file', 20)), h('span', { class: 'b' }, h('span', { class: 't', text: f.n }), h('span', { class: 'm' }, h('span', { class: 'el', text: [f.gone ? sub(f) : NAME[f.k], f.d].filter(Boolean).join(' · ') }))), dl(f) ? h('span', { class: 'tm', text: dl(f) }) : null, I('right', 17));

  // ---------- mở / đóng: nút Quay lại của điện thoại cũng đóng được ----------
  function drop() { if (!V) return; const v = V; V = null; v.el.remove(); if (v.off) v.off(); }
  // mở từ link trong một tài liệu thì đóng lại là về đúng tài liệu đó
  function close(all) { if (!V) return; if (all !== true && V.from) return open(V.from); const n = V.n0 ? Math.min(48, history.length - V.n0) : 0; drop(); unwind(n); }
  // demo bấm link #… tạo thêm mục lịch sử của riêng nó: lùi từng bước tới khi ra khỏi màn xem tệp, không lùi quá
  function unwind(n) { if (V || !(history.state && history.state.vw)) return; history.back(); if (n > 0) setTimeout(() => unwind(n - 1), 140); }
  addEventListener('popstate', (e) => { if (!V || (e.state && e.state.vw)) return; const b = V.from; drop(); if (b) open(b); });
  let n0 = 0; function mount(v) { drop(); V = v; if (!(history.state && history.state.vw)) { history.pushState({ vw: 1 }, ''); n0 = history.length; } v.n0 = n0; $app.append(v.el); }

  const act = (i, l, fn) => h('button', { class: 'ib', 'aria-label': l, title: l, onclick: fn }, I(i, 22));
  function save(f) { const a = h('a', { href: f.u + '?dl=1', download: f.n, style: 'display:none' }); $app.append(a); a.click(); setTimeout(() => a.remove(), 1000); toast('Đang lưu ' + f.n); }
  function approve(f) { if (X.busy()) return; close(true); X.send(`Duyệt ${f.n}, làm tiếp đi.`); }
  async function comment(f) {
    let snap = null; if (V && V.frame) snap = await ask(V.frame); // chụp trạng thái trang trước khi đóng
    const u = V && V.frame ? f.u : ''; close(true);
    const t = h('textarea', { class: 'fld', rows: 4, placeholder: f.k === 'html' ? 'Vd: nút mua to hơn, bỏ tab thứ ba' : 'Vd: phần cài đặt viết ngắn lại', 'aria-label': 'Góp ý' }), pic = h('div', { class: 'snap' }), ok = h('button', { class: 'btn p primary w', style: 'margin-top:14px', text: 'Gửi cho Claude' }); let img = null, wait = null;
    if (u) {
      const no = () => pic.replaceChildren(h('span', { class: 'mut', text: 'Không chụp được màn này, góp ý vẫn gửi bình thường.' }));
      if (!snap || !snap.html) no(); else {
        pic.append(h('span', { class: 'spin' }), h('span', { class: 'mut', text: 'Đang chụp màn bạn vừa xem' }));
        wait = api('shot', { u, html: snap.html, w: snap.w, h: snap.h }).then((r) => { img = { t: r.t, d: r.d }; pic.replaceChildren(h('img', { src: `data:${r.t};base64,${r.d}`, alt: 'Màn demo lúc bấm Góp ý' }), h('span', { class: 'mut', text: 'Gửi kèm ảnh này' }), h('button', { class: 'btn t', text: 'Bỏ ảnh', onclick: () => { img = null; pic.remove(); } })); }, no);
      }
    }
    ok.onclick = async () => { const x = t.value.trim(); if (!x) return t.focus(); ok.disabled = true; if (wait && pic.isConnected) { ok.textContent = 'Đang chụp màn…'; await wait; } ok.textContent = 'Gửi cho Claude'; if (X.busy()) { ok.disabled = false; return; } closeSheet(); X.send(`Góp ý về ${f.n}: ${x}`, img ? [img] : []); };
    sheet('Góp ý về ' + f.n, [t, pic, ok]); setTimeout(() => t.focus(), 260);
  }
  const ask = (fr) => new Promise((done) => { const id = Math.random().toString(36).slice(2), on = (e) => { if (e.source !== fr.contentWindow || !e.data || e.data.cg !== 'snap' || e.data.id !== id) return; end(e.data); }, end = (v) => { clearTimeout(tm); removeEventListener('message', on); done(v && typeof v.html === 'string' ? v : null); }, tm = setTimeout(() => end(null), 2500); addEventListener('message', on); try { fr.contentWindow.postMessage({ cg: 'snap', id }, '*'); } catch { end(null); } });

  // ---------- mở tệp ----------
  async function open(p, o = {}) {
    closeSheet(); const name = String(p).split(/[\\/]/).pop().replace(/:\d.*$/, '');
    const body = h('div', { class: 'body' }, h('div', { class: 'wait' }, h('span', { class: 'spin' }))), ttl = h('div', { class: 'ttl' }, h('b', { class: 'el', text: name }), h('small', { class: 'el', text: 'Đang mở' })), acts = h('span', { class: 'acts' });
    const el = h('div', { class: 'vw' + (o.y != null ? ' still' : '') }, h('header', { class: 'bar' }, h('button', { class: 'ib', 'aria-label': 'Đóng', onclick: () => close() }, I('x', 24)), ttl, acts), body), v = { el, kind: '', path: '', from: o.from || '' }; mount(v);
    const bad = (msg) => body.replaceChildren(h('div', { class: 'empty', style: 'padding-top:110px' }, I('file', 34, 1.4), h('b', { text: 'Chưa mở được' }), msg, h('div', { style: 'margin-top:16px' }, h('button', { class: 'btn', text: 'Thử lại', onclick: () => open(p, o) }))));
    let f; try { f = await api(`file?sid=${X.sid()}&p=${encodeURIComponent(p)}${o.run ? '&run=1' : ''}${o.src ? '&src=1' : ''}`); } catch (e) { if (V === v) { ttl.lastChild.textContent = ''; bad(e.message); } return; }
    if (V !== v) return; v.f = f; v.path = f.p; v.kind = f.k; v.reload = () => open(f.p, { ...o, from: v.from, y: body.scrollTop }); if (o.y) requestAnimationFrame(() => { body.scrollTop = o.y; });
    ttl.firstChild.textContent = f.n; ttl.lastChild.textContent = sub(f);
    if (f.k === 'html' && !o.src) return html(f, v);
    const foot = (...k) => el.append(h('div', { class: 'ft2' }, k)), say = h('button', { class: 'btn', onclick: () => comment(f) }, I('say', 20), 'Góp ý'), yes = h('button', { class: 'btn p primary', onclick: () => approve(f) }, I('check', 20, 2.2), 'Duyệt');
    const put = (i, l, fn) => { const b = act(i, l, fn); acts.append(b); return b; };
    if (f.k === 'md' && !o.src) { let z = +(localStorage.getItem('cg.mdz') || 1); const d = h('div', { class: 'doc a' }); X.md(d, f.text, f); d.style.fontSize = z + 'em'; body.replaceChildren(d, f.cut ? note(f) : ''); put('aa', 'Cỡ chữ', () => { z = z >= 1.29 ? 0.9 : Math.round((z + 0.2) * 10) / 10; d.style.fontSize = z + 'em'; try { localStorage.setItem('cg.mdz', z); } catch {} }); put('dl', 'Lưu về điện thoại', () => save(f)); foot(say, yes); }
    else if (f.k === 'pdf') { put('zoom', 'Phóng to', () => v.zoom && v.zoom()); put('dl', 'Lưu về điện thoại', () => save(f)); foot(say, yes); pdf(f, v, body, bad); }
    else if (f.k === 'img') { const im = h('img', { src: `/api/raw?sid=${X.sid()}&p=${encodeURIComponent(f.p)}`, alt: f.n }), w = h('div', { class: 'pim' }, im), z = () => { const on = w.classList.toggle('big'); if (on) { body.scrollLeft = (body.scrollWidth - body.clientWidth) / 2; body.scrollTop = (body.scrollHeight - body.clientHeight) / 2; } }; im.onclick = z; im.onerror = () => bad('Điện thoại không đọc được ảnh này.'); body.replaceChildren(w); put('zoom', 'Phóng to', z); put('dl', 'Lưu về điện thoại', () => save(f)); foot(say, yes); }
    else if (f.k === 'vid' || f.k === 'aud') { body.replaceChildren(h('div', { class: 'pim' }, h(f.k === 'vid' ? 'video' : 'audio', { src: f.u, controls: true, playsinline: true, preload: 'metadata' }))); put('dl', 'Lưu về điện thoại', () => save(f)); foot(say, yes); }
    else if (f.text == null) { body.replaceChildren(h('div', { class: 'empty', style: 'padding-top:110px' }, I('file', 34, 1.4), h('b', { text: 'Không xem được loại tệp này ở đây' }), `${f.n}, ${size(f.size)}. Lưu về để mở bằng ứng dụng khác.`, h('div', { style: 'margin-top:16px' }, h('button', { class: 'btn p primary', onclick: () => save(f) }, I('dl', 20), 'Lưu về điện thoại')))); foot(say); }
    else {
      let mode = o.diff ? 'diff' : 'src'; const canDiff = f.add != null;
      const src = () => { const L = f.text.split('\n'), max = 5000, d = h('div', { class: 'src' }); L.slice(0, max).forEach((l) => d.append(h('div', { text: l.replace(/\r$/, '') || ' ' }))); body.replaceChildren(d, L.length > max || f.cut ? note(f) : ''); if (f.line && d.children[f.line - 1]) { const x = d.children[f.line - 1]; x.className = 'on'; requestAnimationFrame(() => { body.scrollTop = Math.max(0, x.offsetTop - body.clientHeight / 3); }); } };
      const paint = () => { ttl.lastChild.textContent = mode === 'diff' ? `Các lần sửa, ${dl(f)}` : f.k === 'html' && !canDiff ? 'Mã nguồn' : `Cả tệp${canDiff ? ', ' + dl(f) : ''}`; if (sw) sw.classList.toggle('on', mode === 'diff'); if (mode === 'diff') diff(f, body, bad); else src(); };
      const sw = canDiff ? put('diff', 'Chỉ xem chỗ đã sửa', () => { mode = mode === 'diff' ? 'src' : 'diff'; body.scrollTop = 0; paint(); }) : null; put('dl', 'Lưu về điện thoại', () => save(f)); foot(say); paint();
    }
  }
  const note = (f) => h('p', { class: 'mut', style: 'padding:14px 20px 26px', text: `Tệp dài (${size(f.size)}) nên chỉ hiện phần đầu. Bấm Lưu để xem đủ.` });
  async function diff(f, body, bad) {
    const v = V; body.replaceChildren(h('div', { class: 'wait' }, h('span', { class: 'spin' }))); let r; try { r = await api(`diff?sid=${X.sid()}&p=${encodeURIComponent(f.p)}`); } catch (e) { if (V === v) bad(e.message); return; } if (V !== v) return;
    const t = (x) => new Date(x).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' });
    body.replaceChildren(h('div', { class: 'hks' }, r.h.map((k) => h('section', { class: 'hk' }, h('div', { class: 'hh', text: (k.nw ? 'Ghi cả tệp' : k.l ? 'Dòng ' + k.l : 'Sửa') + (k.t ? ' · ' + t(k.t) : '') }), h('div', { class: 'hb' }, h('div', { class: 'src nl' }, k.x.map((l) => h('div', { class: l[0] === '+' ? 'ad' : l[0] === '-' ? 'rm' : '', text: l || ' ' })))), k.cut ? h('div', { class: 'hh', text: `Còn ${k.cut} dòng nữa` }) : null))));
  }

  // ---------- demo HTML ----------
  function html(f, v) {
    const fr = h('iframe', { sandbox: 'allow-scripts allow-modals allow-forms allow-pointer-lock', title: f.n, src: f.u, referrerpolicy: 'no-referrer' }), wait = h('div', { class: 'wait' }, h('span', { class: 'spin' })), body = h('div', { class: 'body' }, fr, wait), el = h('div', { class: 'vw html' }); let land = true, desk = false;
    fr.onload = () => wait.remove(); setTimeout(() => wait.remove(), 6000);
    const size1 = () => { const W = body.clientWidth, H = body.clientHeight, w = desk ? Math.max(1280, W) : W, k = W / w; fr.style.width = w + 'px'; fr.style.height = Math.ceil(H / k) + 'px'; fr.style.transform = k === 1 ? '' : `scale(${k})`; };
    const fit = () => { el.classList.toggle('rot', land && innerHeight > innerWidth); el.classList.toggle('port', !land && innerHeight > innerWidth); size1(); };
    const B = (i, l, fn) => h('button', { class: 'ib', 'aria-label': l, title: l, onclick: fn }, I(i, 23)), dk = B('pc', 'Xem cỡ máy tính', () => { desk = !desk; dk.classList.toggle('on', desk); fit(); toast(desk ? 'Trang rộng như trên máy tính' : 'Vừa màn điện thoại'); });
    el.append(body, h('button', { class: 'peek', 'aria-label': 'Hiện thanh nút', onclick: () => { el.classList.remove('full'); fit(); } }, I('back', 18, 2.4)), h('div', { class: 'rail' },
      h('div', {}, B('x', 'Đóng', () => close()), B('turn', 'Xoay dọc / ngang', () => { land = !land; fit(); }), dk, B('rot', 'Tải lại', () => { fr.src = f.u; }), B('full', 'Ẩn thanh này', () => { el.classList.add('full'); fit(); })),
      h('div', {}, B('say', 'Góp ý', (e) => { e.currentTarget.disabled = true; comment(f); }), h('button', { class: 'ib on', 'aria-label': 'Duyệt', title: 'Duyệt', onclick: () => approve(f) }, I('check', 23, 2.4)))));
    if (f.stat) body.append(h('div', { class: 'stat' }, h('span', { text: 'Trang này ở ngoài thư mục đã tin nên đang tắt script.' }), h('button', { class: 'btn p primary', text: 'Cho chạy', onclick: () => open(f.p, { run: 1, from: v.from }) })));
    const rs = () => { if (V === n) fit(); }, n = { el, f, path: f.p, kind: 'html', frame: fr, from: v.from, reload: v.reload, off: () => removeEventListener('resize', rs) };
    addEventListener('resize', rs); mount(n); fit(); requestAnimationFrame(fit);
  }

  // ---------- PDF: điện thoại không xem được PDF trong khung nên tự vẽ từng trang ----------
  let lib = null;
  async function pdf(f, v, body, bad) {
    let doc, task, now = 1; const Ps = []; const old = () => bad(h('span', {}, 'Trình duyệt này quá cũ để đọc PDF tại đây. ', h('a', { href: f.u, target: '_blank', rel: 'noopener', text: 'Mở bằng trình đọc của điện thoại' })));
    try { lib = lib || (await import('/pdfjs/pdf.min.mjs')); lib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs'; } catch { return old(); }
    try { task = lib.getDocument({ url: f.u, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/fonts/', wasmUrl: '/pdfjs/wasm/', useWasm: false, enableXfa: false }); doc = await task.promise; } catch (e) { return V === v && bad(e && e.name === 'PasswordException' ? 'PDF này có mật khẩu, hãy mở trên máy tính.' : 'Tệp PDF này bị hỏng hoặc chưa ghi xong.'); }
    v.off = () => { io.disconnect(); task.destroy().catch(() => {}); }; const io = new IntersectionObserver((es) => { for (const e of es) { const P = e.target._p; P.on = e.isIntersecting; if (P.on) draw(P); } for (const P of Ps) if (!P.on && P.k && Math.abs(P.i - now) > 2) { if (P.job) try { P.job.cancel(); } catch {} P.k = 0; if (P.cv) { P.cv.width = 0; P.cv.remove(); P.cv = null; } } }, { root: body, rootMargin: '700px 0px' });
    if (V !== v) return v.off();
    const first = await doc.getPage(1), v1 = first.getViewport({ scale: 1 }), box = h('div', { class: 'pdf' }), num = h('div', { class: 'pgn' }); let z = 1;
    for (let i = 1; i <= doc.numPages; i++) { const el = h('div', { class: 'p', style: `aspect-ratio:${v1.width}/${v1.height}` }), P = { i, el, cv: null, k: 0, on: false }; el._p = P; Ps.push(P); box.append(el); }
    async function draw(P) {
      const w = P.el.clientWidth; if (!w || P.k === w) return; P.k = w; const pg = await doc.getPage(P.i); if (P.k !== w) return; const a = pg.getViewport({ scale: 1 }); P.el.style.aspectRatio = `${a.width}/${a.height}`;
      let s = (w / a.width) * Math.min(3, devicePixelRatio || 1); s = Math.min(s, Math.sqrt(8e6 / (a.width * a.height))); // iPhone giới hạn cỡ canvas
      const vp = pg.getViewport({ scale: s }), cv = h('canvas', {}); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); if (P.job) try { P.job.cancel(); } catch {}
      P.job = pg.render({ canvas: cv, canvasContext: cv.getContext('2d'), viewport: vp }); try { await P.job.promise; } catch { cv.width = 0; return; } if (P.k !== w) { cv.width = 0; return; } if (P.cv) { P.cv.width = 0; P.cv.remove(); } P.cv = cv; P.el.append(cv);
    }
    const at = () => { const y = body.scrollTop + body.clientHeight * 0.4; let k = 1; for (const P of Ps) if (P.el.offsetTop <= y) k = P.i; else break; now = k; num.textContent = `Trang ${k} / ${doc.numPages}`; };
    v.zoom = () => { const c = (body.scrollTop + body.clientHeight / 2) / body.scrollHeight, cx = z === 1 ? 0.5 : (body.scrollLeft + body.clientWidth / 2) / body.scrollWidth; z = z >= 2.5 ? 1 : z === 1 ? 1.6 : 2.5; box.style.setProperty('--z', z); body.scrollTop = c * body.scrollHeight - body.clientHeight / 2; body.scrollLeft = cx * body.scrollWidth - body.clientWidth / 2; for (const P of Ps) if (P.on) draw(P); at(); };
    body.replaceChildren(box); v.el.append(num); body.onscroll = at; at(); for (const P of Ps) io.observe(P.el);
  }

  return {
    open, close: () => close(true), esc: () => close(), card, row, on: () => !!V, path: () => (V && V.path) || '',
    // Claude vừa sửa đúng tệp đang mở: tài liệu thì tải lại luôn, demo thì chờ người dùng bấm (kẻo mất chỗ đang thử)
    changed(p) { if (!V || !V.path || String(p).toLowerCase() !== V.path.toLowerCase()) return; if (V.kind === 'html') toast('Claude vừa sửa trang này, bấm Tải lại để xem bản mới'); else if (V.reload && V.kind !== 'pdf') V.reload(); },
  };
};
