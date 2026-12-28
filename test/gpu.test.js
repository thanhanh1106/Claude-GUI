'use strict';
// GPU sập (driver đồ hoạ khởi động lại): app phải tự dựng lại nền và khung, và không được thử mãi trên máy hỏng driver.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
global.window = global.window || {}; require('../src/skin/shade.js');
const doc = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');

test('gpu: hẹn dựng lại thưa dần, quá 4 lần trong 10 phút thì thôi, yên 10 phút thì đếm lại', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  let goi = 0; const hoi = window.CGShade.hoi(() => { goi++; });
  for (const [i, cho] of [1200, 5000, 20000, 130000].entries()) { assert.equal(hoi(), true); t.mock.timers.tick(cho - 1); assert.equal(goi, i); t.mock.timers.tick(1); assert.equal(goi, i + 1); }
  assert.equal(hoi(), false); t.mock.timers.tick(300000); assert.equal(goi, 4);
  t.mock.timers.tick(600001); assert.equal(hoi(), true); t.mock.timers.tick(1200); assert.equal(goi, 5);
});
test('gpu: gọi dồn hai lần chỉ dựng lại một lần', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  let goi = 0; const hoi = window.CGShade.hoi(() => { goi++; }); hoi(); hoi(); t.mock.timers.tick(200000); assert.equal(goi, 1);
});
test('gpu: mất ngữ cảnh thì khung, lớp hiệu ứng và video nền đều có đường dựng lại', () => {
  assert.match(doc('skin/skin.js'), /mat\(\) \{[^}]*hoiLieu\(\)/); assert.match(doc('skin/hanh.js'), /MAN\.khiMat = window\.CGShade\.hoi/); assert.match(doc('skin/man.js'), /webglcontextlost[^\n]*khiMat\(\)/);
  assert.match(doc('decor.js'), /v\.onerror = [^\n]*hoiVideo\(\)/); assert.match(doc('live/scenes.js'), /webglcontextrestored/);
  assert.match(fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8'), /app\.disableDomainBlockingFor3DAPIs\(\)/);
});
