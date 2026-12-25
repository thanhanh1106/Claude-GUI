'use strict';
// Autopilot — phần logic thuần (không DOM, không IPC): kiểm tra plan.json, khớp Scope với tệp, đọc kết quả build / test,
// bộ canh task bị tắc, luật Arbiter mode. Dùng chung cho giao diện (window.APCore), tiến trình chính (check-main.js) và test.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.APCore = make();
})(typeof self !== 'undefined' ? self : this, () => {
  // ---------- Scope (touches) ↔ đường dẫn ----------
  const slash = (p) => String(p || '').replace(/\\/g, '/').trim();
  const reCache = new Map();
  // glob → biểu thức khớp ở ranh giới thư mục, chỗ nào trong đường dẫn cũng được (lỗi build in đường dẫn tuyệt đối,
  // tương đối, hoặc của cây build riêng). Không có ký tự đại diện = đúng tệp đó hoặc mọi thứ dưới thư mục đó.
  function globRe(g) {
    g = slash(g).replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase();
    if (reCache.has(g)) return reCache.get(g);
    let out = '';
    for (let i = 0; i < g.length; i++) {
      const c = g[i];
      if (c === '*') {
        if (g[i + 1] === '*') { i++; if (g[i + 1] === '/') { i++; out += '(?:.*/)?'; } else out += '.*'; } else out += '[^/]*';
      } else if (c === '?') out += '[^/]';
      else if (c === '{') { const e = g.indexOf('}', i); if (e < 0) out += '\\{'; else { out += '(?:' + g.slice(i + 1, e).split(',').map((x) => x.replace(/[.+^$()|[\]\\{}?*]/g, '\\$&')).join('|') + ')'; i = e; } } else out += c.replace(/[.+^$()|[\]\\{}]/g, '\\$&');
    }
    const re = g && !/^\*+$/.test(g) ? new RegExp('(?:^|/)' + out + '(?:/|$)') : null;
    reCache.set(g, re);
    return re;
  }
  // Scope rỗng hoặc '**' = không khoanh được vùng → không coi là chủ của tệp nào
  const owns = (t, file) => { const f = slash(file).toLowerCase(); return (t.touches || []).some((g) => { const re = globRe(g); return !!re && re.test(f); }); };

  // ---------- plan.json ----------
  // lỗi JSON kèm dòng, để Orchestrator sửa được ngay
  // (câu lỗi của V8 không phải lúc nào cũng có vị trí → tự dò)
  function jsonBadAt(s) {
    let i = 0;
    const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    const str = () => { if (s[i] !== '"') throw i; for (i++; i < s.length; i++) { if (s[i] === '\\') i++; else if (s[i] === '"') { i++; return; } else if (s[i] < ' ') throw i; } throw i; };
    const val = () => {
      ws();
      const c = s[i];
      if (c === '"') str();
      else if (c === '{' || c === '[') {
        const end = c === '{' ? '}' : ']';
        i++; ws();
        if (s[i] === end) { i++; return; }
        for (;;) { ws(); if (c === '{') { str(); ws(); if (s[i] !== ':') throw i; i++; } val(); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === end) { i++; return; } throw i; }
      } else { const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(s.slice(i, i + 40)); if (!m) throw i; i += m[0].length; }
    };
    try { val(); ws(); return i < s.length ? i : -1; } catch (p) { return typeof p === 'number' ? p : -1; }
  }
  function jsonError(text, e) {
    const s = String(text), at = jsonBadAt(s), line = at >= 0 ? s.slice(0, at).split('\n').length : 0;
    const src = line ? (s.split('\n')[line - 1] || '').trim().slice(0, 160) : '';
    return `JSON sai${line ? ` ở dòng ${line}` : ''}: ${e.message.slice(0, 160)}${src ? `\n  ${src}` : ''}`;
  }
  function checkPlan(j) {
    const errors = [], warns = [];
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { errors: ['Gốc của plan.json phải là một object.'], warns };
    const ts = Array.isArray(j.tasks) ? j.tasks : [];
    if (!ts.length) return { errors: ['"tasks" trống — cần ít nhất một task.'], warns };
    const by = new Map();
    ts.forEach((t, i) => {
      const id = String((t && t.id) || '');
      if (!t || typeof t !== 'object') { errors.push(`tasks[${i}] không phải object.`); return; }
      if (!id) errors.push(`tasks[${i}] ("${String(t.title || '').slice(0, 40)}") thiếu "id".`);
      else if (by.has(id)) errors.push(`id "${id}" bị trùng.`);
      by.set(id, t);
      if (!String(t.title || t.name || '').trim()) errors.push(`${id || 'tasks[' + i + ']'}: thiếu "title".`);
      if (!String(t.prompt || '').trim() && t.status !== 'done') errors.push(`${id || 'tasks[' + i + ']'}: thiếu "prompt".`);
    });
    const ph = (t) => +t.phase || 1;
    for (const [id, t] of by) for (const d of Array.isArray(t.deps) ? t.deps.map(String) : []) {
      if (!by.has(d)) errors.push(`${id}: deps có "${d}" nhưng không có task nào id đó.`);
      else if (ph(by.get(d)) > ph(t)) errors.push(`${id} (phase ${ph(t)}) phụ thuộc ${d} ở phase ${ph(by.get(d))} chạy sau nó → sẽ kẹt. Dời phase cho đúng.`);
    }
    // vòng phụ thuộc
    const st = new Map();
    const walk = (id, trail) => {
      if (st.get(id) === 2) return null;
      if (st.get(id) === 1) return [...trail.slice(trail.indexOf(id)), id];
      st.set(id, 1);
      for (const d of ((by.get(id) || {}).deps || []).map(String)) if (by.has(d)) { const c = walk(d, [...trail, id]); if (c) return c; }
      st.set(id, 2);
      return null;
    };
    for (const id of by.keys()) { const c = walk(id, []); if (c) { errors.push('Vòng phụ thuộc: ' + c.join(' → ')); break; } }
    const par = ts.filter((t) => t && t.parallel === true);
    for (const t of par) if (!(Array.isArray(t.touches) ? t.touches : t.touches ? [t.touches] : []).length) warns.push(`${t.id}: "parallel": true nhưng không khai "touches" → vẫn chạy một mình.`);
    return { errors, warns };
  }

  // ---------- build / test ----------
  const CHECK_RE = [
    /^dotnet(?:\.exe)?\s+(?:build|test|publish|msbuild|vstest|run\s.*test)/i, /^msbuild/i, /^vstest/i,
    /^(?:npm|pnpm|yarn|bun)(?:\.cmd)?\s+(?:run\s+)?(?:-\S+\s+)*(?:test|build|lint|check|typecheck|tsc|ci)\b/i, /^(?:npx|pnpx|bunx)\s+(?:-\S+\s+)*(?:tsc|jest|vitest|playwright|eslint|mocha|cypress)\b/i,
    /^(?:tsc|jest|vitest|mocha|eslint|pytest|phpunit|ctest|tox)\b/i, /^python3?(?:\.exe)?\s+-m\s+(?:pytest|unittest|tox)\b/i, /^py\s+-m\s+(?:pytest|unittest)\b/i,
    /^node(?:\.exe)?\s+--test\b/i, /^go\s+(?:build|test|vet)\b/i, /^cargo\s+(?:build|test|check|clippy|nextest)\b/i,
    /^(?:mvn|mvnw|gradle|gradlew)(?:\.cmd|\.bat)?\b/i, /^make(?:\s|$)/i, /^cmake\s+--build\b/i, /^swift\s+(?:build|test)\b/i, /^deno\s+test\b/i,
    /^node(?:\.exe)?\s+\S*(?:xay|build|test)[\w-]*\.m?js\b/i, /^(?:bash|sh)?\s*\S*(?:chay-test|run-tests?|build)[\w-]*\.sh\b/i,
  ];
  // một lệnh shell có thể gồm nhiều đoạn: chỉ tính đoạn thật sự chạy build / test (không tính "cat test.log")
  function isCheckCmd(cmd) {
    const segs = String(cmd || '').split(/&&|\|\||;|\||\n/);
    return segs.some((s) => {
      s = s.trim().replace(/^\(+\s*/, '').replace(/^(?:(?:export|set|time|timeout\s+\S+|env|&)\s+)+/i, '').replace(/^(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+)+/, '').replace(/^"([^"]+)"/, (_, x) => x.split(/[\\/]/).pop());
      const base = s.replace(/^[^\s]*[\\/](?=[^\s\\/]+(?:\s|$))/, '');
      return CHECK_RE.some((r) => r.test(s) || r.test(base));
    });
  }
  const ERR_RE = [
    /^\s*(?:\d+>)?(.+?)\((\d+),\d+(?:,\d+,\d+)?\)\s*:\s*error\s*([A-Z]+\d+)?\s*:?\s*(.*)$/, // C#, TS, MSVC
    /^\s*\[ERROR\]\s+(.+?):\[(\d+),\d+\]()\s*(.*)$/, // Maven
    /^\s*(\S.*?\.\w+):(\d+):\d+(?::| -)\s*(?:fatal\s+)?error\s*([A-Z]+\d+)?:?\s*(.*)$/i, // gcc, clang, tsc --pretty
    /^\s*(\S+\.go):(\d+):\d+:()\s*(.*)$/, // Go
    /^\s*(\S+\.java):(\d+):\s*error:()\s*(.*)$/, // javac
    /^\s*-->\s*(\S+\.rs):(\d+):\d+()()/, // Rust
    /^(?:FAILED|ERROR)\s+(\S+\.py)(?:::(\S+))?()\s*(.*)$/, // pytest
    /^\s*FAIL\s+(\S+\.(?:[cm]?[jt]sx?))()()()\s*$/, // jest / vitest
  ];
  const TEST_FAIL_RE = [/^\s*Failed\s+([\w.+<>`,()"' -]+?)\s*\[/, /^\s*(?:\[xUnit[^\]]*\]\s+)?(\S+)\s+\[FAIL\]/, /^\s*(?:✕|✖|×)\s+(.+?)(?:\s+\(\d+.*\))?$/, /^--- FAIL:\s+(\S+)/, /^not ok \d+ - (.+)$/, /^test (\S+) \.\.\. FAILED/];
  const BAD_RE = /Build FAILED|\bFailed!|error MSB\d+|npm (?:ERR!|error)|\bFAILURES!|Tests?:\s+\d+ failed|[1-9]\d* failed\b|\berror\[E\d+\]|# fail [1-9]/;
  const norm = (s) => String(s || '').replace(/["'`“”].*?["'`“”]/g, '"…"').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 120);
  function readCheck(text, isError) {
    const errs = new Map(), tests = new Set();
    for (const raw of String(text || '').split(/\r?\n/).slice(-6000)) {
      const l = raw.replace(/\x1b\[[0-9;]*m/g, '');
      if (l.length > 1500) continue;
      for (const r of ERR_RE) {
        const m = r.exec(l);
        if (!m) continue;
        const file = slash(m[1]).replace(/^.*?((?:[a-z]:)?\/)/i, (x, k) => (/^[a-z]:|^\//i.test(slash(m[1])) ? k : x));
        const k = file + '|' + (m[3] || '') + '|' + norm(m[4]);
        if (!errs.has(k) && errs.size < 60) errs.set(k, { file, line: +m[2] || 0, code: m[3] || '', msg: String(m[4] || '').trim().slice(0, 220) });
        break;
      }
      if (tests.size < 60) for (const r of TEST_FAIL_RE) { const m = r.exec(l); if (m) { tests.add(m[1].trim().slice(0, 140)); break; } }
    }
    const errors = [...errs.values()];
    const bad = !!(errors.length || tests.size || isError || BAD_RE.test(text || ''));
    let sig = '';
    if (errors.length) sig = [...new Set(errors.map((e) => e.file.split('/').pop() + ':' + (e.code || norm(e.msg))))].sort().slice(0, 6).join(' · ');
    else if (tests.size) sig = [...tests].sort().slice(0, 6).join(' · ');
    else if (bad) sig = String(text || '').split(/\r?\n/).map((x) => norm(x)).filter(Boolean).slice(-3).join(' · ');
    return { bad, errors, tests: [...tests], sig };
  }
  // lỗi nằm ở tệp của task nào khác (chỉ tính task đang làm dở, và tệp không thuộc Scope của chính mình)
  function blame(files, me, others) {
    const out = new Map();
    for (const f of files) {
      if (owns(me, f)) continue;
      for (const o of others) if (o !== me && o.id !== me.id && owns(o, f)) { if (!out.has(o.id)) out.set(o.id, []); if (!out.get(o.id).includes(f)) out.get(o.id).push(f); }
    }
    return out;
  }

  // ---------- bộ canh ----------
  // Ngưỡng chọn theo dữ liệu thật (154 session task): "2 lượt đỏ vì tệp của task khác" bắt đúng nhóm loop; thời gian chạy lâu
  // thì không đủ tin để tự can thiệp (nhiều task đo tải vốn lâu) → chỉ hạ ngưỡng lỗi lặp.
  const EST = { 1: 6, 2: 10, 3: 20, 4: 35, 5: 55 }; // phút, trung vị theo độ lớn task
  const LIM = { foreign: 2, foreignMore: 2, loop: 4, loopLong: 3, again: 10 * 60e3, idle: 15 * 60e3, kick: 30 * 60e3, long: 2.5 };
  const newWatch = () => ({ foreign: 0, told: 0, after: 0, sig: '', n: 0, reds: 0, last: null });
  const isLong = (size, ms) => ms > (EST[size] || EST[3]) * LIM.long * 60e3;
  // ev: { bad, sig, owners: Map|[ids], files } → null | { kind: 'foreign' | 'conflict' | 'loop', … }
  function watchCheck(w, ev, now, long) {
    if (!ev.bad) { w.foreign = 0; w.after = 0; w.n = 0; w.sig = ''; w.reds = 0; return null; }
    w.reds++;
    const owners = ev.owners instanceof Map ? [...ev.owners.keys()] : ev.owners || [];
    if (owners.length) {
      w.n = 0; w.sig = '';
      w.foreign++;
      w.last = { owners, files: ev.files || [], sig: ev.sig };
      if (w.told) { w.after++; if (w.after >= LIM.foreignMore) { w.after = 0; w.told = 0; w.foreign = 0; return { kind: 'conflict', owners, files: ev.files || [], sig: ev.sig, reds: w.reds }; } return null; }
      if (w.foreign >= LIM.foreign) { w.told = now; w.after = 0; return { kind: 'foreign', owners, files: ev.files || [], sig: ev.sig, reds: w.reds }; }
      return null;
    }
    if (ev.sig && ev.sig === w.sig) w.n++; else { w.sig = ev.sig || ''; w.n = 1; }
    if (w.sig && w.n >= (long ? LIM.loopLong : LIM.loop)) { const n = w.n; w.n = 0; return { kind: 'loop', n, sig: ev.sig, files: ev.files || [], reds: w.reds }; }
    return null;
  }

  // ---------- Arbiter mode ----------
  const ARB = {
    ask: ['Ask', 'Chỉ tìm nguyên nhân và báo — mọi thay đổi chờ bạn'],
    safe: ['Safe', 'Tự tạm dừng và đổi thứ tự task; sửa nội dung hoặc bỏ task thì hỏi bạn'],
    full: ['Full', 'Chạy đêm: tự làm hết, kể cả sửa / bỏ task và xử lý task đạt “một phần”; sáng xem báo cáo'],
  };
  const ARB_MAX = 2, ARB_GAP = 20 * 60e3;
  // bản cũ lưu P.policy: ask | minor | auto
  const arbOf = (P) => (ARB[P.arb] ? P.arb : { ask: 'ask', minor: 'safe', auto: 'full' }[P.policy] || 'safe');
  const ACTS = {
    continue: 'safe', note: 'safe', pause_until: 'safe', sequential: 'safe', // chỉ đổi thứ tự / nhắn tin
    retry: 'full', accept: 'full', rewrite: 'full', skip: 'full', leave: 'ask', replan: 'full',
  };
  const RANK = { ask: 0, safe: 1, full: 2 };
  const allowed = (mode, act) => act === 'leave' || (ACTS[act] && RANK[mode] >= RANK[ACTS[act]]);
  // kiểm tra quyết định của Arbiter; trả { ok: [...], errors: [...] }
  function checkActs(list, tasks) {
    const ok = [], errors = [], has = (id) => tasks.some((t) => t.id === id);
    (Array.isArray(list) ? list : []).slice(0, 12).forEach((a, i) => {
      const w = `actions[${i}]`;
      if (!a || !ACTS[a.do]) return errors.push(`${w}: "do" phải là một trong ${Object.keys(ACTS).join(', ')}.`);
      const x = { do: a.do, note: String(a.note || '').slice(0, 4000) };
      if (a.do === 'sequential') {
        x.tasks = (Array.isArray(a.tasks) ? a.tasks : []).map(String);
        if (x.tasks.length < 2 || x.tasks.some((id) => !has(id))) return errors.push(`${w}: "tasks" cần ≥ 2 id có thật, theo thứ tự chạy.`);
      } else if (a.do !== 'replan') {
        x.task = String(a.task || '');
        if (!has(x.task)) return errors.push(`${w}: không có task "${x.task}".`);
        if (a.do === 'pause_until') { x.until = String(a.until || ''); if (!has(x.until) || x.until === x.task) return errors.push(`${w}: "until" phải là id của task khác.`); }
        if (a.do === 'rewrite') { x.prompt = String(a.prompt || ''); x.acceptance = String(a.acceptance || ''); if (x.prompt.trim().length < 30) return errors.push(`${w}: "prompt" phải là prompt hoàn chỉnh mới của task.`); }
        if (a.do === 'note' && !x.note.trim()) return errors.push(`${w}: thiếu "note".`);
        if (a.do === 'skip') { const t = tasks.find((y) => y.id === x.task); if (t && t.st === 'done') return errors.push(`${w}: ${x.task} đã Done.`); }
      } else if (!x.note.trim()) return errors.push(`${w}: "note" ghi rõ cần sửa Plan thế nào.`);
      ok.push(x);
    });
    if (!ok.length && !errors.length) errors.push('"actions" trống.');
    return { ok, errors };
  }
  function actText(a) {
    const n = a.note ? ` — ${a.note.slice(0, 200)}` : '';
    return {
      continue: `Cho ${a.task} chạy tiếp`, note: `Nhắn ${a.task}`, pause_until: `Tạm dừng ${a.task} tới khi ${a.until} xong`,
      sequential: `Chạy lần lượt: ${(a.tasks || []).join(' → ')}`, retry: `Chạy lại ${a.task} bằng session mới`, accept: `Coi ${a.task} là Done`,
      rewrite: `Viết lại prompt của ${a.task} rồi chạy lại`, skip: `Bỏ qua ${a.task}`, leave: `Để ${a.task} lại cho bạn xem`, replan: 'Nhờ Orchestrator sửa Plan',
    }[a.do] + n;
  }
  // Revision chỉ đổi thứ tự (phase, deps, parallel) — Safe được tự áp
  const orderOnly = (d) => !d.add.length && !d.del.length && d.chg.length > 0 && d.chg.every((c) => c.keys.every((k) => ['deps', 'par', 'phase'].includes(k)));

  // Plan đang chạy (hoặc đang tạm dừng giữa chừng) đã xong bao nhiêu phần, 0..1; không có Plan nào thì null. Nền "Xưởng cơ giáp" lắp giáp theo số này
  function progress(plans) {
    const A = (plans || []).filter((p) => p && p.kind === 'project' && p.proj && p.proj.approved && (p.proj.tasks || []).length && p.run), p = A.find((x) => x.run.state === 'running') || A.find((x) => x.run.state === 'paused' && x.proj.tasks.some((t) => t.st !== 'wait')); if (!p) return null;
    const T = p.proj.tasks; return T.filter((t) => t.st === 'done' || t.st === 'skip').length / T.length;
  }

  return { progress, slash, globRe, owns, jsonError, checkPlan, isCheckCmd, readCheck, blame, newWatch, watchCheck, isLong, EST, LIM, ARB, ARB_MAX, ARB_GAP, arbOf, allowed, checkActs, actText, orderOnly };
});
