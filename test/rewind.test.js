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
test('hoàn tác khi đã sửa tiếp: báo trước, giữ bản mới để lấy lại được', () => {
  const a = path.join(dir, 'u1.txt'), b = path.join(dir, 'u2.txt'), root = path.join(dir, 'bk2');
  fs.writeFileSync(a, 'mới'); const id = R.backup(root, [a, b]);
  fs.writeFileSync(a, 'cũ'); R.mark(root, id); // vừa khôi phục xong
  fs.writeFileSync(a, 'cũ + sửa tiếp'); fs.writeFileSync(b, 'tệp mới tạo sau đó');
  const r = R.undo(root, id); assert.deepEqual(r.changed, [a, b]); assert.equal(fs.readFileSync(a, 'utf8'), 'cũ + sửa tiếp', 'chưa đồng ý thì chưa đụng');
  const u = R.undo(root, id, true); assert.deepEqual(u.failed, []); assert.equal(fs.readFileSync(a, 'utf8'), 'mới'); assert.equal(fs.existsSync(b), false);
  const k = R.undo(root, u.back); assert.equal(k.changed, undefined); assert.equal(fs.readFileSync(a, 'utf8'), 'cũ + sửa tiếp'); assert.equal(fs.readFileSync(b, 'utf8'), 'tệp mới tạo sau đó');
});
test('một tệp chỉ đọc không chặn các tệp còn lại; tệp đã giống thì bỏ qua', () => {
  const a = path.join(dir, 'r1.txt'), b = path.join(dir, 'r2.txt'), c = path.join(dir, 'r3.txt'), root = path.join(dir, 'bk3');
  for (const f of [a, b, c]) fs.writeFileSync(f, 'mới'); const id = R.backup(root, [a, b, c]);
  fs.writeFileSync(a, 'cũ'); fs.writeFileSync(b, 'cũ'); R.mark(root, id); fs.chmodSync(a, 0o444); fs.chmodSync(c, 0o444);
  try { const u = R.undo(root, id); assert.deepEqual(u.failed.map((x) => x.p), [a]); assert.equal(fs.readFileSync(b, 'utf8'), 'mới'); } finally { fs.chmodSync(a, 0o666); fs.chmodSync(c, 0o666); }
});
test('tin cha ở quá xa → far, không nhầm thành tin đầu tiên', async () => {
  const z = crypto.randomUUID(), mid = Array.from({ length: 700 }, () => ({ type: 'progress', uuid: crypto.randomUUID(), parentUuid: null }));
  const r = await R.locate(write([L[0], L[1], ...mid, { type: 'user', uuid: z, parentUuid: U[1], message: { content: 'xa' } }]), z);
  assert.equal(r.parent, ''); assert.equal(r.far, true); assert.equal((await R.locate(write(L), U[0])).far, false);
});
test('liệt kê tệp subagent sửa từ lúc gửi tin', async () => {
  const f = write(L), sd = path.join(f.replace(/\.jsonl$/, ''), 'subagents'); fs.mkdirSync(sd, { recursive: true });
  const e = (t, name, file) => JSON.stringify({ type: 'assistant', isSidechain: true, timestamp: new Date(t).toISOString(), message: { content: [{ type: 'tool_use', name, input: { file_path: file } }] } });
  const now = Date.now(), p1 = path.join(dir, 's1.txt'), p2 = path.join(dir, 's2.txt');
  fs.writeFileSync(path.join(sd, 'agent-x.jsonl'), [e(now - 9e5, 'Edit', path.join(dir, 'truoc.txt')), e(now, 'Edit', p1), e(now, 'Write', p2), e(now, 'Edit', p1), e(now, 'Read', path.join(dir, 'doc.txt'))].join('\n'));
  assert.deepEqual((await R.subEdits(f, now - 1000)).sort(), [p1, p2]); assert.deepEqual(await R.subEdits(write(L), 0), []);
});
