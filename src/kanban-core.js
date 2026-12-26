'use strict';
// Xếp session vào cột Kanban. Hàm thuần để test được.
(() => {
  const NGAY = 86400000;
  // it: { id, mtime, wait, run, err } · mark: ['soat'|'xong', lúc đánh dấu]
  // Đang chạy / Chờ bạn là trạng thái thật nên luôn thắng; dấu tay chỉ còn hiệu lực khi session chưa có gì mới sau đó
  function cot(it, mark, now = Date.now()) {
    if (it.wait) return 'cho'; if (it.run) return 'chay';
    if (mark && mark[1] >= (it.mtime || 0) - 5000) return mark[0];
    return it.err || now - (it.mtime || 0) < 3 * NGAY ? 'soat' : 'xong';
  }
  const gon = (m, max = 400) => Object.fromEntries(Object.entries(m).sort((a, b) => b[1][1] - a[1][1]).slice(0, max));
  const api = { cot, gon };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.CGKanban = api;
})();
