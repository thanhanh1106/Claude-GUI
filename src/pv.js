'use strict';
// Tab "Claude thao tác" ở Preview: xem trực tiếp trang Claude đang bấm / gõ (trang thật chạy ẩn, xem pv-main.js), có nút Dừng.
(() => {
  const api = window.api;
  const CG = window.CG;
  const { h, svg, icon, toast } = CG;
  const M = new Map(); // khoá session → { st, el, watching, lastAct, img }
  const of = (key) => { let m = M.get(key); if (!m) M.set(key, (m = { key, st: null, el: null, on: false, lastAct: 0 })); return m; };
  const hhmm = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  function tab(m, show, create) {
    return CG.viewer.panel({ key: m.key, id: 'pv', label: 'Claude thao tác', icon: 'eye', render: (body) => draw(m, body), show, create });
  }
  function draw(m, body) {
    body.innerHTML = '';
    const cv = h('canvas', { class: 'pv-cv' }), dot = h('span', { class: 'pv-dot' });
    const stage = h('div', { class: 'pv-stage' }, h('div', { class: 'pv-frame' }, cv, dot), h('div', { class: 'pv-wait' }), h('div', { class: 'pv-cu' }));
    const url = h('span', { class: 'pv-url ellipsis' }), badge = h('span', { class: 'pv-badge' });
    const stop = h('button', { class: 'btn sm pv-stop' }), open = h('button', { class: 'btn sm', title: 'Mở trang này thành tab bình thường để bạn tự bấm', onclick: () => m.st && m.st.url && CG.viewer.openUrl(m.st.url, { newTab: true }) }, icon('external', 13), 'Tự mở');
    stop.onclick = async () => { const on = !(m.st && m.st.halted); await api.pvHalt(m.key, on); if (m.st) m.st.halted = on; paint(m); toast(on ? 'Đã dừng. Claude không bấm vào trang này nữa cho tới khi bạn cho tiếp.' : 'Claude được thao tác tiếp ở trang này.'); };
    const log = h('div', { class: 'pv-log' });
    m.el = { body, cv, dot, stage, url, badge, stop, log, open };
    body.append(h('div', { class: 'pv' }, h('div', { class: 'pv-top' }, badge, url, h('span', { class: 'spacer' }), open, stop), stage, log));
    m.shown = false; m.on = false; m.mo = Date.now();
    paint(m); if (m.cuoi) frame(m, m.cuoi); // tab dựng lại: hiện ngay hình đang có, rồi xin hình mới
    api.pvState(m.key).then((s) => nhan(m, s)).catch(() => {});
    setTimeout(() => paint(m), 5200);
  }
  // trạng thái + hình gần nhất từ trang ẩn (trang đã đóng thì là hình cuối)
  function nhan(m, s) {
    m.hoi = true; if (!s) return paint(m); m.closed = !!s.dong; m.luc = s.t || m.luc; m.st = { url: s.url, title: s.title, vw: s.vw, vh: s.vh, halted: s.halted, log: s.log };
    if (s.jpg && (!m.shown || !m.cuoi || s.dong)) frame(m, s.jpg); paint(m);
  }
  const lai = (m) => { m.mo = Date.now(); m.on = true; paint(m); setTimeout(() => paint(m), 5200); api.pvWatch(m.key, true).then((s) => nhan(m, s)).catch(() => {}); };
  // chỗ trống phải nói rõ vì sao trống
  function cho(m, E) {
    const W = E.stage.querySelector('.pv-wait'), chua = m.hoi && !m.st, k = m.shown ? '' : chua ? 'chua' : m.closed ? 'dong' : Date.now() - m.mo > 5000 ? 'lau' : 'cho';
    if (W.dataset.k !== k) { W.dataset.k = k; W.replaceChildren(...({ '': [], chua: ['Claude chưa mở trang nào trong session này. Khi Claude mở trang để tự kiểm tra, hình sẽ hiện ở đây.'], dong: ['Trang đã đóng và không còn hình để xem. Claude mở lại trang thì hình hiện tiếp ở đây.'], lau: ['Chưa lấy được hình của trang.', h('button', { class: 'btn sm', text: 'Thử lại', onclick: () => lai(m) })], cho: [h('span', { class: 'spinner' }), 'Đang lấy hình của trang…'] })[k]); }
    E.stage.querySelector('.pv-cu').textContent = m.closed && m.shown ? `Trang đã đóng${m.luc ? `. Đây là hình lúc ${hhmm(m.luc)}` : '. Đây là hình cuối'}` : '';
  }
  function paint(m) {
    const E = m.el; if (!E || !E.body.isConnected) return;
    const s = m.st || {}, busy = Date.now() - m.lastAct < 4000;
    E.url.textContent = (s.title ? s.title + '  ·  ' : '') + (s.url || '').replace(/^https?:\/\//, '');
    E.url.title = s.url || '';
    E.badge.className = 'pv-badge' + (s.halted ? ' off' : busy ? ' on' : '');
    E.badge.innerHTML = ''; E.badge.append(h('i'), s.halted ? 'Đã dừng' : m.closed ? 'Đã đóng' : m.hoi && !m.st ? 'Chưa có trang' : busy ? 'Claude đang thao tác' : 'Claude đang rảnh');
    E.stop.innerHTML = ''; E.stop.append(h('span', { html: svg(s.halted ? 'play' : 'square', 12) }), s.halted ? 'Cho tiếp' : 'Dừng'); E.stop.classList.toggle('danger-text', !s.halted);
    E.stop.disabled = !!m.closed || !m.st; E.open.disabled = !s.url; cho(m, E);
    E.stage.classList.toggle('ready', !!m.shown); E.stage.classList.toggle('gone', !!m.closed);
    const L = (s.log || []).slice(-12).reverse();
    E.log.innerHTML = '';
    if (L.length) E.log.append(h('div', { class: 'pv-log-h', text: 'Claude vừa làm' }), ...L.map((x, i) => h('div', { class: 'pv-li' + (i ? '' : ' now') }, h('time', { text: hhmm(x.t) }), h('span', { class: 'ellipsis', title: x.text, text: x.text }))));
  }
  async function frame(m, jpg) {
    m.cuoi = jpg; const E = m.el; if (!E || !E.cv.isConnected) return;
    if (m.dec) { m.ke = true; return; } // đang giải mã hình trước: nhớ để vẽ tiếp, đừng bỏ hình mới nhất
    m.dec = true;
    try { const b = await createImageBitmap(new Blob([jpg], { type: 'image/jpeg' })); if (E.cv.width !== b.width || E.cv.height !== b.height) { E.cv.width = b.width; E.cv.height = b.height; E.cv.parentElement.style.aspectRatio = b.width + ' / ' + b.height; E.cv.parentElement.style.setProperty('--ar', b.width / b.height); } E.cv.getContext('2d').drawImage(b, 0, 0); b.close(); if (!m.shown && m.el === E) { m.shown = true; paint(m); } } catch {} finally { m.dec = false; if (m.ke || m.el !== E) { m.ke = false; frame(m, m.cuoi); } }
  }
  // đốm cam ở chỗ Claude vừa bấm
  function ping(m, at) {
    const E = m.el, s = m.st; if (!E || !at || !s || !s.vw) return;
    E.dot.style.left = (at[0] / s.vw) * 100 + '%'; E.dot.style.top = (at[1] / s.vh) * 100 + '%';
    E.dot.classList.remove('go'); void E.dot.offsetWidth; E.dot.classList.add('go');
  }
  if (api.onPv) api.onPv((e) => {
    const m = of(e.key);
    if (e.type === 'frame') { m.luc = Date.now(); return frame(m, e.jpg); }
    if (e.type === 'closed') { m.closed = true; paint(m); return; }
    m.closed = false; m.hoi = true;
    if (e.url !== undefined) m.st = { url: e.url, title: e.title, vw: e.vw, vh: e.vh, halted: e.halted, log: e.log };
    if (e.type === 'open') { const c = CG.S.convs.get(e.key); if (c && (CG.S.settings || {}).autoPreview !== false) tab(m, true); else tab(m, false); }
    if (e.type === 'act') { m.lastAct = Date.now(); setTimeout(() => paint(m), 4100); }
    paint(m);
    if (e.at) ping(m, e.at);
  });
  // chỉ truyền hình khi tab đang được nhìn thấy
  setInterval(() => {
    for (const m of M.values()) {
      const on = !!(m.el && m.el.cv.isConnected && !document.hidden && m.el.stage.checkVisibility({ visibilityProperty: true }));
      if (on !== m.on) { m.on = on; api.pvWatch(m.key, on).then((s) => { if (on) nhan(m, s); }).catch(() => {}); }
    }
  }, 600);
  CG.pv = { show: (key) => tab(of(key), true), co: (key) => { const m = M.get(key), s = m && m.st; return s && s.url && s.url !== 'about:blank' ? (s.dong ? 1 : 2) : 0; } }; // co: 2 = trang đang mở, 1 = đã đóng, còn hình cuối
})();
