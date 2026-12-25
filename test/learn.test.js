'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/ap-learn.js');

let n = 0;
const T = (o = {}) => { const min = o.min == null ? 20 : o.min, a = 1e12 + n * 1e7; return { id: 't' + ++n, sid: 's' + n, st: 'done', acc2: 'có', model: 'opus', effort: 'high', size: 3, cost: 6, t1: a, segs: [{ k: 'run', a, b: a + min * 6e4 }], ...o }; };
const plan = (id, tasks, o = {}) => ({ id, kind: 'project', proj: { tasks }, ...o });
const many = (k, o) => Array.from({ length: k }, () => T(o));

test('gom bản ghi: bỏ Plan mẫu, task nối tiếp, task chưa chạy; không giữ chữ nào của task', () => {
  const rs = L.recordsOf([plan('a', [T({ title: 'bí mật', prompt: 'bí mật' }), T({ cont: true }), T({ st: 'wait' }), T({ cost: 0 }), T({ st: 'ask' })]), plan('b', [T()], { demo: true })]);
  assert.strictEqual(rs.length, 2);
  assert.ok(!JSON.stringify(rs).includes('bí mật'));
  assert.deepStrictEqual(rs.map((r) => [r.ok, r.d]), [[1, 1], [0, 0]]);
});
test('Plan bị xoá thì số liệu vẫn còn; Plan còn thì lấy số mới nhất', () => {
  const t = T(), a = L.merge([], [plan('a', [t])]);
  assert.strictEqual(L.merge(a, []).length, 1);
  t.cost = 9; assert.strictEqual(L.merge(a, [plan('a', [t])])[0].c, 9);
});
test('chưa đủ 5 task thì không đoán', () => {
  assert.strictEqual(L.estimate(L.model(L.merge([], [plan('a', many(4))])), T()), null);
});
test('đủ mẫu thì đoán sát ô đó; ô trống thì suy từ ô gần', () => {
  const M = L.model(L.merge([], [plan('a', [...many(12, { cost: 6 }), ...many(12, { effort: 'xhigh', size: 4, cost: 15 })])]));
  const e = L.estimate(M, { model: 'opus', effort: 'high', size: 3 });
  assert.ok(e.cost > 5.5 && e.cost < 6.5, String(e.cost));
  const g = L.estimate(M, { model: 'opus', effort: 'high', size: 5 });
  assert.ok(g.cost > e.cost && g.n === 0);
  const s = L.estimate(M, { model: 'sonnet', effort: 'high', size: 3 });
  assert.ok(s.cost < e.cost, 'model rẻ hơn thì đoán rẻ hơn');
});
test('gợi ý hạ effort chỉ khi mức thấp hơn đủ mẫu, đạt cao và rẻ hẳn', () => {
  const lo = many(6, { effort: 'high', cost: 5 }), hi = many(6, { effort: 'xhigh', cost: 11 });
  const x = { model: 'opus', effort: 'xhigh', size: 3 };
  const a = L.advise(L.model(L.merge([], [plan('a', [...lo, ...hi])])), x);
  assert.strictEqual(a.kind, 'down'); assert.strictEqual(a.effort, 'high');
  assert.strictEqual(L.advise(L.model(L.merge([], [plan('a', [...lo.slice(0, 4), ...hi])])), x), null, 'ít mẫu');
  lo[0].arbN = 1; assert.strictEqual(L.advise(L.model(L.merge([], [plan('a', [...lo, ...hi])])), x), null, 'có task phải gỡ rối');
});
test('gợi ý nâng khi nhóm hay phải làm lại; không bao giờ gợi ý hạ model', () => {
  const bad = many(5, { model: 'sonnet', effort: 'medium', cost: 2 }); bad[0].tries = 2; bad[1].replans = 1;
  const a = L.advise(L.model(L.merge([], [plan('a', [...bad, ...many(6)])])), { model: 'sonnet', effort: 'medium', size: 3 });
  assert.deepStrictEqual([a.kind, a.effort], ['up', 'high']);
  const M = L.model(L.merge([], [plan('a', [...many(9, { model: 'sonnet', effort: 'high', cost: 1 }), ...many(9)])]));
  assert.strictEqual(L.advise(M, { model: 'opus', effort: 'high', size: 3 }), null);
});
test('giả lập lịch: theo phase, deps, số task cùng lúc', () => {
  const t = (id, phase, deps = []) => ({ id, phase, deps });
  const ts = [t('a', 1), t('b', 2), t('c', 2), t('d', 3, ['b', 'c'])], d = () => 10, yes = () => true;
  assert.strictEqual(L.wall(ts, d, yes, 1), 40);
  assert.strictEqual(L.wall(ts, d, yes, 4), 30);
  assert.strictEqual(L.wall(ts, d, () => false, 4), 40);
  assert.strictEqual(L.wall([t('x', 1, ['y']), t('y', 1, ['x'])], d, yes, 4), 20, 'vòng phụ thuộc không treo');
});
test('bảng cho Orchestrator có đủ nhóm và số task', () => {
  const M = L.model(L.merge([], [plan('a', [...many(8), ...many(5, { model: 'sonnet', effort: 'medium', size: 2, cost: 0.7, min: 4 })])]));
  const b = L.brief(M);
  assert.match(b, /- sonnet · medium — size 2: \$0\.7 \/ 4 phút, đạt ngay 100% \(5 task\)/);
  assert.ok(b.indexOf('sonnet') < b.indexOf('opus'));
});
