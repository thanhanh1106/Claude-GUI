'use strict';
// Tìm trong nội dung: bỏ dấu, tăng dần, tệp ghi lại, tệp xoá, không lộ kết quả công cụ / ghi chú ẩn.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const W = require('../src/search-worker.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-find-'));
const proj = path.join(root, 'p'); fs.mkdirSync(proj);
W.open(path.join(root, 'x.db'));
test.after(() => { W._db().close(); fs.rmSync(root, { recursive: true, force: true }); });
const row = (type, content, x = {}) => JSON.stringify({ parentUuid: null, isSidechain: false, type, message: { role: type, content }, uuid: crypto.randomUUID(), timestamp: '2026-12-25T01:00:00.000Z', ...x }) + '\n';
const T = (s) => [{ type: 'text', text: s }];
const sid = crypto.randomUUID(), file = path.join(proj, sid + '.jsonl');
const up = () => W.update(root, 0);
const n = (q) => W.search(q).reduce((a, g) => a + g.n, 0);

test('tìm không dấu, có dấu, chữ đ, gõ dở từ cuối', async () => {
  fs.writeFileSync(file, row('user', 'Hạ Long Trụ thì được mấy điểm?') + row('assistant', T('Người hạ được 5 ĐIỂM.')) );
  await up();
  for (const q of ['Long Trụ', 'long tru', 'LONG TR', 'diem', 'điểm']) assert.ok(n(q) > 0, q);
  assert.equal(n('long phượng'), 0);
  const h = W.search('long tru')[0].hits[0];
  assert.equal(h.hit, 'Long Trụ'); assert.equal(h.pre, 'Hạ ');
});
test('không đưa vào chỉ mục: kết quả công cụ, tin meta, nhánh phụ, nhắc hệ thống, dòng cg-next', async () => {
  fs.appendFileSync(file, row('user', [{ type: 'tool_result', tool_use_id: 'x', content: 'bimatxuat' }]) + row('user', 'bimatmeta', { isMeta: true }) + row('assistant', T('bimatphu'), { isSidechain: true })
    + row('user', '<system-reminder>bimatnhac</system-reminder>câu thật') + row('assistant', T('xong <!-- cg-next: bimatnext | b -->')));
  await up();
  for (const q of ['bimatxuat', 'bimatmeta', 'bimatphu', 'bimatnhac', 'bimatnext']) assert.equal(n(q), 0, q);
  assert.equal(n('câu thật'), 1);
});
test('chỉ đọc phần thêm; dòng ghi dở thì đợi ghi xong', async () => {
  const l = row('assistant', T('phượng hoàng lửa'));
  fs.appendFileSync(file, l.slice(0, 60)); await up(); assert.equal(n('phuong hoang'), 0);
  fs.appendFileSync(file, l.slice(60)); await up(); assert.equal(n('phuong hoang'), 1);
  await up(); assert.equal(n('phuong hoang'), 1, 'chạy lại không nhân đôi');
});
test('tệp bị ghi lại ngắn hơn → bỏ dữ liệu cũ; tệp bị xoá → biến khỏi kết quả', async () => {
  fs.writeFileSync(file, row('user', 'nội dung mới tinh')); await up();
  assert.equal(n('long tru'), 0); assert.equal(n('moi tinh'), 1);
  fs.rmSync(file); fs.writeFileSync(path.join(proj, crypto.randomUUID() + '.jsonl'), row('user', 'khác')); await up();
  assert.equal(n('moi tinh'), 0);
});
test('từ khoá có ký tự đặc biệt của FTS không làm hỏng truy vấn', async () => {
  for (const q of ['"', '*', 'a" OR "b', 'NOT AND', '(((', 'a:b', '-- ;', '😀']) assert.doesNotThrow(() => W.search(q), q);
});
test('bỏ dấu giữ nguyên độ dài chuỗi', () => { for (const s of ['Đường đi 😀 ẤẦẨẪẬ', 'a\u0301']) { const x = s.normalize('NFC'); assert.equal(W.fold(x).length, x.length); } });
test('tin gửi thêm giữa chừng (attachment queued_command) cũng tìm được', async () => {
  const f = path.join(proj, crypto.randomUUID() + '.jsonl'), at = (o) => JSON.stringify({ type: 'attachment', isSidechain: false, uuid: crypto.randomUUID(), timestamp: '2026-12-25T01:00:00.000Z', attachment: { type: 'queued_command', ...o } }) + '\n';
  fs.writeFileSync(f, at({ prompt: '[Gửi thêm trong lúc bạn đang làm] nhớ thêm con lạc đà' }) + at({ commandMode: 'task-notification', prompt: 'con hà mã' })); await up();
  assert.equal(n('lac da'), 1); assert.equal(n('ha ma'), 0); assert.ok(!W.search('lac da')[0].hits[0].pre.includes('[Gửi thêm'));
});
test('tệp lớn bị ngắt giữa chừng thì lần sau đọc tiếp tới hết', async () => {
  const f = path.join(proj, crypto.randomUUID() + '.jsonl'), pad = row('assistant', T('đệm '.repeat(2000)));
  fs.writeFileSync(f, pad.repeat(Math.ceil((20 << 20) / Buffer.byteLength(pad))) + row('user', 'cuối tệp có chim cánh cụt'));
  const first = up(); await new Promise((r) => setTimeout(r, 30)); await Promise.all([first, up()]); // lượt sau cắt ngang lượt trước
  await up(); assert.equal(n('chim canh cut'), 1);
});
