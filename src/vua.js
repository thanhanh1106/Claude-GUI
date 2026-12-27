'use strict';
// Thanh công cụ tự vừa bề ngang: đo chỗ thật rồi cất bớt từng món ít cần (theo thứ tự đã định) cho tới khi vừa.
// Không thu nhỏ chữ hay icon. Đo bằng nội dung thật nên đúng với mọi kiểu giao diện, phông chữ và mọi tổ hợp nút.
// CSS dùng [data-hep~="<mức>"] để giấu món của mức đó.
(() => {
  const CG = window.CG, ds = [];
  // tràn ngang, hoặc đã cho xuống hàng hai mà vẫn rớt thêm hàng ba
  const tran = (b) => b.scrollWidth > b.clientWidth + 1 || (/hai/.test(b.dataset.hep) && new Set([...b.children].filter((e) => e.offsetWidth && e.offsetHeight > 4).map((e) => Math.round((e.offsetTop + e.offsetHeight / 2) / 14))).size > 2);
  // nội dung nào đang hiện + bề ngang: không đổi thì khỏi đo lại
  const dau = (b) => b.clientWidth + '|' + [...b.children].map((e) => e.className + e.textContent.length + e.textContent).join('|') + '|' + (document.documentElement.dataset.skin || '') + (document.documentElement.dataset.sv || '');
  function mot(x, ep) {
    const { b, muc } = x; if (!b.isConnected || !b.clientWidth) return;
    const k = dau(b); if (!ep && k === x.k) return; x.k = k;
    b.dataset.hep = ''; let i = 0; while (i < muc.length && tran(b)) b.dataset.hep = muc.slice(0, ++i).join(' ');
  }
  function gan(b, muc) {
    if (!b || ds.some((x) => x.b === b)) return;
    const x = { b, muc, k: '' }; ds.push(x);
    new ResizeObserver(() => mot(x)).observe(b);
    new MutationObserver(() => mot(x)).observe(b, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    mot(x);
  }
  const lai = () => ds.forEach((x) => mot(x, true));
  if (document.fonts) document.fonts.addEventListener('loadingdone', lai); // phông của kiểu nạp xong thì bề ngang chữ đổi
  CG.vua = { gan, lai };
  const $ = (s) => document.querySelector(s);
  gan($('.composer-bar'), ['mui', 'hoi', 'cay', 'so', 'tm', 'gia', 'che', 'tm2', 'suc', 'hai', 'dho', 'gui']);
  gan($('#vw-bar'), ['dong', 'thm', 'luu', 'rut', 'hai']);
  gan($('#titlebar'), ['nhanh', 'tm', 'so', 'tm2', 'kin']);
  gan($('.vw-tabs'), ['pop', 'srv', 'web', 'open']);

  // Khung chat không bao giờ bị các khung bên cạnh bóp mất: không đủ chỗ đứng cạnh nhau thì khung ít cần nhất nổi lên trên, có bóng, đóng lại là xong
  const ws = $('.workspace'), CHAT = 240, KHUNG = [['#details', 230], ['#nb-col', 260], ['#viewer', 240], ['#split-col', 240]].map(([s, m]) => ({ e: $(s), m })).filter((x) => x.e);
  function xep() {
    const lay = document.documentElement.classList.contains('lay'), mo = KHUNG.filter((x) => !x.e.classList.contains('hidden') && !x.e.classList.contains('cg-mini'));
    let can = CHAT + mo.reduce((a, x) => a + x.m, 0);
    for (const x of KHUNG) { const noi = !lay && ws.clientWidth > 0 && mo.includes(x) && can > ws.clientWidth; if (noi) can -= x.m; x.e.classList.toggle('noi', noi); }
  }
  if (ws) {
    new ResizeObserver(xep).observe(ws);
    const mb = new MutationObserver(xep); for (const x of KHUNG) mb.observe(x.e, { attributes: true, attributeFilter: ['class'] });
    mb.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); xep();
  }
})();
