'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { checkUrl, normUrl, parseKey, PAGE } = require('../src/pv-main.js');

const ok = (u, o) => assert.strictEqual(checkUrl(u, o), '', u);
const no = (u, o) => assert.ok(checkUrl(u, o), u + ' phải bị chặn');
test('chỉ vào được trang trên máy này', () => {
  for (const u of ['http://localhost:3000/a', 'https://localhost', 'http://127.0.0.1:5173', 'http://127.9.9.9', 'http://[::1]:8080/', 'http://app.localhost:3000', 'http://0.0.0.0:80']) ok(u);
  for (const u of ['https://example.com', 'http://localhost.evil.com', 'http://127.0.0.1.evil.com', 'http://192.168.1.5:3000', 'http://10.0.0.1', 'file:///C:/Windows/win.ini', 'javascript:alert(1)', 'data:text/html,x', 'chrome://gpu', 'about:blank', 'http://localhost@evil.com/', 'http://1.2.3.4#localhost', 'khong phai url']) no(u);
});
test('cách viết số IP lạ vẫn hiểu đúng máy nào', () => { ok('http://2130706433/'); no('http://3232235777/'); ok('http://0x7f.1/'); });
test('cổng của chính Claude GUI bị chặn, kể cả khi người dùng cho phép tên máy', () => {
  no('http://localhost:8767/', { ports: [8767] }); no('http://127.0.0.1:8768/x', { ports: [8768] }); ok('http://localhost:3000/', { ports: [8767] });
  no('http://localhost:8767/', { ports: [8767], hosts: ['localhost'] });
});
test('địa chỉ người dùng cho phép thêm: đúng máy, đúng cổng, *.tên', () => {
  const hosts = ['192.168.1.20:3000', 'test.local', '*.dev.vn'];
  ok('http://192.168.1.20:3000/a', { hosts }); no('http://192.168.1.20:3001/', { hosts }); ok('https://test.local/', { hosts });
  ok('http://a.dev.vn', { hosts }); no('http://evildev.vn', { hosts }); no('http://dev.vn.evil.com', { hosts });
});
test('gõ tắt địa chỉ', () => {
  assert.strictEqual(normUrl('3000'), 'http://localhost:3000');
  assert.strictEqual(normUrl('localhost:3000/x'), 'http://localhost:3000/x');
  assert.strictEqual(normUrl('http://0.0.0.0:8080/x'), 'http://localhost:8080/x');
});
test('phím', () => {
  assert.deepStrictEqual(parseKey('Ctrl+A'), { mod: 2, key: 'A', code: 'KeyA', vk: 65, text: undefined });
  assert.strictEqual(parseKey('Enter').text, '\r');
  assert.strictEqual(parseKey('Shift+a').key, 'A');
  assert.strictEqual(parseKey('F5').vk, 116);
  assert.strictEqual(parseKey('+').key, '+');
  assert.strictEqual(parseKey('Khong'), null);
  assert.strictEqual(parseKey(''), null);
});
test('mã chạy trong trang là JS hợp lệ', () => { new Function(PAGE); });
