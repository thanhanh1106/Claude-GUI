'use strict';
// Trang Cài đặt › Plugin: danh sách đã cài, thêm plugin bằng cách dán link (kho GitHub hoặc trang web, app tự quét) / thư mục / tìm trên buildwithclaude.com.
// "Mod" là loại plugin có phần vẽ lên giao diện; các tên mods-* trong mã là tên cũ của cả mục này.
// Trước khi cài luôn có màn soi: plugin chạy lệnh gì, đọc gì, gọi đi đâu. Có mục đáng ngại thì phải tự tay đánh dấu mới cài được.
(() => {
  const api = window.api, CG = window.CG;
  const { h, icon, toast, confirmDialog, modal } = CG;
  const S = () => CG.S;
  const call = async (name, ...a) => { const r = await api.mods(name, ...a); if (!r || !r.ok) throw new Error((r && r.error) || 'Không rõ lỗi'); return r.v; };
  const shortUrl = (u) => String(u || '').replace(/^https:\/\/(www\.)?/, '');
  const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  // ---------- Diễn giải những gì mod dùng tới ----------
  // mức 2 = đụng tới máy / mạng / nội dung làm việc; 1 = nên biết; 0 = chỉ hiển thị
  const CALLS = [
    [/^process\./, 2, 'Chạy chương trình trên máy bạn'], [/^fs\.(write|append|remove|delete|rm|move|copy|mkdir|edit)/, 2, 'Ghi hoặc xoá tệp trên máy'], [/^fs\./, 2, 'Đọc tệp trên máy'], [/^(net|http|fetch|web)\b/, 2, 'Kết nối mạng'], [/^mcp\./, 2, 'Gọi công cụ MCP'],
    [/^(session\.(send|prompt|submit)|prompt\.)/, 2, 'Tự gửi câu lệnh vào session'], [/^model\./, 2, 'Tự gọi model Claude (tốn hạn mức của bạn)'], [/^agent\./, 1, 'Đăng ký subagent'], [/^tool\./, 1, 'Thêm công cụ cho Claude dùng'], [/^(session|transcript|messages?|git)\./, 1, 'Đọc thông tin session làm việc'],
    [/^env\./, 1, 'Đọc biến môi trường'], [/^audio\./, 1, 'Phát âm thanh'], [/^command\./, 0, 'Thêm lệnh /'], [/^theme\./, 0, 'Đặt màu và cảnh nền'], [/^ui\./, 0, 'Vẽ thêm lên giao diện'], [/^(state|store|clock|config|options?|log|random|crypto)\./, 0, 'Lưu ghi nhớ riêng, hẹn giờ'],
  ];
  const EVENTS = [[/^prompt\.submit/, 2, 'Đọc và có thể sửa câu bạn gửi'], [/^prompt\.compose/, 2, 'Sửa chỉ dẫn hệ thống của Claude'], [/^tool\.(call|result)/, 2, 'Xem, chặn hoặc sửa các công cụ Claude gọi'], [/^permission/, 2, 'Can thiệp vào phần xin quyền'], [/^(model|api|message|assistant|stream)/, 1, 'Đọc câu trả lời của Claude'], [/^(session|turn|command|ui|config|theme|clock)/, 0, '']];
  function risks(r) {
    const out = new Map(), put = (lv, t, d) => { const o = out.get(t) || { lv, t, d: new Set() }; o.lv = Math.max(o.lv, lv); if (d) o.d.add(d); out.set(t, o); };
    for (const c of r.uses.calls) { const x = CALLS.find(([re]) => re.test(c)); put(x ? x[1] : 1, x ? x[2] : 'Dùng chức năng khác của Claude Code', x && !x[1] ? '' : '$.' + c); }
    for (const e of r.uses.events) { const x = EVENTS.find(([re]) => re.test(e)); if (!x) put(1, 'Theo dõi sự kiện khác', e); else if (x[2]) put(x[1], x[2], x[1] ? e : ''); }
    for (const x of r.uses.hosts) put(2, 'Kết nối mạng', x); for (const x of r.uses.env) put(1, 'Đọc biến môi trường', x);
    for (const x of r.shell) put(2, 'Chạy lệnh trên máy khi có sự kiện', x.on + ': ' + x.cmd); for (const x of r.mcp) put(2, 'Chạy hoặc nối tới máy chủ MCP', x.name + ': ' + x.cmd);
    for (const x of r.lsp || []) put(2, 'Chạy máy chủ ngôn ngữ (LSP) khi mở tệp mã', x.name + ': ' + x.cmd);
    if (r.bins.length) put(2, 'Có kèm tệp chạy được', r.bins.join(', '));
    const T = { skill: 'Thêm skill (chỉ dẫn cho Claude)', 'lệnh': 'Thêm lệnh /', 'agent': 'Thêm subagent' }; for (const t of r.tags) if (T[t]) put(t === 'skill' || t === 'agent' ? 1 : 0, T[t], '');
    return [...out.values()].map((x) => ({ ...x, d: [...x.d] })).sort((a, b) => b.lv - a.lv);
  }

  // ---------- Quét link → danh sách → soi → cài ----------
  // src: chữ người dùng dán, hoặc nguồn cụ thể { mk, name } / { url, path, sha, name } / { stage, name } do main đưa ra
  const norm = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const tagsOf = (p) => (p.tags || []).map((t) => h('span', { class: 'md-tag', text: t }));
  const PAGE = 80;
  async function openRepo(src0, name0) {
    let m = null, stage = null, alive = true; const box = h('div', { class: 'md-box' }), foot = h('div', { class: 'modal-actions' });
    const free = () => { if (stage) call('drop', stage.id).catch(() => {}); stage = null; };
    const end = () => { alive = false; free(); m.close(); };
    const live = () => alive && box.isConnected; // bấm ra ngoài khung cũng là đóng
    const wait = (t) => { box.replaceChildren(h('div', { class: 'md-wait' }, h('span', { class: 'spinner' }), ' ' + t)); foot.replaceChildren(h('button', { class: 'btn', text: 'Hủy', onclick: end })); };
    const bad = (e, back) => { box.replaceChildren(h('div', { class: 'banner error', text: e.message })); foot.replaceChildren(back ? h('button', { class: 'btn', text: 'Quay lại', onclick: back }) : '', h('button', { class: 'btn', text: 'Đóng', onclick: end })); };
    m = modal('Thêm plugin', h('div', {}, box, foot), [], { cls: 'wide md-modal' });
    load(src0, name0, null);
    async function load(src, name, back) {
      wait(typeof src === 'string' && /^https:/i.test(src) && !/github\.com/i.test(src) ? 'Đang quét trang tìm plugin…' : 'Đang tải plugin về chỗ tạm để xem trước…');
      let r; try { r = await call('fetch', src); } catch (e) { return live() && bad(e, back); }
      if (!live()) { if (!r.page) call('drop', r.id).catch(() => {}); return; }
      if (r.page) return scanList(r);
      stage = r; const w = norm(name || r.want), L = r.plugins, hit = w && (L.find((p) => p.name === (name || r.want)) || L.find((p) => norm(p.name) === w));
      if (hit && !hit.extOnly) return look(hit.name, back); if (hit && hit.can) return load({ stage: r.id, name: hit.name }, hit.name, back);
      if (L.length === 1 && !L[0].extOnly) return look(L[0].name, back);
      const items = L.map((p) => ({ name: p.name, desc: p.can ? p.desc : 'Plugin này dùng kiểu cài riêng, app chưa hỗ trợ.', tags: p.tags, installed: p.installed, no: !p.can, where: p.ext ? shortUrl(p.ext) : '', local: !p.extOnly, src: { stage: r.id, name: p.name } }));
      list({ head: `Kho ${shortUrl(r.from)} có ${L.length} plugin.`, items, keep: r, back });
    }
    // trang web / README: phần chưa rõ thì hỏi dần từng kho, danh sách dài ra trong lúc kiểm tra
    function scanList(r) {
      const st = { head: '', items: r.items, todo: r.repos.slice(), all: r.repos.length, errs: 0, page: true };
      const say = () => { const n = st.items.length, k = st.all - st.todo.length; st.busy = st.run > 0; st.head = (r.readme ? `${r.title} không phải plugin mà là danh sách link. ` : '') + (st.busy ? `Đang kiểm tra ${k}/${st.all} kho trên trang, đã thấy ${n.toLocaleString('vi')} plugin…` : n ? `Thấy ${n.toLocaleString('vi')} plugin${st.all ? ` trong ${st.all} kho được nhắc tới` : ''}.` : 'Đã kiểm tra hết link trên trang, không kho nào là plugin của Claude Code. Có thể trang chỉ nói về skill hoặc máy chủ MCP lẻ.') + (!st.busy && st.errs ? ` ${st.errs} kho không kiểm tra được vì lỗi mạng.` : '') + (r.more ? ` Trang quá nhiều link nên bỏ qua ${r.more} kho cuối.` : ''); };
      st.run = st.todo.length ? 2 : 0; say(); list(st);
      const work = async () => { while (alive && st.todo.length && m.box.isConnected) { const part = st.todo.splice(0, 20); try { const x = await call('probe', part), have = new Set(st.items.map((y) => y.where + '/' + y.name)); st.items.push(...x.items.filter((y) => !have.has(y.where + '/' + y.name))); st.errs += x.errs; } catch { st.errs += part.length; } say(); if (st.paint) st.paint(); } st.run--; say(); if (st.paint) st.paint(); };
      if (st.run) { work(); work(); }
    }
    function list(st) {
      if (stage !== st.keep) free(); stage = st.keep || null;
      const again = () => list(st), head = h('p', { class: 'modal-text' }), q = h('input', { type: 'search', class: 'text-input', placeholder: 'Lọc theo tên, mô tả, loại hoặc tên kho…', spellcheck: 'false' }), L = h('div', { class: 'md-list' }); q.value = st.q || '';
      const rowOf = (p) => h('div', { class: 'list-row' + (p.main ? ' md-main' : '') }, h('div', { class: 'lr-body' }, h('div', { class: 'lr-title' }, p.name, ' ', p.main ? h('span', { class: 'md-tag on', text: 'plugin của trang này' }) : null, tagsOf(p)), p.desc ? h('div', { class: 'lr-desc md-2', title: p.desc, text: p.desc }) : null, p.where ? h('div', { class: 'lr-desc md-where', text: p.where }) : null),
        p.no ? null : h('button', { class: 'btn sm' + (p.installed ? '' : ' primary'), title: 'Xem plugin làm gì rồi mới cài', text: p.installed ? 'Đã cài · xem lại' : 'Cài…', onclick: () => { st.top = box.scrollTop; st.pick = p; st.paint = null; if (p.local) look(p.name, again); else { if (!st.keep) free(); load(p.src, p.name, again); } } }));
      const paint = st.paint = () => {
        const w = (st.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean), hit = st.items.filter((p) => { const t = (p.name + ' ' + (p.desc || '') + ' ' + (p.where || '') + ' ' + (p.tags || []).join(' ')).toLowerCase(); return w.every((x) => t.includes(x)); }), n = st.n || PAGE;
        head.replaceChildren(...(st.busy ? [h('span', { class: 'spinner' }), ' '] : []), st.head); q.style.display = st.items.length > 8 ? '' : 'none';
        L.replaceChildren(...hit.slice(0, n).map(rowOf), ...(hit.length > n ? [h('div', { class: 'list-row' }, h('button', { class: 'btn sm', text: `Hiện thêm (còn ${(hit.length - n).toLocaleString('vi')})`, onclick: () => { st.n = n + PAGE * 2; paint(); } }))] : []), ...(w.length && !hit.length ? [h('div', { class: 'list-row muted', text: 'Không có plugin nào khớp.' })] : []));
      };
      q.oninput = () => { st.q = q.value; st.n = PAGE; paint(); };
      box.replaceChildren(head, q, L); paint(); box.scrollTop = st.top || 0; if (st.items.length > 8) q.focus({ preventScroll: true });
      foot.replaceChildren(h('span', { class: 'md-note', style: 'flex:1', text: 'Bấm Cài sẽ hiện plugin làm gì trước, bạn xác nhận thì mới cài.' }), st.back ? h('button', { class: 'btn', text: 'Quay lại', onclick: st.back }) : '', h('button', { class: 'btn', text: 'Đóng', onclick: end }));
      cur = st;
    }
    var cur = null; // danh sách đang mở (để quay lại sau khi cài)
    async function look(n, back) {
      wait('Đang đọc mã của plugin…'); const at = stage.id; let r;
      try { r = await call('inspect', at, n); } catch (e) { return live() && bad(e, back); } if (!live()) return;
      const L = risks(r), top = L.length ? L[0].lv : 0, tick = h('input', { type: 'checkbox' }), go = h('button', { class: 'btn primary', text: r.installed ? 'Cài lại bản này' : 'Cài plugin' });
      const need = top === 2 || !r.checked, sync = () => { go.disabled = (need && !tick.checked) || !r.ok; }; tick.onchange = sync; sync();
      const info = [['Nguồn', shortUrl(r.from) + (r.path ? '/' + r.path : '') + (r.commit ? ' @ ' + r.commit.slice(0, 7) : '')], ['Tác giả', r.author || 'không ghi'], ['Phiên bản', r.version || 'không ghi'], ['Giấy phép', r.license || 'không ghi'], ['Dung lượng', `${r.files} tệp, ${kb(r.bytes)}`]];
      box.replaceChildren(...[
        h('div', { class: 'md-h' }, h('b', { text: r.name }), r.tags.map((t) => h('span', { class: 'md-tag', text: t }))), r.desc ? h('p', { class: 'modal-text', text: r.desc }) : null,
        r.installed && String(r.installed.from).toLowerCase() !== String(r.from).toLowerCase() ? h('div', { class: 'banner', text: `Đang có plugin cùng tên cài từ ${shortUrl(r.installed.from)}. Cài bản này sẽ thay bản đó.` }) : null,
        r.installed && r.fresh.length ? h('div', { class: 'banner', text: 'So với bản đang cài, bản này dùng thêm: ' + r.fresh.map((x) => x.replace(/^\w+:/, '')).join(', ') + '.' }) : null,
        !r.ok ? h('div', { class: 'banner error', text: r.checked ? 'CLI không nhận plugin này: ' + (r.errors.join(' · ') || 'không rõ lý do') : 'Bản Claude CLI trên máy không soi được plugin. Hãy cập nhật CLI.' }) : null,
        h('div', { class: 'md-sub', text: 'Plugin này sẽ' }), h('div', { class: 'md-risks' }, L.length ? L.map((x) => h('div', { class: 'md-risk l' + x.lv }, icon(x.lv === 2 ? 'alert' : x.lv ? 'info' : 'check', 15), h('div', {}, h('div', { text: x.t }), x.d.length ? h('div', { class: 'mono md-det', text: x.d.slice(0, 8).join('\n') + (x.d.length > 8 ? `\n… và ${x.d.length - 8} mục nữa` : '') }) : null))) : h('div', { class: 'md-risk l1' }, icon('info', 15), h('div', { text: 'Không thấy khai báo gì đáng kể.' }))),
        r.deps.length ? h('p', { class: 'modal-text', text: 'Cần thêm plugin khác, phải cài riêng: ' + r.deps.join(', ') + '.' }) : null,
        h('table', { class: 'md-info' }, info.map(([k, v]) => h('tr', {}, h('td', { text: k }), h('td', { text: v })))),
        h('p', { class: 'md-note', text: 'Danh sách trên do Claude CLI đọc từ mã của plugin, không phải lời bảo đảm an toàn. Plugin chạy bằng quyền của bạn, và được cài vào Claude Code của máy này nên terminal cũng dùng chung.' }),
        need && r.ok ? h('label', { class: 'md-ok' }, tick, ' Mình đã xem và tin nguồn này') : null].filter(Boolean));
      go.onclick = async () => {
        wait(r.installed ? 'Đang cập nhật…' : 'Đang cài…'); foot.replaceChildren();
        try { await call('install', at, n, { version: r.version, uses: r.uses, shell: r.shell, tags: r.tags, desc: r.desc }); } catch (e) { return bad(e, () => look(n, back)); }
        S().settings = await api.getSettings(); toast(`Đã cài “${n}”. Session đang mở nạp plugin ở turn nhắn kế tiếp.`); redraw();
        if (back && live()) { if (cur && cur.pick) cur.pick.installed = true; back(); } else end();
      };
      foot.replaceChildren(...[h('button', { class: 'btn', text: 'Xem mã nguồn', title: r.dir, onclick: () => api.openPath(r.dir) }), h('span', { style: 'flex:1' }), back ? h('button', { class: 'btn', text: 'Quay lại', onclick: back }) : null, h('button', { class: 'btn', text: 'Hủy', onclick: end }), go].filter(Boolean));
    }
  }

  // ---------- Trang ----------
  const SITES = [['Anthropic', 'https://claude.com/marketplace/plugins', 'Danh mục plugin chính thức'], ['Claude Marketplaces', 'https://claudemarketplaces.com/plugins', 'Trang tổng hợp độc lập, tự thu thập từ GitHub'], ['Awesome Claude Code', 'https://github.com/hesreallyhim/awesome-claude-code', 'Danh sách chọn tay của cộng đồng']];
  let redraw = () => {}; const F = { q: '', hits: null, total: 0, more: false, busy: false, err: '' };
  function page(el, K) {
    const s = S().settings, { group, row, toggle, btn } = K;
    const mine = h('div', {}, h('div', { class: 'list-row muted', text: 'Đang đọc danh sách…' })); let upd = {};
    redraw = async () => {
      if (!mine.isConnected) return; let L; try { L = await call('list'); } catch (e) { mine.replaceChildren(h('div', { class: 'list-row' }, h('div', { class: 'banner error', text: e.message }))); return; }
      if (!L.length) { mine.replaceChildren(h('div', { class: 'list-row muted', text: 'Chưa có plugin nào. Dán link ở phần bên dưới để thêm.' })); return; }
      mine.replaceChildren(...L.map((x) => h('div', { class: 'list-row' }, h('div', { class: 'lr-body' }, h('div', { class: 'lr-title' }, x.name, ' ', x.tags.map((t) => h('span', { class: 'md-tag', text: t })), upd[x.name] === 'co-ban-moi' ? h('span', { class: 'md-tag on', text: 'có bản mới' }) : null), h('div', { class: 'lr-desc', text: x.desc }), h('div', { class: 'lr-desc', text: x.errors.length ? 'Lỗi: ' + x.errors.join(' · ') : x.mine ? shortUrl(x.from) + (x.path ? '/' + x.path : '') + (x.commit ? ' @ ' + x.commit.slice(0, 7) : '') : `Cài ngoài Claude GUI (${x.market}${x.scope && x.scope !== 'user' ? ', ' + x.scope : ''})` })),
        x.mine ? h('button', { class: 'btn sm', text: upd[x.name] === 'co-ban-moi' ? 'Xem bản mới' : 'Xem lại', onclick: () => openRepo(x.again || x.from, x.name) }) : null,
        x.mine ? h('button', { class: 'icon-btn sm', title: 'Gỡ plugin', onclick: async () => { const own = Object.values(S().settings.modThemes || {}).filter((t) => t.by === 'mod ' + x.name); if (!(await confirmDialog('Gỡ plugin?', `Gỡ “${x.name}” khỏi Claude Code của máy này${own.length ? ', cùng theme của nó trong Kho theme' : ''}.`, 'Gỡ', true))) return; try { await call('remove', x.id); CG.themes.dropMod(own.map((t) => t.id)); toast('Đã gỡ ' + x.name + '.'); } catch (e) { toast(e.message, true); } redraw(); } }, icon('trash', 14)) : null,
        toggle(x.enabled, async (v) => { try { await call('toggle', x.id, v, x.scope); toast(v ? 'Đã bật. Session đang mở nạp ở turn nhắn kế tiếp.' : 'Đã tắt. Session đang mở bỏ plugin ở turn nhắn kế tiếp.'); } catch (e) { toast(e.message, true); } redraw(); }))));
    };
    const src = h('input', { type: 'text', class: 'text-input', placeholder: 'Dán link kho GitHub, link trang plugin, hoặc cả lệnh /plugin install…', spellcheck: 'false' }), open = () => { if (src.value.trim()) openRepo(src.value.trim()); }; src.onkeydown = (e) => { if (e.key === 'Enter') open(); };
    const q = h('input', { type: 'search', class: 'text-input', placeholder: 'Tìm trên buildwithclaude.com, ví dụ: status line, music, christmas', spellcheck: 'false' }); q.value = F.q; const res = h('div', { class: 'md-list' });
    const paint = () => res.replaceChildren(...[F.err ? h('div', { class: 'list-row' }, h('div', { class: 'banner error', text: F.err })) : null, F.hits && !F.hits.length && !F.busy && !F.err ? h('div', { class: 'list-row muted', text: 'Không thấy plugin nào khớp.' }) : null,
      ...(F.hits || []).map((x) => h('div', { class: 'list-row' }, h('div', { class: 'lr-body' }, h('div', { class: 'lr-title' }, x.name, x.stars ? h('span', { class: 'md-tag', text: '★ ' + x.stars.toLocaleString('vi') }) : null), h('div', { class: 'lr-desc', text: x.desc }), h('div', { class: 'lr-desc', text: x.repo })), h('button', { class: 'btn sm', text: 'Xem', onclick: () => openRepo(x.url, x.name) }))),
      F.busy ? h('div', { class: 'list-row muted' }, h('span', { class: 'spinner' }), ' Đang tìm…') : null, F.more && !F.busy ? h('div', { class: 'list-row' }, btn('Xem thêm', () => find(true))) : null].filter(Boolean));
    const find = async (more) => { const t = q.value.trim(); if (!t) return; if (!more) Object.assign(F, { q: t, hits: [], more: false }); F.busy = true; F.err = ''; F.off = more ? (F.off || 0) + 20 : 0; paint(); try { const r = await call('search', F.q, F.off), have = new Set(F.hits.map((x) => x.url + x.name)); F.hits.push(...r.hits.filter((x) => !have.has(x.url + x.name))); F.more = r.more; F.total = r.total; } catch (e) { F.err = e.message; } F.busy = false; paint(); };
    q.onkeydown = (e) => { if (e.key === 'Enter') find(false); };
    const act = S().active, st = act && act.mod, live = !s.modSocket ? '' : !st ? 'Session đang xem chưa chạy CLI; nhắn một câu là nối.' : st.on ? 'Session đang xem đã nối.' : st.err ? 'Session đang xem chưa nối được: ' + st.err : 'Session đang xem đang nối…';
    el.append(
      group('Đã cài', 'Plugin thêm khả năng cho Claude Code: skill, lệnh, agent, hook, máy chủ MCP, giao diện. Cài ở đây thì terminal cũng dùng chung.', mine, h('div', { class: 'row pad' }, btn('Kiểm tra bản mới', async (e) => { const b = e.currentTarget; b.disabled = true; try { upd = await call('check'); const n = Object.values(upd).filter((v) => v === 'co-ban-moi').length; toast(n ? `${n} plugin có bản mới.` : 'Các plugin đều đang ở bản mới nhất.'); } catch (x) { toast(x.message, true); } b.disabled = false; redraw(); }))),
      group('Thêm plugin', 'Dán link rồi bấm Quét: app hiện các plugin tìm thấy, bấm Cài để xem nó làm gì và xác nhận. Chưa xác nhận thì chưa có gì chạy.',
        h('div', { class: 'row pad md-add' }, src, btn('Quét', open, 'primary'), btn('Thư mục…', async () => { try { const d = await call('pickDir'); if (d) openRepo(d); } catch (e) { toast(e.message, true); } })),
        h('div', { class: 'row pad md-sites' }, h('span', { class: 'muted', text: 'Xem nhanh:' }), SITES.map(([t, u, tip]) => h('button', { class: 'btn sm', title: tip + '\n' + u, text: t, onclick: () => openRepo(u) }))),
        h('div', { class: 'row pad md-add' }, q, btn('Tìm', () => find(false))), res),
      group('Mod', 'Mod là loại plugin có phần vẽ lên giao diện: dòng trạng thái, dải nút trên ô nhập, bảng bên phải, theme. Mod chạy trong Claude CLI, app nhận phần hình và vẽ ra.',
        row('Cho mod vẽ lên giao diện', live || 'Tắt thì mod vẫn chạy trong CLI, chỉ không hiện gì trong app.', toggle(!!s.modSocket, async (v) => { await CG.mods.setOn(v); K.render(); }))));
    paint(); setTimeout(() => redraw(), 0);
  }
  CG.modsUI = { page, openRepo, risks };
})();
