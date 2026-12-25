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
  let p = found.o.parentUuid || '', n = 0, parent = '', lost = false;
  while (p) {
    const o = n++ < 600 && by.get(p);
    if (!o) { lost = true; break; }
    if ((o.type === 'user' || o.type === 'assistant') && !o.isSidechain) { parent = o.uuid; break; }
    if (o.type === 'system' && o.subtype === 'compact_boundary') { lost = true; break; } // ngay sau khi nén: phần trước không còn trong context
    p = o.parentUuid || '';
  }
  // có tin cha mà không lần ra (quá xa, hoặc ngay sau chỗ nén) → đừng coi là tin đầu tiên, không thì session tách ra bị trống
  const far = !parent && lost;
  return { offset: found.offset, parent, far, compacted, t: Date.parse(found.o.timestamp) || 0 };
}
// Tệp do subagent sửa từ lúc gửi tin: điểm lưu của CLI không gồm các tệp này nên không khôi phục được, phải nói cho người dùng biết
async function subEdits(sessionFile, since) {
  const out = new Set(), todo = [path.join(sessionFile.replace(/\.jsonl$/i, ''), 'subagents')];
  while (todo.length) {
    const d = todo.pop();
    let L = []; try { L = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of L) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'model-calls') todo.push(f); continue; }
      if (!e.name.endsWith('.jsonl')) continue;
      try { if (fs.statSync(f).mtimeMs < since) continue; } catch { continue; }
      for await (const line of require('readline').createInterface({ input: fs.createReadStream(f, { encoding: 'utf8' }), crlfDelay: Infinity })) {
        if (!line.includes('"tool_use"') || !/"name":"(Edit|Write|MultiEdit|NotebookEdit)"/.test(line)) continue;
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.type !== 'assistant' || !o.message || !Array.isArray(o.message.content) || (Date.parse(o.timestamp) || 0) < since) continue;
        for (const b of o.message.content) if (b && b.type === 'tool_use' && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name) && b.input) { const q = b.input.file_path || b.input.notebook_path; if (typeof q === 'string' && q) out.add(path.resolve(q)); }
      }
    }
  }
  return [...out];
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
  for (const old of fs.readdirSync(root).filter((x) => /^\d{4}-\d\d-\d\dT/.test(x)).sort().slice(0, -KEEP)) try { fs.rmSync(path.join(root, old), { recursive: true, force: true }); } catch {}
  return id;
}
const hashOf = (p) => { try { return crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex'); } catch (e) { return e.code === 'ENOENT' ? '' : '?'; } };
const listOf = (root, id) => {
  if (!/^[\w-]+$/.test(id || '')) throw new Error('Mã sao lưu không hợp lệ');
  const f = path.join(root, id, 'ds.json');
  if (!fs.existsSync(f)) throw new Error('Bản sao lưu này đã được dọn (chỉ giữ ' + KEEP + ' lần gần nhất).');
  return { f, items: JSON.parse(fs.readFileSync(f, 'utf8')) };
};
// ghi lại nội dung ngay sau khi khôi phục: lúc hoàn tác biết tệp nào đã được sửa tiếp
function mark(root, id) { const { f, items } = listOf(root, id); for (const x of items) x.after = hashOf(x.p); fs.writeFileSync(f, JSON.stringify(items)); return true; }
// → { changed } khi có tệp đã sửa tiếp (chưa làm gì, chờ người dùng đồng ý), hoặc { files, failed, back: mã sao lưu của trạng thái vừa bị thay }
function undo(root, id, force) {
  const { items } = listOf(root, id), dir = path.join(root, id);
  const changed = items.filter((x) => x.after !== undefined && hashOf(x.p) !== x.after).map((x) => x.p);
  if (changed.length && !force) return { changed };
  const back = backup(root, items.map((x) => x.p)), failed = [];
  for (const x of items) {
    try {
      if (x.gone) fs.rmSync(x.p, { force: true });
      else {
        const src = path.join(dir, String(x.i));
        const h = hashOf(src); if (h !== '?' && h === hashOf(x.p)) continue; // đã giống → khỏi đụng (tệp chỉ đọc vẫn qua được)
        fs.mkdirSync(path.dirname(x.p), { recursive: true }); fs.copyFileSync(src, x.p);
      }
    } catch (e) { failed.push({ p: x.p, why: /EPERM|EACCES|EBUSY/.test(e.code) ? 'chỉ đọc hoặc đang bị khoá' : e.message }); } // một tệp hỏng không chặn các tệp còn lại
  }
  mark(root, back);
  return { files: items.map((x) => x.p), failed, back };
}
module.exports = { locate, subEdits, backup, mark, undo };
