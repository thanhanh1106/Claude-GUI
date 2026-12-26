'use strict';
// Tách / ghép tệp đang xung đột. Thuần chữ, không đụng DOM hay git, để test được.
(() => {
  // → { eol, segs: [{ t: 'ok', lines } | { t: 'cf', a, b, base, la, lb }] }
  function parse(text) {
    const eol = /\r\n/.test(text) ? '\r\n' : '\n', ls = text.split(/\r?\n/), segs = []; let ok = [], i = 0;
    const day = () => { if (ok.length) { segs.push({ t: 'ok', lines: ok }); ok = []; } };
    while (i < ls.length) {
      const m = /^<{7}(?: (.*))?$/.exec(ls[i]);
      if (!m) { ok.push(ls[i++]); continue; }
      // cần đủ dấu mở, giữa, đóng; thiếu thì coi là chữ thường (tài liệu nói về git chẳng hạn)
      const c = { t: 'cf', a: [], b: [], base: null, la: m[1] || '', lb: '' }; let j = i + 1, o = 'a', du = false;
      for (; j < ls.length; j++) {
        const l = ls[j];
        if (o === 'a' && /^\|{7}/.test(l)) { o = 'base'; c.base = []; } else if (o !== 'b' && /^={7}$/.test(l)) o = 'b';
        else if (o === 'b' && /^>{7}/.test(l)) { c.lb = l.slice(8); du = true; break; } else if (/^<{7} /.test(l)) break; else c[o].push(l);
      }
      if (!du) { ok.push(ls[i++]); continue; }
      day(); segs.push(c); i = j + 1;
    }
    day(); return { eol, segs };
  }
  const bang = (x, y) => x.length === y.length && x.every((l, i) => l === y[i]), gon = (x) => x.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // chỗ dễ: hai bên giống nhau, chỉ khác khoảng trắng, hoặc một bên không đổi so với bản gốc
  function easy(c) {
    if (bang(c.a, c.b)) return { pick: 'a', why: 'Hai bên giống hệt nhau' };
    if (c.base) { if (bang(c.a, c.base)) return { pick: 'b', why: 'Chỉ một bên có sửa' }; if (bang(c.b, c.base)) return { pick: 'a', why: 'Chỉ một bên có sửa' }; }
    if (bang(gon(c.a), gon(c.b))) return { pick: 'a', why: 'Chỉ khác khoảng trắng' };
    if (!gon(c.a).length) return { pick: 'b', why: 'Một bên để trống' }; if (!gon(c.b).length) return { pick: 'a', why: 'Một bên để trống' };
    return null;
  }
  const PICK = { a: (c) => c.a, b: (c) => c.b, ab: (c) => [...c.a, ...c.b], ba: (c) => [...c.b, ...c.a], none: () => [] };
  // sel[k]: 'a' | 'b' | 'ab' | 'ba' | 'none' | { text } ; chưa chọn → giữ nguyên dấu xung đột
  function build(p, sel) {
    let k = 0; const out = [];
    for (const s of p.segs) {
      if (s.t === 'ok') { out.push(...s.lines); continue; }
      const c = sel[k++];
      if (c && typeof c === 'object') out.push(...(c.text === '' ? [] : c.text.split(/\r?\n/)));
      else if (c && PICK[c]) out.push(...PICK[c](s));
      else out.push('<<<<<<< ' + s.la, ...s.a, ...(s.base ? ['|||||||', ...s.base] : []), '=======', ...s.b, '>>>>>>> ' + s.lb);
    }
    return out.join(p.eol);
  }
  const conflicts = (p) => p.segs.filter((s) => s.t === 'cf');
  const api = { parse, build, easy, conflicts, PICK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.CGConflict = api;
})();
