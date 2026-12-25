// Tạo dist/latest.json cho tính năng tự cập nhật của Claude GUI.
// Dùng: npm run release  [-- "Ghi chú phát hành"]  [-- --publish "\\server\share\ClaudeGUI"]
// Sau đó chép latest.json + file .exe vào thư mục chung (hoặc dùng --publish để chép tự động),
// rồi đặt "Nguồn cập nhật" trong Cài đặt › Cập nhật trỏ tới thư mục đó.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const dist = path.join(root, 'dist');
const file = `ClaudeGUI-${pkg.version}-portable.exe`;
if (!fs.existsSync(path.join(dist, file))) {
  console.error(`Không thấy dist/${file}. Hãy chạy "npm run dist" trước.`);
  process.exit(1);
}
// Mô hình của nền sống không nằm trong git (assets/live/mo-hinh/NOTICE.md) → lấy mã mới về mà chưa chép sang thì đừng phát hành bản thiếu
const thieu = ['bael', 'bugatti', 'ham', 'nu', 'porsche', 'unicorn', 'xuong'].filter((n) => !fs.existsSync(path.join(root, 'assets/live/mo-hinh', n + '.js')));
if (thieu.length) { console.error('Thiếu gói mô hình trong assets/live/mo-hinh: ' + thieu.join(', ') + '. Xem NOTICE.md trong thư mục đó.'); process.exit(1); }
// Kiểm tra app.asar vừa đóng gói khớp mã nguồn (sửa tệp trong lúc electron-builder đang đóng gói làm lệch vị trí dữ liệu
// trong asar → bản phát hành treo ngay khi mở, như 1.24.4). Lệch thì dừng, không tạo latest.json / không phát hành.
{
  const asarFile = path.join(dist, 'win-unpacked', 'resources', 'app.asar');
  let asar = null;
  try { asar = require('@electron/asar'); } catch { console.error('Thiếu @electron/asar — không kiểm tra được app.asar.'); process.exit(1); }
  const list = ['main.js', 'preload.js', 'pet-preload.js'];
  const walk = (rel) => { for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) { const r = rel + '/' + e.name; if (e.isDirectory()) walk(r); else list.push(r); } };
  walk('src'); walk('assets');
  const bad = [];
  for (const rel of list) {
    if (!fs.existsSync(path.join(root, rel))) continue;
    let got = null;
    try { got = asar.extractFile(asarFile, rel.split('/').join(path.sep)); } catch { /* tệp nằm ngoài asar (asarUnpack) */ }
    if (!got) { const un = path.join(asarFile + '.unpacked', rel); if (fs.existsSync(un)) got = fs.readFileSync(un); }
    if (!got || !Buffer.from(got).equals(fs.readFileSync(path.join(root, rel)))) bad.push(rel);
  }
  // package.json bị electron-builder rút gọn khi đóng gói → chỉ kiểm tra đọc được và đúng phiên bản
  try { if (JSON.parse(asar.extractFile(asarFile, 'package.json').toString()).version !== pkg.version) bad.push('package.json (sai phiên bản)'); } catch { bad.push('package.json (không đọc được)'); }
  if (bad.length) {
    console.error(`app.asar KHÔNG khớp mã nguồn (${bad.length} tệp, vd: ${bad.slice(0, 5).join(', ')}). Có thể tệp bị sửa trong lúc đóng gói — build lại, đừng sửa tệp khi đang build.`);
    process.exit(1);
  }
  console.log(`Đã kiểm tra app.asar: ${list.length} tệp khớp mã nguồn.`);
}
const args = process.argv.slice(2);
const pi = args.indexOf('--publish');
const publishTo = pi >= 0 ? args[pi + 1] : null;
// npm trên Windows chạy script qua cmd.exe và có thể chèn dấu ^ (ký tự thoát của cmd) vào ghi chú → bỏ đi
const notes = args.filter((_a, i) => pi < 0 || (i !== pi && i !== pi + 1)).join(' ').replace(/\^(.?)/g, '$1').trim();
// Ký bằng khoá riêng của người phát hành (tạo một lần: node scripts/make-update-key.js). Từ 2.1.0 app từ chối bản không có chữ ký đúng.
const upd = require(path.join(root, 'src', 'update-sign.js'));
const keyFile = process.env.CLAUDE_GUI_UPDATE_KEY || path.join(require('os').homedir(), '.claude-gui-release', 'update-key.pem');
(async () => {
  if (!fs.existsSync(keyFile)) { console.error(`Không thấy khoá ký ${keyFile} — chép khoá từ bản sao lưu vào đó. KHÔNG tạo khoá mới: các máy đang dùng app chỉ nhận chữ ký của khoá cũ.`); process.exit(1); }
  const latest = { version: pkg.version, file, notes, date: new Date().toISOString(), ...(await upd.hashFile(path.join(dist, file))) };
  latest.sig = upd.sign(latest, fs.readFileSync(keyFile, 'utf8'));
  const bad = upd.check(latest, pkg.updateKeys);
  if (bad) { console.error('Tự kiểm chữ ký thất bại: ' + bad + ' (khoá riêng không khớp updateKeys trong package.json?)'); process.exit(1); }
  fs.writeFileSync(path.join(dist, 'latest.json'), JSON.stringify(latest, null, 2));
  console.log('Đã tạo dist/latest.json (đã ký):', latest);
  if (publishTo) {
    fs.mkdirSync(publishTo, { recursive: true });
    fs.copyFileSync(path.join(dist, file), path.join(publishTo, file));
    // chép xong exe mới đổi latest.json: máy khác không bao giờ thấy bản tin trỏ tới tệp chưa chép xong
    const e2 = await upd.checkFile(path.join(publishTo, file), latest);
    if (e2) { console.error('Tệp trong thư mục phát hành bị hỏng khi chép: ' + e2); process.exit(1); }
    fs.copyFileSync(path.join(dist, 'latest.json'), path.join(publishTo, 'latest.json'));
    console.log('Đã phát hành tới', publishTo);
  }
})().catch((e) => { console.error(e); process.exit(1); });
