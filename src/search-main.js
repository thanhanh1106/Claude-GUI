'use strict';
// Cầu nối tìm kiếm nội dung: giữ worker, gọi / chờ trả lời. Xem search-worker.js.
const fs = require('fs');
const path = require('path');
module.exports = ({ dbFile, root, enabled }) => {
  let w = null, seq = 0, last = 0, fail = '';
  const waits = new Map();
  function worker() {
    if (w) return w;
    const { Worker } = require('worker_threads');
    // nạp mã nguồn dạng chuỗi: khi đóng gói, tệp nằm trong app.asar
    w = new Worker(fs.readFileSync(path.join(__dirname, 'search-worker.js'), 'utf8'), { eval: true, workerData: { db: dbFile } });
    w.on('message', (m) => { const f = waits.get(m.id); if (f) { waits.delete(m.id); f(m); } });
    const dead = (e) => { fail = e && e.message ? e.message : fail; w = null; for (const f of waits.values()) f({ error: fail || 'Bộ tìm kiếm đã dừng' }); waits.clear(); };
    w.on('error', dead); w.on('exit', () => dead());
    w.unref();
    return w;
  }
  const call = (op, o = {}) => new Promise((resolve) => { const id = ++seq; waits.set(id, resolve); try { worker().postMessage({ id, op, root: root(), ...o }); } catch (e) { waits.delete(id); resolve({ error: e.message }); } });
  const update = () => { if (!enabled()) return; last = Date.now(); return call('update'); };
  return {
    start() { setTimeout(update, 12000); setInterval(() => { if (Date.now() - last > 4.5 * 60e3) update(); }, 60e3).unref(); },
    async search(q, limit, per) { if (!enabled()) return { off: true, groups: [] }; if (!last) update(); const r = await call('search', { q: String(q || '').slice(0, 200), limit, per }); return r.error ? { error: r.error, groups: [] } : r.v; },
    async info() { if (!enabled()) return { off: true }; const r = await call('state'); let size = 0; for (const x of ['', '-wal']) try { size += fs.statSync(dbFile + x).size; } catch {} return { ...(r.v || {}), error: r.error, size }; },
    // tắt = xoá luôn chỉ mục khỏi máy
    async clear() { if (w) { await call('close'); const x = w; w = null; await x.terminate().catch(() => {}); } last = 0; for (const x of ['', '-wal', '-shm']) fs.rmSync(dbFile + x, { force: true }); return true; },
    update,
  };
};
