'use strict';
// Quay lại tin cũ: tìm đúng vị trí và tin cha, biết đã nén context, sao lưu / hoàn tác tệp.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const R = require('../src/rewind-main.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-rw-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const U = Array.from({ length: 6 }, () => crypto.randomUUID());
const L = [
  { type: 'user', uuid: U[0], parentUuid: null, message: { content: 'một' } },
  { type: 'assistant', uuid: U[1], parentUuid: U[0], message: { content: [{ type: 'text', text: `trích "uuid":"${U[4]}" trong chữ` }] } },
  { type: 'attachment', uuid: U[2], parentUuid: U[1] },
  { type: 'attachment', uuid: U[3], parentUuid: U[2] },
  { type: 'user', uuid: U[4], parentUuid: U[3], message: { content: 'hai — có dấu tiếng Việt' } },
];
const write = (rows) => { const f = path.join(dir, crypto.randomUUID() + '.jsonl'); fs.writeFileSync(f, rows.map((x) => JSON.stringify(x)).join('\n') + '\n'); return f; };

test('đi ngược qua attachment tới tin assistant; vị trí byte đúng đầu dòng', async () => {
  const f = write(L), r = await R.locate(f, U[4]);
  assert.equal(r.parent, U[1]); assert.equal(r.compacted, false);
  assert.equal(JSON.parse(fs.readFileSync(f).subarray(r.offset).toString().split('\n')[0]).uuid, U[4]);
});
test('tin đầu tiên không có cha; mã lạ / sai dạng → null', async () => {
  const f = write(L);
  assert.equal((await R.locate(f, U[0])).parent, '');
  assert.equal(await R.locate(f, crypto.randomUUID()), null);
  assert.equal(await R.locate(f, 'x"}'), null);
});
test('đã nén context sau tin đó thì báo compacted', async () => {
  const f = write([...L, { type: 'system', subtype: 'compact_boundary', uuid: U[5], parentUuid: null }]);
  assert.equal((await R.locate(f, U[4])).compacted, true);
});
test('sao lưu rồi hoàn tác: tệp sửa trở lại, tệp lúc đó chưa có thì bị xoá', () => {
  const a = path.join(dir, 'a.txt'), b = path.join(dir, 'sub', 'b.txt'), root = path.join(dir, 'bk');
  fs.writeFileSync(a, 'mới'); fs.mkdirSync(path.dirname(b));
  const id = R.backup(root, [a, b]);
  fs.writeFileSync(a, 'cũ'); fs.writeFileSync(b, 'khôi phục ra');
  R.undo(root, id);
  assert.equal(fs.readFileSync(a, 'utf8'), 'mới'); assert.equal(fs.existsSync(b), false);
  assert.throws(() => R.undo(root, '../x'));
});
