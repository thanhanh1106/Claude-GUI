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
    const stage = h('div', { class: 'pv-stage' }, h('div', { class: 'pv-frame' }, cv, dot), h('div', { class: 'pv-wait' }, h('span', { class: 'spinner' }), 'Đang lấy hình của trang…'));
    const url = h('span', { class: 'pv-url ellipsis' }), badge = h('span', { class: 'pv-badge' });
    const stop = h('button', { class: 'btn sm pv-stop' }), open = h('button', { class: 'btn sm', title: 'Mở trang này thành tab bình thường để bạn tự bấm', onclick: () => m.st && m.st.url && CG.viewer.openUrl(m.st.url, { newTab: true }) }, icon('external', 13), 'Tự mở');
    stop.onclick = async () => { const on = !(m.st && m.st.halted); await api.pvHalt(m.key, on); if (m.st) m.st.halted = on; paint(m); toast(on ? 'Đã dừng. Claude không bấm vào trang này nữa cho tới khi bạn cho tiếp.' : 'Claude được thao tác tiếp ở trang này.'); };
    const log = h('div', { class: 'pv-log' });
    m.el = { body, cv, dot, stage, url, badge, stop, log, open };
    body.append(h('div', { class: 'pv' }, h('div', { class: 'pv-top' }, badge, url, h('span', { class: 'spacer' }), open, stop), stage, log));
    m.shown = false;
    paint(m);
    if (!m.st) api.pvState(m.key).then((s) => { if (s) { m.st = s; paint(m); } });
  }
  function paint(m) {
    const E = m.el; if (!E || !E.body.isConnected) return;
    const s = m.st || {}, busy = Date.now() - m.lastAct < 4000;
    E.url.textContent = m.closed ? 'Trang đã đóng' : (s.title ? s.title + '  ·  ' : '') + (s.url || '').replace(/^https?:\/\//, '');
    E.url.title = s.url || '';
    E.badge.className = 'pv-badge' + (s.halted ? ' off' : busy ? ' on' : '');
    E.badge.innerHTML = ''; E.badge.append(h('i'), s.halted ? 'Đã dừng' : m.closed ? 'Đã đóng' : busy ? 'Claude đang thao tác' : 'Claude đang rảnh');
    E.stop.innerHTML = ''; E.stop.append(h('span', { html: svg(s.halted ? 'play' : 'square', 12) }), s.halted ? 'Cho tiếp' : 'Dừng'); E.stop.classList.toggle('danger-text', !s.halted);
    E.stop.disabled = !!m.closed; E.open.disabled = !s.url || m.closed;
    E.stage.classList.toggle('ready', !!m.shown); E.stage.classList.toggle('gone', !!m.closed);
    const L = (s.log || []).slice(-12).reverse();
    E.log.innerHTML = '';
    if (L.length) E.log.append(h('div', { class: 'pv-log-h', text: 'Claude vừa làm' }), ...L.map((x, i) => h('div', { class: 'pv-li' + (i ? '' : ' now') }, h('time', { text: hhmm(x.t) }), h('span', { class: 'ellipsis', title: x.text, text: x.text }))));
  }
  async function frame(m, jpg) {
    const E = m.el; if (!E || !E.cv.isConnected || m.dec) return;
    m.dec = true;
    try { const b = await createImageBitmap(new Blob([jpg], { type: 'image/jpeg' })); if (E.cv.width !== b.width || E.cv.height !== b.height) { E.cv.width = b.width; E.cv.height = b.height; E.cv.parentElement.style.aspectRatio = b.width + ' / ' + b.height; E.cv.parentElement.style.setProperty('--ar', b.width / b.height); } E.cv.getContext('2d').drawImage(b, 0, 0); b.close(); if (!m.shown) { m.shown = true; E.stage.classList.add('ready'); } } catch {} finally { m.dec = false; }
  }
  // đốm cam ở chỗ Claude vừa bấm
  function ping(m, at) {
    const E = m.el, s = m.st; if (!E || !at || !s || !s.vw) return;
    E.dot.style.left = (at[0] / s.vw) * 100 + '%'; E.dot.style.top = (at[1] / s.vh) * 100 + '%';
    E.dot.classList.remove('go'); void E.dot.offsetWidth; E.dot.classList.add('go');
  }
  if (api.onPv) api.onPv((e) => {
    const m = of(e.key);
    if (e.type === 'frame') return frame(m, e.jpg);
    if (e.type === 'closed') { m.closed = true; paint(m); return; }
    m.closed = false;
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
      if (on !== m.on) { m.on = on; api.pvWatch(m.key, on).then((s) => { if (s && on) { m.st = s; paint(m); } }).catch(() => {}); }
    }
  }, 600);
  CG.pv = { show: (key) => tab(of(key), true) };
})();
