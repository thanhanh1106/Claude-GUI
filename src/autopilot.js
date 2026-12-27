'use strict';
// Dự án tự động: Claude (phiên điều phối, model mạnh) lên kế hoạch → ghi .claude-gui/runs/<id>/plan.json → GUI mở màn duyệt
// trong Lịch & hàng đợi (kế hoạch loại "project") → mỗi task chạy một phiên mới với model/effort riêng, nhận context.md +
// bàn giao của task trước → task xin đổi lịch / design đổi → hàng đợi dừng, phiên điều phối soạn bản sửa, người dùng duyệt.
// Mọi bước đều chạy qua Claude CLI như khi người dùng tự gõ.
(() => {
  const api = window.api;
  const CG = window.CG;
  const { h, svg, icon, toast, modal, confirmDialog, promptDialog, basename, MODES, EFFORTS } = CG;
  const S = () => CG.S;
  const A = () => CG.app;
  const SC = () => CG.sched;
  const C = window.APCore; // ap-core.js: kiểm tra Plan, đọc lỗi build, bộ canh, luật Arbiter
  const L = window.APLearn; // ap-learn.js: ước tính từ các task đã chạy trên máy này

  // trọng số chi phí tương đối theo giá output/MTok (Haiku 5.5 $0.5 · Sonnet 5.5 $10 · Opus 5.5 $20 · Fable 5.1 $50)
  const W = { haiku: 1, sonnet: 20, opus: 40, fable: 100 };
  const EW = { low: 0.6, medium: 1, high: 1.6, xhigh: 2, max: 2.6 };
  const MODELS = [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus'], ['fable', 'Fable']];
  const MN = Object.fromEntries(MODELS);
  const TST = { wait: ['○', 'Queued'], run: ['', 'Running'], done: ['✓', 'Done'], err: ['✕', 'Failed'], ask: ['?', 'Needs review'], part: ['◐', 'Stopped'], skip: ['–', 'Skipped'], pause: ['⏸', 'Paused'] };
  const isDone = (t) => t.st === 'done' || t.st === 'skip';
  const RUN_RE = /^(.*[\\/]\.claude-gui[\\/]runs[\\/][^\\/]+)[\\/]plan\.json$/i;
  const norm = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  const join = (...a) => a.filter(Boolean).map((x, i) => (i ? String(x).replace(/^[\\/]+/, '') : String(x).replace(/[\\/]+$/, ''))).join('\\');
  const up = (p, n) => { let x = String(p).replace(/[\\/]+$/, ''); for (let i = 0; i < n; i++) x = x.replace(/[\\/][^\\/]*$/, ''); return x; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const readText = async (f) => { const r = await api.apFs('read', f).catch(() => null); return r && r.ok ? r : null; };
  const writeText = (f, t) => api.apFs('write', f, t);
  const plans = () => (SC() ? SC().plans : []);
  const projects = () => plans().filter((p) => p.kind === 'project');
  const save = () => SC() && SC()._h.save();
  const render = () => SC() && SC()._h.render();
  function notify(title, body, bub) {
    if (!document.hasFocus()) api.notify(title, body);
    if (bub && CG.mascot && CG.mascot.bubble) try { CG.mascot.bubble([h('div', { text: title }), h('div', { class: 'mb-sub', text: body })], { ms: 7000 }); } catch {}
  }
  const log = (p, text) => { const L = (p.proj.log = p.proj.log || []); L.push({ t: Date.now(), text }); if (L.length > 300) L.splice(0, L.length - 300); };

  // =====================================================================
  // plan.json → task
  // =====================================================================
  const okModel = (m) => { m = String(m || '').toLowerCase(); return MODELS.some(([v]) => v === m) ? m : (/haiku/.test(m) ? 'haiku' : /sonnet/.test(m) ? 'sonnet' : /fable/.test(m) ? 'fable' : /opus/.test(m) ? 'opus' : 'sonnet'); };
  const okEff = (e) => (EFFORTS.some((x) => x.v === e) ? e : 'medium');
  function parseTasks(j) {
    const seen = new Set();
    return (Array.isArray(j.tasks) ? j.tasks : []).map((x, i) => {
      let id = String(x.id || 't' + (i + 1)).replace(/[^\w.-]/g, '').slice(0, 24) || 't' + (i + 1);
      while (seen.has(id)) id += '_';
      seen.add(id);
      return {
        id, phase: +x.phase || 1, title: String(x.title || x.name || `Task ${i + 1}`).slice(0, 200), prompt: String(x.prompt || ''),
        acc: String(x.acceptance || x.acc || ''), model: okModel(x.model), effort: okEff(x.effort), size: Math.max(1, Math.min(5, +x.size || 2)),
        why: String(x.why || ''), deps: (Array.isArray(x.deps) ? x.deps : []).map(String), cp: !!x.checkpoint, cont: !!x.continue,
        touches: (Array.isArray(x.touches) ? x.touches : typeof x.touches === 'string' ? [x.touches] : []).map((v) => String(v).trim().slice(0, 200)).filter(Boolean).slice(0, 20),
        par: x.parallel === true || x.par === true, builds: (Array.isArray(x.builds) ? x.builds : []).map((v) => String(v).trim()).filter(Boolean).slice(0, 10),
        status: x.status ? String(x.status) : '', st: 'wait', sid: '',
      };
    }).map((t, _i, all) => { t.deps = t.deps.filter((d) => d !== t.id && all.some((y) => y.id === d)); return t; });
  }
  const toJsonTask = (t) => ({ id: t.id, phase: t.phase, title: t.title, prompt: t.prompt, acceptance: t.acc, model: t.model, effort: t.effort, size: t.size, why: t.why, deps: t.deps, checkpoint: t.cp, continue: t.cont, touches: t.touches || [], parallel: !!t.par, ...((t.builds || []).length ? { builds: t.builds } : {}), ...(t.st !== 'wait' ? { status: t.st } : {}) });
  async function writePlanJson(p) {
    const P = p.proj;
    const j = { version: 1, name: p.name, goal: P.goal, dir: P.dir, addDirs: P.addDirs, phases: P.phases, mcp: P.mcp, arbiter: C.arbOf(P), ...(P.check ? { check: P.check } : {}), tasks: P.tasks.map(toJsonTask) };
    P.selfWrite = Date.now();
    await writeText(join(P.run, 'plan.json'), JSON.stringify(j, null, 2));
    const w = await readText(join(P.run, 'plan.json'));
    if (w) P.selfWrite = Math.max(P.selfWrite, w.mtime);
  }

  // =====================================================================
  // Nhận plan.json — mọi đường: Claude gọi submit_plan · Write/Edit · quét cuối turn và mỗi 20 giây.
  // (Trước đây chỉ bắt được Write/Edit: Plan ghi bằng Bash / script không bao giờ hiện.)
  // =====================================================================
  const winPath = (s) => String(s || '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/^\/([a-zA-Z])\//, (_, d) => d.toUpperCase() + ':/').replace(/\//g, '\\');
  const isAbs = (p) => /^[a-zA-Z]:\\|^\\\\/.test(p);
  const projOf = (runDir) => projects().find((x) => norm(x.proj.run) === norm(runDir));
  // dấu vết nội dung task lúc nhận từ Orchestrator → biết người dùng đã sửa Draft chưa
  const FP = ['id', 'title', 'prompt', 'acc', 'model', 'effort', 'size', 'deps', 'cp', 'cont', 'touches', 'par', 'phase'];
  function fpOf(ts) { const s = JSON.stringify(ts.map((t) => FP.map((k) => t[k]))); let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36); }
  const seenOf = (P) => Math.max(P.planSeen || 0, P.selfWrite ? P.selfWrite + 1500 : 0);
  // thư mục chạy được nhắc trong các lời gọi công cụ (vd script ghi plan.json sang repo khác)
  const RUNS_IN = /((?:[a-zA-Z]:|\/[a-zA-Z](?=\/))?[^\s"'`<>|;&()=:]*)[\\/]\.claude-gui[\\/]runs[\\/]([\w.-]+)/g;
  function mentioned(c, cards) {
    const out = new Set();
    for (const k of cards) for (const v of Object.values((k && k.input) || {})) {
      if (typeof v !== 'string') continue;
      for (const m of v.slice(0, 20000).matchAll(RUNS_IN)) {
        let r = winPath(m[1]);
        if (!isAbs(r)) r = c.cwd ? join(c.cwd, r.replace(/^\.(\\|$)/, '')) : '';
        if (r) out.add(join(r, '.claude-gui', 'runs', m[2]));
      }
    }
    return [...out];
  }
  // session nào viết ra Plan này (theo thư mục chạy được nhắc tới); không chắc thì để trống, đừng đoán bừa
  function ownerOf(runDir) {
    const id = basename(runDir).toLowerCase(), L = (A() ? A().convs() : []).filter((c) => !c.rs && !c.btw && !c.managed && c.tools);
    const hit = L.filter((c) => [...c.tools.values()].some((k) => Object.values(k.input || {}).some((v) => typeof v === 'string' && v.slice(0, 20000).toLowerCase().includes(id))));
    return hit.sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0))[0] || null;
  }
  function onToolResult(c, card) {
    if (!card || !['Write', 'Edit', 'MultiEdit'].includes(card.name)) return;
    const inp = card.input || {};
    let fp = winPath(inp.file_path || inp.path);
    if (fp && !isAbs(fp) && c.cwd) fp = join(c.cwd, fp); // đường dẫn tương đối (.claude-gui/runs/…/plan.json)
    const m = RUN_RE.exec(fp);
    if (m) setTimeout(() => intake(c, m[1], 'tool').catch((e) => console.error('autopilot', e)), 150);
  }
  function onTurnEnd(c) {
    if (!c || !c.sid || c.rs || c.btw || c.child) return;
    const cards = (c.turnCards || []).slice(), t0 = c.turnStart || 0;
    setTimeout(async () => {
      try {
        for (const p of projects()) if (p.proj.plannerSid === c.sid && p.proj.hold && p.proj.hold.kind === 'planning') await recheckPlan(p, c);
        if (!c.managed) await scan([c.cwd, ...(c.addDirs || []), ...mentioned(c, cards)], true, c, t0);
      } catch (e) { console.error('autopilot', e); }
    }, 400);
  }
  async function scan(dirs, deep, c, t0) {
    const D = SC() && SC()._D;
    dirs = [...new Set(dirs.filter(Boolean))];
    if (!D || !D.loaded || D.importing || !dirs.length) return;
    const r = await api.apScan(dirs, !!deep).catch(() => null);
    for (const x of (r && r.list) || []) {
      if (Date.now() - x.mtime < 1500) continue; // có thể đang ghi dở — lượt quét sau lấy
      const p = projOf(x.run);
      if (p) {
        const P = p.proj;
        // Plan tạo từ bản cũ của app: lấy tệp đang có làm mốc, đừng coi là bản mới
        if (!P.seen2) { P.seen2 = true; if (!(P.hold && P.hold.kind === 'planning')) { P.planSeen = Math.max(P.planSeen || 0, x.mtime); save(); continue; } }
        if (x.mtime <= seenOf(P)) continue;
      } else {
        if (x.mtime <= (D.scan0 || 0)) continue;
        const g = (D.gone || []).find((y) => norm(y.run) === norm(x.run));
        if (g && x.mtime <= g.t) continue;
      }
      const own = p ? (A().convs().find((y) => y.sid === p.proj.plannerSid && !y.rs) || null) : ownerOf(x.run) || (c && t0 && x.mtime >= t0 ? c : null);
      await intake(own, x.run, 'scan').catch((e) => console.error('autopilot', e));
    }
  }
  // subagent nền còn làm việc (im quá 45 phút coi như treo); lệnh nền kiểu server thì không tính
  const isShell = (x) => x.type === 'local_bash' || /^monitor/.test(x.type || '');
  const agentsOn = (c) => (c.runningTasks || []).some((x) => !isShell(x)) && Date.now() - (c.lastEv || 0) < 45 * 60e3;
  // Orchestrator trả lời xong / định kỳ: plan.json đã được ghi lại chưa
  async function recheckPlan(p, c) {
    const P = p.proj, H = SC()._h;
    if (c && (c.busy || agentsOn(c))) return false; // còn đang làm
    const r = await readText(join(P.run, 'plan.json'));
    if (r && r.mtime > seenOf(P)) { const x = await intake(c || null, P.run, 'scan'); if (!['same', 'bad', 'none'].includes(x.st)) return true; }
    const hd = P.hold, e = c && c.lastEnd, full = P.approved && C.arbOf(P) === 'full';
    if (!hd || hd.kind !== 'planning' || hd.sending || !p.on || (c && c.busy)) return false;
    const giveUp = (why) => {
      P.hold = null; log(p, why + ' — chạy tiếp các task còn lại'); report(p, why + '; Plan chạy tiếp theo bản cũ.');
      for (const t of P.tasks) if (['ask', 'err'].includes(t.st) && !t.left) t.left = 'Orchestrator chưa sửa được Plan';
      run(p);
    };
    if (!e || e.t < hd.at) { // yêu cầu bị đứt: app tắt giữa chừng, session không còn
      if (Date.now() - hd.at < 30e3) return false;
      const n = (hd.resent || 0) + 1;
      if (full && n <= 2) { P.hold = null; log(p, 'Orchestrator bị ngắt giữa chừng — gửi lại yêu cầu'); const q = askPlanner(p, hd.req || hd.why, hd.disp || hd.why); if (P.hold) P.hold.resent = n; await q; return false; }
      if (full) { giveUp('Không gửi được yêu cầu cho Orchestrator'); return false; }
      if (!hd.answered) { hd.answered = Date.now(); hd.lost = true; log(p, 'Orchestrator bị ngắt giữa chừng, chưa có Revision'); save(); render(); notify('Claude GUI · Orchestrator bị ngắt', `${p.name}: mở Autopilot để gửi lại yêu cầu sửa Plan`, true); }
      return false;
    }
    if (e.kind === 'error' && (e.limit || H.limitOut())) { // hết giới hạn giữa chừng → tự nhắc làm tiếp khi hồi
      if (!hd.retryAt) { hd.retryAt = H.resumeTime(e); p.run.note = `Orchestrator hết giới hạn. Tự làm tiếp lúc ${H.fmtTime(hd.retryAt)}.`; log(p, p.run.note); save(); render(); }
      else if (Date.now() > hd.retryAt) { hd.retryAt = 0; hd.at = Date.now(); save(); c.send('Giới hạn đã hồi. Làm tiếp bản sửa Plan đang dở: ghi lại plan.json rồi gọi submit_plan.', '↻ Làm tiếp bản sửa Plan'); }
      return false;
    }
    if (full && e.kind !== 'stopped') { // chạy đêm: không có ai trả lời Orchestrator
      hd.nudge = (hd.nudge || 0) + 1;
      if (hd.nudge <= 2) { hd.at = Date.now(); save(); c.send('Plan này đang chạy tự động, không có người trả lời. Tự chọn phương án an toàn nhất, ghi lại toàn bộ plan.json rồi gọi submit_plan. Không cần sửa gì thì vẫn gọi submit_plan với plan.json hiện có, thêm trường "change" nêu lý do.', '↻ Nhắc nộp Revision'); return false; }
      giveUp('Orchestrator không nộp Revision sau 2 lần nhắc');
      return false;
    }
    if (!hd.answered) { hd.answered = Date.now(); log(p, 'Orchestrator đã trả lời nhưng chưa ghi lại plan.json'); save(); render(); notify('Claude GUI · Orchestrator cần bạn', `${p.name}: đã trả lời nhưng chưa nộp Revision — có thể đang hỏi lại bạn`, true); }
    return false;
  }

  const BAD = new Map(); // thư mục chạy → { mtime, n }: bản lỗi đã báo (mỗi bản chỉ báo một lần)
  function badPlan(c, runDir, mtime, error) {
    if (c && c.busy) return false; // Claude còn đang làm — có thể sắp sửa; hết turn quét lại
    const k = norm(runDir), b = BAD.get(k) || { mtime: 0, n: 0 };
    if (b.mtime === mtime) return false;
    b.mtime = mtime; b.n++; BAD.set(k, b);
    const back = !!(c && c.sid && !(c.perms && c.perms.size) && b.n <= 2);
    toast(`Plan “${basename(runDir)}” chưa dùng được — ${error.split('\n')[0]}${back ? ' (đã báo lại cho Claude sửa)' : ''}`, true);
    const p = projOf(runDir); if (p) log(p, 'plan.json lỗi: ' + error.split('\n')[0]);
    if (back) c.send(`[Claude GUI · plan.json lỗi] ${join(runDir, 'plan.json')} chưa dùng được:\n${error}\nSửa tệp rồi gọi submit_plan với run = ${runDir}. Không làm gì khác.`, '⚠ plan.json lỗi — nhờ Claude sửa');
    return back;
  }

  const TAKING = new Map(); // hai đường cùng thấy một tệp → lần lượt
  async function intake(c, runDir, how) {
    const k = norm(runDir);
    while (TAKING.has(k)) await TAKING.get(k);
    const job = intake0(c, runDir, how);
    TAKING.set(k, job.catch(() => {}));
    try { return await job; } finally { TAKING.delete(k); }
  }
  async function intake0(c, runDir, how) {
    const file = join(runDir, 'plan.json'), sub = how === 'submit';
    const r = await readText(file);
    if (!r) return { st: 'none', error: `Không đọc được ${file}. Ghi plan.json vào đúng chỗ đó.` };
    let p = projOf(runDir);
    const same = p && r.mtime <= seenOf(p.proj);
    if (same && !sub) return { st: 'same', p };
    // Plan đã duyệt: Orchestrator ghi plan.json nhiều lần trong một turn → chỉ nhận bản cuối, khi turn kết thúc
    const midTurn = !!(p && p.proj.approved && c && c.busy);
    if (midTurn && !sub) return { st: 'same', p };
    let j;
    try { j = JSON.parse(r.text.replace(/^\uFEFF/, '')); } catch (e) { const error = C.jsonError(r.text, e); if (!sub) badPlan(c, runDir, r.mtime, error); return { st: 'bad', error }; }
    const chk = C.checkPlan(j), tasks = parseTasks(j);
    if ((sub && chk.errors.length) || !tasks.length) { const error = chk.errors.map((x) => '- ' + x).join('\n'); if (!sub) badPlan(c, runDir, r.mtime, error); return { st: 'bad', error }; }
    BAD.delete(norm(runDir));
    if (same) return { st: 'same', p, ...chk };
    if (midTurn) return { st: 'later', p, d: diffTasks(p.proj.tasks, tasks), ...chk };
    const meta = { goal: j.goal, name: j.name, phases: Array.isArray(j.phases) && j.phases.length ? j.phases : null, mcp: Array.isArray(j.mcp) ? j.mcp.map(String) : null, check: j.check && typeof j.check === 'object' ? j.check : null };
    if (!p) {
      p = newProject(c || { sid: '', title: '', cwd: '' }, runDir, j, tasks);
      Object.assign(p.proj, { planSeen: r.mtime, seen2: true, fp: fpOf(p.proj.tasks), issues: chk.errors });
      const D = SC()._D;
      D.gone = (D.gone || []).filter((y) => norm(y.run) !== norm(runDir));
      D.plans.unshift(p);
      api.apExclude(p.proj.dir).catch(() => {});
      log(p, `${c && c.title ? `Session “${c.title}”` : 'Claude'} nộp Plan ${tasks.length} task`);
      save(); render(); announce(c, p, 'new');
      return { st: 'new', p, ...chk };
    }
    const P = p.proj;
    P.planSeen = r.mtime; P.seen2 = true;
    if (c && c.sid && !P.plannerSid) P.plannerSid = c.sid;
    if (!P.approved) {
      // bạn đã sửa Draft bằng tay → không đè, để bạn chọn
      if (P.fp && fpOf(P.tasks) !== P.fp) {
        P.pending = { tasks, meta, change: String(j.change || ''), at: Date.now(), from: (c && c.sid) || '', draft: true, issues: chk.errors };
        if (P.hold && P.hold.kind === 'planning') P.hold = null;
        log(p, 'Orchestrator nộp bản mới trong khi Draft đã được sửa tay — chờ bạn chọn');
        save(); render(); announce(c, p, 'conflict');
        return { st: 'conflict', p, ...chk };
      }
      setMeta(p, meta);
      P.tasks = tasks.map((t) => ({ ...t, st: t.status === 'done' ? 'done' : 'wait' }));
      P.fp = fpOf(P.tasks); P.issues = chk.errors; P.hold = null; P.pending = null;
      if (C.ARB[j.arbiter]) { P.arbHint = j.arbiter; if (!P.arbSet) P.arb = j.arbiter; } // bạn đã tự chọn mode thì giữ của bạn
      log(p, 'Orchestrator cập nhật Draft' + (j.change ? ': ' + j.change : ''));
      save(); render(); announce(c, p, 'upd');
      return { st: 'upd', p, ...chk };
    }
    // đã duyệt → Revision. Chỉ tự áp khi chính GUI nhờ sửa và Arbiter mode cho phép
    const asked = !!(P.hold && P.hold.kind === 'planning'), mode = C.arbOf(P), d = diffTasks(P.tasks, tasks);
    if (!asked && !d.add.length && !d.del.length && !d.chg.length) { save(); return { st: 'same', p, ...chk }; }
    if (asked && mode === 'full' && chk.errors.length && badPlan(c, runDir, r.mtime, chk.errors.map((x) => '- ' + x).join('\n'))) return { st: 'bad', p, error: chk.errors.join('\n') };
    P.pending = { tasks, meta, change: String(j.change || ''), at: Date.now(), from: (c && c.sid) || '', issues: chk.errors };
    log(p, 'Orchestrator gửi Revision' + (j.change ? ': ' + j.change : ''));
    if (asked && !chk.errors.length && (mode === 'full' || (mode === 'safe' && C.orderOnly(d)))) {
      report(p, `Tự áp dụng Revision: ${j.change || 'không ghi lý do'} (+${d.add.length} ~${d.chg.length} −${d.del.length})`);
      applyPending(p); toast(`Đã tự áp dụng Revision cho “${p.name}”`); run(p);
      return { st: 'applied', p, d, ...chk };
    }
    hold(p, { kind: 'pending' }, 'Revision đã sẵn sàng — xem và duyệt');
    announce(c, p, 'pending');
    return { st: 'pending', p, d, ...chk };
  }
  function setMeta(p, m) {
    if (!m) return;
    const P = p.proj;
    if (m.goal) P.goal = String(m.goal);
    if (m.phases) P.phases = m.phases;
    if (m.mcp && !P.mcpSet) P.mcp = m.mcp;
    if (m.check) P.check = m.check;
    if (m.name) p.name = String(m.name).slice(0, 80);
  }
  // công cụ submit_plan
  async function submitPlan(key, a) {
    const c = S().convs.get(key);
    if (!c) return { error: 'Không thấy session này trong Claude GUI.' };
    let dir = winPath(a && (a.run || a.path)).replace(/\\plan\.json$/i, '').replace(/\\+$/, '');
    if (dir && !isAbs(dir)) dir = join(c.cwd, dir.replace(/^\.\\/, ''));
    if (!/\\\.claude-gui\\runs\\[^\\]+$/i.test(dir)) return { error: 'CHƯA nhận: "run" phải là đường dẫn tuyệt đối của thư mục chạy, dạng <thư mục dự án>\\.claude-gui\\runs\\<runId>, có plan.json bên trong.' };
    const x = await intake(c, dir, 'submit');
    if (x.error) return { error: `CHƯA nhận được Plan:\n${x.error}\nSửa plan.json rồi gọi lại submit_plan.` };
    const P = x.p.proj, n = P.tasks.length, ph = new Set(P.tasks.map((t) => +t.phase || 1)).size, pr = P.tasks.filter((t) => partners(P, t).length).length;
    const w = (x.warns || []).length ? '\nLưu ý:\n' + x.warns.map((y) => '- ' + y).join('\n') : '';
    const df = x.d ? ` (+${x.d.add.length} task mới, ~${x.d.chg.length} task sửa, −${x.d.del.length} task bỏ)` : '';
    if (x.st === 'later') return { text: `plan.json hợp lệ${df}. Revision của “${x.p.name}” được nhận khi bạn kết thúc turn — còn sửa gì thì sửa nốt rồi gọi lại, xong thì kết thúc turn.${w}` };
    if (x.st === 'pending') return { text: `Đã nhận Revision của “${x.p.name}”${df}. Đang chờ người dùng duyệt trong Autopilot.${w}` };
    if (x.st === 'applied') return { text: `Đã nhận và áp dụng Revision của “${x.p.name}”${df}. Plan chạy tiếp.${w}` };
    if (x.st === 'conflict') return { text: `Đã nhận bản mới (${n} task), nhưng người dùng đã sửa Draft bằng tay — họ sẽ chọn giữ bản nào trong Autopilot.${w}` };
    if (P.approved) return { text: `Plan “${x.p.name}” đã được duyệt trước đó và plan.json không có thay đổi mới.${w}` };
    return { text: `Đã nhận Plan “${x.p.name}”: ${n} task / ${ph} phase, ${pr} task chạy song song được. Trạng thái: Draft, chờ người dùng duyệt trong trang Autopilot. Không tự làm task nào.${w}` };
  }
  function newProject(c, runDir, j, tasks) {
    const st = S().settings;
    const dir = j.dir && typeof j.dir === 'string' ? j.dir : (c.cwd || up(runDir, 3));
    const sched = SC();
    const p = sched._newPlan({ name: String(j.name || basename(runDir)).slice(0, 80) });
    Object.assign(p, {
      kind: 'project', nodes: [], on: true,
      proj: {
        run: runDir, dir, addDirs: Array.isArray(j.addDirs) ? j.addDirs.map(String) : [], goal: String(j.goal || ''),
        phases: Array.isArray(j.phases) && j.phases.length ? j.phases : [{ id: 1, name: 'Phase 1' }],
        mcp: Array.isArray(j.mcp) ? j.mcp.map(String) : [], tasks: tasks.map((t) => ({ ...t, st: 'wait' })),
        plannerSid: c.sid, plannerTitle: c.title || '', approved: false, mode: 'acceptEdits',
        arb: C.ARB[j.arbiter] ? j.arbiter : 'safe', arbHint: C.ARB[j.arbiter] ? j.arbiter : '', arbs: [], arbAsk: [], check: j.check && typeof j.check === 'object' ? j.check : null,
        designCheck: st.apDesignCheck !== false, checkedPhases: [], hold: null, pending: null, log: [],
        maxPar: +st.apMaxPar || 3, overlap: st.apOverlap || 'serial', pausePol: st.apPausePol || 'auto', limitReduce: st.apLimitReduce !== false, board: [],
      },
    });
    p.trig = { ...p.trig, type: 'now' };
    return p;
  }
  // báo Plan mới / bản mới ở mọi nơi bạn có thể đang nhìn: khung chat, trang Autopilot, thông báo có nút
  const CARD = {
    new: (p) => [`Plan đề xuất: ${p.name} · ${p.proj.tasks.length} task`, 'Mở để xem, sửa prompt / model / effort rồi duyệt', 'Mở để duyệt'],
    upd: (p) => [`Đã cập nhật Plan: ${p.name} · ${p.proj.tasks.length} task`, 'Draft trong Autopilot đã được thay bằng bản mới', 'Mở để duyệt'],
    pending: (p) => [`Revision: ${p.name}`, 'Plan đang tạm dừng — xem thay đổi rồi áp dụng', 'Xem Revision'],
    conflict: (p) => [`Bản mới của Plan: ${p.name}`, 'Bạn đã sửa Draft bằng tay nên bản mới chưa được áp — chọn giữ bản nào', 'Chọn'],
  };
  function announce(c, p, kind) {
    const t = CARD[kind](p), U = SC()._U, open = () => SC().open(p.id);
    if (c && c.addToTurn) c.addToTurn(h('div', { class: 'ap-card' }, h('span', { class: 'ic', html: svg('clock', 22) }),
      h('div', { class: 'tx' }, h('b', { text: t[0] }), h('small', { text: t[1] })), h('button', { class: 'btn primary sm', text: t[2], onclick: open })));
    const el = document.activeElement, typing = !!(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.closest && el.closest('.sched'));
    if (U && U.open && kind === 'new' && !typing) { U.sel = p.id; U.node = null; render(); }
    if (!(U && U.open && U.sel === p.id)) toast(`${t[0]} — ${t[1].charAt(0).toLowerCase() + t[1].slice(1)}`, null, { label: t[2], fn: open });
    notify('Claude GUI · ' + t[0], t[1], true);
  }

  // =====================================================================
  // Chạy
  // =====================================================================
  const running = new Map(); // id dự án -> mã lần chạy
  const again = new Set(); // bấm chạy tiếp khi vòng cũ chưa thoát hẳn → vòng cũ thoát xong thì chạy lại
  function hold(p, hd, note) {
    const P = p.proj;
    if (P.hold && !['check', 'planning', 'blocked'].includes(P.hold.kind)) {
      if (hd.kind === 'blocked') return 'stop';
      if (hd.task !== P.hold.task || hd.kind !== P.hold.kind) {
        if (hd.kind !== 'pending') (P.holdQ = P.holdQ || []).push({ ...hd, at: Date.now(), note: note || '' });
        log(p, 'Thêm việc cần bạn xem: ' + (note || hd.kind));
        save(); render();
        return 'stop';
      }
    }
    P.hold = { ...hd, at: Date.now() };
    p.run.state = 'paused'; p.run.resumeAt = 0; p.run.note = note || '';
    log(p, 'Dừng chờ bạn: ' + (note || hd.kind));
    save(); render();
    notify('Claude GUI · Plan tạm dừng', `${p.name}: ${note || ''}`, true);
    return 'stop';
  }
  const phaseName = (P, id) => ((P.phases || []).find((x) => +x.id === +id) || {}).name || `Phase ${id}`;
  // thứ tự chạy = thứ tự hiển thị (theo giai đoạn, rồi theo vị trí)
  const ordered = (P) => P.tasks.map((t, k) => [t, k]).sort((a, b) => (+a[0].phase || 1) - (+b[0].phase || 1) || a[1] - b[1]).map((x) => x[0]);
  // =====================================================================
  // Chạy song song: task cùng giai đoạn, không phụ thuộc nhau, đều bật "song song", vùng sửa (touches) không chồng nhau
  // =====================================================================
  const UNLIM = 999; // "Không giới hạn": chạy hết các task đủ điều kiện cùng lúc
  const INF = new Set(); // `${dự án}:${task}` đang có vòng chạy (tránh chạy trùng)
  const kicks = new Map(); // đánh thức vòng chạy của dự án
  const kick = (p) => { const k = kicks.get(p.id); if (k) { kicks.delete(p.id); k(); } };
  const WAIT = new Map(); // `${dự án}:${task}` → task đang gọi wait_for
  const prefixOf = (g) => { let x = String(g || '').replace(/\\/g, '/').trim().replace(/^\.\//, ''); const k = x.search(/[*?[{]/); if (k >= 0) x = x.slice(0, k).replace(/[^/]*$/, ''); return x.replace(/\/+$/, '').toLowerCase(); };
  const pathOverlap = (a, b) => { const x = prefixOf(a), y = prefixOf(b); return !x || !y || x === y || x.startsWith(y + '/') || y.startsWith(x + '/'); };
  // không khai báo vùng sửa = có thể đụng mọi thứ
  const touchOverlap = (a, b) => !(a.touches || []).length || !(b.touches || []).length || a.touches.some((x) => b.touches.some((y) => pathOverlap(x, y)));
  const dependsOn = (P, a, b) => { const seen = new Set(); const walk = (t) => (t.deps || []).some((d) => d === b.id || (!seen.has(d) && (seen.add(d), walk(P.tasks.find((x) => x.id === d) || { deps: [] })))); return walk(a); };
  const canPair = (P, a, b) => !!(a.par && b.par && (+a.phase || 1) === (+b.phase || 1) && !a.cont && !b.cont && !dependsOn(P, a, b) && !dependsOn(P, b, a));
  const partners = (P, t) => ((+P.maxPar || 1) > 1 ? P.tasks.filter((x) => x !== t && x.st !== 'skip' && canPair(P, t, x) && (P.overlap === 'worktree' || !touchOverlap(t, x))) : []);
  const flying = (p) => p.proj.tasks.filter((t) => INF.has(p.id + ':' + t.id));
  const convOf = (t) => (t.sid && A() ? A().convs().find((x) => x.sid === t.sid && !x.rs) : null);
  function effMax(p) {
    const P = p.proj;
    let n = Math.max(1, Math.min(UNLIM, +P.maxPar || 1));
    if (n > 1 && P.limitReduce !== false) { const L = SC()._h.limits(); if (L.s && L.s.pct >= 85) n = 1; }
    return n;
  }
  // task kế tiếp được phép chạy ngay (null = chờ). wt = chạy trong worktree riêng vì trùng vùng sửa với task đang chạy
  function pickNext(p) {
    const P = p.proj, fly = flying(p), runN = fly.filter((x) => x.st === 'run').length;
    if (fly.length && runN >= effMax(p)) return null;
    // task dừng mà Arbiter đang xử lý vẫn tính là việc của phase này → chưa sang phase sau
    const live = P.tasks.filter((x) => !isDone(x) && (!['ask', 'err', 'part'].includes(x.st) || arbiting(p, x.id)));
    if (!live.length) return null;
    const minPhase = Math.min(...live.map((x) => +x.phase || 1));
    for (const t of ordered(P)) {
      if (isDone(t) || t.st === 'ask' || t.st === 'err' || t.st === 'part') continue;
      if (INF.has(p.id + ':' + t.id) || (t.pauseBy || []).length) continue;
      if (!t.deps.every((d) => { const x = P.tasks.find((y) => y.id === d); return !x || isDone(x); })) continue;
      if ((+t.phase || 1) > minPhase) break; // giai đoạn sau chỉ bắt đầu khi giai đoạn trước xong hết
      if (!fly.length) return { t, wt: false };
      if (!t.par || t.cont || fly.some((x) => !x.par)) return null; // task chạy một mình: đợi các task đang chạy xong, không cho task khác chen trước
      // không tách được cây build (không phải git…) mà cùng build một thứ → lần lượt
      if (P.noIso && (t.builds || []).length && fly.some((x) => (x.builds || []).some((b) => t.builds.includes(b)))) continue;
      const ov = fly.some((x) => touchOverlap(t, x));
      if (ov && P.overlap !== 'worktree') continue;
      return { t, wt: ov };
    }
    return null;
  }
  const segOpen = (t, k) => { const L = (t.segs = t.segs || []); const l = L[L.length - 1]; if (l && !l.b) l.b = Date.now(); L.push({ a: Date.now(), k }); if (L.length > 40) L.splice(0, L.length - 40); };
  const segClose = (t) => { const L = t.segs || []; const l = L[L.length - 1]; if (l && !l.b) l.b = Date.now(); };
  // ---------- bảng tin chung (RUN/board.md + lưu trong dự án)
  const who = (by) => (by === 'user' ? 'Người dùng' : by === 'arbiter' ? 'Arbiter' : 'Task ' + by);
  const fmtNote = (x) => `[${new Date(x.t).toTimeString().slice(0, 5)}] ${x.from === 'user' ? 'Người dùng' : x.from === 'arbiter' ? 'Arbiter' : x.from} → ${x.to === 'all' ? 'tất cả' : x.to === 'user' ? 'người dùng' : x.to}${x.kind === 'pause' ? ' ⏸ xin tạm dừng' : x.kind === 'resume' ? ' ▶ cho chạy tiếp' : ''}: ${x.text}`;
  const boardT = new Map();
  function boardAdd(p, e) {
    const P = p.proj, B = (P.board = P.board || []);
    B.push({ t: Date.now(), ...e, text: String(e.text || '').slice(0, 4000) });
    if (B.length > 200) B.splice(0, B.length - 200);
    clearTimeout(boardT.get(p.id));
    boardT.set(p.id, setTimeout(() => writeText(join(P.run, 'board.md'), `# Board — ${p.name}\n\nCác task chạy song song nhắn cho nhau (Claude GUI ghi lại).\n\n` + B.map((x) => '- ' + fmtNote(x)).join('\n') + '\n').catch(() => {}), 800));
    save(); render();
  }
  function wake(p, tid, ev) { const k = p.id + ':' + tid, w = WAIT.get(k); if (!w) return false; WAIT.delete(k); clearTimeout(w.timer); w.res(ev); return true; }
  // đưa tin tới một task: đang chờ wait_for → trả ngay; đang chạy → chèn vào lượt hiện tại; chưa chạy / đang dừng → hộp thư
  async function deliver(p, t, msg, from) {
    if (isDone(t)) return `${t.id} đã xong — tin chỉ lưu ở Board.`;
    if (wake(p, t.id, { kind: 'note', text: msg })) return `${t.id} đang chờ (wait_for) — đã nhận ngay.`;
    const c = convOf(t);
    if (t.st === 'run' && c && c.busy) {
      (t.recent = t.recent || []).push(msg); if (t.recent.length > 20) t.recent.shift(); // wait_for gọi sau đó trả lại luôn, không chờ suông
      await c.send(msg + '\n(Tin từ task chạy song song cùng Plan — đọc, điều chỉnh nếu liên quan rồi làm tiếp việc của bạn. Cần trả lời thì dùng post_note.)', `📨 Tin từ ${from === 'user' ? 'bạn' : from}`);
      return `${t.id} đang chạy — sẽ đọc ở step kế tiếp.`;
    }
    (t.inbox = t.inbox || []).push(msg);
    save();
    return `${t.id} ${t.st === 'pause' ? 'đang tạm dừng' : t.st === 'run' ? 'đang giữa hai turn' : 'chưa chạy'} — sẽ nhận khi bắt đầu / chạy tiếp.`;
  }
  async function applyPause(p, t, by, reason, waitStop, until) {
    t.pauseBy = (t.pauseBy || []).filter((x) => x.by !== by);
    t.pauseBy.push({ by, reason: String(reason || '').slice(0, 600), at: Date.now(), ...(until ? { until } : {}) });
    log(p, `${who(by)} tạm dừng ${t.id}: ${String(reason || '').slice(0, 100)}`);
    save(); render();
    if (!INF.has(p.id + ':' + t.id)) return `${t.id} chưa chạy — sẽ không bắt đầu cho tới khi được cho chạy tiếp (resume_task).`;
    if (t.st === 'pause') return `${t.id} đã đang dừng.`;
    const msg = `⏸ [Autopilot] ${who(by)} cần bạn TẠM DỪNG: ${reason}\nLàm ngay: dừng ở điểm an toàn (không để code hỏng dở), trả lời MỘT dòng đang dở ở đâu rồi KẾT THÚC LƯỢT. Không ghi Handoff, không làm tiếp — Claude GUI sẽ nhắn khi được chạy tiếp (kèm ghi chú thay đổi).`;
    if (!wake(p, t.id, { kind: 'pause', text: msg })) { const c = convOf(t); if (c && c.busy) await c.send(msg, '⏸ Yêu cầu tạm dừng'); }
    if (!waitStop) return `Đã báo ${t.id} dừng ở điểm an toàn.`;
    const t0 = Date.now();
    while (Date.now() - t0 < 5 * 60e3 && t.st === 'run' && (t.pauseBy || []).length && INF.has(p.id + ':' + t.id)) await sleep(1500);
    return t.st === 'pause' ? `${t.id} đã dừng. Sửa xong thì gọi resume_task("${t.id}", "<đã đổi gì>").` : !INF.has(p.id + ':' + t.id) ? `${t.id} đã kết thúc.` : `${t.id} chưa dừng sau 5 phút (đang ở một step dài) — nó sẽ dừng ngay khi tới điểm an toàn. Gọi read_board để kiểm tra trước khi sửa phần dùng chung.`;
  }
  function releasePause(p, t, by, note) {
    const before = (t.pauseBy || []).length;
    t.pauseBy = by === '*' ? [] : (t.pauseBy || []).filter((x) => x.by !== by);
    if (note) (t.inbox = t.inbox || []).push(`▶ [Ghi chú từ ${by === '*' ? 'người dùng' : who(by).toLowerCase()} khi cho chạy tiếp] ${note}`);
    if (before && !t.pauseBy.length) log(p, `${t.id} được chạy tiếp`);
    save(); render(); kick(p);
  }
  // task vừa kết thúc vòng chạy: nhả các task nó đã tạm dừng, đánh thức task đang wait_for nó
  function afterTask(p, t) {
    const P = p.proj, st = (TST[t.st] || TST.wait)[1];
    if (isDone(t)) { WATCH.delete(p.id + ':' + t.id); api.apCheckDrop(P.dir, p.id + ':' + t.id); } // cây build riêng của task không cần nữa
    for (const x of P.tasks) if ((x.pauseBy || []).some((y) => y.until === t.id)) { x.pauseBy = x.pauseBy.filter((y) => y.until !== t.id); (x.inbox = x.inbox || []).push(`▶ ${t.id} đã kết thúc (${st}). Handoff: ${join(P.run, 'handoff', t.id + '.md')}`); if (!x.pauseBy.length) log(p, `${x.id} được chạy tiếp (${t.id} đã xong)`); kick(p); }
    for (const x of P.tasks) if ((x.pauseBy || []).some((y) => y.by === t.id)) releasePause(p, x, t.id, `Task ${t.id} đã kết thúc (${st}) mà chưa gọi resume_task — xem Handoff ${join(P.run, 'handoff', t.id + '.md')} nếu cần.`);
    for (const [k, w] of [...WAIT]) if (k.startsWith(p.id + ':') && (w.target === t.id || w.target === 'any')) wake(p, w.me, { kind: 'done', id: t.id, st });
  }
  // công cụ claude-gui cho task chạy song song (main.js → parity.js → đây)
  async function xs(key, name, a) {
    a = a || {};
    const conv = S().convs.get(key), sid = conv && conv.sid;
    let p = null, me = null;
    for (const q of projects()) { const t = sid && q.proj.tasks.find((x) => x.sid === sid); if (t) { p = q; me = t; break; } }
    if (!me) return { error: 'Session này không phải task của Task plan đang chạy.' };
    const P = p.proj;
    const find = (v) => { v = String(v || '').trim(); const k = v.replace(/^#/, ''); return P.tasks.find((x) => x.id === v || x.id === k) || (/^\d+$/.test(k) ? P.tasks[+k - 1] : null) || (v.length > 2 ? P.tasks.find((x) => x.title.toLowerCase().includes(v.toLowerCase())) : null); };
    const STN = { wait: 'Queued', run: 'Running', pause: 'Paused', done: 'Done', skip: 'Skipped', ask: 'Needs review', err: 'Failed', part: 'Stopped' };
    if (name === 'read_board') {
      const n = Math.max(1, Math.min(100, +a.last || 30));
      const pp = partners(P, me).map((x) => x.id);
      const lines = P.tasks.map((t) => `- ${t.id}${t === me ? ' (bạn)' : ''} · ${t.title} · ${STN[t.st] || t.st}${(t.pauseBy || []).length ? ` (bị ${t.pauseBy.map((x) => x.by === 'user' ? 'người dùng' : x.by).join(', ')} tạm dừng${t.pauseBy.some((x) => x.until) ? ' tới khi ' + t.pauseBy.filter((x) => x.until).map((x) => x.until).join(', ') + ' xong' : ''})` : ''} · phase ${t.phase}${t.deps.length ? ' · sau ' + t.deps.join(', ') : ''} · Scope: ${(t.touches || []).join(', ') || '(không khai báo)'}${t.wt && !t.wt.merged ? ' · worktree riêng' : ''}`);
      const notes = (P.board || []).slice(-n).map((x) => '- ' + fmtNote(x));
      return { text: `Plan: ${p.name}\nTask có thể chạy cùng lúc với bạn: ${pp.join(', ') || 'không có'}\n\n${lines.join('\n')}\n\nBảng tin (${join(P.run, 'board.md')}):\n${notes.join('\n') || '(trống)'}` };
    }
    if (name === 'post_note') {
      const to = String(a.to || '').trim(), text = String(a.text || '').trim().slice(0, 6000);
      if (!text) return { error: 'text trống' };
      const all = to.toLowerCase() === 'all';
      const targets = all ? P.tasks.filter((x) => x !== me && !isDone(x) && x.st !== 'skip') : [find(to)].filter((x) => x && x !== me);
      if (!targets.length) return { error: all ? 'Không còn task nào khác chưa xong.' : `Không thấy task "${to}". Gọi read_board để xem id.` };
      boardAdd(p, { from: me.id, to: all ? 'all' : targets[0].id, kind: 'msg', text });
      const out = [];
      for (const t of targets) out.push(await deliver(p, t, `📨 [Tin từ task ${me.id} — ${me.title}] ${text}`, me.id));
      return { text: 'Đã ghi lên Board. ' + out.join(' ') };
    }
    if (name === 'run_check') return runCheck(p, me, a);
    const t = find(a.task);
    if (name === 'wait_for') {
      const any = String(a.task || 'any').toLowerCase() === 'any';
      if (!any && !t) return { error: `Không thấy task "${a.task}".` };
      if (t === me) return { error: 'Không thể chờ chính mình.' };
      if (t && (isDone(t) || ['ask', 'err', 'part'].includes(t.st))) return { text: `${t.id}: ${STN[t.st] || t.st}. Handoff: ${join(P.run, 'handoff', t.id + '.md')}` };
      if ((me.inbox || []).length || (me.recent || []).length) return { text: 'Có tin chờ sẵn:\n' + [...(me.inbox || []).splice(0), ...(me.recent || []).splice(0)].join('\n') };
      const mins = Math.min(30, Math.max(1, +a.minutes || 10));
      const ev = await new Promise((res) => { const k = p.id + ':' + me.id; wake(p, me.id, { kind: 'replaced' }); const w = { me: me.id, target: any ? 'any' : t.id, res }; w.timer = setTimeout(() => { WAIT.delete(k); res({ kind: 'timeout' }); }, mins * 60e3); WAIT.set(k, w); });
      if (ev.kind === 'done') return { text: `${ev.id}: ${ev.st}. Handoff: ${join(P.run, 'handoff', ev.id + '.md')}` };
      if (ev.kind === 'note' || ev.kind === 'pause') return { text: ev.text };
      if (ev.kind === 'stopped') return { text: 'Plan đã bị dừng. Kết thúc turn.' };
      return { text: `Hết ${mins} phút — ${t ? `${t.id} vẫn ${STN[t.st] || t.st}` : 'chưa có gì mới'}. Làm phần khác của task hoặc gọi lại wait_for.` };
    }
    if (!t) return { error: `Không thấy task "${a.task}". Gọi read_board để xem id.` };
    if (t === me) return { error: 'Không áp dụng cho chính task của bạn.' };
    if (name === 'request_pause') {
      if (isDone(t)) return { error: `${t.id}: ${STN[t.st]} — không cần tạm dừng.` };
      if ((me.pauseBy || []).some((x) => x.by === t.id)) return { error: `Bạn đang bị ${t.id} tạm dừng — không dừng ngược lại được (tránh kẹt nhau). Dùng post_note.` };
      const reason = String(a.reason || '').trim() || '(không ghi lý do)';
      boardAdd(p, { from: me.id, to: t.id, kind: 'pause', text: reason });
      if (P.pausePol === 'ask') {
        (P.pauseAsk = P.pauseAsk || []).push({ id: Math.random().toString(36).slice(2, 8), by: me.id, task: t.id, reason, at: Date.now() });
        save(); render();
        notify('Claude GUI · task xin tạm dừng task khác', `${p.name}: ${me.id} xin dừng ${t.id} — ${reason.slice(0, 80)}`, true);
        return { text: `Đã gửi người dùng duyệt yêu cầu tạm dừng ${t.id}. Trong lúc chờ, làm phần khác; gọi read_board (hoặc wait_for("any")) để biết ${t.id} đã dừng chưa. Chưa thấy dừng thì KHÔNG sửa phần ${t.id} đang dùng.` };
      }
      return { text: await applyPause(p, t, me.id, reason, true) };
    }
    if (name === 'resume_task') {
      if (!(t.pauseBy || []).some((x) => x.by === me.id)) return { error: `${t.id} không bị bạn tạm dừng.` };
      const note = String(a.note || '').trim().slice(0, 4000);
      boardAdd(p, { from: me.id, to: t.id, kind: 'resume', text: note || '(không ghi chú)' });
      releasePause(p, t, me.id, note);
      return { text: `Đã cho ${t.id} chạy tiếp${note ? ' kèm ghi chú' : ''}.` };
    }
    return { error: 'Không có công cụ ' + name };
  }
  // =====================================================================
  // run_check: build / test của từng task trong cây riêng (main: check-main.js), có hàng đợi chung
  // =====================================================================
  const txt = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x && x.type === 'text' ? x.text : '')).join('\n') : '');
  const CHK = new Map(); // `${dự án}:${task}` → { cmd, t0 } lượt run_check đang chạy
  const LASTC = new Map(); // kết quả build / test gần nhất của task (đưa cho Arbiter)
  const WATCH = new Map(); // bộ đếm lỗi lặp của task
  const key = (p, t) => p.id + ':' + t.id;
  const inWtree = (t) => !!(t.wt && !t.wt.merged);
  const ranMs = (t) => (t.segs || []).filter((g) => g.k === 'run').reduce((n, g) => n + ((g.b || Date.now()) - g.a), 0);
  const secs = (ms) => (ms < 90e3 ? Math.round(ms / 1000) + ' giây' : Math.round(ms / 60e3) + ' phút');
  async function runCheck(p, t, a) {
    const P = p.proj, k = key(p, t), cmd = String(a.command || '').trim();
    if (!cmd) return { error: '"command" trống.' };
    const root = inWtree(t) ? t.wt.path : P.dir;
    let cwd = winPath(a.cwd); cwd = !cwd ? root : isAbs(cwd) ? cwd : join(root, cwd.replace(/^\.(\\|$)/, ''));
    const busy = flying(p).filter((x) => x !== t && !inWtree(x) && !isDone(x)).map((x) => ({ id: x.id, touches: x.touches || [] }));
    const ck = P.check || {};
    const off = P.useCheck === false ? 'đang tắt cây riêng ở hộp Parallel' : ck.isolate === false ? 'plan.json đặt check.isolate = false' : inWtree(t) ? 'task đã ở trong worktree riêng' : a.isolate === false ? 'bạn chọn isolate: false' : !busy.length ? 'không có task nào khác đang chạy' : '';
    CHK.set(k, { cmd, t0: Date.now() }); render();
    const r = await api.apCheck({ key: k, dir: P.dir, cwd, command: cmd, shell: a.shell || '', timeoutMs: Math.min(90, Math.max(1, +a.timeout_minutes || 20)) * 60e3, lock: String(a.lock || ''), isolate: !off, why: off,
      me: { id: t.id, touches: t.touches || [] }, busy, with: Array.isArray(a.with) ? a.with.map(String) : [], link: Array.isArray(ck.link) ? ck.link : [], copy: Array.isArray(ck.copy) ? ck.copy : [], logDir: join(P.run, 'logs') }).catch((e) => ({ ok: false, error: e.message }));
    CHK.delete(k); render();
    if (!r || !r.ok) return { error: 'Không chạy được: ' + ((r && r.error) || 'lỗi không rõ') };
    const out = String(r.text || '').replace(/\x1b\[[0-9;]*m/g, ''), bad = r.code !== 0 || r.timedOut, rc = C.readCheck(out, bad);
    feed(p, t, cmd, out, bad, r.isolated);
    const held = {}; for (const x of r.held || []) (held[x.id] = held[x.id] || []).push(x.f);
    const head = [`${r.cancelled ? '⏹ ĐÃ HUỶ' : r.timedOut ? '⏱ QUÁ GIỜ' : bad ? '✖ LỖI' : '✔ ĐẠT'} · exit code ${r.code} · ${secs(r.ms)}${r.waited > 3000 ? ` (xếp hàng ${secs(r.waited)})` : ''}`,
      r.isolated ? `Cây riêng: commit ${r.head} + ${r.took} tệp đang đổi${Object.keys(held).length ? '. Để ngoài (code dở của task khác): ' + Object.entries(held).map(([id, f]) => `${id}: ${f.slice(0, 5).join(', ')}${f.length > 5 ? ` +${f.length - 5}` : ''}`).join(' · ') : ''}` : `Chạy thẳng trong thư mục dự án${r.why ? ` (${r.why})` : ''}`,
      r.log ? `Log đầy đủ: ${r.log}` : ''].filter(Boolean).join('\n');
    const errs = rc.errors.length ? `\n\nLỗi (${rc.errors.length}):\n` + rc.errors.slice(0, 15).map((e) => `- ${e.file}${e.line ? ':' + e.line : ''} ${e.code} ${e.msg}`).join('\n') : rc.tests.length ? `\n\nTest hỏng (${rc.tests.length}):\n` + rc.tests.slice(0, 25).map((x) => '- ' + x).join('\n') : '';
    const max = bad ? 9000 : 3000;
    return { text: `${head}${errs}\n\nKết quả${out.length > max ? ` (${max} ký tự cuối)` : ''}:\n${out.length > max ? '…' + out.slice(-max) : out || '(không in gì)'}` };
  }

  // =====================================================================
  // Bộ canh: task đỏ hoài vì code dở của task khác, sửa mãi một lỗi, im lặng quá lâu, treo chờ người
  // =====================================================================
  const flyOf = (c) => { if (!c || !c.sid || c.rs) return null; for (const p of projects()) for (const t of p.proj.tasks) if (t.sid === c.sid && INF.has(key(p, t))) return { p, t }; return null; };
  function onToolDone(c, card, content, isError) {
    if (!c.managed || !card || !/^(Bash|PowerShell)$/.test(card.name)) return;
    const inp = card.input || {};
    if (inp.run_in_background || !C.isCheckCmd(inp.command)) return;
    const x = flyOf(c);
    if (x) feed(x.p, x.t, inp.command, txt(content), isError, false);
  }
  function feed(p, t, cmd, text, isError, iso) {
    const k = key(p, t), rc = C.readCheck(text, isError);
    LASTC.set(k, { cmd: String(cmd).slice(0, 400), at: Date.now(), bad: rc.bad, sig: rc.sig, tail: String(text).slice(-2500) });
    if (!WATCH.has(k)) WATCH.set(k, C.newWatch());
    const owners = iso || inWtree(t) ? new Map() : C.blame(rc.errors.map((e) => e.file), t, flying(p).filter((x) => x !== t && !isDone(x) && !inWtree(x)));
    const ev = C.watchCheck(WATCH.get(k), { bad: rc.bad, sig: rc.sig, owners, files: owners.size ? [...owners.values()].flat() : rc.errors.map((e) => e.file) }, Date.now(), C.isLong(t.size, ranMs(t)));
    if (!ev) return;
    ev.files = [...new Set(ev.files)].slice(0, 8);
    if (ev.kind !== 'foreign') { callArb(p, t, ev); return; }
    const who = ev.owners.join(', '), fs = ev.files.map(basename).join(', ');
    log(p, `${t.id} đỏ ${ev.reds} lượt vì code đang viết dở của ${who} (${fs}) — đã nhắc cả hai`);
    tell(p, t, `⚠ [Autopilot] Lỗi build / test bạn vừa gặp nằm ở tệp task ${who} đang viết dở (${ev.files.join(', ')}), không phải do bạn. ĐỪNG sửa các tệp đó và đừng chạy lại để chờ hết lỗi. Dùng công cụ run_check (chạy trong cây riêng, không dính code dở của task khác), hoặc làm phần khác của mình rồi wait_for("${ev.owners[0]}").`, '⚠ Lỗi do code dở của task khác');
    for (const id of ev.owners) { const o = taskBy(p, id); if (o) tell(p, o, `ℹ [Autopilot] Code đang viết dở của bạn ở ${ev.files.join(', ')} làm hỏng build chung, task ${t.id} đang vướng. Nếu được, đưa các tệp đó về trạng thái biên dịch được sớm rồi làm tiếp.`, 'ℹ Code dở đang làm hỏng build chung'); }
  }
  const taskBy = (p, id) => p.proj.tasks.find((x) => x.id === id);
  // GUI nhắn task: đang wait_for → trả ngay; đang chạy → chèn giữa turn; chưa chạy → hộp thư
  function tell(p, t, msg, label) {
    if (isDone(t)) return;
    if (wake(p, t.id, { kind: 'note', text: msg })) return;
    const c = convOf(t);
    if (t.st === 'run' && c && c.busy) c.send(msg, label); else (t.inbox = t.inbox || []).push(msg);
  }
  const SELF = 'Không có người trực: Plan đang chạy tự động (Arbiter mode Full). Tự chọn phương án an toàn nhất và dễ hoàn tác nhất, ghi lựa chọn cùng lý do vào Handoff rồi làm tiếp.';
  function watchIdle() {
    const now = Date.now(), L = C.LIM;
    for (const p of projects()) {
      const P = p.proj, full = C.arbOf(P) === 'full';
      const cs = flying(p).filter((t) => t.st === 'run').map((t) => [convOf(t), 'Task ' + t.id, t]);
      if (P.hold && P.hold.kind === 'planning') cs.push([A().convs().find((x) => x.sid === P.plannerSid && !x.rs), 'Orchestrator', null]);
      for (const [c, nm, t] of cs) {
        if (!c) continue;
        for (const card of [...((c.perms && c.perms.values()) || [])]) {
          const age = now - (card.at || now), q = card.tool === 'AskUserQuestion';
          if (!q && full && card.skipWith && age > 10 * 60e3) { card.skipWith('Không có người trực để cho phép thao tác này. Làm cách khác không cần quyền đó; không có cách khác thì bỏ qua phần này và ghi rõ trong Handoff phần chưa kiểm được.', 'Không ai cho phép sau 10 phút — đã từ chối'); log(p, `${nm} xin quyền ${card.tool} mà không ai duyệt 10 phút — đã từ chối`); report(p, `${nm} xin quyền dùng ${card.tool}, không ai duyệt trong 10 phút nên đã từ chối. Muốn chạy đêm không bị vậy: bật Bypass permissions ở Cài đặt › Quyền.`); } else if (q && full && card.skipWith && age > 10 * 60e3) { card.skipWith(SELF, 'Không ai trả lời sau 10 phút — để Claude tự quyết'); log(p, `${nm} hỏi mà không ai trả lời 10 phút — để tự quyết`); report(p, `${nm} có câu hỏi không ai trả lời sau 10 phút; đã để Claude tự quyết (xem Handoff).`); } else if (age > 2 * 60e3 && !card.nag) { card.nag = true; log(p, `${nm} đang chờ bạn ${q ? 'trả lời câu hỏi' : 'cho phép ' + (card.tool || 'một thao tác')}`); notify('Claude GUI · Autopilot đang chờ bạn', `${p.name} · ${nm}: ${q ? 'có câu hỏi' : 'xin quyền dùng ' + (card.tool || 'công cụ')}`, true); }
        }
        if (!t || !(c.busy || c.working) || (c.perms && c.perms.size) || WAIT.has(key(p, t)) || CHK.has(key(p, t))) continue;
        const idle = now - Math.max(c.lastEv || 0, c.turnStart || 0);
        if (idle < L.idle) { t.quiet = 0; continue; }
        if (!t.quiet) { t.quiet = 1; log(p, `${t.id} im lặng ${Math.round(idle / 60e3)} phút — có thể đang treo`); notify('Claude GUI · task im lặng lâu', `${p.name} · ${t.id} “${t.title}”: ${Math.round(idle / 60e3)} phút không có gì mới`, true); }
        if (!full || idle < L.kick) continue;
        t.quiet = 0; t.kicks = (t.kicks || 0) + 1; c.lastEv = now;
        if (t.kicks === 1) { if (c.busy) { t.kickAt = now; c.redirectNext = true; } c.send('Bạn vừa im lặng 30 phút (một lệnh có thể đã treo) nên Autopilot dừng bước đó. Kiểm tra phần đang dở, tránh chạy lại y nguyên lệnh vừa treo, rồi làm tiếp tới khi xong và ghi Handoff như đã dặn.', '↻ Gọi dậy sau 30 phút im lặng'); log(p, `Gọi dậy ${t.id}`); report(p, `${t.id} im lặng 30 phút: dừng bước đang treo, cho làm tiếp.`); } else { abortTask(p, t, t.kicks === 2 ? {} : { leave: true }); log(p, `${t.id} lại treo — ${t.kicks === 2 ? 'chạy lại bằng session mới' : 'để lại cho bạn xem'}`); report(p, `${t.id} treo lần ${t.kicks}: ${t.kicks === 2 ? 'chạy lại bằng session mới' : 'để lại'}.`); }
      }
    }
  }
  // dừng task đang chạy để chạy lại / bỏ / để lại (runTask0 đọc t.restart khi turn kết thúc)
  function abortTask(p, t, how) {
    t.restart = how;
    wake(p, t.id, { kind: 'stopped' });
    api.apCheckDrop(p.proj.dir, key(p, t), true);
    const c = convOf(t); if (c && c.busy) { c.noStopSummary = true; c.interrupt(); }
  }
  function restarted(p, t) {
    const r = t.restart; t.restart = null; t.pauseBy = [];
    if (r.skip) t.st = 'skip'; else if (r.leave) { t.st = 'err'; t.left = t.left || 'treo nhiều lần'; t.hd = { kind: 'err', task: t.id, at: Date.now() }; } else { t.st = 'wait'; t.sid = ''; }
    save(); render();
    return 'next';
  }
  // Handoff được sửa lại sau khi task đã dừng ở "chưa đạt" (tác tử nền làm nốt, bạn nhắn thêm trong session) → đọc lại
  async function rereadHandoff() {
    for (const p of projects()) for (const t of p.proj.tasks) {
      if (t.st !== 'ask' || !t.hoT) continue;
      const c = convOf(t); if (c && (c.busy || c.working)) continue;
      const ho = await readText(join(p.proj.run, 'handoff', t.id + '.md'));
      if (!ho || ho.mtime <= t.hoT + 500 || t.st !== 'ask') continue;
      t.hoT = ho.mtime;
      const acc = accOf(ho.text), hd = p.proj.hold;
      if (acc && acc !== 'có') { t.acc2 = acc; if (hd && hd.task === t.id && hd.kind === 'acc') { hd.acc = acc; hd.text = ho.text.slice(0, 3000); } save(); render(); continue; }
      if (acc !== 'có') continue;
      t.acc2 = acc; log(p, `Handoff của ${t.id} đã sửa thành “có” — coi là Done`);
      await finishTask(p, t);
    }
  }
  // task đang chờ xem → Done: áp worktree, gỡ hộp chờ của nó, cho Plan chạy tiếp nếu chỉ dừng vì nó
  async function finishTask(p, t) {
    if (inWtree(t) && !(await mergeWt(p, t))) return false;
    t.st = 'done';
    settled(p, t);
    afterTask(p, t);
    if (t.cp) { hold(p, { kind: 'cp', task: t.id }, `Checkpoint sau task ${p.proj.tasks.indexOf(t) + 1}.`); return true; }
    goOn(p);
    return true;
  }
  // gỡ mọi thứ đang chờ về task này; trả true nếu Plan đang dừng đúng vì nó
  function settled(p, t) {
    const P = p.proj, mine = !!(P.hold && P.hold.task === t.id && P.hold.kind !== 'planning');
    t.hd = null; t.left = ''; t.hoT = 0;
    P.holdQ = (P.holdQ || []).filter((x) => x.task !== t.id);
    P.arbAsk = (P.arbAsk || []).filter((x) => x.task !== t.id);
    if (mine) P.hold = null;
    return mine;
  }
  function goOn(p) {
    const P = p.proj;
    save(); render(); kick(p);
    if (p.on && P.approved && !P.pending && !P.hold && p.run.state === 'paused' && !p.run.resumeAt) run(p);
  }
  let ticking = false;
  async function tick20() {
    const D = SC() && SC()._D;
    if (ticking || !D || !D.loaded || !A()) return;
    ticking = true;
    try {
      const L = A().convs().filter((c) => !c.rs && !c.btw && !c.child && c.cwd);
      for (const p of projects()) if (p.proj.hold && p.proj.hold.kind === 'planning') await recheckPlan(p, L.find((c) => c.sid === p.proj.plannerSid));
      await scan([...projects().filter((p) => p.run.state !== 'done').map((p) => p.proj.dir), ...L.flatMap((c) => [c.cwd, ...(c.addDirs || [])])], false);
      D.scanT = Date.now();
      await rereadHandoff();
      watchIdle();
    } catch (e) { console.error('autopilot', e); } finally { ticking = false; }
  }
  setInterval(tick20, 20000);

  // =====================================================================
  // Arbiter: session riêng, chỉ đọc, được gọi khi một task tắc → tìm nguyên nhân gốc rồi quyết trong quyền bạn đặt
  // =====================================================================
  // tự replan có giới hạn: 2 lần mỗi task, 8 lần mỗi Plan kể từ lần bạn bấm chạy — không thì hỏng → sửa Plan → hỏng lặp cả đêm
  const canReplan = (p, t) => (!t || (t.replans || 0) < 2) && (p.proj.autoRev || 0) < 8;
  const countReplan = (p, t) => { if (t) t.replans = (t.replans || 0) + 1; p.proj.autoRev = (p.proj.autoRev || 0) + 1; };
  const ARBON = new Map(); // id dự án → { gen } đang có vòng xử lý
  const ARBD = new Map(); // khoá session Arbiter → { p, dec }
  const arbiting = (p, id) => { const P = p.proj; return !!((P.arbNow && (!id || P.arbNow.task === id)) || (P.arbQ || []).some((x) => !id || x.task === id)); };
  const EVN = { conflict: 'đỏ hoài vì code của task khác', loop: 'sửa mãi một lỗi', acc: 'chưa đạt tiêu chí', err: 'gặp lỗi', merge: 'chưa gộp được worktree', replan: 'xin replan', manual: 'bạn nhờ xem' };
  // báo cáo để sáng đọc: RUN/arbiter.md
  const repT = new Map();
  function report(p, text) {
    const P = p.proj, L = (P.rep = P.rep || []);
    L.push({ t: Date.now(), text: String(text).slice(0, 3000) }); if (L.length > 200) L.splice(0, L.length - 200);
    clearTimeout(repT.get(p.id));
    repT.set(p.id, setTimeout(() => writeText(join(P.run, 'arbiter.md'), `# Báo cáo tự xử lý — ${p.name}\n\nArbiter mode: ${C.ARB[C.arbOf(P)][0]}. Những việc Autopilot / Arbiter đã tự quyết khi bạn không ở đó.\n\n` + L.map((x) => `## ${SC()._h.fmtTime(x.t)}\n${x.text}`).join('\n\n') + '\n').catch(() => {}), 800));
    save();
  }
  function callArb(p, t, ev, o = {}) {
    const P = p.proj, live = INF.has(key(p, t)) && !['ask', 'err'].includes(t.st);
    if (arbiting(p, t.id)) return 'busy';
    if (!o.force) {
      if (live && t.arbAt && Date.now() - t.arbAt < C.ARB_GAP) return 'gap';
      if ((t.arbN || 0) >= C.ARB_MAX) { giveUp(p, t, ev, live); return 'max'; }
    }
    (P.arbQ = P.arbQ || []).push({ task: t.id, ev, at: Date.now() });
    log(p, `Gọi Arbiter xem ${t.id}: ${EVN[ev.kind] || ev.kind}`);
    save(); render();
    pumpArb(p);
    return 'ok';
  }
  function giveUp(p, t, ev, live) {
    const full = C.arbOf(p.proj) === 'full', why = EVN[ev.kind] || ev.kind;
    if (!live) t.left = why;
    if (t.gaveUp) return;
    t.gaveUp = true;
    log(p, `${t.id} vẫn ${why} sau ${C.ARB_MAX} lần Arbiter xem — ${live && !full ? 'cần bạn' : 'để lại, task khác chạy tiếp'}`);
    report(p, `${t.id} “${t.title}” vẫn ${why} sau ${C.ARB_MAX} lần Arbiter xử lý → để lại cho bạn.`);
    notify('Claude GUI · task vẫn tắc', `${p.name} · ${t.id} “${t.title}”: ${why}`, true);
    if (live && full) tell(p, t, `[Autopilot] Đã thử nhiều cách mà vẫn ${why}. Dừng thử lại. Đưa code về trạng thái không hỏng, ghi Handoff phần đã làm được (Đạt tiêu chí: một phần), nêu rõ chỗ tắc, rồi kết thúc turn.`, '⏹ Dừng thử lại, ghi Handoff');
    save(); render();
  }
  // task kết thúc mà chưa xong: Full → Arbiter xử lý, Plan không dừng; còn lại → dừng chờ bạn
  function trouble(p, t, hd, note) {
    if (C.arbOf(p.proj) !== 'full') return hold(p, hd, note);
    t.hd = { ...hd, at: Date.now(), note }; log(p, note);
    callArb(p, t, hd);
    save(); render();
    return 'next';
  }
  async function pumpArb(p) {
    const P = p.proj;
    if (ARBON.has(p.id)) return;
    const me = { gen: true };
    ARBON.set(p.id, me);
    try {
      while (me.gen && (P.arbQ || []).length && plans().includes(p)) {
        const q = P.arbQ.shift(), t = taskBy(p, q.task);
        if (!t || isDone(t)) continue;
        t.arbN = (t.arbN || 0) + 1; t.arbAt = Date.now();
        P.arbNow = { task: t.id, kind: q.ev.kind, at: Date.now(), sid: '' };
        save(); render();
        let r; try { r = await askArb(p, t, q.ev, me); } catch (e) { console.error(e); r = { error: e.message }; }
        if (!me.gen) break;
        try { await applyArb(p, t, q.ev, r); } catch (e) { console.error(e); log(p, 'Arbiter lỗi: ' + e.message); }
        P.arbNow = null;
        save(); render(); kick(p);
      }
    } finally { if (ARBON.get(p.id) === me) ARBON.delete(p.id); if (me.gen) P.arbNow = null; save(); render(); kick(p); }
  }
  function stopArb(p) {
    const P = p.proj, me = ARBON.get(p.id);
    P.arbQ = [];
    if (me) { me.gen = false; ARBON.delete(p.id); }
    const c = P.arbNow && P.arbNow.sid && A().convs().find((x) => x.sid === P.arbNow.sid);
    P.arbNow = null;
    if (c && c.busy) c.interrupt();
  }
  function arbPrompt(p, t, ev) {
    const P = p.proj, mode = C.arbOf(P), k = key(p, t), lc = LASTC.get(k), old = (P.arbs || []).filter((x) => x.task === t.id).slice(-3);
    const can = Object.keys({ continue: 1, note: 1, pause_until: 1, sequential: 1, retry: 1, accept: 1, rewrite: 1, skip: 1, replan: 1, leave: 1 }).filter((x) => C.allowed(mode, x));
    const live = INF.has(k) && !['ask', 'err'].includes(t.st);
    const what = { conflict: `Build / test của ${t.id} đỏ nhiều lượt vì lỗi nằm ở tệp task ${(ev.owners || []).join(', ')} đang làm (${(ev.files || []).join(', ')}); đã nhắc cả hai bên mà vẫn vậy.`,
      loop: `${t.id} đỏ ${ev.n} lượt liền với cùng một lỗi: ${ev.sig}${(ev.files || []).length ? ` (${ev.files.join(', ')})` : ''}.`, acc: `${t.id} kết thúc nhưng Handoff tự ghi “${ev.acc}”.`, err: `${t.id} dừng vì lỗi${ev.text ? ': ' + ev.text : ''}.`,
      merge: `Thay đổi của ${t.id} trong worktree ${t.wt ? t.wt.root : ''} chưa áp được vào thư mục chính${(ev.files || []).length ? ': ' + ev.files.join(', ') : ''}.`, replan: `${t.id} xin sửa Plan: ${ev.reason || ''}${ev.proposal ? ' Đề xuất: ' + ev.proposal : ''}`, manual: `Người dùng nhờ xem ${t.id}.` }[ev.kind] || String(ev.kind);
    return `⚖ Arbiter · ${p.name} · ${t.id}
[Claude GUI · Arbiter] Bạn là Arbiter của một Plan nhiều task chạy tự động. Một task đang tắc. Tìm NGUYÊN NHÂN GỐC (đọc code, log, Handoff bằng Read / Grep / Glob — bạn không sửa gì được), rồi gọi công cụ arbiter_decide ĐÚNG MỘT LẦN. Đọc gọn, khoảng 15 lượt là đủ.

## Sự cố
${what}
Trạng thái ${t.id}: ${live ? `đang chạy (${secs(ranMs(t))})` : 'đã dừng, chưa xong'}. Đây là lần ${t.arbN}/${C.ARB_MAX} Arbiter xem task này.
${old.length ? 'Các lần trước:\n' + old.map((x) => `- ${x.cause} → ${x.acts.join('; ') || 'không làm gì'}`).join('\n') + '\n' : ''}
## Task bị tắc: ${t.id} — ${t.title}
Scope: ${(t.touches || []).join(', ') || '(không khai báo)'}
Acceptance: ${t.acc || '(không ghi)'}
Prompt:
${t.prompt.slice(0, 5000)}

## Các task của Plan
${P.tasks.map((x) => `- ${x.id} · ${x.title} · ${(TST[x.st] || TST.wait)[1]} · phase ${x.phase}${x.deps.length ? ' · sau ' + x.deps.join(', ') : ''} · Scope: ${(x.touches || []).join(', ') || '?'}`).join('\n')}

## Kết quả build / test gần nhất của ${t.id}
${lc ? `$ ${lc.cmd}\n${lc.tail}` : '(không có)'}

## Board
${(P.board || []).slice(-10).map((x) => '- ' + fmtNote(x)).join('\n') || '(trống)'}

## Nơi đọc thêm
Thư mục dự án: ${P.dir}${inWtree(t) ? `\nWorktree của task: ${t.wt.path}` : ''}
RUN: ${P.run} — context.md (quyết định, hợp đồng giữa các phần), handoff\\${t.id}.md, logs\\ (log run_check)

## Quyền của bạn (Arbiter mode: ${C.ARB[mode][0]})
GUI làm ngay: ${can.join(', ')}. Hành động khác được đưa cho người dùng duyệt.${mode === 'full' ? ' Không có người trực: hãy chọn cách đưa Plan đi tiếp an toàn nhất.' : ''}
- Lỗi chỉ do code dở của task khác: continue, note ghi "đừng sửa các tệp đó, dùng run_check".
- Hai task giành cùng một chỗ, hoặc task này thật sự cần kết quả của task kia: pause_until hoặc sequential; note nêu ai sở hữu phần nào.
- Sửa mãi một lỗi của chính nó: note chỉ đúng nguyên nhân gốc và cách sửa cụ thể (tệp, hàm), không nói chung chung.
- Chưa đạt tiêu chí: phần thiếu làm nốt được → continue kèm note; session đã rối → retry hoặc rewrite; phần thiếu không ảnh hưởng gì về sau → accept; Plan sai → replan. KHÔNG accept khi còn test hỏng thật hoặc rủi ro mất dữ liệu.
- Không chắc: leave.`;
  }
  async function askArb(p, t, ev, me) {
    const P = p.proj, H = SC()._h;
    const c = await A().createConv({ cwd: P.dir, model: 'opus', effort: 'medium', mode: 'acceptEdits', auto: true, addDirs: [...(P.addDirs || []), ...(inWtree(t) ? [t.wt.path] : [])] });
    c.title = `⚖ Arbiter · ${p.name} · ${t.id}`.slice(0, 100); c.managed = true; c.noStopSummary = true;
    c.spawnOpts = { arbiter: true, tools: ['Read', 'Grep', 'Glob'] };
    const x = { p, dec: null };
    ARBD.set(c.key, x);
    if (P.arbNow) P.arbNow.sid = c.sid;
    save(); if (A().renderSidebar) A().renderSidebar();
    const t0 = Date.now(), alive = () => me.gen && Date.now() - t0 < 20 * 60e3;
    let s0 = Date.now(), end = null;
    await c.send(arbPrompt(p, t, ev), `⚖ ${t.id} ${EVN[ev.kind] || ev.kind} — tìm nguyên nhân`);
    for (let n = 0; n < 3; n++) {
      end = await H.waitEnd(c, s0, alive);
      if (x.dec || !me.gen || end.aborted || end.kind === 'stopped') break;
      if (end.kind === 'error' && (end.limit || H.limitOut())) return { limit: H.resumeTime(end), sid: c.sid };
      if (n === 2) break;
      s0 = Date.now();
      await c.send(end.kind === 'error' ? 'Lượt trước gặp lỗi. Làm tiếp rồi gọi arbiter_decide.' : 'Bạn chưa gọi arbiter_decide — trả lời bằng chữ không được tính. Gọi công cụ đó ngay với quyết định của bạn.', '↻ Nhắc chốt quyết định');
    }
    if (c.busy) c.interrupt();
    ARBD.delete(c.key);
    return x.dec ? { ...x.dec, sid: c.sid } : { error: 'Arbiter không đưa ra quyết định', sid: c.sid };
  }
  // công cụ arbiter_decide
  async function arbDecide(k, a) {
    const x = ARBD.get(k);
    if (!x) return { error: 'Session này không phải Arbiter đang được hỏi.' };
    if (x.dec) return { error: 'Quyết định đã được nhận rồi — kết thúc turn.' };
    const { ok, errors } = C.checkActs(a && a.actions, x.p.proj.tasks);
    if (errors.length) return { error: 'CHƯA nhận, sửa rồi gọi lại:\n' + errors.join('\n') };
    x.dec = { cause: String((a && a.cause) || '').slice(0, 1500), acts: ok };
    const mode = C.arbOf(x.p.proj), ask = ok.filter((y) => !C.allowed(mode, y.do));
    return { text: `Đã nhận.${ask.length < ok.length ? ' GUI đang áp dụng: ' + ok.filter((y) => C.allowed(mode, y.do)).map((y) => y.do).join(', ') + '.' : ''}${ask.length ? ' Chờ người dùng duyệt: ' + ask.map((y) => y.do).join(', ') + '.' : ''} Kết thúc turn bằng một câu tóm tắt.` };
  }
  const ended = (t) => ['ask', 'err', 'part'].includes(t.st);
  async function applyArb(p, t, ev, r) {
    const P = p.proj, mode = C.arbOf(P), full = mode === 'full';
    if (r.limit) { // hết giới hạn: không tính lượt này, giới hạn hồi thì hỏi lại
      t.arbN--; t.arbAt = 0; log(p, `Arbiter hết giới hạn — thử lại lúc ${SC()._h.fmtTime(r.limit)}`);
      if (p.run.state === 'running') { p.run.state = 'paused'; p.run.resumeAt = r.limit; p.run.note = `Hết giới hạn khi Arbiter đang xem ${t.id}. Tự chạy tiếp lúc ${SC()._h.fmtTime(r.limit)}.`; }
      return;
    }
    const auto = [], ask = [];
    for (const a of r.acts || []) (C.allowed(mode, a.do) ? auto : ask).push(a);
    const did = [];
    for (const a of auto) did.push(await doAct(p, a, t));
    (P.arbs = P.arbs || []).push({ at: Date.now(), task: t.id, kind: ev.kind, sid: r.sid || '', cause: r.cause || r.error || '', acts: [...did, ...ask.map((a) => 'đề xuất: ' + C.actText(a))] });
    if (P.arbs.length > 40) P.arbs.splice(0, P.arbs.length - 40);
    log(p, `Arbiter · ${t.id}: ${(r.cause || r.error || '').slice(0, 160)}${did.length ? ' → ' + did.join('; ').slice(0, 200) : ''}`);
    report(p, `**${t.id} — ${t.title}** (${EVN[ev.kind] || ev.kind})\nNguyên nhân: ${r.cause || r.error || '?'}\n${did.length ? 'Đã làm: ' + did.join('; ') : 'Chưa tự làm gì.'}${ask.length ? '\nChờ bạn duyệt: ' + ask.map(C.actText).join('; ') : ''}`);
    if (ask.length || (r.error && !full)) {
      (P.arbAsk = P.arbAsk || []).push({ id: Math.random().toString(36).slice(2, 8), at: Date.now(), task: t.id, kind: ev.kind, cause: r.cause || r.error, acts: ask, sid: r.sid || '' });
      notify('Claude GUI · Arbiter có đề xuất', `${p.name} · ${t.id}: ${(r.cause || r.error || '').slice(0, 120)}`, true);
    } else if (did.length) toast(`Arbiter xử lý ${t.id}: ${did[0].slice(0, 120)}`);
    if (full && ['ask', 'err'].includes(t.st) && !auto.some((a, i) => a.do === 'replan' && !did[i].startsWith('✕'))) t.left = t.left || EVN[ev.kind] || ev.kind; // Arbiter không gỡ được → để lại, task độc lập chạy tiếp
    goOn(p);
  }
  // làm một hành động của Arbiter (hoặc do bạn bấm Áp dụng) → câu mô tả kết quả
  async function doAct(p, a, auto) { // auto: task mà Arbiter đang xử lý (null = bạn bấm Áp dụng)
    const P = p.proj, t = a.task ? taskBy(p, a.task) : null, txtA = C.actText(a), no = (why) => `✕ ${txtA}: ${why}`;
    const run1 = t && INF.has(key(p, t)) && !ended(t);
    const mail = (x, m) => tell(p, x, `⚖ [Arbiter] ${m}`, '⚖ Tin từ Arbiter');
    if (t && a.do !== 'leave' && isDone(t)) return no('task đã kết thúc');
    if (t && !P.tasks.includes(t)) return no('task không còn trong Plan');
    if (a.note && t && ['continue', 'note', 'pause_until'].includes(a.do)) boardAdd(p, { from: 'arbiter', to: t.id, kind: 'msg', text: a.note });
    switch (a.do) {
      case 'note': mail(t, a.note); return txtA;
      case 'continue':
        if ((t.pauseBy || []).some((x) => x.by === 'arbiter')) releasePause(p, t, 'arbiter', a.note);
        else if (run1) { if (a.note) mail(t, a.note); } else {
          if (a.note) (t.inbox = t.inbox || []).push(`⚖ [Arbiter] ${a.note}`);
          settled(p, t); t.st = t.sid ? 'pause' : 'wait';
        }
        return txtA;
      case 'pause_until': {
        const u = taskBy(p, a.until);
        if (isDone(u)) { if (a.note) mail(t, a.note); return `${a.until} đã xong, ${t.id} không cần chờ`; }
        const why = cantWait(p, t, u); if (why) return no(why);
        if (ended(t)) { settled(p, t); t.st = t.sid ? 'pause' : 'wait'; }
        await applyPause(p, t, 'arbiter', a.note || `chờ ${u.id} xong`, false, u.id);
        return txtA;
      }
      case 'sequential': {
        const L = a.tasks.map((id) => taskBy(p, id)).filter((x) => x && !isDone(x));
        for (const x of L) if (ended(x)) { settled(p, x); x.st = x.sid ? 'pause' : 'wait'; }
        for (let i = 1; i < L.length; i++) {
          const x = L[i], u = L[i - 1], why = cantWait(p, x, u);
          if (why) return no(why);
          if (INF.has(key(p, x)) && !ended(x)) await applyPause(p, x, 'arbiter', a.note || `chạy lần lượt: chờ ${u.id} xong`, false, u.id); else if (!x.deps.includes(u.id)) x.deps = [...x.deps, u.id];
        }
        return txtA;
      }
      case 'retry': case 'rewrite':
        if (a.do === 'rewrite') { t.prompt = a.prompt; if (a.acceptance) t.acc = a.acceptance; }
        if (a.note) (t.inbox = t.inbox || []).push(`⚖ [Arbiter] ${a.note}`);
        if (run1) abortTask(p, t, {}); else { settled(p, t); t.st = 'wait'; t.sid = ''; }
        return txtA;
      case 'accept':
        if (run1) return no('task đang chạy');
        if (inWtree(t) && !(await mergeWt(p, t))) return no('chưa gộp được worktree');
        settled(p, t); t.st = 'done'; afterTask(p, t);
        return txtA;
      case 'skip': if (run1) abortTask(p, t, { skip: true }); else { settled(p, t); t.st = 'skip'; afterTask(p, t); } return txtA;
      case 'leave': if (!run1) t.left = a.note || 'Arbiter để lại cho bạn'; return txtA;
      case 'replan':
        if (auto) { if (!canReplan(p, auto)) return no('đã tự replan nhiều lần mà chưa xong'); countReplan(p, auto); }
        askPlanner(p, 'Arbiter đề nghị sửa Plan: ' + a.note, '⚖ Arbiter đề nghị sửa Plan').catch((e) => log(p, 'Không gửi được Orchestrator: ' + e.message)); return txtA;
    }
    return no('không rõ hành động');
  }
  // t có chờ u được không (tránh hai bên chờ nhau)
  function cantWait(p, t, u) {
    const P = p.proj;
    if (dependsOn(P, u, t)) return `${u.id} đang phụ thuộc ${t.id}`;
    if ((+u.phase || 1) > (+t.phase || 1)) return `${u.id} ở phase sau`;
    if ((u.pauseBy || []).some((x) => x.by === t.id || x.until === t.id)) return `${u.id} đang chờ ${t.id}`;
    if (ended(u)) return `${u.id} cũng đang dừng`;
    return '';
  }
  async function arbApply(p, q) {
    p.proj.arbAsk = (p.proj.arbAsk || []).filter((x) => x !== q);
    const did = []; for (const a of q.acts) did.push(await doAct(p, a));
    log(p, 'Bạn duyệt đề xuất của Arbiter: ' + did.join('; ').slice(0, 300));
    toast(did.join(' · ').slice(0, 200) || 'Đã xong', did.some((x) => x.startsWith('✕')));
    goOn(p);
  }
  function arbDrop(p, q) { p.proj.arbAsk = (p.proj.arbAsk || []).filter((x) => x !== q); save(); render(); }

  // còn việc cần bạn xem đang xếp hàng (nhiều task song song cùng dừng) → hiện cái kế
  function nextHold(p) {
    const P = p.proj;
    while (!P.hold && (P.holdQ || []).length) {
      const hd = P.holdQ.shift(), t = hd.task && P.tasks.find((x) => x.id === hd.task);
      if (hd.kind === 'pending' || (hd.kind === 'blocked')) continue; // hộp cũ — Revision hiện qua P.pending
      if (hd.task && (!t || !['ask', 'err', 'part'].includes(t.st)) && hd.kind !== 'cp') continue; // đã xử lý ở danh sách task
      P.hold = hd; p.run.state = 'paused'; p.run.note = hd.note || '';
      save(); render();
      return true;
    }
    return false;
  }
  // bạn vừa tự tay cho chạy → tính lại số lần tự replan
  function byUser(p) { p.proj.autoRev = 0; for (const t of p.proj.tasks) t.replans = 0; }
  async function run(p) {
    if (!p.proj.approved) return; // Draft chưa duyệt thì không đường nào được chạy
    if (nextHold(p)) return;
    if (running.has(p.id)) { again.add(p.id); if (p.run.state !== 'running') { p.proj.hold = null; p.run.state = 'running'; p.run.note = ''; save(); render(); } kick(p); return; }
    const P = p.proj, r = p.run;
    // vòng mới: không task nào đang chạy → yêu cầu tạm dừng giữa các task (trừ của người dùng) đã hết hiệu lực
    for (const t of P.tasks) if ((t.pauseBy || []).length && !INF.has(p.id + ':' + t.id)) t.pauseBy = t.pauseBy.filter((x) => { const u = x.until && taskBy(p, x.until); return x.by === 'user' || (u && !isDone(u) && !ended(u)); });
    P.pauseAsk = [];
    // task bị "Dừng" giữa chừng: bấm chạy tiếp là làm tiếp trong phiên cũ. Để nguyên 'part' thì pickNext bỏ qua, cả dự án đứng
    for (const t of P.tasks) { t.restart = null; t.kickAt = 0; if (t.st === 'part') t.st = t.sid ? 'pause' : 'wait'; }
    const drainTo = Date.now() + 15000;
    const my = Math.random().toString(36).slice(2);
    running.set(p.id, my);
    again.delete(p.id);
    const alive = () => running.get(p.id) === my && p.on && plans().includes(p);
    P.hold = null;
    r.state = 'running'; r.note = ''; r.resumeAt = 0;
    if (!r.firedAt) r.firedAt = Date.now(); // chạy tay rồi thì giờ hẹn sau đó không kích hoạt lại
    log(p, 'Bắt đầu / chạy tiếp');
    save(); render();
    api.gitInfo(P.dir).then((g) => { P.noIso = !(g && g.repo) || !!(P.check && P.check.isolate === false); }).catch(() => {});
    // Full: task dừng dở mà Arbiter chưa kịp xem (app tắt, hết giới hạn) → xem tiếp
    if (C.arbOf(P) === 'full') for (const t of P.tasks) if (['ask', 'err'].includes(t.st) && t.hd && !t.left) callArb(p, t, t.hd);
    const active = new Map(); // task đang chạy trong vòng này → promise
    let stopLaunch = false;
    try {
      for (;;) {
        if (!alive()) break;
        if (again.has(p.id) && r.state === 'running') { again.delete(p.id); stopLaunch = false; }
        if (r.state !== 'running') stopLaunch = true;
        if (P.designReq) { stopLaunch = true; if (!active.size) { await askPlannerDesign(p); break; } }
        while (!stopLaunch) {
          const pk = pickNext(p);
          if (!pk) break;
          const t = pk.t;
          // kiểm tra design trước khi sang giai đoạn mới (giai đoạn đầu vừa đọc lúc lập kế hoạch)
          const firstPhase = Math.min(...P.tasks.map((x) => +x.phase || 1));
          if (P.designCheck && +t.phase !== firstPhase && !(P.checkedPhases || []).includes(+t.phase)) {
            if (active.size) break;
            const ch = await designCheck(p, t.phase);
            if (!alive()) break;
            (P.checkedPhases = P.checkedPhases || []).push(+t.phase);
            if (r.state !== 'running') { stopLaunch = true; break; }
            if (ch && ch.changed && C.arbOf(P) === 'full') { report(p, `Design đã đổi trước ${phaseName(P, t.phase)}: ${ch.items.join('; ')} → nhờ Orchestrator sửa Plan.`); P.designReq = { text: 'Phát hiện tự động trước ' + phaseName(P, t.phase), items: ch.items }; stopLaunch = true; break; }
            if (ch && ch.changed) { hold(p, { kind: 'designchg', items: ch.items, phase: t.phase }, `Design đã đổi từ lúc lập Plan (${ch.items.length} chỗ) — xem trước khi chạy ${phaseName(P, t.phase)}.`); stopLaunch = true; break; }
          }
          const k = p.id + ':' + t.id;
          INF.add(k);
          if (pk.wt || active.size) log(p, `Chạy song song task ${P.tasks.indexOf(t) + 1}${pk.wt ? ' (worktree riêng — trùng Scope)' : ''}`);
          active.set(t.id, runTask(p, t, alive, { wt: pk.wt })
            .catch((e) => { console.error(e); t.st = 'err'; return alive() ? trouble(p, t, { kind: 'err', task: t.id, text: e.message }, 'Lỗi: ' + e.message) : 'stop'; })
            .then((res) => { INF.delete(k); return { t, res }; }));
          await sleep(500); // tạo phiên lần lượt
          if (!alive()) break;
        }
        if (!alive()) break;
        if (!active.size) {
          if (P.designReq) continue;
          if (stopLaunch) break;
          if (arbiting(p)) { await Promise.race([sleep(5000), new Promise((res) => kicks.set(p.id, res))]); kicks.delete(p.id); continue; } // Arbiter đang gỡ → đợi quyết định
          const left = P.tasks.filter((x) => !isDone(x));
          // vừa Dừng xong bấm chạy tiếp ngay: vòng cũ của task chưa thoát hẳn → đợi, đừng báo kẹt
          if (Date.now() < drainTo && left.some((x) => INF.has(p.id + ':' + x.id))) { await sleep(300); continue; }
          if (!left.length) {
            r.state = 'done'; r.endAt = Date.now(); r.note = '';
            log(p, 'Xong toàn bộ task');
            if ((P.rep || []).length) report(p, `Xong toàn bộ ${P.tasks.length} task.`);
            notify('Claude GUI · xong Plan', p.name + ((P.arbs || []).length ? ` · Arbiter đã xử lý ${P.arbs.length} lần, xem arbiter.md` : ''), true);
            if (CG.mascot && CG.mascot.addXp) CG.mascot.addXp(30);
            if (CG.mascot && CG.mascot.lifeEv) CG.mascot.lifeEv('auto');
          } else {
            // Full: các task đã để lại giờ mới đưa ra cho bạn, sau khi mọi việc chạy được đã chạy hết
            const L = left.filter((x) => x.hd && ['ask', 'err'].includes(x.st));
            for (const x of L) hold(p, x.hd, x.hd.note || `${x.id} cần bạn xem.`);
            if (!L.length) hold(p, { kind: 'blocked' }, `Còn ${left.length} task chưa chạy được (task phụ thuộc chưa xong / bị tạm giữ / cần bạn xem).`);
            if ((P.rep || []).length) report(p, `Dừng: xong ${P.tasks.filter(isDone).length}/${P.tasks.length} task, còn ${left.map((x) => x.id).join(', ')} cần bạn xem.`);
          }
          break;
        }
        // chờ một task xong, hoặc có thay đổi (tạm dừng / chạy tiếp / bấm chạy tiếp), hoặc 5 giây để xét lại giới hạn
        const got = await Promise.race([...active.values(), new Promise((res) => { kicks.set(p.id, () => res(null)); setTimeout(() => res(null), 5000); })]);
        kicks.delete(p.id);
        if (!got) {
          // mọi task đang chạy đều bị Arbiter bắt chờ một task không thể bắt đầu → nhả ra, đừng đứng mãi
          const ids = [...active.keys()].map((id) => taskBy(p, id)).filter(Boolean);
          if (!stopLaunch && !arbiting(p) && ids.length && ids.every((x) => x.st === 'pause' && (x.pauseBy || []).length && x.pauseBy.every((y) => y.until && !INF.has(p.id + ':' + y.until))) && !pickNext(p)) for (const x of ids) { log(p, `${x.id} chờ ${x.pauseBy.map((y) => y.until).join(', ')} nhưng task đó không chạy được — cho chạy tiếp`); releasePause(p, x, 'arbiter', ''); }
          continue;
        }
        active.delete(got.t.id);
        afterTask(p, got.t);
        if (got.res === 'stop') stopLaunch = true;
        save(); render();
      }
    } catch (e) {
      console.error(e);
      if (alive()) hold(p, { kind: 'err', text: e.message }, 'Lỗi: ' + e.message);
    }
    if (running.get(p.id) === my) running.delete(p.id);
    if (P.hold && P.hold.kind === 'check') P.hold = null;
    // tắt dự án giữa chừng → không kẹt ở "đang chạy"
    if (r.state === 'running' && !p.on) { r.state = 'idle'; r.note = 'Đã tắt.'; const rt = P.tasks.find((x) => x.st === 'run'); if (rt) rt.st = 'part'; }
    save(); render();
    // người dùng đã bấm chạy tiếp / áp dụng bản sửa trong lúc vòng này đang kết thúc
    if (again.has(p.id) && p.on && plans().includes(p) && !running.has(p.id)) { again.delete(p.id); if (r.state === 'running' && !P.pending && !(P.hold && P.hold.kind === 'planning')) { r.state = 'paused'; run(p); } }
  }
  async function buildTaskPrompt(p, t) {
    const P = p.proj, i = P.tasks.indexOf(t), N = P.tasks.length;
    const ctx = await readText(join(P.run, 'context.md'));
    const hos = [];
    for (const d of t.deps) {
      const x = P.tasks.find((y) => y.id === d);
      const ho = await readText(join(P.run, 'handoff', d + '.md'));
      if (ho) hos.push(`### ${d}${x ? ' — ' + x.title : ''}\n${ho.text.slice(0, 6000)}`);
    }
    const pp = partners(P, t);
    const inbox = (t.inbox || []).splice(0);
    const notes = (P.board || []).filter((x) => x.to === t.id || x.to === 'all').slice(-15).map((x) => '- ' + fmtNote(x));
    const par = t.par && ((+P.maxPar || 1) > 1) ? `
## Chạy song song
Task này có thể chạy CÙNG LÚC với: ${pp.length ? pp.map((x) => `${x.id} "${x.title}" (Scope: ${(x.touches || []).join(', ') || '?'})`).join('; ') : '(hiện chưa có task nào)'}.
Scope của bạn: ${(t.touches || []).join(', ') || '(chưa khai báo)'} — chỉ sửa trong vùng này; cần đổi chỗ khác thì nhắn task sở hữu.${t.wt ? `
Bạn chạy trong git worktree riêng: ${t.wt.path} (branch ${t.wt.branch}) — đọc / sửa code ở đây. RUN vẫn ở ${P.run}. KHÔNG commit: xong task, Claude GUI tự áp thay đổi của bạn về thư mục chính.` : ''}
Build / test / lint: LUÔN chạy qua công cụ run_check (claude-gui), không chạy thẳng trong shell — nó chạy trong cây riêng gồm commit hiện tại + thay đổi của bạn + của task đã xong, KHÔNG dính code đang viết dở của task khác. Chỉ chạy phần liên quan tới Scope của bạn; test tích hợp toàn bộ để task ghép làm.
Phối hợp bằng công cụ của claude-gui: read_board (task khác + Board) · post_note (báo thay đổi task khác phụ thuộc / nhờ chủ tệp sửa) · request_pause + resume_task (chỉ khi buộc phải sửa thứ task khác đang dùng) · wait_for (khi thật sự thiếu kết quả của task khác). Cách dùng: skill claude-gui:lam-task, mục "Khi chạy song song".
${notes.length || inbox.length ? 'Tin đã gửi cho bạn:\n' + [...notes, ...inbox.map((x) => '- ' + x)].join('\n') + '\n' : ''}` : '';
    return `🤖 ${p.name} · ${i + 1}/${N}: ${t.title}
[Dự án tự động "${p.name}" — task ${t.id}] Dùng skill claude-gui:lam-task. Thư mục chạy (RUN): ${P.run}
Thư mục dự án: ${P.dir}${t.wt ? `\nThư mục làm việc của task (worktree): ${t.wt.path}` : ''}
${par}
## Bức tranh tổng (RUN/context.md)
${ctx ? ctx.text.slice(0, 20000) : '(chưa có context.md)'}

## Handoff của các task trước
${hos.length ? hos.join('\n\n') : '(không có — task này không phụ thuộc task nào)'}

## Nhiệm vụ
${t.prompt}

## Acceptance
${t.acc || '(tự đánh giá theo nhiệm vụ)'}

Khi xong (kể cả chưa đạt): ghi Handoff vào ${join(P.run, 'handoff', t.id + '.md')} đúng mẫu của skill lam-task (có dòng "Đạt tiêu chí: có | một phần | không").
Nếu thấy Plan sai: dùng skill claude-gui:xin-doi-lich (ghi ${join(P.run, 'replan', t.id + '.json')}) rồi dừng.`;
  }
  const accOf = (text) => { const m = /Đạt tiêu chí\s*:\s*\**\s*(có|một phần|không)/i.exec(text || ''); return m ? m[1].toLowerCase() : ''; };
  // phiên mở lại từ lịch sử không mang quyền / MCP / thư mục thêm của dự án → đặt lại (khởi động lại CLI nếu khác)
  function applyProj(c, P, t) {
    const want = { model: t.model, effort: t.effort, mode: A().autoMode(P.mode), allowedTools: P.mcp || [], addDirs: P.addDirs || [] };
    for (const [k, v] of Object.entries(want)) {
      if (v === undefined || v === null || v === '') continue;
      if (JSON.stringify(c[k] || (Array.isArray(v) ? [] : '')) !== JSON.stringify(v)) { c[k] = Array.isArray(v) ? [...v] : v; c.respawn = true; }
    }
  }
  // chờ hết lượt; bị task khác / người dùng xin tạm dừng → dừng ở điểm an toàn, chờ được cho chạy tiếp rồi nhắn làm tiếp
  async function waitTurn(p, t, c, startT, alive) {
    const H = SC()._h;
    let end = await waitAll(p, t, c, await H.waitEnd(c, startT, alive), alive);
    while (alive() && !t.restart && (t.pauseBy || []).length && end.kind !== 'error' && end.kind !== 'stopped') {
      t.st = 'pause'; segOpen(t, 'pause'); save(); render(); kick(p);
      while (alive() && !t.restart && (t.pauseBy || []).length) await sleep(1500);
      if (!alive() || t.restart) return { kind: 'stopped', aborted: true };
      t.st = 'run'; segOpen(t, 'run'); save(); render();
      const notes = (t.inbox || []).splice(0);
      const s2 = Date.now();
      await c.send(`▶ [Autopilot] Được chạy tiếp.${notes.length ? '\n' + notes.join('\n') : ''}\nĐọc kỹ thay đổi ở trên (đọc lại các tệp liên quan nếu cần) rồi làm tiếp task của bạn tới khi xong và ghi Handoff như đã dặn.`, '▶ Chạy tiếp');
      end = await waitAll(p, t, c, await H.waitEnd(c, s2, alive), alive);
    }
    return end;
  }
  // turn chính xong chưa phải là xong: subagent chạy nền còn làm, xong thì CLI tự mở turn mới để đọc kết quả.
  // (trước đây giục Handoff ngay lúc này → Handoff ghi "một phần", Plan dừng oan). Lệnh nền (server…) chỉ đợi tối đa 10 phút.
  async function waitAll(p, t, c, end, alive) {
    const H = SC()._h, f = join(p.proj.run, 'handoff', t.id + '.md');
    let since = Date.now(), quiet = 0, had = false;
    while (alive() && !t.restart) {
      if (end.kind === 'stopped' && t.kickAt && c.lastStopAt >= t.kickAt) { const s = c.lastStopAt + 1; t.kickAt = 0; end = await H.waitEnd(c, s, alive); since = Date.now(); continue; } // GUI vừa gọi dậy, không phải bạn bấm Dừng
      if (end.kind !== 'done' || (t.pauseBy || []).length) break;
      if (c.busy) { end = await H.waitEnd(c, c.turnStart || Date.now(), alive); since = Date.now(); quiet = 0; had = true; continue; }
      const bg = c.runningTasks || [];
      let hold = agentsOn(c) || (bg.some((x) => !isShell(x)) && Date.now() - since < 45 * 60e3);
      if (!hold && bg.length && Date.now() - since < 10 * 60e3) { const ho = await readText(f); hold = !(ho && ho.mtime >= t.t0 - 2000); }
      if (hold) { had = true; quiet = 0; await sleep(1500); continue; }
      if (!had) break;
      quiet = quiet || Date.now();
      if (Date.now() - quiet > 6000) break; // đợi CLI mở turn đọc kết quả của subagent
      await sleep(400);
    }
    return end;
  }
  async function runTask(p, t, alive = () => true, o = {}) {
    try { return await runTask0(p, t, alive, o); } finally { segClose(t); }
  }
  // áp thay đổi của task chạy trong worktree về thư mục chính (git apply, không commit)
  const mergeMsg = (t, files) => `🔀 Thay đổi của bạn trong worktree ${t.wt.root} chưa áp được vào thư mục chính ${t.wt.main} vì task khác đã sửa cùng chỗ${(files || []).length ? ' (' + files.join(', ') + ')' : ''}.\nHãy tự đưa thay đổi của bạn vào thư mục chính: xem \`git -C "${t.wt.root}" diff HEAD\` (và tệp mới chưa theo dõi), sửa các tệp tương ứng trong ${t.wt.main}, GIỮ NGUYÊN thay đổi của task khác, kiểm tra lại build / test liên quan. Không commit. Xong trả lời một dòng "đã gộp".`;
  async function mergeWt(p, t, c, alive) {
    const P = p.proj, i = P.tasks.indexOf(t);
    const m = await api.apWt('merge', { root: t.wt.root, main: t.wt.main, base: t.wt.base, dir: P.dir }).catch((e) => ({ ok: false, error: e.message }));
    if (!m.ok) {
      const files = m.bad && m.bad.length ? m.bad : m.files || [];
      // Full: nhờ chính task tự gộp một lần; giữ lại worktree để đối chiếu
      if (C.arbOf(P) === 'full' && c && !t.mergeTry) {
        t.mergeTry = true; log(p, `${t.id}: worktree không áp thẳng được — nhờ task tự gộp`);
        const s = Date.now(); await c.send(mergeMsg(t, files), '🔀 Nhờ tự gộp thay đổi');
        const e = await waitTurn(p, t, c, s, alive);
        if (!alive()) return false;
        if (e.kind === 'done') { t.wt.merged = true; report(p, `${t.id}: worktree xung đột (${files.join(', ')}), task đã tự gộp. Giữ lại ${t.wt.root} (branch ${t.wt.branch}) để bạn đối chiếu.`); save(); render(); return true; }
      }
      t.st = 'ask';
      if (P.hold && P.hold.task === t.id) P.hold = null;
      trouble(p, t, { kind: 'merge', task: t.id, text: m.error || '', files }, `Task ${i + 1}: chưa áp được thay đổi từ worktree về thư mục chính.`);
      return false;
    }
    t.wt.merged = true;
    log(p, `Áp thay đổi của task ${i + 1} từ worktree về thư mục chính (${(m.files || []).length} tệp)`);
    api.apWt('remove', t.wt).catch(() => {});
    save(); render();
    return true;
  }
  async function runTask0(p, t, alive, o) {
    const P = p.proj, r = p.run, H = SC()._h;
    const i = P.tasks.indexOf(t);
    let resume = (t.st === 'pause' || t.st === 'run') && t.sid;
    t.st = 'run'; t.t0 = t.t0 && resume ? t.t0 : Date.now(); r.idx = i;
    save(); render();
    let c;
    const ord = ordered(P), oi = ord.indexOf(t);
    const prev = oi > 0 ? ord[oi - 1] : null;
    if (resume) { c = await A().convFor(t.sid); if (c && c.busy) await H.waitIdle(c, 30000, alive); } // vừa Dừng xong chạy tiếp ngay: đợi turn cũ tắt hẳn
    else if (t.cont && prev && prev.sid) {
      c = await A().convFor(prev.sid);
      if (c) await H.waitIdle(c, 0, alive);
    }
    if (!alive()) return 'stop';
    // phiên cũ không còn → chạy lại từ đầu bằng prompt đầy đủ (không gửi "làm tiếp" vào phiên trống)
    if (resume && !c) { resume = false; t.t0 = Date.now(); }
    if (c) { applyProj(c, P, t); c.respawn = true; } // bật công cụ phối hợp cho phiên mở lại
    // trùng vùng sửa với task đang chạy (chế độ worktree) → worktree git riêng
    if (!c && o.wt && !(t.wt && !t.wt.merged)) {
      const w = await api.apWt('create', { dir: P.dir, name: `${basename(P.run)}-${t.id}` }).catch((e) => ({ ok: false, error: e.message }));
      if (!w.ok) { t.st = 'err'; return trouble(p, t, { kind: 'err', task: t.id, text: w.error }, `Task ${i + 1}: không tạo được worktree — ${w.error}`); }
      t.wt = { root: w.root, path: w.path, branch: w.branch, main: w.main, base: w.base || '', merged: false };
      log(p, `Task ${i + 1} chạy trong worktree ${w.branch}`);
    }
    const inWt = t.wt && !t.wt.merged;
    if (!resume) { t.tries = (t.tries || 0) + 1; t.recent = []; WATCH.delete(p.id + ':' + t.id); }
    t.quiet = 0; t.hoT = 0; t.left = ''; t.hd = null;
    if (!c) c = await A().createConv({ cwd: inWt ? t.wt.path : P.dir, model: t.model, effort: t.effort, mode: P.mode, auto: true, addDirs: inWt ? [...(P.addDirs || []), P.dir] : P.addDirs, allowedTools: P.mcp });
    c.spawnOpts = { ...(c.spawnOpts || {}), projTask: true };
    segOpen(t, 'run');
    if (!resume) c.title = `🤖 ${p.name} · ${i + 1}. ${t.title}`.slice(0, 100);
    t.sid = c.sid;
    c.managed = true; // dự án tự động tự chạy tiếp khi giới hạn hồi → phiên không hiện thẻ tự chạy tiếp riêng
    if (A().renderSidebar) A().renderSidebar();
    const startT = Date.now();
    const mail = resume ? (t.inbox || []).splice(0) : [];
    if (resume) await c.send(`Làm tiếp phần việc còn dở của task này cho xong, rồi ghi Handoff như đã dặn.${mail.length ? '\n\nTin nhắn trong lúc bạn dừng:\n' + mail.join('\n') : ' (Vừa dừng vì hết giới hạn, app mở lại hoặc được cho chạy tiếp.)'}`, mail.length ? 'Làm tiếp — ' + mail[mail.length - 1].slice(0, 200) : 'Làm tiếp phần còn dở');
    else await c.send(await buildTaskPrompt(p, t), `🤖 Task ${i + 1}/${P.tasks.length}: ${t.title}`);
    log(p, `Chạy task ${i + 1}: ${t.title} (${MN[t.model]} · ${CG.effortLabel(t.effort)})`);
    save(); render();
    let end = await waitTurn(p, t, c, startT, alive);
    if (!alive()) return 'stop'; // bấm Dừng: stop() đã ghi trạng thái
    // Full: lỗi tạm thời (mạng, API quá tải) → tự làm tiếp sau 1, 5, 15 phút
    for (let n = 0; n < 3 && C.arbOf(P) === 'full' && !t.restart && end.kind === 'error' && !end.limit && !H.limitOut(); n++) {
      const wait = [1, 5, 15][n];
      log(p, `${t.id} gặp lỗi — tự làm tiếp sau ${wait} phút (lần ${n + 1}/3)`); save(); render();
      const till = Date.now() + wait * 60e3;
      while (alive() && !t.restart && Date.now() < till) await sleep(1500);
      if (!alive()) return 'stop';
      if (t.restart) break;
      const s = Date.now();
      await c.send('Turn trước dừng vì lỗi kết nối / API, không phải do bạn. Kiểm tra phần đang dở rồi làm tiếp tới khi xong và ghi Handoff như đã dặn.', '↻ Làm tiếp sau lỗi');
      end = await waitTurn(p, t, c, s, alive);
      if (!alive()) return 'stop';
    }
    if (t.restart) return restarted(p, t);
    t.cost = typeof c.cost === 'number' ? c.cost : t.cost;
    // hết giới hạn / dừng tay / lỗi (dùng cho cả lượt chính lẫn lượt nhắc ghi bàn giao)
    const bad = (e) => {
      if (e.kind === 'error' && (e.limit || H.limitOut())) {
        t.st = 'pause';
        // đang chờ Revision hoặc chờ bạn: không hẹn giờ chạy lại — tới giờ sẽ xoá mất hộp chờ đó; Plan chạy tiếp thì task này tự làm nốt
        if (P.hold && P.hold.kind !== 'check') { log(p, `Task ${i + 1} hết giới hạn — làm nốt khi Plan chạy tiếp`); save(); render(); return 'stop'; }
        r.state = 'paused'; r.resumeAt = H.resumeTime(e);
        r.note = `Hết giới hạn ở task ${i + 1}. Tự chạy tiếp lúc ${H.fmtTime(r.resumeAt)}.`;
        log(p, r.note); notify('Claude GUI · tạm dừng Plan', `${p.name}: ${r.note}`);
        save(); render();
        return 'stop';
      }
      if (e.kind === 'stopped' && !P.designReq) { t.st = 'part'; return hold(p, { kind: 'stopped', task: t.id }, `Task ${i + 1} đã bị dừng tay.`); }
      if (e.kind === 'error') { t.st = 'err'; return trouble(p, t, { kind: 'err', task: t.id }, `Task ${i + 1} gặp lỗi.`); }
      return null;
    };
    const b1 = bad(end);
    if (b1) return b1;
    // xin đổi lịch?
    const rp = await readText(join(P.run, 'replan', t.id + '.json'));
    let rj = null;
    if (rp && rp.mtime >= t.t0 - 2000) { try { rj = JSON.parse(rp.text); } catch { rj = { reason: rp.text }; } }
    // bàn giao: chưa ghi thì nhắc một lần
    let ho = await readText(join(P.run, 'handoff', t.id + '.md'));
    if ((!ho || ho.mtime < t.t0 - 2000) && !rj) {
      const s2 = Date.now();
      await c.send(`Bạn chưa ghi Handoff. Ghi ngay vào ${join(P.run, 'handoff', t.id + '.md')} theo mẫu của skill lam-task (có dòng "Đạt tiêu chí: có | một phần | không"), không làm thêm việc gì khác.`, 'Nhắc ghi Handoff');
      end = await waitTurn(p, t, c, s2, alive);
      if (!alive()) return 'stop';
      if (t.restart) return restarted(p, t);
      const b2 = bad(end);
      if (b2) return b2;
      ho = await readText(join(P.run, 'handoff', t.id + '.md'));
      if (ho && ho.mtime < t.t0 - 2000) ho = null; // bàn giao cũ của lần chạy trước — không tính
    }
    t.cost = typeof c.cost === 'number' ? c.cost : t.cost;
    const acc = ho ? accOf(ho.text) : '';
    t.acc2 = acc; t.t1 = Date.now();
    if (P.designReq) {
      if (acc === 'có' && inWtree(t) && !(await mergeWt(p, t, c, alive))) return 'next'; // chưa gộp được thì chưa phải Done
      t.st = acc === 'có' ? 'done' : 'part'; save(); return 'next';
    }
    if (rj) {
      t.st = 'ask';
      log(p, `Task ${i + 1} xin replan: ${String(rj.reason || '').slice(0, 140)}`);
      const hd = { kind: 'replan', task: t.id, reason: String(rj.reason || ''), proposal: String(rj.proposal || ''), severity: String(rj.severity || 'block'), done: String(rj.done || '') };
      t.hd = { ...hd, at: Date.now(), note: `Task ${i + 1} xin replan.` };
      if (C.arbOf(P) === 'full' && !canReplan(p, t)) { t.left = 'xin replan nhiều lần vẫn chưa xong'; report(p, `${t.id} lại xin replan sau nhiều lần sửa Plan (${hd.reason}) → để lại cho bạn.`); notify('Claude GUI · task vẫn tắc', `${p.name} · ${t.id}: ${t.left}`, true); save(); render(); return 'next'; }
      if (C.arbOf(P) !== 'ask' && canReplan(p, t)) { countReplan(p, t); report(p, `${t.id} xin replan: ${hd.reason} → đã gửi Orchestrator.`); await askPlanner(p, replanText(p, hd), `🔁 Task ${hd.task} xin replan`); return 'stop'; }
      return hold(p, hd, `Task ${i + 1} xin replan.`);
    }
    if (acc === 'không' || acc === 'một phần') { t.st = 'ask'; t.hoT = ho.mtime; return trouble(p, t, { kind: 'acc', task: t.id, acc, text: ho.text.slice(0, 3000) }, `Task ${i + 1}: Handoff ghi “chưa đạt tiêu chí” (${acc}).`); }
    if (t.wt && !t.wt.merged && !(await mergeWt(p, t, c, alive))) return alive() && C.arbOf(P) === 'full' ? 'next' : 'stop';
    t.st = 'done';
    if (api.statsAdd) api.statsAdd({ kind: 'ev', ev: 'task' }).catch(() => {});
    log(p, `Xong task ${i + 1}${ho ? '' : ' (không có Handoff)'}`);
    save(); render();
    if (t.cp) return hold(p, { kind: 'cp', task: t.id }, `Checkpoint sau task ${i + 1}.`);
    return 'next';
  }
  function stop(p) {
    const P = p.proj, r = p.run;
    running.delete(p.id); // vòng đang chạy tự thoát ở lần chờ kế, không ghi đè trạng thái
    again.delete(p.id);
    for (const t of P.tasks.filter((x) => x.st === 'run' || (x.st === 'pause' && INF.has(p.id + ':' + x.id)))) {
      const c = convOf(t);
      if (c && c.busy) { c.noStopSummary = true; c.interrupt(); } // không mở turn tóm tắt: bấm chạy tiếp ngay sẽ lẫn vào turn đó
      t.st = 'part'; t.pauseBy = [];
    }
    for (const [k, w] of [...WAIT]) if (k.startsWith(p.id + ':')) wake(p, w.me, { kind: 'stopped' });
    for (const t of P.tasks) if (CHK.has(p.id + ':' + t.id)) api.apCheckDrop(P.dir, p.id + ':' + t.id, true);
    stopArb(p);
    P.pauseAsk = []; kick(p);
    if (P.hold && P.hold.kind === 'check') P.hold = null;
    r.state = 'idle'; r.resumeAt = 0; r.note = 'Đã dừng.';
    log(p, 'Người dùng dừng Plan');
    save(); render();
  }
  function status(p) {
    const P = p.proj, r = p.run;
    const done = P.tasks.filter(isDone).length;
    if (!P.approved) return P.pending ? 'Draft · có bản mới, chờ bạn chọn' : `Draft · ${P.tasks.length} task — chờ duyệt`;
    if (P.arbNow && r.state === 'running' && !P.tasks.some((x) => x.st === 'run')) return `Arbiter đang xem ${P.arbNow.task}`;
    if (r.state === 'running') {
      const rs = P.tasks.filter((x) => x.st === 'run'), ps = P.tasks.filter((x) => x.st === 'pause' && (x.pauseBy || []).length);
      if (rs.length > 1) return `Đang chạy ${rs.length} task song song: #${rs.map((t) => P.tasks.indexOf(t) + 1).join(', #')}${ps.length ? ` · ${ps.length} tạm dừng` : ''}`;
      const t = rs[0];
      return t ? `Đang chạy task ${P.tasks.indexOf(t) + 1}/${P.tasks.length}${ps.length ? ` · ${ps.length} tạm dừng` : ''}` : (P.hold && P.hold.kind === 'check' ? 'Đang kiểm tra design' : 'Đang chạy');
    }
    if (r.state === 'paused') return P.hold ? (P.hold.kind === 'planning' ? 'Chờ Orchestrator soạn Revision' : 'Needs review') : (r.resumeAt ? `Paused · chạy tiếp ${SC()._h.fmtTime(r.resumeAt)}` : 'Tạm dừng');
    if (r.state === 'done') return `Xong ${done}/${P.tasks.length} task`;
    return `${done}/${P.tasks.length} task xong`;
  }

  // =====================================================================
  // Phiên điều phối: sửa lịch / design đổi / góp ý
  // =====================================================================
  function stateList(P) {
    return P.tasks.map((t, i) => `- ${t.id} (${t.st === 'wait' ? 'chưa chạy' : t.st === 'run' ? 'đang chạy' : t.st === 'done' ? 'done' : t.st === 'skip' ? 'bỏ qua' : t.st === 'part' ? 'dừng giữa chừng' : t.st === 'ask' ? 'chờ xem lại' : t.st}) ${i + 1}. ${t.title} [${t.model}/${t.effort}]`).join('\n');
  }
  function replanText(p, hd) {
    const t = p.proj.tasks.find((x) => x.id === hd.task);
    return `Task ${hd.task}${t ? ` (“${t.title}”)` : ''} xin replan (mức: ${hd.severity}).\nLý do: ${hd.reason}\n${hd.proposal ? 'Đề xuất của task: ' + hd.proposal + '\n' : ''}${hd.done ? 'Phần task đã làm: ' + hd.done + '\n' : ''}Handoff của task: ${join(p.proj.run, 'handoff', hd.task + '.md')}`;
  }
  async function plannerConv(p) {
    const P = p.proj;
    let c = P.plannerSid ? await A().convFor(P.plannerSid).catch(() => null) : null;
    if (!c) {
      c = await A().createConv({ cwd: P.dir, model: 'opus', effort: 'high', mode: P.mode, auto: true, addDirs: P.addDirs, allowedTools: P.mcp });
      c.title = `📐 Orchestrator · ${p.name}`;
      P.plannerSid = c.sid;
      if (A().renderSidebar) A().renderSidebar();
    }
    return c;
  }
  async function askPlanner(p, why, display) {
    const P = p.proj;
    // đang soạn dở một bản sửa → gửi thêm vào cùng lượt, đừng mở lượt sửa chồng lên nhau
    if (P.hold && P.hold.kind === 'planning') {
      const c = await plannerConv(p);
      log(p, 'Gửi thêm cho Orchestrator: ' + (display || why).slice(0, 120)); save(); render();
      await c.send(`🗓 Thêm một yêu cầu cho bản sửa Plan "${p.name}" đang soạn — gộp vào cùng một lần ghi plan.json:\n\n${why}`, display || '🗓 Thêm yêu cầu sửa Plan');
      return;
    }
    const hd = P.hold = { kind: 'planning', at: Date.now(), why: (display || why).slice(0, 400), req: why.slice(0, 12000), disp: display || '', sending: true };
    p.run.state = 'paused'; p.run.resumeAt = 0; p.run.note = 'Đang chờ Orchestrator soạn Revision.';
    await writePlanJson(p);
    const c = await plannerConv(p);
    log(p, 'Gửi Orchestrator: ' + (display || why).slice(0, 120));
    save(); render();
    // chờ turn đang chạy của session đó (không chờ lệnh nền kiểu server — có thể không bao giờ tắt)
    const w0 = Date.now();
    while (P.hold === hd && (c.busy || (c.perms && c.perms.size)) && Date.now() - w0 < 60 * 60e3) await sleep(1500);
    if (P.hold !== hd) return; // bạn đã huỷ trong lúc chờ
    hd.at = Date.now(); hd.sending = false;
    await c.send(`🗓 Sửa Plan · ${p.name}
[Claude GUI · sửa kế hoạch dự án "${p.name}"] Dùng skill claude-gui:lap-ke-hoach (phần "Khi được yêu cầu soạn lại Plan"). Thư mục chạy (RUN): ${P.run}
Plan hiện tại: ${join(P.run, 'plan.json')} (GUI vừa ghi lại, có trạng thái từng task). Handoff: ${join(P.run, 'handoff')}

Trạng thái task:
${stateList(P)}

${why}

Ghi lại toàn bộ ${join(P.run, 'plan.json')} (giữ id task cũ; task "done" giữ nguyên; thêm trường "change"), rồi gọi công cụ submit_plan (claude-gui) với run = ${P.run}. Cập nhật context.md nếu quyết định / design thay đổi. Không tự làm task.${C.arbOf(P) === 'full' ? ' Plan đang chạy tự động, không có người trực: tự quyết, đừng hỏi lại.' : ''}`, display || '🗓 Nhờ soạn lại Plan');
    notify('Claude GUI · đã gửi Orchestrator', `${p.name}: chờ Revision`);
  }
  async function askPlannerDesign(p) {
    const P = p.proj, d = P.designReq;
    P.designReq = null;
    const src = await readText(join(P.run, 'design', 'sources.json'));
    await askPlanner(p, `Yêu cầu / design đã thay đổi. Người dùng báo: ${d.text || '(không ghi chú)'}${d.items && d.items.length ? '\nGUI phát hiện các thay đổi:\n' + d.items.map((x) => '- ' + x).join('\n') : ''}
${src ? `Nguồn design đã ghi: ${join(P.run, 'design', 'sources.json')} — lấy bản mới qua MCP, so với bản đã ghi (cả các tệp XML trong design/figma/), chỉ đọc lại phần đã đổi.` : 'Chưa có design/sources.json — đọc design mới từ nguồn người dùng nêu.'}
Task đã xong mà bị ảnh hưởng → thêm task sửa lại (không mở lại session cũ). Task chưa chạy → viết lại prompt hoàn chỉnh theo design mới. Cập nhật context.md lên phiên bản design mới (lịch sử thay đổi) và sources.json.`, `🎨 Design / yêu cầu thay đổi: ${(d.text || '').slice(0, 120)}`);
  }
  function diffTasks(oldT, newT) {
    const om = new Map(oldT.map((t) => [t.id, t])), nm = new Map(newT.map((t) => [t.id, t]));
    const KEYS = ['title', 'prompt', 'model', 'effort', 'acc', 'deps', 'cp', 'touches', 'par', 'phase'];
    return {
      add: newT.filter((t) => !om.has(t.id)),
      del: oldT.filter((t) => !nm.has(t.id) && !isDone(t)),
      chg: newT.filter((t) => om.has(t.id) && !isDone(om.get(t.id)) && KEYS.some((k) => JSON.stringify(om.get(t.id)[k]) !== JSON.stringify(t[k])))
        .map((t) => ({ t, keys: KEYS.filter((k) => JSON.stringify(om.get(t.id)[k]) !== JSON.stringify(t[k])) })),
    };
  }
  function applyPending(p) {
    const P = p.proj, pd = P.pending;
    if (!pd) return;
    const om = new Map(P.tasks.map((t) => [t.id, t])), nm = new Set(pd.tasks.map((t) => t.id)), toMerge = [];
    setMeta(p, pd.meta);
    if (!P.approved) { // Draft bạn đã sửa tay → bạn chọn lấy bản mới
      P.tasks = pd.tasks.map((t) => ({ ...t, st: t.status === 'done' ? 'done' : 'wait' }));
      P.fp = fpOf(P.tasks); P.issues = pd.issues || []; P.pending = null; P.hold = null;
      log(p, 'Lấy bản mới của Orchestrator thay cho Draft đã sửa'); save(); render();
      return;
    }
    const res = pd.tasks.map((n) => {
      const o = om.get(n.id);
      if (o && isDone(o)) return o;
      if (o && (o.st === 'run' || INF.has(p.id + ':' + o.id))) { Object.assign(o, { title: n.title, acc: n.acc, deps: n.deps, cp: n.cp, phase: n.phase, touches: n.touches, par: n.par }); return o; }
      // Orchestrator coi phần đã làm là đủ (phần thiếu tách sang task khác)
      if (o && ended(o) && n.status === 'done') { if (inWtree(o)) toMerge.push(o); else { o.st = 'done'; o.hd = null; o.left = ''; } return o; }
      // đang dừng giữa chừng mà nội dung không đổi → giữ session, làm tiếp chứ không làm lại từ đầu
      if (o && o.sid && ['pause', 'part'].includes(o.st) && o.prompt === n.prompt) { Object.assign(o, { title: n.title, acc: n.acc, deps: n.deps, cp: n.cp, phase: n.phase, touches: n.touches, par: n.par, model: n.model, effort: n.effort, st: 'pause' }); return o; }
      if (o) { const keep = { board: o.inbox, segs: o.segs, wt: inWtree(o) ? o.wt : undefined, n: { arbN: Math.min(o.arbN || 0, C.ARB_MAX - 1), kicks: o.kicks || 0, replans: o.replans || 0, tries: o.tries || 0, mergeTry: !!o.mergeTry } }; for (const k of Object.keys(o)) delete o[k]; Object.assign(o, n, { st: 'wait', sid: '', inbox: keep.board || [], segs: keep.segs || [], ...keep.n, ...(keep.wt ? { wt: keep.wt } : {}) }); return o; }
      return { ...n, st: 'wait', sid: '' };
    });
    const flyingNow = (o) => INF.has(p.id + ':' + o.id), cut = P.tasks.filter((o) => !nm.has(o.id) && !isDone(o) && o.st !== 'run' && flyingNow(o));
    P.tasks = [...P.tasks.filter((o) => (isDone(o) || o.st === 'run' || cut.includes(o)) && !nm.has(o.id)), ...res];
    for (const o of cut) abortTask(p, o, { skip: true }); // đang tạm dừng mà bị bỏ khỏi Plan → cho kết thúc hẳn
    for (const o of P.tasks) if ((o.pauseBy || []).length) o.pauseBy = o.pauseBy.filter((y) => (y.until ? taskBy(p, y.until) : ['user', 'arbiter'].includes(y.by) || taskBy(p, y.by)));
    P.pending = null; P.hold = null;
    const st = (id) => (taskBy(p, id) || {}).st;
    P.holdQ = (P.holdQ || []).filter((x) => x.task && (x.kind === 'cp' || ['ask', 'err', 'part'].includes(st(x.task))));
    P.arbAsk = (P.arbAsk || []).filter((x) => taskBy(p, x.task) && !isDone(taskBy(p, x.task)));
    log(p, 'Áp dụng Revision' + (pd.change ? ': ' + pd.change : ''));
    save(); render();
    for (const o of toMerge) finishTask(p, o);
  }

  // =====================================================================
  // Kiểm tra design có đổi không (trước mỗi giai đoạn)
  // =====================================================================
  const nodeFile = (id) => String(id).replace(/[:;]/g, '-') + '.xml';
  const normXml = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  async function designCheck(p, phase) {
    const P = p.proj;
    const src = await readText(join(P.run, 'design', 'sources.json'));
    if (!src) return null;
    let sj; try { sj = JSON.parse(src.text); } catch { return null; }
    const frames = (sj.figma && Array.isArray(sj.figma.frames)) ? sj.figma.frames : [];
    if (!frames.length && !(sj.gdd && sj.gdd.sha)) return null;
    P.hold = { kind: 'check', phase }; save(); render();
    log(p, `Kiểm tra design trước ${phaseName(P, phase)}`);
    const tools = [...new Set([...(P.mcp || []), 'mcp__figma__get_metadata', 'mcp__gdd__get_changes'])];
    const c = await A().createConv({ cwd: P.dir, model: 'haiku', effort: 'low', mode: 'acceptEdits', auto: true, addDirs: P.addDirs, allowedTools: tools });
    c.title = `🔎 Kiểm tra design · ${p.name}`;
    if (A().renderSidebar) A().renderSidebar();
    const t0 = Date.now();
    await c.send(`🔎 Kiểm tra design · ${p.name}
[Claude GUI · kiểm tra design] Không sửa code, không làm việc gì khác.
Đọc ${join(P.run, 'design', 'sources.json')}.
${sj.gdd && sj.gdd.sha ? `- Tài liệu thiết kế: gọi công cụ get_changes của MCP tài liệu (project "${sj.gdd.project || ''}", since_sha "${sj.gdd.sha}"). Ghi lại sha mới và tên các trang đã đổi (chỉ các trang liên quan: ${(sj.gdd.pages || []).join(', ') || 'tất cả'}).\n` : ''}${frames.length ? `- Figma (fileKey ${sj.figma.fileKey}): với mỗi frame gọi get_metadata(fileKey, nodeId) và ghi NGUYÊN VĂN kết quả XML vào ${join(P.run, 'design', 'check')}\\<nodeId thay ':' bằng '-'>.xml. Các frame: ${frames.map((f) => `${f.name || ''} ${f.nodeId}`).join('; ')}.\n` : ''}Cuối cùng ghi ${join(P.run, 'design', 'check.json')}: {"gdd": {"sha": "<sha mới>", "changed": true|false, "pages": ["trang đã đổi"]}, "figma": {"checked": ["nodeId"], "errors": ["…"]}} rồi kết thúc, trả lời một dòng.`, '🔎 Kiểm tra design có đổi không');
    await SC()._h.waitEnd(c, t0);
    P.hold = null;
    const items = [];
    const ck = await readText(join(P.run, 'design', 'check.json'));
    let cj = null; if (ck && ck.mtime >= t0 - 2000) { try { cj = JSON.parse(ck.text); } catch {} }
    if (cj && cj.gdd && (cj.gdd.changed || (cj.gdd.sha && sj.gdd && cj.gdd.sha !== sj.gdd.sha && (cj.gdd.pages || []).length))) {
      for (const pg of cj.gdd.pages || []) items.push(`Tài liệu “${pg}” đã sửa (${(sj.gdd.sha || '').slice(0, 7)} → ${String(cj.gdd.sha || '').slice(0, 7)})`);
      if (!(cj.gdd.pages || []).length) items.push(`Tài liệu thiết kế có thay đổi (${(sj.gdd.sha || '').slice(0, 7)} → ${String(cj.gdd.sha || '').slice(0, 7)})`);
    }
    for (const f of frames) {
      const a = await readText(join(P.run, 'design', 'figma', nodeFile(f.nodeId)));
      const b = await readText(join(P.run, 'design', 'check', nodeFile(f.nodeId)));
      if (a && b && b.mtime >= t0 - 2000 && normXml(a.text) !== normXml(b.text)) items.push(`Figma “${f.name || f.nodeId}”: cấu trúc frame đã đổi`);
    }
    P.lastCheck = { at: Date.now(), phase, items, gddSha: cj && cj.gdd && cj.gdd.sha };
    log(p, items.length ? `Design đã đổi: ${items.length} chỗ` : 'Design không đổi');
    save(); render();
    return { changed: items.length > 0, items };
  }
  // "Ghi nhận bản mới, không sửa lịch": lấy kết quả kiểm tra làm mốc mới
  async function acceptDesign(p) {
    const P = p.proj;
    const src = await readText(join(P.run, 'design', 'sources.json'));
    if (!src) return;
    let sj; try { sj = JSON.parse(src.text); } catch { return; }
    for (const f of (sj.figma && sj.figma.frames) || []) await api.apFs('copy', join(P.run, 'design', 'check', nodeFile(f.nodeId)), join(P.run, 'design', 'figma', nodeFile(f.nodeId))).catch(() => {});
    if (sj.gdd && P.lastCheck && P.lastCheck.gddSha) sj.gdd.sha = P.lastCheck.gddSha;
    await writeText(join(P.run, 'design', 'sources.json'), JSON.stringify(sj, null, 2));
    log(p, 'Ghi nhận bản design mới làm mốc (không sửa Plan)');
  }

  // =====================================================================
  // Giao diện (vẽ trong trang Lịch & hàng đợi)
  // =====================================================================
  const UI = { open: new Set(), focus: null, srcCache: new Map() };
  document.addEventListener('focusin', (e) => { const k = e.target && e.target.dataset && e.target.dataset.apk; if (k) UI.focus = { k, t: Date.now() }; });
  document.addEventListener('input', (e) => { const k = e.target && e.target.dataset && e.target.dataset.apk; if (k) UI.focus = { k, t: Date.now(), s: e.target.selectionStart, e: e.target.selectionEnd }; });
  document.addEventListener('focusout', (e) => { const k = e.target && e.target.dataset && e.target.dataset.apk; if (k && e.relatedTarget) UI.focus = null; });
  const cost = (ts) => ts.reduce((s, t) => s + (W[t.model] || 20) * (EW[t.effort] || 1) * (t.size || 2), 0);
  const fmtU = (v) => (v >= 100 ? Math.round(v) : v.toFixed(1));
  const taskNo = (P, id) => P.tasks.findIndex((x) => x.id === id) + 1;

  function renderFlow(flow, p) {
    const P = p.proj, r = p.run;
    flow.classList.add('ap-flow');
    const head = h('div', { class: 'sc-flow-h ap-head' }, h('h3', { class: 'ellipsis', text: '🤖 ' + p.name }), h('span', { class: 'ap-pill ' + (r.state === 'running' ? 'run' : P.hold ? 'warn' : ''), text: status(p) }), h('span', { class: 'ap-pill arb-' + C.arbOf(P), title: 'Arbiter mode — ' + C.ARB[C.arbOf(P)][1], text: '⚖ ' + C.ARB[C.arbOf(P)][0] }));
    const B = (txt, fn, cls, ic) => h('button', { class: 'btn sm ' + (cls || ''), onclick: fn }, ic ? icon(ic, 13) : null, txt);
    if (!P.approved) head.append(B('Duyệt & chạy', () => approve(p), 'primary', 'check'));
    else if (r.state === 'running' || (r.state === 'paused' && r.resumeAt)) head.append(B('Dừng', () => stop(p), '', 'square'));
    else if (!P.pending && !(P.hold && (P.hold.kind === 'planning' || P.hold.kind === 'check')) && (r.state !== 'done' || P.tasks.some((t) => !isDone(t)))) head.append(B(r.state === 'paused' || r.state === 'idle' ? 'Chạy tiếp' : 'Chạy', () => { byUser(p); P.hold = null; run(p); }, P.hold ? '' : 'primary', 'play'));
    head.append(B('Cập nhật yêu cầu / design', () => designDialog(p), '', 'edit'));
    head.append(h('button', { class: 'icon-btn sm', title: 'Thêm', html: svg('more', 15), onclick: (e) => CG.menu(e.currentTarget, [
      { label: 'Góp ý cho Claude sửa Plan…', icon: 'message', onClick: () => feedback(p) },
      { label: 'Mở Orchestrator', icon: 'bot', disabled: !P.plannerSid, onClick: () => openSess(P.plannerSid) },
      { label: 'Mở plan.md', icon: 'file', onClick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'plan.md')) },
      { label: 'Mở báo cáo tự xử lý (arbiter.md)', icon: 'file', disabled: !(P.rep || []).length, onClick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'arbiter.md')) },
      { label: 'Mở context.md', icon: 'file', onClick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'context.md')) },
      CG.lan ? { label: 'Giao cho Worker (LAN)…', desc: 'Gửi thẳng qua mạng LAN cho Claude GUI máy khác chạy, theo dõi tiến độ + Handoff tại đây', icon: 'monitor', disabled: r.state === 'running', onClick: () => CG.lan.sendDialog(p) } : null,
      CG.pack ? { label: 'Xuất sang máy khác…', desc: 'Đóng gói Plan kèm thư mục RUN để chạy ở Claude GUI máy khác', icon: 'download', disabled: r.state === 'running', onClick: () => CG.pack.exportPlan(p) } : null,
      '-',
      { label: 'Xoá Plan khỏi Autopilot', icon: 'trash', danger: true, onClick: async () => { if (await confirmDialog('Xoá Plan?', `“${p.name}” bị xoá khỏi Autopilot. Tệp trong .claude-gui và các session đã chạy vẫn còn.`, 'Xoá')) { if (r.state === 'running') stop(p); stopArb(p); const D = SC()._D; for (const t of P.tasks) api.apCheckDrop(P.dir, key(p, t)); D.gone = [...(D.gone || []).filter((x) => norm(x.run) !== norm(P.run)), { run: P.run, t: Date.now() }].slice(-200); D.plans = D.plans.filter((x) => x !== p); SC()._U.sel = null; save(); render(); } } },
    ]) }));
    flow.append(head);
    if (CG.pack) { const b = CG.pack.banner(p); if (b) flow.append(b); }
    flow.append(track(p));
    const tl = timeline(p);
    if (tl) flow.append(tl);
    for (const q of P.pauseAsk || []) flow.append(pauseAskBox(p, q));
    if (!P.approved && (P.issues || []).length) flow.append(h('div', { class: 'ap-alert' }, h('h3', {}, '⚠ Plan còn lỗi'), h('div', { class: 'ap-df' }, P.issues.slice(0, 12).map((x) => h('div', { class: 'm', text: x }))), h('div', { class: 'ap-row2' }, P.plannerSid ? B('Nhờ Orchestrator sửa', () => askDraftFix(p), 'primary') : null)));
    if (P.arbNow || (P.arbQ || []).length) flow.append(arbNowBox(p));
    for (const q of P.arbAsk || []) flow.append(arbAskBox(p, q));
    if (P.hold || P.pending) flow.append(holdBox(p));
    else if (r.note) flow.append(h('div', { class: 'sc-note', text: r.note }));
    flow.append(h('div', { class: 'ap-grid' }, side(p), tasksView(p)));
    // giữ chỗ đang gõ khi trang vẽ lại
    if (UI.focus && Date.now() - UI.focus.t < 120000) {
      const f = UI.focus, el = flow.querySelector(`[data-apk="${f.k}"]`);
      if (el) setTimeout(() => { el.focus(); if (f.s != null) try { el.setSelectionRange(f.s, f.e); } catch {} }, 0);
    }
  }
  // thanh tiến độ có robot nhỏ đi dọc theo; dừng chờ duyệt / xin đổi lịch → giơ biển "cần bạn xem"
  const TB = { host: null, bot: null };
  function track(p) {
    const P = p.proj, r = p.run;
    const live = P.tasks.filter((t) => t.st !== 'skip');
    const done = live.filter((t) => isDone(t)).length, n = live.length || 1;
    const runT = live.find((t) => t.st === 'run');
    const frac = Math.min(1, (done + (runT && r.state === 'running' ? .5 : 0)) / n);
    const hold = !!(P.hold && P.hold.kind !== 'planning' && P.hold.kind !== 'check');
    const st = hold || P.pending ? 'sign' : r.state === 'done' ? 'celebrate' : r.state === 'running' ? 'writing' : r.state === 'paused' ? 'sleep' : 'idle';
    const bar = h('div', { class: 'ap-trk-bar' }, h('i', { style: { width: Math.round(frac * 100) + '%' } }));
    const wrap = h('div', { class: 'ap-trk' + (st === 'writing' ? ' walk' : '') + (hold ? ' hold' : '') });
    if (CG.mascot && CG.mascot.createBot && (S().settings.decor || {}).mascot !== 'off') {
      if (!TB.host) { TB.host = h('div', { class: 'ap-trk-bot', title: '' }); TB.bot = CG.mascot.createBot(TB.host, 64); }
      if (!TB.bot.el.isConnected) CG.mascot.keep && CG.mascot.keep(TB.bot);
      CG.mascot.dress(TB.bot, st === 'sign' ? 'sign' : st === 'writing' ? 'writing' : null);
      TB.bot.state(st);
      TB.host.style.left = `calc(${Math.round(frac * 100)}% - 32px)`;
      // nuôi robot: kéo xe đẩy chở các task đã xong
      const lifeOn = CG.mascot.lifeOn && CG.mascot.lifeOn();
      let cart = TB.host.querySelector('.ap-cart');
      if (lifeOn && !cart) { cart = h('span', { class: 'ap-cart' }, '🛒', h('b')); TB.host.append(cart); }
      if (cart) { cart.hidden = !lifeOn; cart.lastChild.textContent = done || ''; }
      TB.host.title = hold ? 'Plan đang dừng — cần bạn xem' : r.state === 'running' ? `Đang làm task ${runT ? live.indexOf(runT) + 1 : done + 1}/${live.length}` : '';
      TB.host.onclick = hold ? () => { const hb = document.querySelector('.ap-flow .ap-alert'); if (hb) hb.scrollIntoView({ behavior: 'smooth', block: 'center' }); } : null;
      wrap.append(TB.host);
    }
    wrap.append(bar, h('div', { class: 'ap-trk-lbl', text: `${done}/${live.length} task xong${hold ? ' · cần bạn xem' : ''}` }));
    return wrap;
  }
  async function approve(p, remote) {
    const P = p.proj;
    if (!P.tasks.length) return toast('Chưa có task nào');
    if (C.arbOf(P) === 'full' && !remote && !A().autoBypassOn() && P.mode !== 'bypassPermissions' && !(await confirmDialog('Full nhưng chưa bật Bypass permissions', 'Lệnh cần quyền (build, test, git…) sẽ dừng chờ bạn bấm cho phép; sau 10 phút không ai bấm thì bị từ chối, task có thể không tự kiểm tra được. Chạy qua đêm thì nên bật Bypass permissions ở Cài đặt › Quyền trước.', 'Vẫn chạy'))) return;
    const cps = P.tasks.filter((t) => t.cp && !isDone(t));
    if (C.arbOf(P) === 'full' && cps.length && !remote) {
      const pick = await new Promise((res) => { let m = null; const go = (v) => { res(v); m.close(); };
        m = modal('Full nhưng còn Checkpoint', h('div', { class: 'ap-dlg' }, h('div', { text: `${cps.length} task có Checkpoint: ${cps.map((t) => `#${taskNo(P, t.id)} ${t.title}`).join(' · ')}.` }), h('div', { class: 'note', text: 'Arbiter mode Full tự xử lý mọi thứ, nhưng Checkpoint vẫn dừng Plan chờ bạn. Chạy qua đêm thì nên bỏ Checkpoint.' })),
          [h('button', { class: 'btn', text: 'Giữ Checkpoint & chạy', onclick: () => go('keep') }), h('button', { class: 'btn primary', text: 'Bỏ Checkpoint & chạy', onclick: () => go('drop') })]); });
      if (pick === 'drop') for (const t of cps) t.cp = false;
    }
    if (P.pending) { P.pending = null; log(p, 'Giữ Draft đã sửa tay, bỏ bản mới'); }
    P.approved = true; p.on = true; p.armedAt = Date.now(); byUser(p);
    if (P.hold && P.hold.kind === 'planning') P.hold = null;
    log(p, 'Người dùng duyệt Plan');
    await writePlanJson(p).catch(() => {});
    if (p.trig.type === 'now') run(p);
    else { p.run.state = 'idle'; p.run.note = 'Đã duyệt — chờ tới lúc chạy.'; save(); render(); toast('Đã duyệt. Plan sẽ chạy theo Trigger đã chọn.'); }
  }
  async function openSess(sid) { const c = await A().convFor(sid); SC().close(); if (c) A().activate(c); }

  // ----- học từ các Plan cũ (ap-learn.js) -----
  const LC = { key: '', M: null };
  function learned() {
    const D = SC() && SC()._D;
    if (!L || !D) return null;
    if (LC.M && Date.now() - LC.at < 1500) return LC.M; // mỗi lần vẽ hỏi lại cho từng task
    LC.at = Date.now();
    const rs = L.merge(D.learn, D.plans), key = rs.length + '|' + rs.reduce((s, r) => s + r.c + r.t + r.ok, 0).toFixed(1);
    if (LC.key !== key) { LC.key = key; LC.M = L.model(rs); }
    return LC.M;
  }
  const usd = (v) => '$' + (v >= 20 ? Math.round(v) : v.toFixed(1));
  const dur = (m) => (m < 60 ? Math.max(1, Math.round(m)) + ' phút' : (m / 60 >= 10 ? Math.round(m / 60) : (m / 60).toFixed(1).replace('.0', '').replace('.', ',')) + ' giờ');
  const advKey = (t) => `${t.model}|${t.effort}|${t.size}`;
  const adviceOf = (M, t) => (t.st === 'wait' && t.advNo !== advKey(t) ? L.advise(M, t) : null);
  function applyAdvice(p, t, a) { const old = `${MN[t.model] || t.model} · ${t.effort}`; if (a.model) t.model = a.model; if (a.effort) t.effort = a.effort; log(p, `Task ${taskNo(p.proj, t.id)}: ${old} → ${MN[t.model] || t.model} · ${t.effort} (theo số liệu các Plan cũ)`); }
  function learnRows(p, live) {
    const P = p.proj, M = learned();
    if (!M || M.n < 5) return [h('div', { class: 'note', text: `Chưa đủ số liệu để đoán tiền và thời gian thật (đã có ${M ? M.n : 0}/5 task chạy xong trên máy này).` })];
    const rest = live.filter((t) => !isDone(t)), out = [];
    if (rest.length) {
      const T = L.total(M, rest), pair = new Map(rest.map((t) => [t, new Set(partners(P, t))])), mins = new Map(rest.map((t) => [t, (L.estimate(M, t) || {}).minMean || 0]));
      const w = L.wall(rest, (t) => mins.get(t), (a, b) => pair.get(a).has(b), +P.maxPar || 1), some = rest.length < live.length;
      if (T) out.push(h('div', { class: 'ap-est2' },
        h('div', {}, h('b', { text: '≈ ' + usd(T.cost) }), h('small', { text: `${some ? 'còn lại · ' : ''}thường từ ${usd(T.lo)} tới ${usd(T.hi)}` })),
        w ? h('div', {}, h('b', { text: '≈ ' + dur(w) }), h('small', { text: (+P.maxPar || 1) > 1 && T.work > w * 1.1 ? `chạy song song (tổng ${dur(T.work)})` : 'chạy lần lượt' })) : null));
    }
    const adv = rest.map((t) => [t, adviceOf(M, t)]).filter((x) => x[1]);
    if (adv.length) out.push(h('div', { class: 'ap-adv' },
      h('div', { class: 'ap-row' }, h('b', { text: `Gợi ý từ số liệu cũ (${adv.length})` }), adv.length > 1 ? h('button', { class: 'btn xs', text: 'Đổi hết', onclick: () => { for (const [t, a] of adv) applyAdvice(p, t, a); save(); render(); } }) : null),
      adv.slice(0, 6).map(([t, a]) => h('div', { class: 'ap-advr', title: a.text }, h('span', {}, h('b', { text: '#' + taskNo(P, t.id) }), ` ${CG.effortLabel(t.effort)} → `, h('b', { text: a.model ? MN[a.model] : CG.effortLabel(a.effort) }), h('small', { text: a.kind === 'down' ? ` rẻ hơn khoảng ${usd(a.save)}` : ' cho chắc hơn' })),
        h('button', { class: 'btn xs', text: 'Đổi', title: a.text, onclick: () => { applyAdvice(p, t, a); save(); render(); } }),
        h('button', { class: 'icon-btn sm', html: svg('x', 11), title: 'Giữ như cũ', onclick: () => { t.advNo = advKey(t); save(); render(); } }))),
      h('div', { class: 'note', text: 'Chỉ so trong cùng model và cùng độ lớn. Task khó hơn bình thường thì cứ giữ.' })));
    out.push(h('div', { class: 'note' }, `Theo ${M.n} task đã chạy trên máy này, quy đổi theo giá API. Chưa kể lúc chờ duyệt hoặc chờ giới hạn hồi. `, h('a', { class: 'gp-link', text: 'Xem bảng số liệu', onclick: learnDialog })));
    return out;
  }
  function learnDialog() {
    const M = learned(), rows = L.table(M);
    const td = (x, c) => h('td', { class: c || '', text: x });
    const m = modal('Số liệu từ các task đã chạy', h('div', { class: 'ap-learn' },
      h('div', { class: 'note', text: 'Số ở giữa (trung vị) của từng nhóm. “Đạt ngay” = xong mà không phải chạy lại, nhờ Arbiter hay xin replan. Claude cũng nhận bảng này khi lập Plan bằng /autopilot. Chỉ lưu số liệu trên máy này, không lưu prompt.' }),
      h('div', { class: 'ap-ltw' }, h('table', {}, h('thead', {}, h('tr', {}, ['Model · effort', 'Độ lớn', 'Số task', 'Tiền', 'Thời gian', 'Đạt ngay'].map((x) => h('th', { text: x })))),
        h('tbody', {}, rows.map((r) => h('tr', { class: r.n < 4 ? 'few' : '' }, h('td', {}, h('span', { class: 'ap-m m-' + r.m, text: MN[r.m] || r.m }), ' ' + r.e), td(String(r.s)), td(String(r.n)), td(usd(r.cost)), td(r.min >= 1 ? dur(r.min) : '—'), td(Math.round(r.ok * 100) + '%', r.ok < 0.75 && r.n >= 4 ? 'bad' : ''))))))),
    [h('button', { class: 'btn', text: 'Đóng', onclick: () => m.close() })], { cls: 'm-wide' });
  }
  // nhãn tiền · thời gian ở đầu mỗi task: xong rồi thì số thật, chưa chạy thì số đoán
  function estTag(t) {
    if (t.st === 'done') return t.cost && !t.cont ? h('span', { class: 'ap-est', title: 'Đã dùng (quy đổi theo giá API)', text: usd(t.cost) + (ranMs(t) > 60e3 ? ' · ' + dur(ranMs(t) / 60e3) : '') }) : null;
    if (t.st === 'skip') return null;
    const M = learned(), e = M && L.estimate(M, t);
    return e ? h('span', { class: 'ap-est dim', title: `Ước theo ${e.n >= 3 ? e.n + ' task giống vậy' : 'các task gần giống'} đã chạy: thường ${usd(e.lo)} – ${usd(e.hi)}`, text: '≈ ' + usd(e.cost) + (e.min >= 1 ? ' · ' + dur(e.min) : '') }) : null;
  }

  function side(p) {
    const P = p.proj;
    const box = (title, ...kids) => h('div', { class: 'ap-box' }, h('h4', { text: title }), ...kids);
    const live = P.tasks.filter((t) => t.st !== 'skip');
    const c = cost(live), o = live.reduce((s, t) => s + W.opus * EW.high * (t.size || 2), 0);
    const by = {}; for (const t of live) by[t.model] = (by[t.model] || 0) + (W[t.model] || 20) * (EW[t.effort] || 1) * (t.size || 2);
    const real = P.tasks.reduce((s, t) => s + (t.cost || 0), 0);
    const el = h('div', { class: 'ap-side' });
    el.append(box('Mục tiêu', h('div', { class: 'ap-goal', text: P.goal || '(không ghi)' }),
      h('div', { class: 'ap-path', title: P.dir }, icon('folder', 12), h('span', { class: 'ellipsis', text: P.dir })),
      h('div', { class: 'ap-path', title: P.run }, icon('file', 12), h('a', { class: 'gp-link', text: 'context.md', onclick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'context.md')) }), ' · ', h('a', { class: 'gp-link', text: 'plan.md', onclick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'plan.md')) }))));
    el.append(box('Ước tính',
      L ? learnRows(p, live) : null,
      real ? h('div', { class: 'ap-row' }, h('span', { text: 'Đã dùng (theo CLI)' }), h('b', { text: '$' + real.toFixed(2) })) : null));
    el.append(box('So với chạy hết bằng Opus',
      h('div', { class: 'ap-row' }, h('span', { text: 'Theo đề xuất' }), h('b', { text: fmtU(c) + ' đơn vị' })),
      h('div', { class: 'ap-cbar' }, ['haiku', 'sonnet', 'opus', 'fable'].map((m) => (by[m] ? h('i', { class: 'm-' + m, style: `width:${Math.max(0.6, by[m] / o * 100).toFixed(1)}%`, title: `${MN[m]}: ${fmtU(by[m])}` }) : null))),
      h('div', { class: 'ap-row' }, h('span', { text: 'Nếu chạy hết bằng Opus · high' }), h('b', { text: fmtU(o) + ' đơn vị' })),
      h('div', { class: 'ap-row ok' }, h('span', { text: 'Tiết kiệm khoảng' }), h('b', { text: Math.max(0, Math.round((1 - c / o) * 100)) + '%' })),
      h('div', { class: 'ap-legend' }, MODELS.map(([m, n]) => { const k = live.filter((t) => t.model === m).length; return k ? h('span', { class: 'm-' + m, text: `${n} ×${k}` }) : null; })),
      h('div', { class: 'note', text: 'Giá tương đối của model (Haiku 1 · Sonnet 20 · Opus 40 · Fable 100, theo giá output) × hệ số effort × độ lớn task. Chỉ để so sánh.' })));
    // khi nào chạy
    const trigSel = h('select', { class: 'gp-sel' }, [['now', 'Ngay khi duyệt / bấm chạy'], ['reset5', 'Khi 5-hour limit hồi'], ['at', 'Vào lúc…']].map(([v, t]) => h('option', { value: v, text: t, selected: p.trig.type === v })));
    trigSel.onchange = () => { if (trigSel.value === 'at') { SC()._U.node = 'trig'; p.trig.type = 'at'; render(); return; } p.trig.type = trigSel.value; p.armedAt = Date.now(); p.run.firedAt = 0; save(); render(); };
    el.append(box('Khi nào chạy', trigSel, p.trig.type !== 'now' ? h('div', { class: 'note', text: SC()._h.trigText(p) }) : null,
      h('div', { class: 'note', text: 'Hết giới hạn giữa chừng → tự tạm dừng, chạy tiếp khi giới hạn hồi.' })));
    const am = C.arbOf(P);
    el.append(box('Arbiter mode', h('div', { class: 'ap-pol' }, Object.entries(C.ARB).map(([k, [a, b]]) => h('label', { class: am === k ? 'on' : '', onclick: () => { P.arb = k; P.arbSet = true; delete P.policy; log(p, 'Arbiter mode → ' + a); save(); render(); } }, a, P.arbHint === k && !P.approved ? h('span', { class: 'ap-hint', text: 'Orchestrator đề xuất' }) : null, h('small', { text: b })))),
      h('div', { class: 'note', text: 'Task tắc (đỏ hoài vì code task khác, sửa mãi một lỗi…) thì GUI gọi Arbiter: một session Opus chỉ đọc, tìm nguyên nhân gốc rồi quyết trong quyền này. Tối đa 2 lần mỗi task. Checkpoint luôn dừng chờ bạn.' }),
      (P.arbs || []).length ? h('div', { class: 'ap-arbs' }, P.arbs.slice(-6).reverse().map((x) => h('div', { title: x.cause + '\n→ ' + x.acts.join('; ') }, h('b', { text: `⚖ #${taskNo(P, x.task) || x.task}` }), ' ', x.cause.slice(0, 140), x.acts.length ? h('small', { text: '→ ' + x.acts.join('; ').slice(0, 200) }) : null, x.sid ? h('a', { class: 'gp-link', text: 'session', onclick: () => openSess(x.sid) }) : null))) : null,
      (P.rep || []).length ? h('a', { class: 'gp-link', text: 'Báo cáo tự xử lý (arbiter.md)', onclick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'arbiter.md')) }) : null));
    // chạy song song
    const selOf = (opts, v, fn) => { const x = h('select', { class: 'gp-sel' }, opts.map(([a, b]) => h('option', { value: a, text: b, selected: String(a) === String(v) }))); x.onchange = () => { fn(x.value); save(); render(); kick(p); }; return x; };
    const lr = h('input', { type: 'checkbox', checked: P.limitReduce !== false });
    lr.onchange = () => { P.limitReduce = lr.checked; api.setSettings({ apLimitReduce: lr.checked }); save(); kick(p); };
    const uc = h('input', { type: 'checkbox', checked: P.useCheck !== false });
    uc.onchange = () => { P.useCheck = uc.checked; save(); render(); };
    const pc = (+P.maxPar || 1) > 1 ? P.tasks.filter((t) => partners(P, t).length).length : 0;
    el.append(box('Parallel',
      h('div', { class: 'ap-row' }, h('span', { text: 'Số task chạy cùng lúc' }), selOf([...new Set([1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, +P.maxPar || 1, UNLIM])].sort((a, b) => a - b).map((n) => [n, n === 1 ? '1 (sequential)' : n >= UNLIM ? 'Không giới hạn' : String(n)]), +P.maxPar || 1, (v) => { P.maxPar = +v; api.setSettings({ apMaxPar: +v }); })),
      h('div', { class: 'ap-row' }, h('span', { text: 'Task trùng Scope' }), selOf([['serial', 'Chạy lần lượt'], ['worktree', 'Worktree riêng']], P.overlap || 'serial', (v) => { P.overlap = v; api.setSettings({ apOverlap: v }); })),
      h('div', { class: 'ap-row' }, h('span', { text: 'Task xin tạm dừng task khác' }), selOf([['auto', 'Tự đồng ý, báo tôi'], ['ask', 'Hỏi tôi trước']], P.pausePol || 'auto', (v) => { P.pausePol = v; api.setSettings({ apPausePol: v }); })),
      h('label', { class: 'ap-ck' }, lr, ' Gần chạm 5-hour limit (≥ 85%) thì giảm còn 1 task'),
      h('label', { class: 'ap-ck', title: 'Công cụ run_check: mỗi task build / test trong một bản sao git riêng, không dính code đang viết dở của task khác; các lượt build xếp hàng chung' }, uc, ' Build / test trong cây riêng (run_check)'),
      P.useCheck !== false && P.noIso ? h('div', { class: 'ap-warn', text: 'Thư mục này không tách được cây riêng (không phải git, hoặc Plan đặt check.isolate = false): run_check vẫn xếp hàng nhưng chạy thẳng trong thư mục dự án.' }) : null,
      (+P.maxPar || 1) >= UNLIM || (+P.maxPar || 1) > 6 ? h('div', { class: 'ap-warn', text: `${(+P.maxPar || 1) >= UNLIM ? 'Không giới hạn: mọi task đủ điều kiện chạy cùng lúc.' : `Tối đa ${P.maxPar} task cùng lúc.`} Mỗi task là một tiến trình Claude CLI riêng (vài trăm MB RAM) và giới hạn sử dụng hết nhanh tương ứng — nên giữ tùy chọn giảm còn 1 task khi gần chạm giới hạn.` }) : null,
      h('div', { class: 'note', text: (+P.maxPar || 1) > 1 ? `${pc}/${P.tasks.length} task có thể chạy song song. Task chỉ chạy cùng lúc khi cùng phase, không phụ thuộc nhau, đều bật "Parallel" và Scope không chồng nhau (chọn "Worktree riêng": task trùng Scope vẫn chạy cùng lúc trong git worktree riêng, xong tự áp về thư mục chính).` : 'Đang chạy sequential: từng task một.' })));
    // nguồn design
    const srcEl = h('div', { class: 'ap-src' }, h('span', { class: 'note', text: 'Đang đọc…' }));
    readText(join(P.run, 'design', 'sources.json')).then((r) => {
      srcEl.innerHTML = '';
      let sj = null; if (r) try { sj = JSON.parse(r.text); } catch {}
      if (!sj) { srcEl.append(h('div', { class: 'note', text: 'Chưa ghi nguồn design (design/sources.json). Kiểm tra tự động chỉ chạy khi có tệp này.' })); return; }
      if (sj.figma && sj.figma.frames) srcEl.append(h('div', {}, '🎨 ', h('b', { text: 'Figma' }), ` · ${sj.figma.frames.length} frame: ${sj.figma.frames.map((f) => f.name || f.nodeId).join(', ')}`));
      if (sj.gdd) srcEl.append(h('div', {}, '📚 ', h('b', { text: 'Tài liệu thiết kế' }), ` · ${(sj.gdd.pages || []).join(', ')} — bản ${String(sj.gdd.sha || '?').slice(0, 7)}`));
      if (sj.other) srcEl.append(h('div', { class: 'note', text: sj.other }));
    });
    const dc = h('input', { type: 'checkbox', checked: P.designCheck !== false });
    dc.onchange = () => { P.designCheck = dc.checked; api.setSettings({ apDesignCheck: dc.checked }); save(); };
    el.append(box('Nguồn design', srcEl, h('label', { class: 'ap-ck' }, dc, ' Tự kiểm tra design trước mỗi phase ', h('span', { class: 'ap-m m-haiku', text: 'Haiku · low' })),
      P.lastCheck ? h('div', { class: 'note', text: `Lần kiểm tra gần nhất: ${SC()._h.fmtTime(P.lastCheck.at)} — ${P.lastCheck.items.length ? P.lastCheck.items.length + ' thay đổi' : 'không đổi'}` } ) : null));
    // MCP + quyền
    const mcpList = h('div', { class: 'ap-mcp' });
    const drawMcp = () => {
      mcpList.innerHTML = '';
      if (!P.mcp.length) mcpList.append(h('div', { class: 'note', text: 'Không có (task không cần MCP).' }));
      P.mcp.forEach((m, k) => mcpList.append(h('div', { class: 'ap-mrow' }, h('code', { text: m }), h('button', { class: 'icon-btn sm', title: 'Bỏ', html: svg('x', 12), onclick: () => { P.mcp.splice(k, 1); P.mcpSet = true; save(); drawMcp(); } }))));
    };
    drawMcp();
    const add = h('button', { class: 'btn sm', onclick: async () => { const v = await promptDialog('Cho phép công cụ MCP', '', 'vd mcp__figma__get_screenshot hoặc mcp__gdd (cả server)'); if (v && /^mcp__[\w-]+(__[\w-]+)?$/.test(v.trim())) { P.mcp.push(v.trim()); P.mcpSet = true; save(); drawMcp(); } else if (v) toast('Tên phải dạng mcp__server hoặc mcp__server__tool', true); } }, icon('plus', 12), 'Thêm');
    const modeSel = h('select', { class: 'gp-sel' }, MODES.filter((m) => m.v !== 'plan' && (m.v !== 'bypassPermissions' || S().settings.allowBypass)).map((m) => h('option', { value: m.v, text: m.label, selected: P.mode === m.v })));
    modeSel.onchange = () => { P.mode = modeSel.value; save(); };
    el.append(box('MCP được cho phép khi chạy', mcpList, add, h('div', { class: 'note', text: 'Chỉ nên cho phép công cụ chỉ đọc (lấy design). Công cụ khác vẫn hỏi bạn khi cần.' })));
    const ab = A().autoBypassOn();
    if (ab) { modeSel.disabled = true; modeSel.value = 'bypassPermissions'; }
    el.append(box('Quyền khi chạy', modeSel, h('div', { class: 'note', text: ab ? 'Đang bật “Việc chạy tự động luôn Bypass permissions” (Cài đặt › Hành vi) → mọi task chạy Bypass permissions, không dừng hỏi quyền.' : 'Lệnh ngoài danh sách cho phép vẫn hỏi → robot gọi bạn.' })));
    if ((P.board || []).length) el.append(box('Board giữa các task', h('div', { class: 'ap-log' }, P.board.slice(-12).reverse().map((x) => h('div', {}, fmtNote(x)))), h('a', { class: 'gp-link', text: 'Mở board.md', onclick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'board.md')) })));
    if ((P.log || []).length) el.append(box('Nhật ký', h('div', { class: 'ap-log' }, P.log.slice(-80).reverse().map((x) => h('div', {}, h('span', { text: SC()._h.fmtTime(x.t).slice(0, 5) }), ' ', x.text)))));
    return el;
  }

  function tasksView(p) {
    const P = p.proj, el = h('div', { class: 'ap-tasks' });
    const phases = [...new Set(P.tasks.map((t) => +t.phase || 1))].sort((a, b) => a - b);
    for (const ph of phases) {
      const ts = P.tasks.filter((t) => (+t.phase || 1) === ph);
      el.append(h('div', { class: 'ap-ph' }, h('b', { text: phaseName(P, ph) }), h('small', { text: `${ts.length} task · ${ts.filter(isDone).length} xong` })));
      for (const t of ts) el.append(taskEl(p, t));
    }
    const addB = h('button', { class: 'btn sm', onclick: () => { const t = { id: 't' + Date.now().toString(36).slice(-4), phase: phases[phases.length - 1] || 1, title: 'Task mới', prompt: '', acc: '', model: 'sonnet', effort: 'medium', size: 2, why: 'Thêm tay', deps: [], cp: false, cont: false, st: 'wait', sid: '' }; P.tasks.push(t); UI.open.add(t.id); save(); render(); } }, icon('plus', 13), 'Thêm task');
    el.append(h('div', { class: 'ap-end' }, addB));
    return el;
  }
  function parPill(P, t) {
    if ((+P.maxPar || 1) <= 1) return null;
    const pp = partners(P, t);
    const on = t.par && pp.length;
    return h('span', { class: 'ap-par ' + (on ? 'y' : 'n'), title: on ? 'Có thể chạy cùng lúc với: ' + pp.map((x) => `#${taskNo(P, x.id)} ${x.title}`).join(', ') : t.par ? 'Bật song song nhưng không có task nào chạy cùng được' : 'Task chạy một mình', text: on ? '⇉ cùng #' + pp.slice(0, 3).map((x) => taskNo(P, x.id)).join(', #') + (pp.length > 3 ? '…' : '') : 'sequential' });
  }
  function touchEl(p, t, edit) {
    const L = t.touches || [];
    return h('div', { class: 'ap-chips' },
      L.map((g, k) => h('span', { class: 'ap-chip' }, g, edit ? h('b', { title: 'Bỏ', text: '✕', onclick: (e) => { e.stopPropagation(); L.splice(k, 1); save(); render(); } }) : null)),
      !L.length ? h('span', { class: 'note', text: 'chưa khai báo — coi như có thể đụng mọi tệp (không chạy cùng task khác)' }) : null,
      edit ? h('button', { class: 'btn xs', onclick: async () => { const v = await promptDialog('Thêm Scope', '', 'Tương đối với thư mục dự án, vd src/billing/** hoặc src/app.ts (nhiều mục: cách nhau dấu phẩy)'); if (v && v.trim()) { t.touches = [...L, ...v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)].slice(0, 20); save(); render(); } } }, icon('plus', 11), 'Thêm') : null);
  }
  function parEl(p, t, edit) {
    const P = p.proj, pp = partners(P, t);
    const ov = P.tasks.filter((x) => x !== t && x.st !== 'skip' && canPair(P, t, x) && touchOverlap(t, x));
    const ck = h('input', { type: 'checkbox', checked: !!t.par, disabled: !edit });
    ck.onchange = () => { t.par = ck.checked; save(); render(); };
    const ovTxt = ov.map((x) => '#' + taskNo(P, x.id)).join(', ');
    return h('div', { class: 'ap-pard' }, h('label', { class: 'ap-ck' }, ck, ' Cho chạy cùng lúc với task khác'),
      h('div', { class: 'note', text: (+P.maxPar || 1) <= 1 ? 'Plan đang chạy 1 task một lúc — đổi ở hộp "Parallel".' : !t.par ? 'Luôn chạy một mình.' : pp.length ? 'Chạy cùng lúc được với ' + pp.map((x) => `#${taskNo(P, x.id)} ${x.title}`).join(', ') : 'Không có task nào chạy cùng được (khác phase / phụ thuộc nhau / trùng Scope).' }),
      ov.length && t.par && P.overlap !== 'worktree' ? h('div', { class: 'ap-warn', text: `⚠ Trùng Scope với ${ovTxt} → không chạy cùng lúc` }) : null,
      ov.length && t.par && P.overlap === 'worktree' ? h('div', { class: 'note', text: `Trùng Scope với ${ovTxt} → nếu chạy cùng lúc, task chạy sau dùng worktree git riêng rồi áp lại.` }) : null);
  }
  function liveEl(P, t) {
    const msgs = (P.board || []).filter((x) => x.from === t.id || x.to === t.id || (x.to === 'all' && x.from !== t.id)).slice(-8);
    if (!msgs.length && !(t.pauseBy || []).length) return null;
    return h('div', { class: 'ap-live' }, h('b', { text: 'Tin nhắn với task khác' }),
      (t.pauseBy || []).map((x) => h('div', { class: 'ap-warn', text: `⏸ Đang bị ${x.by === 'user' ? 'bạn' : x.by} tạm dừng: ${x.reason}` })),
      msgs.map((x) => h('div', { text: fmtNote(x) })));
  }
  function timeline(p) {
    const P = p.proj, ts = P.tasks.filter((t) => (t.segs || []).length);
    if (!ts.length || (+P.maxPar || 1) <= 1) return null;
    const now = Date.now(), fmt = (x) => new Date(x).toTimeString().slice(0, 5);
    const end = (sg, t) => sg.b || (INF.has(p.id + ':' + t.id) ? now : sg.a);
    const a0 = Math.min(...ts.map((t) => t.segs[0].a));
    const a1 = Math.max(a0 + 60e3, ...ts.map((t) => Math.max(...t.segs.map((sg) => end(sg, t)))));
    const W2 = a1 - a0;
    const dur = (ms) => { const m = Math.max(1, Math.round(ms / 60e3)); return m >= 60 ? `${Math.floor(m / 60)} g ${m % 60} ph` : `${m} ph`; };
    const sum = ts.reduce((n, t) => n + t.segs.filter((sg) => sg.k === 'run').reduce((k, sg) => k + (end(sg, t) - sg.a), 0), 0);
    return h('div', { class: 'ap-tl' }, h('div', { class: 'ap-tl-h' }, h('b', { text: 'Dòng thời gian' }), h('span', { class: 'note', text: `đã chạy ${dur(W2)} · cộng dồn từng task ${dur(sum)}` })),
      ...ts.slice(0, 30).map((t) => h('div', { class: 'ap-tl-row' }, h('span', { class: 'ap-tl-nm ellipsis', title: t.title, text: `#${taskNo(P, t.id)} ${t.title}` }),
        h('div', { class: 'ap-tl-tr' }, t.segs.map((sg) => h('i', { class: 'ap-tl-b ' + (sg.k === 'pause' ? 'pause' : !sg.b && INF.has(p.id + ':' + t.id) ? 'run' : 'done'), title: `${sg.k === 'pause' ? 'Tạm dừng' : 'Chạy'} ${fmt(sg.a)}–${sg.b ? fmt(sg.b) : 'nay'}`, style: { left: ((sg.a - a0) / W2 * 100).toFixed(2) + '%', width: Math.max(0.6, (end(sg, t) - sg.a) / W2 * 100).toFixed(2) + '%' } }))))));
  }
  function pauseAskBox(p, q) {
    const P = p.proj, t = P.tasks.find((x) => x.id === q.task), by = P.tasks.find((x) => x.id === q.by);
    const done = () => { P.pauseAsk = (P.pauseAsk || []).filter((x) => x !== q); save(); render(); };
    return h('div', { class: 'ap-alert pask' }, h('h3', {}, '⏸ Task xin tạm dừng task khác'),
      h('div', { class: 'who', text: `#${taskNo(P, q.by)} ${by ? by.title : q.by} xin dừng #${taskNo(P, q.task)} ${t ? t.title : q.task}` }), h('blockquote', { text: q.reason }),
      h('div', { class: 'ap-row2' },
        h('button', { class: 'btn sm primary', text: 'Đồng ý', onclick: async () => { done(); if (t && !isDone(t)) { const msg = await applyPause(p, t, q.by, q.reason, false); if (by) deliver(p, by, `✅ [Người dùng đồng ý tạm dừng ${q.task}] ${msg} Gọi read_board để chắc ${q.task} đã dừng trước khi sửa phần dùng chung; sửa xong thì resume_task.`, 'user'); } } }),
        h('button', { class: 'btn sm', text: 'Từ chối', onclick: () => { done(); if (by) deliver(p, by, `❌ [Người dùng không đồng ý tạm dừng ${q.task}] Phối hợp bằng post_note thay vì tạm dừng.`, 'user'); } })));
  }
  function taskEl(p, t) {
    const P = p.proj, i = P.tasks.indexOf(t), open = UI.open.has(t.id), edit = t.st !== 'run' && !isDone(t);
    const st = TST[t.st] || TST.wait;
    const sel = (opts, val, fn, cls) => { const s = h('select', { class: 'ap-sel ' + (cls || ''), disabled: !edit }, opts.map(([v, l]) => h('option', { value: v, text: l, selected: v === val }))); s.onclick = (e) => e.stopPropagation(); s.onchange = () => { fn(s.value); save(); render(); }; return s; };
    const head = h('div', { class: 'ap-th' },
      h('span', { class: 'ap-dot ' + t.st }, t.st === 'run' ? h('span', { class: 'spinner' }) : t.st === 'wait' ? String(i + 1) : st[0]),
      h('div', { class: 'ap-tt' }, h('b', { text: t.title }), h('small', {}, t.why ? h('i', { text: t.why }) : null, t.st !== 'wait' || (t.pauseBy || []).length ? h('span', { class: 'ap-stt', text: ' · ' + ((t.pauseBy || []).length && t.st === 'wait' ? 'tạm giữ' : st[1]) + (t.acc2 && t.st === 'done' && t.acc2 !== 'có' ? ` (${t.acc2})` : '') + ((t.pauseBy || []).length ? ` (chờ ${t.pauseBy.map((x) => (x.by === 'user' ? 'bạn' : x.by)).join(', ')})` : '') + (t.wt && !t.wt.merged && t.st !== 'wait' ? ' · worktree' : '') }) : null,
        CHK.has(p.id + ':' + t.id) ? h('span', { class: 'ap-tag', title: CHK.get(p.id + ':' + t.id).cmd, text: '⚙ đang build / test' }) : null,
        arbiting(p, t.id) ? h('span', { class: 'ap-tag', text: '⚖ Arbiter đang xem' }) : null,
        t.st === 'run' && C.isLong(t.size, ranMs(t)) ? h('span', { class: 'ap-tag slow', title: `Đã chạy ${secs(ranMs(t))}, thường chỉ khoảng ${C.EST[t.size] || 20} phút với độ lớn ${t.size}`, text: '⏱ lâu hơn dự kiến' }) : null,
        t.left && !isDone(t) ? h('span', { class: 'ap-tag slow', title: t.left, text: '⚑ để lại cho bạn' }) : null)),
      parPill(P, t),
      h('span', { class: 'ap-dep', text: t.deps.length ? 'sau ' + t.deps.map((d) => '#' + taskNo(P, d)).join(', ') : 'bắt đầu ngay' }),
      sel(MODELS, t.model, (v) => { t.model = v; }, 'm-' + t.model),
      sel(EFFORTS.map((e) => [e.v, 'effort ' + e.label.toLowerCase()]), t.effort, (v) => { t.effort = v; }),
      estTag(t),
      t.cp ? h('span', { class: 'ap-cp', title: 'Dừng chờ duyệt sau task này', text: '⏸' }) : null);
    head.onclick = () => { open ? UI.open.delete(t.id) : UI.open.add(t.id); render(); };
    const el = h('div', { class: 'ap-task' + (open ? ' open' : '') + ' s-' + t.st }, head);
    if (open) {
      const ta = h('textarea', { class: 'ap-prompt', 'data-apk': 'pr-' + t.id, disabled: !edit, placeholder: 'Prompt của task…' }); ta.value = t.prompt;
      ta.oninput = () => { t.prompt = ta.value; save(); };
      const tt = h('input', { type: 'text', class: 'ap-in', 'data-apk': 'ti-' + t.id, disabled: !edit, value: t.title }); tt.oninput = () => { t.title = tt.value; save(); };
      const acc = h('input', { type: 'text', class: 'ap-in', 'data-apk': 'ac-' + t.id, disabled: !edit, value: t.acc, placeholder: 'Acceptance' }); acc.oninput = () => { t.acc = acc.value; save(); };
      const ck = (k, label) => { const x = h('input', { type: 'checkbox', checked: !!t[k], disabled: !edit }); x.onchange = () => { t[k] = x.checked; save(); render(); }; return h('label', { class: 'ap-ck' }, x, ' ' + label); };
      const depBtn = h('button', { class: 'btn xs', disabled: !edit, onclick: (e) => CG.menu(e.currentTarget, P.tasks.filter((x) => x !== t).map((x) => ({ label: `#${taskNo(P, x.id)} ${x.title}`, checked: t.deps.includes(x.id), onClick: () => { t.deps = t.deps.includes(x.id) ? t.deps.filter((d) => d !== x.id) : [...t.deps, x.id]; save(); render(); } })), { checks: true }) }, 'Depends on…');
      const acts = [];
      const fly = INF.has(p.id + ':' + t.id);
      if (fly && t.st === 'run') acts.push(h('button', { class: 'btn xs', text: '⏸ Tạm dừng task', title: 'Task dừng ở điểm an toàn, chờ bạn bấm "Cho chạy tiếp"', onclick: async () => toast(await applyPause(p, t, 'user', 'Người dùng tạm dừng', false)) }));
      if ((t.pauseBy || []).length) acts.push(h('button', { class: 'btn xs', text: '▶ Cho chạy tiếp', onclick: () => releasePause(p, t, '*', '') }));
      else if (t.st === 'wait' && P.approved) acts.push(h('button', { class: 'btn xs', text: 'Tạm giữ', title: 'Không cho task này bắt đầu cho tới khi bấm "Cho chạy tiếp"', onclick: () => applyPause(p, t, 'user', 'Người dùng tạm giữ', false) }));
      if (fly || t.st === 'wait') acts.push(h('button', { class: 'btn xs', text: '✉ Nhắn task này', onclick: async () => { const v = await promptDialog(`Nhắn task #${i + 1}`, '', 'Đang chạy thì Claude đọc ở step kế tiếp; chưa chạy thì nhận khi bắt đầu'); if (!v || !v.trim()) return; boardAdd(p, { from: 'user', to: t.id, kind: 'msg', text: v.trim() }); toast(await deliver(p, t, `📨 [Người dùng nhắn] ${v.trim()}`, 'user')); } }));
      if (t.sid) acts.push(h('button', { class: 'btn xs', text: 'Mở session', onclick: () => openSess(t.sid) }));
      acts.push(h('button', { class: 'btn xs', text: 'Handoff', onclick: () => CG.viewer && CG.viewer.openFile(join(P.run, 'handoff', t.id + '.md')) }));
      if (t.st !== 'run' && t.st !== 'wait') acts.push(h('button', { class: 'btn xs', text: 'Chạy lại task', title: 'Đặt lại thành "chờ" — chạy bằng session mới khi Plan chạy tiếp', onclick: () => { resetT(p, t); save(); render(); } }));
      if (P.approved && !isDone(t) && (t.sid || ended(t))) acts.push(h('button', { class: 'btn xs', text: '⚖ Nhờ Arbiter xem', disabled: arbiting(p, t.id), title: 'Mở một session Opus chỉ đọc để tìm vì sao task này tắc', onclick: () => { callArb(p, t, t.hd || (P.hold && P.hold.task === t.id ? P.hold : { kind: 'manual' }), { force: true }); toast('Đã gọi Arbiter xem ' + t.id); } }));
      if (t.st === 'wait' || t.st === 'ask' || t.st === 'err' || t.st === 'part') acts.push(h('button', { class: 'btn xs', text: 'Bỏ qua task', onclick: () => { const mine = settled(p, t); t.st = 'skip'; if (mine) goOn(p); else { save(); render(); kick(p); } } }));
      if (t.st === 'wait') acts.push(h('button', { class: 'btn xs danger-text', text: 'Xoá task', onclick: () => { P.tasks.splice(P.tasks.indexOf(t), 1); for (const x of P.tasks) x.deps = x.deps.filter((d) => d !== t.id); save(); render(); } }));
      el.append(h('div', { class: 'ap-td' },
        h('div', { class: 'ap-kv' }, h('span', { text: 'Tên task' }), tt, h('span', { text: 'Acceptance' }), acc,
          h('span', { text: 'Độ lớn' }), sel([1, 2, 3, 4, 5].map((n) => [String(n), String(n)]), String(t.size || 2), (v) => { t.size = +v; }),
          h('span', { text: 'Session' }), h('span', { class: 'note', text: (t.cont ? 'Nối tiếp session của task trước' : `Session mới · đọc context.md${t.deps.length ? ' + Handoff của ' + t.deps.map((d) => '#' + taskNo(P, d)).join(', ') : ''}`) + (t.par && (+P.maxPar || 1) > 1 ? ' + Board' : '') + (t.wt && !t.wt.merged ? ` · worktree ${t.wt.branch}` : '') }),
          h('span', { text: 'Scope' }), touchEl(p, t, edit),
          h('span', { text: 'Parallel' }), parEl(p, t, edit)),
        ta,
        liveEl(P, t),
        h('div', { class: 'ap-acts' }, ck('cp', 'Dừng chờ duyệt sau task này'), ck('cont', 'Nối tiếp session của task trước'), depBtn, h('span', { class: 'spacer' }), ...acts)));
    }
    return el;
  }

  // ----- hộp "cần bạn xem"
  function holdBox(p) {
    const P = p.proj, hd = P.hold || { kind: 'pending' };
    const t = hd.task ? P.tasks.find((x) => x.id === hd.task) : null;
    const tn = t ? `Task ${P.tasks.indexOf(t) + 1} (${MN[t.model]} · ${CG.effortLabel(t.effort).toLowerCase()}) — “${t.title}”` : '';
    const box = h('div', { class: 'ap-alert ' + hd.kind });
    const B = (txt, fn, cls) => h('button', { class: 'btn sm ' + (cls || ''), text: txt, onclick: fn });
    const resume = () => { byUser(p); P.hold = null; run(p); };
    const openT = t && t.sid ? B('Mở session task', () => openSess(t.sid)) : null;
    if (P.pending && P.pending.draft && !P.approved) {
      box.classList.add('pending');
      box.append(h('h3', {}, '🗓 Orchestrator có bản mới, Draft thì bạn đã sửa tay'), P.pending.change ? h('blockquote', { text: P.pending.change }) : '',
        h('div', { class: 'note', text: `Bản mới: ${P.pending.tasks.length} task. Draft đang sửa: ${P.tasks.length} task. Chọn giữ bản nào — GUI không tự đè phần bạn sửa.` }),
        h('div', { class: 'ap-row2' }, B('Lấy bản mới', () => applyPending(p), 'primary'), B('Giữ bản của tôi', () => { P.pending = null; log(p, 'Giữ Draft đã sửa tay, bỏ bản mới'); save(); render(); })));
      return box;
    }
    if (P.pending) {
      const d = diffTasks(P.tasks, P.pending.tasks);
      box.classList.add('pending');
      box.append(h('h3', {}, '🗓 Revision từ Orchestrator'), P.pending.change ? h('blockquote', { text: P.pending.change }) : '',
        (P.pending.issues || []).length ? h('div', { class: 'ap-warn', text: 'Bản sửa còn lỗi: ' + P.pending.issues.join(' · ') }) : null,
        h('div', { class: 'ap-df' },
          ...d.add.map((x) => h('div', { class: 'p', text: `+ ${x.title} — ${MN[x.model]} · ${CG.effortLabel(x.effort).toLowerCase()}` })),
          ...d.chg.map(({ t: x, keys }) => h('div', { class: 'c', text: `~ #${taskNo(P, x.id)} ${x.title} — sửa ${keys.map((k) => ({ title: 'tên', prompt: 'prompt', model: 'model', effort: 'effort', acc: 'tiêu chí', deps: 'Depends on', cp: 'Checkpoint', touches: 'Scope', par: 'Parallel', phase: 'phase' }[k])).join(', ')}` })),
          ...d.del.map((x) => h('div', { class: 'm', text: `− #${taskNo(P, x.id)} ${x.title}` })),
          !d.add.length && !d.chg.length && !d.del.length ? h('div', { class: 'note', text: 'Không có thay đổi task (có thể chỉ cập nhật context.md).' }) : null),
        h('div', { class: 'ap-row2' }, B('Áp dụng & chạy tiếp', () => { applyPending(p); run(p); }, 'primary'), B('Áp dụng, chưa chạy', () => applyPending(p)),
          B('Mở Orchestrator', () => openSess(P.pending.from || P.plannerSid)), B('Bỏ Revision', () => dropPending(p), 'danger-text')));
      return box;
    }
    const K = {
      replan: () => [h('h3', {}, '🔁 Task xin replan'), h('div', { class: 'who', text: tn }), h('blockquote', { text: hd.reason }), hd.proposal ? h('div', { class: 'note', text: 'Đề xuất của task: ' + hd.proposal }) : null,
        h('div', { class: 'ap-row2' }, B('Nhờ Orchestrator soạn Revision', () => askPlanner(p, replanText(p, hd), `🔁 Task ${hd.task} xin replan`), 'primary'), B('Bỏ qua, chạy lại task đó', () => { resetT(p, t); resume(); }), B('Bỏ qua task, chạy tiếp', () => { settled(p, t); t.st = 'skip'; resume(); }), openT)],
      acc: () => [h('h3', {}, '⚠ Task chưa đạt tiêu chí'), h('div', { class: 'who', text: `${tn} — Handoff ghi “${hd.acc}”` }), h('pre', { class: 'ap-pre', text: hd.text || '' }),
        h('div', { class: 'ap-row2' }, B('Coi như xong, chạy tiếp', () => finishTask(p, t), 'primary'), B('⚖ Nhờ Arbiter xem', () => callArb(p, t, hd, { force: true })), B('Chạy lại bằng session mới', () => { resetT(p, t); resume(); }), B('Nhờ Orchestrator sửa Plan', () => askPlanner(p, `Task ${hd.task} chưa đạt tiêu chí (${hd.acc}). Xem Handoff ${join(P.run, 'handoff', hd.task + '.md')} rồi sửa Plan cho phù hợp.`, `⚠ Task ${hd.task} chưa đạt tiêu chí`)), openT)],
      err: () => [h('h3', {}, '✕ Task gặp lỗi'), h('div', { class: 'who', text: tn || hd.text || '' }),
        h('div', { class: 'ap-row2' }, t && t.sid ? B('Làm tiếp trong session đó', () => { settled(p, t); t.st = 'pause'; resume(); }, 'primary') : null, t ? B('Chạy lại bằng session mới', () => { resetT(p, t); resume(); }, t.sid ? '' : 'primary') : B('Chạy tiếp', resume, 'primary'), t ? B('⚖ Nhờ Arbiter xem', () => callArb(p, t, hd, { force: true })) : null, t ? B('Bỏ qua task, chạy tiếp', () => { settled(p, t); t.st = 'skip'; resume(); }) : null, openT)],
      stopped: () => [h('h3', {}, '⏹ Task bị dừng giữa chừng'), h('div', { class: 'who', text: tn }),
        h('div', { class: 'ap-row2' }, t && t.sid ? B('Làm tiếp trong session đó', () => { t.st = 'pause'; resume(); }, 'primary') : null, B('Chạy lại bằng session mới', () => { resetT(p, t); resume(); }), B('Bỏ qua task', () => { settled(p, t); t.st = 'skip'; resume(); }), openT)],
      cp: () => [h('h3', {}, '⏸ Checkpoint'), h('div', { class: 'who', text: `Xong ${tn}. Xem kết quả rồi chạy tiếp.` }),
        h('div', { class: 'ap-row2' }, B('Chạy tiếp', resume, 'primary'), openT, t ? B('Xem Handoff', () => CG.viewer && CG.viewer.openFile(join(P.run, 'handoff', t.id + '.md'))) : null)],
      designchg: () => [h('h3', {}, '🎨 Design đã đổi từ lúc lập Plan'), h('div', { class: 'who', text: `Phát hiện tự động trước ${phaseName(P, hd.phase)} · các task sau chưa chạy` }),
        h('div', { class: 'ap-df' }, (hd.items || []).map((x) => h('div', { class: 'c', text: '~ ' + x }))),
        h('div', { class: 'ap-row2' }, B('Phân tích & đề xuất sửa Plan', () => { P.designReq = { text: 'Phát hiện tự động trước ' + phaseName(P, hd.phase), items: hd.items }; askPlannerDesign(p); }, 'primary'),
          B('Bỏ qua, chạy tiếp', resume), B('Ghi nhận bản mới, không sửa Plan', async () => { await acceptDesign(p); resume(); }))],
      planning: () => [h('h3', {}, h('span', { class: 'spinner' }), ' Đang chờ Orchestrator soạn Revision'), h('div', { class: 'who', text: hd.why || '' }),
        h('div', { class: 'note', text: C.arbOf(P) === 'full' ? 'Nộp xong là tự áp dụng và chạy tiếp (Arbiter mode Full).' : 'Orchestrator nộp xong thì Revision hiện ở đây để bạn duyệt. Nó có thể hỏi lại bạn trong session đó.' }),
        hd.answered ? h('div', { class: 'pk-warn', text: hd.lost ? 'Orchestrator bị ngắt giữa chừng (app tắt hoặc session không còn). Bấm “Gửi lại” để nhờ soạn lại.' : `Orchestrator đã trả lời lúc ${SC()._h.fmtTime(hd.answered)} nhưng chưa ghi lại plan.json — có thể nó đang hỏi lại bạn. Mở session để trả lời, hoặc bấm “Kiểm tra lại”.` }) : null,
        h('div', { class: 'ap-row2' }, hd.lost ? B('Gửi lại', () => { P.hold = null; askPlanner(p, hd.req || hd.why, hd.disp || hd.why); }, 'primary') : null, B('Mở Orchestrator', () => openSess(P.plannerSid), 'primary'),
          B('Kiểm tra lại plan.json', async () => { const ok = await recheckPlan(p, A().convs().find((x) => x.sid === P.plannerSid && !x.rs)); if (!ok) toast('plan.json chưa đổi từ lúc gửi Orchestrator.'); }),
          B('Huỷ, chạy tiếp như cũ', () => { P.hold = null; run(p); }))],
      check: () => [h('h3', {}, h('span', { class: 'spinner' }), ' Đang kiểm tra design có đổi không'), h('div', { class: 'who', text: `Haiku · low — trước ${phaseName(P, hd.phase)}` }),
        !running.has(p.id) ? h('div', { class: 'ap-row2' }, B('Bỏ qua kiểm tra, chạy tiếp', () => { P.hold = null; (P.checkedPhases = P.checkedPhases || []).push(+hd.phase); run(p); }, 'primary')) : null],
      merge: () => [h('h3', {}, '🔀 Chưa áp được thay đổi từ worktree'), h('div', { class: 'who', text: `${tn} — task khác đã sửa cùng chỗ ở thư mục chính` }),
        (hd.files || []).length ? h('div', { class: 'ap-df' }, hd.files.slice(0, 12).map((f) => h('div', { class: 'c', text: '~ ' + f }))) : null,
        hd.text ? h('pre', { class: 'ap-pre', text: hd.text }) : null,
        t && t.wt ? h('div', { class: 'note', text: `Worktree: ${t.wt.root} (branch ${t.wt.branch}). Thư mục chính chưa bị đụng gì.` }) : null,
        h('div', { class: 'ap-row2' },
          t && t.wt ? B('Thử áp lại', () => finishTask(p, t), 'primary') : null,
          t && t.sid && t.wt ? B('Nhờ task tự gộp', async () => {
            const c = await A().convFor(t.sid);
            if (!c) return toast('Không mở được session của task', true);
            await SC()._h.waitIdle(c);
            c.send(mergeMsg(t, hd.files), '🔀 Nhờ tự gộp thay đổi');
            toast('Đã nhờ task tự gộp — xong thì bấm "Đã gộp xong"');
          }) : null,
          t && t.wt ? B('Đã gộp xong — coi như xong', () => { t.wt.merged = true; api.apWt('remove', t.wt).catch(() => {}); finishTask(p, t); }) : null,
          openT)],
      blocked: () => [h('h3', {}, '⏸ Paused'), h('div', { class: 'who', text: p.run.note || 'Một số task cần bạn xem (đánh dấu ? hoặc ✕ trong danh sách).' }), h('div', { class: 'ap-row2' }, B('Chạy tiếp', resume, 'primary'))],
    };
    box.append(...(K[hd.kind] || K.blocked)().filter(Boolean));
    return box;
  }

  // ----- Arbiter: đang xem / đề xuất chờ duyệt
  function arbNowBox(p) {
    const P = p.proj, n = P.arbNow, q = P.arbQ || [], t = n && taskBy(p, n.task);
    return h('div', { class: 'ap-alert arb' }, h('h3', {}, h('span', { class: 'spinner' }), ` ⚖ Arbiter đang xem ${n ? `#${taskNo(P, n.task)} ${t ? t.title : ''}` : '…'}`),
      h('div', { class: 'who', text: (n ? `Task ${EVN[n.kind] || n.kind}. Các task khác vẫn chạy.` : '') + (q.length ? ` Đang chờ xem: ${q.map((x) => '#' + taskNo(P, x.task)).join(', ')}.` : '') }),
      n && n.sid ? h('div', { class: 'ap-row2' }, h('button', { class: 'btn sm', text: 'Mở session Arbiter', onclick: () => openSess(n.sid) })) : null);
  }
  function arbAskBox(p, q) {
    const P = p.proj, t = taskBy(p, q.task);
    return h('div', { class: 'ap-alert arb' }, h('h3', {}, `⚖ Arbiter đề xuất cho #${taskNo(P, q.task)}${t ? ' ' + t.title : ''}`), h('blockquote', { text: q.cause || '(không ghi nguyên nhân)' }),
      (q.acts || []).length ? h('div', { class: 'ap-df' }, q.acts.map((a) => h('div', { class: 'c', text: C.actText(a) }))) : h('div', { class: 'note', text: 'Không có hành động đề xuất — mở session task để xem.' }),
      h('div', { class: 'ap-row2' }, (q.acts || []).length ? h('button', { class: 'btn sm primary', text: 'Áp dụng', onclick: () => arbApply(p, q) }) : null, h('button', { class: 'btn sm', text: (q.acts || []).length ? 'Bỏ qua' : 'Đã xem', onclick: () => arbDrop(p, q) }),
        t && t.sid ? h('button', { class: 'btn sm', text: 'Mở session task', onclick: () => openSess(t.sid) }) : null, q.sid ? h('button', { class: 'btn sm', text: 'Mở session Arbiter', onclick: () => openSess(q.sid) }) : null));
  }
  // chạy lại từ đầu do bạn bấm: xoá mọi dấu vết can thiệp cũ
  function resetT(p, t) { settled(p, t); Object.assign(t, { st: 'wait', sid: '', arbN: 0, arbAt: 0, gaveUp: false, kicks: 0, replans: 0, mergeTry: false, restart: null }); }
  function dropPending(p) { const P = p.proj; P.pending = null; log(p, 'Bỏ Revision'); if (!P.hold || P.hold.kind === 'pending' || P.hold.kind === 'planning') P.hold = { kind: 'blocked' }; save(); render(); }
  async function askDraftFix(p) {
    const P = p.proj, c = await A().convFor(P.plannerSid);
    if (!c) return toast('Không mở được Orchestrator', true);
    c.send(`[Claude GUI · plan.json lỗi] ${join(P.run, 'plan.json')}:\n${P.issues.map((x) => '- ' + x).join('\n')}\nSửa tệp rồi gọi submit_plan với run = ${P.run}. Không làm gì khác.`, '⚠ Nhờ sửa lỗi trong Plan');
    toast('Đã nhờ Orchestrator sửa — xong thì Draft tự cập nhật');
  }

  // ----- cập nhật yêu cầu / design
  function designDialog(p) {
    const P = p.proj;
    const runTs = P.tasks.filter((t) => t.st === 'run'), runT = runTs[0];
    const ta = h('textarea', { class: 'ap-dlg-ta', placeholder: 'Vd: Design màn Shop trên Figma vừa cập nhật, xem lại giúp. (Design có MCP thì chỉ cần một câu — Orchestrator tự lấy bản mới.)' });
    let pol = 'finish';
    const seg = h('div', { class: 'ap-pol' }, [['finish', 'Cho task đang chạy làm xong', 'phần làm dở được đánh giá lại khi sửa Plan'], ['stop', 'Dừng task đang chạy ở điểm an toàn', 'agent ghi Handoff phần đã làm rồi dừng']].map(([k, a, b]) => {
      const l = h('label', { class: k === pol ? 'on' : '', onclick: () => { pol = k; seg.querySelectorAll('label').forEach((x) => x.classList.toggle('on', x === l)); } }, a, h('small', { text: b })); return l; }));
    const atts = [];
    const attBox = h('div', { class: 'ap-atts' });
    const pick = h('button', { class: 'btn sm', onclick: async () => { for (const f of await api.pickFiles({ title: 'Ảnh / tệp design' })) { atts.push(f); attBox.append(h('span', { class: 'chip', text: basename(f) })); } } }, icon('paperclip', 13), 'Đính kèm tệp');
    let m = null;
    const go = async () => {
      const text = ta.value.trim() + (atts.length ? '\nTệp đính kèm:\n' + atts.map((f) => '- ' + f).join('\n') : '');
      if (!text) return toast('Ghi vài chữ về thay đổi');
      m.close();
      P.designReq = { text };
      log(p, 'Người dùng báo yêu cầu / design thay đổi');
      if (running.has(p.id) && p.run.state === 'running') {
        if (pol === 'stop') for (const rt of runTs) { const c = convOf(rt); if (c && c.busy) await c.send(`Dừng lại ngay ở điểm an toàn: yêu cầu / design vừa thay đổi. Ghi Handoff phần đã làm vào ${join(P.run, 'handoff', rt.id + '.md')} (Đạt tiêu chí: một phần) rồi kết thúc turn, không làm tiếp.`, '⏹ Dừng ở điểm an toàn (design thay đổi)'); }
        toast(pol === 'stop' ? 'Đã báo task đang chạy dừng lại — xong sẽ gửi Orchestrator' : 'Task đang chạy làm xong sẽ gửi Orchestrator');
        save(); render();
      } else askPlannerDesign(p);
    };
    m = modal('Cập nhật yêu cầu / design', h('div', { class: 'ap-dlg' },
      h('div', { class: 'note', text: 'Thay đổi được giao cho Orchestrator (model mạnh): so design cũ–mới, cập nhật context.md, đề xuất sửa Plan để bạn duyệt. Không gửi thẳng vào session đang chạy.' }),
      ta, h('div', { class: 'ap-row2' }, pick, attBox),
      runT ? h('div', {}, h('div', { class: 'ap-lb', text: `Task đang chạy: ${runTs.map((x) => `#${P.tasks.indexOf(x) + 1} ${x.title} (${MN[x.model]})`).join(' · ')}` }), seg) : null),
    [h('button', { class: 'btn', text: 'Huỷ', onclick: () => m.close() }), h('button', { class: 'btn primary', text: 'Gửi cho Orchestrator', onclick: go })], { cls: 'm-wide' });
    setTimeout(() => ta.focus(), 50);
  }
  async function feedback(p) {
    const v = await promptDialog('Góp ý cho Claude sửa Plan', '', 'Vd: gộp task 3 vào task 2; task server dùng Opus…');
    if (!v || !v.trim()) return;
    await askPlanner(p, 'Góp ý của người dùng về Plan: ' + v.trim(), '💬 Góp ý Plan: ' + v.trim().slice(0, 100));
  }

  // /autopilot <việc>: một lệnh rõ ràng, Claude nhận đúng cùng một chỉ dẫn mỗi lần — không phải mô tả lại Autopilot là gì.
  // Trả '' = chưa gửi được (đã báo lý do).
  // bảng số liệu cũ cho Orchestrator: chọn model / effort / size theo việc đã xảy ra, không đoán chay
  function learnText() {
    const M = L && learned(), b = M ? L.brief(M) : '';
    return b ? `

Số liệu ${M.n} task đã chạy bằng Autopilot trên máy này (trung vị mỗi task, tiền quy đổi theo giá API; "đạt ngay" = xong không phải làm lại hay gỡ rối). Dùng để chọn effort và ước size cho sát; nhóm dưới 5 task thì chỉ tham khảo. Việc khó, rủi ro cao vẫn giao model mạnh dù bảng cho thấy model rẻ đạt cao, vì các task đó vốn dễ hơn:
${b}` : '';
  }
  function commandText(c, args, tag, hasAtts) {
    if (!args && !hasAtts && !(c && c.started)) { toast('Gõ việc cần làm sau lệnh, vd: /autopilot làm màn Shop theo design Figma…'); return ''; }
    if (c && c.mode === 'plan') { toast('Session đang ở Plan mode nên Claude không ghi được Plan. Đổi sang Accept edits rồi gửi lại.', true); return ''; }
    return `${tag} ${args || '(lập Plan cho việc vừa bàn trong cuộc trò chuyện này)'}

<cg-autopilot>
Người dùng gọi lệnh /autopilot của Claude GUI. Việc của lượt này: LẬP PLAN và nộp cho Autopilot. Không tự làm task nào.
Autopilot là trình chạy nhiều task có sẵn trong Claude GUI (không phải tính năng bạn cần tìm hay tự viết): mỗi task một session Claude mới với model / effort riêng, tự nối Handoff, chạy song song khi Scope không chồng nhau. Người dùng duyệt Plan trong trang Autopilot rồi GUI mới chạy.
1. Gọi skill claude-gui:lap-ke-hoach và làm đúng theo đó. Bỏ bước hỏi "có đưa vào Autopilot không": gõ lệnh này nghĩa là có.
2. Thư mục dự án: ${(c && c.cwd) || '(thư mục hiện tại)'} — đổi nếu việc nằm ở repo khác.
3. Chỉ hỏi lại (AskUserQuestion) khi có chỗ mơ hồ làm đổi cách chia task.
4. Ghi RUN/plan.md, RUN/context.md, RUN/plan.json, rồi gọi công cụ submit_plan (mcp__claude-gui__submit_plan, run = đường dẫn tuyệt đối của RUN). Bị báo lỗi thì sửa và gọi lại. Chỉ nói đã xong khi submit_plan trả về số task đã nhận.
5. Nếu không có công cụ submit_plan thì cứ ghi plan.json, GUI tự nhận sau vài giây.${learnText()}
</cg-autopilot>`;
  }
  // mục "Lập Plan với Autopilot" ở menu ▴ = gõ /autopilot
  function planFromComposer() {
    const inp = document.querySelector('#input');
    inp.value = '/autopilot ' + inp.value.trim().replace(/^\/autopilot\s*/, '');
    inp.dispatchEvent(new Event('input'));
    document.querySelector('#btn-send').click();
  }
  async function skillsDialog() {
    const r = await api.apSkills();
    const body = h('div', { class: 'ap-sk' },
      h('div', { class: 'note', text: r.supported ? `Bộ skill v${r.version || '?'} — nạp cho mọi session mở từ GUI bằng --plugin-dir (không đụng ~/.claude/skills).` : 'Bản Claude CLI đang dùng chưa hỗ trợ --plugin-dir — cập nhật CLI để dùng bộ skill.' }),
      ...(r.skills || []).map((s) => h('details', { class: 'ap-skd' }, h('summary', {}, h('code', { text: s.name }), h('span', { class: 'note', text: ' — ' + s.desc.slice(0, 160) })), h('pre', { class: 'ap-pre', text: s.text }))));
    const m = modal('Bộ skill của Claude GUI', body, [h('button', { class: 'btn', text: 'Đóng', onclick: () => m.close() })], { cls: 'm-wide' });
  }

  // ----- máy đã kết nối xem / điều khiển dự án từ xa (remote.js ⇄ sched.js) -----
  function remoteView(p) {
    const P = p.proj, hd = P.hold;
    const tn = (id) => { const t = P.tasks.find((x) => x.id === id); return t ? `Task ${P.tasks.indexOf(t) + 1} — “${t.title}”` : ''; };
    let pend = null;
    if (P.pending) {
      const d = diffTasks(P.tasks, P.pending.tasks);
      pend = { draft: !!(P.pending.draft && !P.approved), change: P.pending.change || '', lines: [...d.add.map((x) => '+ ' + x.title), ...d.chg.map(({ t: x, keys }) => `~ #${taskNo(P, x.id)} ${x.title} (${keys.join(', ')})`), ...d.del.map((x) => `− #${taskNo(P, x.id)} ${x.title}`)] };
    }
    return {
      goal: P.goal || '', dir: P.dir || '', approved: !!P.approved, plannerSid: P.plannerSid || '', status: status(p), checking: !!(hd && hd.kind === 'check' && running.has(p.id)),
      hold: hd ? { kind: hd.kind, who: hd.task ? tn(hd.task) : '', reason: hd.reason || hd.why || '', proposal: hd.proposal || '', acc: hd.acc || '', text: String(hd.text || '').slice(0, 1500), items: hd.items || [], answered: hd.answered || 0, task: hd.task || '', sid: (hd.task && (P.tasks.find((x) => x.id === hd.task) || {}).sid) || '' } : null,
      pending: pend, arb: C.ARB[C.arbOf(P)][0], arbNow: P.arbNow ? { who: tn(P.arbNow.task), why: EVN[P.arbNow.kind] || P.arbNow.kind } : null,
      arbAsk: (P.arbAsk || []).map((q) => ({ id: q.id, who: tn(q.task), cause: q.cause || '', acts: (q.acts || []).map(C.actText) })),
      phases: [...new Set(P.tasks.map((t) => +t.phase || 1))].sort((a, b) => a - b).map((ph) => ({ ph, name: phaseName(P, ph) })),
      tasks: P.tasks.map((t, i) => ({ id: t.id, no: i + 1, title: t.title, st: t.st || 'wait', model: MN[t.model] || t.model, effort: t.effort, phase: +t.phase || 1, sid: t.sid || '', why: t.why || '', ...nhanh(p, t) })),
      ask: (P.pauseAsk || []).length, used: +P.tasks.reduce((s, t) => s + (t.cost || 0), 0).toFixed(2), eta: conLai(p), rv: dauPlan(p),
    };
  }
  // vài số nhỏ cho màn danh sách của điện thoại (gửi mỗi giây nên chỉ kèm khi có)
  function nhanh(p, t) {
    const o = {}, g = (t.segs || [])[(t.segs || []).length - 1], c = t.st === 'run' ? convOf(t) : null, ms = ranMs(t);
    if (g && !g.b && t.st === 'run') { o.since = g.a; o.ms = ms - (Date.now() - g.a); } else if (ms) o.ms = ms;
    if (c && c.busy) o.act = String(CHK.has(p.id + ':' + t.id) ? 'Đang build / test' : c.activity || 'Đang suy nghĩ').slice(0, 120);
    if (t.cost) o.cost = +t.cost.toFixed(2); if (t.cp) o.cp = 1; if ((t.pauseBy || []).length) o.giu = 1; if (t.left && !isDone(t)) o.left = 1;
    if (t.st === 'run' && C.isLong(t.size, ms)) o.slow = 1;
    return o;
  }
  // tiền và thời gian còn lại, đoán theo số liệu cũ; nhớ kết quả vì chỉ đổi khi danh sách task đổi
  const NHO = new Map();
  function conLai(p) {
    const P = p.proj, rest = P.tasks.filter((t) => !isDone(t)), k = rest.map((t) => t.id + t.st + t.model + t.effort + t.size + (t.par ? 1 : 0)).join('|') + '|' + (P.maxPar || 1), cu = NHO.get(p.id); if (cu && cu.k === k && Date.now() - cu.t < 300e3) return cu.v;
    let v = null; try { const M = L && rest.length ? learned() : null; if (M && M.n >= 5) { const T = L.total(M, rest), cap = new Map(rest.map((t) => [t, new Set(partners(P, t))])), phut = new Map(rest.map((t) => [t, (L.estimate(M, t) || {}).minMean || 0])); if (T) v = { cost: +T.cost.toFixed(2), lo: +T.lo.toFixed(2), hi: +T.hi.toFixed(2), min: Math.round(L.wall(rest, (t) => phut.get(t), (a, b) => cap.get(a).has(b), +P.maxPar || 1)), n: M.n }; } } catch {}
    if (NHO.size > 80) NHO.clear(); NHO.set(p.id, { k, v, t: Date.now() }); return v;
  }
  // dấu của Plan: đổi khác thì điện thoại đang mở Plan đó mới tải lại phần chi tiết
  function dauPlan(p) { const P = p.proj, lg = P.log || [], bd = P.board || [], s = [lg.length, (lg[lg.length - 1] || {}).t, bd.length, (bd[bd.length - 1] || {}).t, P.maxPar, C.arbOf(P), p.trig.type, P.limitReduce, (P.arbs || []).length, (P.pauseAsk || []).length, P.tasks.map((t) => [t.id, t.st, t.model, t.effort, t.size, t.phase, t.cp, t.cont, t.par, t.deps, t.title, t.acc, (t.prompt || '').length, (t.pauseBy || []).length, (t.inbox || []).length, t.advNo, (t.touches || []).length])]; let x = 5381; for (const ch of JSON.stringify(s)) x = ((x * 33) ^ ch.charCodeAt(0)) >>> 0; return x.toString(36); }
  // mọi thứ của một Plan cho màn chi tiết trên điện thoại (tải khi mở, không nằm trong ảnh chụp mỗi giây)
  function remoteDetail(p) {
    const P = p.proj, cat = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; }, M = (() => { try { return L && learned(); } catch { return null; } })(), song = P.tasks.filter((t) => t.st !== 'skip');
    const c = cost(song), o = song.reduce((s, t) => s + W.opus * EW.high * (t.size || 2), 0);
    return {
      ok: true, id: p.id, name: p.name, goal: P.goal || '', dir: P.dir || '', rv: dauPlan(p), maxPar: +P.maxPar || 1, unlim: UNLIM, arb: C.arbOf(P), arbs: Object.entries(C.ARB).map(([k, [a, b]]) => ({ k, n: a, d: b })), limitReduce: P.limitReduce !== false, useCheck: P.useCheck !== false, overlap: P.overlap || 'serial',
      trig: { type: p.trig.type, text: p.trig.type === 'now' ? '' : SC()._h.trigText(p) }, mode: A().autoBypassOn() ? 'Bypass permissions' : (MODES.find((m) => m.v === P.mode) || {}).label || P.mode || '', save: o ? Math.max(0, Math.round((1 - c / o) * 100)) : 0, by: MODELS.map(([m, n]) => ({ m: n, k: song.filter((t) => t.model === m).length })).filter((x) => x.k),
      models: MODELS.map(([v, n]) => ({ v, n })), efforts: EFFORTS.map((e) => ({ v: e.v, n: e.label })), rep: (P.rep || []).length, check: P.lastCheck ? { t: P.lastCheck.at, n: P.lastCheck.items.length } : null,
      tasks: P.tasks.map((t) => {
        const e = M && !isDone(t) ? L.estimate(M, t) : null, a = M && M.n >= 5 ? adviceOf(M, t) : null;
        return { id: t.id, prompt: cat(t.prompt, 24000), acc: cat(t.acc, 3000), m: t.model, e: t.effort, size: t.size || 2, deps: t.deps || [], touches: (t.touches || []).slice(0, 20), par: !!t.par, cp: !!t.cp, cont: !!t.cont, edit: t.st !== 'run' && !isDone(t), segs: (t.segs || []).slice(-40).map((g) => [g.a, g.b || 0, g.k === 'pause' ? 1 : 0]), cung: partners(P, t).map((x) => x.id), trung: t.par && P.overlap !== 'worktree' ? P.tasks.filter((x) => x !== t && x.st !== 'skip' && canPair(P, t, x) && touchOverlap(t, x)).map((x) => x.id) : [],
          giu: (t.pauseBy || []).map((x) => ({ by: x.by === 'user' ? 'bạn' : x.by, r: cat(x.reason, 300) })), hop: (t.inbox || []).length, left: isDone(t) ? '' : cat(t.left, 400), acc2: t.acc2 || '', bay: INF.has(p.id + ':' + t.id), chk: cat((CHK.get(p.id + ':' + t.id) || {}).cmd, 200), arb: arbiting(p, t.id), wt: t.wt && !t.wt.merged ? t.wt.branch || '1' : '',
          est: e ? { cost: +e.cost.toFixed(2), lo: +e.lo.toFixed(2), hi: +e.hi.toFixed(2), min: Math.round(e.min || 0), n: e.n } : null, adv: a ? { to: a.model ? MN[a.model] : CG.effortLabel(a.effort), k: a.kind, save: +(a.save || 0).toFixed(2), x: cat(a.text, 400) } : null };
      }),
      pauseAsk: (P.pauseAsk || []).map((q, i) => ({ i, by: q.by, task: q.task, r: cat(q.reason, 600) })), arbLog: (P.arbs || []).slice(-8).reverse().map((x) => ({ task: x.task, cause: cat(x.cause, 400), acts: (x.acts || []).slice(0, 8).map((y) => cat(y, 200)), sid: x.sid || '' })),
      board: (P.board || []).slice(-60).map((x) => ({ t: x.t, f: x.from, to: x.to, k: x.kind || '', x: cat(x.text, 1200) })), log: (P.log || []).slice(-150).map((x) => ({ t: x.t, x: cat(x.text, 400) })),
    };
  }
  // vài tệp của Plan đọc được từ điện thoại; điện thoại chỉ gửi tên loại và mã task, đường dẫn do máy này ghép
  async function remoteText(p, k, id) {
    const P = p.proj, t = id && P.tasks.find((x) => x.id === id), f = { handoff: t && join(P.run, 'handoff', t.id + '.md'), plan: join(P.run, 'plan.md'), context: join(P.run, 'context.md'), arbiter: join(P.run, 'arbiter.md'), board: join(P.run, 'board.md') }[k];
    if (!f) return { ok: false, error: 'Không có tệp này' }; const r = await readText(f); if (!r) return { ok: false, error: k === 'handoff' ? 'Task này chưa ghi Handoff.' : 'Chưa có tệp này.' };
    return { ok: true, name: basename(f), text: String(r.text || '').slice(0, 300000) };
  }
  // act: run · stop · approve · apply · applyRun · dropPending · resume · taskRetry · taskSkip · taskDone · taskCont · askPlanner · skipCheck · recheck · designAccept · designAnalyze
  async function remoteAct(p, act, arg) {
    const P = p.proj, hd = P.hold || {}, t = arg && arg.task ? P.tasks.find((x) => x.id === arg.task) : hd.task ? P.tasks.find((x) => x.id === hd.task) : null;
    const resume = () => { byUser(p); P.hold = null; run(p); };
    switch (act) {
      case 'run': resume(); break;
      case 'stop': stop(p); break;
      case 'approve': await approve(p, true); break;
      case 'apply': applyPending(p); break;
      case 'applyRun': applyPending(p); run(p); break;
      case 'dropPending': if (P.pending && P.pending.draft && !P.approved) { P.pending = null; save(); render(); } else dropPending(p); break;
      case 'arbApply': case 'arbDrop': { const q = (P.arbAsk || []).find((x) => arg && x.id === arg.id); if (!q) return { ok: false, error: 'Đề xuất không còn' }; if (act === 'arbApply') await arbApply(p, q); else arbDrop(p, q); break; }
      case 'arbCall': if (!t) return { ok: false, error: 'Không thấy task' }; callArb(p, t, hd.task === t.id ? hd : t.hd || { kind: 'manual' }, { force: true }); break;
      case 'resume': resume(); break;
      case 'taskRetry': if (!t) return { ok: false, error: 'Không thấy task' }; resetT(p, t); if (arg && arg.only) { save(); render(); } else resume(); break;
      case 'taskSkip': if (!t) return { ok: false, error: 'Không thấy task' }; settled(p, t); t.st = 'skip'; if (arg && arg.only) { save(); render(); } else resume(); break;
      case 'taskDone': if (!t) return { ok: false, error: 'Không thấy task' }; await finishTask(p, t); break;
      case 'taskCont': if (!t) return { ok: false, error: 'Không thấy task' }; settled(p, t); t.st = 'pause'; resume(); break;
      case 'askPlanner': if (hd.kind === 'replan') await askPlanner(p, replanText(p, hd), `🔁 Task ${hd.task} xin replan`); else if (hd.kind === 'acc') await askPlanner(p, `Task ${hd.task} chưa đạt tiêu chí (${hd.acc}). Xem Handoff ${join(P.run, 'handoff', hd.task + '.md')} rồi sửa Plan cho phù hợp.`, `⚠ Task ${hd.task} chưa đạt tiêu chí`); else return { ok: false, error: 'Không có yêu cầu replan' }; break;
      case 'skipCheck': P.hold = null; (P.checkedPhases = P.checkedPhases || []).push(+hd.phase); run(p); break;
      case 'recheck': { const ok = await recheckPlan(p, A().convs().find((x) => x.sid === P.plannerSid && !x.rs)); return { ok: true, changed: !!ok }; }
      case 'designAccept': await acceptDesign(p); resume(); break;
      // ----- từ màn chi tiết trên điện thoại
      case 'taskPause': if (!t || isDone(t)) return { ok: false, error: 'Task này đã xong' }; { const chay = INF.has(p.id + ':' + t.id), m = await applyPause(p, t, 'user', chay ? 'Người dùng tạm dừng' : 'Người dùng tạm giữ', false); return { ok: true, msg: chay ? m : 'Đã giữ lại, task chỉ chạy khi bạn cho chạy tiếp' }; }
      case 'taskGo': if (!t) return { ok: false, error: 'Không thấy task' }; releasePause(p, t, '*', ''); break;
      case 'taskMsg': { const v = String((arg && arg.text) || '').trim(); if (!t || !v) return { ok: false, error: 'Chưa có nội dung' }; if (isDone(t)) return { ok: false, error: 'Task này đã xong, không nhận tin nữa' }; boardAdd(p, { from: 'user', to: t.id, kind: 'msg', text: v }); return { ok: true, msg: await deliver(p, t, `📨 [Người dùng nhắn] ${v}`, 'user') }; }
      case 'taskEdit': {
        if (!t) return { ok: false, error: 'Không thấy task' }; if (t.st === 'run' || isDone(t)) return { ok: false, error: 'Task đang chạy hoặc đã xong, không sửa được' }; const s = (arg && arg.set) || {}, doi = [];
        if (typeof s.title === 'string' && s.title.trim()) { t.title = s.title.trim().slice(0, 200); doi.push('tên'); } if (typeof s.prompt === 'string') { t.prompt = s.prompt.slice(0, 60000); doi.push('prompt'); } if (typeof s.acc === 'string') { t.acc = s.acc.slice(0, 4000); doi.push('Acceptance'); }
        if (s.m && MN[s.m]) { t.model = s.m; doi.push('model'); } if (s.e && EFFORTS.some((x) => x.v === s.e)) { t.effort = s.e; doi.push('effort'); } if (+s.size >= 1 && +s.size <= 5) { t.size = Math.round(+s.size); doi.push('độ lớn'); }
        for (const [k, n] of [['cp', 'Checkpoint'], ['par', 'Parallel'], ['cont', 'nối session']]) if (typeof s[k] === 'boolean') { t[k] = s[k]; doi.push(n); }
        if (Array.isArray(s.deps)) { const ok = s.deps.filter((d) => d !== t.id && P.tasks.some((x) => x.id === d) && !dependsOn(P, P.tasks.find((x) => x.id === d), t)); t.deps = [...new Set(ok)]; doi.push('thứ tự'); }
        if (doi.length) log(p, `Task ${taskNo(P, t.id)}: sửa ${doi.join(', ')} (từ điện thoại)`); save(); render(); kick(p); break;
      }
      case 'taskAdd': { const s = (arg && arg.set) || {}, ten = String(s.title || '').trim(); if (!ten || !String(s.prompt || '').trim()) return { ok: false, error: 'Cần tên task và việc phải làm' }; const ph = P.tasks.some((x) => (+x.phase || 1) === +s.phase) ? +s.phase : Math.max(1, ...P.tasks.map((x) => +x.phase || 1)); const n = { id: 't' + Date.now().toString(36).slice(-5), phase: ph, title: ten.slice(0, 200), prompt: String(s.prompt).slice(0, 60000), acc: String(s.acc || '').slice(0, 4000), model: okModel(s.m), effort: okEff(s.e), size: Math.max(1, Math.min(5, Math.round(+s.size) || 2)), why: 'Thêm từ điện thoại', deps: [], cp: !!s.cp, cont: false, st: 'wait', sid: '' }; P.tasks.push(n); log(p, `Thêm task ${P.tasks.length}: ${n.title}`); save(); render(); kick(p); return { ok: true, id: n.id }; }
      case 'taskDel': if (!t || t.st !== 'wait') return { ok: false, error: 'Chỉ xoá được task chưa chạy' }; P.tasks.splice(P.tasks.indexOf(t), 1); for (const x of P.tasks) x.deps = x.deps.filter((d) => d !== t.id); log(p, `Xoá task: ${t.title}`); save(); render(); break;
      case 'advTake': case 'advSkip': { const M = learned(), ds = (t ? [t] : P.tasks).map((x) => [x, M && adviceOf(M, x)]).filter((x) => x[1]); if (!ds.length) return { ok: false, error: 'Gợi ý không còn' }; for (const [x, a] of ds) act === 'advTake' ? applyAdvice(p, x, a) : (x.advNo = advKey(x)); save(); render(); break; }
      case 'pauseYes': case 'pauseNo': {
        const q = (P.pauseAsk || []).find((x) => arg && x.task === arg.task && x.by === arg.id); if (!q) return { ok: false, error: 'Yêu cầu này đã được trả lời' }; const by = taskBy(p, q.by), tt = taskBy(p, q.task); P.pauseAsk = P.pauseAsk.filter((x) => x !== q); save(); render();
        if (act === 'pauseNo') { if (by) deliver(p, by, `❌ [Người dùng không đồng ý tạm dừng ${q.task}] Phối hợp bằng post_note thay vì tạm dừng.`, 'user'); } else if (tt && !isDone(tt)) { const m = await applyPause(p, tt, q.by, q.reason, false); if (by) deliver(p, by, `✅ [Người dùng đồng ý tạm dừng ${q.task}] ${m} Gọi read_board để chắc ${q.task} đã dừng trước khi sửa phần dùng chung; sửa xong thì resume_task.`, 'user'); }
        break;
      }
      case 'setPar': { const n = Math.round(+(arg && arg.v)); if (!(n >= 1 && n <= UNLIM)) return { ok: false, error: 'Số task không đúng' }; P.maxPar = n; log(p, `Số task chạy cùng lúc → ${n >= UNLIM ? 'không giới hạn' : n}`); save(); render(); kick(p); break; }
      case 'setArb': { const k = String((arg && arg.v) || ''); if (!C.ARB[k]) return { ok: false, error: 'Không rõ mức Arbiter' }; P.arb = k; P.arbSet = true; delete P.policy; log(p, 'Arbiter mode → ' + C.ARB[k][0]); save(); render(); break; }
      case 'setTrig': { const k = String((arg && arg.v) || ''); if (!['now', 'reset5'].includes(k)) return { ok: false, error: 'Không rõ lúc chạy' }; p.trig.type = k; p.armedAt = Date.now(); p.run.firedAt = 0; save(); render(); break; }
      case 'setLimit': P.limitReduce = !!(arg && arg.v); save(); render(); kick(p); break;
      case 'feedback': { const v = String((arg && arg.text) || '').trim(); if (!v) return { ok: false, error: 'Chưa có nội dung' }; await askPlanner(p, 'Góp ý của người dùng về Plan: ' + v, '💬 Góp ý Plan: ' + v.slice(0, 100)); return { ok: true, msg: 'Đã gửi góp ý, Claude đang sửa Plan' }; }
      case 'designAnalyze': P.designReq = { text: 'Phát hiện tự động trước ' + phaseName(P, hd.phase), items: hd.items }; await askPlannerDesign(p); break;
      default: return { ok: false, error: 'Không rõ thao tác' };
    }
    return { ok: true };
  }
  CG.autopilot = { progress: () => C.progress(plans()), onToolResult, onToolDone, onTurnEnd, submitPlan, arbDecide, commandText, recheckPlan, run, stop, status, renderFlow, planFromComposer, skillsDialog, remoteView, remoteDetail, remoteText, remoteAct, xs, _intake: intake, _tick: tick20, _scan: scan, _callArb: callArb, _doAct: doAct, _feed: feed, _finishTask: finishTask, _hold: hold, _designCheck: designCheck, _applyPending: applyPending, _pickNext: pickNext, _partners: partners };
})();
