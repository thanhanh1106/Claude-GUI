'use strict';
// Nền sống: nối các cảnh WebGL (scenes.js, ink.js, water.js…) vào app. Mỗi cảnh là một theme trong kho ("x:live-<mã>").
// - engine chỉ nạp khi thật sự dùng tới; màu áp ngay từ bảng màu đã lưu
// - đọc trạng thái phiên đang mở (nghĩ / trả lời / sửa / chạy lệnh / chờ / lỗi / xong) để cảnh phản ứng theo
// - lựa chọn lưu ở settings.decor.live, mô hình 3D của người dùng lưu trong IndexedDB trên máy
(() => {
  const api = window.api, CG = window.CG, T = window.CGTheme;
  if (!T || !window.CGLiveList) return;
  const { $, h, toast } = CG, S = () => CG.S, KINDS = window.CGLiveList.map((x) => x[0]);
  const DEF = { matrix: { model: 'head', style: 'grid', color: 'green', rain: 1, cell: 9, act: 'look' }, cosmos: { sky: 'violet', lens: 1, lines: true, galaxy: true } };
  const FILES = ['scenes', 'editor', 'ink', 'water', 'city-sample', 'city', 'firefly', 'terrain', 'mech', 'mo-hinh', 'phong', 'hangar', 'garage'];
  let L = null, loading = null, cur = null, mine = null, mem = null, saveT = 0, panelEl = null;

  // ---------- Nạp engine (một lần) ----------
  const load = () => loading || (loading = Promise.all(FILES.map((f) => new Promise((ok, no) => {
    const s = document.createElement('script'); s.async = false; s.src = 'live/' + f + '.js'; s.onload = ok; s.onerror = () => no(new Error('Thiếu tệp nền sống: ' + f + '.js')); document.head.append(s);
  }))).then(() => (L = window.CGLive)).catch((e) => { loading = null; throw e; }));

  // ---------- Lựa chọn ----------
  const M = () => mem || (mem = JSON.parse(JSON.stringify({ o: {}, pal: {}, alive: true, react: true, eco: false, place: 'auto', ...((S().settings.decor || {}).live || {}) })));
  const opt = (k) => ({ speed: 1, ...(DEF[k] || (L && L.SCENES[k] && L.SCENES[k].def) || {}), ...(M().o[k] || {}) });
  const flush = () => { clearTimeout(saveT); if (!saveT) return Promise.resolve(); saveT = 0; return CG.decor.save({ live: JSON.parse(JSON.stringify(M())) }); };
  const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(flush, 400); };
  function set(k, v, repaint) {
    const kind = cur ? cur.kind : null; if (!kind) return;
    (M().o[kind] = M().o[kind] || {})[k] = v; cur.inst && cur.inst.set({ [k]: k === 'model' && v === 'mine' ? mine : v }); if (repaint) retone(kind); place(); saveSoon();
  }
  // Đổi màu cảnh → tính lại bảng màu giao diện cho khớp
  function retone(kind) {
    const p = L.palette(kind, opt(kind)), c = window.CGT.K.map((x) => p[x].slice(1).toLowerCase()).join('');
    M().pal[kind] = [c, p.light ? 0 : 1]; T.tuneLive(kind, c, !p.light); CG.applyTheme(S().settings.theme);
  }

  // ---------- Mô hình 3D của người dùng: cất trong IndexedDB, chỉ nằm trên máy này ----------
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('cg-live', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kv = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
  async function recallMine() { try { const m = await kv('readonly', (s) => s.get('mine')); return m && m.pos ? m : null; } catch { return null; } }
  async function rawOf(m) { if (m.raw) return m.raw; try { const r = await kv('readonly', (s) => s.get('raw')); if (r && r.key === m.key) return r.raw; } catch {} return null; }
  function keepMine(m, withRaw) { const { raw, ...rest } = m; kv('readwrite', (s) => { if (withRaw && raw) s.put({ key: m.key, raw }, 'raw'); s.put(rest, 'mine'); }).catch(() => toast('Không lưu được mô hình cho lần mở sau.', true)); }
  function wear(raw, label, key, ed, isNew) { const m = L.bake(raw, ed); Object.assign(m, { raw, label, key, ed }); mine = m; keepMine(m, isNew); (M().o.matrix = M().o.matrix || {}).model = 'mine'; if (cur && cur.kind === 'matrix' && cur.inst) cur.inst.set({ model: mine }); place(); panel(); saveSoon(); }
  async function edit() { if (!mine) return; const m = mine, raw = await rawOf(m); if (!raw) return toast('Không còn bản gốc của mô hình này, bạn nạp lại tệp nhé.', true); const o = opt('matrix'); window.CGEdit.open({ raw, name: m.label, ed: m.ed, color: L.COLORS[o.color][1], onDone: (ed) => { wear(raw, m.label, m.key, ed); toast('Đã dùng mô hình vừa chỉnh.'); } }); }
  function points() { (M().o.matrix = M().o.matrix || {}).style = 'points'; if (cur && cur.inst) cur.inst.set({ style: 'points' }); }
  function sample() { points(); wear(L.sampleScan(), 'Bản quét mẫu', 'mau', null, true); edit(); }
  function pickModel() {
    const i = h('input', { type: 'file', accept: '.obj,.stl,.ply,.glb,.xyz,.pts' });
    i.onchange = async () => { const f = i.files[0]; if (!f) return; try { toast('Đang đọc ' + f.name + '…'); const buf = await f.arrayBuffer(), m = await L.parseModel(f.name, buf), key = f.name + '|' + f.size; points(); wear(m.raw, f.name, key, mine && mine.key === key ? mine.ed : null, true); toast('Đã nạp ' + f.name + '. Bị nằm ngang hay dính phần thừa thì bấm “Xoay / phóng / cắt…”.'); } catch (e) { toast(e.message || 'Không đọc được tệp này.', true); } };
    i.click();
  }

  // ---------- Vẽ cảnh ----------
  let weak = null; // máy không có card đồ hoạ (vẽ bằng CPU) → chỉ hiện ảnh tĩnh
  const isWeak = () => { if (weak == null) { const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); weak = !g; if (g) { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } } return weak; };
  const picture = (lay, kind) => { const im = h('img', { alt: '', src: thumb(kind) }); im.style.cssText = 'filter:blur(14px);transform:scale(1.08)'; lay.append(im); };
  const thumb = (kind) => `../assets/live/${kind}.jpg`;
  // themestore.drawScene gọi. alive(): còn đúng theme này không; drop(): gỡ lớp cũ khi lớp mới đã sẵn sàng
  async function mount(host, t, still, alive, drop) {
    const kind = t.live; let err = null;
    try { await load(); if (kind === 'matrix' && opt(kind).model === 'mine' && !mine) mine = await recallMine(); } catch (e) { err = e; }
    let data = null; if (!err && kind === 'city') data = await Promise.race([scan(cityDir()), new Promise((r) => setTimeout(r, 1500))]);
    if (!alive()) return;
    const lay = h('div', { class: 'sc-lay' }), me = { kind, lay, inst: null, dir: kind === 'city' ? cityDir() : '' }; host.append(lay);
    if (!err && !isWeak()) {
      const o = opt(kind); if (kind === 'matrix' && o.model === 'mine') o.model = mine || 'head';
      try { me.inst = L.create(kind, lay, { ...o, react: M().react, eco: M().eco, move: !still, real: true, data: data && data.files.length ? data : null }); } catch (e) { err = e; lay.replaceChildren(); }
    }
    if (!me.inst) { picture(lay, kind); toast(err ? 'Không vẽ được nền sống: ' + String(err.message).split('\n')[0].slice(0, 140) : 'Máy này không có card đồ hoạ nên chỉ hiện ảnh tĩnh của nền.', true); }
    lay._free = () => { if (me.inst) me.inst.destroy(); if (cur === me) off(); };
    cur = me; lastMode = null; lastFile = ''; lastPct = null; if (me.inst && asleep) me.inst.pause(true);
    lay.getBoundingClientRect(); lay.classList.add('in'); drop(); place(); start(); panel();
    if (kind === 'terrain' && opt('terrain').src === 'system') armMusic();
  }
  function off() { cur = null; if (meter) { meter = false; const c = CG.decor.cfg(); if (c.mascot === 'off' || c.mascotMusic === false) api.mediaWatch(false).catch(() => {}); } clearInterval(timer); timer = 0; document.documentElement.style.removeProperty('--calm'); stopTry(); panel(); }

  // Đặt cảnh vào chỗ trống: giữa màn hình khi phiên mới, sang lề phải khi đang trò chuyện
  const isWide = (m) => { if (!m) return false; let x = 0, y = 0; for (let i = 0; i < m.pos.length; i += 3) { x = Math.max(x, Math.abs(m.pos[i])); y = Math.max(y, Math.abs(m.pos[i + 1])); } return x > y * 1.35; };
  function place() {
    if (!cur || !cur.inst) return; const col = $('#chat-col'), main = $('#main'); if (!col || !main) return;
    const W = innerWidth, H = innerHeight, m = col.getBoundingClientRect(), hero = main.classList.contains('hero'), txt = Math.min(820, m.width - 56), right = (m.width - txt) / 2, k = cur.kind, root = document.documentElement.style; if (!m.width) return;
    if (k === 'cosmos') { root.setProperty('--calm', '60%'); return cur.inst.anchor(hero ? { x: (m.left + m.width * .5) / W, y: .4, s: .74 } : right > 150 ? { x: (m.right - right * .42) / W, y: .3, s: .5 } : { x: (m.left + m.width * .74) / W, y: .3, s: .46 }); }
    if (k !== 'matrix') {
      root.setProperty('--calm', (L.SCENES[k].calm || 60) + '%');
      // lúc trò chuyện: cảnh có ghi chỗ đứng riêng (chat) thì đứng to ở mé phải, phần khuất sau chữ đã có lớp phủ làm dịu
      const C = L.SCENES[k].chat, b = !hero && C ? { x: (m.right - m.width * C.x) / W, y: C.y, s: Math.min(C.s, (m.width / H) * .72) } : hero ? { x: (m.left + m.width / 2) / W, y: L.SCENES[k].hy || .44, s: Math.min(.8, (m.width / H) * .6), hero: 1 } : right > 150 ? { x: (m.right - right / 2) / W, y: .46, s: Math.min(.78, (right * 1.25) / H) } : { x: (m.left + m.width * .74) / W, y: .4, s: .5 };
      return cur.inst.anchor({ ...b, nar: !hero && right <= 150, l: m.left / W, r: m.right / W, fl: (hero ? m.left : m.right - Math.max(right, m.width * .3)) / W });
    }
    const o = opt('matrix'), mid = M().place === 'center', wide = o.model === 'mine' ? isWide(mine) : o.model === 'dragon' || o.model === 'koi'; root.setProperty('--calm', right < 190 || mid ? '52%' : '68%');
    if (hero && wide) cur.inst.anchor({ x: (m.left + m.width / 2) / W, y: .22, s: Math.min(.78, (m.width / H) * .46) });
    else if (hero && right > 200) cur.inst.anchor({ x: (m.right - right * .66) / W, y: .52, s: Math.min(.66, right * 1.95 / H) });
    else if (hero || mid || right < 190) cur.inst.anchor({ x: (m.left + m.width / 2) / W, y: .46, s: Math.min(.8, (m.width / H) * (wide ? .42 : .6)) });
    else cur.inst.anchor({ x: (m.right - right / 2 - 6) / W, y: .47, s: Math.min(.74, (right * 1.05) / H * (wide ? 1.02 : 1.3)) });
  }

  // ---------- Trạng thái của Claude ở phiên đang mở ----------
  const EDIT = /^(Edit|Write|MultiEdit|NotebookEdit)$/, RUN = /^(Bash|PowerShell|BashOutput|Kill\w*|Agent|Task|Workflow|Monitor|mcp__.*)$/, READ = /^(Read|NotebookRead)$/;
  let timer = 0, lastMode = null, lastFile = '', badAt = 0, badConv = null, tryT = [], tryMode = null, meter = false, wasFlat = false;
  function modeOf(c) {
    if (tryMode) return tryMode; if (!c || !M().alive) return 'idle'; const now = Date.now();
    if (c.perms.size) return 'wait'; if (c === badConv && now - badAt < 1500) return 'error';
    if (c.busy) { const p = c.phase || 'think'; if (p === 'talk') return 'write'; if (!p.startsWith('tool:')) return 'think'; const n = p.slice(5); return EDIT.test(n) ? 'edit' : RUN.test(n) ? 'run' : 'think'; }
    if (c.runningTasks.length) return 'run';
    const e = c.lastEnd; if (e && now - e.t < 4500) { if (e.kind === 'error') return 'error'; if (e.kind === 'done' && e.t - (c.turnStart || e.t) > 5000) return 'done'; }
    return 'idle';
  }
  // Tệp mà thẻ công cụ mới nhất đang đụng tới, dạng đường dẫn tương đối
  function fileOf(c) {
    if (!c || !c.busy || !M().alive) return null; const x = (c.turnCards || [])[(c.turnCards || []).length - 1], n = x && x.name; if (!x || !(EDIT.test(n) || READ.test(n))) return null;
    const p = String((x.input && (x.input.file_path || x.input.notebook_path)) || '').replace(/\\/g, '/'), d = String(cur.dir || c.cwd || '').replace(/\\/g, '/').replace(/\/$/, '') + '/'; if (!p) return null;
    return [p.toLowerCase().startsWith(d.toLowerCase()) ? p.slice(d.length) : p, EDIT.test(n) ? 'Đang sửa' : 'Đang đọc'];
  }
  function tick() {
    if (!cur || !cur.inst || asleep) return; const c = S().active, m = modeOf(c);
    if (cur.kind === 'city') { if (cur.dir !== cityDir()) reCity(); const f = m === 'write' || m === 'idle' || m === 'done' ? null : fileOf(c), k = f ? f.join('|') : ''; if (k !== lastFile) { lastFile = k; cur.inst.call('focus', f && f[0], f && f[1]); } }
    if (cur.kind === 'hangar') { const v = opt('hangar').kit ? planPct() : 1; if (v !== lastPct) { lastPct = v; cur.inst.set({ build: v }); } }
    if (cur.kind === 'terrain') { const A = window.CGAudio, want = A.kind === 'system', robot = !!(CG.decor && CG.decor.cfg().mascot !== 'off' && CG.decor.cfg().mascotMusic !== false); if (want !== meter) { meter = want; if (!robot) api.mediaWatch(want).catch(() => {}); } if (A.flat !== wasFlat) { wasFlat = A.flat; panel(); } }
    if (m !== lastMode) { lastMode = m; cur.inst.mood(m); }
  }
  // Xưởng cơ giáp, mục “Lắp dần”: giáp lắp theo số task đã xong của Plan đang chạy; không có Plan thì robot đủ giáp
  let lastPct = null; const planPct = () => { const v = CG.autopilot && CG.autopilot.progress ? CG.autopilot.progress() : null; return v == null ? 1 : v; };
  const start = () => { clearInterval(timer); timer = setInterval(tick, 200); tick(); };
  // app.js: phiên đang mở vừa gửi tin
  function send() { if (!cur || !cur.inst || asleep || !M().alive || document.hidden) return; stopTry(); const q = $('#composer').getBoundingClientRect(); lastMode = 'think'; cur.inst.send({ x: (q.left + q.width / 2) / innerWidth, y: q.top / innerHeight }); }
  // app.js: có kết quả công cụ. Lệnh lỗi → chớp đỏ một nhịp (thưa, không quá một lần mỗi 6 giây)
  function toolResult(c, card, isError) { if (!cur || c !== S().active) return; if (isError && /^(Bash|PowerShell)$/.test(card.name) && Date.now() - badAt > 6000) { badAt = Date.now(); badConv = c; } if (!isError && EDIT.test(card.name)) cityOld = true; }
  // Xem thử: chạy qua các trạng thái mà không cần gửi tin thật
  function stopTry() { tryT.forEach(clearTimeout); tryT = []; if (tryMode) { tryMode = null; panel(); } }
  function runTry() { if (tryT.length) return stopTry(); const go = (s, m) => tryT.push(setTimeout(() => { tryMode = m; if (!m) { tryT = []; panel(); } }, s * 1000)); send(); tryMode = 'think'; go(3.4, 'write'); go(6, 'edit'); go(9.4, 'run'); go(11.4, 'error'); go(13.4, 'wait'); go(16.6, 'done'); go(20.5, null); panel(); }

  // ---------- Thành phố: dựng từ thư mục của phiên đang mở ----------
  let cityOld = false, cityAt = 0; const scans = new Map();
  const cityDir = () => { const o = opt('city'), c = S().active; return o.dir || (c && !c.rs && c.cwd) || S().settings.lastDir || ''; };
  async function scan(dir, fresh) { if (!dir) return null; if (!fresh && scans.has(dir)) return scans.get(dir); const r = await api.cityScan(dir).catch(() => null); if (r) { if (scans.size > 8) scans.clear(); scans.set(dir, r); } return r; }
  async function reCity(fresh) { const me = cur, dir = cityDir(); if (!me || me.kind !== 'city') return; const same = me.dir === dir; me.dir = dir; const r = await scan(dir, fresh); if (cur !== me || me.dir !== dir || !me.inst) return; lastFile = ''; me.inst.call('load', r && r.files.length ? r : window.CG_CITY, same); panel(); }
  setInterval(() => { const c = S().active; if (cityOld && cur && cur.kind === 'city' && c && !c.busy && Date.now() - cityAt > 45000) { cityOld = false; cityAt = Date.now(); reCity(true); } }, 5000);

  // ---------- Nhạc đang phát trên máy: trình duyệt chỉ cho nghe sau một thao tác của người dùng ----------
  let armed = false;
  function armMusic() {
    if (armed) return; armed = true;
    const go = () => { window.removeEventListener('pointerdown', go, true); window.removeEventListener('keydown', go, true); armed = false; if (cur && cur.kind === 'terrain' && !window.CGAudio.kind) window.CGAudio.system().then(() => panel(), () => {}); };
    window.addEventListener('pointerdown', go, true); window.addEventListener('keydown', go, true);
  }

  // ---------- Bảng tuỳ chọn (trong kho theme, thẻ Nền sống) ----------
  const row = (l, ...e) => h('div', { class: 'lv-row' }, h('span', { text: l }), ...e), btn = (t, f, main) => h('button', { class: 'btn sm' + (main ? ' primary' : ''), text: t, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await f(); } finally { b.disabled = false; } } });
  const sel = (list, v, f) => { const s = h('select', { class: 'st-select' }, ...list.map(([a, b]) => h('option', { value: a, text: b }))); s.value = v; s.onchange = () => f(s.value); return s; };
  const seg = (list, v, f) => { const s = h('div', { class: 'seg' }); for (const [a, b] of list) s.append(h('button', { class: a === v ? 'on' : '', text: b, onclick: (e) => { [...s.children].forEach((y) => y.classList.toggle('on', y === e.currentTarget)); f(a); } })); return s; };
  const rng = (lo, hi, st, v, f, label) => { const r = h('input', { type: 'range', min: lo, max: hi, step: st, class: 'plain-range', 'aria-label': label }); r.value = v; r.oninput = () => f(+r.value); return r; };
  const sw = (v, f, label) => { const i = h('input', { type: 'checkbox', 'aria-label': label }); i.checked = !!v; i.onchange = () => f(i.checked); return h('label', { class: 'switch' }, i, h('span', { class: 'slider' })); };
  const dots = (map, v, f, paint) => { const w = h('div', { class: 'lv-dots' }); for (const [k, c] of Object.entries(map)) { const b = h('button', { class: 'lv-dot' + (k === v ? ' on' : ''), title: c[0], 'aria-label': c[0], onclick: () => { [...w.children].forEach((x) => x.classList.toggle('on', x === b)); f(k); } }); b.style.background = paint(c); w.append(b); } return w; };
  const hint = (t) => h('p', { class: 'lv-hint', text: t });
  const appCtx = {
    plan: () => { const v = CG.autopilot && CG.autopilot.progress ? CG.autopilot.progress() : null; return v == null ? 'Chưa có Plan nào đang chạy nên robot đủ giáp. Plan chạy thì tháo ra, mỗi task xong lắp thêm một phần.' : `Plan đang chạy: xong ${Math.round(v * 100)}%. Mỗi task xong thì lắp thêm giáp.`; },
    src: (v) => { (M().o.terrain = M().o.terrain || {}).src = v; saveSoon(); },
    city: (c) => { const o = opt('city'); return [{ t: 'hint', l: `${o.dir ? 'Thư mục đã chọn' : 'Theo session đang mở'}: ${c.name} · ${c.files.toLocaleString('vi')} tệp · khoảng ${c.lines.toLocaleString('vi')} dòng.${window.CG_CITY && c.name === window.CG_CITY.name && !/claude/i.test(cityDir()) ? ' Session này chưa có tệp mã nào nên đang dùng thành phố mẫu.' : ''}` },
      { t: 'buttons', l: 'Dự án', list: [['Chọn thư mục…', async () => { const d = await api.pickDir(cityDir()); if (!d) return; set('dir', d); reCity(true); }], ...(o.dir ? [['Theo session đang mở', () => { set('dir', ''); reCity(); }]] : [])] }]; },
  };
  function rows(kind) {
    const o = opt(kind), out = [];
    if (kind === 'matrix') {
      out.push(hint('Mô hình 3D vẽ lại bằng ký tự và mưa mã. Rê chuột thì mô hình nhìn theo, bấm vào chỗ trống để tạo sóng.'),
        row('Mô hình', sel([...Object.entries(L.MODELS).map(([k, m]) => [k, m.name]), ...(mine ? [['mine', mine.label]] : [])], o.model === 'mine' && !mine ? 'head' : o.model, (v) => { set('model', v); panel(); })));
      if (o.model === 'mine' && mine) out.push(row('', btn('Xoay / phóng / cắt…', edit, true), btn('Nạp tệp khác…', pickModel))); else out.push(row('', btn('Nạp mô hình / bản quét…', pickModel, true), btn('Thử bản quét mẫu', sample)));
      out.push(hint('Nhận OBJ, STL, PLY, GLB, XYZ. Tệp chỉ đọc và cất trên máy này.'), row('Cử động', seg([['look', 'Nhìn theo chuột'], ['spin', 'Quay tròn'], ['sway', 'Lắc nhẹ']], o.act, (v) => set('act', v))), row('Kiểu', seg([['grid', 'Lưới ký tự'], ['points', 'Điểm quét']], o.style, (v) => set('style', v))),
        row('Màu', dots(L.COLORS, o.color, (v) => set('color', v, true), (c) => c[1])), row('Mưa mã', rng(0, 1.6, .1, o.rain, (v) => set('rain', v), 'Mưa mã')), row('Cỡ ký tự', rng(7, 16, 1, o.cell, (v) => set('cell', v), 'Cỡ ký tự')), row('Vị trí', seg([['auto', 'Tự động'], ['center', 'Luôn ở giữa']], M().place, (v) => { M().place = v; place(); saveSoon(); })));
    } else if (kind === 'cosmos') {
      out.push(hint('Con trỏ là một khối lượng: ánh sáng quanh nó bị bẻ cong. Nhấn giữ ở chỗ trống để hút sao thành lỗ đen, thả ra để nổ.'), row('Bầu trời', dots(L.SKIES, o.sky, (v) => set('sky', v, true), (c) => `linear-gradient(135deg, ${c[1]}, ${c[2]})`)), row('Lực hút', rng(0, 2, .1, o.lens, (v) => set('lens', v), 'Lực hút')), row('Nối chòm sao', sw(o.lines, (v) => set('lines', v), 'Nối chòm sao')), row('Thiên hà', sw(o.galaxy, (v) => set('galaxy', v), 'Thiên hà')));
    } else {
      const d = L.SCENES[kind]; out.push(hint(d.note));
      for (const u of typeof d.ui === 'function' ? d.ui({ o, live: cur.inst, toast, refresh: panel, app: appCtx }) : d.ui) {
        const f = (v) => { set(u.k, v, u.repaint); if (u.f) u.f(v); }, l = u.l || '';
        if (u.t === 'hint') out.push(hint(l)); else if (u.t === 'dots') out.push(row(l, dots(u.m, o[u.k], f, d.swatch))); else if (u.t === 'range') out.push(row(l, rng(u.lo, u.hi, u.st, o[u.k] == null ? (u.lo + u.hi) / 2 : o[u.k], f, l))); else if (u.t === 'switch') out.push(row(l, sw(o[u.k], f, l))); else if (u.t === 'seg') out.push(row(l, seg(u.list, o[u.k], f)));
        else if (u.t === 'text') { const i = h('input', { type: 'text', class: 'text-input', maxlength: u.max || 14, placeholder: u.ph || '', 'aria-label': l }); i.value = o[u.k] || ''; i.oninput = () => f(i.value); out.push(row(l, i)); } else if (u.t === 'buttons') out.push(row(l, ...u.list.map(([t, g, main]) => btn(t, g, main))));
      }
    }
    out.push(row('Tốc độ', rng(.3, 2, .1, o.speed, (v) => set('speed', v), 'Tốc độ')));
    out.push(h('div', { class: 'lv-sec' }, h('b', { text: 'Phản ứng theo Claude' })), hint('Cảnh đổi theo việc Claude đang làm ở session đang mở: suy nghĩ, trả lời, sửa code, chạy lệnh, chờ bạn, lỗi, xong.'),
      row('Đổi theo Claude', sw(M().alive, (v) => { M().alive = v; saveSoon(); }, 'Đổi theo Claude')), row('Hiệu ứng khi gửi tin', sw(M().react, (v) => { M().react = v; cur.inst.set({ react: v }); saveSoon(); }, 'Hiệu ứng khi gửi tin')), row('', btn(tryT.length ? 'Dừng xem thử' : 'Xem thử phản ứng', runTry)),
      row('Tiết kiệm máy', sw(M().eco, (v) => { M().eco = v; cur.inst.set({ eco: v }); saveSoon(); }, 'Tiết kiệm máy')), hint('Bật thì vẽ ít khung hình hơn và nhẹ nét hơn, dùng khi chạy pin hoặc máy yếu.'));
    return out;
  }
  // themestore đặt chỗ; gọi không tham số = vẽ lại tại chỗ cũ
  function panel(el) {
    if (el !== undefined) panelEl = el; if (!panelEl || !panelEl.isConnected && el === undefined) return;
    if (!cur) { panelEl.replaceChildren(h('p', { class: 'lv-hint', text: 'Chọn một nền ở trên để dùng và chỉnh.' })); return; }
    if (!cur.inst || !L) { panelEl.replaceChildren(h('p', { class: 'lv-hint', text: 'Máy này không vẽ được nền sống nên chỉ áp màu và ảnh tĩnh.' })); return; }
    const box = panelEl.closest('.ts-list'), y = box ? box.scrollTop : 0; panelEl.replaceChildren(...rows(cur.kind)); if (box) box.scrollTop = y;
  }

  // ---------- Nghe app ----------
  let asleep = false, lookT = 0;
  const sleep = (v) => { asleep = v; if (cur && cur.inst) cur.inst.pause(v); };
  if (api.onWinVis) api.onWinVis((v) => sleep(!v));
  if (api.onMediaLevel) api.onMediaLevel((v) => { if (window.CGAudio) window.CGAudio.level(v); });
  const boot = () => {
    const col = $('#chat-col'), main = $('#main'), inp = $('#input'); if (!col || !main) return;
    new ResizeObserver(() => place()).observe(col); new MutationObserver(() => place()).observe(main, { attributes: true, attributeFilter: ['class'] }); window.addEventListener('resize', () => place());
    if (inp) { inp.addEventListener('input', () => { if (!cur || !cur.inst || cur.kind !== 'matrix') return; const q = inp.getBoundingClientRect(); cur.inst.look({ x: (q.left + Math.min(q.width - 20, 30 + (inp.value.length % 90) * 8)) / innerWidth, y: (q.top + 14) / innerHeight }); clearTimeout(lookT); lookT = setTimeout(() => cur && cur.inst && cur.inst.look(null), 2200); }); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  CG.live = { KINDS, mount, thumb, panel, place, send, toolResult, flush, load, scan, get cur() { return cur; }, get mode() { return lastMode; }, get mine() { return mine; }, useModel: async (name, buf) => { const m = await L.parseModel(name, buf); points(); wear(m.raw, name, name + '|' + buf.byteLength, null, true); }, edit };
})();
