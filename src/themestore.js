'use strict';
// Kho theme: 9 nền sống (src/live) + 134 theme có cảnh động + 908 bộ màu, mở thành ngăn bên phải để vừa xem vừa chọn.
// Chọn = áp ngay và lưu. Theme có cảnh riêng / tương phản cao thì ảnh nền của người dùng tạm tắt, về bộ màu là tự bật lại.
(() => {
  const api = window.api, CG = window.CG, T = window.CGTheme;
  if (!T) return;
  const { $, h, svg, toast } = CG;
  const S = () => CG.S, dc = () => CG.decor.cfg(true);
  const lite = () => !!(S().settings && S().settings.liteMode);

  // ---------- Theme đang dùng ----------
  let cur = null, rev = 0; // theme của kho đang áp (null = chủ đề có sẵn của app); rev: lần đổi màu của nền sống
  const isScene = (t) => !!t && (t.kind === 'scene' || t.kind === 'live');
  const scene = () => (isScene(cur) && !lite() ? cur : null);
  const hidesWall = () => !!cur && (isScene(cur) || !!cur.hc);

  // Lớp cảnh nằm trong #bg-layer (decor.js gọi). SVG nạp qua <img> nên mã bên trong tệp không chạy được.
  let key = '', tok = 0;
  function drawScene(host, t, still) {
    const k = t ? t.id + '|' + (still ? 1 : 0) : '';
    if (k === key) return;
    key = k; const my = ++tok, old = [...host.children];
    const drop = () => old.forEach((o) => { o.classList.remove('in'); setTimeout(() => { if (o._free) o._free(); o.remove(); }, 750); });
    if (!t) { drop(); return; }
    if (t.live) { if (CG.live) CG.live.mount(host, t, still, () => my === tok, drop); else drop(); return; }
    const lay = h('div', { class: 'sc-lay' }), im = new Image(); im.alt = ''; im.style.colorScheme = t.dark ? 'dark' : 'light';
    im.onload = () => {
      if (my !== tok) return;
      if (still) { const c = h('canvas', { width: 1920, height: 1080 }); c.getContext('2d').drawImage(im, 0, 0, 1920, 1080); lay.append(c); } else lay.append(im);
      host.append(lay); lay.getBoundingClientRect(); lay.classList.add('in'); drop();
    };
    im.onerror = () => { if (my === tok) { drop(); toast('Không mở được cảnh của theme ' + t.name + '.', true); } };
    im.src = sceneUrl(t);
  }
  const sceneUrl = (t) => (t.mod ? t.src + '?' + (t.at || 0) : `../assets/themes/scenes/${t.id}.svg`), thumbUrl = (t) => (t.live ? `../assets/live/${t.live}.jpg` : t.mod ? sceneUrl(t) : `../assets/themes/thumbs/${t.id}.webp`);

  // theme do mod đặt, đã lưu trong settings.modThemes
  let modsIn = false;
  function loadMods() { if (modsIn || !S().settings) return; modsIn = true; Object.values(S().settings.modThemes || {}).forEach(T.addMod); T.tuneFrom(S().settings); LISTS = null; }
  function addMod(t) { T.addMod(t); LISTS = null; if (cur && cur.id === t.id) cur = null; if (dock) { groups(); list(); } }
  async function dropMod(ids) { if (!ids.length) return; const left = { ...(S().settings.modThemes || {}) }; ids.forEach((id) => { delete left[id]; T.all.delete(id); }); LISTS = null; await CG.saveSettings({ modThemes: left }); if (cur && ids.includes(cur.id)) { cur = null; pick('system', true); } }

  // app.js gọi mỗi khi đổi chủ đề; trả về theme của kho (null = dùng chủ đề có sẵn)
  function use(theme) {
    loadMods();
    const t = T.get(theme);
    if (t !== cur || (t && (document.documentElement.dataset.theme !== 'x' || (t.rev || 0) !== rev))) { T.use(theme); cur = t; rev = t ? t.rev || 0 : 0; }
    return t;
  }

  // ---------- Chọn theme ----------
  let saveT = 0, pend = null;
  const curId = () => (S().settings ? CG.decor.resolveTheme(S().settings.theme || 'system') : 'system');
  function flush() { clearTimeout(saveT); if (!pend) return Promise.resolve(); const p = pend; pend = null; return CG.saveSettings(p); }
  function pick(id, quiet) {
    const s = S().settings, at = dc().autoTheme, was = hidesWall();
    if (at.on) { const slot = CG.decor.autoDay() ? 'light' : 'dark', decor = { ...(s.decor || {}), autoTheme: { ...at, [slot]: id } }; S().settings = { ...s, decor }; pend = { decor }; }
    else { S().settings = { ...s, theme: id }; pend = { theme: id }; }
    CG.applyTheme(S().settings.theme); const moi = T.get(id); if (!quiet && CG.skin && CG.skin.on() && moi && moi.kind === 'color') CG.skin.nhanTheme();
    clearTimeout(saveT); saveT = setTimeout(flush, 300); // lướt nhanh bằng phím: chỉ lưu cái cuối
    if (!quiet && dc().bg && !lite()) {
      if (hidesWall() && !was) toast(cur.hc ? 'Ảnh nền tạm tắt: theme tương phản cao cần nền trơn.' : 'Ảnh nền tạm tắt: theme này có cảnh riêng.');
      else if (!hidesWall() && was) toast('Ảnh nền của bạn đã bật lại.');
    }
    foot(); mark();
  }

  const favs = () => (dc().themeFav || []).filter((id) => T.get(id));
  function fav(id) { const L = favs(); return CG.decor.save({ themeFav: L.includes(id) ? L.filter((x) => x !== id) : [...L, id] }); }
  // Cho trang Cài đặt: theme đã ★ và theme đang dùng, dạng [id, tên, màu xem trước]
  function forSettings(extra = []) {
    const s = S().settings, at = dc().autoTheme, ids = new Set([...favs(), s.theme, at.light, at.dark, ...extra].filter((id) => T.get(id)));
    return [...ids].map((id) => { const t = T.get(id), p = T.pal(t); return [id, t.name, { bg: p.bg, side: p.side, surf: p.surf, acc: p.acc, text: p.text }, t]; });
  }

  // ---------- Ngăn kho theme ----------
  const CATS = [['', 'Mọi cảnh'], ['mod', 'Từ mod'], ['noel', 'Noel & mùa đông'], ['vutru', 'Vũ trụ'], ['thanhpho', 'Phố & phòng'], ['bien', 'Biển & hồ'], ['thiennhien', 'Thiên nhiên & khác'], ['code', 'Dân code'], ['kinhdi', 'Kinh dị']];
  const FIRST = ['pg-koi-pond', 'pg-sleigh-night', 'pg-black-hole', 'pg-neon-rain', 'pg-tree-hearth', 'an-night-reef', 'pg-village-night', 'pg-spiral-galaxy', 'pg-pixel-cafe', 'pg-ukiyo-e-wave', 'an-aurora', 'pg-code-rain', 'pg-lantern-festival', 'pg-forest-trail', 'an-deep-water', 'pg-christmas-market'];
  const FF = ['tokyo-night', 'catppuccin', 'rose-pine', 'night-owl', 'dracula', 'synthwave-84', 'ayu', 'one-dark-pro', 'github', 'gruvbox', 'kanagawa', 'everforest', 'nord', 'noctis', 'perspicaciousguy'];
  const rank = (id) => { const i = FIRST.indexOf(id); return i < 0 ? 99 : i; }, fr = (f) => { const i = FF.indexOf(f); return f === 'tinted' ? 300 : f === 'community' ? 200 : i < 0 ? 100 : i; };
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  let LISTS = null;
  const lists = () => LISTS || (LISTS = { live: [...T.all.values()].filter((t) => t.kind === 'live'), scene: [...T.all.values()].filter((t) => t.kind === 'scene').sort((a, b) => (b.mod || 0) - (a.mod || 0) || rank(a.id) - rank(b.id) || a.name.localeCompare(b.name)),
    color: [...T.all.values()].filter((t) => t.kind === 'color').sort((a, b) => fr(a.fam) - fr(b.fam) || a.by.localeCompare(b.by) || a.name.localeCompare(b.name)) });
  const ui = { tab: 'live', q: '', mode: '', grp: '' };
  let dock = null, els = {}, view = [], shown = 0, io = null, before = null;

  const seg = (opts, val, on) => { const b = h('div', { class: 'seg' }); for (const [v, l] of opts) b.append(h('button', { class: v === val ? 'on' : '', text: l, 'data-v': v, onclick: () => { [...b.children].forEach((x) => x.classList.toggle('on', x.dataset.v === v)); on(v); } })); return b; };
  const mini = (t) => {
    const p = T.pal(t), b = (w, c) => h('b', { class: w || '', style: { background: c || p.text } }), dot = () => h('i', { style: { background: p.acc } });
    return h('div', { class: 'tp', style: { background: p.bg } }, h('div', { class: 'tp-side', style: { background: p.side } }, dot(), b(), b()), h('div', { class: 'tp-main' }, b('w70'), b('w90'), b('w50', p.ok), h('div', { class: 'tp-box', style: { background: p.surf } }, dot())));
  };
  function thumb(t) {
    if (!isScene(t)) return mini(t);
    const im = h('img', { alt: '', loading: 'lazy', src: thumbUrl(t) }), w = h('div', { class: 'sc-img' }, im); let tm;
    if (t.live) return w;
    w.onmouseenter = () => { if (!CG.decor.cfg().reduceMotion) tm = setTimeout(() => { im.src = sceneUrl(t); }, 250); }; // rê chuột: cảnh chạy thử
    w.onmouseleave = () => { clearTimeout(tm); im.src = thumbUrl(t); };
    return w;
  }
  function card(t) {
    const id = 'x:' + t.id, isF = favs().includes(id);
    const star = h('span', { class: 'ts-star' + (isF ? ' on' : ''), role: 'button', title: 'Yêu thích: hiện luôn trong Cài đặt › Giao diện', text: isF ? '★' : '☆' });
    star.onclick = async (e) => { e.stopPropagation(); await fav(id); const on = favs().includes(id); star.classList.toggle('on', on); star.textContent = on ? '★' : '☆'; if (ui.tab === 'fav') list(); };
    return h('button', { class: 'theme-card', 'data-id': id, title: t.name + ' · ' + t.by, onclick: () => pick(id) }, thumb(t), h('span', { class: 'tc-name' }, h('span', { class: 'ellipsis', text: t.name }), star), h('div', { class: 'ts-by', text: t.by }));
  }
  function mark() { if (!dock) return; const id = curId(); dock.querySelectorAll('.theme-card').forEach((c) => c.classList.toggle('on', c.dataset.id === id)); }
  function more() { const f = document.createDocumentFragment(); for (const t of view.slice(shown, shown + 40)) f.append(card(t)); shown += 40; els.grid.append(f); mark(); }
  function groups() {
    const sel = els.grp; sel.replaceChildren(); const add = (v, l) => sel.append(h('option', { value: v, text: l }));
    if (ui.tab === 'scene') CATS.forEach(([v, l]) => add(v, l));
    else { add('', 'Mọi họ màu'); const n = new Map(); lists().color.forEach((c) => n.set(c.fam, (n.get(c.fam) || 0) + 1)); for (const [f, k] of n) add(f, `${T.fam[f] || f} (${k})`); }
    sel.value = ui.grp; sel.classList.toggle('hidden', ui.tab === 'fav' || ui.tab === 'live');
  }
  function list() {
    const q = norm(ui.q.trim()), L = ui.tab === 'fav' ? favs().map((id) => T.get(id)) : lists()[ui.tab];
    view = L.filter((t) => (!q || ui.tab === 'live' || norm(t.name + ' ' + t.by).includes(q)) && (ui.mode === '' || ui.tab === 'live' || String(t.dark ? 1 : 0) === ui.mode) && (!ui.grp || ui.tab === 'fav' || (t.cat ? t.cat.includes(ui.grp) : t.fam === ui.grp)));
    if (io) io.disconnect();
    els.cnt.textContent = view.length + (ui.tab === 'live' ? ' nền' : ' theme'); els.tools.classList.toggle('hidden', ui.tab === 'live'); els.list.classList.toggle('live', ui.tab === 'live'); els.list.scrollTop = 0; shown = 0;
    if (!view.length) { els.list.replaceChildren(h('div', { class: 'ts-none', text: ui.tab === 'fav' && !favs().length ? 'Chưa có theme yêu thích. Bấm ☆ trên một theme để thêm vào đây.' : 'Không có theme nào khớp. Thử bỏ bớt bộ lọc.' })); return; }
    const end = h('div', { style: { height: '1px' } }); els.grid = h('div', { class: 'theme-grid' }); els.list.replaceChildren(els.grid, end); more();
    if (ui.tab === 'live') { const p = h('div', { class: 'lv-panel' }); els.list.append(p); if (CG.live) CG.live.panel(p); return; }
    if (CG.live) CG.live.panel(null);
    io = new IntersectionObserver((e) => { if (e[0].isIntersecting && shown < view.length) { more(); io.unobserve(end); io.observe(end); } }, { root: els.list, rootMargin: '400px' }); io.observe(end);
  }
  function go(t) {
    if (!t) return; pick('x:' + t.id, true); while (shown < view.length && view.indexOf(t) >= shown) more();
    const c = els.grid && els.grid.querySelector(`[data-id="${CSS.escape('x:' + t.id)}"]`); if (c) c.scrollIntoView({ block: 'nearest' });
  }
  function step(d) { const id = curId(), i = view.findIndex((t) => 'x:' + t.id === id); if (view.length) go(view[i < 0 ? (d > 0 ? 0 : view.length - 1) : (i + d + view.length) % view.length]); }
  function foot() {
    if (!dock) return;
    const c = dc(), at = c.autoTheme, sc = isScene(cur);
    const line = !c.bg ? 'Chưa đặt ảnh nền.' : lite() ? 'Ảnh nền đang tắt vì bật chế độ nhẹ.' : sc ? 'Ảnh nền tạm tắt vì theme này có cảnh riêng. Chọn một bộ màu là tự bật lại.' : cur && cur.hc ? 'Ảnh nền tạm tắt vì theme tương phản cao cần nền trơn.' : 'Ảnh nền của bạn đang hiện cùng theme này.';
    const str = h('input', { type: 'range', min: 40, max: 100, value: c.sceneStr || 88, class: 'plain-range' }), out = h('span', { class: 'muted', text: (c.sceneStr || 88) + '%' });
    str.oninput = () => { out.textContent = str.value + '%'; document.documentElement.style.setProperty('--bg-veil', String(1 - str.value / 100)); };
    str.onchange = () => CG.decor.save({ sceneStr: +str.value });
    const mv = h('input', { type: 'checkbox' }); mv.checked = c.sceneMove !== false; mv.disabled = !!c.reduceMotion; mv.onchange = () => CG.decor.save({ sceneMove: mv.checked });
    els.foot.replaceChildren(...[
      h('div', { class: 'ln' }, h('b', { class: 'ellipsis', text: cur ? cur.name : 'Chủ đề có sẵn của app' }), h('span', { class: 'spacer' }), before && before !== curId() ? h('button', { class: 'btn sm', text: 'Về theme lúc nãy', title: 'Trở lại theme đang dùng lúc mở kho', onclick: () => pick(before) }) : null),
      sc && !lite() ? h('div', { class: 'ln' }, h('span', { text: 'Độ rõ cảnh' }), h('span', { class: 'spacer' }), str, out) : null,
      sc && !lite() ? h('div', { class: 'ln' }, h('span', { text: 'Cho cảnh chuyển động' }), h('span', { class: 'spacer' }), c.reduceMotion ? h('span', { class: 'muted', text: 'đang bật Giảm hiệu ứng' }) : null, h('label', { class: 'switch' }, mv, h('span', { class: 'slider' }))) : null,
      sc && lite() ? h('div', { class: 'muted', text: 'Chế độ nhẹ đang bật nên chỉ áp màu, không vẽ cảnh.' }) : null,
      h('div', { class: 'muted', text: line + (at.on ? ` Đang tự đổi theo giờ: theme chọn ở đây dùng cho ${CG.decor.autoDay() ? 'ban ngày' : 'buổi tối'}.` : '') })].filter(Boolean));
  }
  function build() {
    const q = h('input', { type: 'search', class: 'text-input', placeholder: 'Tìm theme…', spellcheck: 'false' }); q.oninput = () => { ui.q = q.value; list(); };
    els = { cnt: h('span', { class: 'muted' }), list: h('div', { class: 'ts-list' }), foot: h('div', { class: 'ts-foot' }), grp: h('select', { class: 'st-select', onchange: (e) => { ui.grp = e.target.value; list(); } }), q };
    const btn = (n, title, on) => h('button', { class: 'icon-btn', title, onclick: on }, n);
    dock = h('aside', { id: 'theme-dock' },
      h('div', { class: 'ts-head' }, h('b', { text: 'Kho theme' }), els.cnt, h('span', { class: 'spacer' }), btn('‹', 'Theme trước (←)', () => step(-1)), btn('›', 'Theme sau (→)', () => step(1)), btn('⤨', 'Chọn ngẫu nhiên', () => go(view[Math.floor(Math.random() * view.length)])),
        h('button', { class: 'icon-btn', html: svg('x', 17), title: 'Đóng (Esc)', onclick: close })),
      h('div', { class: 'ts-tabs' }, seg([['live', 'Nền sống'], ['scene', 'Cảnh động'], ['color', 'Bộ màu'], ['fav', '★ Đã lưu']], ui.tab, (v) => { ui.tab = v; ui.grp = ''; groups(); list(); })),
      els.tools = h('div', { class: 'ts-tools' }, q, els.grp, seg([['', 'Tất cả'], ['1', 'Tối'], ['0', 'Sáng']], ui.mode, (v) => { ui.mode = v; list(); })),
      els.list, els.foot);
    dock.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
    });
    $('#app').append(dock); groups(); list(); foot();
  }
  function open() { if (CG.closeSettings && $('#settings-root').firstChild) CG.closeSettings(); if (dock) return; before = curId(); if (cur) ui.tab = cur.kind; build(); setTimeout(() => dock && dock.querySelector('.ts-tabs button.on').focus({ preventScroll: true }), 260); }
  function close() { if (io) io.disconnect(); if (dock) dock.remove(); dock = null; view = []; if (CG.live) { CG.live.panel(null); CG.live.flush(); } flush(); }

  CG.themes = { addMod, dropMod, use, scene, hidesWall, drawScene, pick, open, close, forSettings, fav, foot, thumb, get cur() { return cur; }, count: T.all.size };
})();
