'use strict';
// Danh sách kiểu giao diện (khung, chữ, màu, chất liệu). Kiểu KHÔNG phụ thuộc nền: nền (ảnh, cảnh, nền sống) chọn riêng ở Kho theme,
// chữ luôn nằm trên khung có màu của kiểu nên nền nào cũng đọc được.
// Mỗi biến thể màu: d = tối; p = [thanh bên, khung chính, bảng phải]; t = [chữ, chữ phụ, chữ mờ]; a = màu nhấn, on = chữ trên màu nhấn;
// o e w b p2 c = xanh, đỏ, vàng, lam, tím, lục lam (dùng cho mã, diff, terminal); s = [hoạ tiết 1, hoạ tiết 2] của chất liệu; nen = nền trơn khi không đặt nền.
(() => {
  const G = (a, b, x = '82% 10%') => `radial-gradient(110% 90% at ${x},${a},${b} 68%)`;
  const JB = '"JetBrains Mono","Cascadia Code",Consolas,monospace';
  const L = [
    // ================= Trầm và tinh =================
    { id: 'kinh', n: 'Kính', m: 'Kính mờ nhiều lớp, viền sáng chạy theo chuột', g: 'tinh', f: '"Be Vietnam Pro"', h: '"Saira"', mono: JB, v: {
      cam: { n: 'Khói cam', d: 1, p: ['#14191f', '#181d24', '#14191f'], t: ['#f2f5f7', '#d6dce1', '#b3bcc4'], a: '#ff6d38', on: '#160700', o: '#83e3a1', e: '#ff9d92', w: '#ffc58a', b: '#8fc7ff', p2: '#d3b8ff', c: '#a9ecd8', s: ['#ff6d38', '#ffffff'], nen: G('#39434d', '#161b20') },
      vang: { n: 'Khói vàng', d: 1, p: ['#14191f', '#181d24', '#14191f'], t: ['#f2f5f7', '#d6dce1', '#b3bcc4'], a: '#ffc31f', on: '#1a1200', o: '#83e3a1', e: '#ff9d92', w: '#ffc58a', b: '#8fc7ff', p2: '#d3b8ff', c: '#a9ecd8', s: ['#ffc31f', '#ffffff'], nen: G('#464335', '#1b1a16') },
      lam: { n: 'Khói lam', d: 1, p: ['#121922', '#161e28', '#121922'], t: ['#f0f5fa', '#d0dbe6', '#a9b8c6'], a: '#7cc0ff', on: '#04121f', o: '#83e3a1', e: '#ff9d92', w: '#ffc58a', b: '#a8d2ff', p2: '#d3b8ff', c: '#a9ecd8', s: ['#7cc0ff', '#ffffff'], nen: G('#2f4a63', '#121a23') },
      suong: { n: 'Sương sáng', d: 0, p: ['#ecf0f4', '#f6f8fa', '#ecf0f4'], t: ['#141a21', '#333d48', '#4a5561'], a: '#c4420f', on: '#ffffff', o: '#125a30', e: '#8c1d0e', w: '#7a4a00', b: '#17458a', p2: '#4a3590', c: '#085046', s: ['#e8551c', '#ffffff'], nen: G('#dfe6ec', '#aab7c4') } } },
    { id: 'may', n: 'Bàn máy', m: 'Vỏ nhôm phay, phím nổi, màn hình chấm báo nhịp làm việc', g: 'tinh', f: '"Hanken Grotesk"', h: '"Hanken Grotesk"', mono: JB, v: {
      sang: { n: 'Nhôm sáng', d: 0, p: ['#cfd1cb', '#ecede8', '#d6d8d2'], t: ['#1c1e1c', '#33362f', '#454941'], a: '#b63a06', on: '#ffffff', o: '#0f5e31', e: '#9c2a14', w: '#7a4600', b: '#1e4f86', p2: '#5a3a8a', c: '#0a5650', s: ['#ff5a1c', '#ffffff'], nen: G('#e8e9e4', '#a5a8a0', '80% 10%') },
      toi: { n: 'Than chì', d: 1, p: ['#262924', '#30332d', '#2a2d28'], t: ['#eff1ea', '#ced2c8', '#b7bdb0'], a: '#ff7a43', on: '#240a00', o: '#8be3a6', e: '#ffa48c', w: '#ffce85', b: '#9cc9f5', p2: '#d2bdf5', c: '#9be5d6', s: ['#ff5a1c', '#ffffff'], nen: G('#4d5149', '#191b17', '80% 10%') } } },
    { id: 've', n: 'Bản vẽ', m: 'Giấy kỹ thuật, nét mảnh, bút chì đỏ khoanh chỗ cần bạn', g: 'tinh', f: '"Barlow"', h: '"Barlow Condensed"', mono: JB, tin: 1, v: {
      lam: { n: 'Giấy xanh', d: 1, p: ['#17437b', '#17437b', '#17437b'], t: ['#f6faff', '#dbe7f7', '#cfdff3'], a: '#ffe07f', on: '#14305f', o: '#a8efc0', e: '#ffc4b8', w: '#ffe08a', b: '#bcd8ff', p2: '#dbe4ff', c: '#aef0dc', s: ['#ffffff', '#ffffff'], nen: G('#33629f', '#123660') },
      can: { n: 'Giấy can', d: 0, p: ['#e6e8e1', '#e6e8e1', '#e6e8e1'], t: ['#14305f', '#2f4a78', '#3a507b'], a: '#8c1b0d', on: '#ffffff', o: '#1c6338', e: '#931f0f', w: '#7a3609', b: '#1d4a94', p2: '#6d267c', c: '#085049', s: ['#203e78', '#203e78'], nen: G('#cfd3c8', '#a3aaa0') } } },
    { id: 'poster', n: 'Áp phích', m: 'Chữ cỡ lớn, lưới chặt, một mảng màu đặc', g: 'tinh', f: '"Archivo"', h: '"Archivo"', mono: JB, tin: 1, v: {
      do: { n: 'Đỏ', d: 0, p: ['#ffffff', '#f6f5f1', '#ffffff'], t: ['#0c0c0c', '#2b2b2a', '#565552'], a: '#d3001f', on: '#ffffff', o: '#0b6b35', e: '#b00018', w: '#7d4b00', b: '#0b3fbf', p2: '#5b1fa8', c: '#00605c', s: ['#d3001f', '#0c0c0c'], nen: 'linear-gradient(115deg,#d3001f 0 46%,#e9e6de 46%)' },
      lam: { n: 'Lam', d: 1, p: ['#0b2fb8', '#0d36cf', '#0b2fb8'], t: ['#ffffff', '#e4eaff', '#cfd9ff'], a: '#ffd400', on: '#10142e', o: '#a6f5bf', e: '#ffc3c3', w: '#ffe36b', b: '#c6d6ff', p2: '#efd2ff', c: '#b6f7f2', s: ['#ffd400', '#ffffff'], nen: 'linear-gradient(115deg,#ffd400 0 46%,#0a1f7a 46%)' },
      den: { n: 'Đen vàng', d: 1, p: ['#0f0f0f', '#161616', '#0f0f0f'], t: ['#fafaf5', '#d9d8d2', '#aeada6'], a: '#ffcf00', on: '#141100', o: '#7fe0a0', e: '#ff8f86', w: '#ffcf70', b: '#94bcff', p2: '#d6b4ff', c: '#8fe6e0', s: ['#ffcf00', '#fafaf5'], nen: 'linear-gradient(115deg,#ffcf00 0 46%,#242424 46%)' } } },
    { id: 'so', n: 'Sổ tay', m: 'Giấy kẻ, băng dính hoa, giấy nhớ vàng, nét bút chì', g: 'tinh', f: '"Nunito"', h: '"Patrick Hand"', mono: JB, tin: 1, v: {
      ke: { n: 'Giấy kẻ', d: 0, p: ['#f3ead6', '#fdfbf4', '#f3ead6'], t: ['#26304a', '#414b66', '#565f78'], a: '#c2382b', on: '#ffffff', o: '#20693c', e: '#a92c1c', w: '#825000', b: '#1f56a8', p2: '#6b3a9c', c: '#0b5f63', s: ['#7fa9dc', '#e2574a'], nen: G('#d9c3a0', '#a98a63') },
      kraft: { n: 'Giấy nâu', d: 0, p: ['#c9a678', '#e3c9a1', '#c9a678'], t: ['#2b1a0c', '#3f2917', '#4d3420'], a: '#7d2417', on: '#fff5e4', o: '#1f5130', e: '#7f1d10', w: '#6a3a00', b: '#1c3f7a', p2: '#53286f', c: '#0a4a4a', s: ['#8a6237', '#fff5e4'], nen: G('#6e4a2c', '#3a2413') },
      bang: { n: 'Bảng phấn', d: 1, p: ['#1c3a32', '#234a3f', '#1c3a32'], t: ['#f4f6ee', '#dbe4d8', '#c0d0c3'], a: '#ffe27a', on: '#1d2a18', o: '#a9f0b8', e: '#ffb9ab', w: '#ffe27a', b: '#b3dcff', p2: '#e6c9ff', c: '#b0f2ea', s: ['#ffffff', '#ffe27a'], nen: G('#7a5233', '#3a2414') } } },
    // ================= Chất Việt =================
    { id: 'son', n: 'Sơn mài', m: 'Then đen, vàng quỳ lấp lánh ở mép, dấu son', g: 'viet', f: '"Alegreya Sans"', h: '"Alegreya"', mono: JB, tin: 1, v: {
      then: { n: 'Then đỏ', d: 1, p: ['#140b09', '#1a0f0c', '#140b09'], t: ['#f4ead8', '#d6c8b0', '#b8a992'], a: '#e0b464', on: '#2a170d', o: '#b3c97f', e: '#ec8a72', w: '#e9c27a', b: '#a9c3d6', p2: '#efac8e', c: '#c9d39f', s: ['#e8b65a', '#c4452a'], nen: G('#4a2017', '#170c09', '80% 10%') },
      lam: { n: 'Then lam', d: 1, p: ['#091117', '#0c161e', '#091117'], t: ['#eef0ea', '#c4cfd0', '#97a6aa'], a: '#e0b464', on: '#1d1508', o: '#a4d0a0', e: '#ef9a86', w: '#e9c27a', b: '#96c8e0', p2: '#e2b7c9', c: '#9fd8cf', s: ['#e8b65a', '#2f7a90'], nen: G('#1f4552', '#0a141b', '80% 10%') },
      son: { n: 'Son đỏ', d: 1, p: ['#5a1009', '#68140c', '#5a1009'], t: ['#fff3e2', '#f3d9c4', '#e6bfa8'], a: '#f0c46c', on: '#3a0b05', o: '#dbe9a8', e: '#ffc3b2', w: '#ffd68a', b: '#c9defa', p2: '#ffd0bd', c: '#d6efd0', s: ['#f0c46c', '#ff8a5c'], nen: G('#8f2617', '#3a0a06', '80% 10%') } } },
    { id: 'mac', n: 'Thuỷ mặc', m: 'Giấy dó, núi mực loang ở chân khung, chữ thấm dần', g: 'viet', f: '"Literata"', h: '"Charm"', mono: JB, tin: 1, v: {
      giay: { n: 'Giấy dó', d: 0, vet: '#bdb8b0', p: ['#f3ede0', '#f3ede0', '#f3ede0'], t: ['#1b1c20', '#3e3d3f', '#5f5b57'], a: '#a8321f', on: '#fdf6e8', o: '#285a37', e: '#98301c', w: '#7a4a08', b: '#27468a', p2: '#573778', c: '#165a52', s: ['#23262e', '#ffffff'], nen: G('#d9d0bd', '#b9ae98') },
      lam: { n: 'Men lam', d: 0, p: ['#f1f5fa', '#f1f5fa', '#f1f5fa'], t: ['#122457', '#30416f', '#4d5c85'], a: '#1f4bb0', on: '#f4f8ff', o: '#1d5f3c', e: '#9a2a22', w: '#7a4a08', b: '#1f4bb0', p2: '#4b3a94', c: '#0a5057', s: ['#1c3a86', '#ffffff'], nen: G('#d5e0ee', '#a9bbd4') },
      dem: { n: 'Giấy mực đêm', d: 1, p: ['#090c16', '#0b0f1b', '#090c16'], t: ['#eceff8', '#c0c7dc', '#97a0ba'], a: '#ee7560', on: '#1c0703', o: '#8fd6a8', e: '#ff9c88', w: '#ffbe8a', b: '#9db8ff', p2: '#d9c4ff', c: '#97e0d2', s: ['#8ea4e6', '#ffffff'], nen: G('#2b3452', '#0b0e18') } } },
    { id: 'cham', n: 'Chàm', m: 'Vải thô khâu chỉ tay trên nền nhuộm chàm', g: 'viet', f: '"Reddit Sans"', h: '"Bricolage Grotesque"', mono: JB, tin: 1, v: {
      cham: { n: 'Chàm', d: 0, vet: '#c8c0ae', p: ['#14204e', '#e7dcc5', '#14204e'], t: ['#1d2440', '#3a4262', '#454d69'], a: '#a02a18', on: '#fdf3e2', o: '#17502f', e: '#87200f', w: '#6d4200', b: '#233f96', p2: '#5a2d86', c: '#0b5058', s: ['#f3bd45', '#ffffff'], ben: ['#f1f2ec', '#ced5e2', '#abb6cc', '#f3bd45', 1], nen: G('#4a5fae', '#1b2a63', '80% 10%') },
      do: { n: 'Dao đỏ', d: 0, vet: '#c8c0ae', p: ['#5c1414', '#e7dcc5', '#5c1414'], t: ['#1d2440', '#3a4262', '#454d69'], a: '#1d2858', on: '#fdf3e2', o: '#17502f', e: '#87200f', w: '#6d4200', b: '#233f96', p2: '#5a2d86', c: '#0b5058', s: ['#f3bd45', '#ffffff'], ben: ['#f7efe6', '#ecd3cd', '#dcb6ae', '#f3bd45', 1], nen: G('#b04436', '#5a1414', '80% 10%') } } },
    { id: 'dongho', n: 'Đông Hồ', m: 'Giấy điệp óng, nét ván khắc, màu in lệch từng bản', g: 'viet', f: '"Be Vietnam Pro"', h: '"Fraunces"', mono: JB, tin: 1, v: {
      diep: { n: 'Giấy điệp', d: 0, p: ['#f0dfb8', '#f8eed6', '#f0dfb8'], t: ['#231a12', '#43352a', '#5d4c3d'], a: '#b3271c', on: '#fff4dc', o: '#205f3c', e: '#a02015', w: '#7d4a00', b: '#1f4a86', p2: '#6a2c68', c: '#0c5a56', s: ['#231a12', '#ffffff'], nen: G('#d9a63c', '#8a4a1c') },
      do: { n: 'Giấy đỏ', d: 1, p: ['#98190f', '#a81f14', '#98190f'], t: ['#fff3d4', '#ffe3b8', '#fbd3a0'], a: '#ffd35a', on: '#4a0d05', o: '#d9f0a8', e: '#ffd0c0', w: '#ffdc7a', b: '#d3e4ff', p2: '#ffd6e6', c: '#ccf0dc', s: ['#ffd35a', '#ffe9a8'], nen: G('#e0a02c', '#5c0f08') },
      van: { n: 'Ván khắc', d: 1, p: ['#2a1c12', '#342418', '#2a1c12'], t: ['#f6e8cb', '#ddc9a6', '#c4ad88'], a: '#e8a33a', on: '#241405', o: '#b5d08a', e: '#f29a84', w: '#f0c26a', b: '#a8c8e8', p2: '#e4b6cf', c: '#a6d8c6', s: ['#0e0804', '#e8a33a'], nen: G('#6b4a2c', '#1c1009') } } },
    // ================= Đêm và đèn =================
    { id: 'hem', n: 'Hẻm đêm', m: 'Biển đèn ống báo trạng thái, hộp đèn vàng khi cần bạn', g: 'dem', f: '"Onest"', h: '"Phudu"', mono: JB, bien: 1, tin: 1, v: {
      neon: { n: 'Đèn đỏ', d: 1, p: ['#091417', '#0c191c', '#091417'], t: ['#f8f2e6', '#d2d6cd', '#a5b2ac'], a: '#ffcf3f', on: '#1b1200', o: '#7de3b4', e: '#ff9b8e', w: '#ffcf7a', b: '#8fe0ff', p2: '#ffc0cb', c: '#8ff0c8', s: ['#ff4a55', '#23d3ae'], nen: G('#24484a', '#081012') },
      vang: { n: 'Đèn vàng', d: 1, p: ['#12120b', '#181710', '#12120b'], t: ['#f8f2e6', '#d9d5c4', '#b2ad98'], a: '#ffcf3f', on: '#1b1200', o: '#a8dc7c', e: '#ff9b8e', w: '#ffcf7a', b: '#9fd2ee', p2: '#ffc6b0', c: '#b5e8b0', s: ['#ffb03a', '#9fd46a'], nen: G('#5a4420', '#141008') } } },
    { id: 'cyber', n: 'Cyberpunk', m: 'Góc vát, sọc cảnh báo, nhiễu sóng khi chuyển cảnh', g: 'dem', f: '"Chakra Petch"', h: '"Chakra Petch"', mono: JB, cat: 22, v: {
      vang: { n: 'Vàng cảnh báo', d: 1, p: ['#0b0c10', '#101117', '#0b0c10'], t: ['#f4f3e4', '#cfd2cc', '#a4aaa9'], a: '#fcee0a', on: '#0b0c10', o: '#3df5a5', e: '#ff7b8d', w: '#ffc24a', b: '#5ce1ff', p2: '#ff86c8', c: '#41f0e6', s: ['#fcee0a', '#00e5ff'], nen: G('#3b3a12', '#08090c') },
      do: { n: 'Đỏ xâm nhập', d: 1, p: ['#160509', '#1d070d', '#160509'], t: ['#ffeceb', '#efc4c4', '#cf9a9c'], a: '#ff4d5e', on: '#1a0206', o: '#5bf0b0', e: '#ff8f8f', w: '#ffc24a', b: '#63dcf5', p2: '#ff9ad0', c: '#5cf2e8', s: ['#ff4d5e', '#29e6f2'], nen: G('#5c0e1c', '#0d0305') },
      lam: { n: 'Lam lưới', d: 1, p: ['#06101a', '#081724', '#06101a'], t: ['#e9fbff', '#bcdbe6', '#8fb4c2'], a: '#19e3ff', on: '#02121a', o: '#4df5b2', e: '#ff8aa0', w: '#ffd05c', b: '#7cc7ff', p2: '#ff8be0', c: '#19e3ff', s: ['#19e3ff', '#ff3fa4'], nen: G('#0f3c55', '#040a12') } } },
    { id: 'bang80', n: 'Băng từ 80', m: 'Mặt trời sọc, lưới phối cảnh, băng cát-xét quay thật', g: 'dem', f: '"Exo 2"', h: '"Kanit"', mono: JB, v: {
      hong: { n: 'Hồng tím', d: 1, p: ['#170b30', '#1d0e3b', '#170b30'], t: ['#fbf0ff', '#dcc8f2', '#b9a2d8'], a: '#ff5fc4', on: '#25001c', o: '#6ff0c0', e: '#ff8fa3', w: '#ffc76b', b: '#7fd0ff', p2: '#d59bff', c: '#4fe9f2', s: ['#ff4fbd', '#35d9ff'], nen: 'linear-gradient(180deg,#1b0a3c,#5a1a70 46%,#ff5f9e 62%,#ffb35c 70%,#1a0933 70.2%)' },
      hoang: { n: 'Hoàng hôn', d: 1, p: ['#2a0d23', '#34112a', '#2a0d23'], t: ['#fff1e8', '#f3cfc4', '#d9a89f'], a: '#ff9a3d', on: '#2a0f00', o: '#a5eaa0', e: '#ff9a94', w: '#ffcf70', b: '#9fcbff', p2: '#f2a4ea', c: '#8ce8dc', s: ['#ff7a3d', '#ffd05c'], nen: 'linear-gradient(180deg,#3a1038,#8a2350 44%,#ff7a4a 60%,#ffd05c 70%,#2a0d23 70.2%)' },
      lanh: { n: 'Băng giá', d: 1, p: ['#071a30', '#0a213c', '#071a30'], t: ['#eefaff', '#c4dcee', '#98b8d2'], a: '#42e2f5', on: '#02151c', o: '#7af0c2', e: '#ff9cac', w: '#ffd37c', b: '#8fc2ff', p2: '#cbaeff', c: '#42e2f5', s: ['#42e2f5', '#c77dff'], nen: 'linear-gradient(180deg,#06142c,#123f74 46%,#45b7e8 62%,#d6f6ff 70%,#071a30 70.2%)' } } },
    { id: 'crt', n: 'Phốt-pho', m: 'Màn hình ống tia, chữ phát sáng, dòng quét', g: 'dem', f: '"IBM Plex Mono"', h: '"VT323"', mono: '"IBM Plex Mono",Consolas,monospace', v: {
      luc: { n: 'Lục', d: 1, p: ['#04120a', '#05160c', '#04120a'], t: ['#b9ffcd', '#8ee8a9', '#6cc489'], a: '#5dff91', on: '#02120a', o: '#5dff91', e: '#ffb08c', w: '#f0f58a', b: '#9df0e4', p2: '#d2f7a0', c: '#8ff5d0', s: ['#5dff91', '#5dff91'], nen: G('#0f3a20', '#020804') },
      ho: { n: 'Hổ phách', d: 1, p: ['#150b02', '#1a0e03', '#150b02'], t: ['#ffd9a0', '#f2b96a', '#cf954a'], a: '#ffb000', on: '#1a0e00', o: '#d8e07a', e: '#ff9a7a', w: '#ffd060', b: '#ffcf9a', p2: '#ffb8a0', c: '#f0e0a0', s: ['#ffb000', '#ffb000'], nen: G('#4a2c08', '#0b0601') },
      trang: { n: 'Trắng lạnh', d: 1, p: ['#0a0f14', '#0d1319', '#0a0f14'], t: ['#e6f2ff', '#bccddf', '#93a8be'], a: '#cfe6ff', on: '#0a0f14', o: '#aef0c4', e: '#ffb0a4', w: '#ffe2a0', b: '#a8d0ff', p2: '#dcc8ff', c: '#b0f0f0', s: ['#cfe6ff', '#cfe6ff'], nen: G('#26384c', '#05080b') } } },
    { id: 'lai', n: 'Buồng lái', m: 'Kính ngắm, thước đo quanh khung, khoá mục tiêu khi xin quyền', g: 'dem', f: '"Saira"', h: '"Saira"', mono: JB, v: {
      luc: { n: 'Lục dạ quang', d: 1, p: ['#071512', '#0a1b17', '#071512'], t: ['#e4fff4', '#b8e0d0', '#8bbcab'], a: '#4dffb4', on: '#02150e', o: '#4dffb4', e: '#ff9484', w: '#ffc857', b: '#8ad7ff', p2: '#cdbcff', c: '#6cf5e4', s: ['#4dffb4', '#ffc857'], nen: G('#17463a', '#040c0a') },
      cam: { n: 'Cam tác chiến', d: 1, p: ['#180e06', '#1e1208', '#180e06'], t: ['#fff1e0', '#ecc9a4', '#c79f78'], a: '#ff9d2e', on: '#1c0d00', o: '#a5e88a', e: '#ff8a78', w: '#ffd25c', b: '#9ccfff', p2: '#ecbcff', c: '#9be8d4', s: ['#ff9d2e', '#5cd6ff'], nen: G('#5a3510', '#0d0702') },
      lam: { n: 'Lam không gian', d: 1, p: ['#081224', '#0b182e', '#081224'], t: ['#eaf3ff', '#c0d2ec', '#94abcb'], a: '#6fb4ff', on: '#03101f', o: '#7ceab0', e: '#ff94a0', w: '#ffc857', b: '#9ccbff', p2: '#ccb6ff', c: '#7ce4f2', s: ['#6fb4ff', '#ff5c6c'], nen: G('#1d3c6b', '#050b18') } } },
    // ================= Phiêu lưu =================
    { id: 'dong', n: 'Đồng cỏ', m: 'Màu nước trong trẻo, mây trôi, cỏ lay theo gió', g: 'phieu', f: '"Nunito"', h: '"Mali"', mono: JB, tin: 1, v: {
      trua: { n: 'Trưa hè', d: 0, vet: '#93bd8c', p: ['#e9f4ee', '#fbfaee', '#e9f4ee'], t: ['#213527', '#3d5242', '#4f6554'], a: '#b8431a', on: '#ffffff', o: '#2b6a2c', e: '#a8321c', w: '#7f4f00', b: '#1e5f8f', p2: '#6a4390', c: '#0c6160', s: ['#4f9a3e', '#7cc4e8'], nen: 'linear-gradient(180deg,#5fb4e2,#bfe4ee 48%,#f2f0cf 62%,#8dc063 62.300%,#4f9142)' },
      chieu: { n: 'Chiều vàng', d: 0, p: ['#fbe8c8', '#fff6e2', '#fbe8c8'], t: ['#3b2716', '#5c4229', '#6e5236'], a: '#a83a12', on: '#fff8ec', o: '#44681c', e: '#a02e18', w: '#7f4a00', b: '#2a5a86', p2: '#7a3c72', c: '#22605a', s: ['#8a9a34', '#ffb35c'], nen: 'linear-gradient(180deg,#f2935c,#ffcf8a 46%,#fff0c4 61%,#a8a83e 61.300%,#6b7a2a)' },
      dem: { n: 'Đêm đom đóm', d: 1, p: ['#0f2433', '#12293a', '#0f2433'], t: ['#eef7ee', '#c9dcd4', '#a3bdb5'], a: '#ffd76a', on: '#221a02', o: '#a4e08a', e: '#ffab98', w: '#ffd76a', b: '#9fd0f5', p2: '#d6c0f7', c: '#98e4d4', s: ['#3f7a55', '#ffe27a'], nen: 'linear-gradient(180deg,#0b1a33,#1c4560 50%,#3a6e78 62%,#17382e 62.300%,#0c211b)' } } },
    { id: 'anime', n: 'Anime', m: 'Tô mảng phẳng, viền đậm, vạch tốc độ, chữ nổ khi xong', g: 'phieu', f: '"M PLUS Rounded 1c"', h: '"Dela Gothic One"', mono: JB, v: {
      troi: { n: 'Trời xanh', d: 0, p: ['#d6efff', '#ffffff', '#d6efff'], t: ['#17203f', '#36416a', '#4c587f'], a: '#d81e63', on: '#ffffff', o: '#0e6e3f', e: '#c01840', w: '#8a4c00', b: '#1558c9', p2: '#7a2fc4', c: '#00656f', s: ['#ff5fa0', '#3aa8ff'], nen: 'linear-gradient(180deg,#2f9cf5,#a6e0ff 60%,#fff2d8)' },
      lua: { n: 'Lửa', d: 1, p: ['#1a1433', '#221a40', '#1a1433'], t: ['#fff7ec', '#dcd2ee', '#b6aad2'], a: '#ff8a1f', on: '#220d00', o: '#7eeb9a', e: '#ff8f94', w: '#ffd23f', b: '#86c5ff', p2: '#e0a4ff', c: '#7beaea', s: ['#ff8a1f', '#ffd23f'], nen: 'linear-gradient(140deg,#ff5a36,#ffb02e 52%,#3b1f6b 52.200%)' },
      manga: { n: 'Manga', d: 0, p: ['#ffffff', '#ffffff', '#ffffff'], t: ['#0a0a0a', '#2e2e2e', '#4d4d4d'], a: '#111111', on: '#ffffff', o: '#1c5c36', e: '#a3171f', w: '#6e4a00', b: '#1f3f8a', p2: '#5a2a86', c: '#0a5458', s: ['#111111', '#111111'], nen: 'repeating-radial-gradient(circle at 82% 20%,#fff 0 10px,#d8d8d8 10px 12px)' } } },
    { id: 'hiep', n: 'Hiệp sĩ tro tàn', m: 'Đá cũ, viền sắt mòn, tàn lửa bay, dòng chữ lớn khi xong việc', g: 'phieu', f: '"EB Garamond"', h: '"Grenze Gotisch"', mono: JB, tin: 1, v: {
      tro: { n: 'Tro tàn', d: 1, p: ['#100d0b', '#15110e', '#100d0b'], t: ['#e8dcc4', '#c9bba2', '#a8997f'], a: '#e08a3c', on: '#1a0c02', o: '#a8b878', e: '#e88468', w: '#e0b060', b: '#9ab4c8', p2: '#c8a4b8', c: '#a8c4b4', s: ['#ff8a35', '#b8a27a'], nen: G('#4a2f1c', '#0c0907', '50% 100%') },
      trang: { n: 'Trăng lạnh', d: 1, p: ['#0a0e13', '#0e141a', '#0a0e13'], t: ['#dfe6ec', '#b9c4ce', '#8f9dab'], a: '#a4c4de', on: '#0a1218', o: '#9cc0a4', e: '#dd948a', w: '#d4bc84', b: '#a4c4de', p2: '#c0b0d8', c: '#a0ccd0', s: ['#9cc8f0', '#8296a8'], nen: G('#2c4054', '#070a0e', '70% 0%') },
      mau: { n: 'Huyết nguyệt', d: 1, p: ['#12070a', '#18090d', '#12070a'], t: ['#eed9d2', '#d0b0a8', '#b08c86'], a: '#ea6152', on: '#170203', o: '#a8b878', e: '#f08a78', w: '#e0ac60', b: '#a4b4d0', p2: '#d8a0b8', c: '#a8c4b8', s: ['#ff3c2c', '#a87a6a'], nen: G('#5a1018', '#0b0405', '72% 12%') } } },
    { id: 'pixel', n: 'Game 8-bit', m: 'Viền điểm ảnh, tim đầy vơi, hộp thoại nhập vai', g: 'phieu', f: '"VT323"', h: '"VT323"', mono: '"VT323",Consolas,monospace', adj: '.46', v: {
      ham: { n: 'Hầm ngục', d: 1, p: ['#17162b', '#1f1d3a', '#17162b'], t: ['#fdfbf0', '#d3cfe8', '#aca7cc'], a: '#ffcc33', on: '#241a02', o: '#7ee787', e: '#ff8b8b', w: '#ffcc33', b: '#7cc4ff', p2: '#d99bff', c: '#6fe8e0', s: ['#ffcc33', '#6a5cff'], nen: G('#3b2f6b', '#0d0c1c') },
      cam: { n: 'Máy cầm tay', d: 0, p: ['#a9bd2f', '#bdd13c', '#a9bd2f'], t: ['#0b2a0b', '#17391a', '#214522'], a: '#0f380f', on: '#cfe04a', o: '#0f3f16', e: '#5c1408', w: '#4a3000', b: '#0c3350', p2: '#40204f', c: '#07403e', s: ['#0f380f', '#8ba00f'], nen: 'linear-gradient(160deg,#c9c6bd,#98948a)' },
      lang: { n: 'Làng quê', d: 1, p: ['#17368a', '#1c41a3', '#17368a'], t: ['#ffffff', '#dbe6ff', '#c0d1ff'], a: '#ffe14d', on: '#1a1a4a', o: '#a5f5a0', e: '#ffc0b8', w: '#ffe14d', b: '#bfe0ff', p2: '#f0c8ff', c: '#a8f5f0', s: ['#ffe14d', '#ffffff'], nen: 'linear-gradient(180deg,#63b8ff,#b5e4ff 60%,#64c05a 60.200%,#3d8f3f)' } } },
    { id: 'thau', n: 'Đồng thau', m: 'Bản lề, đinh tán, bánh răng quay khi Claude làm', g: 'phieu', f: '"Vollkorn"', h: '"Yeseva One"', mono: JB, tin: 1, v: {
      thau: { n: 'Da và đồng', d: 1, p: ['#24160d', '#2c1b10', '#24160d'], t: ['#f7e8cd', '#dcc6a2', '#c2a87f'], a: '#e0a84a', on: '#241303', o: '#b4c878', e: '#f0937a', w: '#eec06a', b: '#a6c4d8', p2: '#e0b0b8', c: '#a4d0be', s: ['#d9a44c', '#7a4a22'], nen: G('#7a5128', '#1a0f07') },
      ri: { n: 'Gỉ xanh', d: 1, p: ['#0f2622', '#13302b', '#0f2622'], t: ['#eef5e8', '#c8dccf', '#a0beb0'], a: '#e2a95c', on: '#1c1004', o: '#a8dc9c', e: '#ffa38c', w: '#efc57a', b: '#a0d0e4', p2: '#e0bcd0', c: '#8fe0cc', s: ['#5fae98', '#c98a45'], nen: G('#3f8272', '#0b1b18') },
      giay: { n: 'Giấy da', d: 0, p: ['#dcc497', '#efe0bd', '#dcc497'], t: ['#2e1c0c', '#4a3119', '#5a3f22'], a: '#7e3a10', on: '#fff2d8', o: '#30591f', e: '#8a2612', w: '#6e4300', b: '#264f7a', p2: '#623060', c: '#155048', s: ['#9a6a2c', '#5a3a16'], nen: G('#a87a3e', '#4a2e12') } } },
  ];
  const NHOM = { tinh: 'Trầm và tinh', viet: 'Chất Việt', dem: 'Đêm và đèn', phieu: 'Phiêu lưu' };
  // ---- màu
  const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), th = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = hx(a), y = hx(b); return th(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = (h) => { const [r, g, b] = hx(h).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  // chỉnh màu chữ cho đủ tương phản trên một nền (đẩy dần về trắng / đen)
  const du = (c, bg, min) => { let k = c, i = 0; const to = lum(bg) < .18 ? '#ffffff' : '#000000'; while (ratio(k, bg) < min && i++ < 30) k = mix(k, to, .06); return k; };
  // 20 màu theo thứ tự của kho theme (CGT.K): dùng chung bộ sinh CSS, tô mã và màu terminal có sẵn
  const K = ['bg', 'side', 'surf', 'surf2', 'text', 'text2', 'muted', 'faint', 'border', 'border2', 'acc', 'on', 'user', 'code', 'ok', 'err', 'warn', 'blue', 'pro', 'cyan'];
  function pal(b, vung) {
    const s = vung === 'ben' && b.ben, d = s ? b.ben[4] : b.d, [ben, chinh] = b.p, t = s ? b.ben.slice(0, 3) : b.t, n = s ? ben : chinh, acc = s ? b.ben[3] : b.a;
    const o = { bg: n, side: s ? n : ben, surf: d ? mix(n, t[0], .07) : mix(n, '#ffffff', .55), surf2: d ? mix(n, t[0], .035) : mix(n, t[0], .035), text: t[0], text2: t[1], muted: t[2], border: mix(n, t[0], d ? .16 : .17), border2: mix(n, t[0], .32), acc, on: s ? n : b.on, user: mix(n, t[0], d ? .1 : .06), code: d ? mix(n, '#000000', .32) : mix(n, '#ffffff', .5) };
    const kho = d ? [o.surf, o.user] : [o.side, o.user]; // nền khó đọc nhất
    for (const [k, v] of [['ok', b.o], ['err', b.e], ['warn', b.w], ['blue', b.b], ['pro', b.p2], ['cyan', b.c]]) o[k] = kho.reduce((c, x) => du(c, x, 4.6), v);
    if (b.vet && !s) kho.push(b.vet); // chỗ đậm nhất của chất liệu nằm dưới chữ (cỏ, vân giấy, thớ vải)
    for (const k of ['ok', 'err', 'warn', 'blue', 'pro', 'cyan']) o[k] = kho.reduce((c, x) => du(c, x, 4.6), o[k]);
    o.muted = kho.reduce((c, x) => du(c, x, 4.6), o.muted); o.faint = o.muted;
    return o;
  }
  const c120 = (p) => K.map((k) => p[k].slice(1)).join('');
  const by = Object.fromEntries(L.map((k) => [k.id, k]));
  // Kiểu nhận màu theme: chất nằm ở hình khối và hiệu ứng nên thay màu vẫn ra chất. Các kiểu còn lại màu chính là chất liệu (giấy, vải, sơn, đồng…) nên giữ màu riêng
  for (const id of ['kinh', 'may', 've', 'poster', 'hem', 'cyber', 'bang80', 'crt', 'lai', 'anime', 'pixel']) by[id].th = 1;
  // bộ màu của kiểu suy từ bảng màu một theme (đủ 20 màu như K)
  const sac = (h) => { const [r, g, b] = hx(h).map((v) => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; return d < .08 ? -1 : ((M === r ? (g - b) / d : M === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360; };
  function tuTheme(p, n) {
    const d = lum(p.bg) < .18 ? 1 : 0, s = sac(p.acc), xa = (c) => { const v = sac(c); if (v < 0) return -1; const x = Math.abs(v - s); return s < 0 ? 1 : Math.min(x, 360 - x); };
    const kia = [p.cyan, p.blue, p.pro, p.warn, p.ok, p.err].reduce((a, c) => (xa(c) > xa(a) ? c : a)), chu = (c, m) => du(du(c, p.bg, m), p.side, m); // hoạ tiết thứ hai lấy màu lệch sắc nhất so với màu nhấn
    return { n, d, theme: 1, p: [p.side, p.bg, p.side], t: [chu(p.text, 7), chu(p.text2, 5.5), chu(p.muted, 4.6)], a: p.acc, on: ratio(p.on, p.acc) >= 4.5 ? p.on : lum(p.acc) > .18 ? '#0b0c10' : '#ffffff', o: p.ok, e: p.err, w: p.warn, b: p.blue, p2: p.pro, c: p.cyan, s: [p.acc, kia], nen: G(mix(p.bg, p.acc, .28), mix(p.bg, '#000000', d ? .3 : .12)) };
  }
  // ---------- màu của kiểu thành CSS (dùng chung cho app và trang điện thoại); T = CGTheme ----------
  const rgb3 = (x) => hx(x).join(' ');
  const themeOf = (k, b) => ({ kind: 'color', dark: b.d ? 1 : 0, c: c120({ ...pal(b), acc: accText(pal(b), b.vet) }) });
  // --accent cũng là màu chữ (liên kết, nhãn) nên phải đủ tương phản; nút chính vẫn dùng màu gốc (--sk-a)
  const accText = (p, vet) => { let c = p.acc, i = 0; const to = lum(p.bg) < .18 ? '#ffffff' : '#000000', kho = [p.bg, p.user, ...(vet ? [vet] : []), ...(ratio(p.text, p.side) > 6 ? [p.side] : [])]; while (i++ < 20 && kho.some((x) => ratio(c, x) < 4.5)) c = mix(c, to, .05); return c; };
  function css(T, k, b) {
    const R = 'html[data-skin][data-skin]', p = pal(b), t = themeOf(k, b), P = b.p;
    let s = T.css(t, R).replace(/--(accent|accent-hover|accent-soft|on-accent|logo):([^;}]+)/g, '--$1:$2 !important');
    s += `\n${R}{--font:${k.f},"Segoe UI",sans-serif;--sk-h:${k.h},"Segoe UI",sans-serif;--serif:var(--sk-h);--mono:${k.mono};--adj:${k.adj || '.5'};--p-ben:${rgb3(P[0])};--p-chinh:${rgb3(P[1])};--p-ct:${rgb3(P[2])};--tron:${b.nen};--sk-a:${b.a};--sk-s1:${b.s[0]};--sk-s2:${b.s[1]};--term-bg:${p.code}}`;
    if (b.ben) { const q = pal(b, 'ben'), t2 = { kind: 'color', dark: 1, c: c120(q) }; s += '\n' + T.css(t2, `${R} :is(#sidebar,.sk-ben)`).split('\n')[0].replace(/color-scheme:\w+/, 'color-scheme:dark;color:' + q.text).replace(/--(accent|accent-hover|accent-soft|on-accent|logo):([^;}]+)/g, '--$1:$2 !important').replace('}', `;--sk-a:${q.acc}}`); }
    return s;
  }
  // phần CSS riêng của bộ màu gốc gần nhất (kính sáng, vỏ máy tối, giấy can) dùng lại cho theme cùng sáng / tối
  const svTheme = (k, b) => ({ kinh: ['suong', ''], may: ['', 'toi'], ve: ['can', ''] }[k.id] || ['', ''])[b.d ? 1 : 0] || 'theme';
  const API = { L, NHOM, by, pal, tuTheme, c120, mix, ratio, lum, hx, themeOf, css, svTheme };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else window.CGSkinList = API;
})();
