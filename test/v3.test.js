'use strict';
const test = require('node:test'), assert = require('node:assert'), K = require('../src/kanban-core');
test('kanban: trạng thái thật thắng, dấu tay mất hiệu lực khi có gì mới', () => {
  const N = Date.now(), D = 86400000, it = (x) => ({ id: 'a', mtime: N - 1000, ...x });
  assert.equal(K.cot(it({ wait: true, run: true }), ['xong', N], N), 'cho'); assert.equal(K.cot(it({ run: true }), ['xong', N], N), 'chay');
  assert.equal(K.cot(it(), null, N), 'soat'); assert.equal(K.cot(it({ mtime: N - 9 * D }), null, N), 'xong'); assert.equal(K.cot(it({ mtime: N - 9 * D, err: true }), null, N), 'soat');
  assert.equal(K.cot(it(), ['xong', N], N), 'xong'); assert.equal(K.cot(it({ mtime: N }), ['xong', N - 60000], N), 'soat'); assert.equal(K.cot(it({ mtime: N - 9 * D }), ['soat', N], N), 'soat');
  assert.equal(Object.keys(K.gon(Object.fromEntries(Array.from({ length: 500 }, (_, i) => ['s' + i, ['xong', i]])))).length, 400);
});
