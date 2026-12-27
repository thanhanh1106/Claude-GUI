'use strict';
// Autopilot trên điện thoại: danh sách Plan, một Plan (tiến độ, việc cần bạn, task, diễn biến, cài đặt) và một task.
// Số liệu nhẹ nằm trong ảnh chụp mỗi giây (H.plans); phần nặng (prompt, Board, nhật ký) lấy bằng /api/plan khi mở, tải lại khi dấu rv đổi.
window.CGPlan = (X) => {
  // X: { h, I, api, toast, fail, sheet, closeSheet, go, back, H(), nap(), md, codeBox, cut, dur, when, buzz, KI, route(), veLai(), moiSession(text) }
  const { h, I, api, toast, fail, sheet, closeSheet, go, back, md, cut, dur, KI } = X;
  const TS = { wait: 'Đang chờ', run: 'Đang chạy', done: 'Xong', err: 'Lỗi', ask: 'Cần bạn xem', part: 'Dừng giữa chừng', skip: 'Đã bỏ qua', pause: 'Tạm dừng' };
  const KHOA = /^(approve|apply|applyRun|arbApply|taskEdit|taskAdd|setArb)$/, khoa = (a) => X.H().perm === false && KHOA.test(a);
  const usd = (v) => (v >= 100 ? '$' + Math.round(v) : '$' + (+v).toFixed(v >= 10 ? 1 : 2)).replace('.', ','), phut = (m) => (m < 60 ? Math.max(1, Math.round(m)) + ' phút' : Math.floor(m / 60) + ' giờ' + (Math.round(m % 60) ? ' ' + Math.round(m % 60) : ''));
  const gio = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const viec = (p) => (p.proj ? p.proj.tasks : p.steps || []), pct = (p) => { const L = viec(p).filter((t) => t.st !== 'skip'), d = L.filter((t) => t.st === 'done').length; return { d, n: L.length, w: L.length ? Math.round(d / L.length * 100) : 0 }; };
  const chay = (p) => p.busy || p.state === 'running', xong = (p) => { const x = pct(p); return !chay(p) && (p.state === 'done' || (x.n > 0 && x.d === x.n)); };
  const pill = (p) => (p.need ? h('span', { class: 'pill wait', text: p.proj && !p.proj.approved ? 'Chờ duyệt' : 'Cần bạn' }) : chay(p) ? h('span', { class: 'pill run', text: 'Đang chạy' }) : xong(p) ? h('span', { class: 'pill ok', text: 'Xong' }) : h('span', { class: 'pill', text: !p.on ? 'Đang tắt' : p.state === 'paused' ? 'Tạm dừng' : 'Chờ chạy' }));
  const msTask = (t) => (t.ms || 0) + (t.since ? Date.now() - t.since : 0);
  // dải tiến độ: mỗi task một đốt, cách quãng theo giai đoạn; chạm vào đốt là tới task đó
  function dai(p, to) {
    const L = viec(p), ph = p.proj ? p.proj.phases.map((x) => L.filter((t) => t.phase === x.ph)).filter((a) => a.length) : [L];
    return h('div', { class: 'dg' + (to ? ' to' : ''), role: 'img', 'aria-label': `${pct(p).d} trên ${pct(p).n} xong` }, ph.map((a) => h('span', { style: `flex:${a.length}` }, a.map((t) => h('i', { class: 's-' + (t.giu && t.st === 'wait' ? 'pause' : t.st), title: t.title || '' })))));
  }

  // ---------- thao tác ----------
  async function lam(id, a, arg, ok, e) {
    const b = e && e.currentTarget; if (b) b.disabled = true; X.buzz(10);
    try { const r = await api('plan', { id, act: a, arg }); toast(r.msg || ok || 'Đã gửi'); setTimeout(() => { X.nap(); taiCT(id, true); }, 350); return r; } catch (x) { fail(x); return null; } finally { if (b) b.disabled = false; }
  }
  const nut = (id) => (t, a, arg, cls, ok) => (khoa(a) ? h('div', { class: 'why khoa', text: `“${t}” chỉ bấm được trên máy tính (đang tắt duyệt từ điện thoại).` }) : h('button', { class: 'btn ' + (cls ? cls + (cls === 'p' ? ' primary' : '') : ''), text: t, onclick: (e) => lam(id, a, arg, ok || t, e) }));
  const S1 = (sid, t) => (sid ? h('button', { class: 'btn', text: t, onclick: () => go('#/s/' + sid) }) : null);
  const hoi = (t, x, nutOk, fn) => sheet(t, h('div', {}, h('p', { class: 'mut', style: 'margin-bottom:16px', text: x }), h('div', { class: 'btns' }, h('button', { class: 'btn', text: 'Để sau', onclick: closeSheet }), h('button', { class: 'btn d', text: nutOk, onclick: () => { closeSheet(); fn(); } }))));
  // ô gõ chữ trong tấm trượt; fn trả false thì giữ tấm lại
  function go1(t, o) {
    const ta = h('textarea', { class: 'fld', rows: o.rows || 4, placeholder: o.ph || '', 'aria-label': t, style: o.mono ? 'font-family:var(--mono);font-size:max(16px,.86em)' : '' }), ok = h('button', { class: 'btn p primary w', style: 'margin-top:12px', text: o.ok || 'Gửi' }); ta.value = o.v || '';
    ok.onclick = async () => { const v = ta.value.trim(); if (!v && !o.trong) return ta.focus(); ok.disabled = true; const r = await o.fn(v); if (r) closeSheet(); else ok.disabled = false; };
    sheet(t, [o.chu ? h('p', { class: 'mut', style: 'margin-bottom:10px', text: o.chu }) : null, o.goi ? h('div', { class: 'dirs' }, o.goi.map((g) => h('button', { class: 'chip suggestion', text: g, onclick: () => { ta.value = g; ta.focus(); } }))) : null, ta, ok]); setTimeout(() => { ta.focus(); if (o.v) ta.setSelectionRange(0, 0); ta.scrollTop = 0; }, 280);
  }
  const nhan = (p, t) => go1(`Nhắn task ${t.no}`, { ph: 'Vd: nút xoá để màu nhạt hơn', chu: t.st === 'run' ? 'Task đang chạy: Claude đọc ở bước kế tiếp.' : 'Task chưa chạy: Claude nhận khi bắt đầu.', fn: (v) => lam(p.id, 'taskMsg', { task: t.id, text: v }, 'Đã nhắn') });
  const gopY = (p) => go1('Góp ý để Claude sửa Plan', { ph: 'Vd: gộp task 3 vào task 2; phần thanh toán dùng Opus', chu: 'Orchestrator sửa Plan rồi gửi lại để bạn duyệt. Task đang chạy không bị dừng.', fn: (v) => lam(p.id, 'feedback', { text: v }, 'Đã gửi góp ý') });
  async function tep(p, k, task, ten) {
    const box = h('div', { class: 'doc-s' }, h('div', { class: 'st' }, h('span', { class: 'spin' }), 'Đang mở')); sheet(ten, box);
    try { const r = await api(`plantext?id=${p.id}&k=${k}${task ? '&task=' + encodeURIComponent(task) : ''}`), m = h('div', { class: 'a md' }); md(m, r.text || '(tệp trống)'); box.replaceChildren(m); } catch (e) { box.replaceChildren(h('p', { class: 'mut', text: e.message })); }
  }

  // ---------- chi tiết: tải khi mở ----------
  const CT = new Map(); // id → { d, rv, dang, loi }
  async function taiCT(id, ep) {
    const c = CT.get(id) || { d: null }; CT.set(id, c); if (c.dang) { c.nua = 1; return; } if (!ep && c.d && c.rv === rvOf(id)) return; c.dang = 1;
    try { c.d = await api('plan?id=' + encodeURIComponent(id)); c.rv = c.d.rv; c.loi = ''; } catch (e) { c.loi = e.message; } finally { c.dang = 0; } if (c.nua) { c.nua = 0; return taiCT(id, true); } const r = X.route(); if (r.v === 'p' && r.id === id) veLai();
  }
  const rvOf = (id) => { const p = X.H().plans.find((x) => x.id === id); return p && p.proj ? p.proj.rv : ''; };

  // =====================================================================
  // DANH SÁCH
  // =====================================================================
  let loc = '';
  function the(p, gon) {
    const x = pct(p), P = p.proj, rs = P ? P.tasks.filter((t) => t.st === 'run') : [], go2 = () => go('#/p/' + p.id), B = nut(p.id), hd = P && P.hold, eta = P && P.eta;
    const canh = p.need ? (p.missed ? 'Bị lỡ giờ chạy' : P && !P.approved ? `${P.tasks.length} task, ${P.phases.length} giai đoạn, chờ bạn duyệt` : P && P.pending ? 'Claude đề xuất sửa Plan' : P && (P.arbAsk || []).length ? 'Arbiter có đề xuất' : P && P.ask ? 'Một task xin tạm dừng task khác' : hd ? `${{ acc: 'Chưa đạt tiêu chí', err: 'Gặp lỗi', replan: 'Xin đổi Plan', cp: 'Dừng để bạn xem', stopped: 'Dừng giữa chừng', designchg: 'Design đã đổi' }[hd.kind] || 'Cần bạn xem'}${hd.who ? ': ' + hd.who : ''}` : p.note) : '';
    const acts = gon ? null : p.need ? h('button', { class: 'btn p primary', text: P && !P.approved ? 'Xem và duyệt' : 'Xem', onclick: go2 }) : chay(p) || (p.state === 'paused' && p.resumeAt) ? B('Dừng', 'stop', null, '', 'Đã dừng') : x.d < x.n && p.on ? B(p.state === 'paused' ? 'Chạy tiếp' : P ? 'Chạy tiếp' : 'Chạy ngay', 'run', null, 'p', 'Đang chạy') : null;
    return h('div', { class: 'pl hang' + (p.need ? ' need' : '') }, h('button', { class: 'plm', onclick: go2 }, h('span', { class: 'top' }, h('b', { text: p.name }), pill(p)), x.n ? dai(p) : null,
      h('small', { class: 'pls' }, h('span', { text: `${x.d}/${x.n} ${P ? 'task' : 'bước'} xong` }), !P && p.trig ? h('span', { text: p.trig }) : null, P && P.used ? h('span', { text: usd(P.used) }) : null, eta && x.d < x.n && P.approved ? h('span', { text: `còn ≈ ${phut(eta.min)}` }) : null),
      canh ? h('span', { class: 'canh', text: canh }) : null,
      rs.slice(0, gon ? 2 : 3).map((t) => h('span', { class: 'plr' }, h('span', { class: 'spin' }), h('span', { class: 'el', text: `#${t.no} ${t.title}` }), t.since ? h('span', { class: 'tm', 'data-since': t.since - (t.ms || 0), text: dur(msTask(t)) }) : null))),
    acts ? h('div', { class: 'pla' }, acts, h('button', { class: 'btn', text: 'Chi tiết', onclick: go2 })) : null);
  }
  const hang = (p) => (p.need ? 0 : chay(p) ? 1 : xong(p) ? 3 : 2);
  function ds() {
    const A = X.H().plans.map((p, i) => [p, i]).sort((a, b) => hang(a[0]) - hang(b[0]) || a[1] - b[1]).map((x) => x[0]), nh = [['', 'Tất cả', A.length], [0, 'Cần bạn', 0], [1, 'Đang chạy', 0], [2, 'Chờ', 0], [3, 'Xong', 0]]; for (const p of A) nh[hang(p) + 1][2]++;
    const L = loc === '' ? A : A.filter((p) => hang(p) === loc), run = nh[2][2];
    return [h('header', { class: 'hd' }, h('div', { class: 'sp' }, h('h1', { id: 'welcome-title', text: 'Autopilot' }), h('div', { class: 'sub', text: A.length ? [run ? run + ' Plan đang chạy' : 'Không có Plan nào đang chạy', nh[1][2] ? nh[1][2] + ' cần bạn' : ''].filter(Boolean).join(' · ') : 'Claude chạy nhiều việc nối nhau' })), h('button', { class: 'ib nb', 'aria-label': 'Lập Plan mới', onclick: moi }, I('plus', 23, 2.3))),
      run ? KI.dai('plan') : null, A.length > 3 ? h('div', { class: 'dirs loc' }, nh.filter((x) => x[2] || x[0] === loc).map(([v, t, n]) => h('button', { class: 'chip suggestion' + (loc === v ? ' on' : ''), 'aria-pressed': loc === v, onclick: () => { loc = v; X.veLai(true); } }, t, h('small', { text: n })))) : null,
      L.length ? L.map((p) => the(p)) : h('div', { class: 'empty' }, I('plan', 34, 1.4), h('b', { text: loc === '' ? 'Chưa có Plan nào' : 'Không có Plan nào ở mục này' }), loc === '' ? ['Tả việc lớn cần làm, Claude chia thành nhiều task, bạn duyệt rồi nó tự chạy.', h('div', { style: 'margin-top:16px' }, h('button', { class: 'btn p primary', text: 'Lập Plan mới', onclick: moi }))] : null)];
  }
  const moi = () => X.moiSession('/autopilot ');

  // =====================================================================
  // MỘT PLAN
  // =====================================================================
  let tab = 'task', tabCua = '', locFeed = '', dong1 = new Set(); // dong1: giai đoạn đang gập
  const dau = (p, t, phai) => h('header', { class: 'bar' }, h('button', { class: 'ib', 'aria-label': 'Quay lại', onclick: back }, I('back', 25)), h('div', { class: 'ttl' }, h('b', { class: 'el', text: t }), p ? h('small', { class: 'el', text: p }) : null), phai);
  // vẽ lại đúng chỗ đang đứng, không chạy lại hiệu ứng vào màn
  function veLai() { const v = document.querySelector('#app > .view'); if (!v || !v._ve) return; const a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && v.contains(a)) return; const sc = v.querySelector('.scroll'), y = sc.scrollTop, x = [...v.querySelectorAll('.dirs')].map((e) => e.scrollLeft); v._ve(); sc.scrollTop = y; v.querySelectorAll('.dirs').forEach((e, i) => { e.scrollLeft = x[i] || 0; }); }
  function mot(id, sub) {
    const sc = h('div', { class: 'scroll plan1' }), v = h('div', { class: 'view' }), bar = h('div', {}); let cu = ''; if (tabCua !== id) { tabCua = id; tab = 'task'; locFeed = ''; }
    const dauVet = () => { const p = X.H().plans.find((x) => x.id === id); return p ? JSON.stringify(p, (k, x) => (k === 'act' ? undefined : x)) : ''; };
    v._ve = () => { const p = X.H().plans.find((x) => x.id === id); cu = dauVet(); if (!p) { bar.replaceChildren(dau('', 'Plan')); return sc.replaceChildren(h('div', { class: 'empty', text: 'Plan này không còn trên máy tính.' })); } const kq = p.proj ? (sub ? motTask(p, sub) : motPlan(p)) : motLich(p); bar.replaceChildren(kq.bar); sc.replaceChildren(...kq.body.flat(9).filter((x) => x != null && x !== false)); };
    v._soft = () => { const p = X.H().plans.find((x) => x.id === id); if (dauVet() !== cu) veLai(); else if (p && p.proj) for (const t of p.proj.tasks) if (t.act) for (const e of v.querySelectorAll(`[data-act="${t.id}"]`)) if (e.textContent !== t.act) e.textContent = t.act; if (p && p.proj) taiCT(id); return true; };
    v.append(bar, sc); v._ve(); const p = X.H().plans.find((x) => x.id === id); if (p && p.proj) taiCT(id); return v;
  }
  const oSo = (n, t, phu) => h('div', { class: 'os' }, h('b', { text: n }), h('small', { text: t }), phu ? h('small', { class: 'phu', text: phu }) : null);

  function canBan(p, D) {
    const P = p.proj, B = nut(p.id), out = [], hd = P.hold, orch = S1(P.plannerSid, 'Mở Orchestrator'), so = (id) => { const t = P.tasks.find((x) => x.id === id); return t ? `#${t.no} ${t.title}` : id; };
    const card = (t, ...k) => out.push(h('section', { class: 'ask perm' }, h('div', { class: 'what perm-title' }, h('span', { text: t })), ...k)), btns = (...k) => h('div', { class: 'btns perm-actions' }, ...k), qt = (t) => (t ? h('div', { class: 'quote', text: t }) : null), why = (t) => (t ? h('div', { class: 'why', text: t }) : null);
    if (!P.approved && !P.pending) card('Plan đang chờ bạn duyệt', qt(P.goal), why(`${P.tasks.length} task, ${P.phases.length} giai đoạn${P.eta ? `, ước khoảng ${usd(P.eta.cost)} và ${phut(P.eta.min)}` : ''}. Xem từng task bên dưới, sửa được model, effort và nội dung trước khi duyệt.`), btns(B('Duyệt và chạy', 'approve', null, 'p', 'Đã duyệt'), h('button', { class: 'btn', text: 'Góp ý để sửa', onclick: () => gopY(p) })));
    for (const q of (D && D.pauseAsk) || []) card('Task xin tạm dừng task khác', why(`${so(q.by)} xin dừng ${so(q.task)}`), qt(q.r), btns(B('Đồng ý', 'pauseYes', { task: q.task, id: q.by }, 'p', 'Đã đồng ý'), B('Từ chối', 'pauseNo', { task: q.task, id: q.by }, '', 'Đã từ chối')));
    for (const q of P.arbAsk || []) card('Arbiter đề xuất', why(q.who), qt(q.cause), h('div', { class: 'df' }, q.acts.map((y) => h('div', { text: '→ ' + y }))), btns(q.acts.length ? B('Áp dụng', 'arbApply', { id: q.id }, 'p', 'Đã áp dụng') : null, B('Bỏ qua', 'arbDrop', { id: q.id })));
    if (P.pending) card(P.pending.draft ? 'Claude gửi bản Plan mới' : 'Claude đề xuất sửa Plan', qt(P.pending.change), h('div', { class: 'df' }, P.pending.lines.map((l) => h('div', { class: l[0] === '+' ? 'p' : l[0] === '−' ? 'm' : '', text: l }))), P.pending.draft ? btns(B('Lấy bản mới', 'apply', null, 'p'), B('Giữ bản đang có', 'dropPending')) : btns(B('Áp dụng và chạy tiếp', 'applyRun', null, 'p'), B('Áp dụng, chưa chạy', 'apply'), B('Bỏ đề xuất', 'dropPending', null, 'd'), orch));
    else if (hd) {
      const T = { task: hd.task }, ses = S1(hd.sid, 'Mở session'), xem = hd.task ? h('button', { class: 'btn', text: 'Xem task', onclick: () => go(`#/p/${p.id}/${hd.task}`) }) : null;
      ({ replan: () => card('Task xin đổi Plan', why(hd.who), qt(hd.reason), hd.proposal ? why('Đề xuất: ' + hd.proposal) : null, btns(B('Nhờ Claude sửa Plan', 'askPlanner', null, 'p'), B('Chạy lại task đó', 'taskRetry', T), B('Bỏ qua task', 'taskSkip', T), ses)),
        acc: () => card('Task chưa đạt tiêu chí', why(`${hd.who} (tự chấm: ${hd.acc})`), hd.text ? X.codeBox({ code: hd.text }) : null, btns(B('Coi như xong, chạy tiếp', 'taskDone', T, 'p'), B('Nhờ Arbiter xem', 'arbCall', T), B('Chạy lại', 'taskRetry', T), B('Nhờ Claude sửa Plan', 'askPlanner'), xem, ses)),
        err: () => card('Task gặp lỗi', why(hd.who || hd.text), btns(hd.task ? B('Chạy lại', 'taskRetry', T, 'p') : B('Chạy tiếp', 'resume', null, 'p'), hd.task ? B('Bỏ qua task', 'taskSkip', T) : null, xem, ses)),
        stopped: () => card('Task bị dừng giữa chừng', why(hd.who), btns(hd.sid ? B('Làm tiếp', 'taskCont', T, 'p') : null, B('Chạy lại từ đầu', 'taskRetry', T), B('Bỏ qua task', 'taskSkip', T), ses)),
        cp: () => card('Dừng để bạn xem', why(`Vừa xong ${hd.who}.`), btns(B('Chạy tiếp', 'resume', null, 'p'), xem, ses)),
        designchg: () => card('Design đã đổi từ lúc lập Plan', h('div', { class: 'df' }, (hd.items || []).map((y) => h('div', { text: '~ ' + y }))), btns(B('Nhờ Claude sửa Plan', 'designAnalyze', null, 'p'), B('Bỏ qua, chạy tiếp', 'resume'), B('Ghi nhận, không sửa', 'designAccept'))),
        planning: () => card('Đang chờ Claude sửa Plan', qt(hd.reason), btns(orch, B('Kiểm tra lại', 'recheck'), B('Huỷ, chạy như cũ', 'resume'))),
        check: () => card('Đang kiểm tra design có đổi không', btns(P.checking ? null : B('Bỏ qua, chạy tiếp', 'skipCheck', null, 'p'))) }[hd.kind] || (() => card('Đang tạm dừng', why(p.note || 'Một số task cần bạn xem.'), btns(B('Chạy tiếp', 'resume', null, 'p')))))();
    }
    return out;
  }

  function motPlan(p) {
    const P = p.proj, c = CT.get(p.id), D = c && c.d, x = pct(p), B = nut(p.id), con = x.d < x.n, dangChay = chay(p) || (p.state === 'paused' && p.resumeAt), can = canBan(p, D), tong = P.tasks.reduce((s, t) => s + msTask(t), 0);
    const chinh = P.approved && !P.pending && !(P.hold && !chay(p)) ? (dangChay ? B('Dừng Plan', 'stop', null, '', 'Đã dừng') : con ? B('Chạy tiếp', 'run', null, 'p', 'Đang chạy') : null) : dangChay ? B('Dừng Plan', 'stop', null, '', 'Đã dừng') : null;
    const T = (v, t, n) => h('button', { class: tab === v ? 'on' : '', 'aria-pressed': tab === v, onclick: () => { if (tab === v) return; const tr = ['task', 'dien', 'cai'], d = Math.sign(tr.indexOf(v) - tr.indexOf(tab)); tab = v; veLai(); KI.hang(document.querySelector('.plan1 .than'), d, ':scope > *, .tk, .dt', 14); } }, t, n ? h('small', { text: ' ' + n }) : null);
    return { bar: dau(p.proj.dir ? p.proj.dir.split(/[\\/]/).pop() : '', p.name, h('button', { class: 'ib', 'aria-label': 'Thêm', onclick: () => menu(p) }, I('more', 24, 2.4))), body: [
      h('section', { class: 'dau hang' }, h('div', { class: 'dau1' }, h('h2', {}, String(x.d), h('small', { text: `/${x.n} task xong` })), h('span', { class: 'sp' }), pill(p)), dai(p, true),
        P.arbNow ? h('div', { class: 'st' }, h('span', { class: 'spin' }), `Arbiter đang xem ${P.arbNow.who}`) : p.state === 'paused' && p.resumeAt ? h('p', { class: 'mut', text: 'Hết giới hạn, tự chạy tiếp lúc ' + X.when(p.resumeAt) }) : null,
        h('div', { class: 'oss' }, tong > 6e4 ? oSo(phut(tong / 6e4), 'đã chạy') : null, P.used ? oSo(usd(P.used), 'đã dùng') : null, P.eta && con ? oSo('≈ ' + phut(P.eta.min), 'còn lại') : null, P.eta && con ? oSo('≈ ' + usd(P.eta.cost), 'còn tốn', `${usd(P.eta.lo)} tới ${usd(P.eta.hi)}`) : null),
        chinh || p.note ? h('div', { class: 'btns' }, chinh, P.approved ? h('button', { class: 'btn', text: 'Góp ý sửa Plan', onclick: () => gopY(p) }) : null) : null, p.note && !dangChay ? h('p', { class: 'mut', text: p.note }) : null),
      can, h('div', { class: 'seg tabs3' }, T('task', 'Task', x.n), T('dien', 'Diễn biến'), T('cai', 'Cài đặt')), h('div', { class: 'than' }, tab === 'task' ? tabTask(p, D) : !D ? (c && c.loi ? h('p', { class: 'mut', text: c.loi }) : xuong()) : tab === 'dien' ? tabDien(p, D) : tabCai(p, D))] };
  }
  const xuong = () => [h('div', { class: 'sk' }), h('div', { class: 'sk', style: 'height:130px' })];
  function menu(p) { const P = p.proj, m = (i, t, fn, cls) => h('button', { class: 'mi ' + (cls || ''), onclick: () => { closeSheet(); fn(); } }, I(i, 21), t); sheet(p.name, h('div', {}, m('say', 'Góp ý để Claude sửa Plan', () => gopY(p)), P.plannerSid ? m('chat', 'Mở Orchestrator', () => go('#/s/' + P.plannerSid)) : null, khoa('taskAdd') ? null : m('plus', 'Thêm task', () => themTask(p)), m('file', 'plan.md', () => tep(p, 'plan', '', 'plan.md')), m('file', 'context.md', () => tep(p, 'context', '', 'context.md')))); }

  // ---------- tab Task ----------
  function tabTask(p, D) {
    const P = p.proj, out = [];
    for (const ph of P.phases) {
      const L = P.tasks.filter((t) => t.phase === ph.ph); if (!L.length) continue; const xg = L.filter((t) => t.st === 'done' || t.st === 'skip').length, k = p.id + ':' + ph.ph, gap = dong1.has(k) || (xg === L.length && !dong1.has('mo:' + k) && x3(P));
      out.push(h('button', { class: 'gd', 'aria-expanded': !gap, onclick: () => { if (gap) { dong1.delete(k); dong1.add('mo:' + k); } else { dong1.add(k); dong1.delete('mo:' + k); } veLai(); } }, h('b', { class: 'grp-head', text: ph.name }), h('small', { text: `${xg}/${L.length}` }), h('span', { class: 'sp' }), h('span', { class: 'mui' + (gap ? '' : ' mo') }, I('right', 17))));
      if (!gap) out.push(h('div', { class: 'list' }, L.map((t) => dongTask(p, t, D && D.tasks.find((x) => x.id === t.id)))));
    }
    if (!khoa('taskAdd')) out.push(h('button', { class: 'btn t', style: 'margin-top:8px', onclick: () => themTask(p) }, I('plus', 19), 'Thêm task')); return out;
  }
  const x3 = (P) => P.phases.length > 2 && P.tasks.some((t) => !['done', 'skip'].includes(t.st)); // Plan nhiều giai đoạn đang chạy: giai đoạn xong rồi tự gập lại
  const dauTask = (t) => (t.st === 'run' ? h('span', { class: 'spin' }) : h('span', { class: 'n s-' + (t.giu && t.st === 'wait' ? 'pause' : t.st) }, t.st === 'done' ? I('check', 15, 3) : t.st === 'skip' ? I('skip', 13, 2.4) : t.giu ? I('pause', 14, 2.6) : String(t.no)));
  function dongTask(p, t, d) {
    const ms = msTask(t), e = d && d.est, m = [t.giu && t.st === 'wait' ? 'Đang giữ lại' : TS[t.st] || t.st, `${t.model} ${t.effort || ''}`.trim()]; if (t.st !== 'run' && ms > 6e4) m.push(phut(ms / 6e4)); if (t.cost) m.push(usd(t.cost)); else if (e && t.st === 'wait') m.push('≈ ' + usd(e.cost)); if (d && d.deps.length && t.st === 'wait') m.push('sau ' + d.deps.map((x) => so(p, x)).join(', '));
    return h('div', { class: 'tk s-' + t.st }, h('button', { onclick: () => go(`#/p/${p.id}/${t.id}`) }, dauTask(t), h('span', { class: 'tkb' }, h('span', { class: 'tkt', text: t.title }), h('span', { class: 'mut', text: m.join(' · ') }), t.st === 'run' ? h('span', { class: 'tka' }, h('span', { class: 'el', 'data-act': t.id, text: t.act || 'Đang suy nghĩ' }), t.since ? h('span', { class: 'tm', 'data-since': t.since - (t.ms || 0), text: dur(ms) }) : null) : null,
      t.slow || t.left || t.cp || (d && d.adv) ? h('span', { class: 'nhs' }, t.slow ? h('i', { class: 'canh', text: 'lâu hơn dự kiến' }) : null, t.left ? h('i', { class: 'canh', text: 'để lại cho bạn' }) : null, t.cp && !['done', 'skip'].includes(t.st) ? h('i', { text: 'dừng để bạn xem' }) : null, d && d.adv ? h('i', { text: `gợi ý ${d.adv.to}` }) : null) : null)), t.st === 'run' ? h('button', { class: 'ib nh', 'aria-label': `Nhắn task ${t.no}`, onclick: () => nhan(p, t) }, I('mail', 20)) : I('right', 16));
  }
  const so = (p, id) => { const t = p.proj.tasks.find((x) => x.id === id); return t ? '#' + t.no : id; };

  // ---------- tab Diễn biến ----------
  function tabDien(p, D) {
    const ten = (x) => (x === 'user' ? 'Bạn' : x === 'arbiter' ? 'Arbiter' : x === 'all' ? 'tất cả' : so(p, x)), out = [];
    const G = D.tasks.filter((t) => t.segs.length); if (G.length) {
      const now = Date.now(), cuoi = (g) => g[1] || now, a0 = Math.min(...G.map((t) => t.segs[0][0])), a1 = Math.max(a0 + 6e4, ...G.map((t) => Math.max(...t.segs.map(cuoi)))), W = a1 - a0, L = G.slice(-14);
      out.push(h('div', { class: 'the gantt' }, h('div', { class: 'gt' }, h('b', { text: 'Dòng thời gian' }), h('small', { text: `${gio(a0)} tới ${D.tasks.some((t) => t.segs.some((g) => !g[1])) ? 'bây giờ' : gio(a1)}` })), L.map((t) => { const r = p.proj.tasks.find((x) => x.id === t.id) || {}; return h('button', { class: 'gr', onclick: () => go(`#/p/${p.id}/${t.id}`) }, h('span', { text: '#' + r.no }), h('span', { class: 'gb' }, t.segs.map((g) => h('i', { class: g[2] ? 'pause' : g[1] ? (['err', 'ask', 'part'].includes(r.st) ? 'err' : 'done') : 'run', style: `left:${((g[0] - a0) / W * 100).toFixed(2)}%;width:${Math.max(1.2, (cuoi(g) - g[0]) / W * 100).toFixed(2)}%` })))); })));
    }
    const F = [...D.log.map((x) => ({ t: x.t, k: 'log', x: x.x })), ...D.board.map((x) => ({ t: x.t, k: 'tin', f: x.f, to: x.to, x: x.x, pk: x.k }))].sort((a, b) => b.t - a.t), nh = [['', 'Tất cả'], ['tin', `Tin nhắn (${D.board.length})`], ...(D.arbLog.length ? [['arb', `Arbiter (${D.arbLog.length})`]] : [])];
    out.push(h('div', { class: 'dirs loc' }, nh.map(([v, t]) => h('button', { class: 'chip suggestion' + (locFeed === v ? ' on' : ''), text: t, onclick: () => { locFeed = v; veLai(); } }))));
    if (locFeed === 'arb') out.push(D.arbLog.map((a) => h('div', { class: 'the dt' }, h('b', { text: 'Xem ' + ten(a.task) }), h('p', { text: a.cause }), a.acts.length ? h('div', { class: 'df' }, a.acts.map((y) => h('div', { text: '→ ' + y }))) : null, a.sid ? h('button', { class: 'btn t', text: 'Mở session của Arbiter', onclick: () => go('#/s/' + a.sid) }) : null)));
    else { const L = F.filter((x) => !locFeed || x.k === locFeed).slice(0, 80); out.push(L.length ? h('div', { class: 'feed' }, L.map((x) => (x.k === 'tin' ? h('div', { class: 'dt tin' + (x.f === 'user' ? ' toi' : '') }, h('small', { text: `${ten(x.f)} → ${ten(x.to)} · ${gio(x.t)}${x.pk === 'pause' ? ' · xin tạm dừng' : x.pk === 'resume' ? ' · cho chạy tiếp' : ''}` }), h('p', { text: x.x })) : h('div', { class: 'dt' }, h('small', { text: gio(x.t) }), h('p', { text: x.x.replace(/\bt[a-z0-9]{1,8}\b/g, (m) => (p.proj.tasks.some((q) => q.id === m) ? so(p, m) : m)) }))))) : h('p', { class: 'mut', style: 'padding:12px 2px', text: 'Chưa có gì.' })); }
    return out;
  }

  // ---------- tab Cài đặt ----------
  function tabCai(p, D) {
    const P = p.proj, B = (a, v, ok) => lam(p.id, a, { v }, ok), n = D.maxPar, vh = n >= D.unlim, moc = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20], ke = (d) => { const i = vh ? moc.length : moc.findIndex((x) => x >= n); const j = i + d; return j < 0 ? 1 : j >= moc.length ? D.unlim : moc[j]; }, tong = D.by.reduce((s, x) => s + x.k, 0) || 1;
    const cong = (t, phu, v, on) => h('button', { class: 'set ct', role: 'switch', 'aria-checked': v, onclick: on }, h('span', { class: 'sp' }, h('b', { text: t }), phu ? h('small', { class: 'mut', text: phu }) : null), h('span', { class: 'sw' + (v ? ' on' : '') }));
    return [h('div', { class: 'list' }, h('div', { class: 'set bd' }, h('span', { class: 'sp' }, h('b', { text: 'Task chạy cùng lúc' }), h('small', { class: 'mut', text: vh ? 'Mọi task đủ điều kiện chạy cùng lúc' : n > 1 ? `${D.tasks.filter((t) => t.cung.length).length}/${D.tasks.length} task ghép được với nhau` : 'Lần lượt từng task' })), h('button', { class: 'ib', 'aria-label': 'Bớt', disabled: n <= 1, onclick: () => B('setPar', ke(-1), 'Đã đổi') }, '−'), h('b', { class: 'so', text: vh ? '∞' : n }), h('button', { class: 'ib', 'aria-label': 'Thêm', disabled: vh, onclick: () => B('setPar', ke(1), 'Đã đổi') }, '+')),
      cong('Gần hết giới hạn 5 giờ thì chạy từng task', 'Từ 85% trở lên', D.limitReduce, () => B('setLimit', !D.limitReduce, 'Đã đổi')), cong('Chờ giới hạn 5 giờ hồi rồi mới chạy', D.trig.type === 'at' ? 'Đang hẹn: ' + D.trig.text : '', D.trig.type === 'reset5', () => B('setTrig', D.trig.type === 'reset5' ? 'now' : 'reset5', 'Đã đổi'))),
      h('div', { class: 'sec grp-head', text: 'Khi một task tắc' }), khoa('setArb') ? h('p', { class: 'mut', text: `Đang để: ${(D.arbs.find((x) => x.k === D.arb) || {}).n}. Đổi trên máy tính (đang tắt duyệt từ điện thoại).` }) : h('div', { class: 'pick' }, D.arbs.map((x) => h('button', { class: 'opt' + (x.k === D.arb ? ' on' : ''), 'aria-pressed': x.k === D.arb, onclick: () => x.k !== D.arb && B('setArb', x.k, 'Arbiter: ' + x.n) }, h('span', { class: 'mk' }, I('check', 14, 3)), h('span', {}, h('b', { text: x.n }), h('small', { text: x.d }))))),
      h('div', { class: 'sec grp-head', text: 'Model' }), h('div', { class: 'the pad' }, h('div', { class: 'mdl' }, D.by.map((x) => h('i', { class: 'm-' + x.m.toLowerCase(), style: `flex:${x.k}` }))), h('div', { class: 'mdn' }, D.by.map((x) => h('span', { class: 'm-' + x.m.toLowerCase(), text: `${x.m} ${x.k}` }))), D.save ? h('p', { class: 'mut', text: `Rẻ hơn khoảng ${D.save}% so với chạy hết bằng Opus.` }) : null, D.tasks.some((t) => t.adv) ? h('button', { class: 'btn w', style: 'margin-top:10px', text: `Đổi theo ${D.tasks.filter((t) => t.adv).length} gợi ý từ số liệu cũ`, onclick: (e) => lam(p.id, 'advTake', {}, 'Đã đổi', e) }) : null),
      h('div', { class: 'sec grp-head', text: 'Về Plan này' }), h('div', { class: 'list' }, h('div', { class: 'set' }, h('b', { text: 'Mục tiêu' }), h('p', { class: 'mut', text: P.goal || '(không ghi)' })), h('div', { class: 'set' }, h('b', { text: 'Thư mục' }), h('p', { class: 'mut', style: 'overflow-wrap:anywhere', text: D.dir })), h('div', { class: 'set' }, h('b', { text: 'Quyền khi chạy' }), h('p', { class: 'mut', text: D.mode + '. Chỉ đổi được trên máy tính.' }))),
      h('div', { class: 'sec grp-head', text: 'Tệp' }), h('div', { class: 'list' }, [['plan', 'Bản Plan'], ['context', 'Bối cảnh chung cho mọi task'], ['board', 'Tin nhắn giữa các task'], ...(D.rep ? [['arbiter', 'Báo cáo tự xử lý']] : [])].map(([k, t]) => h('button', { class: 'it', onclick: () => tep(p, k, '', k + '.md') }, h('span', { class: 'ft' }, I('file', 20)), h('span', { class: 'b' }, h('span', { class: 't', text: k + '.md' }), h('span', { class: 'm', text: t })), I('right', 16))))];
  }

  // =====================================================================
  // MỘT TASK
  // =====================================================================
  const moChu = new Set(); let henSua = 0;
  function motTask(p, id) {
    const P = p.proj, t = P.tasks.find((x) => x.id === id), c = CT.get(p.id), d = c && c.d && c.d.tasks.find((x) => x.id === id); if (!t) return { bar: dau(p.name, 'Task'), body: [h('div', { class: 'empty', text: 'Task này không còn trong Plan.' })] };
    const i = P.tasks.indexOf(t), B = nut(p.id), T = { task: id }, sua = !!(d && d.edit) && !khoa('taskEdit'), den = (x) => x && location.replace(`#/p/${p.id}/${x.id}`), ms = msTask(t), ghi = (set, ok) => lam(p.id, 'taskEdit', { task: id, set }, ok || 'Đã sửa');
    const acts = [], cho = !['run', 'done', 'skip'].includes(t.st);
    if (t.st === 'run') acts.push(h('button', { class: 'btn p primary', onclick: () => nhan(p, t) }, I('mail', 19), 'Nhắn task này'), t.giu ? B('Cho chạy tiếp', 'taskGo', T) : B('Tạm dừng', 'taskPause', T));
    else if (t.giu) acts.push(B('Cho chạy tiếp', 'taskGo', T, 'p', 'Task được chạy tiếp')); else if (t.st === 'wait' && P.approved) acts.push(B('Giữ lại, chưa cho chạy', 'taskPause', T));
    if (['ask', 'err', 'part', 'pause'].includes(t.st)) { if (t.st === 'ask') acts.push(B('Coi như xong', 'taskDone', T, 'p')); if (t.st === 'part' && t.sid) acts.push(B('Làm tiếp', 'taskCont', T, 'p')); if (P.approved) acts.push(B('Nhờ Arbiter xem', 'arbCall', T, '', 'Arbiter đang xem')); }
    if (t.st !== 'run' && t.st !== 'wait') acts.push(B('Chạy lại', 'taskRetry', { ...T, only: true }, t.st === 'err' ? 'p' : '', 'Đã đặt lại, chạy khi Plan chạy tiếp')); if (t.st === 'wait') acts.push(h('button', { class: 'btn', onclick: () => nhan(p, t) }, I('mail', 19), 'Để lại lời nhắn'));
    if (t.sid) acts.push(S1(t.sid, 'Mở session')); if (t.st !== 'wait') acts.push(h('button', { class: 'btn', text: 'Handoff', onclick: () => tep(p, 'handoff', id, 'Handoff của task ' + t.no) })); if (cho) acts.push(h('button', { class: 'btn d', text: 'Bỏ qua', onclick: () => hoi('Bỏ qua task này?', 'Plan chạy tiếp mà không có nó. Lấy lại bằng nút Chạy lại.', 'Bỏ qua', () => lam(p.id, 'taskSkip', { ...T, only: true }, 'Đã bỏ qua')) }));
    const khoi = (ten, noi, nutPhai) => h('section', { class: 'khoi hang' }, h('div', { class: 'kt' }, h('b', { class: 'grp-head', text: ten }), h('span', { class: 'sp' }), nutPhai), noi), nutSua = (fn) => (sua ? h('button', { class: 'btn t', onclick: fn }, I('pen', 16), 'Sửa') : null);
    const dai1 = (ten, chu, dai2) => { const k = id + ten, mo = moChu.has(k), m = h('div', { class: 'a md' + (dai2 && !mo ? ' cat' : '') }); md(m, chu); return [m, dai2 ? h('button', { class: 'btn t', text: mo ? 'Thu gọn' : 'Xem hết', onclick: () => { mo ? moChu.delete(k) : moChu.add(k); veLai(); } }) : null]; };
    const seg = (L, v, k, e5) => h('div', { class: 'seg' + (e5 ? ' e5' : ''), role: 'group' }, L.map((x) => h('button', { class: x.v === v ? 'on' : '', 'aria-pressed': x.v === v, disabled: !sua, text: x.n, onclick: () => { if (x.v === d[k]) return; d[k] = x.v; veLai(); clearTimeout(henSua); henSua = setTimeout(() => ghi({ m: d.m, e: d.e }, 'Đã đổi model'), 700); } })));
    const lk = (x) => { const y = P.tasks.find((q) => q.id === x); return y ? h('button', { class: 'chip suggestion', onclick: () => den(y) }, `#${y.no} ${cut(y.title, 34)}`) : null; }, sauNo = c && c.d ? c.d.tasks.filter((x) => x.deps.includes(id)).map((x) => x.id) : [];
    const cong = (ten, phu, k) => h('button', { class: 'set ct', role: 'switch', 'aria-checked': d[k], disabled: !sua, onclick: () => ghi({ [k]: !d[k] }) }, h('span', { class: 'sp' }, h('b', { text: ten }), h('small', { class: 'mut', text: phu })), h('span', { class: 'sw' + (d[k] ? ' on' : '') }));
    const tin = c && c.d ? c.d.board.filter((x) => x.f === id || x.to === id).slice(-10).reverse() : [], ten = (x) => (x === 'user' ? 'Bạn' : x === 'arbiter' ? 'Arbiter' : x === 'all' ? 'tất cả' : so(p, x));
    return { bar: dau(p.name, `Task ${t.no}/${P.tasks.length}`, [h('button', { class: 'ib', 'aria-label': 'Task trước', disabled: !i, onclick: () => den(P.tasks[i - 1]) }, I('back', 21)), h('button', { class: 'ib', 'aria-label': 'Task sau', disabled: i === P.tasks.length - 1, onclick: () => den(P.tasks[i + 1]) }, I('right', 21))]), body: [
      h('section', { class: 'dau hang' }, h('div', { class: 'dau1' }, dauTask(t), h('span', { class: 'pill' + (t.st === 'run' ? ' run' : t.st === 'done' ? ' ok' : ['ask', 'err', 'part'].includes(t.st) ? ' wait' : ''), text: t.giu && t.st === 'wait' ? 'Đang giữ lại' : TS[t.st] || t.st }), h('span', { class: 'sp' }), sua ? h('button', { class: 'ib', 'aria-label': 'Đổi tên', onclick: () => go1('Tên task', { v: t.title, rows: 2, ok: 'Lưu', fn: (v) => ghi({ title: v }) }) }, I('pen', 19)) : null), h('h2', { class: 'tt', text: t.title }), t.why ? h('p', { class: 'mut', text: t.why }) : null,
        t.st === 'run' ? h('div', { class: 'live2' }, KI.dai('task'), h('div', { class: 'st' }, h('span', { class: 'el', 'data-act': id, text: t.act || 'Đang suy nghĩ' }), t.since ? h('span', { class: 'tm', 'data-since': t.since - (t.ms || 0), text: dur(ms) }) : null), d && d.chk ? h('div', { class: 'code', text: d.chk }) : null) : null,
        d ? [d.giu.map((g) => h('p', { class: 'canh', text: `${P.tasks.some((x) => x.id === g.by) ? `Đang bị ${so(p, g.by)} giữ` : g.by === 'arbiter' ? 'Arbiter đang giữ' : 'Bạn đang giữ'}: ${g.r}` })), d.left ? h('p', { class: 'canh', text: 'Để lại cho bạn: ' + d.left }) : null, d.arb ? h('p', { class: 'mut', text: 'Arbiter đang tìm nguyên nhân.' }) : null] : null, h('div', { class: 'btns' }, acts)),
      !d ? (c && c.loi ? h('p', { class: 'mut', text: c.loi }) : xuong()) : [
        h('div', { class: 'oss the' }, t.cost ? oSo(usd(t.cost), 'đã dùng') : d.est ? oSo('≈ ' + usd(d.est.cost), 'ước tính', `${usd(d.est.lo)} tới ${usd(d.est.hi)}`) : null, ms > 6e4 ? oSo(phut(ms / 6e4), 'đã chạy') : d.est && d.est.min ? oSo('≈ ' + phut(d.est.min), 'thời gian') : null, oSo(d.size + '/5', 'độ lớn'), d.segs.length > 1 ? oSo(d.segs.filter((g) => !g[2]).length, 'lượt chạy') : null, sua ? null : oSo(t.model, t.effort || 'model'), d.acc2 ? oSo(d.acc2 === 'có' ? 'Đạt' : d.acc2, 'tiêu chí') : null),
        !sua && !d.adv ? null : khoi('Model và effort', [seg(c.d.models, d.m, 'm'), h('div', { style: 'height:8px' }), seg(c.d.efforts, d.e, 'e', 1), d.adv ? h('div', { class: 'goi' }, h('p', { text: `Số liệu cũ gợi ý ${d.adv.to}${d.adv.k === 'down' ? `, rẻ hơn khoảng ${usd(d.adv.save)}` : ', chắc hơn'}.` }), h('p', { class: 'mut', text: d.adv.x }), h('div', { class: 'btns' }, B('Đổi', 'advTake', T, 'p', 'Đã đổi'), B('Giữ như cũ', 'advSkip', T))) : null]),
        khoi('Việc phải làm', dai1('p', d.prompt || '(chưa có nội dung)', d.prompt.length > 520), nutSua(() => go1('Việc phải làm', { v: d.prompt, rows: 12, ok: 'Lưu', fn: (v) => ghi({ prompt: v }) }))), khoi('Thế nào là xong', dai1('a', d.acc || '(không ghi)', d.acc.length > 520), nutSua(() => go1('Thế nào là xong', { v: d.acc, rows: 5, ok: 'Lưu', trong: 1, fn: (v) => ghi({ acc: v }) }))),
        d.deps.length || sauNo.length || d.cung.length || sua ? khoi('Thứ tự', [d.deps.length ? [h('small', { class: 'mut', text: 'Chạy sau' }), h('div', { class: 'chs' }, d.deps.map(lk))] : h('small', { class: 'mut', text: 'Không phải chờ task nào' }), sauNo.length ? [h('small', { class: 'mut', text: 'Xong thì mở đường cho' }), h('div', { class: 'chs' }, sauNo.map(lk))] : null, d.cung.length ? [h('small', { class: 'mut', text: 'Chạy cùng lúc được với' }), h('div', { class: 'chs' }, d.cung.map(lk))] : null, d.trung.length ? h('p', { class: 'canh', text: `Trùng Scope với ${d.trung.map((x) => so(p, x)).join(', ')} nên không chạy cùng lúc.` }) : null], sua ? h('button', { class: 'btn t', onclick: () => chonSau(p, t, d) }, I('pen', 16), 'Sửa') : null) : null,
        khoi('Phạm vi tệp', d.touches.length ? h('div', { class: 'chs' }, d.touches.map((g) => h('code', { class: 'sc', text: g }))) : h('p', { class: 'mut', text: 'Chưa khai báo, coi như có thể đụng mọi tệp.' })),
        h('div', { class: 'list hang' }, cong('Dừng để tôi xem sau task này', 'Plan chờ bạn bấm mới chạy tiếp', 'cp'), cong('Cho chạy cùng lúc với task khác', 'Chỉ khi Scope không chồng nhau', 'par'), cong('Nối tiếp session của task trước', 'Nhớ hết việc task trước đã làm, tốn context hơn', 'cont')),
        tin.length ? khoi('Tin nhắn', h('div', { class: 'feed' }, tin.map((x) => h('div', { class: 'dt tin' + (x.f === 'user' ? ' toi' : '') }, h('small', { text: `${ten(x.f)} → ${ten(x.to)} · ${gio(x.t)}` }), h('p', { text: x.x }))))) : null,
        d.segs.length ? khoi('Các lần chạy', h('div', { class: 'feed' }, [...d.segs].reverse().map((g) => h('div', { class: 'dt' }, h('small', { text: `${gio(g[0])} tới ${g[1] ? gio(g[1]) : 'bây giờ'}` }), h('p', { text: `${g[2] ? 'Tạm dừng' : 'Chạy'} ${phut(((g[1] || Date.now()) - g[0]) / 6e4)}` }))))) : null,
        t.st === 'wait' && sua ? h('button', { class: 'btn t', style: 'color:var(--err)', onclick: () => hoi('Xoá task này?', 'Task biến mất khỏi Plan, các task chờ nó sẽ không phải chờ nữa.', 'Xoá', async () => { if (await lam(p.id, 'taskDel', T, 'Đã xoá')) back(); }) }, I('rac', 18), 'Xoá task') : null] ] };
  }
  function chonSau(p, t, d) {
    const on = new Set(d.deps), box = h('div', { class: 'pick' }), ve = () => box.replaceChildren(...p.proj.tasks.filter((x) => x.id !== t.id).map((x) => h('button', { class: 'opt sq' + (on.has(x.id) ? ' on' : ''), 'aria-pressed': on.has(x.id), onclick: () => { on.has(x.id) ? on.delete(x.id) : on.add(x.id); ve(); } }, h('span', { class: 'mk' }, I('check', 14, 3)), h('span', { text: `#${x.no} ${x.title}` })))); ve();
    sheet('Task này chạy sau', [box, h('button', { class: 'btn p primary w', style: 'margin-top:14px', text: 'Lưu', onclick: async () => { if (await lam(p.id, 'taskEdit', { task: t.id, set: { deps: [...on] } }, 'Đã sửa')) closeSheet(); } })]);
  }
  function themTask(p) {
    const P = p.proj, o = { phase: (P.phases[P.phases.length - 1] || { ph: 1 }).ph, m: 'sonnet', e: 'medium' }, ti = h('input', { class: 'fld', placeholder: 'Tên task', 'aria-label': 'Tên task' }), pr = h('textarea', { class: 'fld', rows: 6, placeholder: 'Việc phải làm, viết đủ để Claude làm mà không cần hỏi lại', 'aria-label': 'Việc phải làm', style: 'margin-top:9px' }), ac = h('textarea', { class: 'fld', rows: 2, placeholder: 'Thế nào là xong (có thể để trống)', 'aria-label': 'Thế nào là xong', style: 'margin-top:9px' }), ok = h('button', { class: 'btn p primary w', style: 'margin-top:16px', text: 'Thêm vào Plan' });
    const nhom = (L, k, e5) => { const g = h('div', { class: L.length > 5 || k === 'phase' ? 'dirs' : 'seg' + (e5 ? ' e5' : '') }), ve = () => g.replaceChildren(...L.map(([v, n]) => h('button', { class: (g.className === 'dirs' ? 'chip suggestion ' : '') + (o[k] === v ? 'on' : ''), text: n, onclick: () => { o[k] = v; ve(); } }))); ve(); return g; };
    ok.onclick = async () => { if (!ti.value.trim()) return ti.focus(); if (!pr.value.trim()) return pr.focus(); ok.disabled = true; if (await lam(p.id, 'taskAdd', { set: { title: ti.value.trim(), prompt: pr.value.trim(), acc: ac.value.trim(), ...o } }, 'Đã thêm task')) closeSheet(); else ok.disabled = false; };
    sheet('Thêm task', [ti, pr, ac, P.phases.length > 1 ? [h('div', { class: 'lb', text: 'Giai đoạn' }), nhom(P.phases.map((x) => [x.ph, x.name]), 'phase')] : null, h('div', { class: 'lb', text: 'Model' }), nhom([['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus'], ['fable', 'Fable']], 'm'), h('div', { style: 'height:8px' }), nhom([['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra'], ['max', 'Max']], 'e', 1), ok]);
  }

  // ---------- lịch chạy (Plan không chia task) ----------
  const MO = new Set();
  function motLich(p) {
    const B = nut(p.id), x = pct(p), run = ['running', 'waiting'].includes(p.state) || (p.state === 'paused' && p.resumeAt);
    return { bar: dau(p.trig, p.name), body: [h('section', { class: 'dau hang' }, h('div', { class: 'dau1' }, h('h2', {}, String(x.d), h('small', { text: `/${x.n} bước xong` })), h('span', { class: 'sp' }), pill(p)), dai(p, true), run ? KI.dai('lich') : null, h('p', { class: 'mut', text: [p.status, p.note].filter(Boolean).join(' · ') }), h('div', { class: 'btns' }, p.missed ? [B('Chạy bù ngay', 'missedRun', null, 'p'), B('Bỏ qua lần này', 'missedSkip')] : [run ? B('Dừng', 'stop', null, '', 'Đã dừng') : B(p.state === 'paused' ? 'Chạy tiếp' : 'Chạy ngay', 'run', null, 'p', 'Đang chạy'), B(p.on ? 'Tắt Plan' : 'Bật Plan', 'toggle', null, '', p.on ? 'Đã tắt' : 'Đã bật')])),
      h('div', { class: 'sec grp-head', text: 'Các bước' }), h('div', { class: 'list' }, p.steps.map((s, i) => { const k = p.id + i, mo = MO.has(k); return h('div', { class: 'tk s-' + s.st }, h('button', { 'aria-expanded': mo, onclick: () => { mo ? MO.delete(k) : MO.add(k); veLai(); } }, dauTask({ ...s, no: i + 1 }), h('span', { class: 'tkb' }, h('span', { class: 'tkt' + (mo ? '' : ' ba'), text: s.prompt || '(chưa có nội dung)' }), h('span', { class: 'mut', text: [TS[s.st] || '', s.where, s.model, s.cond].filter(Boolean).join(' · ') }))), s.sid ? h('button', { class: 'ib nh', 'aria-label': 'Mở session', onclick: () => go('#/s/' + s.sid) }, I('chat', 20)) : null); }))] };
  }
  return { ds, the, mot, moi };
};
