'use strict';
// Thư mục máy, phần ở tiến trình chính: liệt kê thư mục, lối tắt, ảnh nhỏ, theo dõi thay đổi. Chỉ đọc, không sửa hay xoá tệp nào.
const fs = require('fs'), path = require('path'), os = require('os');
const ANH = /^\.(png|jpe?g|gif|webp|bmp|ico|svg|tiff?|heic|avif)$/i, PHIM = /^\.(mp4|mkv|mov|avi|webm|wmv|m4v)$/i;
// tệp hệ thống Windows và tệp ẩn kiểu Unix: chỉ hiện khi bật "Hiện mục ẩn"
const AN = /^(\.|\$|~\$|desktop\.ini$|thumbs\.db$|ntuser\.|system volume information$|recovery$|config\.msi$|pagefile\.sys$|hiberfil\.sys$|swapfile\.sys$|dumpstack|bootmgr$|bootnxt$)/i;
const TOI = 4000; // thư mục quá lớn: chỉ đọc chừng này mục
async function lietKe(dir, o = {}) {
  let ds; try { ds = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { return { ok: false, loi: e.code === 'EPERM' || e.code === 'EACCES' ? 'Windows không cho mở thư mục này.' : e.code === 'ENOENT' ? 'Thư mục không còn nữa.' : 'Không mở được thư mục này.' }; }
  if (!o.an) ds = ds.filter((d) => !AN.test(d.name)); const tong = ds.length; ds = ds.slice(0, TOI); const ra = new Array(ds.length); let i = 0;
  // đọc cỡ và giờ sửa: 32 tệp một lúc cho nhanh mà không nghẽn ổ đĩa
  await Promise.all(Array.from({ length: 32 }, async () => { while (i < ds.length) { const k = i++, d = ds[k], p = path.join(dir, d.name); let s = null; try { s = await fs.promises.stat(p); } catch {} const thu = s ? s.isDirectory() : d.isDirectory(); ra[k] = { n: d.name, p, d: thu ? 1 : 0, s: s && !thu ? s.size : 0, t: s ? s.mtimeMs : 0, e: thu ? '' : path.extname(d.name).slice(1).toLowerCase() }; } }));
  return { ok: true, dir, ds: ra, tong, cha: path.dirname(dir) === dir ? '' : path.dirname(dir) };
}
const coAnh = (p) => ANH.test(path.extname(p)) || PHIM.test(path.extname(p)) || /\.pdf$/i.test(p);
module.exports = ({ ipcMain, app, nativeImage, send }) => {
  const h = (ten, fn) => ipcMain.handle(ten, (_e, ...a) => fn(...a));
  h('tm:ds', (dir, o) => (typeof dir === 'string' && path.isAbsolute(dir) ? lietKe(path.normalize(dir), o) : { ok: false, loi: 'Đường dẫn không hợp lệ.' }));
  // lối tắt: thư mục quen thuộc của Windows (hỏi hệ thống nên đúng cả khi đã dời sang ổ khác hay OneDrive) và các ổ đĩa
  h('tm:loi-tat', async () => {
    const co = async (p) => { try { return (await fs.promises.stat(p)).isDirectory(); } catch { return false; } }, ra = [], lay = (k) => { try { return app.getPath(k); } catch { return ''; } };
    for (const [k, n, i] of [['downloads', 'Tải xuống', 'upload'], ['desktop', 'Desktop', 'monitor'], ['pictures', 'Ảnh', 'image'], ['documents', 'Tài liệu', 'file']]) { const p = lay(k); if (p && await co(p)) ra.push({ k, n, i, p }); }
    for (const s of ['Screenshots', 'Ảnh chụp màn hình']) { const p = path.join(lay('pictures') || os.homedir(), s); if (await co(p)) { ra.splice(2, 0, { k: 'shot', n: 'Ảnh chụp', i: 'image', p }); break; } }
    const o = process.platform === 'win32' ? (await Promise.all([...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map(async (c) => ((await Promise.race([co(c + ':\\'), new Promise((r) => setTimeout(() => r(false), 1200))])) ? c : '')))).filter(Boolean).map((c) => ({ k: 'o', n: `Ổ ${c}`, i: 'server', p: c + ':\\' })) : [{ k: 'o', n: 'Máy', i: 'server', p: '/' }];
    return { ds: ra, o, nha: os.homedir() };
  });
  // ảnh nhỏ do Windows tạo (ảnh, video, trang đầu PDF); nhớ 600 cái gần nhất
  const nho = new Map();
  h('tm:anh', async (p, w = 160) => {
    if (typeof p !== 'string' || !coAnh(p)) return ''; let s; try { s = await fs.promises.stat(p); } catch { return ''; } const k = p + '|' + s.mtimeMs + '|' + w; if (nho.has(k)) return nho.get(k); let u = '';
    try { const im = await nativeImage.createThumbnailFromPath(p, { width: w, height: w }); if (!im.isEmpty()) u = im.toDataURL(); } catch {}
    nho.set(k, u); if (nho.size > 600) nho.delete(nho.keys().next().value); return u;
  });
  // theo dõi đúng một thư mục đang mở; dồn nhiều thay đổi liền nhau thành một lần báo
  let w = null, hen = 0; const thoi = () => { clearTimeout(hen); if (w) { try { w.close(); } catch {} w = null; } };
  h('tm:theo', (dir) => { thoi(); if (!dir) return false; try { w = fs.watch(dir, () => { clearTimeout(hen); hen = setTimeout(() => send('tm:doi', dir), 250); }); w.on('error', thoi); return true; } catch { return false; } });
  return { thoi };
};
Object.assign(module.exports, { lietKe, AN });
