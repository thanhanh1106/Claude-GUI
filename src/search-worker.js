'use strict';
// Tìm trong nội dung mọi session (chạy trong worker thread, không chặn giao diện).
// Chỉ mục SQLite FTS5 ở <dữ liệu app>/search.db: chỉ lưu chữ của người dùng và Claude (không lưu kết quả công cụ).
// Cập nhật tăng dần: mỗi tệp phiên nhớ đã đọc tới byte nào, lần sau chỉ đọc phần thêm vào.
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');

// Bỏ dấu, chữ thường, giữ nguyên độ dài (1 ký tự → 1 ký tự) để vị trí khớp dùng lại được trên chữ gốc
const FC = new Map();
function foldCh(c) {
  let r = FC.get(c);
  if (r === undefined) { r = c === 'đ' || c === 'Đ' ? 'd' : c.normalize('NFD')[0].toLowerCase(); if (r.length !== 1) r = c; FC.set(c, r); }
  return r;
}
const nfc = (s) => String(s).normalize('NFC');
function fold(s) { let o = ''; for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); o += k < 128 ? (k > 64 && k < 91 ? String.fromCharCode(k + 32) : s[i]) : foldCh(s[i]); } return o; }

const CAP = 20000;
const clean = (t) => String(t || '').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(/<cg-autopilot>[\s\S]*?<\/cg-autopilot>/g, '').replace(/<!--\s*cg-next:[\s\S]*?-->/g, '').trim();
const noise = (t) => !t || /^\s*<(local-command|command-|bash-|user-prompt-submit-hook|task-notification)/.test(t) || t.startsWith('Caveat:') || t.startsWith('[Request interrupted');
function pick(line) {
  if (line.charCodeAt(0) !== 123) return null;
  const a = line.includes('"type":"assistant"'), u = !a && line.includes('"type":"user"');
  // tin gửi thêm lúc Claude đang làm: CLI ghi thành attachment, không phải tin user
  if (!a && !u && line.includes('"queued_command"')) {
    let o; try { o = JSON.parse(line); } catch { return null; }
    const q = o.attachment; if (o.type !== 'attachment' || o.isSidechain || !o.uuid || !q || q.type !== 'queued_command' || (q.commandMode || 'prompt') !== 'prompt') return null;
    const t = clean(typeof q.prompt === 'string' ? q.prompt : Array.isArray(q.prompt) ? q.prompt.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n') : '').replace(/^\[Gửi thêm trong lúc bạn đang làm\]\s*/, '');
    return noise(t) ? null : { uuid: o.uuid, role: 'u', t: Date.parse(o.timestamp) || 0, text: nfc(t).slice(0, CAP) };
  }
  if (!a && !u) return null;
  if (a ? !line.includes('"type":"text"') : line.includes('"type":"tool_result"') && !line.includes('"type":"text"')) return null;
  let o; try { o = JSON.parse(line); } catch { return null; }
  if ((o.type !== 'user' && o.type !== 'assistant') || o.isSidechain || o.isMeta || o.isCompactSummary || !o.message || !o.uuid) return null;
  const c = o.message.content;
  const t = clean(typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n') : '');
  if (noise(t)) return null;
  return { uuid: o.uuid, role: o.type === 'user' ? 'u' : 'a', t: Date.parse(o.timestamp) || 0, text: nfc(t).slice(0, CAP) };
}

let db = null, Q = null;
const VER = 1;
function open(file) {
  const { DatabaseSync } = require('node:sqlite');
  const mk = () => {
    db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA cache_size=-20000');
    const v = db.prepare('PRAGMA user_version').get().user_version;
    if (v && v !== VER) throw new Error('đổi phiên bản chỉ mục');
    db.exec(`CREATE TABLE IF NOT EXISTS f(sid TEXT PRIMARY KEY, path TEXT, off INTEGER, mtime REAL);
      CREATE TABLE IF NOT EXISTS m(id INTEGER PRIMARY KEY, sid TEXT, uuid TEXT, role TEXT, t INTEGER, text TEXT);
      CREATE INDEX IF NOT EXISTS m_sid ON m(sid);
      CREATE VIRTUAL TABLE IF NOT EXISTS s USING fts5(b, content='', contentless_delete=1, tokenize='unicode61');
      PRAGMA user_version=${VER}`);
  };
  try { mk(); } catch (e) { // chỉ mục hỏng / khác phiên bản → dựng lại (dữ liệu gốc là tệp phiên)
    try { db && db.close(); } catch {}
    for (const x of ['', '-wal', '-shm']) fs.rmSync(file + x, { force: true });
    mk();
  }
  Q = {
    f: db.prepare('SELECT off, mtime, path FROM f WHERE sid=?'), setF: db.prepare('INSERT INTO f(sid,path,off,mtime) VALUES(?,?,?,?) ON CONFLICT(sid) DO UPDATE SET path=excluded.path, off=excluded.off, mtime=excluded.mtime'),
    allF: db.prepare('SELECT sid, path FROM f'), delF: db.prepare('DELETE FROM f WHERE sid=?'),
    ins: db.prepare('INSERT INTO m(sid,uuid,role,t,text) VALUES(?,?,?,?,?)'), insS: db.prepare('INSERT INTO s(rowid,b) VALUES(?,?)'),
    delS: db.prepare('DELETE FROM s WHERE rowid IN (SELECT id FROM m WHERE sid=?)'), delM: db.prepare('DELETE FROM m WHERE sid=?'),
    find: db.prepare('SELECT m.id, m.sid, m.uuid, m.role, m.t, m.text FROM s JOIN m ON m.id = s.rowid WHERE s MATCH ? ORDER BY m.t DESC LIMIT ?'),
    n: db.prepare('SELECT count(*) n FROM m'),
  };
}
const tx = (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const drop = (sid) => { Q.delS.run(sid); Q.delM.run(sid); Q.delF.run(sid); };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function scan(root) {
  const out = [];
  let dirs = []; try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return out; }
  for (const d of dirs) {
    let names = []; try { names = fs.readdirSync(path.join(root, d.name)); } catch { continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl') || !UUID.test(n.slice(0, -6))) continue;
      const p = path.join(root, d.name, n);
      try { const st = fs.statSync(p); out.push({ sid: n.slice(0, -6), p, size: st.size, mtime: st.mtimeMs }); } catch {}
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime); // mới nhất trước: vừa mở app là tìm được việc gần đây
}
const CH = 8 << 20;
// đọc thêm một đoạn của tệp; trả về còn nữa hay không
function step(f) {
  let row = Q.f.get(f.sid);
  if (row && row.off > f.size) { tx(() => drop(f.sid)); row = null; } // tệp bị ghi lại ngắn hơn
  const from = row ? row.off : 0;
  if (from >= f.size) { if (!row || row.path !== f.p) Q.setF.run(f.sid, f.p, from, f.mtime); return false; }
  const fd = fs.openSync(f.p, 'r');
  let len = Math.min(CH, f.size - from), buf, cut;
  try {
    for (;;) {
      buf = Buffer.allocUnsafe(len);
      const n = fs.readSync(fd, buf, 0, len, from);
      if (n < len) buf = buf.subarray(0, n);
      cut = buf.lastIndexOf(10);
      if (cut >= 0 || from + n >= f.size) break;
      len = Math.min(len * 4, f.size - from); // một dòng dài hơn cả đoạn (ảnh dán)
    }
  } finally { fs.closeSync(fd); }
  if (cut < 0) return false; // dòng cuối chưa ghi xong
  const lines = buf.toString('utf8', 0, cut).split('\n');
  tx(() => {
    for (const l of lines) { const x = pick(l); if (!x) continue; const r = Q.ins.run(f.sid, x.uuid, x.role, x.t || Math.round(f.mtime), x.text); Q.insS.run(r.lastInsertRowid, fold(x.text)); }
    // chưa tới cuối tệp thì ghi giờ sửa = 0: bị ngắt giữa chừng (đóng app) lần sau vẫn đọc tiếp
    Q.setF.run(f.sid, f.p, from + cut + 1, from + cut + 1 < f.size ? 0 : f.mtime);
  });
  return from + cut + 1 < f.size;
}
let state = { busy: false, done: 0, total: 0, ready: false }, off = false, gen = 0;
const zz = (ms) => new Promise((r) => setTimeout(r, ms));
// budget > 0: chỉ làm trong chừng đó ms (trước khi trả kết quả tìm); 0 = làm hết, nhường CPU giữa các đoạn
async function update(root, budget) {
  if (budget && state.busy) return; // đang dựng dở: trả kết quả của phần đã có, đừng giành việc
  const me = budget ? gen : ++gen, t0 = Date.now(), L = scan(root);
  if (!L.length) return;
  const have = new Set(L.map((x) => x.sid));
  if (!budget) for (const r of Q.allF.all()) if (!have.has(r.sid)) tx(() => drop(r.sid));
  const todo = L.filter((x) => { const r = Q.f.get(x.sid); return !r || r.off !== x.size && r.mtime !== x.mtime; });
  if (!budget) state = { busy: true, done: 0, total: todo.length, ready: state.ready };
  for (const f of todo) {
    let more = true, bad = false;
    while (more) {
      if (off || me !== gen) return;
      if (budget && Date.now() - t0 > budget) return;
      try { more = step(f); } catch { more = false; bad = true; }
      await zz(budget ? 0 : 4);
    }
    if (!budget) { const r = Q.f.get(f.sid); if (r && !bad) Q.setF.run(f.sid, f.p, r.off, f.mtime); state.done++; }
  }
  if (!budget) state = { busy: false, done: todo.length, total: todo.length, ready: true };
}

const words = (q) => fold(nfc(q)).split(/[^\p{L}\p{N}_]+/u).filter(Boolean).slice(0, 12);
function snippet(text, ws) {
  const F = fold(text), phrase = ws.join(' ');
  let i = F.indexOf(phrase), n = phrase.length;
  if (i < 0) for (const w of [...ws].sort((a, b) => b.length - a.length)) { i = F.indexOf(w); n = w.length; if (i >= 0) break; }
  if (i < 0) { i = 0; n = 0; }
  const a = Math.max(0, i - 50), z = Math.min(text.length, i + n + 110), sp = (s) => s.replace(/\s+/g, ' ');
  return { pre: (a ? '…' : '') + sp(text.slice(a, i)), hit: sp(text.slice(i, i + n)), post: sp(text.slice(i + n, z)) + (z < text.length ? '…' : '') };
}
function search(q, limit = 40, perSess = 3) {
  const ws = words(q);
  if (!ws.length || ws.join('').length < 2) return [];
  const seen = new Set(), rows = [];
  const add = (match, rank, n) => { for (const r of Q.find.all(match, n)) if (!seen.has(r.id)) { seen.add(r.id); rows.push({ ...r, rank }); } };
  add(`"${ws.join(' ')}"*`, 1, 400);
  if (ws.length > 1 && rows.length < 60) add(ws.map((w, i) => `"${w}"${i === ws.length - 1 ? '*' : ''}`).join(' AND '), 0, 300);
  const raw = nfc(q).trim().toLowerCase(), marked = fold(raw) !== raw; // gõ có dấu → ưu tiên đoạn khớp đúng dấu
  for (const r of rows) if (marked && r.text.toLowerCase().includes(raw)) r.rank = 2;
  rows.sort((a, b) => b.rank - a.rank || b.t - a.t);
  const by = new Map();
  for (const r of rows) {
    let g = by.get(r.sid);
    if (!g) { if (by.size >= limit) continue; by.set(r.sid, (g = { sid: r.sid, n: 0, hits: [] })); }
    g.n++;
    if (g.hits.length < perSess) g.hits.push({ uuid: r.uuid, role: r.role, t: r.t, ...snippet(r.text, ws) });
  }
  return [...by.values()];
}

if (parentPort) {
  open(workerData.db);
  parentPort.on('message', async (m) => {
    let v = null, error = '';
    try {
      if (m.op === 'update') await update(m.root, 0);
      else if (m.op === 'search') { await update(m.root, 250); v = { groups: search(m.q, m.limit, m.per), state, words: words(m.q) }; }
      else if (m.op === 'state') v = { ...state, n: Q.n.get().n };
      else if (m.op === 'reset') { gen++; for (const r of Q.allF.all()) tx(() => drop(r.sid)); db.exec('VACUUM'); state = { busy: false, done: 0, total: 0, ready: false }; }
      else if (m.op === 'close') { off = true; db.close(); }
    } catch (e) { error = e.message; state.busy = false; }
    parentPort.postMessage({ id: m.id, v, error });
  });
} else module.exports = { fold, pick, words, snippet, open, update, search, drop, _db: () => db };
