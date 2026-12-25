'use strict';
// Quay lại một tin nhắn cũ — phần tiến trình chính: tìm vị trí tin trong tệp phiên, sao lưu tệp trước khi khôi phục.
// Khôi phục tệp do CLI làm (control request rewind_files, điểm lưu của Edit / Write); tách hội thoại dùng
// --resume <phiên cũ> --fork-session --resume-session-at <tin ngay trước> nên phiên cũ không bị đụng tới.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// → { offset: byte đầu dòng của tin, parent: mã tin user/assistant gần nhất phía trước ('' = tin đầu tiên), compacted: sau tin này đã nén context }
// Đọc theo khối 1 MB, chỉ JSON.parse các dòng cần (tệp phiên có thể vài trăm MB).
async function locate(file, uuid) {
  if (!ID_RE.test(uuid || '')) return null;
  const needle = Buffer.from(`"uuid":"${uuid}"`), compact = Buffer.from('"compact_boundary"');
  const ring = []; // các dòng ngay trước tin (để đi ngược tới tin cha)
  let found = null, pos = 0, rem = Buffer.alloc(0), compacted = false;
  const line = (b, at) => {
    if (found) { if (!compacted && b.includes(compact)) { try { const o = JSON.parse(b.toString('utf8')); if (o.type === 'system' && o.subtype === 'compact_boundary') compacted = true; } catch {} } return; }
    if (b.includes(needle)) { try { const o = JSON.parse(b.toString('utf8')); if (o.uuid === uuid) { found = { offset: at, o }; return; } } catch {} }
    ring.push(b); if (ring.length > 600) ring.shift();
  };
  for await (const d of fs.createReadStream(file, { highWaterMark: 1 << 20 })) {
    const buf = rem.length ? Buffer.concat([rem, d]) : d;
    let i = 0, j;
    while ((j = buf.indexOf(10, i)) >= 0) { if (j > i) line(buf.subarray(i, j), pos + i); i = j + 1; }
    pos += i;
    rem = Buffer.from(buf.subarray(i));
  }
  if (rem.length) line(rem, pos);
  if (!found) return null;
  // đi ngược chuỗi cha tới một tin user / assistant thật (cha trực tiếp thường là attachment)
  const by = new Map();
  for (const b of ring) { try { const o = JSON.parse(b.toString('utf8')); if (o.uuid) by.set(o.uuid, o); } catch {} }
  let p = found.o.parentUuid || '', n = 0, parent = '';
  while (p && n++ < 600) {
    const o = by.get(p);
    if (!o) break;
    if ((o.type === 'user' || o.type === 'assistant') && !o.isSidechain) { parent = o.uuid; break; }
    if (o.type === 'system' && o.subtype === 'compact_boundary') break; // ngay sau khi nén: phần trước không còn trong context
    p = o.parentUuid || '';
  }
  return { offset: found.offset, parent, compacted };
}

// ---- sao lưu các tệp sắp bị khôi phục → bấm "Hoàn tác" là trả lại đúng như trước ----
const KEEP = 20, MAX = 50 * 1024 * 1024;
function backup(root, files) {
  const id = new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(3).toString('hex');
  const dir = path.join(root, id), items = [];
  fs.mkdirSync(dir, { recursive: true });
  files.forEach((f, i) => {
    const p = path.resolve(String(f));
    let st = null; try { st = fs.statSync(p); } catch {}
    if (!st) return items.push({ p, gone: true }); // lúc này chưa có tệp → hoàn tác là xoá đi
    if (!st.isFile() || st.size > MAX) throw new Error(`Không sao lưu được ${p} (quá lớn) — chưa khôi phục gì.`);
    fs.copyFileSync(p, path.join(dir, String(i)));
    items.push({ p, i });
  });
  fs.writeFileSync(path.join(dir, 'ds.json'), JSON.stringify(items));
  for (const old of fs.readdirSync(root).filter((x) => /^\d{4}-\d\d-\d\dT/.test(x)).sort().slice(0, -KEEP)) fs.rmSync(path.join(root, old), { recursive: true, force: true });
  return id;
}
function undo(root, id) {
  if (!/^[\w-]+$/.test(id || '')) throw new Error('Mã sao lưu không hợp lệ');
  const dir = path.join(root, id);
  const items = JSON.parse(fs.readFileSync(path.join(dir, 'ds.json'), 'utf8'));
  for (const x of items) {
    if (x.gone) fs.rmSync(x.p, { force: true });
    else { fs.mkdirSync(path.dirname(x.p), { recursive: true }); fs.copyFileSync(path.join(dir, String(x.i)), x.p); }
  }
  return items.map((x) => x.p);
}
module.exports = { locate, backup, undo };
