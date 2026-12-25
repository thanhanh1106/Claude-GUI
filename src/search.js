'use strict';
// Ctrl K tìm cả trong nội dung chat: dưới các session khớp tên là "Trong nội dung", bấm là mở đúng đoạn và tô sáng chữ tìm.
(() => {
  const api = window.api;
  const CG = window.CG;
  const { h, icon, toast } = CG;
  const S = () => CG.S;
  let cur = { q: '', groups: [], state: null, words: [] }, seq = 0, timer = 0, loading = false;

  function onInput(v) {
    const q = String(v || '').trim();
    clearTimeout(timer);
    if ((S().settings || {}).searchContent === false || q.length < 2) { seq++; loading = false; cur = { q: '', groups: [] }; return; }
    loading = true;
    timer = setTimeout(async () => {
      const me = ++seq;
      const r = await api.searchContent(q, 25, 3).catch((e) => ({ error: e.message, groups: [] }));
      if (me !== seq) return;
      loading = false;
      cur = { ...r, q };
      CG.app.renderSidebar();
    }, 220);
  }
  const hidden = () => { const a = CG.nb ? CG.nb.hiddenSids() : null, b = CG.btw ? CG.btw.hiddenSids() : null; return (id) => !!((a && a.has(id)) || (b && b.has(id))); };
  const ago = (t) => { const d = (Date.now() - t) / 60e3; return d < 60 ? Math.max(1, Math.round(d)) + ' ph' : d < 1440 ? Math.round(d / 60) + ' giờ' : new Date(t).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }); };
  function section(list, q) {
    if ((S().settings || {}).searchContent === false || q.length < 2 || (S().settings.sbTab || 'local') !== 'local' && CG.remote && CG.remote.machines && CG.remote.machines().length) return;
    const hid = hidden();
    const gs = cur.q === q ? (cur.groups || []).filter((g) => !hid(g.sid)) : [];
    const st = cur.state;
    list.append(h('div', { class: 'grp-head srch-head' }, icon('search', 13), h('span', { class: 'g-name', text: 'Trong nội dung' }), loading || cur.q !== q ? h('span', { class: 'spinner' }) : h('span', { class: 'g-count', text: gs.length || '' })));
    if (cur.q === q && !loading) {
      if (cur.error) list.append(h('div', { class: 'sess-empty', text: 'Chưa tìm được trong nội dung: ' + cur.error }));
      else if (!gs.length) list.append(h('div', { class: 'sess-empty', text: `Không có đoạn chat nào chứa “${q}”.` }));
      if (st && st.busy && st.total > 3) list.append(h('div', { class: 'srch-idx', text: `Đang đọc các session cũ (${st.done}/${st.total}) — kết quả có thể chưa đủ` }));
    }
    const all = new Map(S().all.map((x) => [x.id, x]));
    for (const g of gs) {
      const it = all.get(g.sid);
      if (!it) continue;
      list.append(h('button', { class: 'srch-s ellipsis', title: `${it.title}\n${it.cwd}`, onclick: () => jump(it, g.hits[0]) }, it.title));
      for (const x of g.hits) list.append(h('button', { class: 'srch-h', title: 'Mở đúng đoạn này', onclick: () => jump(it, x) },
        h('span', { class: 'srch-t' }, x.pre, h('mark', { text: x.hit }), x.post), h('span', { class: 'srch-m', text: `${x.role === 'u' ? 'Bạn' : 'Claude'} · ${ago(x.t)}` })));
      if (g.n > g.hits.length) list.append(h('div', { class: 'srch-more', text: `và ${g.n - g.hits.length} đoạn nữa trong session này` }));
    }
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // mở session rồi dựng dần lịch sử cũ tới khi thấy đoạn cần tìm
  async function jump(it, hit) {
    const words = cur.words || [];
    if (CG.sched && CG.sched._U && CG.sched._U.open) CG.sched.close();
    const conv = await CG.app.openSession(it);
    const find = () => conv.root.querySelector(`[data-uuid="${CSS.escape(hit.uuid)}"]`);
    const t0 = Date.now();
    let el = find(), told = false;
    while (!el && S().active === conv && Date.now() - t0 < 25000 && (conv.hasOlder() || conv.olderLoading || conv.remoteBusy)) {
      if (!told && Date.now() - t0 > 700) { told = true; toast('Đoạn này nằm xa trong lịch sử, đang tải tới…'); }
      if (conv.hasOlder() && !conv.remoteBusy) conv.renderOlder(300);
      await sleep(conv.remoteBusy || conv.olderLoading ? 40 : 0);
      el = find();
    }
    if (S().active !== conv) return;
    if (!el) return toast('Không thấy đoạn này trong phần hiển thị được (có thể nằm trước lần nén context).', true);
    S().stick = false;
    // tin dài hơn màn hình: canh theo đúng chữ tìm, không canh theo giữa tin
    const first = mark(el, words), box = CG.$('#scroller');
    const go = () => {
      const r = first && first.startContainer.isConnected ? first.getBoundingClientRect() : null;
      if (!r || !box || (!r.height && !r.width)) return el.scrollIntoView({ block: 'center' });
      const b = box.getBoundingClientRect();
      box.scrollTop += r.top - b.top - b.height * 0.36;
    };
    go(); requestAnimationFrame(() => { go(); setTimeout(go, 120); });
    el.classList.remove('hit-flash'); void el.offsetWidth; el.classList.add('hit-flash');
    setTimeout(() => el.classList.remove('hit-flash'), 2600);
  }
  const fold = (s) => [...s].map((c) => (c === 'đ' || c === 'Đ' ? 'd' : c.length === 1 ? c.normalize('NFD')[0].toLowerCase() : c)).join('');
  // tô chữ bằng CSS Custom Highlight (không đụng vào DOM của tin nhắn)
  function mark(el, words) {
    const rs = [], phrase = words.join(' ');
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    const run = (needle) => { for (const n of nodes) { const F = fold(n.data); if (F.length !== n.data.length) continue; for (let i = F.indexOf(needle); i >= 0 && rs.length < 300; i = F.indexOf(needle, i + needle.length)) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + needle.length); rs.push(r); } } };
    if (phrase) run(phrase);
    if (!rs.length) for (const w of words) if (w.length > 1) run(w);
    if (window.Highlight && CSS.highlights) CSS.highlights.set('cg-search', new Highlight(...rs));
    return rs[0] || null;
  }
  CG.search = { onInput, section, jump, clearMark: () => CSS.highlights && CSS.highlights.delete('cg-search') };
})();
