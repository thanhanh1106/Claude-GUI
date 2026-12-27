'use strict';
// Lõi của kho theme: tra theme theo id ("x:<id>") và đổ bảng màu thành biến CSS của app.
// Dùng chung cho cửa sổ chính và cửa sổ xem tách riêng (popout). Dữ liệu: themes-data.js (tạo tự động).
(() => {
  const M = window.CGMau;
  if (!M) return;
  // trang điện thoại không nạp kho theme (194 KB) cho tới khi mở mục chọn theme: chỉ cần tên 20 màu để dựng CSS
  const D = window.CGT || { K: ['bg', 'side', 'surf', 'surf2', 'text', 'text2', 'muted', 'faint', 'border', 'border2', 'acc', 'on', 'user', 'code', 'ok', 'err', 'warn', 'blue', 'pro', 'cyan'], fam: {}, colors: [], scenes: [] };
  const all = new Map();
  for (const s of D.scenes) all.set(s.id, { ...s, kind: 'scene', by: s.src === 'an' ? 'Anthropic' : 'PerspicaciousGuy' });
  for (const [id, name, fam, dark, c, hc] of D.colors) all.set(id, { kind: 'color', id, name, fam, dark, c, hc, by: D.fam[fam] || fam });
  // nền sống (src/live): bảng màu đổi theo lựa chọn của người dùng nên sửa được tại chỗ
  for (const [k, name, dark, c] of window.CGLiveList || []) all.set('live-' + k, { kind: 'live', live: k, id: 'live-' + k, name, by: 'Claude GUI', dark, c, op: .42, blur: 10, rev: 0 });
  function tuneLive(k, c, dark) { const t = all.get('live-' + k); if (t && /^[0-9a-f]{120}$/.test(c || '') && (t.c !== c || !!t.dark !== !!dark)) Object.assign(t, { c, dark: dark ? 1 : 0, rev: t.rev + 1 }); }
  function tuneFrom(settings) { const p = ((((settings || {}).decor || {}).live) || {}).pal || {}; for (const k of Object.keys(p)) if (Array.isArray(p[k])) tuneLive(k, p[k][0], p[k][1]); }
  const get = (theme) => (typeof theme === 'string' && theme.startsWith('x:') && all.get(theme.slice(2))) || null;
  // bảng màu gốc của theme, đã nâng màu chữ cho đủ tương phản (mau.js)
  const pal = (t) => M.docDuoc(Object.fromEntries(D.K.map((k, i) => [k, '#' + t.c.substr(i * 6, 6)])));
  const VARS = { '--bg': 'bg', '--sidebar': 'side', '--surface': 'surf', '--surface-2': 'surf2', '--text': 'text', '--text-2': 'text2', '--muted': 'muted', '--faint': 'faint', '--border': 'border', '--border-strong': 'border2', '--accent': 'acc', '--on-accent': 'on', '--user-bg': 'user', '--code-bg': 'code', '--ok': 'ok', '--err': 'err', '--warn': 'warn', '--blue': 'blue', '--add-fg': 'ok', '--del-fg': 'err', '--logo': 'acc', '--term-bg': 'code' };
  // Viết thành thẻ <style> (không đặt inline) để "Màu nhấn" tự chọn của người dùng vẫn đè lên được
  function css(t, R = ':root[data-theme="x"]') {
    const p = pal(t), a = (c, v) => `color-mix(in srgb, ${c} ${v}%, transparent)`, k = t.dark ? [.3, .25, .55] : [.04, .06, .16];
    const v = Object.entries(VARS).map(([n, x]) => `${n}:${p[x]}`);
    v.push(`color-scheme:${t.dark ? 'dark' : 'light'}`, `--hover:${a(p.text, 7)}`, `--active:${a(p.text, 12)}`, `--accent-hover:color-mix(in srgb, ${p.acc} 84%, ${t.dark ? '#fff' : '#000'})`, `--accent-soft:${a(p.acc, 15)}`,
      `--add-bg:${a(p.ok, 15)}`, `--del-bg:${a(p.err, 15)}`, `--term-sel:${a(p.acc, 28)}`, `--shadow:0 1px 2px rgba(0,0,0,${k[0]}), 0 4px 16px rgba(0,0,0,${k[1]})`, `--shadow-lg:0 10px 40px rgba(0,0,0,${k[2]})`);
    if (t.kind !== 'color') v.push(`--gl:${Math.round(Math.min(.92, t.op + .16) * 100)}%`, `--gb:${Math.max(6, t.blur)}px`);
    const hl = [['keyword,.hljs-doctag,.hljs-template-tag,.hljs-template-variable,.hljs-type.hljs-keyword,.hljs-selector-tag', p.pro], ['string,.hljs-regexp,.hljs-addition,.hljs-quote', p.ok], ['number,.hljs-literal,.hljs-symbol,.hljs-bullet,.hljs-meta', p.warn], ['title,.hljs-section,.hljs-name,.hljs-link', p.blue],
      ['type,.hljs-built_in,.hljs-attr,.hljs-attribute,.hljs-variable,.hljs-selector-class,.hljs-selector-id,.hljs-selector-attr,.hljs-selector-pseudo', p.cyan], ['deletion', p.err], ['comment', p.muted]];
    return `${R}{${v.join(';')}}\n${R} .hljs{color:${p.text}}\n` + hl.map(([s, c]) => s.split(',').map((x) => `${R} .hljs ${x.startsWith('.') ? x : '.hljs-' + x}`).join(',') + `{color:${c}}`).join('\n') + `\n${R} .hljs .hljs-addition,${R} .hljs .hljs-deletion{background:none}`;
  }
  // Bật theme của kho; trả về theme (null nếu id không có → nơi gọi dùng chủ đề sẵn có)
  let tag = null;
  function use(theme) {
    const t = get(theme);
    if (!t) { if (tag) tag.textContent = ''; return null; }
    if (!tag) { tag = document.createElement('style'); tag.id = 'x-theme'; document.head.append(tag); }
    tag.textContent = css(t);
    document.documentElement.dataset.theme = 'x';
    return t;
  }
  // 16 màu terminal lấy từ bảng màu của theme
  function ansi(t) {
    const p = pal(t), b = { black: t.dark ? p.surf2 : p.text, red: p.err, green: p.ok, yellow: p.warn, blue: p.blue, magenta: p.pro, cyan: p.cyan, white: t.dark ? p.text2 : p.muted }, o = {};
    for (const [k, v] of Object.entries(b)) { o[k] = v; o['bright' + k[0].toUpperCase() + k.slice(1)] = k === 'black' ? p.muted : k === 'white' ? (t.dark ? p.text : p.text2) : v; }
    return o;
  }
  // theme do mod đặt (settings.modThemes): cảnh nằm trong thư mục dữ liệu của app
  function addMod(t) { if (t && t.id && /^[0-9a-f]{120}$/.test(t.c || '')) all.set(t.id, { kind: t.svg ? 'scene' : 'color', id: t.id, name: t.name, by: t.by, fam: 'mod', cat: ['mod'], dark: t.dark, c: t.c, op: .5, blur: 12, mod: 1, src: t.svg ? 'file:///' + encodeURI(t.svg.replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F') : '', at: t.at }); }
  window.CGTheme = { css, addMod, tuneLive, tuneFrom, all, get, pal, use, ansi, fam: D.fam };
})();
