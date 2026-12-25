// Tạo khoá ký bản cập nhật — CHỈ chạy một lần cho cả vòng đời của app (hoặc khi chủ động đổi khoá).
//   node scripts/make-update-key.js
// Khoá riêng ghi vào ~/.claude-gui-release/update-key.pem (không ghi đè nếu đã có); in ra khoá công khai để thêm vào package.json → "updateKeys".
// Mất khoá riêng = các máy đang dùng app không nhận bản mới nữa (phải tải tay) → cất một bản sao ở nơi khác.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pubOf } = require('../src/update-sign.js');

const file = process.env.CLAUDE_GUI_UPDATE_KEY || path.join(os.homedir(), '.claude-gui-release', 'update-key.pem');
if (!fs.existsSync(file)) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(file, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  if (process.platform === 'win32') {
    // cấp quyền theo SID: tên người dùng có thể trùng tên máy (ADMIN\Admin) → icacls hiểu nhầm
    const { execFileSync } = require('child_process');
    const sid = /S-1-[\d-]+/.exec(execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh']).toString())[0];
    execFileSync('icacls', [file, '/inheritance:r', '/grant:r', `*${sid}:F`], { stdio: 'ignore' });
  }
  console.log('Đã tạo khoá riêng:', file);
} else console.log('Khoá riêng đã có:', file);
console.log('Khoá công khai (package.json → updateKeys):', pubOf(fs.readFileSync(file, 'utf8')));
