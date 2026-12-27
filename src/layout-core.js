'use strict';
// Lõi của layout tự xếp, không đụng DOM: cây chia ngang / dọc, lá là một nhóm tab. Dùng cho layout.js và test.
// nút chia: { dir: 'row' | 'col', size: [phần trăm…], kids: [nút…] } · nhóm tab: { tabs: ['chat', 'prev'…], on: 'chat' }
((root, make) => { if (typeof module === 'object' && module.exports) module.exports = make(); else root.CGLayoutCore = make(); })(typeof self !== 'undefined' ? self : this, () => {
  const PANES = ['sess', 'chat', 'chat2', 'chat3', 'chat4', 'prev', 'ct', 'term', 'nb', 'kb', 'auto', 'mod', 'tm'], CHATS = ['chat', 'chat2', 'chat3', 'chat4'];
  const GAP = 6, MINW = 190, MINH = 96, HEAD = 32;
  const g = (...tabs) => ({ tabs, on: tabs[0] }), row = (size, ...kids) => ({ dir: 'row', size, kids }), col = (size, ...kids) => ({ dir: 'col', size, kids });
  const PRESETS = [
    { id: '', name: 'Mặc định', why: 'Như trước giờ: danh sách, chat, Preview mở bên phải.', tree: row([20, 46, 34], g('sess'), g('chat'), g('prev')) },
    { id: 'tap-trung', name: 'Tập trung', why: 'Chỉ còn chat. Hợp lúc bàn ý tưởng.', tree: g('chat') },
    { id: 'soat-code', name: 'Soát code', why: 'Tệp và thay đổi chiếm chỗ lớn nhất, chat ngay bên cạnh.', tree: row([42, 24, 34], g('prev'), g('ct'), col([70, 30], g('chat'), g('term'))) },
    { id: 'dung-ui', name: 'Dựng UI', why: 'Trang đang làm ở giữa, chat thành cột hẹp.', tree: row([70, 30], col([77, 23], g('prev'), g('term')), g('chat')) },
    { id: 'chi-huy', name: 'Chỉ huy', why: 'Bảng Kanban ở trên, việc cần trả lời ở dưới.', tree: col([48, 52], g('kb'), row([56, 44], g('chat', 'chat2', 'chat3'), g('auto'))) },
    { id: 'unity', name: 'Kiểu Unity', why: 'Chat và terminal nằm đáy như Console.', tree: col([55, 45], row([20, 52, 28], g('sess'), g('prev'), g('ct')), g('chat', 'term')) },
    { id: 'bon-session', name: 'Bốn session', why: 'Trông bốn việc cùng lúc.', tree: row([50, 50], col([50, 50], g('chat'), g('chat3')), col([50, 50], g('chat2'), g('chat4'))) },
    { id: 'sieu-rong', name: 'Siêu rộng', why: 'Năm cột cho màn hình 21:9 trở lên.', tree: row([14, 25, 21, 22, 18], g('sess'), g('chat'), g('chat2'), g('prev'), col([62, 38], g('ct'), g('term'))) },
    { id: 'man-doc', name: 'Màn hình dọc', why: 'Xếp chồng cho màn hình xoay đứng.', tree: col([32, 44, 24], g('prev', 'ct'), g('chat'), g('sess', 'term')) },
    { id: 'keo-tep', name: 'Kéo tệp', why: 'Thư mục máy ở góc dưới phải, kéo thẳng tệp vào chat.', tree: row([18, 50, 32], g('sess'), g('chat'), col([55, 45], g('prev'), g('tm', 'term'))) },
  ];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const isChat = (id) => CHATS.includes(id), sum = (a) => a.reduce((x, y) => x + y, 0);
  const groups = (n, out = []) => { if (!n) return out; if (n.tabs) out.push(n); else n.kids.forEach((k) => groups(k, out)); return out; };
  const ids = (t) => groups(t).flatMap((x) => x.tabs);
  const groupOf = (t, id) => groups(t).find((x) => x.tabs.includes(id)) || null;
  const parentOf = (t, node) => { if (!t || t.tabs) return null; if (t.kids.includes(node)) return t; for (const k of t.kids) { const p = parentOf(k, node); if (p) return p; } return null; };
  // bỏ nhóm rỗng, trải phẳng các nút chia lồng cùng chiều
  function clean(n) {
    if (!n) return null; if (n.tabs) return n.tabs.length ? n : null;
    const kids = [], size = [];
    n.kids.forEach((k, i) => { const c = clean(k); if (!c) return; if (c.dir === n.dir) { const s = sum(c.size); c.kids.forEach((x, j) => { kids.push(x); size.push((n.size[i] * c.size[j]) / s); }); } else { kids.push(c); size.push(n.size[i]); } });
    return kids.length > 1 ? { dir: n.dir, size, kids } : kids[0] || null;
  }
  // chỉ giữ các khung đang mở; mỗi nhóm trỏ về nhóm gốc (goc) để kéo thả / đổi cỡ sửa đúng cây thật, và giữ chỗ cho khung đang đóng
  function open(n, mo) {
    if (!n) return null;
    if (n.tabs) { const t = n.tabs.filter(mo); return t.length ? { tabs: t, on: t.includes(n.on) ? n.on : t[0], goc: n } : null; }
    const kids = [], size = [], cho = []; n.kids.forEach((k, i) => { const c = open(k, mo); if (c) { kids.push(c); size.push(n.size[i]); cho.push(i); } });
    return kids.length > 1 ? { dir: n.dir, size, kids, goc: n, cho } : kids[0] || null;
  }
  // cây đọc từ cài đặt: bỏ khung lạ, khung trùng, số hỏng; luôn có khung chat
  function valid(t) {
    const co = new Set(), f = (n) => { if (!n || typeof n !== 'object') return null; if (Array.isArray(n.tabs)) { const tabs = n.tabs.filter((x) => PANES.includes(x) && !co.has(x) && co.add(x)); return { tabs, on: tabs.includes(n.on) ? n.on : tabs[0] }; } if ((n.dir !== 'row' && n.dir !== 'col') || !Array.isArray(n.kids)) return null; const kids = [], size = []; n.kids.forEach((k, i) => { const c = f(k); if (c) { kids.push(c); const s = n.size && +n.size[i]; size.push(s > 0 && isFinite(s) ? s : 20); } }); return { dir: n.dir, size, kids }; };
    const r = clean(f(t)); if (!r) return g('chat'); return co.has('chat') ? r : row([40, 60], g('chat'), r);
  }
  const shape = (n) => { if (!n) return ''; if (n.tabs) return n.tabs.join('+'); const s = sum(n.size); return `${n.dir}(${n.kids.map((k, i) => Math.round((n.size[i] / s) * 50) + ':' + shape(k)).join(',')})`; };
  // mọi hàm dời khung sửa hộp { tree }
  function detach(o, id) { const x = groupOf(o.tree, id); if (!x) return; x.tabs = x.tabs.filter((t) => t !== id); if (x.on === id) x.on = x.tabs[0]; }
  function beside(o, target, side, node, pct = 50) {
    const dir = side === 'left' || side === 'right' ? 'row' : 'col', after = side === 'right' || side === 'bottom', p = parentOf(o.tree, target);
    if (p && p.dir === dir) { const i = p.kids.indexOf(target), v = (p.size[i] * pct) / 100; p.size[i] -= v; p.kids.splice(i + (after ? 1 : 0), 0, node); p.size.splice(i + (after ? 1 : 0), 0, v); return; }
    const s = { dir, size: after ? [100 - pct, pct] : [pct, 100 - pct], kids: after ? [target, node] : [node, target] }; if (p) p.kids[p.kids.indexOf(target)] = s; else o.tree = s;
  }
  function edge(o, side, node, pct = 26) {
    const dir = side === 'left' || side === 'right' ? 'row' : 'col', after = side === 'right' || side === 'bottom', r = o.tree;
    if (!r) { o.tree = node; return; }
    if (r.dir === dir) { const v = (sum(r.size) * pct) / (100 - pct); if (after) { r.kids.push(node); r.size.push(v); } else { r.kids.unshift(node); r.size.unshift(v); } } else o.tree = { dir, size: after ? [100 - pct, pct] : [pct, 100 - pct], kids: after ? [r, node] : [node, r] };
  }
  // góc cửa sổ (tl, tr, bl, br): tìm nhóm đang nằm ở góc đó. Nhóm chiếm hết bề ngang thì cắt một phần bên cạnh, còn lại cắt trên / dưới của cột đó
  function corner(o, z, node) {
    const ph = z.includes('r'), duoi = z.includes('b'); let n = o.tree, coCot = false; if (!n) { o.tree = node; return; }
    while (!n.tabs) { if (n.dir === 'row') coCot = true; n = n.kids[(n.dir === 'row' ? ph : duoi) ? n.kids.length - 1 : 0]; }
    coCot ? beside(o, n, duoi ? 'bottom' : 'top', node, 42) : beside(o, n, ph ? 'right' : 'left', node, 34);
  }
  // thả khung id vào d = { zone: 'tab' | cạnh | góc, grp, at, edge }; edge = neo vào mép cửa sổ (4 cạnh, 4 góc)
  function place(o, id, d) {
    if (d.zone === 'tab') { const same = d.grp.tabs.indexOf(id); let at = d.at == null ? d.grp.tabs.length : d.at; if (same >= 0 && same < at) at--; if (same < 0) detach(o, id); else d.grp.tabs.splice(same, 1); d.grp.tabs.splice(at, 0, id); d.grp.on = id; }
    else { if (!d.edge && d.grp.tabs.length === 1 && d.grp.tabs[0] === id) return; detach(o, id); o.tree = clean(o.tree); d.edge ? (d.zone.length === 2 ? corner(o, d.zone, g(id)) : edge(o, d.zone, g(id))) : beside(o, d.grp, d.zone, g(id)); }
    o.tree = clean(o.tree) || g(id);
  }
  // khung vừa được mở mà chưa có chỗ: đặt vào chỗ hợp lý
  function add(o, id) {
    if (groupOf(o.tree, id)) return; const n = g(id), chat = groupOf(o.tree, 'chat'), mate = { prev: ['ct', 'nb', 'mod'], ct: ['prev', 'nb', 'mod'], nb: ['ct', 'prev', 'mod'], mod: ['ct', 'nb', 'prev'], tm: ['term'] }[id], m = mate && mate.map((x) => groupOf(o.tree, x)).find(Boolean);
    if (id === 'sess') edge(o, 'left', n, 21); else if (id === 'term') beside(o, chat, 'bottom', n); else if (isChat(id)) beside(o, [...CHATS].reverse().map((x) => groupOf(o.tree, x)).find(Boolean) || chat, 'right', n);
    else if (id === 'kb' || id === 'auto') { chat.tabs.push(id); chat.on = id; } else if (m) { m.tabs.push(id); m.on = id; } else if (id === 'tm') { if (o.tree.tabs) edge(o, 'right', n, 28); else corner(o, 'br', n); } else edge(o, 'right', n, 34);
    o.tree = clean(o.tree);
  }
  function mirror(n) { if (n.tabs) return n; if (n.dir === 'row') { n.kids.reverse(); n.size.reverse(); } n.kids.forEach(mirror); return n; }

  // ---- vị trí (px), tôn trọng cỡ tối thiểu; cửa sổ quá nhỏ thì chia đều phần thiếu
  const minOf = (n, ax) => (n.tabs ? (ax === 'row' ? MINW : MINH) : n.dir === ax ? sum(n.kids.map((k) => minOf(k, ax))) + GAP * (n.kids.length - 1) : Math.max(...n.kids.map((k) => minOf(k, ax))));
  function spread(n, total) {
    const mins = n.kids.map((k) => minOf(k, n.dir)), s = sum(n.size), out = n.size.map((v) => (v / s) * total), m = sum(mins);
    if (m >= total) return mins.map((x) => (x / m) * total);
    for (let r = 0; r < 6; r++) { let lack = 0, room = 0; out.forEach((v, i) => { if (v < mins[i]) { lack += mins[i] - v; out[i] = mins[i]; } else room += v - mins[i]; }); if (lack < .5) break; out.forEach((v, i) => { if (v > mins[i]) out[i] -= ((v - mins[i]) / room) * lack; }); }
    return out;
  }
  function measure(t, x, y, w, H, gap = GAP) {
    const gs = [], sp = [];
    const f = (n, X, Y, W, HH) => {
      if (n.tabs) { gs.push({ n, x: X, y: Y, w: W, h: HH }); return; }
      const r = n.dir === 'row', px = spread(n, (r ? W : HH) - gap * (n.kids.length - 1)); let p = r ? X : Y;
      n.kids.forEach((k, i) => { r ? f(k, p, Y, px[i], HH) : f(k, X, p, W, px[i]); p += px[i]; if (i < n.kids.length - 1) sp.push({ n, i, px, x: r ? p : X, y: r ? Y : p, w: r ? gap : W, h: r ? HH : gap, row: r }); p += gap; });
    };
    if (t) f(t, x, y, w, H); return { gs, sp };
  }
  // kéo vạch chia thứ i của nút n (trong cây đang hiện) sang vị trí a px → ghi cỡ mới vào cây thật
  function resize(n, i, px, a) {
    const two = px[i] + px[i + 1], ma = Math.min(minOf(n.kids[i], n.dir), two / 2), mb = Math.min(minOf(n.kids[i + 1], n.dir), two / 2), v = Math.max(ma, Math.min(two - mb, a));
    const goc = n.goc || n, cho = n.cho || n.kids.map((_, k) => k), hien = sum(cho.map((k) => goc.size[k])), tong = sum(px), out = px.slice(); out[i] = v; out[i + 1] = two - v;
    cho.forEach((k, j) => { goc.size[k] = (out[j] / tong) * hien; }); return v;
  }
  return { PANES, CHATS, GAP, HEAD, MINW, MINH, PRESETS, g, row, col, clone, isChat, groups, ids, groupOf, parentOf, clean, open, valid, shape, detach, beside, edge, corner, place, add, mirror, minOf, spread, measure, resize };
});
