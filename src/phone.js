'use strict';
// Điện thoại (phía cửa sổ chính): gom danh sách việc / Plan / giới hạn cho trang web điện thoại, làm hộ thao tác bấm từ điện thoại
// đúng như khi bấm ở đây, và trang Cài đặt › Điện thoại. Máy chủ + khoá thiết bị nằm ở phone-main.js.
(() => {
  const api = window.api;
  const CG = window.CG;
  const { h, svg, icon, toast, basename, permTitle, suggestionLabel, confirmDialog, MODES, EFFORTS } = CG;
  const S = () => CG.S;
  const A = () => CG.app;
  const cut = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };
  const AP_TAG = '[Claude GUI · /autopilot]';

  // =====================================================================
  // Ảnh chụp gửi sang điện thoại
  // =====================================================================
  // thẻ đang chờ người dùng: xin quyền / câu hỏi / duyệt Plan (Plan mode)
  function askOf(c, id, card) {
    const r = card.raw && card.raw.request; if (!r) return null;
    const inp = r.input || {}, name = r.tool_name;
    if (name === 'AskUserQuestion') return { id, k: 'q', at: card.at, qs: (inp.questions || []).map((q) => ({ q: cut(q.question, 600), h: cut(q.header, 40), m: !!q.multiSelect, o: (q.options || []).map((o) => ({ l: cut(o.label, 200), d: cut(o.description, 400) })) })) };
    if (name === 'ExitPlanMode') return { id, k: 'plan', at: card.at, md: cut(inp.plan, 30000) };
    const why = typeof r.decision_reason === 'string' ? r.decision_reason : r.decision_reason && r.decision_reason.reason;
    const o = { id, k: 'perm', at: card.at, tool: name, title: permTitle(name, inp, c.cwd), desc: cut(inp.description || '', 300), why: cut(why || '', 300) };
    // chỉ công cụ quen mới hiện dạng gọn; công cụ khác hiện nguyên mọi tham số. Dài quá thì báo rõ còn bao nhiêu chữ chưa hiện.
    let hid = 0; const full = (s) => { s = String(s == null ? '' : s); if (s.length > 12000) { hid += s.length - 12000; s = s.slice(0, 12000); } return s; };
    if (/^(Bash|PowerShell)$/.test(name) && typeof inp.command === 'string') { o.code = full(inp.command); if (inp.dangerouslyDisableSandbox) o.warn = 'Lệnh này xin chạy ngoài sandbox.'; } else if (name === 'Edit' && typeof inp.old_string === 'string') { o.file = inp.file_path; o.old = full(inp.old_string); o.neu = full(inp.new_string); if (inp.replace_all) o.warn = 'Thay ở mọi chỗ giống vậy trong tệp.'; } else if (name === 'Write' && typeof inp.content === 'string') { o.file = inp.file_path; o.neu = full(inp.content); } else o.code = full(JSON.stringify(inp, null, 2));
    if (hid) o.hid = hid;
    const sg = r.permission_suggestions || [];
    if (sg.length) o.always = suggestionLabel(sg);
    return o;
  }
  // ---- model, effort, quyền ----
  const modesOk = () => { const st = S().settings || {}; return MODES.filter((m) => !m.danger || st.allowBypass); };
  const eff = (m, e) => e || A().defaultEffort(m);
  // danh sách cho điện thoại chọn
  function options() {
    const st = S().settings || {}, md = A().models().slice(0, 24).map((m) => ({ v: m.value, n: m.value === 'default' ? 'Mặc định' : cut(m.displayName || m.value, 40), d: cut(m.value === 'default' ? `Theo cài đặt trên máy tính: ${A().modelLabel('default')}` : String(m.description || '').replace(/^.*?·\s*/, ''), 110), e: (A().modelInfo(m.value) || {}).supportedEffortLevels || (S().info && (S().info.models || []).length ? [] : null), old: /^claude-/.test(m.value) ? 1 : 0 }));
    return { models: md, modes: modesOk().map((m) => ({ v: m.v, n: m.label, d: m.desc, x: m.danger ? 1 : 0 })), efforts: EFFORTS.map((e) => e.v), m: st.model || 'default', e: eff(st.model || 'default', st.effort) };
  }
  const prefOf = (it, c) => { const st = S().settings || {}, pf = c || A().sessPrefOf(it.id) || {}, m = pf.model || st.model || 'default', x = c ? A().ctxPct(c) : 0; return { m, mn: cut(A().modelLabel(m), 40), e: eff(m, pf.effort || (c ? '' : st.effort)), q: modeNow(c, it.cwd), ...(x ? { cx: Math.round(x * 100) } : {}) }; };
  const modeNow = (c, dir) => { const m = c ? c.mode : A().modeFor(dir); return m === 'bypassPermissions' && !(S().settings || {}).allowBypass ? 'default' : m; };
  // giao diện đang dùng ở máy này, để điện thoại "Giống máy tính": kiểu, biến thể màu, bảng màu của theme, nền
  function look() {
    const st = S().settings || {}, sk = st.skin || {}, K = window.CGSkinList, T = window.CGTheme, D = CG.decor, o = {}; if (!K || !T || !D) return o;
    const id = D.resolveTheme(st.theme || 'system'), x = T.get(id), c = D.cfg(), cur = CG.skin && CG.skin.on && CG.skin.on() ? CG.skin.cur : null;
    if (cur) { o.id = cur.id; o.v = cur.v; if (o.v === 'theme') o.b = cur.b; if (sk.hieu != null) o.h = sk.hieu; }
    else if (x) { o.pal = T.pal(x); o.dark = x.dark ? 1 : 0; } else if (/^(light|dark)$/.test(id)) o.sd = id; else if (CG.skin && CG.skin.palTheme) { const p = CG.skin.palTheme(); if (p) { o.pal = p; o.dark = K.lum(p.bg) < .18 ? 1 : 0; } }
    if (x) o.ten = x.name; if (/^#[0-9a-f]{6}$/i.test(c.accent || '') && !cur) o.acc = c.accent;
    const sc = CG.themes && CG.themes.scene ? CG.themes.scene() : null; if (sc && sc.live) o.nen = { k: 'song', id: sc.live }; else if (sc && !sc.mod) o.nen = { k: 'canh', id: sc.id }; else if (!sc && c.bg && c.bg.path && c.bg.kind !== 'video' && !(CG.themes && CG.themes.hidesWall())) { let r = 7; for (const ch of c.bg.path) r = ((r * 31) ^ ch.charCodeAt(0)) >>> 0; const f = c.bg.focal || {}; o.nen = { k: 'anh', id: r.toString(36), x: Math.round((+f.x || .5) * 100), y: Math.round((+f.y || .5) * 100) }; }
    if (!o.id && x && x.op) o.op = x.op; return o;
  }
  const fresh = new Set(); // session trống mở từ điện thoại, chưa có tin nào
  const waitAsk = (hd) => hd && !['planning', 'check'].includes(hd.kind);
  function home() {
    const st = S().settings || {}, sched = CG.sched && CG.sched.sidMap ? CG.sched.sidMap() : {};
    const its = A().sessionItems(true), top = its.slice(0, 60), ids = new Set(top.map((x) => x.id));
    for (const it of its.slice(60)) if (it.conv && (it.conv.working || it.conv.perms.size) && !ids.has(it.id)) top.push(it);
    for (const c of A().convs()) if (fresh.has(c.sid)) { if (c.count) fresh.delete(c.sid); else if (!ids.has(c.sid)) top.unshift({ id: c.sid, title: c.title || 'Session mới', cwd: c.cwd, mtime: c.lastActive, conv: c, blank: 1 }); }
    const sess = top.map((it) => {
      const c = it.conv, m = sched[it.id], o = { id: it.id, ti: cut((m && m.label) || it.title || 'Session mới', 140), dir: it.cwd || '', mt: it.mtime || 0, ...prefOf(it, c) };
      if (it.blank) o.nw = 1;
      if (m) { o.plan = m.plan; o.pid = m.pid; }
      if (c) {
        if (c.busy) { o.st = c.perms.size ? 'wait' : 'run'; o.since = c.turnStart || 0; o.act = cut(c.activity || 'Đang suy nghĩ', 120); } else if (c.working) { o.st = 'bg'; o.act = 'Việc nền đang chạy'; }
        if (c.perms.size) o.asks = [...c.perms.entries()].map(([id, card]) => askOf(c, id, card)).filter(Boolean);
        const pv = CG.pv && CG.pv.co ? CG.pv.co(c.key) : 0; if (pv) o.pv = pv;
        if (c.lastEnd && !c.busy) { o.end = c.lastEnd.t; if (c.lastEnd.kind === 'error') o.err = 1; }
      }
      return o;
    });
    let plans = [];
    try {
      const r = CG.sched ? CG.sched.remoteSnapshot() : null;
      if (r && r.ok) plans = r.plans.slice(0, 40).map((p) => { const P = p.proj; return { ...p, need: !!(p.missed || (P && (!P.approved || P.pending || (P.arbAsk || []).length || (waitAsk(P.hold) && p.state !== 'running') || P.ask))) }; });
    } catch {}
    const dirs = [], sd = new Set();
    for (const d of [st.lastDir, ...its.map((x) => x.cwd)]) { const k = String(d || '').toLowerCase().replace(/[\\/]+$/, ''); if (!k || sd.has(k) || /[\\/]\.claude-gui[\\/]|[\\/]worktrees?[\\/]/i.test(d)) continue; sd.add(k); dirs.push({ p: d, n: basename(d) }); if (dirs.length >= 14) break; }
    return { ok: true, host: st.lanName || String((INFO.tailscale && INFO.tailscale.dns) || '').split('.')[0] || INFO.host || '', perm: st.phPerm !== false, look: (() => { try { return look(); } catch { return {}; } })(), opt: options(), sess, plans, dirs, dir: st.lastDir || (dirs[0] && dirs[0].p) || '',
      lim: ((A().planLimits && A().planLimits()) || []).map((l) => ({ g: l.group, l: l.label, p: Math.round(l.pct), r: l.reset ? new Date(l.reset).getTime() : 0 })) };
  }

  // =====================================================================
  // Thao tác bấm từ điện thoại
  // =====================================================================
  const convNow = (sid) => A().convs().find((c) => c.sid === sid && !c.rs);
  const known = (sid) => A().sessionItems(true).some((x) => x.id === sid);
  function payload(d) {
    const imgs = (Array.isArray(d.imgs) ? d.imgs : []).slice(0, 4).filter((x) => x && /^image\/(jpeg|png|webp|gif)$/.test(x.t) && /^[A-Za-z0-9+/=]+$/.test(x.d || ''));
    let text = String(d.text || '').slice(0, 100000).trim();
    // tệp gửi từ điện thoại đã nằm trên máy này (đường dẫn do máy chủ điền, điện thoại không tự ghi được)
    const files = (Array.isArray(d.files) ? d.files : []).filter((x) => typeof x === 'string').slice(0, 10); if (files.length) text = (text ? text + '\n\n' : '') + 'Tệp đính kèm:\n' + files.map((f) => '- ' + f).join('\n');
    return { text, imgs, blocks: imgs.map((x) => ({ type: 'image', source: { type: 'base64', media_type: x.t, data: x.d } })), urls: imgs.map((x) => `data:${x.t};base64,${x.d}`) };
  }
  async function sendTo(c, d) {
    const p = payload(d);
    if (!p.text && !p.imgs.length) return { ok: false, error: 'Chưa có nội dung' };
    let txt = p.text, show = p.text;
    const ap = CG.autopilot && (S().settings || {}).guiSkills !== false && /^\/autopilot(?:\s+([\s\S]*))?$/.exec(txt);
    if (ap) { txt = CG.autopilot.commandText(c, (ap[1] || '').trim(), AP_TAG, p.imgs.length > 0); if (!txt) return { ok: false, error: 'Gõ việc cần làm sau /autopilot' }; }
    c._rsTag = `📱 gửi từ ${d.from}`; c._rsVia = d.dev || '';
    try { await c.send(p.blocks.length ? [...p.blocks, ...(txt ? [{ type: 'text', text: txt }] : [])] : txt, show, p.urls); } finally { c._rsTag = ''; c._rsVia = ''; }
    return { ok: true, sid: c.sid };
  }
  // lựa chọn từ điện thoại: chỉ nhận giá trị có trong danh sách của máy này
  function pref(d, c) {
    const o = {};
    if (d.model != null) { const m = A().models().find((x) => x.value === d.model); if (!m) return { error: 'Máy tính không có model này' }; o.model = m.value; }
    if (d.effort != null) { const sp = (A().modelInfo(o.model || (c && c.model) || 'default') || {}).supportedEffortLevels; if (!EFFORTS.some((e) => e.v === d.effort)) return { error: 'Không rõ mức Effort' }; if (!sp || sp.includes(d.effort)) o.effort = d.effort; }
    if (d.mode != null) { if (!modesOk().some((m) => m.v === d.mode)) return { error: 'Quyền này chưa được bật trên máy tính' }; if ((S().settings || {}).phPerm === false && !['default', 'plan'].includes(d.mode)) return { error: 'Máy tính đang đặt: chỉ nới quyền tại máy tính.' }; o.mode = d.mode; }
    return o;
  }
  const PLAN_ACT = new Set(['toggle', 'run', 'stop', 'missedRun', 'missedSkip', 'approve', 'apply', 'applyRun', 'dropPending', 'resume', 'taskRetry', 'taskSkip', 'taskDone', 'taskCont', 'askPlanner', 'skipCheck', 'recheck', 'designAccept', 'designAnalyze', 'arbApply', 'arbDrop', 'arbCall', 'taskPause', 'taskGo', 'taskMsg', 'taskEdit', 'taskAdd', 'taskDel', 'advTake', 'advSkip', 'pauseYes', 'pauseNo', 'setPar', 'setArb', 'setTrig', 'setLimit', 'feedback']);
  // chỉ chuyển những trường đã biết, đúng kiểu; giá trị nào hợp lệ thì autopilot.js kiểm tiếp
  function planArg(a) {
    const o = {}; if (!a || typeof a !== 'object') return o; for (const k of ['task', 'id']) if (typeof a[k] === 'string') o[k] = a[k].slice(0, 60); if (a.only) o.only = true; if (typeof a.text === 'string') o.text = a.text.slice(0, 20000); if (['string', 'number', 'boolean'].includes(typeof a.v)) o.v = typeof a.v === 'string' ? a.v.slice(0, 40) : a.v;
    if (a.set && typeof a.set === 'object') { const s = (o.set = {}); for (const k of ['title', 'prompt', 'acc', 'm', 'e']) if (typeof a.set[k] === 'string') s[k] = a.set[k].slice(0, 60000); for (const k of ['size', 'phase']) if (typeof a.set[k] === 'number') s[k] = a.set[k]; for (const k of ['cp', 'par', 'cont']) if (typeof a.set[k] === 'boolean') s[k] = a.set[k]; if (Array.isArray(a.set.deps)) s.deps = a.set.deps.filter((x) => typeof x === 'string').slice(0, 200); }
    return o;
  }
  async function onReq(d) {
    const op = d.op;
    if (op === 'cmds') return { ok: true, cmds: A().allCommands().filter((c) => !c.local || c.name === 'autopilot').slice(0, 400).map((c) => ({ n: c.name, d: cut(c.description || '', 140), a: cut(c.argumentHint || '', 60) })) };
    if (op === 'home') { if (!A() || !CG.sched) return { ok: false, error: 'Claude GUI đang mở, chờ vài giây' }; return home(); }
    if (op === 'chat') {
      const it = A().sessionItems(true).find((x) => x.id === d.sid), c = convNow(d.sid);
      if (!it && !c) return { ok: false, error: 'Không còn session này trên máy tính' };
      return { ok: true, sid: d.sid, title: (c && c.title) || (it && it.title) || 'Session mới', dir: (c && c.cwd) || (it && it.cwd) || '', busy: !!(c && c.busy), ...prefOf(it || { id: d.sid, cwd: c.cwd }, c) };
    }
    // tìm: tên việc (mọi session) rồi tới nội dung chat; chỉ trả session đang có trong danh sách của máy này
    if (op === 'find') {
      const all = A().sessionItems(true), by = new Map(all.map((x) => [x.id, x])), q = String(d.q || '').toLowerCase().trim(), row = (it) => ({ id: it.id, ti: cut(it.title || 'Session', 140), dir: it.cwd || '', mt: it.mtime || 0 });
      const a = q ? all.filter((x) => (x.title || '').toLowerCase().includes(q) || basename(x.cwd || '').toLowerCase().includes(q)).slice(0, 40).map(row) : [], got = new Set(a.map((x) => x.id));
      return { ok: true, a, b: (d.hits || []).filter((g) => by.has(g.sid) && !got.has(g.sid)).map((g) => ({ ...row(by.get(g.sid)), hit: g.hit, n: g.n })) };
    }
    if (op === 'new') {
      const okDir = home().dirs.find((x) => x.p === d.dir);
      if (!okDir) return { ok: false, error: 'Thư mục này không có trong danh sách của máy tính' };
      const pf = pref(d); if (pf.error) return { ok: false, error: pf.error };
      const p = payload(d), empty = !p.text && !p.imgs.length;
      // để trống: mở sẵn session, nhắn sau. Đã có session trống ở thư mục đó thì dùng lại, không tạo thêm.
      const c = (empty && A().convs().find((x) => fresh.has(x.sid) && !x.count && x.cwd === okDir.p)) || (await A().createConv({ cwd: okDir.p }));
      A().applyPref(c, pf); A().setModeOf(c, pf.mode || modeNow(null, okDir.p)); // session trống dùng lại: không giữ quyền đã chọn lần trước
      if (empty) { fresh.add(c.sid); c.lastActive = Date.now(); return { ok: true, sid: c.sid }; }
      const r = await sendTo(c, d);
      if (r.ok) A().renderSidebar();
      return r;
    }
    if (op === 'rename') {
      const t = String(d.title || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!t) return { ok: false, error: 'Chưa có tên' };
      if (!convNow(d.sid) && !known(d.sid)) return { ok: false, error: 'Không còn session này trên máy tính' };
      return (await A().renameTo(d.sid, t)) ? { ok: true } : { ok: false, error: 'Không đổi tên được session này' };
    }
    if (op === 'plan') {
      if (!PLAN_ACT.has(d.act)) return { ok: false, error: 'Không rõ thao tác' };
      const v = await CG.sched.remoteAct({ id: String(d.id || ''), act: d.act, arg: planArg(d.arg), from: d.from });
      if (v.ok) toast(`📱 ${d.from} vừa điều khiển Plan`);
      return v;
    }
    if (op === 'planView') return CG.sched.remotePlan({ id: String(d.id || ''), k: d.k ? String(d.k) : '', task: String(d.task || '') });
    let c = convNow(d.sid);
    if (op === 'pvKey') return { ok: true, key: c && CG.pv && CG.pv.co(c.key) ? c.key : '' };
    // hỏi nhanh, tóm tắt: bản rẽ nhánh chỉ đọc, session chính không bị thêm gì
    if (op === 'btw' || op === 'brief') {
      const X = op === 'btw' ? CG.btw && CG.btw.xa : CG.brief && CG.brief.xa; if (!X) return { ok: false, error: 'Máy tính chưa có tính năng này' };
      if (d.act === 'get') return { ok: true, ...X.xem(d.sid) }; if (d.act === 'bo') { X.bo(d.sid); return { ok: true }; }
      if (!c) { if (!known(d.sid)) return { ok: false, error: 'Không còn session này trên máy tính' }; c = await A().convFor(d.sid); } if (!c) return { ok: false, error: 'Không mở được session này' };
      if (op === 'btw') return X.hoi(c, d.q, d.model); if (d.act === 'viet') return X.viet(c);
      if (d.act === 'mo') { const st = S().settings || {}, m = c.mode && c.mode !== 'plan' && !(st.phPerm === false && c.mode !== 'default') ? c.mode : 'default', r = await X.mo(c, d.text, d.viec, m); if (r.ok) A().renderSidebar(); return r; }
      return { ok: false, error: 'Không rõ thao tác' };
    }
    if (op === 'send' || op === 'pref') {
      if (!c) { if (!known(d.sid)) return { ok: false, error: 'Không còn session này trên máy tính' }; c = await A().convFor(d.sid); }
      if (!c) return { ok: false, error: 'Không mở được session này' };
      if (c.child) return { ok: false, error: 'Đây là session con, chỉ xem được' };
      if (op === 'pref') { const pf = pref(d, c); if (pf.error) return { ok: false, error: pf.error }; A().applyPref(c, pf); if (pf.mode && pf.mode !== c.mode) { A().setModeOf(c, pf.mode); if (c.count) c.addNote(`Quyền đổi sang ${MODES.find((m) => m.v === pf.mode).label} từ ${d.from}.`); } return { ok: true, m: c.model, mn: A().modelLabel(c.model), e: eff(c.model, c.effort), q: c.mode }; }
      return sendTo(c, d);
    }
    if (!c) return { ok: false, error: 'Session đang không chạy' };
    if (op === 'stop') { c.interrupt(); c.addNote(`Dừng từ ${d.from}.`); return { ok: true }; }
    if (op === 'perm') return perm(c, d);
    return { ok: false, error: 'Không rõ yêu cầu' };
  }
  // điện thoại chỉ gửi lựa chọn; nội dung cho phép luôn lấy từ thẻ thật ở máy này (điện thoại không sửa được lệnh)
  function perm(c, d) {
    const card = c.perms.get(d.id); if (!card || !card.raw) return { ok: false, error: 'Việc này đã được trả lời rồi' };
    const r = card.raw.request, inp = r.input || {}, by = ` (từ ${d.from})`, msg = String(d.msg || '').trim().slice(0, 4000);
    const done = (resp, label, ok) => { c.respond(d.id, resp); c.finishPerm(d.id, card, label + by, ok); return { ok: true }; };
    if (r.tool_name === 'AskUserQuestion') {
      if (d.act === 'deny') return done({ behavior: 'deny', message: 'Người dùng không muốn trả lời câu hỏi này.', interrupt: false }, 'Bỏ qua câu hỏi', false);
      const answers = {}; (inp.questions || []).forEach((q, i) => { answers[q.question] = String((d.answers || [])[i] || '').slice(0, 4000); });
      if (!Object.values(answers).some(Boolean)) return { ok: false, error: 'Chọn hoặc gõ câu trả lời trước' };
      return done({ behavior: 'allow', updatedInput: { ...inp, answers } }, 'Đã trả lời: ' + Object.values(answers).filter(Boolean).join(' · '), true);
    }
    if (r.tool_name === 'ExitPlanMode') {
      if (d.act === 'allow' || d.act === 'ask') {
        const mode = d.act === 'allow' ? 'acceptEdits' : 'default'; c.mode = mode; if (c === S().active) A().updateComposer();
        return done({ behavior: 'allow', updatedInput: inp, updatedPermissions: [{ type: 'setMode', mode, destination: 'session' }] }, d.act === 'allow' ? 'Đã duyệt Plan, tự động sửa tệp' : 'Đã duyệt Plan', true);
      }
      return done(msg ? { behavior: 'deny', message: 'Người dùng muốn chỉnh Plan: ' + msg, interrupt: false } : { behavior: 'deny', message: 'Người dùng muốn tiếp tục lập Plan.', interrupt: true }, msg ? `Góp ý Plan: “${msg}”` : 'Chưa duyệt Plan', false);
    }
    const sg = r.permission_suggestions || [];
    if (d.act === 'always' && sg.length) { const sm = sg.find((x) => x.type === 'setMode'); if (sm) { c.mode = sm.mode; if (c === S().active) A().updateComposer(); } return done({ behavior: 'allow', updatedInput: inp, updatedPermissions: sg }, 'Đã cho phép (luôn)', true); }
    if (d.act === 'allow') return done({ behavior: 'allow', updatedInput: inp }, 'Đã cho phép', true);
    if (d.act !== 'deny') return { ok: false, error: 'Không rõ lựa chọn' };
    return done(msg ? { behavior: 'deny', message: 'Người dùng từ chối thao tác này và yêu cầu: ' + msg, interrupt: false } : { behavior: 'deny', message: 'Người dùng đã từ chối thao tác này.', interrupt: true }, msg ? `Đã từ chối: “${msg}”` : 'Đã từ chối', false);
  }

  // đẩy ảnh chụp mới khi có điện thoại đang mở trang
  let INFO = {}, nLive = 0, last = '', names = [];
  setInterval(() => { if (!nLive || !A() || !CG.sched) return; try { const v = home(); delete v.ok; const s = JSON.stringify(v); if (s !== last) { last = s; api.phHome(v); } } catch (e) { console.error('phone', e); } }, 1000);
  if (api.onPh) api.onPh((kind, d) => {
    if (kind === 'count') { nLive = d.n; names = d.names || []; last = ''; const b = document.getElementById('btn-phone'); if (b) b.classList.toggle('on', nLive > 0); }
    if (kind === 'paired') { toast(`📱 ${d.name} đã kết nối. Từ giờ mở trang đó là dùng được.`); if (pageRedraw) pageRedraw(); }
    if (kind === 'left') toast(`📱 ${d.name} vừa tự ngắt kết nối.`);
    if ((kind === 'state' || kind === 'left' || kind === 'count') && pageRedraw) pageRedraw();
  });
  if (api.phInfo) api.phInfo().then((x) => { INFO = x || {}; }).catch(() => {});

  // =====================================================================
  // Cài đặt › Điện thoại
  // =====================================================================
  let pageRedraw = null, tick = 0;
  const ago = (t) => { if (!t) return 'chưa mở lần nào'; const m = Math.round((Date.now() - t) / 60e3); return m < 2 ? 'vừa xong' : m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`; };
  function settingsPage(el, { group, row, toggle, set }) {
    const box = h('div', { class: 'ph-page' }); el.append(box);
    let seq = 0;
    const draw = async () => {
      if (!box.isConnected && seq) { pageRedraw = null; clearInterval(tick); return; }
      const me = ++seq, I = await api.phInfo().catch(() => null); if (me !== seq || !I) return;
      INFO = I; const ts = I.tailscale || {}, s = S().settings, on = I.want;
      const host = I.lan && !ts.ip ? (I.lans || [])[0] : ts.ip, url = host ? `http://${host}:${I.port}` : '';
      box.innerHTML = '';
      const turn = async (v) => { await set({ phOn: v }); await api.phApply(); setTimeout(draw, 350); };
      box.append(h('div', { class: 'ph-hero' + (on ? ' on' : '') },
        h('div', { class: 'ph-mock', html: MOCK }),
        h('div', { class: 'ph-hero-t' }, h('h2', { text: 'Claude GUI trên điện thoại' }),
          h('p', { text: 'Xem Claude đang làm gì, duyệt quyền, trả lời câu hỏi, giao việc mới và điều khiển Plan khi không ngồi ở máy. Mở bằng trình duyệt của điện thoại, không phải cài app nào của Claude GUI.' }),
          h('div', { class: 'ph-hero-a' }, on ? h('span', { class: 'ph-state' + (I.error ? ' bad' : I.on ? ' ok' : ''), text: I.error ? 'Lỗi: ' + I.error : I.on ? (I.devs.some((d) => d.live) ? 'Đang có điện thoại mở trang' : 'Đang bật') : 'Đang bật lên…' }) : h('button', { class: 'btn primary', text: 'Bật và kết nối điện thoại', onclick: () => turn(true) }),
            h('button', { class: 'btn', text: 'Hướng dẫn có hình', onclick: () => guide() }), on ? h('button', { class: 'btn', text: 'Tắt', onclick: () => turn(false) }) : null))));
      if (on) {
        const mob = (ts.peers || []).filter((p) => /ios|android/i.test(p.os || ''));
        const step = (n, ok, title, ...kids) => h('div', { class: 'ph-step' + (ok ? ' ok' : '') }, h('span', { class: 'ph-n', html: ok ? svg('check', 14) : String(n) }), h('div', { class: 'ph-sb' }, h('b', { text: title }), ...kids));
        const qrBox = h('div', { class: 'ph-qr' });
        const paint = (c) => {
          qrBox.innerHTML = '';
          if (!url) return qrBox.append(h('div', { class: 'note', text: 'Chưa có địa chỉ để tạo mã. Làm xong bước 1 đã.' }));
          if (!c || c.exp < Date.now()) return qrBox.append(h('button', { class: 'btn primary', text: I.devs.length ? 'Thêm điện thoại' : 'Hiện mã kết nối', onclick: async () => { const v = await api.phCode(); INFO.code = v; paint(v); } }), h('div', { class: 'note', text: 'Mỗi mã dùng cho một điện thoại, hết hạn sau 5 phút.' }));
          const left = h('span', {}); const upd = () => { const x = Math.max(0, Math.round((c.exp - Date.now()) / 1000)); left.textContent = x ? `Hết hạn sau ${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}` : ''; if (!x) paint(null); };
          clearInterval(tick); tick = setInterval(() => { if (!qrBox.isConnected) return clearInterval(tick); upd(); }, 1000); upd();
          qrBox.append(h('div', { class: 'ph-qrimg', html: window.CGQR.svg(`${url}/#p=${c.code}`, 208) }),
            h('div', { class: 'ph-qrt' }, h('span', { text: 'Mở máy ảnh của điện thoại, hướng vào hình này rồi bấm vào đường dẫn hiện ra.' }),
              h('span', { class: 'note', text: 'Không quét được thì mở trình duyệt trên điện thoại, gõ địa chỉ:' }), h('code', { class: 'ph-url', text: url }), h('span', { class: 'note', text: 'rồi nhập mã:' }), h('div', { class: 'ph-code', text: c.code.slice(0, 4) + ' ' + c.code.slice(4) }),
              h('span', { class: 'note' }, left)));
        };
        box.append(h('div', { class: 'st-group' }, h('div', { class: 'st-group-title', text: 'Kết nối' }), h('div', { class: 'st-card ph-steps' },
          step(1, ts.running && mob.length > 0, 'Cho điện thoại vào cùng mạng với máy này',
            ts.running ? (mob.length ? h('p', { text: 'Đã thấy ' + mob.slice(0, 3).map((p) => p.host).join(', ') + (mob.some((p) => p.online) ? '.' : ', nhưng Tailscale trên điện thoại đang tắt.') }) : h('p', {}, 'Cài app ', h('b', { text: 'Tailscale' }), ' từ App Store hoặc Google Play, đăng nhập đúng tài khoản ', h('b', { text: ts.user || 'đang dùng trên máy này' }), ' rồi bật lên. Dùng được cả khi ở ngoài với 4G.'))
              : h('p', {}, ts.installed ? 'Tailscale trên máy này đang tắt. Bật lên để dùng được khi ra ngoài.' : 'Máy này chưa có Tailscale (miễn phí, giúp điện thoại nối về máy từ bất cứ đâu, đường truyền được mã hoá). ', h('a', { href: '#', class: 'link-btn', text: 'Cách cài', onclick: (e) => { e.preventDefault(); CG.openSettings('remote'); } })),
            h('label', { class: 'ph-lan' }, (() => { const x = h('input', { type: 'checkbox', checked: I.lan }); x.onchange = async () => { if (x.checked && !(await confirmDialog('Cho dùng qua Wi-Fi nội bộ?', 'Điện thoại cùng Wi-Fi vào được mà không cần Tailscale. Đường truyền này không mã hoá: chỉ bật ở mạng nhà hoặc văn phòng bạn tin, đừng bật khi dùng Wi-Fi công cộng.', 'Bật'))) { x.checked = false; return; } await set({ phLan: x.checked }); await api.phApply(); setTimeout(draw, 400); }; return x; })(), h('span', { text: 'Không dùng Tailscale, chỉ nối qua Wi-Fi nội bộ' }))),
          step(2, I.devs.length > 0, 'Quét mã để kết nối', qrBox),
          step(3, false, 'Đưa ra màn hình chính cho tiện', h('p', { text: 'iPhone: trong Safari hoặc Chrome, bấm nút Chia sẻ rồi chọn "Thêm vào MH chính" (Chrome cần iOS 16.4 trở lên). Android: bấm ⋮ trong Chrome rồi chọn "Thêm vào màn hình chính". Nếu biểu tượng mới hỏi mã, quay lại bước 2 lấy mã khác rồi nhập.' })))));
        paint(I.code);
        box.append(group('Điện thoại đã kết nối', I.devs.length ? null : 'Chưa có điện thoại nào.',
          ...I.devs.sort((a, b) => b.last - a.last).map((d) => row(d.name, `${d.live ? 'Đang mở' : 'Mở lần cuối ' + ago(d.last)} · kết nối ngày ${new Date(d.t).toLocaleDateString('vi-VN')}`, h('button', { class: 'btn sm danger-text', text: 'Gỡ', onclick: async () => { if (!(await confirmDialog(`Gỡ ${d.name}?`, 'Điện thoại này mất quyền vào ngay lập tức. Muốn dùng lại thì quét mã mới.', 'Gỡ'))) return; await api.phRemove(d.id); draw(); } })))));
        box.append(group('Quyền', null, row('Cho duyệt quyền từ điện thoại', 'Tắt thì điện thoại chỉ xem được yêu cầu, còn cho phép, trả lời câu hỏi và duyệt Plan phải ngồi ở máy tính.', toggle(s.phPerm !== false, (v) => set({ phPerm: v })))));
        box.append(h('p', { class: 'note ph-foot', text: 'Ai cầm điện thoại đã kết nối là ra lệnh được cho Claude trên máy này, nên hãy đặt khoá màn hình và gỡ ngay nếu mất máy. Trang không gửi được thông báo khi điện thoại khoá màn hình. Claude GUI phải đang mở trên máy tính.' }));
      }
    };
    pageRedraw = draw; draw();
  }
  function guide() { CG.closeSettings(); if (CG.viewer) CG.viewer.openUrl(INFO.guide || ''); }
  // hình minh hoạ nhỏ, theo màu chủ đề
  const MOCK = '<svg viewBox="0 0 96 176" width="96" height="176" aria-hidden="true"><rect x="2" y="2" width="92" height="172" rx="16" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="2"/><rect x="34" y="8" width="28" height="5" rx="2.5" fill="var(--border-strong)"/><rect x="11" y="24" width="42" height="7" rx="3.5" fill="var(--text)" opacity=".75"/><rect x="10" y="40" width="76" height="46" rx="8" fill="var(--accent-soft)" stroke="var(--accent)"/><rect x="17" y="48" width="48" height="5" rx="2.5" fill="var(--text)" opacity=".6"/><rect x="17" y="58" width="60" height="4" rx="2" fill="var(--muted)" opacity=".5"/><rect x="17" y="69" width="32" height="11" rx="5.5" fill="var(--accent)"/><rect x="53" y="69" width="26" height="11" rx="5.5" fill="none" stroke="var(--border-strong)"/><g fill="var(--muted)"><rect x="11" y="97" width="50" height="5" rx="2.5" opacity=".6"/><rect x="11" y="106" width="34" height="4" rx="2" opacity=".35"/><rect x="11" y="119" width="58" height="5" rx="2.5" opacity=".6"/><rect x="11" y="128" width="28" height="4" rx="2" opacity=".35"/></g><path d="M2 146h92" stroke="var(--border)"/><circle cx="22" cy="159" r="5" fill="var(--accent)"/><circle cx="48" cy="159" r="5" fill="var(--border-strong)"/><circle cx="74" cy="159" r="5" fill="var(--border-strong)"/></svg>';
  CG.phone = { onReq, settingsPage, _home: home, _ask: askOf, live: () => names };
})();
