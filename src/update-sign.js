'use strict';
// Chữ ký bản cập nhật (Ed25519). Dùng chung cho app (kiểm tra trước khi cài) và scripts/release.js (ký lúc phát hành).
// Khoá riêng chỉ nằm trên máy phát hành (~/.claude-gui-release/update-key.pem), KHÔNG vào repo.
// Khoá công khai nằm trong package.json → "updateKeys" (nhiều khoá: đổi khoá dần được, bản cũ vẫn nhận).
const crypto = require('crypto');
const fs = require('fs');

const TAG = 'claude-gui-update-v1';
const FILE_RE = /^ClaudeGUI-(\d+\.\d+\.\d+)-portable\.exe$/;
// Mọi trường app dùng đều nằm trong phần được ký (kể cả ghi chú: hiện cho người dùng đọc)
const payload = (j) => Buffer.from(JSON.stringify([TAG, String(j.version), String(j.file), Number(j.size), String(j.sha256), String(j.date), String(j.notes || '')]), 'utf8');

function sign(j, privPem) { return crypto.sign(null, payload(j), crypto.createPrivateKey(privPem)).toString('base64'); }
const pubKey = (b64) => crypto.createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' });
const pubOf = (privPem) => crypto.createPublicKey(crypto.createPrivateKey(privPem)).export({ format: 'der', type: 'spki' }).toString('base64');

// → '' nếu hợp lệ, ngược lại là lý do
function check(j, keys) {
  if (!j || typeof j !== 'object') return 'Nguồn cập nhật không có thông tin phiên bản.';
  const m = FILE_RE.exec(String(j.file || ''));
  if (!m) return 'Tên tệp cập nhật không hợp lệ.';
  if (m[1] !== String(j.version)) return 'Tên tệp không khớp số phiên bản.';
  if (!j.sig) return 'Bản này không có chữ ký của người phát hành.';
  if (!/^[0-9a-f]{64}$/.test(String(j.sha256 || '')) || !(Number(j.size) > 0)) return 'Thiếu mã kiểm tra (SHA-256) của tệp.';
  const sig = Buffer.from(String(j.sig), 'base64');
  const ok = (keys || []).some((k) => { try { return crypto.verify(null, payload(j), pubKey(k), sig); } catch { return false; } });
  return ok ? '' : 'Chữ ký không khớp — tệp không phải do người phát hành Claude GUI tạo ra.';
}
function hashFile(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256'); let size = 0;
    fs.createReadStream(file).on('data', (d) => { h.update(d); size += d.length; }).on('error', reject).on('end', () => resolve({ sha256: h.digest('hex'), size }));
  });
}
// tệp tải về đúng là tệp đã ký
async function checkFile(file, j) {
  const r = await hashFile(file);
  if (r.size !== Number(j.size)) return `Tệp tải về không đủ (${r.size} / ${j.size} byte).`;
  return r.sha256 === j.sha256 ? '' : 'Tệp tải về không khớp mã kiểm tra — đã bỏ, không cài.';
}
module.exports = { sign, check, checkFile, hashFile, pubOf, FILE_RE };
