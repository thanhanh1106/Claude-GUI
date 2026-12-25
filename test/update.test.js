'use strict';
// Chữ ký bản cập nhật: đúng khoá mới nhận, sửa bất kỳ trường nào cũng bị từ chối, tệp tải về phải đúng mã.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const U = require('../src/update-sign.js');
const mk = () => { const { privateKey } = crypto.generateKeyPairSync('ed25519'); const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }); return { pem, pub: U.pubOf(pem) }; };
const A = mk(), B = mk();
const base = { version: '9.9.9', file: 'ClaudeGUI-9.9.9-portable.exe', notes: 'Ghi chú', date: '2026-12-25T00:00:00.000Z', size: 5, sha256: crypto.createHash('sha256').update('hello').digest('hex') };
const signed = (x = {}, k = A) => { const j = { ...base, ...x }; j.sig = U.sign(j, k.pem); return j; };

test('chữ ký đúng khoá thì nhận, kể cả khi app giữ nhiều khoá', () => {
  assert.equal(U.check(signed(), [A.pub]), '');
  assert.equal(U.check(signed({}, B), [A.pub, B.pub]), '');
});
test('không ký, ký khoá lạ, danh sách khoá trống → từ chối', () => {
  assert.match(U.check(base, [A.pub]), /không có chữ ký/);
  assert.match(U.check(signed({}, B), [A.pub]), /không khớp/);
  assert.match(U.check(signed(), []), /không khớp/);
  assert.match(U.check(signed(), undefined), /không khớp/);
});
test('sửa bất kỳ trường nào sau khi ký → từ chối', () => {
  for (const x of [{ version: '10.0.0', file: 'ClaudeGUI-10.0.0-portable.exe' }, { notes: 'khác' }, { size: 6 }, { sha256: 'a'.repeat(64) }, { date: '2027-01-01' }]) assert.notEqual(U.check({ ...signed(), ...x }, [A.pub]), '', JSON.stringify(x));
});
test('tên tệp lạ (đường dẫn, máy khác, sai phiên bản) → từ chối dù có ký', () => {
  for (const file of ['../ClaudeGUI-9.9.9-portable.exe', 'http://x/ClaudeGUI-9.9.9-portable.exe', 'ClaudeGUI-9.9.8-portable.exe', 'a.exe']) assert.notEqual(U.check(signed({ file }), [A.pub]), '', file);
});
test('tệp tải về phải đúng độ dài và mã', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cg-upd-')), 'x.exe');
  fs.writeFileSync(f, 'hello'); assert.equal(await U.checkFile(f, signed()), '');
  fs.writeFileSync(f, 'hellO'); assert.match(await U.checkFile(f, signed()), /không khớp/);
  fs.writeFileSync(f, 'hell'); assert.match(await U.checkFile(f, signed()), /không đủ/);
  fs.rmSync(path.dirname(f), { recursive: true });
});
test('package.json có khoá công khai đọc được', () => {
  const keys = require('../package.json').updateKeys;
  assert.ok(keys.length);
  for (const k of keys) assert.equal(crypto.createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' }).asymmetricKeyType, 'ed25519');
});
test('hai lượt cài chồng nhau: lượt sau bị từ chối, tệp đã kiểm không bị ghi đè; script kiểm mã lần cuối', async () => {
  const vm = require('node:vm'), http = require('node:http'), os = require('node:os'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { EventEmitter } = require('node:events');
  const W = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-upd-')), src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const code = src.slice(src.indexOf('let updBusy = false;'), src.indexOf('function guiUpdateIdle()'));
  const good = crypto.randomBytes(50000), sha = crypto.createHash('sha256').update(good).digest('hex'), j = { version: '9.9.9', file: 'x.exe', size: good.length, sha256: sha };
  const srv = http.createServer((q, s) => { s.writeHead(200); s.end(good); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const target = path.join(W, 'O’app.exe'); fs.writeFileSync(target, 'OLD'); let quit; const out = new Promise((r) => { quit = r; });
  const ctx = { require, process: { pid: 1, env: { PORTABLE_EXECUTABLE_FILE: target }, execPath: 'x' }, console, Buffer, setTimeout, clearTimeout, fs, path, crypto, net: { fetch }, busyKeys: new Set(), send() {}, readJson: (f) => JSON.parse(fs.readFileSync(f)), UPD: require('../src/update-sign.js'),
    updOk: new Map([['9.9.9', { j, url: `http://127.0.0.1:${srv.address().port}/x.exe` }]]), verGt: () => true, app: { getPath: () => W, getVersion: () => '2.1.0', quit }, guiUpdateIdle() {}, spawn: () => { const e = new EventEmitter(); setTimeout(() => e.emit('exit', 0), 30); return e; } };
  vm.runInNewContext(code + '\nthis.go = guiUpdateInstall;', ctx);
  try {
    const [a, b] = await Promise.allSettled([ctx.go({ latest: '9.9.9' }), ctx.go({ latest: '9.9.9' })]);
    assert.equal(a.status, 'fulfilled'); assert.equal(b.status, 'rejected'); assert.match(b.reason.message, /Đang cập nhật/); await out;
    const d = path.join(W, 'update'), tmp = fs.readdirSync(d).filter((f) => /^moi-/.test(f)); assert.equal(tmp.length, 1);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(d, tmp[0]))).digest('hex'), sha);
    const ps = fs.readFileSync(path.join(d, 'cap-nhat.ps1'), 'utf8'); assert.ok(ps.includes('Get-FileHash') && ps.includes(`Set-Exe $tmp '${sha}'`)); assert.ok(ps.includes('O’’app.exe'), 'nháy cong phải được nhân đôi');
  } finally { srv.close(); srv.closeAllConnections(); fs.rmSync(W, { recursive: true, force: true }); }
});
