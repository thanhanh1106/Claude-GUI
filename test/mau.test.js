'use strict';
// Chữ phải đọc được trên mọi theme: kho theme, kiểu giao diện, chủ đề có sẵn. Mức theo WCAG AA (4.5:1).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), M = require('../src/mau'), SK = require('../src/skin/list');
const src = path.join(__dirname, '../src');
global.window = global.window || {}; require('../src/themes-data.js');
const D = global.window.CGT, CHU = ['text', 'text2', 'muted', 'faint', 'acc', 'ok', 'err', 'warn', 'blue', 'pro', 'cyan'], cung = (p) => ['bg', 'side', 'surf', 'surf2'].map((k) => p[k]).filter((n) => n && (M.lum(p.text) >= M.lum(n)) === (M.lum(p.text) >= M.lum(p.bg)) && M.ratio(p.text, n) >= 2.5);
const soat = (ten, p) => { const o = M.docDuoc(p), sai = []; for (const k of CHU) if (o[k] && M.thap(o[k], cung(p)) < 4.5) sai.push(`${ten} ${k} ${M.thap(o[k], cung(p)).toFixed(2)}`); if (o.on && M.ratio(o.on, o.acc) < 4.5) sai.push(`${ten} on ${M.ratio(o.on, o.acc).toFixed(2)}`); if (o.user && M.ratio(o.text, o.user) < 4.5) sai.push(`${ten} user`); return sai; };
test('màu: mọi theme trong kho đều đủ tương phản sau khi nâng', () => {
  const sai = [...D.colors.map((x) => [x[0], x[4]]), ...D.scenes.map((x) => [x.id, x.c])].flatMap(([id, c]) => soat(id, Object.fromEntries(D.K.map((k, i) => [k, '#' + c.substr(i * 6, 6)]))));
  assert.deepEqual(sai, []);
});
test('màu: mọi kiểu giao diện và biến thể đều đủ tương phản', () => {
  assert.deepEqual(SK.L.flatMap((k) => Object.entries(k.v).flatMap(([v, b]) => [...soat(`${k.id}.${v}`, SK.pal(b)), ...(b.ben ? soat(`${k.id}.${v} thanh bên`, SK.pal(b, 'ben')) : [])])), []);
});
test('màu: chủ đề có sẵn viết trong CSS đã đủ tương phản', () => {
  const TEN = { bg: 'bg', side: 'sidebar', surf: 'surface', surf2: 'surface-2', text: 'text', text2: 'text-2', muted: 'muted', faint: 'faint', acc: 'accent', ok: 'ok', err: 'err', warn: 'warn', blue: 'blue' }, sai = [];
  for (const f of ['themes.css', 'styles.css']) for (const m of fs.readFileSync(path.join(src, f), 'utf8').matchAll(/(:root(?:\[data-theme="[^"]+"\])?)\s*\{([^}]*)\}/g)) {
    const g = (k) => (m[2].match(new RegExp(`--${k}:\\s*(#[0-9a-fA-F]{6})\\b`)) || [])[1], p = Object.fromEntries(Object.entries(TEN).map(([k, v]) => [k, g(v)]).filter((x) => x[1])); if (!p.bg || !p.text) continue;
    for (const k of CHU) if (p[k] && M.thap(p[k], cung(p)) < 4.5) sai.push(`${m[1]} ${k} ${M.thap(p[k], cung(p)).toFixed(2)}`);
  }
  assert.deepEqual(sai, []);
});
test('màu: chữ trên mảng màu nhấn không cứng trắng; không có chữ dưới 11px', () => {
  const sai = [];
  for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.css'))) {
    const s = fs.readFileSync(path.join(src, f), 'utf8');
    for (const m of s.matchAll(/[^{}]*\{[^{}]*background: var\(--accent[^{}]*\}/g)) if (/[^-]color: (#fff|white)\b/.test(m[0])) sai.push(`${f}: ${m[0].trim().slice(0, 80)}`);
    for (const m of s.matchAll(/font(?:-size)?:[^;{}]*?\b(\d+(?:\.\d+)?)px/g)) if (+m[1] < 11) sai.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(sai, []);
});
test('màu: nâng giữ nguyên màu đã đủ rõ, đẩy đúng chiều sáng tối', () => {
  const p = { bg: '#202020', side: '#1a1a1a', surf: '#2a2a2a', surf2: '#262626', text: '#ffffff', muted: '#666666', acc: '#ffcc00', on: '#111111' }, o = M.docDuoc(p);
  assert.equal(o.acc, '#ffcc00'); assert.equal(o.on, '#111111'); assert.ok(M.lum(o.muted) > M.lum(p.muted));
  const s = M.docDuoc({ bg: '#ffffff', side: '#f4f4f4', surf: '#ffffff', surf2: '#f0f0f0', text: '#111111', muted: '#bbbbbb' }); assert.ok(M.lum(s.muted) < M.lum('#bbbbbb'));
});
