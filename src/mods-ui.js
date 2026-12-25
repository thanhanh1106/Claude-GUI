'use strict';
// Trang Cài đặt › Ổ cắm mod: bật/tắt ổ cắm, danh sách đang cắm, thêm mod từ link / thư mục / tìm trên buildwithclaude.com.
// Trước khi cài luôn có màn soi: mod chạy lệnh gì, đọc gì, gọi đi đâu. Có mục đáng ngại thì phải tự tay đánh dấu mới cài được.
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
    [/^(session\.(send|prompt|submit)|prompt\.)/, 2, 'Tự gửi câu lệnh vào phiên'], [/^model\./, 2, 'Tự gọi model Claude (tốn hạn mức của bạn)'], [/^agent\./, 1, 'Đăng ký tác tử phụ'], [/^tool\./, 1, 'Thêm công cụ cho Claude dùng'], [/^(session|transcript|messages?|git)\./, 1, 'Đọc thông tin phiên làm việc'],
    [/^env\./, 1, 'Đọc biến môi trường'], [/^audio\./, 1, 'Phát âm thanh'], [/^command\./, 0, 'Thêm lệnh /'], [/^theme\./, 0, 'Đặt màu và cảnh nền'], [/^ui\./, 0, 'Vẽ thêm lên giao diện'], [/^(state|store|clock|config|options?|log|random|crypto)\./, 0, 'Lưu ghi nhớ riêng, hẹn giờ'],
  ];
  const EVENTS = [[/^prompt\.submit/, 2, 'Đọc và có thể sửa câu bạn gửi'], [/^prompt\.compose/, 2, 'Sửa chỉ dẫn hệ thống của Claude'], [/^tool\.(call|result)/, 2, 'Xem, chặn hoặc sửa các công cụ Claude gọi'], [/^permission/, 2, 'Can thiệp vào phần xin quyền'], [/^(model|api|message|assistant|stream)/, 1, 'Đọc câu trả lời của Claude'], [/^(session|turn|command|ui|config|theme|clock)/, 0, '']];
  function risks(r) {
    const out = new Map(), put = (lv, t, d) => { const o = out.get(t) || { lv, t, d: new Set() }; o.lv = Math.max(o.lv, lv); if (d) o.d.add(d); out.set(t, o); };
    for (const c of r.uses.calls) { const x = CALLS.find(([re]) => re.test(c)); put(x ? x[1] : 1, x ? x[2] : 'Dùng chức năng khác của Claude Code', x && !x[1] ? '' : '$.' + c); }
    for (const e of r.uses.events) { const x = EVENTS.find(([re]) => re.test(e)); if (!x) put(1, 'Theo dõi sự kiện khác', e); else if (x[2]) put(x[1], x[2], x[1] ? e : ''); }
    for (const x of r.uses.hosts) put(2, 'Kết nối mạng', x); for (const x of r.uses.env) put(1, 'Đọc biến môi trường', x);
    for (const x of r.shell) put(2, 'Chạy lệnh trên máy khi có sự kiện', x.on + ': ' + x.cmd); for (const x of r.mcp) put(2, 'Chạy hoặc nối tới máy chủ MCP', x.name + ': ' + x.cmd);
    if (r.bins.length) put(2, 'Có kèm tệp chạy được', r.bins.join(', '));
    const T = { skill: 'Thêm skill (chỉ dẫn cho Claude)', 'lệnh': 'Thêm lệnh /', 'tác tử': 'Thêm tác tử phụ' }; for (const t of r.tags) if (T[t]) put(t === 'skill' || t === 'tác tử' ? 1 : 0, T[t], '');
    return [...out.values()].map((x) => ({ ...x, d: [...x.d] })).sort((a, b) => b.lv - a.lv);
  }

  // ---------- Màn soi trước khi cài ----------
  async function openRepo(src, name) {
    let m = null, stage = null, alive = true; const box = h('div', { class: 'md-box' }), foot = h('div', { class: 'modal-actions' });
    const wait = (t) => { box.replaceChildren(h('div', { class: 'md-wait' }, h('span', { class: 'spinner' }), ' ' + t)); foot.replaceChildren(h('button', { class: 'btn', text: 'Hủy', onclick: end })); };
    const end = () => { alive = false; m.close(); if (stage) call('drop', stage.id).catch(() => {}); };
    const bad = (e, back) => { box.replaceChildren(h('div', { class: 'banner error', text: e.message })); foot.replaceChildren(back ? h('button', { class: 'btn', text: 'Quay lại', onclick: back }) : null || '', h('button', { class: 'btn', text: 'Đóng', onclick: end })); };
    m = modal('Thêm mod', h('div', {}, box, foot), [], { cls: 'wide md-modal' });
    wait('Đang tải kho về để xem trước…');
    try { stage = await call('fetch', src); } catch (e) { return alive && bad(e); }
    if (!alive) { call('drop', stage.id).catch(() => {}); return; }
    const first = stage.plugins.find((p) => p.name === (name || stage.want) && !p.extOnly);
    if (first) return look(first.name); if (stage.plugins.length === 1 && !stage.plugins[0].extOnly) return look(stage.plugins[0].name);
    pickList();
    function pickList() {
      const q = h('input', { type: 'search', class: 'text-input', placeholder: `Tìm trong ${stage.plugins.length} mod…`, spellcheck: 'false' }), L = h('div', { class: 'md-list' });
      const paint = () => { const s = q.value.trim().toLowerCase(); L.replaceChildren(...stage.plugins.filter((p) => !s || (p.name + ' ' + p.desc).toLowerCase().includes(s)).slice(0, 200).map((p) => h('div', { class: 'list-row' }, h('div', { class: 'lr-body' }, h('div', { class: 'lr-title' }, p.name, ' ', p.tags.map((t) => h('span', { class: 'md-tag', text: t }))), h('div', { class: 'lr-desc', text: p.extOnly ? 'Mod này nằm ở kho khác' + (p.ext ? ': ' + p.ext : '') + '.' : p.desc })),
        p.extOnly ? (p.ext ? h('button', { class: 'btn sm', text: 'Mở kho đó', onclick: () => { end(); openRepo(p.ext, p.name); } }) : null) : h('button', { class: 'btn sm', text: p.installed ? 'Xem lại' : 'Xem', onclick: () => look(p.name) })))); };
      q.oninput = paint; paint();
      box.replaceChildren(h('p', { class: 'modal-text', text: `Kho ${shortUrl(stage.from)} có ${stage.plugins.length} mod. Chọn một mod để xem nó làm gì.` }), ...(stage.plugins.length > 8 ? [q] : []), L); foot.replaceChildren(h('button', { class: 'btn', text: 'Đóng', onclick: end }));
    }
    async function look(n) {
      wait('Đang đọc mã của mod…'); const back = stage.plugins.length > 1 ? pickList : null; let r;
      try { r = await call('inspect', stage.id, n); } catch (e) { return alive && bad(e, back); } if (!alive) return;
      const L = risks(r), top = L.length ? L[0].lv : 0, tick = h('input', { type: 'checkbox' }), go = h('button', { class: 'btn primary', text: r.installed ? 'Cập nhật mod' : 'Cài mod' });
      const need = top === 2 || !r.checked, sync = () => { go.disabled = (need && !tick.checked) || !r.ok; }; tick.onchange = sync; sync();
      const info = [['Nguồn', shortUrl(r.from) + (r.commit ? ' @ ' + r.commit.slice(0, 7) : '')], ['Tác giả', r.author || 'không ghi'], ['Phiên bản', r.version || 'không ghi'], ['Giấy phép', r.license || 'không ghi'], ['Dung lượng', `${r.files} tệp, ${kb(r.bytes)}`]];
      box.replaceChildren(...[
        h('div', { class: 'md-h' }, h('b', { text: r.name }), r.tags.map((t) => h('span', { class: 'md-tag', text: t }))), r.desc ? h('p', { class: 'modal-text', text: r.desc }) : null,
        r.installed && r.fresh.length ? h('div', { class: 'banner', text: 'So với bản đang cài, bản này dùng thêm: ' + r.fresh.map((x) => x.replace(/^\w+:/, '')).join(', ') + '.' }) : null,
        !r.ok ? h('div', { class: 'banner error', text: r.checked ? 'CLI không nhận mod này: ' + (r.errors.join(' · ') || 'không rõ lý do') : 'Bản Claude CLI trên máy không soi được mod. Hãy cập nhật CLI.' }) : null,
        h('div', { class: 'md-sub', text: 'Mod này sẽ' }), h('div', { class: 'md-risks' }, L.length ? L.map((x) => h('div', { class: 'md-risk l' + x.lv }, icon(x.lv === 2 ? 'alert' : x.lv ? 'info' : 'check', 15), h('div', {}, h('div', { text: x.t }), x.d.length ? h('div', { class: 'mono md-det', text: x.d.slice(0, 8).join('\n') + (x.d.length > 8 ? `\n… và ${x.d.length - 8} mục nữa` : '') }) : null))) : h('div', { class: 'md-risk l1' }, icon('info', 15), h('div', { text: 'Không thấy khai báo gì đáng kể.' }))),
        r.deps.length ? h('p', { class: 'modal-text', text: 'Cần thêm mod khác, phải cài riêng: ' + r.deps.join(', ') + '.' }) : null,
        h('table', { class: 'md-info' }, info.map(([k, v]) => h('tr', {}, h('td', { text: k }), h('td', { text: v })))),
        h('p', { class: 'md-note', text: 'Danh sách trên do Claude CLI đọc từ mã của mod, không phải lời bảo đảm an toàn. Mod chạy bằng quyền của bạn, và được cài vào Claude Code của máy này nên terminal cũng dùng chung.' }),
        need && r.ok ? h('label', { class: 'md-ok' }, tick, ' Mình đã xem và tin nguồn này') : null].filter(Boolean));
      go.onclick = async () => {
        wait(r.installed ? 'Đang cập nhật…' : 'Đang cài…'); foot.replaceChildren();
        try { await call('install', stage.id, n, { version: r.version, uses: r.uses, shell: r.shell, tags: r.tags, desc: r.desc }); } catch (e) { return bad(e, () => look(n)); }
        S().settings = await api.getSettings(); end(); toast(`Đã cắm “${n}”. Phiên đang mở nạp mod ở lượt nhắn kế tiếp.`); redraw();
      };
      foot.replaceChildren(...[h('button', { class: 'btn', text: 'Xem mã nguồn', title: r.dir, onclick: () => api.openPath(r.dir) }), h('span', { style: 'flex:1' }), back ? h('button', { class: 'btn', text: 'Quay lại', onclick: back }) : null, h('button', { class: 'btn', text: 'Hủy', onclick: end }), go].filter(Boolean));
    }
  }

  // ---------- Trang ----------
  let redraw = () => {}; const F = { q: '', hits: null, total: 0, more: false, busy: false, err: '' };
  function page(el, K) {
    const s = S().settings, { group, row, toggle, btn } = K;
    const mine = h('div', {}, h('div', { class: 'list-row muted', text: 'Đang đọc danh sách…' })); let upd = {};
    redraw = async () => {
      if (!mine.isConnected) return; let L; try { L = await call('list'); } catch (e) { mine.replaceChildren(h('div', { class: 'list-row' }, h('div', { class: 'banner error', text: e.message }))); return; }
      if (!L.length) { mine.replaceChildren(h('div', { class: 'list-row muted', text: 'Chưa có mod nào. Thêm một mod ở phần bên dưới.' })); return; }
      mine.replaceChildren(...L.map((x) => h('div', { class: 'list-row' }, h('div', { class: 'lr-body' }, h('div', { class: 'lr-title' }, x.name, ' ', x.tags.map((t) => h('span', { class: 'md-tag', text: t })), upd[x.name] === 'co-ban-moi' ? h('span', { class: 'md-tag on', text: 'có bản mới' }) : null), h('div', { class: 'lr-desc', text: x.desc }), h('div', { class: 'lr-desc', text: x.errors.length ? 'Lỗi: ' + x.errors.join(' · ') : x.mine ? shortUrl(x.from) + (x.commit ? ' @ ' + x.commit.slice(0, 7) : '') : `Cài ngoài Claude GUI (${x.market}${x.scope && x.scope !== 'user' ? ', ' + x.scope : ''})` })),
        x.mine ? h('button', { class: 'btn sm', text: upd[x.name] === 'co-ban-moi' ? 'Xem bản mới' : 'Xem lại', onclick: () => openRepo(x.from, x.name) }) : null,
        x.mine ? h('button', { class: 'icon-btn sm', title: 'Gỡ mod', onclick: async () => { const own = Object.values(S().settings.modThemes || {}).filter((t) => t.by === 'mod ' + x.name); if (!(await confirmDialog('Gỡ mod?', `Gỡ “${x.name}” khỏi Claude Code của máy này${own.length ? ', cùng theme của mod trong Kho theme' : ''}.`, 'Gỡ', true))) return; try { await call('remove', x.id); CG.themes.dropMod(own.map((t) => t.id)); toast('Đã gỡ ' + x.name + '.'); } catch (e) { toast(e.message, true); } redraw(); } }, icon('trash', 14)) : null,
        toggle(x.enabled, async (v) => { try { await call('toggle', x.id, v, x.scope); toast(v ? 'Đã bật. Phiên đang mở nạp ở lượt nhắn kế tiếp.' : 'Đã tắt. Phiên đang mở bỏ mod ở lượt nhắn kế tiếp.'); } catch (e) { toast(e.message, true); } redraw(); }))));
    };
    const src = h('input', { type: 'text', class: 'text-input', placeholder: 'https://github.com/ten/kho, ten/kho, hoặc cả lệnh /plugin install…', spellcheck: 'false' }), open = () => { if (src.value.trim()) openRepo(src.value.trim()); }; src.onkeydown = (e) => { if (e.key === 'Enter') open(); };
    const q = h('input', { type: 'search', class: 'text-input', placeholder: 'Tìm trên buildwithclaude.com, ví dụ: status line, music, christmas', spellcheck: 'false' }); q.value = F.q; const res = h('div', { class: 'md-list' });
    const paint = () => res.replaceChildren(...[F.err ? h('div', { class: 'list-row' }, h('div', { class: 'banner error', text: F.err })) : null, F.hits && !F.hits.length && !F.busy && !F.err ? h('div', { class: 'list-row muted', text: 'Không thấy mod nào khớp.' }) : null,
      ...(F.hits || []).map((x) => h('div', { class: 'list-row' }, h('div', { class: 'lr-body' }, h('div', { class: 'lr-title' }, x.name, x.stars ? h('span', { class: 'md-tag', text: '★ ' + x.stars.toLocaleString('vi') }) : null), h('div', { class: 'lr-desc', text: x.desc }), h('div', { class: 'lr-desc', text: x.repo })), h('button', { class: 'btn sm', text: 'Xem', onclick: () => openRepo(x.url, x.name) }))),
      F.busy ? h('div', { class: 'list-row muted' }, h('span', { class: 'spinner' }), ' Đang tìm…') : null, F.more && !F.busy ? h('div', { class: 'list-row' }, btn('Xem thêm', () => find(true))) : null].filter(Boolean));
    const find = async (more) => { const t = q.value.trim(); if (!t) return; if (!more) Object.assign(F, { q: t, hits: [], more: false }); F.busy = true; F.err = ''; F.off = more ? (F.off || 0) + 20 : 0; paint(); try { const r = await call('search', F.q, F.off), have = new Set(F.hits.map((x) => x.url + x.name)); F.hits.push(...r.hits.filter((x) => !have.has(x.url + x.name))); F.more = r.more; F.total = r.total; } catch (e) { F.err = e.message; } F.busy = false; paint(); };
    q.onkeydown = (e) => { if (e.key === 'Enter') find(false); };
    const act = S().active, st = act && act.mod, live = !s.modSocket ? '' : !st ? 'Phiên đang xem chưa chạy CLI; nhắn một câu là ổ cắm nối.' : st.on ? 'Phiên đang xem đã nối ổ cắm.' : st.err ? 'Phiên đang xem chưa nối được: ' + st.err : 'Phiên đang xem đang nối…';
    el.append(
      group('Ổ cắm', 'Mod là phần mở rộng nhỏ cho Claude Code: thêm dòng trạng thái, dải nút trên ô nhập, bảng bên phải, theme, lệnh mới. Mod chạy trong Claude CLI, app nhận phần hình và vẽ ra.',
        row('Cho mod vẽ lên giao diện', live || 'Tắt thì mod vẫn chạy trong CLI, chỉ không hiện gì trong app.', toggle(!!s.modSocket, async (v) => { await CG.mods.setOn(v); K.render(); }))),
      group('Đang cắm', null, mine, h('div', { class: 'row pad' }, btn('Kiểm tra bản mới', async (e) => { const b = e.currentTarget; b.disabled = true; try { upd = await call('check'); const n = Object.values(upd).filter((v) => v === 'co-ban-moi').length; toast(n ? `${n} mod có bản mới.` : 'Các mod đều đang ở bản mới nhất.'); } catch (x) { toast(x.message, true); } b.disabled = false; redraw(); }))),
      group('Thêm mod', 'App tải về thư mục tạm và cho xem mod làm gì trước. Chưa bấm Cài thì chưa có gì chạy.',
        h('div', { class: 'row pad md-add' }, src, btn('Xem trước', open, 'primary'), btn('Thư mục…', async () => { try { const d = await call('pickDir'); if (d) openRepo(d); } catch (e) { toast(e.message, true); } })),
        h('div', { class: 'row pad md-add' }, q, btn('Tìm', () => find(false))), res));
    paint(); setTimeout(() => redraw(), 0);
  }
  CG.modsUI = { page, openRepo, risks };
})();
