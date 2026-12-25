'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../src/ap-core.js');

test('Scope khớp đường dẫn tuyệt đối, cây build riêng, dấu \\ và glob có tên tệp', () => {
  const t = { touches: ['GameServer/GameServer/Crs/**', 'Migrations/V0412*', 'src/app.ts'] };
  assert.ok(C.owns(t, 'C:\\x\\cay\\GameServer\\GameServer\\Crs\\Room.cs'));
  assert.ok(C.owns(t, 'db/Migrations/V0412_add.sql'));
  assert.ok(!C.owns(t, 'db/Migrations/V0413_add.sql'));
  assert.ok(C.owns(t, './src/app.ts'));
  assert.ok(!C.owns(t, 'src/app.tsx'));
  assert.ok(!C.owns(t, 'GameServer/GameServer/CrsOther/A.cs'));
  assert.ok(!C.owns({ touches: [] }, 'a.cs'));
  assert.ok(!C.owns({ touches: ['**'] }, 'a.cs'), 'cả repo thì không phải chủ của tệp nào');
});

test('checkPlan bắt lỗi làm Plan kẹt', () => {
  const T = (o) => ({ title: 'A', prompt: 'p', ...o });
  assert.deepEqual(C.checkPlan({ tasks: [T({ id: 't1' }), T({ id: 't2', deps: ['t1'] })] }).errors, []);
  assert.match(C.checkPlan({ tasks: [] }).errors[0], /trống/);
  assert.match(C.checkPlan({ tasks: [T({ id: 't1' }), T({ id: 't1' })] }).errors[0], /trùng/);
  assert.match(C.checkPlan({ tasks: [T({ id: 't1', deps: ['x'] })] }).errors[0], /không có task nào/);
  assert.match(C.checkPlan({ tasks: [T({ id: 't1', deps: ['t2'] }), T({ id: 't2', deps: ['t1'] })] }).errors[0], /Vòng phụ thuộc/);
  assert.match(C.checkPlan({ tasks: [T({ id: 't1', phase: 1, deps: ['t2'] }), T({ id: 't2', phase: 2 })] }).errors[0], /kẹt/);
  assert.match(C.checkPlan({ tasks: [{ id: 't1', title: 'A' }] }).errors[0], /prompt/);
  assert.match(C.checkPlan({ tasks: [T({ id: 't1', parallel: true })] }).warns[0], /touches/);
  let e; try { JSON.parse('{\n "a": 1,\n "b": oops\n}'); } catch (x) { e = x; }
  assert.match(C.jsonError('{\n "a": 1,\n "b": oops\n}', e), /dòng 3/);
});

test('isCheckCmd chỉ nhận lệnh thật sự build / test', () => {
  for (const c of ['dotnet build a.csproj', 'cd /c/x && dotnet test --filter A | tail -5', 'FOO=1 npm run test', 'npx tsc --noEmit', 'node xay.js t3 test A "x"', 'python -m pytest -q', 'go test ./...', '"C:/Program Files/dotnet/dotnet.exe" build', 'node --test test/']) assert.ok(C.isCheckCmd(c), c);
  for (const c of ['cat build.log', 'grep -n "dotnet build" README.md', 'ls tests', 'git status', 'npm install', 'sed -n 1,5p xay.js', 'echo test']) assert.ok(!C.isCheckCmd(c), c);
});

test('readCheck đọc lỗi nhiều ngôn ngữ và chữ ký lỗi ổn định', () => {
  const cs = C.readCheck('C:\\r\\GameServer\\A.cs(12,5): error CS0103: The name \'x\' does not exist [C:\\r\\a.csproj]\nBuild FAILED.');
  assert.equal(cs.bad, true); assert.equal(cs.errors[0].file, 'C:/r/GameServer/A.cs'); assert.equal(cs.errors[0].code, 'CS0103');
  assert.equal(C.readCheck('src/a.ts(1,2): error TS2304: x').errors[0].file, 'src/a.ts');
  assert.equal(C.readCheck('src/a.ts:1:2 - error TS2304: x').errors[0].code, 'TS2304');
  assert.equal(C.readCheck('./pkg/a.go:10:3: undefined: X').errors[0].line, 10);
  assert.equal(C.readCheck('error[E0425]: no\n --> src/m.rs:3:5').errors[0].file, 'src/m.rs');
  assert.equal(C.readCheck('FAILED tests/test_a.py::test_x - assert 1 == 2').errors[0].file, 'tests/test_a.py');
  const a = C.readCheck('  Failed My.Tests.Foo [12 ms]\nFailed!  - Failed: 1'), b = C.readCheck('  Failed My.Tests.Foo [98 ms]\nFailed!  - Failed: 1');
  assert.equal(a.sig, b.sig); assert.ok(a.bad);
  assert.equal(C.readCheck('Build succeeded.\n    0 Error(s)\nPassed!  - Failed:     0, Passed: 12').bad, false);
  assert.equal(C.readCheck('12 passed, 0 failed').bad, false);
});

test('bộ canh: 2 lượt đỏ vì task khác → nhắc; vẫn đỏ thêm 2 lượt → xung đột', () => {
  const w = C.newWatch(), ev = { bad: true, sig: 's', owners: ['t2'], files: ['b.cs'] };
  assert.equal(C.watchCheck(w, ev, 1), null);
  assert.equal(C.watchCheck(w, ev, 2).kind, 'foreign');
  assert.equal(C.watchCheck(w, ev, 3), null);
  assert.equal(C.watchCheck(w, ev, 4).kind, 'conflict');
});
test('bộ canh: cùng một lỗi lặp 4 lượt → loop; đang tiến bộ (lỗi khác nhau) hoặc xanh thì không báo', () => {
  let w = C.newWatch(), r = null;
  for (let i = 0; i < 4; i++) r = C.watchCheck(w, { bad: true, sig: 'A', owners: [] }, i);
  assert.equal(r.kind, 'loop');
  w = C.newWatch(); for (const s of 'ABCDEFG') assert.equal(C.watchCheck(w, { bad: true, sig: s, owners: [] }, 1), null);
  w = C.newWatch(); for (let i = 0; i < 9; i++) assert.equal(C.watchCheck(w, { bad: i % 3 !== 2, sig: 'A', owners: [] }, i), null);
  w = C.newWatch(); let n = 0; for (let i = 0; i < 3; i++) if (C.watchCheck(w, { bad: true, sig: 'A', owners: [] }, i, true)) n++;
  assert.equal(n, 1, 'task đã quá lâu thì ngưỡng hạ còn 3');
});
test('blame bỏ qua tệp thuộc Scope của chính mình', () => {
  const me = { id: 't1', touches: ['a/**'] }, o = [{ id: 't2', touches: ['b/**', 'a/x.cs'] }];
  assert.equal(C.blame(['a/x.cs'], me, o).size, 0);
  assert.deepEqual([...C.blame(['C:/r/b/y.cs', 'c/z.cs'], me, o).keys()], ['t2']);
});

test('Arbiter mode: quyền theo mức, đổi từ policy cũ', () => {
  assert.equal(C.arbOf({ policy: 'auto' }), 'full'); assert.equal(C.arbOf({ policy: 'minor' }), 'safe'); assert.equal(C.arbOf({ policy: 'ask' }), 'ask'); assert.equal(C.arbOf({}), 'safe');
  assert.ok(C.allowed('safe', 'pause_until') && C.allowed('safe', 'sequential') && !C.allowed('safe', 'skip') && !C.allowed('safe', 'rewrite'));
  assert.ok(!C.allowed('ask', 'pause_until') && C.allowed('full', 'skip') && C.allowed('ask', 'leave'));
  const ts = [{ id: 't1', st: 'run' }, { id: 't2', st: 'done' }];
  assert.equal(C.checkActs([{ do: 'pause_until', task: 't1', until: 't2' }], ts).ok.length, 1);
  assert.equal(C.checkActs([{ do: 'pause_until', task: 't1', until: 't1' }, { do: 'xoa' }, { do: 'skip', task: 't2' }, { do: 'rewrite', task: 't1', prompt: 'ngắn' }], ts).errors.length, 4);
  assert.ok(C.orderOnly({ add: [], del: [], chg: [{ keys: ['deps', 'phase'] }] }) && !C.orderOnly({ add: [], del: [], chg: [{ keys: ['deps', 'prompt'] }] }));
});
