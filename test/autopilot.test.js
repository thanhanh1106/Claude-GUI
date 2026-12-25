'use strict';
// autopilot.js chạy trên app giả: session, tệp và đồng hồ đều giả (thời gian nhanh gấp 60 lần) — kiểm tra luồng, không gọi Claude.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const SRC = path.join(__dirname, '..', 'src');
process.setMaxListeners(0);
const X = 60, T0 = Date.now(), now = () => T0 + (Date.now() - T0) * X;
class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }
const zz = (ms) => new Promise((r) => setTimeout(r, ms / X));
const until = async (f, what, max = 9000) => { const t = Date.now(); while (Date.now() - t < max) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 8)); } throw new Error('chờ mãi không thấy: ' + what); };

function world(settings = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-ap-'));
  process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });
  const run = path.join(dir, '.claude-gui', 'runs', 'r1');
  fs.mkdirSync(path.join(run, 'handoff'), { recursive: true });
  const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'classList' ? { add() {}, remove() {}, toggle() {} } : k === 'style' || k === 'dataset' ? {} : k === 'length' ? 0 : k === Symbol.iterator ? undefined : () => el()), set: () => true });
  const convs = [], toasts = [], notes = [], dropped = [], ivs = [];
  const D = { plans: [], loaded: true, gone: [], scan0: now() - 1000, scanT: 0, importing: false };
  let n = 0;
  const mk = (o = {}) => {
    const sid = 's' + ++n;
    const c = { key: sid, sid, title: '', cwd: dir, tools: new Map(), turnCards: [], perms: new Map(), runningTasks: [], sent: [], cards: 0, busy: false, lastEnd: null, lastEv: now(), started: true, ...o,
      addToTurn() { c.cards++; }, get working() { return c.busy || c.runningTasks.length > 0; },
      async send(m, label) {
        if (c.busy && c.redirectNext) { c.redirectNext = false; c.end('stopped'); }
        c.sent.push({ m: String(m), label });
        if (c.busy) return;
        c.busy = true; c.turnStart = now(); c.lastEnd = null; c.pid = 1;
        setTimeout(() => W.brain(c, String(m)), 5);
      },
      end(kind = 'done', x = {}) { if (!c.busy) return; if (kind === 'stopped') c.lastStopAt = now(); c.lastEnd = { kind, t: now(), ...x }; c.busy = false; ap.onTurnEnd(c); },
      interrupt() { c.end('stopped'); } };
    convs.push(c);
    return c;
  };
  const read = (f) => { try { return { ok: true, text: fs.readFileSync(f, 'utf8'), mtime: Mt.get(f) || now() }; } catch { return { ok: false }; } };
  const Mt = new Map(); // giờ sửa tệp theo đồng hồ giả
  const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); Mt.set(path.normalize(f), now()); };
  const api = {
    apFs: async (op, f, t) => { f = path.normalize(f); if (op === 'read') return read(f); if (op === 'write') { put(f, t); return { ok: true }; } return { ok: true }; },
    apScan: async (dirs) => ({ ok: true, list: [...new Set(dirs.map((d) => d.replace(/[\\/]\.claude-gui.*$/, '')))].flatMap((d) => { const r = path.join(d, '.claude-gui', 'runs'); try { return fs.readdirSync(r).filter((x) => fs.existsSync(path.join(r, x, 'plan.json'))).map((x) => ({ run: path.join(r, x), mtime: Mt.get(path.join(r, x, 'plan.json')) || 0 })); } catch { return []; } }) }),
    apCheck: async (o) => W.check(o), apCheckDrop: async (_d, k) => { dropped.push(k); }, apExclude: async () => {}, apWt: async () => ({ ok: true, files: [] }), gitInfo: async () => ({ repo: true }), setSettings: async () => ({}), notify: (a, b) => notes.push(a + ' | ' + b),
  };
  const H = {
    save() {}, render() {}, limits: () => ({}), limitOut: () => false, fmtTime: (t) => new Date(t).toISOString().slice(11, 16), trigText: () => '', resumeTime: () => now() + 5000,
    async waitIdle(c) { while (c.busy) await zz(300); },
    async waitEnd(c, s, alive) { for (;;) { await zz(600); if (alive && !alive()) return { kind: 'stopped', aborted: true }; if (!c.busy && c.lastEnd && c.lastEnd.t >= s) { const e = { ...c.lastEnd }; if (c.lastStopAt && c.lastStopAt >= s) e.kind = 'stopped'; return e; } } },
  };
  const CG = {
    S: { settings: { apMaxPar: 4, ...settings }, convs: { get: (k) => convs.find((c) => c.key === k) }, active: null }, h: () => el(), svg: () => '', icon: () => el(), toast: (t) => toasts.push(String(t)), modal: () => ({ close() {} }), confirmDialog: async () => true, promptDialog: async () => '',
    basename: (p) => String(p).split(/[\\/]/).filter(Boolean).pop(), MODES: [], EFFORTS: ['low', 'medium', 'high', 'xhigh', 'max'].map((v) => ({ v, label: v })), effortLabel: (e) => e,
    app: { convs: () => convs, createConv: async (o) => mk({ ...o, cwd: o.cwd }), convFor: async (sid) => convs.find((c) => c.sid === sid) || null, autoMode: (m) => m, renderSidebar() {}, autoBypassOn: () => true },
    sched: { _D: D, _U: { open: false }, _h: H, get plans() { return D.plans; }, open() {}, _newPlan: (o) => ({ id: 'p' + ++n, on: true, trig: {}, run: { state: 'idle' }, ...o }) },
  };
  const ctx = { console, Date: FDate, Math, JSON, Map, Set, Promise, RegExp, Object, Array, String, Number, Error, Symbol, isNaN, setTimeout: (f, ms = 0) => setTimeout(f, ms / X), clearTimeout, setInterval: (f) => { ivs.push(f); }, document: { hasFocus: () => true, addEventListener() {}, activeElement: null, querySelector: () => null } };
  ctx.window = ctx; ctx.api = api; ctx.CG = CG;
  vm.createContext(ctx);
  for (const f of ['ap-core.js', 'autopilot.js']) vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
  const ap = CG.autopilot;
  const W = {
    dir, run, D, ap, convs, toasts, notes, dropped, mk, put, Mt, now, check: async () => ({ ok: true, code: 0, ms: 10, waited: 0, text: 'ok' }), brain: (c) => c.end(),
    plan: (tasks, o = {}) => put(path.join(run, 'plan.json'), JSON.stringify({ name: 'P', dir, tasks, ...o })),
    ho: (id, acc) => put(path.join(run, 'handoff', id + '.md'), `# Handoff ${id}\nĐạt tiêu chí: ${acc}\n`),
    get p() { return D.plans[0]; }, t: (id) => D.plans[0].proj.tasks.find((x) => x.id === id), conv: (id) => convs.find((c) => c.sid === W.t(id).sid),
    log: () => D.plans[0].proj.log.map((x) => x.text).join('\n'),
    stop: () => { for (const p of D.plans) try { ap.stop(p); } catch {} D.plans.length = 0; },
  };
  return W;
}
const T = (id, o = {}) => ({ id, title: 'Việc ' + id, prompt: 'làm ' + id, touches: [`src/${id}/**`], parallel: true, phase: 1, ...o });
const go = (W) => { W.p.proj.approved = true; return W.ap.run(W.p); };
// session task mặc định: ghi Handoff "có" rồi kết thúc
const worker = (W, over = {}) => (c, m) => { const id = (/— task (\w+)\]/.exec(m) || [])[1] || (W.p && W.p.proj.tasks.find((t) => t.sid === c.sid) || {}).id; c.tid = id; if (over[id]) return over[id](c, m); W.ho(id, 'có'); c.end(); };

test('Plan ghi bằng Bash (không qua Write) vẫn hiện sau khi Claude trả lời xong; không tạo hai lần', async () => {
  const W = world(), c = W.mk();
  c.busy = true; c.turnStart = now();
  W.plan([T('a'), T('b')]);
  c.turnCards = [{ name: 'Bash', input: { command: `node gen.js > ${W.run.replace(/\\/g, '/')}/plan.json` } }];
  await zz(2500); c.end();
  await until(() => W.D.plans.length === 1, 'Plan mới');
  assert.equal(W.p.proj.tasks.length, 2);
  assert.equal(W.p.proj.arb, 'safe');
  assert.ok(W.toasts.some((x) => /Plan đề xuất/.test(x)), 'có thông báo');
  assert.equal(c.cards, 1);
  await W.ap._tick(); await W.ap._tick();
  assert.equal(W.D.plans.length, 1); assert.equal(c.cards, 1, 'không hiện thẻ lần hai');
  W.stop();
});

test('submit_plan: báo số task đã nhận; lỗi thì nói rõ và không tạo Plan; đường dẫn kiểu /c/… cũng nhận', async () => {
  const W = world(), c = W.mk();
  W.put(path.join(W.run, 'plan.json'), '{\n "name": "P",\n "tasks": [ { "id": "a" "title": 1 } ]\n}');
  assert.match((await W.ap.submitPlan(c.key, { run: W.run })).error, /dòng 3/);
  W.plan([T('a', { deps: ['zz'] })]);
  assert.match((await W.ap.submitPlan(c.key, { run: W.run })).error, /zz/);
  assert.equal(W.D.plans.length, 0);
  W.plan([T('a'), T('b'), T('c', { phase: 2, parallel: false })], { arbiter: 'full' });
  const bashPath = '/' + W.run[0].toLowerCase() + W.run.slice(2).replace(/\\/g, '/') + '/plan.json';
  const r = await W.ap.submitPlan(c.key, { run: /^[a-z]:/i.test(W.run) ? bashPath : W.run });
  assert.match(r.text, /3 task \/ 2 phase, 2 task chạy song song/);
  assert.equal(W.p.proj.arb, 'full');
  assert.match((await W.ap.submitPlan(c.key, { run: 'C:\\linh tinh' })).error, /runs/);
  W.stop();
});

test('Draft đã sửa tay không bị bản mới đè; chưa sửa thì thay luôn', async () => {
  const W = world(), c = W.mk();
  W.plan([T('a')]); await W.ap.submitPlan(c.key, { run: W.run });
  await zz(3000); W.plan([T('a'), T('b')]); await W.ap._intake(c, W.run, 'tool');
  assert.equal(W.p.proj.tasks.length, 2, 'chưa sửa → thay luôn');
  W.t('a').prompt = 'tôi sửa';
  await zz(3000); W.plan([T('a'), T('b'), T('c')]); await W.ap._intake(c, W.run, 'tool');
  assert.equal(W.t('a').prompt, 'tôi sửa'); assert.ok(W.p.proj.pending.draft);
  W.ap._applyPending(W.p);
  assert.equal(W.p.proj.tasks.length, 3); assert.equal(W.p.proj.pending, null); assert.ok(!W.p.proj.approved, 'vẫn là Draft, không tự chạy');
  W.stop();
});

test('JSON hỏng: báo một lần và nhờ session viết Plan sửa, không lặp mỗi 20 giây', async () => {
  const W = world(), c = W.mk();
  c.tools.set('x', { input: { command: 'python gen.py --run r1' } });
  W.put(path.join(W.run, 'plan.json'), '{ "tasks": [ oops ] }');
  await zz(2500);
  await W.ap._tick(); await W.ap._tick(); await W.ap._tick();
  assert.equal(c.sent.filter((x) => /plan\.json lỗi/.test(x.m)).length, 1);
  assert.equal(W.toasts.filter((x) => /chưa dùng được/.test(x)).length, 1);
  W.stop();
});

test('Plan đã xoá không tự hiện lại', async () => {
  const W = world(), c = W.mk();
  W.plan([T('a')]); await W.ap.submitPlan(c.key, { run: W.run });
  W.D.plans.length = 0; W.D.gone = [{ run: W.run, t: now() }];
  await zz(2500); await W.ap._tick();
  assert.equal(W.D.plans.length, 0);
  W.stop();
});

test('chạy trọn: song song, qua phase, xong', async () => {
  const W = world(), c = W.mk(); W.brain = worker(W);
  W.plan([T('a'), T('b'), T('c', { phase: 2, deps: ['a'] })]); await W.ap.submitPlan(c.key, { run: W.run });
  go(W);
  await until(() => W.p.run.state === 'done', 'xong Plan');
  assert.ok(W.p.proj.tasks.every((t) => t.st === 'done'));
  assert.match(W.conv('a').sent[0].m, /run_check/);
  assert.equal(new Set(W.dropped).size, 3, 'dọn cây build riêng của cả ba task');
  W.stop();
});

test('subagent chạy nền chưa xong → chưa đòi Handoff', async () => {
  const W = world(), c0 = W.mk(); let early = false;
  W.brain = worker(W, { a: (c, m) => {
    if (/chưa ghi Handoff/.test(m)) { early = true; W.ho('a', 'một phần'); return c.end(); }
    W.ho('a', 'một phần'); // Handoff ghi tạm khi subagent còn chạy — chưa được tính
    c.runningTasks = [{ type: 'local_agent' }]; c.end();
    setTimeout(() => { c.runningTasks = []; setTimeout(() => { c.busy = true; c.turnStart = now(); c.lastEnd = null; setTimeout(() => { W.ho('a', 'có'); c.end(); }, 30); }, 30); }, 200);
  } });
  W.plan([T('a')]); await W.ap.submitPlan(c0.key, { run: W.run }); go(W);
  await until(() => W.p.run.state === 'done', 'xong Plan');
  assert.equal(early, false); assert.doesNotMatch(W.log(), /chưa đạt/);
  W.stop();
});

test('Handoff "một phần" được sửa thành "có" sau đó → tự chạy tiếp', async () => {
  const W = world(), c = W.mk();
  W.brain = worker(W, { a: (x) => { W.ho('a', 'một phần'); x.end(); } });
  W.plan([T('a'), T('b', { phase: 2, deps: ['a'] })]); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => W.p.proj.hold && W.p.proj.hold.kind === 'acc', 'dừng chờ xem');
  assert.match(W.log(), /Dừng chờ bạn/);
  await zz(3000); W.ho('a', 'có'); await W.ap._tick();
  await until(() => W.p.run.state === 'done', 'chạy tiếp tới xong');
  W.stop();
});

test('Revision áp dụng rồi thì không dừng lại vì hộp chờ cũ', async () => {
  const W = world(), c = W.mk();
  W.brain = worker(W, { a: (x) => { W.ho('a', 'không'); x.end(); } });
  W.plan([T('a'), T('b')]); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => W.p.proj.hold && W.p.run.state === 'paused' && W.t('b').st === 'done', 'dừng ở a');
  await zz(3000); W.plan([T('a', { prompt: 'cách khác' }), T('b')], { change: 'x' }); await W.ap._intake(c, W.run, 'tool');
  assert.ok(W.p.proj.pending, 'GUI không nhờ sửa → chờ duyệt');
  W.brain = worker(W);
  W.ap._applyPending(W.p);
  W.p.proj.holdQ = [{ kind: 'pending', at: 1 }, { kind: 'blocked', at: 1 }]; // hộp cũ do bản trước lưu lại
  go(W);
  await until(() => W.p.run.state === 'done', 'xong');
  W.stop();
});

const ERR = (f) => `C:\\x\\${f}(12,5): error CS1002: ; expected\nBuild FAILED.`;
test('đỏ vì code dở của task khác: nhắc cả hai; vẫn vậy thì gọi Arbiter; Safe tự tạm dừng, không tự bỏ task', async () => {
  const W = world(), c = W.mk(); let arb = null;
  W.brain = (x, m) => { if (/\[Claude GUI · Arbiter\]/.test(m)) { arb = x; return; } x.tid = (/— task (\w+)\]/.exec(m) || [])[1] || x.tid; };
  W.plan([T('a'), T('b')]); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => ['a', 'b'].every((id) => W.t(id).st === 'run' && W.conv(id) && W.conv(id).busy), 'hai task chạy');
  const bash = (id, text) => W.ap.onToolDone(Object.assign(W.conv(id), { managed: true }), { name: 'Bash', input: { command: 'dotnet build' } }, text, true);
  bash('a', ERR('src\\b\\X.cs')); assert.equal(W.conv('a').sent.length, 1);
  bash('a', ERR('src\\b\\X.cs'));
  assert.match(W.conv('a').sent[1].m, /run_check/); assert.match(W.conv('b').sent[1].m, /viết dở/);
  bash('a', ERR('src\\b\\X.cs')); bash('a', ERR('src\\b\\X.cs'));
  await until(() => arb && arb.busy, 'Arbiter được gọi');
  assert.deepEqual([...arb.spawnOpts.tools], ['Read', 'Grep', 'Glob']);
  assert.match((await W.ap.arbDecide(arb.key, { cause: 'x', actions: [{ do: 'bay' }] })).error, /CHƯA nhận/);
  assert.match((await W.ap.arbDecide(arb.key, { cause: 'b đổi hợp đồng', actions: [{ do: 'pause_until', task: 'a', until: 'b', note: 'chờ b' }, { do: 'skip', task: 'a' }] })).text, /Chờ người dùng duyệt: skip/);
  arb.end();
  await until(() => (W.t('a').pauseBy || []).some((x) => x.until === 'b'), 'a bị tạm dừng tới khi b xong');
  await until(() => (W.p.proj.arbAsk || []).length === 1, 'đề xuất bỏ task chờ duyệt');
  W.conv('a').end();
  await until(() => W.t('a').st === 'pause', 'a dừng hẳn');
  W.brain = worker(W); W.ho('b', 'có'); W.conv('b').end();
  await until(() => W.t('b').st === 'done' && W.t('a').st === 'done', 'b xong → a tự chạy tiếp tới xong');
  await until(() => W.p.run.state === 'done', 'xong Plan');
  W.stop();
});

test('Full: task "một phần" không dừng Plan, Arbiter cho làm nốt; quá 2 lần thì để lại, việc khác vẫn chạy hết', async () => {
  const W = world(), c = W.mk(); let asks = 0;
  const w = worker(W, { a: (x) => { W.ho('a', 'một phần'); x.end(); } });
  W.brain = async (x, m) => { if (/\[Claude GUI · Arbiter\]/.test(m)) { asks++; await W.ap.arbDecide(x.key, { cause: 'thiếu phần đuôi', actions: [{ do: 'continue', task: 'a', note: 'làm nốt phần đuôi' }] }); return x.end(); } w(x, m); };
  W.plan([T('a'), T('b'), T('c', { phase: 2, deps: ['b'] }), T('d', { phase: 2, deps: ['a'] })], { arbiter: 'full' });
  await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => W.p.run.state === 'paused' && W.p.proj.hold, 'dừng khi hết việc chạy được');
  assert.equal(asks, 2); assert.equal(W.t('b').st, 'done'); assert.equal(W.t('c').st, 'done'); assert.equal(W.t('d').st, 'wait');
  assert.equal(W.p.proj.hold.task, 'a');
  assert.ok(W.conv('a').sent.some((x) => /làm nốt phần đuôi/.test(x.m)), 'lời Arbiter tới được task');
  await zz(1500);
  assert.match(fs.readFileSync(path.join(W.run, 'arbiter.md'), 'utf8'), /thiếu phần đuôi/);
  W.stop();
});

test('Full: câu hỏi treo 10 phút tự bỏ qua; im lặng 30 phút thì gọi dậy, không coi là bạn bấm Dừng', async () => {
  const W = world(), c = W.mk(); let said = '';
  W.brain = (x, m) => { if (/im lặng 30 phút/.test(m)) { W.ho('a', 'có'); x.end(); } };
  W.plan([T('a')], { arbiter: 'full' }); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  const a = await until(() => W.t('a').st === 'run' && W.conv('a') && W.conv('a').busy && W.conv('a'), 'a chạy');
  a.perms.set('q', { tool: 'AskUserQuestion', at: now() - 11 * 60e3, skipWith: (m) => { said = m; a.perms.clear(); } });
  await W.ap._tick(); assert.match(said, /Tự chọn phương án an toàn/);
  a.lastEv = a.turnStart = now() - 31 * 60e3;
  await W.ap._tick();
  await until(() => W.p.run.state === 'done', 'làm tiếp tới xong');
  W.stop();
});

test('Full: Orchestrator không nộp Revision → nhắc 2 lần rồi chạy tiếp việc còn lại', async () => {
  const W = world(), c = W.mk(); let nudges = 0;
  const w = worker(W, { a: (x) => { W.ho('a', 'không'); W.put(path.join(W.run, 'replan', 'a.json'), '{"reason":"sai","severity":"block"}'); x.end(); } });
  W.brain = (x, m) => { if (x === c) { if (/không có người trả lời/.test(m)) nudges++; return x.end(); } w(x, m); };
  W.plan([T('a', { parallel: false }), T('b', { parallel: false })], { arbiter: 'full' }); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => W.p.proj.hold && W.p.proj.hold.kind === 'planning', 'gửi Orchestrator');
  const iv = setInterval(() => W.ap._tick(), 30);
  await until(() => W.t('b') && W.t('b').st === 'done', 'b vẫn chạy');
  clearInterval(iv);
  assert.equal(nudges, 2);
  W.stop();
});

test('run_check: truyền task đang chạy khác làm vùng cần chừa ra; kết quả lỗi gọn', async () => {
  const W = world(), c = W.mk(); let got = null; W.brain = () => {};
  W.plan([T('a'), T('b')]); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => ['a', 'b'].every((id) => W.t(id).st === 'run' && W.conv(id) && W.conv(id).busy), 'hai task chạy');
  W.check = async (o) => { got = o; return { ok: true, code: 1, ms: 4000, waited: 0, isolated: true, head: 'abc', took: 3, held: [{ f: 'src/b/X.cs', id: 'b' }], log: 'L', text: 'x'.repeat(50000) + '\n' + ERR('src\\a\\Y.cs') }; };
  const r = await W.ap.xs(W.t('a').sid, 'run_check', { command: 'dotnet test', cwd: 'src' });
  assert.equal(got.isolate, true); assert.deepEqual([...got.busy].map((x) => x.id), ['b']); assert.equal(got.cwd, path.join(W.dir, 'src'));
  assert.match(r.text, /✖ LỖI · exit code 1/); assert.match(r.text, /b: src\/b\/X\.cs/); assert.match(r.text, /Y\.cs:12 CS1002/); assert.ok(r.text.length < 12000);
  W.stop();
});

test('Draft chưa duyệt không bao giờ tự chạy, kể cả Full và Orchestrator không trả lời', async () => {
  const W = world(), c = W.mk();
  W.plan([T('a')], { arbiter: 'full' }); await W.ap.submitPlan(c.key, { run: W.run });
  await W.ap.run(W.p); assert.equal(W.p.run.state, 'idle');
  W.p.proj.hold = { kind: 'planning', at: now() - 60e3, req: 'x' }; c.lastEnd = { kind: 'done', t: now() };
  for (let i = 0; i < 5; i++) { await W.ap._tick(); await zz(1500); }
  assert.ok(!W.p.proj.approved); assert.equal(W.t('a').st, 'wait');
  W.stop();
});

test('Orchestrator ghi plan.json nhiều lần trong một turn: chỉ nhận bản cuối khi xong turn, rồi tự áp dụng (Full)', async () => {
  const W = world(), c = W.mk();
  const w = worker(W, { a: (x) => { if (W.t('a').prompt === 'bản cuối') { W.ho('a', 'có'); return x.end(); } W.ho('a', 'không'); W.put(path.join(W.run, 'replan', 'a.json'), '{"reason":"sai"}'); x.end(); } });
  let early = null;
  W.brain = async (x, m) => {
    if (x !== c) return w(x, m);
    await zz(3000); W.put(path.join(W.run, 'plan.json'), '{ hỏng'); W.ap.onToolResult(c, { name: 'Write', input: { file_path: path.join(W.run, 'plan.json') } });
    await zz(3000); W.plan([T('a', { prompt: 'bản dở' })]); W.ap.onToolResult(c, { name: 'Edit', input: { file_path: path.join(W.run, 'plan.json') } });
    assert.match((await W.ap.submitPlan(c.key, { run: W.run })).text, /khi bạn kết thúc turn/); await W.ap._tick();
    early = W.p.proj.pending || W.t('a').prompt === 'bản dở';
    await zz(3000); W.plan([T('a', { prompt: 'bản cuối' }), T('b')]); await zz(3000); c.end();
  };
  W.plan([T('a')], { arbiter: 'full' }); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => W.p.run.state === 'done', 'xong');
  assert.equal(early, false); assert.equal(W.p.proj.tasks.length, 2);
  W.stop();
});

test('Full: hỏng → sửa Plan → vẫn hỏng thì dừng sau 2 lần, không lặp cả đêm', async () => {
  const W = world(), c = W.mk(); let rev = 0, runs = 0;
  const w = worker(W, { a: (x) => { runs++; W.ho('a', 'không'); W.put(path.join(W.run, 'replan', 'a.json'), '{"reason":"vẫn sai"}'); x.end(); } });
  W.brain = async (x, m) => { if (x !== c) return w(x, m); rev++; await zz(3000); W.plan([T('a', { prompt: 'cách ' + rev }), T('b')]); await zz(2000); c.end(); };
  W.plan([T('a'), T('b')], { arbiter: 'full' }); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => W.p.run.state === 'paused' && W.p.proj.hold && W.p.proj.hold.kind === 'replan', 'dừng hẳn');
  await zz(20000); assert.equal(rev, 2); assert.equal(runs, 3); assert.equal(W.t('b').st, 'done');
  W.stop();
});

test('Full: task treo hoài → gọi dậy, chạy lại một lần, rồi để lại (không chạy lại mãi)', async () => {
  const W = world(), c = W.mk(); W.brain = () => {};
  W.plan([T('a')], { arbiter: 'full' }); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  const sids = new Set();
  for (let i = 0; i < 3; i++) {
    const x = await until(() => W.t('a').st === 'run' && W.conv('a') && W.conv('a').busy && W.conv('a'), 'a chạy lần ' + i);
    sids.add(x.sid); await zz(1500); x.lastEv = x.turnStart = now() - 31 * 60e3; await W.ap._tick(); await zz(6000);
  }
  await until(() => W.p.run.state === 'paused' && W.p.proj.hold, 'dừng');
  assert.equal(sids.size, 2); assert.equal(W.t('a').st, 'err');
  W.stop();
});

test('hết giới hạn trong lúc chờ Revision: không hẹn giờ chạy lại đè lên', async () => {
  const W = world(), c = W.mk(); let b = null;
  const w = worker(W, { a: (x) => { W.ho('a', 'không'); W.put(path.join(W.run, 'replan', 'a.json'), '{"reason":"sai"}'); x.end(); }, b: (x) => { b = x; } });
  W.brain = (x, m) => { if (x !== c) w(x, m); };
  W.plan([T('a'), T('b')], { arbiter: 'full' }); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => W.p.proj.hold && W.p.proj.hold.kind === 'planning' && b && b.busy, 'chờ Revision');
  b.end('error', { limit: true }); await zz(6000);
  assert.equal(W.p.run.resumeAt, 0); assert.equal(W.p.proj.hold.kind, 'planning'); assert.equal(W.t('b').st, 'pause');
  W.stop();
});

test('app mở lại khi đang chờ Orchestrator: Full gửi lại yêu cầu, Safe báo bạn', async () => {
  for (const arbiter of ['full', 'safe']) {
    const W = world(), c = W.mk();
    W.plan([T('a')], { arbiter }); await W.ap.submitPlan(c.key, { run: W.run });
    Object.assign(W.p.proj, { approved: true, hold: { kind: 'planning', at: now() - 60e3, req: 'sửa giúp phần X', disp: 'X' } }); W.p.run.state = 'paused';
    W.brain = () => {}; c.lastEnd = null; await W.ap._tick(); await zz(3000);
    if (arbiter === 'full') assert.ok(c.sent.some((x) => /sửa giúp phần X/.test(x.m))); else { assert.ok(W.p.proj.hold.lost); assert.match(W.log(), /bị ngắt/); }
    W.stop();
  }
});

test('Revision bỏ task đang tạm dừng giữa chừng → Plan vẫn chạy tới xong', async () => {
  const W = world(), c = W.mk(); let a = null;
  W.brain = worker(W, { a: (x) => { a = x; } });
  W.plan([T('a'), T('b', { phase: 2, deps: [] })]); await W.ap.submitPlan(c.key, { run: W.run }); go(W);
  await until(() => a && a.busy, 'a chạy');
  await W.ap._doAct(W.p, { do: 'note', task: 'a', note: 'x' }); W.t('a').pauseBy = [{ by: 'arbiter', reason: 'chờ', at: now() }]; a.end();
  await until(() => W.t('a').st === 'pause', 'a tạm dừng');
  await zz(3000); W.plan([T('b', { phase: 2 })]); await W.ap._intake(c, W.run, 'scan'); W.ap._applyPending(W.p); go(W);
  await until(() => W.p.run.state === 'done', 'xong Plan');
  assert.equal(W.t('a').st, 'skip');
  W.stop();
});

test('Draft: bản mới của Orchestrator không đổi Arbiter mode bạn đã tự chọn', async () => {
  const W = world(), c = W.mk();
  W.plan([T('a')]); await W.ap.submitPlan(c.key, { run: W.run });
  Object.assign(W.p.proj, { arb: 'ask', arbSet: true, mcp: ['mcp__x'], mcpSet: true });
  await zz(3000); W.plan([T('a'), T('b')], { arbiter: 'full', mcp: ['mcp__y'] }); await W.ap._intake(c, W.run, 'tool');
  assert.equal(W.p.proj.tasks.length, 2); assert.equal(W.p.proj.arb, 'ask'); assert.deepEqual([...W.p.proj.mcp], ['mcp__x']);
  W.stop();
});
