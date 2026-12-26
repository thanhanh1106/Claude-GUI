'use strict';
const test = require('node:test'), assert = require('node:assert'), L = require('../src/layout-core');
const { g, row, col } = L;

test('layout: mẫu có sẵn đều hợp lệ, có chat, không trùng khung, phủ kín không chồng nhau', () => {
  for (const p of L.PRESETS) {
    const ids = L.ids(p.tree); assert.ok(ids.includes('chat'), p.name); assert.equal(new Set(ids).size, ids.length, p.name); assert.equal(L.shape(L.valid(p.tree)), L.shape(p.tree), p.name);
    for (const [W, H] of [[1920, 1040], [1280, 720], [900, 600], [700, 420], [1080, 1900]]) {
      const { gs } = L.measure(p.tree, 10, 20, W, H);
      for (const a of gs) { assert.ok(a.w > 0 && a.h > 0 && a.x >= 9.9 && a.y >= 19.9 && a.x + a.w <= W + 10.1 && a.y + a.h <= H + 20.1, `${p.name} ${W}x${H}`); for (const b of gs) if (a !== b) assert.ok(a.x + a.w <= b.x + .1 || b.x + b.w <= a.x + .1 || a.y + a.h <= b.y + .1 || b.y + b.h <= a.y + .1, p.name); }
    }
  }
  assert.equal(new Set(L.PRESETS.map((p) => p.id)).size, L.PRESETS.length);
});
test('layout: khung đóng giữ chỗ, mở lại về đúng cỡ cũ; kéo vạch chỉ đổi phần đang thấy', () => {
  const t = row([20, 50, 30], g('sess'), g('chat'), g('prev')), v = L.open(t, (id) => id !== 'prev');
  assert.equal(L.shape(v), 'row(14:sess,36:chat)'); assert.equal(v.kids[1].goc, t.kids[1]);
  const { sp } = L.measure(v, 0, 0, 1006, 600); assert.equal(sp.length, 1);
  L.resize(sp[0].n, 0, sp[0].px, 500); assert.equal(Math.round(t.size[0]), 35); assert.equal(Math.round(t.size[1]), 35); assert.equal(t.size[2], 30);
  assert.equal(L.shape(L.open(t, () => true)), 'row(18:sess,18:chat,15:prev)');
  L.resize(sp[0].n, 0, sp[0].px, 5); assert.ok(L.measure(L.open(t, (id) => id !== 'prev'), 0, 0, 1006, 600).gs[0].w >= L.MINW - 1);
});
test('layout: thả vào tab, vào cạnh khung, ra cạnh cửa sổ', () => {
  const o = { tree: row([50, 50], g('chat'), g('prev', 'ct')) };
  L.place(o, 'ct', { zone: 'bottom', grp: L.groupOf(o.tree, 'prev') }); assert.equal(L.shape(o.tree), 'row(25:chat,25:col(25:prev,25:ct))');
  L.place(o, 'ct', { zone: 'tab', grp: L.groupOf(o.tree, 'chat'), at: 0 }); assert.equal(L.shape(o.tree), 'row(25:ct+chat,25:prev)'); assert.equal(L.groupOf(o.tree, 'ct').on, 'ct');
  L.place(o, 'ct', { zone: 'tab', grp: L.groupOf(o.tree, 'ct'), at: 2 }); assert.equal(L.groupOf(o.tree, 'ct').tabs.join(), 'chat,ct');
  L.place(o, 'prev', { zone: 'left', edge: true }); assert.equal(o.tree.kids[0].tabs[0], 'prev');
  const mot = { tree: g('chat') }; L.place(mot, 'chat', { zone: 'left', grp: mot.tree }); assert.equal(L.shape(mot.tree), 'chat');
});
test('layout: khung mới mở tự có chỗ, cây hỏng trong cài đặt được sửa', () => {
  for (const id of L.PANES) for (const p of L.PRESETS) { const o = { tree: L.clone(p.tree) }; L.add(o, id); assert.equal(L.ids(o.tree).filter((x) => x === id).length, 1, `${id} vào ${p.name}`); assert.equal(L.shape(L.valid(o.tree)), L.shape(o.tree)); }
  assert.equal(L.shape(L.valid(null)), 'chat'); assert.equal(L.shape(L.valid({ dir: 'row', size: ['x', -1], kids: [{ tabs: ['chat', 'chat', 'la'] }, { tabs: ['prev'] }] })), 'row(25:chat,25:prev)');
  assert.ok(L.ids(L.valid(g('prev'))).includes('chat')); assert.equal(L.shape(L.mirror(row([20, 80], g('sess'), g('chat')))), 'row(40:chat,10:sess)');
});
