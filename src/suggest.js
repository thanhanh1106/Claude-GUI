'use strict';
// Claude gợi ý việc ngoài phạm vi (công cụ suggest_task của MCP nội bộ claude-gui, giống "Start a task that Claude suggests"
// của bản desktop): thẻ trong chat với lý do + bằng chứng → Mở phiên mới (phiên con, có thể trên nhánh git riêng) /
// Làm ở đây / Lưu vào Lịch & hàng đợi để sửa sau. Trạng thái từng việc lưu ở localStorage (cg.suggest), quan hệ cha–con ở cg.spawned.
(() => {
  const api = window.api;
  const CG = window.CG;
  const { h, icon, toast } = CG;
  const S = () => CG.S;
  const A = () => CG.app;
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const ST = load('cg.suggest');
  const KIDS = load('cg.spawned');
  const saveST = () => { try { localStorage.setItem('cg.suggest', JSON.stringify(ST)); } catch {} };
  const saveK = () => { try { localStorage.setItem('cg.spawned', JSON.stringify(KIDS)); } catch {} };
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const keyOf = (c, t) => (c.sid || c.key) + '|' + norm(t.title);
  const SEV = { high: ['hi', 'Nghiêm trọng'], medium: ['md', 'Trung bình'], low: ['lo', 'Nhỏ'] };
  const WHEN = [['now', 'Khi tôi bấm "Chạy ngay" trong Plan'], ['after', 'Sau khi session này xong việc'], ['reset5', 'Khi 5-hour limit hồi'], ['at', 'Vào lúc… (chọn giờ)']];
  const policy = () => S().settings.branchPolicy !== false;
  const isRepo = (c) => !!(c.git && c.git.repo); // thư mục không có git: c.git = { repo: false }, không phải null
  const cards = new Set(); // { el, paint } đang hiện
  const convOf = (sid) => A().convs().find((x) => x.sid === sid);
  const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'task';
  const cleanBranch = (b, t) => (/^[\w.\/-]+$/.test(String(b || '')) ? b : 'fix/' + slug(t.title));

  // ---------- bằng chứng: đoạn code đúng dòng, bấm tên tệp để mở ----------
  function evidence(c, ev) {
    return (Array.isArray(ev) ? ev : []).slice(0, 4).map((e) => {
      const start = Math.max(1, +e.start_line || 1);
      const lines = String(e.code || '').replace(/\s+$/, '').split('\n').slice(0, 12);
      const hl = +e.highlight_line || 0;
      const f = h('div', { class: 'sg-ev-f', text: `${e.file}${hl || start ? ':' + (hl || start) : ''}`, title: 'Mở trong Preview' });
      f.onclick = () => CG.viewer && CG.viewer.openPath(c.cwd, `${e.file}:${hl || start}`, false, null, { rs: c.rs ? c.rs.link : '' });
      return h('div', { class: 'sg-ev' }, f, h('pre', {}, lines.map((l, i) => h('span', { class: start + i === hl ? 'hl' : '' }, h('i', { text: String(start + i) }), l))));
    });
  }

  // ---------- thẻ ----------
  function card(c, inp) {
    const tasks = (inp && Array.isArray(inp.tasks) ? inp.tasks : []).filter((t) => t && t.title);
    const el = h('div', { class: 'sg-card' });
    if (!tasks.length) return el;
    const items = tasks.map((t) => ({ t, key: keyOf(c, t), branch: cleanBranch(t.branch, t) }));
    if (!c._sg) c._sg = [];
    const xb = h('button', { class: 'icon-btn sm sg-x', title: 'Bỏ gợi ý', html: CG.svg('x', 14) });
    const head = h('div', { class: 'sg-head' }, icon('sparkles', 13), h('span', { text: tasks.length > 1 ? `Claude gợi ý ${tasks.length} việc ngoài phạm vi` : 'Claude gợi ý một việc ngoài phạm vi' }), xb);
    el.append(head);
    const foot = tasks.length > 1 ? h('div', { class: 'sg-foot' },
      h('button', { class: 'btn sm sg-q', onclick: () => saveAll() }, icon('clock', 13), 'Lưu tất cả vào Autopilot'),
      h('button', { class: 'btn sm primary', onclick: () => startAll() }, `Mở tất cả (${tasks.length} session song song)`)) : null;
    for (const it of items) {
      it.el = h('div', { class: 'sg-item' + (tasks.length === 1 ? ' exp' : '') });
      el.append(it.el);
      c._sg.push(it);
      build(c, it);
    }
    if (foot) el.append(foot);
    const open = () => items.filter((it) => !ST[it.key]);
    xb.onclick = () => { for (const it of open()) ST[it.key] = { st: 'dismissed', t: Date.now() }; saveST(); paintAll(); };
    async function startAll() { for (const it of open()) await start(c, it, defaults(c, it)); }
    function saveAll() { const n = open().length; for (const it of open()) queue(c, it, { when: 'now', branch: it.branch, base: '', finish: 'commit', model: '', mode: 'acceptEdits' }, true); if (n) toast(`Đã lưu ${n} việc vào Autopilot${policy() ? ', mỗi việc một branch riêng' : ''}.`); }
    function paintAll() {
      for (const it of items) paint(c, it);
      const left = open().length;
      if (foot) foot.classList.toggle('hidden', left < 2);
      xb.classList.toggle('hidden', !left);
      if (rec.strip) rec.strip.classList.toggle('done', !left);
      if (rec.keep) badge(c);
    }
    const rec = { el, paint: paintAll, items, c };
    el._sgRec = rec;
    cards.add(rec);
    el._sgPaint = paintAll;
    paintAll();
    return el;
  }
  const defaults = (c, it) => ({ useBranch: policy() && isRepo(c), branch: it.branch, base: '', model: '', mode: '', report: false });

  function build(c, it) {
    const t = it.t, [sc, sl] = SEV[t.severity] || SEV.medium;
    const row = h('div', { class: 'sg-sum' }, icon('chevronRight', 13, 'sg-chev'),
      h('div', { class: 'sg-sum-t' }, h('div', { class: 'sg-title' }, h('span', { class: 'rv-sev ' + sc, text: sl }), h('span', { text: t.title })), h('div', { class: 'sg-sub', text: t.summary || '' })),
      t.category ? h('span', { class: 'sg-cat', text: t.category }) : null);
    row.onclick = () => { if (!ST[it.key]) it.el.classList.toggle('exp'); };
    const prompt = h('div', { class: 'sg-prompt', text: t.prompt || '' });
    const more = h('button', { class: 'linkish sg-more', text: 'Xem prompt sẽ gửi cho session mới ▾' });
    more.onclick = () => { it.el.classList.toggle('pr'); more.textContent = it.el.classList.contains('pr') ? 'Thu gọn prompt ▴' : 'Xem prompt sẽ gửi cho session mới ▾'; };
    const dl = h('dl', { class: 'sg-why' },
      h('dt', { text: 'Vì sao là vấn đề' }), h('dd', {}, CG.mdEl ? CG.mdEl(t.why || '') : t.why),
      h('dt', { text: 'Bằng chứng' }), h('dd', {}, evidence(c, t.evidence)),
      h('dt', { text: 'Ảnh hưởng' }), h('dd', {}, CG.mdEl ? CG.mdEl(t.impact || '') : t.impact),
      h('dt', { text: 'Vì sao không sửa ở đây' }), h('dd', {}, CG.mdEl ? CG.mdEl(t.why_not_here || '') : t.why_not_here),
      h('dt', { text: 'Hướng sửa' }), h('dd', {}, CG.mdEl ? CG.mdEl(t.fix || '') : t.fix));
    const panels = h('div');
    // cảnh báo nổi thành bong bóng phía trên nút (không chiếm chỗ trong hàng → không đẩy nút chạy khỏi con trỏ)
    const warn = policy() && isRepo(c) ? h('span', { class: 'sg-bub', text: `⚠ Làm ở đây sẽ sửa thẳng trên branch đang làm${c.git.branch ? ' (' + c.git.branch + ')' : ''}, trái quy trình nhóm.` }) : null;
    const bHere = h('span', { class: 'sg-here' }, h('button', { class: 'btn sm', text: 'Làm ở đây', onclick: () => doHere(c, it) }), warn);
    const btns = h('div', { class: 'sg-btns' },
      h('button', { class: 'btn sm', text: 'Tuỳ chọn', onclick: () => panel(c, it, panels, 'opt') }),
      bHere,
      h('button', { class: 'btn sm sg-q', onclick: () => panel(c, it, panels, 'q') }, icon('clock', 13), 'Lưu vào Autopilot'),
      h('button', { class: 'btn sm primary', text: 'Mở session mới', onclick: (e) => { e.currentTarget.disabled = true; start(c, it, it.opt ? it.opt() : defaults(c, it)).then((ok) => { if (!ok) e.target.disabled = false; }); } }));
    it.body = h('div', { class: 'sg-body' }, h('div', {}, h('div', { class: 'sg-in' }, dl, more, prompt, panels, btns)));
    it.state = h('div', { class: 'sg-state hidden' });
    it.el.append(row, it.body, it.state);
  }

  // Tuỳ chọn (trước khi mở phiên mới) / Lưu vào hàng đợi
  async function panel(c, it, box, kind) {
    const was = box.dataset.k;
    box.innerHTML = ''; box.dataset.k = '';
    it.opt = null;
    if (was === kind) return;
    box.dataset.k = kind;
    const sel = (opts, v) => { const s = h('select', {}, opts.map(([a, b]) => h('option', { value: a, text: b }))); s.value = v; return s; };
    const models = [['', 'Theo session này'], ...A().models().filter((m) => m.value !== 'default').map((m) => [m.value, m.displayName || m.value])];
    const modes = [['', 'Theo session này'], ...CG.MODES.filter((m) => m.v !== 'bypassPermissions' || S().settings.allowBypass).map((m) => [m.v, m.label])];
    const repo = isRepo(c);
    const bn = h('input', { type: 'text', class: 'mono', value: it.branch, spellcheck: false });
    const base = h('select', {}, h('option', { value: '', text: 'branch mặc định' }));
    if (repo) api.gitBases(c.cwd).then((r) => { if (!r || !r.ok) return; base.innerHTML = ''; for (const b of r.branches) base.append(h('option', { value: b, text: b + (b === r.def ? ' (mặc định)' : b === r.current ? ' (đang làm)' : '') })); base.value = r.def; }).catch(() => {});
    const g = h('div', { class: 'sg-panel' });
    if (kind === 'opt') {
      const m = sel(models, ''), md = sel(modes, '');
      const useB = h('input', { type: 'checkbox', checked: repo && policy(), disabled: !repo });
      const rep = h('input', { type: 'checkbox' });
      g.append(h('h4', { text: 'Tuỳ chọn khi mở session mới' }),
        h('label', { text: 'Model' }), m, h('label', { text: 'Quyền' }), md,
        h('label', { text: 'Branch git' }), h('div', { class: 'sg-r' }, useB, h('span', { text: 'branch riêng' }), bn, h('span', { text: 'từ' }), base),
        h('span', { class: 'sg-hint', text: repo ? 'Chạy trong worktree riêng (.claude/worktrees/…) nên không đụng tới tệp của session đang làm.' : 'Thư mục này không phải repo git — session mới chạy ngay trong thư mục.' }),
        h('label', { text: 'Báo kết quả về' }), h('div', { class: 'sg-r' }, rep, h('span', { text: 'hiện tóm tắt trong session này khi session con xong' })));
      it.opt = () => ({ useBranch: useB.checked, branch: bn.value.trim(), base: base.value, model: m.value, mode: md.value, report: rep.checked });
    } else {
      const w = sel(WHEN, 'now'), fin = h('input', { type: 'checkbox' }), m = sel([['', 'Theo session này'], ...models.slice(1)], 'sonnet'), md = sel(modes.slice(1), 'acceptEdits');
      const save = h('button', { class: 'btn sm primary', text: 'Lưu vào Autopilot', onclick: () => queue(c, it, { when: w.value, branch: repo ? bn.value.trim() : '', base: base.value, finish: fin.checked ? 'mr' : 'commit', model: m.value, mode: md.value }) });
      g.append(h('h4', {}, icon('clock', 13), ' Lưu vào Autopilot để sửa sau'),
        h('label', { text: 'Khi nào chạy' }), w,
        h('label', { text: 'Branch git' }), repo ? h('div', { class: 'sg-r' }, bn, h('span', { text: 'tạo từ' }), base) : h('span', { class: 'muted', text: 'không phải repo git' }),
        repo ? h('span', { class: 'sg-hint', text: 'Lúc chạy: tạo worktree riêng trên branch này, Claude chỉ sửa và commit ở đó.' }) : '',
        h('label', { text: 'Xong thì' }), h('div', { class: 'sg-r' }, h('span', { text: '✓ commit' }), repo ? fin : null, repo ? h('span', { text: 'push & tạo Merge Request / PR' }) : null),
        h('label', { text: 'Model / quyền' }), h('div', { class: 'sg-r' }, m, md),
        h('div', { class: 'sg-acts' }, h('button', { class: 'btn sm', text: 'Huỷ', onclick: () => panel(c, it, box, kind) }), save));
    }
    box.append(g);
  }

  // ---------- hành động ----------
  const headerFor = (c, t) => `[Việc tách ra từ session "${(c.title || 'session').slice(0, 80)}" — session này không thấy cuộc trò chuyện đó, chỉ có mô tả dưới đây]\n\n`;
  const branchNote = (b, finish) => b ? `\n\n---\nBạn đang ở một git worktree riêng trên branch \`${b}\`. Chỉ sửa trong branch này. Xong việc thì chạy kiểm tra, rồi commit lên branch \`${b}\` với message rõ ràng${finish === 'mr' ? `, sau đó \`git push -u origin ${b}\` (GUI sẽ tự tạo Merge Request / PR)` : ' (không push)'}.` : '';

  async function start(c, it, o) {
    const t = it.t;
    let cwd = c.cwd, branch = '';
    if (o.useBranch && isRepo(c)) {
      if (!/^[\w.\/-]+$/.test(o.branch || '')) { toast('Tên branch không hợp lệ.', true); return false; }
      toast(`Đang tạo branch ${o.branch}…`);
      const w = await api.gitWorktree({ cwd: c.cwd, branch: o.branch, base: o.base }).catch((e) => ({ ok: false, error: e.message }));
      if (!w || !w.ok) { toast('Không tạo được branch riêng: ' + ((w && w.error) || ''), true); return false; }
      cwd = w.path; branch = o.branch;
    }
    const kid = await A().createConv({ cwd, model: o.model || (c.model !== 'default' ? c.model : ''), mode: o.mode || c.mode, effort: c.effort, title: t.title });
    KIDS[kid.sid] = { parent: c.sid, title: t.title, branch, report: !!o.report, t: Date.now(), key: it.key };
    ST[it.key] = { st: 'started', child: kid.sid, branch, t: Date.now() };
    saveK(); saveST(); paintKey(it.key);
    kid.send(headerFor(c, t) + t.prompt + branchNote(branch), `🛠 ${t.title}${branch ? ` · branch ${branch}` : ''}`).catch(() => {});
    A().renderSidebar();
    toast(`Đã mở session con${branch ? ' trên branch ' + branch : ''} — session này vẫn làm tiếp.`);
    return true;
  }
  function doHere(c, it) {
    const t = it.t;
    const text = `Làm luôn việc bạn vừa gợi ý trong session này: **${t.title}**\n\n${t.prompt}`;
    ST[it.key] = { st: 'here', t: Date.now() }; saveST(); paintKey(it.key);
    if (c.busy && CG.sched && CG.sched.queueAfter) CG.sched.queueAfter(c, text, [], { display: 'Làm ở đây: ' + t.title });
    else c.send(text, 'Làm ở đây: ' + t.title).catch(() => {});
  }
  function queue(c, it, o, quiet) {
    if (!CG.sched || !CG.sched.addSuggest) return toast('Autopilot chưa sẵn sàng.', true);
    const t = it.t;
    if (o.branch && !/^[\w.\/-]+$/.test(o.branch)) return toast('Tên branch không hợp lệ.', true);
    const branch = isRepo(c) ? o.branch : '';
    // "Theo session này": chốt model + effort của session gốc ngay lúc lưu. Để rỗng thì lúc chạy createConv lấy model chọn
    // gần nhất ở bất kỳ session nào (settings.model), không phải model của session đã gợi ý.
    const model = o.model || A().pinModel(c.model);
    const effort = o.model ? '' : c.effort || A().defaultEffort(model);
    const p = CG.sched.addSuggest({ title: t.title, prompt: headerFor(c, t) + t.prompt + branchNote(branch, o.finish), cwd: c.cwd, branch, base: o.base, finish: branch ? o.finish : '', model, effort, mode: o.mode, when: o.when, fromSid: c.sid, fromTitle: c.title || '' });
    ST[it.key] = { st: 'queued', plan: p.id, branch, when: o.when, t: Date.now() }; saveST(); paintKey(it.key);
    if (!quiet) toast(`Đã lưu vào Autopilot${branch ? ' — sẽ chạy trên branch ' + branch : ''}.`);
  }

  // ---------- trạng thái từng việc ----------
  // thẻ nằm trong tab "Gợi ý" (keep) có thể tạm rời DOM khi tab bị dỡ → vẫn giữ để vẽ lại trạng thái
  const alive = (r) => r.el.isConnected || (r.keep && (r.c._sgList || []).some((e) => e.rec === r));
  function paintKey(key) { for (const r of cards) if (alive(r)) r.paint(); else cards.delete(r); }
  function paint(c, it) {
    const s = ST[it.key];
    it.el.classList.toggle('done', !!s);
    it.body.classList.toggle('hidden', !!s);
    it.state.classList.toggle('hidden', !s);
    if (!s) return;
    it.el.classList.remove('exp');
    it.el.classList.toggle('gone', s.st === 'withdrawn' || s.st === 'dismissed');
    const st = it.state; st.innerHTML = '';
    const link = (text, fn) => h('a', { class: 'sg-link', text, onclick: fn });
    if (s.st === 'started') {
      const kid = convOf(s.child), rec = KIDS[s.child] || {};
      const run = kid && kid.working;
      const done = !run && (rec.end || (kid && kid.lastEnd));
      st.append(h('span', { class: 'st ' + (run ? 'run' : '') }, run ? null : done ? icon('check', 12) : null),
        h('span', { class: 'sg-st-t' }, run ? 'Đang chạy trong session mới' : done ? (rec.ok === false ? 'Session con dừng / lỗi' : 'Session con đã xong') : 'Đã mở session mới', s.branch ? h('code', { text: s.branch }) : null),
        link('Mở session ›', () => openKid(s.child)));
      if (done && rec.summary && rec.report) st.append(h('div', { class: 'sg-st-sum', text: rec.summary }));
    } else if (s.st === 'here') st.append(h('span', { text: '↳ Đã chuyển thành tin nhắn trong session này' }));
    else if (s.st === 'queued') {
      const p = CG.sched && CG.sched.plans.find((x) => x.id === s.plan);
      const ran = p && p.run && p.run.sids && p.run.sids[0];
      st.append(icon('clock', 13), h('span', { class: 'sg-st-t' }, p ? (p.run.state === 'done' ? 'Đã chạy xong từ Autopilot' : p.run.state === 'running' ? 'Đang chạy từ Autopilot' : 'Đã lưu vào Autopilot') : 'Đã lưu vào Autopilot (Plan đã bị xoá)', s.branch ? h('code', { text: s.branch }) : null),
        ran ? link('Mở session ›', () => openKid(ran)) : p ? link('Mở Plan ›', () => CG.sched.open(p.id)) : '');
    } else if (s.st === 'withdrawn') st.append(h('span', { text: '⊘ Claude đã rút lại gợi ý này' + (s.reason ? ': ' + s.reason : '') }));
    else st.append(h('span', { class: 'muted', text: 'Đã bỏ gợi ý này' }));
  }
  async function openKid(sid) {
    const c = convOf(sid);
    if (c) return A().activate(c);
    const it = (S().all || []).find((x) => x.id === sid);
    if (it) return A().openSession(it);
    toast('Chưa tìm thấy session này (có thể chưa ghi gì).', true);
  }
  // phiên con đang chạy → cập nhật chấm trạng thái trên thẻ
  setInterval(() => { for (const r of cards) { if (!alive(r)) { cards.delete(r); continue; } if (r.el.querySelector('.sg-state:not(.hidden)')) r.paint(); } }, 1500);

  // ---------- trong chat: dải một dòng · thẻ đầy đủ nằm ở tab "Gợi ý" của khung xem bên phải ----------
  const inlineMode = () => S().settings.sgInline === true;
  const openCount = (c) => (c._sgList || []).reduce((n, e) => n + e.rec.items.filter((it) => !ST[it.key]).length, 0);
  function badge(c) { if (CG.viewer && CG.viewer.panel) CG.viewer.panel({ key: c.key, id: 'sg', badge: openCount(c) || '', create: false }); }
  function tool(c, inp, live) {
    const el = card(c, inp);
    const rec = el._sgRec;
    if (inlineMode() || !rec || !CG.viewer || !CG.viewer.panel) return el;
    const L = c._sgList || (c._sgList = []);
    const k = rec.items.map((it) => it.key).join('\n');
    const ent = { k, el, rec };
    const old = L.findIndex((x) => x.k === k); // vẽ lại lịch sử → thay thẻ cũ, không nhân đôi
    if (old >= 0) L[old] = ent; else if (c.renderingOlder) L.unshift(ent); else L.push(ent);
    rec.keep = true;
    const t0 = rec.items[0].t, [sc, sl] = SEV[t0.severity] || SEV.medium, n = rec.items.length;
    const strip = h('div', { class: 'sg-strip', title: 'Xem chi tiết ở tab "Gợi ý" bên phải' }, icon('sparkles', 14, 'sg-strip-ic'), h('span', { class: 'rv-sev ' + sc, text: sl }),
      h('span', { class: 'sg-strip-t' }, h('b', { text: t0.title }), n > 1 ? h('span', { class: 'muted', text: ` · và ${n - 1} việc khác` }) : t0.summary ? h('span', { class: 'muted', text: ' — ' + t0.summary }) : null),
      h('span', { class: 'sg-strip-go', text: 'Xem ở khung bên ›' }));
    strip.onclick = () => show(c, ent);
    rec.strip = strip;
    rec.paint();
    if (live) show(c, ent, true); else badge(c);
    return strip;
  }
  function renderPanel(c, body) {
    body.innerHTML = '';
    const L = (c._sgList || []).slice().reverse(); // mới nhất trên cùng
    const f = c._sgFilter || 'open';
    const all = L.flatMap((e) => e.rec.items), nOpen = all.filter((it) => !ST[it.key]).length;
    const chip = (v, label) => h('span', { class: 'sg-chip' + (f === v ? ' on' : ''), text: label, onclick: () => { c._sgFilter = v; renderPanel(c, body); } });
    const bar = h('div', { class: 'sg-pbar' }, chip('open', `Chưa xử lý (${nOpen})`), chip('done', `Đã xử lý (${all.length - nOpen})`), chip('all', `Tất cả (${all.length})`));
    const list = h('div', { class: 'sg-plist' });
    let shown = 0;
    for (const e of L) {
      let vis = 0;
      for (const it of e.rec.items) { const ok = f === 'all' || (f === 'open' ? !ST[it.key] : !!ST[it.key]); it.el.classList.toggle('hidden', !ok); vis += ok ? 1 : 0; }
      e.el.classList.toggle('hidden', !vis);
      shown += vis;
      list.append(e.el);
    }
    const empty = !shown ? h('div', { class: 'sg-pempty', text: f === 'open' ? (all.length ? 'Đã xử lý hết các gợi ý của session này.' : 'Session này chưa có gợi ý nào.') : 'Không có gợi ý nào ở mục này.' }) : null;
    body.append(h('div', { class: 'sg-pane' }, bar, list, empty));
  }
  function show(c, ent, auto) {
    const s = S();
    if (!auto && c !== s.active && A().activate) A().activate(c); // bấm dải ở khung chia đôi → đưa phiên ra khung chính
    // Claude vừa gợi ý: chỉ tự bật tab khi khung xem không bận việc khác (đang xem tệp / web thì chỉ cập nhật số trên tab)
    const V = CG.viewer.state;
    const busyView = auto && c === s.active && V.open && V.cur && V.cur.kind !== 'panel';
    CG.viewer.panel({ key: c.key, id: 'sg', label: 'Gợi ý', icon: 'sparkles', badge: openCount(c) || '', render: (b) => renderPanel(c, b), show: !busyView, rerender: true });
    if (!ent || auto) return;
    for (const x of ent.rec.items) x.el.classList.remove('hidden');
    ent.el.classList.remove('hidden');
    const it = ent.rec.items.find((x) => !ST[x.key]);
    if (it) it.el.classList.add('exp');
    requestAnimationFrame(() => { ent.el.scrollIntoView({ block: 'start', behavior: 'smooth' }); ent.el.classList.remove('sg-flash'); void ent.el.offsetWidth; ent.el.classList.add('sg-flash'); });
  }

  // Claude rút lại gợi ý (công cụ withdraw_task)
  function withdraw(c, inp) {
    const n = norm(inp && inp.title);
    if (!n) return;
    for (const it of c._sg || []) {
      const tn = norm(it.t.title);
      if ((tn === n || tn.includes(n) || n.includes(tn)) && !ST[it.key]) { ST[it.key] = { st: 'withdrawn', reason: String((inp && inp.reason) || '').slice(0, 200), t: Date.now() }; saveST(); }
    }
    paintKey();
  }

  // phiên con xong lượt → nhớ tóm tắt, báo về phiên cha nếu được yêu cầu
  function onTurnEnd(conv, m, failed) {
    setTimeout(() => flushReports(conv.sid), 400); // phiên cha vừa rảnh → gửi các báo cáo phiên phụ đang chờ
    const rec = KIDS[conv.sid];
    if (!rec) return;
    if (rec.auto && rec.end) return; // phiên phụ đã báo cáo rồi, người dùng nói tiếp với nó
    rec.end = Date.now(); rec.ok = !failed;
    rec.summary = String((m && typeof m.result === 'string' && m.result) || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    if (rec.auto) {
      // tên phiên phụ ở lịch sử = tiêu đề Claude đặt (không phải dòng đầu prompt)
      if (!rec.named && api.renameSession) { rec.named = true; api.renameSession(conv.sid, rec.title).then(() => A().renderSidebar()).catch(() => {}); }
      const full = String((m && typeof m.result === 'string' && m.result) || '').trim();
      rec.pending = full.length > 8000 ? full.slice(0, 8000) + '\n… (cắt bớt — đọc đủ bằng read_session)' : full || '(session phụ không có câu trả lời cuối)';
      saveK(); paintKey(); paintSpawn();
      pump();
      setTimeout(() => flushReports(rec.parent, true), 500);
      return;
    }
    saveK(); paintKey();
    if (!rec.report || rec.reported) return;
    rec.reported = true; saveK();
    const par = convOf(rec.parent);
    if (par) {
      const a = h('a', { class: 'sg-link', text: 'Mở session ›', onclick: () => openKid(conv.sid) });
      par.append(h('div', { class: 'sg-report' + (failed ? ' err' : '') }, h('b', { text: failed ? '✕ Session con dừng / lỗi: ' : '✓ Session con xong: ' }), h('span', { text: rec.title + (rec.branch ? ` (branch ${rec.branch})` : '') + (rec.summary ? ' — ' + rec.summary : '') }), ' ', a));
    }
  }

  // ---------- thanh bên: phiên con nằm dưới phiên cha ----------
  function kidsOf(pid) {
    const out = [];
    for (const [sid, r] of Object.entries(KIDS)) {
      if (r.parent !== pid) continue;
      const c = convOf(sid), d = (S().all || []).find((x) => x.id === sid);
      if (!c && !d) continue; // chưa ghi gì / đã xoá
      out.push({ id: sid, title: (r.auto && r.title) || (c && c.title) || (d && d.title) || r.title, cwd: (d && d.cwd) || (c && c.cwd), mtime: Math.max((d && d.mtime) || 0, (c && c.lastActive) || 0, r.t || 0), spawned: true, branch: r.branch, running: !!(c && c.working), fresh: Date.now() - (r.t || 0) < 15 * 60e3, parentId: pid });
    }
    return out;
  }
  const parentOf = (sid) => (KIDS[sid] ? KIDS[sid].parent : null);
  // phiên chạy từ hàng đợi (việc gợi ý đã lưu) cũng nằm dưới phiên đã gợi ý
  function linkChild(sid, parent, title, branch) { if (!sid || !parent || KIDS[sid]) return; KIDS[sid] = { parent, title, branch: branch || '', t: Date.now() }; saveK(); }

  // =====================================================================
  // Claude tự mở phiên phụ (công cụ start_session) — chạy song song, xong tự gửi báo cáo về phiên cha
  // =====================================================================
  const cfg = () => S().settings || {};
  const maxRun = () => Math.max(1, +cfg().spawnMaxRun || 5);
  const maxTurn = () => Math.max(1, +cfg().spawnMaxTurn || 10);
  const SPQ = []; // phiên phụ chờ chỗ trống: { sid (đã tạo Conv), go }
  const spBoxes = new Map(); // khoá phiên cha → [thẻ trong tool card start_session đang chờ dữ liệu]
  const spCards = new Set();
  const isAbs = (p) => /^[a-z]:[\\/]|^[\\/]/i.test(String(p || ''));
  const runningAuto = () => Object.entries(KIDS).filter(([sid, r]) => r.auto && !r.end && !r.queued && convOf(sid)).length;
  const MODEL_LBL = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' };
  // thẻ trong tool card (vẽ ngay khi Claude gọi công cụ; xin phép / trạng thái điền vào sau)
  function spawnCard(c, inp, live) {
    const box = h('div', { class: 'sp-card' });
    box._c = c; box._inp = inp || {};
    if (live) { const L = spBoxes.get(c.key) || []; L.push(box); spBoxes.set(c.key, L); }
    paintBox(box);
    spCards.add(box);
    return box;
  }
  function kidsFor(box) {
    // phiên phụ đã mở từ lần gọi này (theo thứ tự) — lịch sử: khớp theo tiêu đề
    if (box._sids) return box._sids;
    const par = box._c.sid, out = [];
    for (const s of box._inp.sessions || []) {
      const hit = Object.entries(KIDS).find(([sid, r]) => r.auto && r.parent === par && r.title === s.title && !out.includes(sid));
      out.push(hit ? hit[0] : null);
    }
    return out;
  }
  function paintBox(box) {
    const L = (box._inp.sessions || []).slice(0, 10);
    box.innerHTML = '';
    const head = h('div', { class: 'sp-h' }, icon('layers', 13), h('b', { text: L.length > 1 ? `Mở ${L.length} session phụ chạy song song` : 'Mở một session phụ' }));
    box.append(head);
    const sids = box._ask ? [] : kidsFor(box);
    L.forEach((s, i) => {
      const sid = sids[i], rec = sid && KIDS[sid], kid = sid && convOf(sid);
      let st = '';
      if (box._ask) st = '';
      else if (!rec) st = box._declined ? 'không mở' : box._live ? '…' : '';
      else if (rec.queued) st = '⏳ chờ chỗ trống';
      else if (!rec.end) st = kid && kid.working ? '▶ đang chạy' : '▶ đã mở';
      else st = rec.ok === false ? '✕ dừng / lỗi' : rec.pending ? '✓ xong · chờ gửi báo cáo' : '✓ xong · đã báo cáo';
      const m = s.model && s.model !== 'inherit' ? MODEL_LBL[s.model] || s.model : '';
      const pv = h('div', { class: 'sp-pv hidden', text: s.prompt || '' });
      const t = h('span', { class: 'sp-t ellipsis', text: s.title, title: 'Bấm để xem prompt' });
      t.onclick = (e) => { e.stopPropagation(); pv.classList.toggle('hidden'); };
      box.append(h('div', { class: 'sp-i' }, h('span', { class: 'sp-n', text: String(i + 1) }), t,
        m || s.effort ? h('span', { class: 'sp-m', text: [m, s.effort].filter(Boolean).join(' · ') }) : null,
        st ? h('span', { class: 'sp-st', text: st }) : null,
        sid ? h('a', { class: 'sg-link', text: 'Mở ›', onclick: (e) => { e.stopPropagation(); openKid(sid); } }) : null), pv);
    });
    if (box._ask) {
      const auto = h('input', { type: 'checkbox' });
      box.append(h('div', { class: 'sp-acts' },
        h('label', { class: 'sp-auto', title: 'Lần sau Claude mở session phụ không cần hỏi (đổi lại ở Cài đặt → Cuối turn & chi phí)' }, auto, 'Lần sau tự cho phép'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn xs', text: 'Không mở', onclick: (e) => { e.stopPropagation(); box._ask(false, auto.checked); } }),
        h('button', { class: 'btn xs primary', text: L.length > 1 ? `Mở ${L.length} session` : 'Mở session', onclick: (e) => { e.stopPropagation(); box._ask(true, auto.checked); } })));
    } else if (box._declined) box.append(h('div', { class: 'sp-note', text: 'Bạn đã không cho mở.' }));
  }
  function paintSpawn() { for (const b of spCards) { if (!b.isConnected && !b._ask) { spCards.delete(b); continue; } paintBox(b); } }
  setInterval(() => { for (const b of spCards) if (b.isConnected && !b._ask && b._sids) paintBox(b); }, 2000);
  async function boxFor(c) {
    for (let i = 0; i < 20; i++) {
      const L = spBoxes.get(c.key);
      if (L && L.length) return L.shift();
      await new Promise((r) => setTimeout(r, 100));
    }
    // không thấy thẻ công cụ (hiếm) → thẻ rời trong chat
    const box = spawnCard(c, {}, false);
    c.append(h('div', { class: 'tool rv-tool sp-tool' }, box));
    return box;
  }
  async function spawn(a) {
    const par = A().convs().find((x) => x.key === a.key);
    if (!par) return { error: 'Calling session not found.' };
    if (KIDS[par.sid] && KIDS[par.sid].auto) return { error: 'A session opened by start_session cannot open more sessions. Do the work here, and say in your final report what else should be started.' };
    if (par._spRef !== par.turnCards) { par._spRef = par.turnCards; par._spN = 0; }
    const room = maxTurn() - (par._spN || 0);
    if (room <= 0) return { error: `Limit reached: at most ${maxTurn()} new sessions per user message. Continue here or tell the user.` };
    const list = (a.sessions || []).slice(0, room);
    const cut = (a.sessions || []).length - list.length;
    const box = await boxFor(par);
    box._inp = { sessions: list };
    if (!cfg().spawnAuto) {
      if (par !== S().active) toast(`Session “${par.title || 'khác'}” muốn mở ${list.length} session phụ — vào session đó để duyệt`);
      if (!document.hasFocus()) api.notify('Claude GUI · xin mở session phụ', `${par.title || 'Session'} muốn mở ${list.length} session phụ`);
      const ok = await new Promise((res) => { box._ask = (v, auto) => { box._ask = null; if (v && auto) CG.saveSettings({ spawnAuto: true }).catch(() => {}); res(v); }; paintBox(box); });
      if (!ok) { box._declined = true; paintBox(box); return { error: 'The user declined to open these sessions. Do not call start_session again for them; do the work here or ask the user.' }; }
    }
    par._spN = (par._spN || 0) + list.length;
    box._live = true; box._sids = [];
    const out = [];
    for (const s of list) {
      const sid = await launch(par, s);
      box._sids.push(sid);
      const rec = KIDS[sid];
      out.push(`- "${s.title}" → session ${sid.slice(0, 8)}${rec && rec.queued ? ' (waiting for a free slot)' : ' (running)'}`);
    }
    paintBox(box);
    A().renderSidebar();
    return { text: `Opened ${list.length} session(s):\n${out.join('\n')}${cut ? `\n${cut} more were NOT opened (limit ${maxTurn()} per user message).` : ''}\nEach one's final report will arrive in this session automatically as a new message when it finishes. Do not wait or poll for them — continue your own work, or end your turn now if there is nothing else to do.` };
  }
  async function launch(par, s) {
    let cwd = par.cwd;
    if (s.cwd) cwd = isAbs(s.cwd) ? s.cwd : String(par.cwd || '').replace(/[\\/]+$/, '') + '\\' + String(s.cwd).replace(/^\.[\\/]/, '');
    const model = s.model && s.model !== 'inherit' ? s.model : par.model !== 'default' ? par.model : '';
    const kid = await A().createConv({ cwd, model, effort: s.effort || par.effort, mode: par.mode, title: s.title });
    const queued = runningAuto() >= maxRun();
    KIDS[kid.sid] = { parent: par.sid, title: s.title, auto: true, t: Date.now(), queued: queued || undefined };
    saveK();
    const head = `[Session phụ do Claude ở session "${(par.title || 'session chính').slice(0, 80)}" mở để chạy song song — bạn không thấy cuộc trò chuyện đó, chỉ có việc dưới đây. Làm xong thì kết thúc bằng một báo cáo gọn: đã làm gì, kết quả / phát hiện, tệp đã sửa, việc còn dở. Câu trả lời cuối của bạn sẽ tự được gửi về session đó.]\n\n`;
    const go = () => kid.send(head + s.prompt, `🧩 ${s.title}`).catch(() => {});
    if (queued) SPQ.push({ sid: kid.sid, go }); else go();
    return kid.sid;
  }
  function pump() {
    while (SPQ.length && runningAuto() < maxRun()) {
      const q = SPQ.shift();
      const rec = KIDS[q.sid];
      if (!rec) continue;
      delete rec.queued; saveK();
      q.go();
    }
    paintSpawn();
  }
  // báo cáo phiên phụ → phiên cha (gộp nhiều báo cáo một tin; phiên cha đang chạy thì chờ nó xong lượt)
  const flushing = new Set();
  async function flushReports(parentSid, open) {
    if (!parentSid || flushing.has(parentSid)) return;
    const ready = Object.entries(KIDS).filter(([, r]) => r.auto && r.parent === parentSid && r.pending);
    if (!ready.length) return;
    let par = convOf(parentSid);
    if (!par && open) { flushing.add(parentSid); try { par = await A().convFor(parentSid); } catch {} flushing.delete(parentSid); }
    if (!par || par.busy || par.working) return;
    const waiting = Object.entries(KIDS).filter(([, r]) => r.auto && r.parent === parentSid && !r.end).length;
    const parts = ready.map(([sid, r]) => `### ${r.ok === false ? '✕' : '✓'} ${r.title} (session ${sid.slice(0, 8)}${r.ok === false ? ' — dừng / lỗi' : ''})\n${r.pending}`);
    for (const [, r] of ready) { delete r.pending; r.reported = true; }
    saveK(); paintSpawn();
    const text = `[Báo cáo tự động từ ${ready.length} session phụ bạn đã mở bằng start_session${waiting ? ` — còn ${waiting} session đang chạy, báo cáo sẽ tới sau` : ' — tất cả đã xong'}]\n\n${parts.join('\n\n')}`;
    par.send(text, `📨 Báo cáo từ ${ready.length} session phụ${waiting ? ` · còn ${waiting} đang chạy` : ''}`).catch(() => {});
  }
  // khởi động lại app / phiên cha mở lại sau → gửi báo cáo còn treo
  setInterval(() => { const ps = new Set(Object.values(KIDS).filter((r) => r.auto && r.pending).map((r) => r.parent)); for (const p of ps) flushReports(p); }, 5000);
  // phiên phụ chờ chỗ mà app khởi động lại → mất hàng chờ: bỏ cờ chờ
  for (const r of Object.values(KIDS)) if (r.queued) { delete r.queued; r.end = r.end || Date.now(); r.ok = false; }

  CG.suggest = { card, tool, withdraw, onTurnEnd, kidsOf, parentOf, linkChild, spawn, spawnCard };
})();
