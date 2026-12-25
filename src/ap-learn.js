'use strict';
// Autopilot học từ các Plan đã chạy trên máy này: ước tính tiền / thời gian cho Plan mới và gợi ý model · effort.
// Logic thuần (không DOM): dùng cho giao diện (window.APLearn) và test. Chỉ giữ số liệu, không giữ prompt hay tên việc.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.APLearn = make();
})(typeof self !== 'undefined' ? self : this, () => {
  const W = { haiku: 1, sonnet: 20, opus: 40, fable: 100 };
  const EW = { low: 0.6, medium: 1, high: 1.6, xhigh: 2, max: 2.6 };
  const EFF = ['low', 'medium', 'high', 'xhigh', 'max'];
  const MIN = { 1: 6, 2: 10, 3: 20, 4: 35, 5: 55 };
  const CAP = 1500;
  const sz = (t) => Math.min(5, Math.max(1, Math.round(+t.size) || 2));
  const unit = (t) => (W[t.model] || 20) * (EW[t.effort] || 1) * sz(t);
  const unitM = (t) => MIN[sz(t)] * Math.sqrt(EW[t.effort] || 1);
  const qt = (a, q) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, lo = Math.floor(i); return s.length ? s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo) : 0; };
  const med = (a) => qt(a, 0.5);

  // ----- bản ghi -----
  const ENDED = ['done', 'ask', 'err', 'part', 'skip'];
  function recordsOf(plans) {
    const out = [];
    for (const p of plans || []) {
      if (!p || p.demo || p.kind !== 'project' || !p.proj) continue;
      for (const t of p.proj.tasks || []) {
        // task nối tiếp session cũ: tiền cộng dồn cả task trước nên không dùng được
        if (!t.sid || t.cont || !(t.cost > 0) || !ENDED.includes(t.st)) continue;
        const ms = (t.segs || []).filter((g) => g.k === 'run' && g.b).reduce((n, g) => n + (g.b - g.a), 0);
        out.push({ k: t.sid, p: p.id, m: t.model, e: t.effort, s: sz(t), c: Math.round(t.cost * 1000) / 1000, t: Math.round(ms / 6000) / 10, at: t.t1 || t.t0 || 0,
          ok: t.st === 'done' && (t.acc2 === 'có' || !t.acc2) && !(t.arbN > 0) && !(t.replans > 0) && !(t.tries > 1) ? 1 : 0, d: t.st === 'done' ? 1 : 0 });
      }
    }
    return out;
  }
  // số cũ (kể cả của Plan đã xoá) + số mới nhất của các Plan còn lại
  function merge(old, plans) {
    const by = new Map();
    for (const r of Array.isArray(old) ? old : []) if (r && r.k) by.set(r.k, r);
    for (const r of recordsOf(plans)) by.set(r.k, r);
    const a = [...by.values()];
    return a.length > CAP ? a.sort((x, y) => (x.at || 0) - (y.at || 0)).slice(-CAP) : a;
  }

  // ----- ước tính -----
  const asT = (r) => ({ model: r.m, effort: r.e, size: r.s });
  function model(recs) {
    const done = recs.filter((r) => r.d && r.c > 0);
    const cell = new Map(), byME = new Map(), byM = new Map();
    const add = (m, k, r) => { if (!m.has(k)) m.set(k, []); m.get(k).push(r); };
    for (const r of recs) add(cell, `${r.m}|${r.e}|${r.s}`, r);
    for (const r of done) { add(byME, `${r.m}|${r.e}`, r); add(byM, r.m, r); }
    return { n: done.length, all: done, cell, byME, byM };
  }
  // ô có ít mẫu thì kéo về phía suy ra từ ô gần nhất (cùng model + effort → cùng model → tất cả)
  function guess(M, t, val, u) {
    const pool = [M.byME.get(`${t.model}|${t.effort}`), M.byM.get(t.model), M.all].find((a) => a && a.filter((r) => val(r) > 0).length >= 4);
    if (!pool) return null;
    const use = pool.filter((r) => val(r) > 0), ratio = use.map((r) => Math.log(val(r) / u(asT(r))));
    const base = u(t) * Math.exp(med(ratio));
    const own = (M.cell.get(`${t.model}|${t.effort}|${sz(t)}`) || []).filter((r) => r.d && val(r) > 0).map((r) => Math.log(val(r)));
    const mid = Math.exp((own.length * (own.length ? med(own) : 0) + 3 * Math.log(base)) / (own.length + 3));
    const src = own.length >= 5 ? own : ratio, c = med(src);
    return { mid, lo: mid * Math.exp(qt(src, 0.2) - c), hi: mid * Math.exp(qt(src, 0.8) - c), mean: mid * src.reduce((s, x) => s + Math.min(6, Math.exp(x - c)), 0) / src.length, n: own.length };
  }
  function estimate(M, t) {
    if (!M || M.n < 5) return null;
    const c = guess(M, t, (r) => r.c, unit), m = guess(M, t, (r) => r.t, unitM);
    return c ? { cost: c.mid, lo: c.lo, hi: c.hi, mean: c.mean, min: m ? m.mid : 0, minMean: m ? m.mean : 0, n: c.n } : null;
  }
  // Độ lệch thật của từng Plan cũ so với cách đoán này: việc khác, repo khác thì cả Plan cùng đắt lên hoặc rẻ đi,
  // nên khoảng dao động lấy từ đây chứ không cộng sai số từng task (hẹp giả).
  function spread(M) {
    if (M.sp) return M.sp;
    const by = new Map();
    for (const r of M.all) { const x = by.get(r.p) || { n: 0, a: 0, g: 0 }, e = estimate(M, asT(r)); if (!e) continue; x.n++; x.a += r.c; x.g += e.mean; by.set(r.p, x); }
    const q = [...by.values()].filter((x) => x.n >= 3 && x.g > 0).map((x) => x.a / x.g);
    return (M.sp = q.length >= 4 ? { lo: Math.min(0.75, qt(q, 0.15)), hi: Math.max(1.35, qt(q, 0.9)) } : { lo: 0.5, hi: 1.8 });
  }
  // tổng cả Plan: cộng trung bình (không cộng trung vị — vài task luôn tốn hơn hẳn)
  function total(M, tasks) {
    let c = 0, k = 0, mins = 0;
    for (const t of tasks) { const e = estimate(M, t); if (!e) continue; k++; c += e.mean; mins += e.minMean; }
    if (!k) return null;
    const s = spread(M);
    return { cost: c, lo: c * s.lo, hi: c * s.hi, work: mins, k };
  }
  // thời gian thật khi chạy song song: giả lập lịch theo phase, deps và cặp được chạy cùng lúc
  function wall(tasks, dur, canPair, maxPar) {
    const left = new Set(tasks), done = new Set(), run = new Map(), ids = new Set(tasks.map((t) => t.id));
    let now = 0;
    for (let guard = 0; guard < 5000 && (left.size || run.size); guard++) {
      const ph = Math.min(...[...left, ...run.keys()].map((t) => +t.phase || 1));
      for (const t of [...left]) {
        if (run.size >= Math.max(1, maxPar) || (+t.phase || 1) !== ph) continue;
        if ((t.deps || []).some((d) => ids.has(d) && !done.has(d))) continue;
        if ([...run.keys()].some((o) => !canPair(o, t))) continue;
        left.delete(t); run.set(t, now + dur(t));
      }
      if (!run.size) { const t = [...left][0]; if (!t) break; left.delete(t); run.set(t, now + dur(t)); } // Plan sai deps: vẫn tính cho xong
      now = Math.min(...run.values());
      for (const [t, e] of [...run]) if (e <= now) { run.delete(t); done.add(t.id); }
    }
    return now;
  }

  // ----- gợi ý -----
  const rate = (a) => a.reduce((s, r) => s + r.ok, 0) / a.length;
  // Chỉ đổi effort trong cùng model: việc giao cho model mạnh thường khó hơn, so chéo model dễ kết luận sai —
  // chuyện đó để Orchestrator quyết với bảng số liệu trong tay.
  function advise(M, t) {
    if (!M || M.n < 10) return null;
    const get = (e) => (M.cell.get(`${t.model}|${e}|${sz(t)}`) || []);
    const i = EFF.indexOf(t.effort), cur = get(t.effort), curE = estimate(M, t);
    if (i < 0 || !curE) return null;
    if (cur.length >= 4 && rate(cur) <= 0.7) {
      const up = i < 3 && t.model !== 'haiku' ? { effort: EFF[i + 1] } : t.model === 'haiku' ? { model: 'sonnet' } : t.model === 'sonnet' ? { model: 'opus' } : null;
      if (up) return { kind: 'up', ...up, text: `${cur.length} task cỡ này chạy ${t.model} · ${t.effort} thì ${cur.filter((r) => !r.ok).length} task phải gỡ rối hoặc làm lại` };
    }
    for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
      const a = get(EFF[j]); if (a.length < 5) continue;
      const c = med(a.filter((r) => r.d).map((r) => r.c));
      if (rate(a) >= 0.9 && c > 0 && c <= curE.cost * 0.7) return { kind: 'down', effort: EFF[j], save: curE.cost - c, text: `${a.length} task cỡ này chạy ${t.model} · ${EFF[j]} đạt ngay ${Math.round(rate(a) * 100)}%, tốn khoảng $${c.toFixed(1)} thay vì $${curE.cost.toFixed(1)}` };
    }
    return null;
  }
  // bảng cho người xem và cho Orchestrator
  function table(M) {
    const rows = [];
    for (const [k, a] of M.cell) {
      const [m, e, s] = k.split('|'), d = a.filter((r) => r.d);
      if (d.length) rows.push({ m, e, s: +s, n: a.length, cost: med(d.map((r) => r.c)), min: med(d.filter((r) => r.t > 0).map((r) => r.t)), ok: rate(a) });
    }
    return rows.sort((x, y) => (W[x.m] || 0) - (W[y.m] || 0) || EFF.indexOf(x.e) - EFF.indexOf(y.e) || x.s - y.s);
  }
  function brief(M) {
    if (!M || M.n < 10) return '';
    const g = new Map();
    for (const r of table(M)) { const k = `${r.m} · ${r.e}`; if (!g.has(k)) g.set(k, []); g.get(k).push(`size ${r.s}: $${r.cost.toFixed(1)}${r.min >= 1 ? ` / ${Math.round(r.min)} phút` : ''}, đạt ngay ${Math.round(r.ok * 100)}% (${r.n} task)`); }
    return [...g].map(([k, a]) => `- ${k} — ${a.join('; ')}`).join('\n');
  }
  return { W, EW, recordsOf, merge, model, estimate, total, wall, advise, table, brief, unit };
});
