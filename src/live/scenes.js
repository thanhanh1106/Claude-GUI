'use strict';
// Nền động vẽ bằng WebGL2: "Ma trận 3D" (mô hình 3D hiện ra trong lưới ký tự) và "Vũ trụ" (tương tác với chuột).
// Không phụ thuộc thư viện ngoài. Dùng chung cho demo và app: CGLive.create('matrix' | 'cosmos', khung, tuỳ chọn).
window.CGLive = (() => {
  // =====================================================================
  // Toán + dựng hình từ hàm khoảng cách (SDF) → lưới tam giác (surface nets)
  // =====================================================================
  const { min, max, abs, hypot, sin, cos, PI, floor, ceil, round, sqrt } = Math;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
  const smax = (a, b, k) => -smin(-a, -b, k);
  const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
    const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k0 = hypot(a, b, c), k1 = hypot(a / rx, b / ry, c / rz);
    return k1 < 1e-9 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
  const cap = (x, y, z, ax, ay, az, bx, by, bz, r1, r2 = r1) => {
    const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
    const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
    return hypot(px - dx * h, py - dy * h, pz - dz * h) - (r1 + (r2 - r1) * h);
  };
  const box = (x, y, z, cx, cy, cz, hx, hy, hz, r) => {
    const a = abs(x - cx) - hx + r, b = abs(y - cy) - hy + r, c = abs(z - cz) - hz + r;
    return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r;
  };

  // Dựng theo từng lát (generator): vòng vẽ xen vào giữa nên giao diện không khựng
  function* surfaceNets(f, lo, hi, cell) {
    const n = [0, 1, 2].map((i) => ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n, sy = nx, sz = nx * ny;
    const F = new Float32Array(nx * ny * nz), B = 6, half = (B * cell * sqrt(3)) / 2;
    // khối ở xa bề mặt: điền nhanh một giá trị, khỏi tính từng điểm
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      if (!i) yield;
      const d = f(lo[0] + (i + B / 2) * cell, lo[1] + (j + B / 2) * cell, lo[2] + (k + B / 2) * cell), far = abs(d) > half * 1.7;
      for (let c = k; c < min(k + B, nz); c++) for (let b = j; b < min(j + B, ny); b++) for (let a = i; a < min(i + B, nx); a++) {
        F[a + b * sy + c * sz] = far ? d : f(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell);
      }
    }
    const idx = new Int32Array(F.length).fill(-1), P = [], I = [];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      if (!i && !(j & 7)) yield;
      const o = i + j * sy + k * sz, v = C.map((c) => F[o + c[0] + c[1] * sy + c[2] * sz]);
      let m = 0; for (let q = 0; q < 8; q++) if (v[q] < 0) m |= 1 << q;
      if (m === 0 || m === 255) continue;
      let x = 0, y = 0, z = 0, c = 0;
      for (const [a, b] of E) {
        if ((v[a] < 0) === (v[b] < 0)) continue;
        const t = v[a] / (v[a] - v[b]);
        x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; c++;
      }
      idx[o] = P.length / 3; P.push(lo[0] + (i + x / c) * cell, lo[1] + (j + y / c) * cell, lo[2] + (k + z / c) * cell);
    }
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const o = i + j * sy + k * sz, s = F[o] < 0;
      if (s !== F[o + 1] < 0) quad(idx[o - sy - sz], idx[o - sz], idx[o], idx[o - sy], !s);
      if (s !== F[o + sy] < 0) quad(idx[o - 1 - sz], idx[o - 1], idx[o], idx[o - sz], !s);
      if (s !== F[o + sz] < 0) quad(idx[o - 1 - sy], idx[o - sy], idx[o], idx[o - 1], !s);
    }
    const N = new Float32Array(P.length), e = cell * 0.6;
    for (let i = 0; i < P.length; i += 3) {
      if (!(i % 1500)) yield;
      const x = P[i], y = P[i + 1], z = P[i + 2], a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hypot(a, b, c) || 1;
      N[i] = a / l; N[i + 1] = b / l; N[i + 2] = c / l;
    }
    const A = new Uint8Array(P.length / 3);
    for (let i = 0; i < A.length; i++) { if (!(i & 255)) yield; let o = 0; for (const [d, w] of [[0.05, 0.35], [0.13, 0.35], [0.26, 0.3]]) o += w * clamp(f(P[i * 3] + N[i * 3] * d, P[i * 3 + 1] + N[i * 3 + 1] * d, P[i * 3 + 2] + N[i * 3 + 2] * d) / d, 0, 1); A[i] = o * 255; }
    return { pos: new Float32Array(P), nor: N, idx: new Uint32Array(I), ao: A };
  }
  // Ống chạy theo đường cong c(t) (vòng ADN, nút xoắn)
  function tube(c, segs, sides, r, closed) {
    const P = [], N = [], I = [], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nz = (a) => { const l = hypot(...a) || 1; return a.map((v) => v / l); };
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, p = c(t), d = nz(sub(c(t + 1e-3), c(t - 1e-3))), u = nz(cr(d, abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cr(d, u);
      for (let j = 0; j < sides; j++) { const a = (j / sides) * 2 * PI, q = [0, 1, 2].map((k) => u[k] * cos(a) + v[k] * sin(a)); P.push(p[0] + q[0] * r, p[1] + q[1] * r, p[2] + q[2] * r); N.push(...q); }
      if (i < segs) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + ((j + 1) % sides); I.push(a, b, a + sides, b, b + sides, a + sides); }
    }
    return { pos: new Float32Array(P), nor: new Float32Array(N), idx: new Uint32Array(I) };
  }
  function join(list) {
    const V = list.reduce((s, m) => s + m.pos.length, 0), T = list.reduce((s, m) => s + m.idx.length, 0), o = { pos: new Float32Array(V), nor: new Float32Array(V), idx: new Uint32Array(T) };
    let v = 0, t = 0;
    for (const m of list) { o.pos.set(m.pos, v); o.nor.set(m.nor, v); for (let i = 0; i < m.idx.length; i++) o.idx[t + i] = m.idx[i] + v / 3; v += m.pos.length; t += m.idx.length; }
    return o;
  }

  // =====================================================================
  // Mô hình dựng sẵn. glow(x,y,z) → 0..1: chỗ tự sáng (mắt). def: 0 đứng yên · 1 cá bơi · 2 rồng lượn
  // =====================================================================
  const MODELS = {
    dragon: { name: 'Rồng', def: 2, tilt: 0.18, size: 1.25, spin: 0.5, build() {
      const L = 2.3, R = (x) => 0.165 * clamp((x + L + 0.15) / 1.5, 0.12, 1) * (x > 1.5 ? 1 - (x - 1.5) * 0.22 : 1);
      const f = (x, Y, Z) => {
        const y = Y / 1.38, z = Z / 1.38, az = abs(z);
        let d = hypot(max(abs(x) - L + 0.35, 0), y, z) - R(clamp(x, -L, L));
        // vây lưng: hàng gai nghiêng về sau
        if (x > -L && x < 1.75) { const u = x / 0.17, k = floor(u) + 0.5, tx = (u - k) * 0.17, r = R(k * 0.17); d = smin(d, cap(tx, y, z, 0.02, r * 0.7, 0, -0.06, r + 0.05 + r * 0.75, 0, 0.045, 0.008), 0.03); }
        if (x > 1.2) {
          d = smin(d, ell(x, y, z, 2.05, 0.05, 0, 0.3, 0.175, 0.175), 0.1); // sọ
          d = smin(d, ell(x, y, z, 2.36, 0.03, 0, 0.27, 0.085, 0.115), 0.07); // mõm trên
          d = smin(d, cap(x, y, z, 2.0, -0.1, 0, 2.48, -0.2, 0, 0.07, 0.045), 0.05); // hàm dưới há
          d = smin(d, ell(x, y, az, 2.58, 0.09, 0.055, 0.05, 0.045, 0.04), 0.03); // mũi
          d = smin(d, cap(x, y, az, 2.24, 0.15, 0.09, 2.0, 0.22, 0.14, 0.045, 0.03), 0.04); // gờ mày
          d = min(d, cap(x, y, az, 1.98, 0.17, 0.09, 1.72, 0.4, 0.17, 0.04, 0.028), cap(x, y, az, 1.72, 0.4, 0.17, 1.42, 0.5, 0.24, 0.028, 0.008), cap(x, y, az, 1.72, 0.4, 0.17, 1.62, 0.6, 0.2, 0.022, 0.008)); // sừng
          d = min(d, cap(x, y, az, 2.55, 0.03, 0.09, 2.45, 0.22, 0.32, 0.018, 0.014), cap(x, y, az, 2.45, 0.22, 0.32, 2.05, 0.3, 0.52, 0.014, 0.008)); // râu
          for (let i = 0; i < 4; i++) d = min(d, cap(x, y, az, 1.85 - i * 0.06, 0.1 - i * 0.09, 0.13, 1.5 - i * 0.05, 0.22 - i * 0.16, 0.3, 0.035, 0.006)); // bờm
        }
        for (const [lx, s] of [[1.05, 1], [-0.75, 0.9]]) if (abs(x - lx) < 0.5) { // chân + vuốt
          d = smin(d, cap(x, y, az, lx, -0.05, 0.1, lx - 0.16, -0.24 * s, 0.24, 0.06, 0.042), 0.05); d = smin(d, cap(x, y, az, lx - 0.16, -0.24 * s, 0.24, lx + 0.1, -0.4 * s, 0.27, 0.04, 0.03), 0.03);
          for (const w of [-0.05, 0, 0.05]) d = min(d, cap(x, y, az, lx + 0.1, -0.4 * s, 0.27 + w * 0.4, lx + 0.23, -0.44 * s, 0.27 + w * 1.6, 0.02, 0.006));
        }
        if (x < -1.7) for (const a of [-0.5, -0.2, 0.15, 0.45]) d = min(d, cap(x, y, z, -L + 0.55, 0, 0, -L - 0.32, a * 0.55, 0, 0.035, 0.006)); // lông đuôi
        return d;
      };
      return surfaceNets(f, [-2.75, -0.84, -0.9], [2.75, 0.98, 0.9], 0.033);
    }, glow: (x, y, z) => (hypot(x - 2.2, y - 0.16, abs(z) - 0.17) < 0.075 && y > 0.1 ? 1 : 0) },

    head: { name: 'Đầu người', def: 0, tilt: 0.05, size: 1.05, spin: 0.55, build() {
      const f = (x, y, z) => {
        const a = abs(x);
        let d = ell(x, y, z, 0, 0.32, -0.08, 0.6, 0.66, 0.74);
        d = smin(d, ell(x, y, z, 0, -0.14, 0.14, 0.48, 0.62, 0.54), 0.2); d = smin(d, ell(x, y, z, 0, -0.52, 0.24, 0.32, 0.26, 0.36), 0.16); d = smin(d, hypot(x, y + 0.7, z - 0.47) - 0.11, 0.14);
        d = smin(d, cap(a, y, z, 0.09, 0.19, 0.64, 0.36, 0.17, 0.5, 0.06, 0.05), 0.1); d = smin(d, hypot(a - 0.34, y + 0.14, z - 0.44) - 0.12, 0.16);
        d = smax(d, -ell(a, y, z, 0.21, 0.05, 0.74, 0.14, 0.085, 0.16), 0.1); d = smin(d, hypot(a - 0.21, y - 0.045, z - 0.545) - 0.098, 0.02);
        d = smin(d, cap(x, y, z, 0, 0.14, 0.64, 0, -0.15, 0.83, 0.05, 0.07), 0.07); d = smin(d, hypot(a - 0.075, y + 0.17, z - 0.72) - 0.062, 0.05);
        d = smin(d, ell(x, y, z, 0, -0.365, 0.635, 0.17, 0.036, 0.09), 0.035); d = smin(d, ell(x, y, z, 0, -0.44, 0.62, 0.14, 0.045, 0.09), 0.03);
        d = smin(d, max(ell(a, y, z, 0.6, 0, -0.04, 0.06, 0.19, 0.13), -ell(a, y, z, 0.66, 0.01, 0, 0.05, 0.12, 0.07)), 0.05);
        d = smin(d, cap(x, y, z, 0, -0.55, -0.12, 0, -1.25, -0.16, 0.3, 0.33), 0.16); d = smin(d, ell(x, y, z, 0, -1.52, -0.16, 1.0, 0.3, 0.4), 0.22);
        return max(d, -1.6 - y);
      };
      return surfaceNets(f, [-1.1, -1.66, -0.95], [1.1, 1.06, 1.0], 0.034);
    }, glow: (x, y, z) => (z > 0.5 && hypot(abs(x) - 0.21, y - 0.045) < 0.045 ? 0.8 : 0) },

    skull: { name: 'Đầu lâu', def: 0, tilt: 0.05, size: 1, spin: 0.55, build() {
      const f = (x, y, z) => {
        const a = abs(x);
        let d = ell(x, y, z, 0, 0.3, -0.08, 0.64, 0.64, 0.78);
        d = smin(d, ell(x, y, z, 0, -0.16, 0.26, 0.4, 0.4, 0.42), 0.12); d = smin(d, cap(a, y, z, 0.32, -0.14, 0.54, 0.56, -0.05, 0.12, 0.075, 0.055), 0.07);
        d = smin(d, cap(a, y, z, 0.1, 0.18, 0.66, 0.42, 0.13, 0.5, 0.07, 0.06), 0.07);
        d = smax(d, -ell(a, y, z, 0.225, -0.005, 0.66, 0.165, 0.15, 0.24), 0.05); d = smax(d, -ell(a, y, z, 0.045, -0.25, 0.7, 0.06, 0.12, 0.16), 0.04); d = smax(d, -ell(a, y, z, 0.74, 0.02, 0.3, 0.16, 0.26, 0.28), 0.08);
        const th = 0.012 * max(0, 1 - abs(y + 0.57) * 5) * (cos(x * 58) > 0.55 ? 1 : 0);
        d = smin(d, ell(x, y, z, 0, -0.44, 0.44, 0.25, 0.14, 0.27) + th, 0.06);
        let j = ell(x, y, z, 0, -0.72, 0.4, 0.27, 0.13, 0.29) + th; j = smin(j, cap(a, y, z, 0.25, -0.72, 0.28, 0.46, -0.2, 0.0, 0.07, 0.06), 0.08);
        d = min(d, j); return max(d, -(max(abs(y + 0.577) - 0.012, a - 0.3, 0.3 - z)));
      };
      return surfaceNets(f, [-0.8, -0.98, -0.96], [0.8, 1.04, 0.96], 0.028);
    }, glow: (x, y, z) => (z > 0.2 && z < 0.62 && hypot(abs(x) - 0.225, y + 0.005) < 0.05 ? 0.9 : 0) },

    koi: { name: 'Cá koi', def: 1, tilt: 0.5, size: 1.15, spin: 0.45, build() {
      const f = (x, y, z) => {
        const a = abs(z);
        let d = ell(x, y, z, 0.3, 0, 0, 0.95, 0.27, 0.235); d = smin(d, cap(x, y, z, -0.2, 0, 0, -1.05, 0.01, 0, 0.17, 0.05), 0.14); d = smin(d, ell(x, y, z, 1.12, -0.02, 0, 0.16, 0.13, 0.14), 0.08);
        d = smin(d, cap(x, y, z, 0.6, 0.18, 0, -0.1, 0.42, 0, 0.03, 0.02), 0.08); d = smin(d, max(ell(x, y, z, 0.18, 0.28, 0, 0.42, 0.19, 0.03), -y), 0.04);
        for (const s of [1, -1]) d = smin(d, max(cap(x, y, z, -1.0, 0, 0, -1.55, s * 0.36, 0, 0.09, 0.05), a - 0.022), 0.05); d = smin(d, max(ell(x, y, z, -1.25, 0, 0, 0.26, 0.2, 0.05), a - 0.022), 0.04);
        d = smin(d, cap(x, y * 2.2, a, 0.62, -0.2, 0.18, 0.28, -0.42, 0.56, 0.07, 0.04) * 0.6, 0.03); d = smin(d, cap(x, y * 2.2, a, -0.25, -0.3, 0.12, -0.5, -0.5, 0.32, 0.05, 0.03) * 0.6, 0.03);
        return min(d, cap(x, y, a, 1.2, -0.06, 0.08, 1.32, -0.17, 0.15, 0.016, 0.008));
      };
      return surfaceNets(f, [-1.72, -0.62, -0.72], [1.45, 0.62, 0.72], 0.026);
    }, glow: (x, y, z) => (hypot(x - 1.02, y - 0.05, abs(z) - 0.15) < 0.05 ? 0.9 : 0) },

    robot: { name: 'Robot của app', def: 0, tilt: 0.06, size: 1, spin: 0.6, build() {
      const f = (x, y, z) => {
        const a = abs(x);
        let d = box(x, y, z, 0, 0.42, 0, 0.62, 0.43, 0.46, 0.2); d = max(d, -box(x, y, z, 0, 0.42, 0.5, 0.5, 0.29, 0.1, 0.12)); d = min(d, ell(a, y, z, 0.22, 0.44, 0.42, 0.085, 0.13, 0.06));
        d = min(d, cap(a, y, z, 0.6, 0.42, 0, 0.72, 0.42, 0, 0.15, 0.13), cap(x, y, z, 0, 0.85, 0, 0, 1.08, 0, 0.028), hypot(x, y - 1.15, z) - 0.085);
        d = min(d, box(x, y, z, 0, -0.42, 0, 0.36, 0.32, 0.28, 0.14), cap(x, y, z, 0, -0.05, 0, 0, -0.15, 0, 0.13));
        d = min(d, cap(a, y, z, 0.38, -0.26, 0, 0.6, -0.52, 0.08, 0.075, 0.065), hypot(a - 0.63, y + 0.58, z - 0.11) - 0.1, cap(a, y, z, 0.17, -0.7, 0, 0.17, -0.92, 0, 0.09), box(a, y, z, 0.18, -1.0, 0.05, 0.14, 0.075, 0.2, 0.06));
        return min(d, ell(x, y, z, 0, -0.38, 0.28, 0.1, 0.1, 0.04));
      };
      return surfaceNets(f, [-0.95, -1.14, -0.6], [0.95, 1.32, 0.66], 0.03);
    }, glow: (x, y, z) => (z > 0.3 && hypot((abs(x) - 0.22) / 0.1, (y - 0.44) / 0.15) < 1 ? 1 : hypot(x, y - 1.15, z) < 0.11 ? 1 : z > 0.26 && hypot(x, y + 0.38) < 0.11 ? 0.8 : 0) },

    dna: { name: 'Chuỗi ADN', def: 0, tilt: 0.25, size: 1.15, spin: 1, full: true, build() {
      const H = 3, T = 2.2, w = (t, o) => [cos(t * T * 2 * PI + o) * 0.5, (t - 0.5) * H, sin(t * T * 2 * PI + o) * 0.5], L = [tube((t) => w(t, 0), 160, 10, 0.075), tube((t) => w(t, PI), 160, 10, 0.075)];
      for (let i = 0; i < 24; i++) { const t = (i + 0.5) / 24, a = w(t, 0), b = w(t, PI); L.push(tube((s) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * clamp(s, 0, 1)), 6, 7, 0.036)); }
      return join(L);
    } },
    knot: { name: 'Nút xoắn', def: 0, tilt: 0.3, size: 1, spin: 0.9, full: true, build: () => tube((t) => { const a = t * 2 * PI * 2, r = 0.72 + 0.27 * cos(1.5 * a); return [r * cos(a), r * sin(a), 0.32 * sin(1.5 * a)]; }, 260, 16, 0.13) },
  };
  const built = new Map();
  const run = (x) => { if (typeof x.next !== 'function') return x; let q; do q = x.next(); while (!q.done); return q.value; };
  const drive = (x, ok, live) => { if (typeof x.next !== 'function') return ok(x); const step = () => { if (!live()) return; const t = performance.now(); let q; do q = x.next(); while (!q.done && performance.now() - t < 7); if (q.done) ok(q.value); else setTimeout(step, 9); }; step(); };
  function modelOf(id, raw) { if (!built.has(id)) { const M = MODELS[id], m = raw || run(M.build()); built.set(id, norm({ ...m, def: M.def, tilt: M.tilt, size: M.size, spin: M.spin, full: M.full, glow: M.glow }, M.def === 2 || M.def === 1)); } return built.get(id); }

  // Đưa về giữa, thu về bán kính 1; tính sẵn độ tự sáng; keep = giữ trục x làm thân (cá, rồng)
  function norm(m, keep) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], P = m.pos, V = P.length / 3, g = new Uint8Array(V);
    for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    if (m.glow) for (let i = 0; i < V; i++) g[i] = m.glow(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) * 255;
    const c = lo.map((v, k) => (v + hi[k]) / 2), r = keep ? (hi[0] - lo[0]) / 2 : max(...hi.map((v, k) => v - c[k])) || 1, Q = new Float32Array(P.length);
    for (let i = 0; i < P.length; i++) Q[i] = (P[i] - c[i % 3]) / r;
    return { ...m, pos: Q, gl: g };
  }

  // =====================================================================
  // Đọc tệp mô hình của người dùng: OBJ · STL · PLY (cả bản quét chỉ có điểm) · GLB · XYZ
  // =====================================================================
  async function parseModel(name, buf) {
    const ext = name.split('.').pop().toLowerCase(), u8 = new Uint8Array(buf), dv = new DataView(buf), txt = () => new TextDecoder().decode(u8);
    let P = [], I = [];
    if (ext === 'obj') {
      for (const l of txt().split('\n')) {
        if (l.startsWith('v ')) { const a = l.trim().split(/\s+/); P.push(+a[1], +a[2], +a[3]); }
        else if (l.startsWith('f ')) { const a = l.trim().split(/\s+/).slice(1).map((s) => { const i = parseInt(s, 10); return i < 0 ? P.length / 3 + i : i - 1; }); for (let k = 1; k < a.length - 1; k++) I.push(a[0], a[k], a[k + 1]); }
      }
    } else if (ext === 'stl') {
      const n = buf.byteLength > 84 ? dv.getUint32(80, true) : 0;
      if (n && 84 + n * 50 === buf.byteLength) for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) P.push(dv.getFloat32(84 + i * 50 + 12 + k * 4, true));
      else for (const m of txt().matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) P.push(+m[1], +m[2], +m[3]);
      for (let i = 0; i < P.length / 3; i++) I.push(i);
    } else if (ext === 'ply') {
      let e = 0; const mark = 'end_header'; while (e < u8.length && !(u8[e] === 101 && new TextDecoder().decode(u8.subarray(e, e + 10)) === mark)) e++;
      const head = new TextDecoder().decode(u8.subarray(0, e)).split('\n').map((s) => s.trim()); e += 10; while (u8[e] !== 10) e++; e++;
      const fmt = (head.find((s) => s.startsWith('format')) || '').split(/\s+/)[1], els = [];
      for (const l of head) { const a = l.split(/\s+/); if (a[0] === 'element') els.push({ n: a[1], c: +a[2], p: [] }); else if (a[0] === 'property') els[els.length - 1].p.push(a[1] === 'list' ? { list: 1, ct: a[2], t: a[3], n: a[4] } : { t: a[1], n: a[2] }); }
      const SZ = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 }, le = fmt !== 'binary_big_endian';
      const rd = (t) => { const o = e; e += SZ[t]; return /^(char|int8)$/.test(t) ? dv.getInt8(o) : /^(uchar|uint8)$/.test(t) ? dv.getUint8(o) : /^(short|int16)$/.test(t) ? dv.getInt16(o, le) : /^(ushort|uint16)$/.test(t) ? dv.getUint16(o, le) : /^(int|int32)$/.test(t) ? dv.getInt32(o, le) : /^(uint|uint32)$/.test(t) ? dv.getUint32(o, le) : /^(float|float32)$/.test(t) ? dv.getFloat32(o, le) : dv.getFloat64(o, le); };
      const tok = fmt === 'ascii' ? new TextDecoder().decode(u8.subarray(e)).split(/\s+/).filter(Boolean) : null; let ti = 0; const val = (t) => (tok ? +tok[ti++] : rd(t));
      for (const el of els) for (let i = 0; i < el.c; i++) {
        const v = {}; let face = null;
        for (const p of el.p) { if (p.list) { const c = val(p.ct), a = []; for (let k = 0; k < c; k++) a.push(val(p.t)); if (/vertex_ind/.test(p.n)) face = a; } else v[p.n] = val(p.t); }
        if (el.n === 'vertex') P.push(v.x, v.y, v.z); else if (face) for (let k = 1; k < face.length - 1; k++) I.push(face[0], face[k], face[k + 1]);
      }
    } else if (ext === 'glb') {
      if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Tệp GLB không hợp lệ.');
      const jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl))), bo = 20 + jl + 8;
      if ((J.extensionsRequired || []).some((x) => /draco|meshopt/i.test(x))) throw new Error('GLB này nén Draco/Meshopt, chưa đọc được. Hãy xuất lại không nén, hoặc dùng OBJ/STL/PLY.');
      const acc = (i) => { const a = J.accessors[i], b = J.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5121: ['getUint8', 1], 5123: ['getUint16', 2], 5125: ['getUint32', 4], 5126: ['getFloat32', 4] }[a.componentType], st = b.byteStride || n * T[1], o = bo + (b.byteOffset || 0) + (a.byteOffset || 0), out = []; for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out.push(dv[T[0]](o + k * st + c * T[1], true)); return out; };
      const mul = (a, b) => { const o = Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
      const trs = (n) => { if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0]; return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0, 2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, ...t, 1]; };
      const walk = (i, M) => { const n = J.nodes[i], m = mul(M, trs(n)); if (n.mesh != null) for (const p of J.meshes[n.mesh].primitives) { if (p.attributes.POSITION == null || (p.mode != null && p.mode !== 4)) continue; const v = acc(p.attributes.POSITION), b = P.length / 3; for (let k = 0; k < v.length; k += 3) for (let r = 0; r < 3; r++) P.push(m[r] * v[k] + m[4 + r] * v[k + 1] + m[8 + r] * v[k + 2] + m[12 + r]); const ix = p.indices != null ? acc(p.indices) : v.map((_, k) => k).slice(0, v.length / 3); for (const q of ix) I.push(q + b); } for (const c of n.children || []) walk(c, m); };
      const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; for (const r of (J.scenes ? J.scenes[J.scene || 0].nodes : J.nodes.map((_, i) => i))) walk(r, id);
    } else if (ext === 'xyz' || ext === 'pts' || ext === 'txt') {
      for (const l of txt().split('\n')) { const a = l.trim().split(/[\s,;]+/).map(Number); if (a.length >= 3 && a.slice(0, 3).every(isFinite)) P.push(a[0], a[1], a[2]); }
    } else throw new Error('Chưa đọc được định dạng .' + ext + '. Dùng OBJ, STL, PLY, GLB hoặc XYZ.');
    if (P.length < 9 || P.some((v) => !isFinite(v))) throw new Error('Không tìm thấy hình khối trong tệp này.');
    const raw = makeRaw(P, I), m = bake(raw); m.raw = raw; return m;
  }
  // Bản gốc của tệp: đưa về giữa, cạnh dài nhất = 2 (mọi thông số chỉnh đều tính trong hệ này)
  function makeRaw(P, I) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], Q = new Float32Array(P.length); for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    const c = lo.map((v, k) => (v + hi[k]) / 2), s = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1; for (let i = 0; i < P.length; i++) Q[i] = (P[i] - c[i % 3]) / s;
    return { P: Q, I: I instanceof Uint32Array ? I : new Uint32Array(I) };
  }
  // Cắt theo hộp. c = { A: 9 số (3 hàng = 3 trục của hộp), lo, hi }. Tam giác nằm vắt qua mặt cắt được cắt đúng tại mặt đó.
  function clipBox(P, I, c) {
    const V = P.length / 3, A = c.A, T = [], code = new Uint8Array(V), cd = (x, y, z) => (x < c.lo[0] ? 1 : 0) | (x > c.hi[0] ? 2 : 0) | (y < c.lo[1] ? 4 : 0) | (y > c.hi[1] ? 8 : 0) | (z < c.lo[2] ? 16 : 0) | (z > c.hi[2] ? 32 : 0);
    const X = new Float32Array(P.length); for (let i = 0; i < V; i++) { for (let k = 0; k < 3; k++) X[i * 3 + k] = A[k * 3] * P[i * 3] + A[k * 3 + 1] * P[i * 3 + 1] + A[k * 3 + 2] * P[i * 3 + 2]; code[i] = cd(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); }
    if (!I.length) { const o = []; for (let i = 0; i < V; i++) if (!code[i]) o.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); return { P: new Float32Array(o), I: new Uint32Array(0) }; }
    const ex = [], cut = new Map(), g = (i, k) => (i < V ? X[i * 3 + k] : ex[(i - V) * 3 + k]);
    const edge = (a, b, pl, k, lim) => { const id = pl + ':' + min(a, b) + '_' + max(a, b); let n = cut.get(id); if (n == null) { const u = g(a, k), t = (lim - u) / (g(b, k) - u); n = V + ex.length / 3; ex.push(...[0, 1, 2].map((q) => (q === k ? lim : g(a, q) + (g(b, q) - g(a, q)) * t))); cut.set(id, n); } return n; };
    for (let i = 0; i + 2 < I.length; i += 3) {
      const a = I[i], b = I[i + 1], d = I[i + 2]; if (code[a] & code[b] & code[d]) continue; const any = code[a] | code[b] | code[d]; if (!any) { T.push(a, b, d); continue; }
      let poly = [a, b, d]; for (let pl = 0; pl < 6 && poly.length; pl++) { if (!(any & (1 << pl))) continue; const k = pl >> 1, up = pl & 1, lim = up ? c.hi[k] : c.lo[k], out = [], ok = (v) => (up ? g(v, k) <= lim : g(v, k) >= lim); for (let j = 0; j < poly.length; j++) { const p = poly[j], q = poly[(j + 1) % poly.length], x = ok(p), y = ok(q); if (x) out.push(p); if (x !== y) out.push(edge(p, q, pl, k, lim)); } poly = out; }
      for (let j = 1; j < poly.length - 1; j++) T.push(poly[0], poly[j], poly[j + 1]);
    }
    const to = new Map(), O = [], J = new Uint32Array(T.length); T.forEach((v, i) => { let n = to.get(v); if (n == null) { n = O.length / 3; to.set(v, n); if (v < V) O.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); else for (let k = 0; k < 3; k++) O.push(A[k] * g(v, 0) + A[3 + k] * g(v, 1) + A[6 + k] * g(v, 2)); } J[i] = n; });
    return { P: new Float32Array(O), I: J };
  }
  // Đánh dấu khối liền nhau lớn nhất. ok = đỉnh được xét (nằm trong hộp cắt). Đám mây điểm: hai điểm liền nhau nếu ở ô kề nhau.
  function mainPart(P, I, ok) {
    const V = P.length / 3, up = new Int32Array(V).map((_, i) => i), root = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; }, tie = (a, b) => { a = root(a); b = root(b); if (a !== b) up[b] = a; };
    if (I.length) { for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; if (!ok || (ok[a] && ok[b])) tie(a, b); if (!ok || (ok[b] && ok[c])) tie(b, c); } }
    else { const n = 56, cell = new Map(), key = (x, y, z) => x + y * 256 + z * 65536, at = (v) => floor((v + 1.8) * n / 2); for (let i = 0; i < V; i++) { if (ok && !ok[i]) continue; const k = key(at(P[i * 3]), at(P[i * 3 + 1]), at(P[i * 3 + 2])); if (cell.has(k)) tie(cell.get(k), i); else cell.set(k, i); } for (const [k, i] of cell) for (let d = 0; d < 13; d++) { const e = d + 14, j = cell.get(k + (e % 3) - 1 + ((floor(e / 3) % 3) - 1) * 256 + (floor(e / 9) - 1) * 65536); if (j != null) tie(i, j); } }
    const cnt = new Map(); let best = -1, bn = 0; for (let i = 0; i < V; i++) { if (ok && !ok[i]) continue; const q = root(i), n = (cnt.get(q) || 0) + 1; cnt.set(q, n); if (n > bn) { bn = n; best = q; } }
    const M = new Uint8Array(V); for (let i = 0; i < V; i++) if ((!ok || ok[i]) && root(i) === best) M[i] = 1; return M;
  }
  const turn = (R, P) => { const o = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) o[i + k] = R[k * 3] * P[i] + R[k * 3 + 1] * P[i + 1] + R[k * 3 + 2] * P[i + 2]; return o; };
  // ed = { R: xoay (9 số theo hàng), crop, big: chỉ giữ khối lớn nhất, zoom, pan: [x, y] }
  function bake(raw, ed) {
    let g = raw; if (ed && ed.crop) g = clipBox(raw.P, raw.I, ed.crop); if (g.P.length < 30) throw new Error('Khung cắt không còn chứa phần nào của mô hình.');
    const m = simplify(g.P, g.I, 240);
    if (ed && ed.big) { const M = mainPart(m.pos, m.idx), to = new Int32Array(M.length).fill(-1), P = [], N = [], J = []; for (let i = 0; i < M.length; i++) if (M[i]) { to[i] = P.length / 3; P.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]); N.push(m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]); } for (let i = 0; i < m.idx.length; i += 3) if (M[m.idx[i]] && M[m.idx[i + 1]] && M[m.idx[i + 2]]) J.push(to[m.idx[i]], to[m.idx[i + 1]], to[m.idx[i + 2]]); m.pos = new Float32Array(P); m.nor = new Float32Array(N); m.idx = new Uint32Array(J); }
    if (ed && ed.R) { m.pos = turn(ed.R, m.pos); m.nor = turn(ed.R, m.nor); }
    return norm({ ...m, def: 0, tilt: 0.04, size: (ed && ed.zoom) || 1, off: (ed && ed.pan) || null, spin: 0.7 });
  }
  // Bản quét giả để thử bộ chỉnh: đầu người nằm ngửa, dính ghế, sàn và mảnh vụn như bản quét thật
  function sampleScan() {
    const m = modelOf('head'), P = [...m.pos], I = [...m.idx], add = (p, idx) => { const b = P.length / 3; P.push(...p); for (const i of idx) I.push(i + b); };
    const slab = (c, hs, n) => { for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) { const u = (ax + 1) % 3, w = (ax + 2) % 3, p = [], t = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const q = [0, 0, 0]; q[ax] = c[ax] + sg * hs[ax]; q[u] = c[u] + (i / n * 2 - 1) * hs[u]; q[w] = c[w] + (j / n * 2 - 1) * hs[w]; p.push(...q); if (i < n && j < n) { const a = i * (n + 1) + j, b = a + n + 1; if (sg > 0) t.push(a, b, a + 1, b, b + 1, a + 1); else t.push(a, a + 1, b, b, a + 1, b + 1); } } add(p, t); } };
    slab([0, -0.62, -0.78], [0.78, 0.62, 0.07], 14); slab([0, -1.42, 0], [1.5, 0.05, 1.3], 16);
    let s = 5; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; for (let i = 0; i < 26; i++) { const a = R() * 2 * PI, d = 0.95 + R() * 0.45, z = 0.015 + R() * 0.035; slab([cos(a) * d, R() * 2 - 1, sin(a) * d], [z, z * 0.7, z], 1); }
    const Q = turn([-0.966, 0, 0.259, -0.259, 0, -0.966, 0, -1, 0].map((v) => v), new Float32Array(P)); return makeRaw(Q, I);
  }
  // Gộp đỉnh theo ô lưới cho nhẹ (bản quét vài triệu tam giác → tối đa vài chục nghìn đỉnh), rồi tính pháp tuyến
  function simplify(P, I, G0) {
    const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    const G = G0 && (P.length / 3 > 60000 || !I.length) ? G0 : P.length / 3 > 60000 || !I.length ? 170 : 420, s = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / G || 1, map = new Map(), Q = [], C = [], to = new Uint32Array(P.length / 3);
    for (let i = 0; i < to.length; i++) {
      const a = P[i * 3], b = P[i * 3 + 1], c = P[i * 3 + 2], k = floor((a - lo[0]) / s) + floor((b - lo[1]) / s) * 1024 + floor((c - lo[2]) / s) * 1048576; let j = map.get(k);
      if (j == null) { j = C.length; map.set(k, j); Q.push(a, b, c); C.push(1); } else { Q[j * 3] += a; Q[j * 3 + 1] += b; Q[j * 3 + 2] += c; C[j]++; } to[i] = j;
    }
    for (let j = 0; j < C.length; j++) for (let k = 0; k < 3; k++) Q[j * 3 + k] /= C[j];
    const J = [], N = new Float32Array(Q.length);
    for (let i = 0; i + 2 < I.length; i += 3) {
      const a = to[I[i]], b = to[I[i + 1]], c = to[I[i + 2]]; if (a === b || b === c || a === c) continue; J.push(a, b, c);
      const ux = Q[b * 3] - Q[a * 3], uy = Q[b * 3 + 1] - Q[a * 3 + 1], uz = Q[b * 3 + 2] - Q[a * 3 + 2], vx = Q[c * 3] - Q[a * 3], vy = Q[c * 3 + 1] - Q[a * 3 + 1], vz = Q[c * 3 + 2] - Q[a * 3 + 2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q * 3 + k] += n[k];
    }
    for (let j = 0; j < N.length; j += 3) { const l = hypot(N[j], N[j + 1], N[j + 2]); if (l) { N[j] /= l; N[j + 1] /= l; N[j + 2] /= l; } }
    return { pos: new Float32Array(Q), nor: N, idx: new Uint32Array(J), cloud: !J.length };
  }

  // =====================================================================
  // Khung WebGL chung: vòng vẽ, cỡ, chuột, tạm dừng khi ẩn, giảm nhịp khi rời cửa sổ
  // =====================================================================
  const HASH = 'float h1(float n){return fract(sin(n*127.1)*43758.5453);} float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n';
  const FS_QUAD = '#version 300 es\nin vec2 p;out vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0,1);}';
  function engine(host, o, make) {
    const cv = document.createElement('canvas'); cv.className = 'live-bg'; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(cv);
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) { cv.remove(); throw new Error('Máy này không bật được WebGL2.'); }
    const prog = (vs, fs) => {
      const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s.startsWith('#') ? s : '#version 300 es\nprecision highp float;\n' + s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
      ['aP', 'aN', 'aG', 'aA'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); // các chương trình vẽ cùng mô hình dùng chung bộ đệm
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, k); } return { p, u, a: (n) => gl.getAttribLocation(p, n) };
    };
    let quad = gl.createVertexArray(), qb = gl.createBuffer(), WS, AU, av, ab;
    const drawQuad = (P) => { gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, qb); if (!quad.ok) { gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); quad.ok = 1; } const l = P.a('p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const tex = (w, h, filter, depth) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); let d = null; if (depth) { d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); } return { t, f, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); if (d) gl.deleteRenderbuffer(d); } }; };
    // ảnh số thực (mô phỏng nước, mực): fmt = 'r' | 'rg' | 'rgba', 16 bit
    const ftex = (w, h, fmt = 'rgba', filter = gl.LINEAR) => { if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Card màn hình này không chạy được cảnh mô phỏng.'); const [i, x] = { r: [gl.R16F, gl.RED], rg: [gl.RG16F, gl.RG], rgba: [gl.RGBA16F, gl.RGBA] }[fmt], t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, x, gl.HALF_FLOAT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); } }; };
    // đặt tham số theo tên: số, mảng 2-4 số, hoặc ảnh { tex, i }
    const uni = (P, o) => { gl.useProgram(P.p); for (const [k, v] of Object.entries(o)) { const l = P.u[k]; if (!l) continue; if (typeof v === 'number') gl.uniform1f(l, v); else if (v.tex) { gl.activeTexture(gl.TEXTURE0 + v.i); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, v.i); } else gl['uniform' + (v.n || v.length) + 'fv'](l, v); } };
    const S = { gl, cv, prog, drawQuad, tex, ftex, uni, busy: false, w: 0, h: 0, t: 0, dt: 0, o: { ...o }, m: { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, on: 0, hold: 0, down: false, last: 0, spd: 0 }, shocks: [],
      // mode: idle | think | write | edit | run | wait | error | done; md = từng mức 0..1 đã làm mượt; flash / win = chớp lỗi / bừng xong, tự tắt dần
      mode: 'idle', md: { think: 0, edit: 0, wait: 0, bad: 0 }, flash: 0, win: 0, tBad: 99, tOk: 99, at: 0, clock: 0, dis: 0, disT: 0, look: null };
    const bad = () => max(S.md.bad, S.flash), lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    S.tint = (c) => lerp(lerp(lerp(c, [1, 0.2, 0.22], min(0.96, bad() * 2.3)), [1, 0.66, 0.18], 0.95 * S.md.wait), [1, 1, 1], 0.3 * S.win);
    const feel = (d) => {
      const q = S.md, to = (k, v, r) => { q[k] += (v - q[k]) * (d ? 1 - Math.exp(-d * r) : 1); if (q[k] < 0.002 && !v) q[k] = 0; }, M = S.mode;
      to('think', M === 'think' ? 1 : 0, 1.8); to('edit', M === 'edit' ? 1 : M === 'run' ? 0.55 : 0, 2.4); to('wait', M === 'wait' ? 1 : 0, 2.2); to('bad', M === 'error' ? 0.4 : 0, 2);
      S.flash *= Math.exp(-d * 1.5); S.win *= Math.exp(-d * 0.9); if (S.flash < 0.004) S.flash = 0; if (S.win < 0.004) S.win = 0; S.tBad += d; S.tOk += d; S.clock += d; S.at += d * (0.35 + q.think * 0.75 + q.edit * 1.6); if (M === 'done' && S.tOk > 4) S.mode = 'idle';
      const w = moving ? S.disT : 0; S.dis = !d ? w : w > S.dis ? min(w, S.dis + d / 1.25) : max(w, S.dis - d / 1.7);
    };
    // lớp phủ chung cho mọi cảnh: quầng màu theo trạng thái + vành hạt xoáy quanh cảnh
    const base = () => {
    WS = prog(FS_QUAD, `in vec2 v;uniform vec2 uAt;uniform float uA,uBad,uWait,uEdit,uT,uOk;uniform vec3 uC;out vec4 o;
      void main(){ float e=smoothstep(.3,1.,length((v-.5)*vec2(1.3,1.55))),up=exp(-v.y*4.5); vec3 k=vec3(1.,.13,.16)*uBad*(e*.5+up*.10)+vec3(1.,.62,.16)*uWait*(up*.26+e*.08)*(.68+.32*sin(uT*2.1))+uC*uEdit*up*.09;
        float l=length((v-uAt)*vec2(uA,1.)),x=l-uOk*.85; k+=uC*(exp(-x*x*70.)*.55*exp(-uOk*1.5)+exp(-l*l*7.)*.5*exp(-uOk*1.9)); o=vec4(k,1.); }`);
    AU = prog(HASH + `in vec4 aP;uniform vec4 uAt;uniform vec2 uRes;uniform float uT,uOk,uBand;out float vA;
      void main(){ float b=1.-exp(-uOk*1.5),an=aP.x*6.2832-uT*(.45+.6*aP.y),r=(.74+.5*aP.z*aP.z)*(1.-.12*uBand)+(uOk<20.?b*(.5+aP.w*1.5):0.); vec3 p=vec3(cos(an)*r,(aP.w-.5)*.16+sin(an*2.+aP.y*9.)*.03,sin(an)*r); p.yz=mat2(.9,.42,-.42,.9)*p.yz; p.xy=mat2(.97,.2,-.2,.97)*p.xy;
        float d=3.2/(3.2-p.z); vec2 c=uAt.xy+p.xy*uAt.z*d*vec2(uRes.y/uRes.x,1.); gl_Position=vec4(c,0,1); gl_PointSize=max(1.5,uRes.y*(.0022+.0042*aP.y*aP.y)*d*(.6+uAt.z*.6)); vA=(.25+.75*aP.y)*(.35+.65*smoothstep(-1.,1.,p.z)); }`,
      'in float vA;uniform vec3 uC;uniform float uK;out vec4 o;void main(){vec2 q=gl_PointCoord-.5;float r=dot(q,q);o=vec4((uC*exp(-r*16.)+exp(-r*60.)*.22)*vA*uK*step(r,.25),1.);}');
    av = gl.createVertexArray(); ab = gl.createBuffer(); { const a = new Float32Array(AN * 4).map(() => Math.random()); gl.bindVertexArray(av); gl.bindBuffer(gl.ARRAY_BUFFER, ab); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); }
    };
    const AN = 1500; base();
    const veil = () => {
      const q = S.md, b = bad(), a = S.anchor || { x: 0.5, y: 0.5, s: 0.6 }, k = max(q.think * 0.8 * (1 - S.dis * 0.75), q.edit * 0.5, S.win), C = S.tint(S.hue || [1, 1, 1]); if (b + q.wait + q.edit + S.win + k < 0.006) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(WS.p); gl.uniform2f(WS.u.uAt, a.x, 1 - a.y); for (const [n, v] of [['uA', S.w / S.h], ['uBad', b], ['uWait', q.wait], ['uEdit', q.edit], ['uT', S.clock], ['uOk', S.win ? S.tOk : 60]]) gl.uniform1f(WS.u[n], v); gl.uniform3fv(WS.u.uC, C); drawQuad(WS);
      if (k > 0.004) { gl.useProgram(AU.p); gl.uniform4f(AU.u.uAt, a.x * 2 - 1, 1 - a.y * 2, a.s, 0); gl.uniform2f(AU.u.uRes, S.w, S.h); gl.uniform1f(AU.u.uT, S.at); gl.uniform1f(AU.u.uOk, S.win ? S.tOk : 60); gl.uniform1f(AU.u.uBand, q.edit); gl.uniform3fv(AU.u.uC, C); gl.uniform1f(AU.u.uK, k * 0.9); gl.bindVertexArray(av); gl.drawArrays(gl.POINTS, 0, AN); }
      gl.disable(gl.BLEND);
    };
    let asleep = false, sc = make(S), raf = 0, prev = 0, acc = 0, dead = false, moving = o.move !== false, frames = 0, scale = 1, slow = 0;
    const size = () => { const r = host.getBoundingClientRect(), k = min(window.devicePixelRatio || 1, S.o.eco ? 1 : 1.5) * scale * (S.o.eco ? 0.75 : 1), w = max(2, round(r.width * k)), h = max(2, round(r.height * k)); S.css = r; S.k = k; if (w !== S.w || h !== S.h) { S.w = cv.width = w; S.h = cv.height = h; sc.resize(); } };
    const draw = () => { sc.frame(); if (sc.veil !== false) veil(); frames++; }; S.ve = () => { if (!moving && !dead) draw(); }; // cảnh nạp xong mô hình thì gọi để vẽ lại khi đang tắt chuyển động
    const loop = (now) => {
      if (dead) return; raf = requestAnimationFrame(loop); if (document.hidden || asleep || !moving) { prev = now; return; }
      // 60 hình/giây khi đang chơi với chuột, 30 lúc bình thường, 15 khi cửa sổ không được chọn
      const act = now - S.m.last < 1600 || S.shocks.length || S.flash > 0.05 || S.win > 0.05 || S.dis !== S.disT || S.busy, fps = !document.hasFocus() && !S.o.keepRate ? 15 : S.o.eco ? 20 : act ? 60 : 30; if (now - prev < 1000 / fps - 3) return;
      const d = min(0.1, (now - prev) / 1000); if (act && d > 0.034) { if (++slow > 40 && scale > 0.55) { scale *= 0.8; slow = 0; size(); } } else if (slow) slow--;
      prev = now; S.dt = d; feel(d); S.t += d * (S.o.speed || 1) * (1 + S.md.edit * 1.4 - S.md.think * 0.3 - S.md.wait * 0.5);
      const m = S.m, e = 1 - Math.exp(-d * 9), ox = m.x, oy = m.y; m.x += (m.tx - m.x) * e; m.y += (m.ty - m.y) * e; m.spd = hypot(m.x - ox, m.y - oy) / d; m.on += ((m.in && now - m.last < 6000 ? 1 : 0) - m.on) * (1 - Math.exp(-d * 3)); m.hold = m.down ? min(1, m.hold + d / 1.3) : max(0, m.hold - d * 3);
      for (const s of S.shocks) s.t += d; S.shocks = S.shocks.filter((s) => s.t < 3); draw();
    };
    const at = (e) => { const r = S.css || host.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    const mv = (e) => { const [x, y] = at(e); S.m.tx = x; S.m.ty = y; S.m.in = true; S.m.free = free(e); S.m.last = performance.now(); };
    // chỉ bắt lượt bấm vào chỗ trống, không giành với nút, chữ, ô nhập
    const free = (e) => { const t = e.target; if (!t.closest) return true; if (t !== document.body && t !== document.documentElement && !t.closest('#chat-col')) return false; return !(t.closest('button,a,input,textarea,select,label,video,.tool,.codeblock,.md,.bubble,#composer,#sidebar,.modal,.menu,.perm,.suggestion,#hero-recent,.mwrap,[data-solid]')); };
    const dn = (e) => { if (e.button || !free(e)) return; mv(e); S.m.down = true; S.m.hold = 0.02; };
    const up = () => { if (!S.m.down) return; S.m.down = false; S.shocks.push({ x: S.m.tx, y: S.m.ty, t: 0, p: 0.45 + S.m.hold * 1.1 }); S.shocks = S.shocks.slice(-4); };
    const out = () => { S.m.in = false; }, evs = [['pointermove', mv], ['pointerdown', dn], ['pointerup', up], ['pointercancel', up], ['blur', out]];
    for (const [k, f] of evs) window.addEventListener(k, f, { passive: true }); document.addEventListener('mouseleave', out);
    const ro = new ResizeObserver(() => { size(); if (!moving) draw(); }); ro.observe(host); size();
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); moving = false; }); cv.addEventListener('webglcontextrestored', () => { quad = gl.createVertexArray(); qb = gl.createBuffer(); base(); if (sc.free) sc.free(); sc = make(S); sc.resize(); moving = o.move !== false; });
    S.t = o.t0 || 0; draw(); raf = requestAnimationFrame(loop);
    return { el: cv, S, get frames() { return frames; }, set(p) { Object.assign(S.o, p); if (p.eco != null) { scale = 1; size(); } if (sc.set) sc.set(p); if (p.move != null) moving = p.move; if (!moving) { if (sc.still) sc.still(); draw(); } }, anchor(a) { S.anchor = a; if (!moving) draw(); },
      // Claude đang làm gì → cảnh đổi theo. send() = bạn vừa gửi tin: mô hình tan thành hạt, tụ lại khi Claude bắt đầu trả lời
      mood(k) { if (k === S.mode) return; S.mode = k; if (sc.mood && moving) sc.mood(k); if (k !== 'think') S.disT = 0; if (k === 'error') { S.flash = 1; S.tBad = 0; } if (k === 'done') { S.win = 1; S.tOk = 0; const a = S.anchor || { x: 0.5, y: 0.5 }; if (moving) S.shocks.push({ x: a.x, y: a.y, t: 0, p: 0.9 }); } if (!moving) { S.flash = S.win = 0; feel(0); draw(); } },
      send(p) { S.from = p || { x: 0.5, y: 0.88 }; this.mood('think'); if (S.o.react !== false && moving) { S.disT = 1; if (sc.send) sc.send(S.from); } }, call(n, ...a) { return sc[n] && sc[n](...a); }, look(p) { S.look = p; },
      pause(v) { asleep = !!v; }, // cửa sổ thu nhỏ: ngừng vẽ hẳn
      shock(x, y, p = 1) { S.shocks.push({ x, y, t: 0, p }); }, still(t) { S.t = t; if (sc.still) sc.still(); draw(); }, destroy() { dead = true; if (sc.free) sc.free(); cancelAnimationFrame(raf); ro.disconnect(); for (const [k, f] of evs) window.removeEventListener(k, f); document.removeEventListener('mouseleave', out); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); cv.remove(); } };
  }
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

  // =====================================================================
  // 1. Ma trận 3D
  // =====================================================================
  const COLORS = { green: ['Xanh lá', '#2cf07a', '#020a05'], cyan: ['Lam', '#35d6ff', '#020912'], amber: ['Hổ phách', '#ffb238', '#0b0702'], red: ['Đỏ', '#ff4d55', '#0c0304'], violet: ['Tím', '#b98aff', '#08040f'] };
  const matrix = (host, o) => engine(host, { model: 'head', style: 'grid', color: 'green', cell: 9, rain: 1, speed: 1, ...o }, (S) => {
    const { gl } = S;
    // --- lượt 1: vẽ mô hình vào ảnh nhỏ (mỗi ô ký tự = 2×2 điểm): sáng, sâu, vệt quét
    const VS = HASH + `in vec3 aP;in vec3 aN;in float aG;in float aA;uniform float uDis,uBad;uniform mat3 uR;uniform vec4 uPos;uniform vec2 uAsp;uniform float uT,uDef,uScan,uPt,uCloud;out vec3 vN;out float vG,vY,vZ,vA;out float vS;
      vec3 bend(vec3 p){ if(uDef>1.5){float a=.13*smoothstep(1.2,.2,p.x)+.07;p.y+=a*sin(p.x*4.4-uT*1.7);p.z+=a*1.1*cos(p.x*3.6-uT*1.3);} else if(uDef>.5){float k=smoothstep(.75,-1.,p.x);p.z+=k*.26*sin(p.x*3.4+uT*3.2);} return p; }
      void main(){ vec3 q=bend(aP),e=bend(aP+aN*.01)-q; vec3 p=uR*q; vN=uR*normalize(e); vG=aG; vA=aA;
        if(uDis>.0005){ float r=h1(dot(aP,vec3(1.93,7.82,3.77))),r2=h1(r*91.7+.3),r3=h1(r*57.1+1.7),k=smoothstep(r*.5,r*.5+.5,uDis),an=r*6.2832-uT*(.3+.5*r2)-k*2.4,rd=.55+.58*r3*r3+.08*r2;
          vec3 g=vec3(cos(an)*rd,(r2-.5)*.24,sin(an)*rd); g.yz=mat2(.9,.42,-.42,.9)*g.yz; g.xy=mat2(.97,.2,-.2,.97)*g.xy; vec3 w=vec3(h1(r*23.3),h1(r*41.9),h1(r*67.7))-.5; p=mix(p,g,k)+w*1.2*sin(k*3.1416); vN=normalize(mix(vN,vec3(0.,0.,1.),k)+1e-5); vA=mix(vA,1.,k); vG*=1.-.7*k; }
        p.x+=uBad*.34*(h1(floor(p.y*12.)+floor(uT*5.)*3.1)-.5)*step(.62,h1(floor(p.y*12.)*2.3+floor(uT*5.))); vY=p.y; vS=p.y-uScan; float d=3.6-p.z; vZ=clamp((p.z+1.2)/2.4,0.,1.);
        vec2 s=p.xy*uPos.z*3.6/d; gl_Position=vec4(uPos.xy+s*uAsp,clamp(-(p.z)/3.,-1.,1.)*.9,1.); gl_PointSize=uPt*3.6/d; }`;
    const M1 = S.prog(VS, `in vec3 vN;in float vG,vY,vZ,vS,vA;uniform float uT,uReveal,uCloud;out vec4 o;
      void main(){ if(vY>uReveal) discard; vec3 n=normalize(vN+1e-5); if(!gl_FrontFacing&&uCloud<.5) n=-n; vec3 l=normalize(vec3(sin(uT*.35)*.5-.55,.62,.62));
        float dif=max(dot(n,l),0.),rim=pow(1.-abs(n.z),2.2),lum=(.13+.95*pow(dif,1.2)+.42*rim)*mix(.12,1.,vA*vA); if(uCloud>.5) lum=.3+.7*vZ; lum=mix(lum*(.55+.45*vZ),1.25,vG);
        float sc=exp(-abs(vS)*22.)+.9*exp(-abs(vY-uReveal)*16.)*step(uReveal,1.6); o=vec4(clamp(lum*.75,0.,1.),vZ,clamp(sc+vG*.35,0.,1.),1.); }`);
    // --- lượt 2: lưới ký tự, mưa ký tự chảy trên bề mặt mô hình
    const M2 = S.prog(FS_QUAD, HASH + `in vec2 v;uniform sampler2D uM,uG,uB;uniform vec2 uRes,uCell;uniform float uT,uRain,uK,uRush,uBad;uniform vec3 uC,uBg;uniform vec4 uMouse;uniform vec4 uSh[4];out vec4 o;
      float glyph(float id,vec2 f){ f=clamp(f,.02,.98); return texture(uG,(vec2(mod(id,8.),floor(id/8.))+vec2(f.x,f.y))/8.).r; }
      void main(){ vec2 px=vec2(v.x,1.-v.y)*uRes; float gb=floor(v.y*24.),gt=floor(uT*5.); px.x+=uBad*uK*90.*(h1(gb+gt*7.)-.5)*step(.66,h1(gb*3.7+gt)); vec2 g=uRes/uCell,c=floor(px/uCell),f=fract(px/uCell);
        vec2 cc=(c+.5)/g; vec4 m=texture(uM,vec2(cc.x,1.-cc.y)); float on=smoothstep(.12,.5,m.a),lum=m.r/max(m.a,.001),z=m.g/max(m.a,.001),sc=m.b;
        float col=c.x+floor(on*z*3.)*37.,s1=h1(col+3.),s2=h1(col*1.7+9.),sp=.35+s1*.9,L=12.+s2*24.,per=g.y+L+s1*30.,y=c.y-on*z*7.;
        float d=mod(uT*sp*13.+s2*400.-y,per),LL=L*(1.+uRush*.9),tr=d<LL?pow(1.-d/LL,1.7):0.,hd=1.-smoothstep(0.,1.1,d);
        float d2=mod(uT*sp*8.+s1*700.-y,per*1.3),t2=d2<LL*.7?pow(1.-d2/(LL*.7),2.):0.; tr=max(tr,t2*(.6+.4*uRush));
        float dm=distance(px,uMouse.xy*uRes)/(uK*150.),near=exp(-dm*dm)*uMouse.z; float ring=0.; for(int i=0;i<4;i++){ if(uSh[i].w<=0.) continue; float q=distance(px,uSh[i].xy*uRes)/uK-uSh[i].z*620.; ring+=exp(-q*q/2600.)*uSh[i].w*exp(-uSh[i].z*1.3); }
        float rate=mix(1.2,7.,max(near,max(ring,sc))),id=floor(h2(c+floor(uT*rate+h2(c)*9.)*.137)*64.);
        float a=glyph(id,f); float bg=(tr*.24+hd*.36)*uRain*(1.+uRush*.85)*(1.-on*.7),md=on*(.07+lum*1.75+tr*.6*(lum+.12)+hd*.35*lum);
        float b=bg+md+near*(.16+.3*on)+ring*.8; vec3 hot=mix(uC,vec3(1.),.72);
        vec3 k=uBg+uC*a*b*1.05+hot*a*(sc*on*1.15+hd*uRain*.16+pow(max(lum*on-.62,0.),1.5)*1.1+ring*.5);
        float gl=texture(uB,vec2(v.x,v.y)).r; vec4 ms=texture(uM,vec2(px.x/uRes.x,v.y)); float so=smoothstep(.2,.8,ms.a),sl=ms.r/max(ms.a,.001); k+=uC*so*(.05+sl*sl*.62)*(.55+.45*a)+hot*so*ms.b*.22; k+=uC*(gl*.10+near*.02+ring*.05); vec2 q=v-.5; k*=1.-dot(q,q)*.55; o=vec4(k,1.); }`);
    const BL = S.prog(FS_QUAD, 'in vec2 v;uniform sampler2D uM;uniform vec2 uD;out vec4 o;void main(){vec4 s=vec4(0);float w=0.;for(int i=-5;i<=5;i++){float k=exp(-float(i*i)/11.);s+=texture(uM,v+uD*float(i))*k;w+=k;}o=s/w;}');
    // --- kiểu "điểm quét": hạt phát sáng trên bề mặt
    const PT = S.prog(VS, `in vec3 vN;in float vG,vY,vZ,vS,vA;uniform float uReveal,uT;uniform vec3 uC;out vec4 o;
      void main(){ if(vY>uReveal) discard; vec2 q=gl_PointCoord-.5; float r=dot(q,q); if(r>.25) discard; float face=.35+.65*max(vN.z,0.),sc=exp(-abs(vS)*16.)+exp(-abs(vY-uReveal)*14.)*step(uReveal,1.6);
        float a=exp(-r*9.)*(.06+.66*vZ*vZ*face*mix(.25,1.,vA))+vG*.5; o=vec4(uC*a+mix(uC,vec3(1.),.7)*sc*exp(-r*7.)*.8,1.); }`);
    const GR = S.prog(FS_QUAD, HASH + `in vec2 v;uniform vec2 uRes;uniform float uT,uK;uniform vec3 uC,uBg;uniform vec4 uMouse,uPos;out vec4 o;
      void main(){ vec2 p=(v*2.-1.)*vec2(uRes.x/uRes.y,1.); vec3 k=uBg; float hz=-.18; if(p.y<hz){ float d=.5/(hz-p.y); vec2 g=vec2(p.x*d,d+uT*.12)*2.2; vec2 w=fwidth(g),l=abs(fract(g-.5)-.5)/w; float a=1.-min(min(l.x,l.y),1.); k+=uC*a*.22*exp(-d*.42); } k+=uC*.035*exp(-dot(p,p)*.7); o=vec4(k,1.); }`);
    // --- bộ ký tự: katakana nửa bề ngang (lật ngược như phim), số, ký hiệu
    const gt = gl.createTexture(); { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), G = [...'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789:=*+-<>¦']; g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#fff'; g.font = '600 54px "MS Gothic","Yu Gothic","Cascadia Mono",Consolas,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 64; i++) { g.save(); g.translate((i % 8) * 64 + 32, floor(i / 8) * 64 + 34); g.scale(i < 45 ? -1.55 : 1.5, 1.02); g.fillText(G[i % G.length], 0, 0); g.restore(); }
      gl.bindTexture(gl.TEXTURE_2D, gt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); }
    let A = null, B1 = null, B2 = null, cur = null, want = null, reveal = 0, phase = 'in', yaw = 0, pos = null, next = null, gaze = [0, 0]; const cols = () => COLORS[S.o.color] || COLORS.green;
    // rải điểm đều trên bề mặt cho kiểu "điểm quét"
    const scatter = (m) => { if (m.cloud) return m; const T = m.idx.length / 3, ar = new Float32Array(T), P = m.pos, n = 42000; let s = 0; for (let i = 0; i < T; i++) { const [a, b, c] = [m.idx[i * 3] * 3, m.idx[i * 3 + 1] * 3, m.idx[i * 3 + 2] * 3], u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]; s += hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); ar[i] = s; }
      const o = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), gl: new Uint8Array(n), ao: new Uint8Array(n).fill(255) }; for (let k = 0; k < n; k++) { const r = ((k + Math.random()) / n) * s; let a = 0, b = T - 1; while (a < b) { const q = (a + b) >> 1; if (ar[q] < r) a = q + 1; else b = q; } let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = [1 - u - v, u, v]; for (let j = 0; j < 3; j++) { const q = m.idx[a * 3 + j]; for (let d = 0; d < 3; d++) { o.pos[k * 3 + d] += P[q * 3 + d] * w[j]; o.nor[k * 3 + d] += m.nor[q * 3 + d] * w[j]; } if (w[j] > 0.33) { o.gl[k] = max(o.gl[k], m.gl[q]); if (m.ao) o.ao[k] = m.ao[q]; } } } return o; };
    const vao = (P, m, pts) => { const v = gl.createVertexArray(), bs = []; gl.bindVertexArray(v); const at = (n, d, s, t, nm) => { const b = gl.createBuffer(); bs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); const l = P.a(n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, t, nm, 0, 0); } }; at('aP', m.pos, 3, gl.FLOAT, false); at('aN', m.nor, 3, gl.FLOAT, false); at('aG', m.gl, 1, gl.UNSIGNED_BYTE, true); at('aA', m.ao || new Uint8Array(m.pos.length / 3).fill(255), 1, gl.UNSIGNED_BYTE, true); if (!pts) { const b = gl.createBuffer(); bs.push(b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW); } gl.bindVertexArray(null); return { v, n: pts ? m.pos.length / 3 : m.idx.length, free() { bs.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(v); } }; };
    let gone = false; const get = (id, cb) => { if (typeof id !== 'string') return cb({ m: id, id }); const k = MODELS[id] ? id : 'dragon'; if (built.has(k)) return cb({ m: built.get(k), id }); drive(MODELS[k].build(), (raw) => cb({ m: modelOf(k, raw), id }), () => !gone); };
    const load = (id) => ({ m: typeof id === 'string' ? modelOf(MODELS[id] ? id : 'dragon') : id, id });
    const mount = (x) => { if (cur) { if (cur.mesh) cur.mesh.free(); if (cur.pts) cur.pts.free(); } cur = x; yaw = 0; };
    const part = (k) => { if (!cur[k]) cur[k] = k === 'mesh' ? vao(M1, cur.m, cur.m.cloud) : vao(PT, scatter(cur.m), true); return cur[k]; };
    if (S.o.move === false) mount(load(S.o.model)); else { want = S.o.model; phase = 'load'; get(want, (x) => { if (want === x.id) { mount(x); want = null; phase = 'in'; reveal = -1.4; } }); }
    const rot = (y, x) => { const a = cos(y), b = sin(y), c = cos(x), d = sin(x); return [a, b * d, -b * c, 0, c, d, b, -a * d, a * c]; };
    return {
      resize() { const c = S.o.cell * S.k, w = max(8, round(S.w / c) * 2), h = max(8, round(S.h / (c * 1.4)) * 2); [A, B1, B2].forEach((x) => x && x.free()); A = S.tex(w, h, gl.LINEAR, true); B1 = S.tex(w >> 2, h >> 2, gl.LINEAR); B2 = S.tex(w >> 2, h >> 2, gl.LINEAR); },
      free() { gone = true; }, set(p) { if (p.model != null && p.model !== (cur && cur.id)) { want = p.model; let x = null; const t = want; get(t, (q) => { x = q; if (want !== t) return; next = x; if (phase === 'load') { mount(x); want = next = null; phase = 'in'; reveal = -1.4; } else phase = 'out'; }); } if (p.cell) this.resize(); },
      still() { if (want != null) { mount(load(want)); want = next = null; } phase = 'on'; reveal = 2; },
      frame() {
        let m = cur ? cur.m : {}; S.hue = rgb(cols()[1]); const C = S.tint(S.hue), BG = rgb(cols()[2]), dt = S.dt * (S.o.speed || 1);
        // mặt phẳng quét: đổi mô hình = quét xoá từ trên xuống, rồi quét dựng lên từ dưới
        if (phase === 'in') { reveal = reveal < -1.3 ? -1.3 : reveal + dt * 1.15; if (reveal > 1.7) phase = 'on'; } else if (phase === 'out') { reveal = min(reveal, 1.35) - dt * 2.6; if (reveal < -1.35) { mount(next || load(want)); m = cur.m; want = next = null; phase = 'in'; } } else reveal = 2;
        yaw += dt * (m.spin || 0.6) * 0.42; const asp = S.w / S.h, a = S.anchor || { x: 0.5, y: 0.5, s: 0.74 }, act = S.o.act || 'auto'; let y, x;
        if (act === 'look') { // quay mặt theo con trỏ (hoặc theo ô nhập khi đang gõ); chuột đứng lâu thì tự ngó nghiêng
          const p = S.look || (S.m.on > 0.12 ? S.m : null), idle = [sin(S.clock * 0.31) * 0.34 + sin(S.clock * 0.13) * 0.16, sin(S.clock * 0.23) * 0.07], to = p ? [clamp(Math.atan2((p.x - a.x) * asp, 0.62) * 0.95, -1.05, 1.05), clamp(Math.atan2(p.y - a.y, 0.8) * 0.8, -0.5, 0.55)] : S.md.think > 0.5 ? [-0.42, -0.26] : idle;
          const e = S.dt ? 1 - Math.exp(-S.dt * (p ? 5.5 : 1.8)) : 1; gaze = gaze.map((v, i) => v + (to[i] - v) * e); y = gaze[0]; x = gaze[1] + (m.tilt || 0) + sin(S.clock * 0.8) * 0.012;
          x += sin(S.tOk * 8.5) * 0.24 * Math.exp(-S.tOk * 1.7); y += sin(S.tBad * 10) * 0.32 * Math.exp(-S.tBad * 1.8); // xong thì gật, lỗi thì lắc đầu
        } else { y = (act === 'spin' || (act === 'auto' && m.full) ? yaw : sin(yaw) * 0.85 + (m.def ? 0.35 : 0)) + (S.m.x - 0.5) * 0.9 * S.m.on; x = (m.tilt || 0) + sin(S.t * 0.4) * 0.05 + (S.m.y - 0.5) * 0.5 * S.m.on; }
        const ax = a.s * (m.size || 1), off = m.off || [0, 0], tg = [a.x * 2 - 1 + (off[0] * ax) / asp, 1 - a.y * 2 + off[1] * ax + sin(S.t * 0.7) * 0.015, ax]; if (!pos) pos = tg.slice(); const e = 1 - Math.exp(-S.dt * 3); pos = pos.map((v, i) => v + (tg[i] - v) * (S.dt ? e : 1));
        const common = (P, pt) => { gl.useProgram(P.p); gl.uniformMatrix3fv(P.u.uR, false, rot(y, x)); gl.uniform4f(P.u.uPos, pos[0], pos[1], pos[2], 0); gl.uniform2f(P.u.uAsp, 1 / asp, 1); gl.uniform1f(P.u.uT, S.t); gl.uniform1f(P.u.uDef, m.def || 0); gl.uniform1f(P.u.uScan, phase === 'on' ? 1.5 - ((S.t * 0.32) % 1.6) * 2.2 : 9); gl.uniform1f(P.u.uReveal, reveal); gl.uniform1f(P.u.uPt, pt); gl.uniform1f(P.u.uDis, S.dis); gl.uniform1f(P.u.uBad, P === PT ? S.flash : 0); if (P.u.uCloud) gl.uniform1f(P.u.uCloud, m.cloud ? 1 : 0); };
        if (S.o.style === 'points') {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); gl.disable(gl.DEPTH_TEST); gl.useProgram(GR.p); gl.uniform2f(GR.u.uRes, S.w, S.h); gl.uniform1f(GR.u.uT, S.t); gl.uniform3fv(GR.u.uC, C); gl.uniform3fv(GR.u.uBg, BG); S.drawQuad(GR);
          if (!cur) return; const v = part('pts'); common(PT, max(1.6, S.h * pos[2] * 0.0062)); gl.uniform3fv(PT.u.uC, C); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(v.v); gl.drawArrays(gl.POINTS, 0, v.n); gl.disable(gl.BLEND); return;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, A.f); gl.viewport(0, 0, A.w, A.h); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (cur && S.dis > 0.0005) { const v = part('pts'); common(M1, 2.6); if (M1.u.uCloud) gl.uniform1f(M1.u.uCloud, 0); gl.bindVertexArray(v.v); gl.drawArrays(gl.POINTS, 0, v.n); } else if (cur) { const v = part('mesh'); common(M1, 2.2); gl.bindVertexArray(v.v); if (m.cloud) gl.drawArrays(gl.POINTS, 0, v.n); else gl.drawElements(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0); } gl.disable(gl.DEPTH_TEST);
        gl.activeTexture(gl.TEXTURE0); gl.useProgram(BL.p); gl.uniform1i(BL.u.uM, 0); for (const [d, s, q] of [[B1, A, [1.6 / B1.w, 0]], [B2, B1, [0, 1.6 / B1.h]]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h); gl.bindTexture(gl.TEXTURE_2D, s.t); gl.uniform2f(BL.u.uD, ...q); S.drawQuad(BL); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); gl.useProgram(M2.p); const U = M2.u, c = S.o.cell * S.k;
        [[A.t, U.uM, 0], [gt, U.uG, 1], [B2.t, U.uB, 2]].forEach(([t, l, i]) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, i); });
        gl.uniform2f(U.uRes, S.w, S.h); gl.uniform2f(U.uCell, S.w / (A.w / 2), S.h / (A.h / 2)); gl.uniform1f(U.uT, S.t); gl.uniform1f(U.uK, S.k); gl.uniform1f(U.uRain, S.o.rain * (1 - 0.35 * S.md.think * (1 - S.dis)) * (1 - 0.4 * S.md.wait)); gl.uniform1f(U.uRush, S.md.edit); gl.uniform1f(U.uBad, S.flash); gl.uniform3fv(U.uC, C); gl.uniform3fv(U.uBg, BG); gl.uniform4f(U.uMouse, S.m.x, S.m.y, S.m.on, S.m.hold);
        const sh = new Float32Array(16); S.shocks.forEach((s, i) => sh.set([s.x, s.y, s.t, s.p], i * 4)); gl.uniform4fv(U.uSh, sh); S.drawQuad(M2); gl.activeTexture(gl.TEXTURE0);
      },
    };
  });

  // =====================================================================
  // 2. Vũ trụ tương tác: con trỏ là một khối lượng bẻ cong ánh sáng; giữ chuột hút sao, thả ra nổ
  // =====================================================================
  const SKIES = { violet: ['Tinh vân tím', '#5a35c8', '#d0508e', '#2b7fd6', '#05050f'], teal: ['Tinh vân lục', '#0f8f86', '#3f6fe0', '#8fdc9a', '#03090d'], ember: ['Tinh vân lửa', '#c4472c', '#f0a03c', '#6a3fb0', '#0a0506'], deep: ['Khoảng không', '#1d3f86', '#4b5fa8', '#6f8fd0', '#03040a'] };
  const cosmos = (host, o) => engine(host, { sky: 'violet', stars: 1, lens: 1, lines: true, galaxy: true, speed: 1, ...o }, (S) => {
    const { gl } = S, rnd = (() => { let a = 20261224; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
    // bẻ cong chung cho cả nền và sao (đơn vị: điểm ảnh CSS). LENS: vị trí nhìn thấy → vị trí thật; WARP: ngược lại
    const FX = `uniform vec4 uMouse;uniform vec4 uSh[4];uniform vec2 uCss;uniform float uLens;
      vec2 lens(vec2 p){ vec2 d=p-uMouse.xy*uCss; float r=length(d)+.001,E=uLens*uMouse.z*(46.+uMouse.w*70.); vec2 q=p-d/r*(E*E*r/(r*r+E*E*.4))*smoothstep(520.,120.,r);
        for(int i=0;i<4;i++){ if(uSh[i].w<=0.) continue; vec2 e=p-uSh[i].xy*uCss; float l=length(e)+.001,k=l-uSh[i].z*760.; q-=e/l*exp(-k*k/5200.)*52.*uSh[i].w*exp(-uSh[i].z*1.5); } return q; }
      vec2 warp(vec2 p){ vec2 d=p-uMouse.xy*uCss; float r=length(d)+.001,E=uLens*uMouse.z*(46.+uMouse.w*70.),f=smoothstep(520.,120.,r); vec2 q=p+d/r*(E*E*r/(r*r+E*E*.9))*.8*f; q=mix(q,uMouse.xy*uCss,uMouse.w*uMouse.w*.62*exp(-r/330.));
        for(int i=0;i<4;i++){ if(uSh[i].w<=0.) continue; vec2 e=p-uSh[i].xy*uCss; float l=length(e)+.001,k=l-uSh[i].z*760.; q+=e/l*exp(-k*k/5200.)*52.*uSh[i].w*exp(-uSh[i].z*1.5); } return q; }\n`;
    // tinh vân: vẽ kỹ một lần vào ảnh, mỗi khung chỉ lấy lại → nhẹ
    const NB = S.prog(FS_QUAD, HASH + `in vec2 v;uniform vec3 a,b,c,d;uniform float uA;out vec4 o;
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){float s=0.,w=.5;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<7;i++){s+=w*n(p);p=m*p*2.03+17.;w*=.5;}return s;}
      void main(){ vec2 p=vec2(v.x*uA,v.y)*2.6; vec2 q=vec2(fb(p+3.),fb(p+vec2(5.2,1.3))),r=vec2(fb(p+1.7*q+vec2(1.7,9.2)),fb(p+1.7*q+vec2(8.3,2.8))); float f=fb(p*1.1+1.9*r);
        float band=exp(-pow((v.y-.5+(v.x-.5)*.42+(q.x-.5)*.35)*2.3,2.)); float dens=pow(smoothstep(.34,.92,f),1.9)*(.10+.95*band),dust=smoothstep(.45,.72,fb(p*1.7+r*2.))*band;
        vec3 k=d+mix(a,b,smoothstep(.32,.68,r.x))*dens*.95+c*pow(smoothstep(.4,.95,q.y*r.y*2.6),2.)*.30*band; k+=mix(b,vec3(1.,.93,.85),.45)*pow(dens,3.)*.55; k=k/(1.+k*.35); k*=1.-dust*.62; float s=h2(floor(v*vec2(1500.*uA,1500.))); k+=vec3(.75,.82,1.)*step(.9986-band*.0022,s)*(.12+.45*h2(v*77.)); o=vec4(k,1.); }`);
    const CP = S.prog(FS_QUAD, FX + `in vec2 v;uniform sampler2D uN;uniform vec2 uPar;uniform float uT,uA;uniform vec3 uHot;out vec4 o;
      void main(){ vec2 p=vec2(v.x,1.-v.y)*uCss,q=lens(p); vec2 uv=q/uCss; uv=(uv-.5)*.86+.5+uPar*.016+vec2(sin(uT*.021),cos(uT*.017))*.03; vec3 k=texture(uN,vec2(uv.x,1.-uv.y)).rgb;
        vec2 d=p-uMouse.xy*uCss; float r=length(d),E=uLens*uMouse.z*(46.+uMouse.w*70.); float rg=exp(-pow((r-E)/(4.+E*.10),2.)); k+=uHot*rg*uMouse.z*uLens*(.10+uMouse.w*1.0)*(.75+.25*sin(atan(d.y,d.x)*2.+uT*1.5)); k*=1.-clamp(uMouse.w*1.15*uLens,0.,1.)*smoothstep(E*.98,E*.72,r); k+=uHot*uMouse.w*.20*exp(-r/(E*2.+1.))*smoothstep(E*.85,E*1.15,r);
        for(int i=0;i<4;i++){ if(uSh[i].w<=0.) continue; float l=length(p-uSh[i].xy*uCss),t=uSh[i].z,x=l-t*760.; k+=uHot*exp(-x*x/900.)*.42*uSh[i].w*exp(-t*2.1)+vec3(1.,.95,.9)*exp(-l*l/(1400.+t*26000.))*exp(-t*5.5)*uSh[i].w; } vec2 c=v-.5; k*=1.-dot(c,c)*.7; o=vec4(k,1.); }`);
    const ST = S.prog(FX + `in vec4 aP;in vec4 aC;uniform vec2 uPar;uniform float uT,uK,uN;out vec4 vC;out float vS;
      void main(){ float z=aP.z; vec2 p=fract(aP.xy+uPar*.055*z+vec2(uT*.0011*z,0.)); p=(p*1.12-.06)*uCss; vec2 q=warp(p); vec2 c=q/uCss*2.-1.; gl_Position=vec4(c.x,-c.y,0,1); float tw=.72+.28*sin(uT*(1.+aP.w*3.)+aP.w*40.),near=exp(-distance(q,uMouse.xy*uCss)/130.)*uMouse.z,sz=(.75+z*z*2.1)*(1.+near*.8); float He=uLens*(46.+uMouse.w*70.); tw*=1.-clamp(uMouse.w*1.6,0.,1.)*uMouse.z*smoothstep(He*1.02,He*.8,distance(q,uMouse.xy*uCss)); vS=sz; gl_PointSize=max(1.,sz*uK*3.4); vC=vec4(aC.rgb,aC.a*tw*(1.+near*1.3)); }`,
      `in vec4 vC;in float vS;out vec4 o;void main(){ vec2 q=gl_PointCoord-.5; float r=length(q),a=exp(-r*r*46.)+.22*exp(-r*7.); if(vS>2.1) a+=(.34*exp(-abs(q.x)*52.)+.34*exp(-abs(q.y)*52.))*smoothstep(.5,.1,r); o=vec4(vC.rgb*a*vC.a*smoothstep(.5,.36,r),1.); }`);
    const GX = S.prog(FX + `in vec4 aP;in vec4 aC;uniform float uT,uK;uniform mat3 uR;uniform vec4 uAt;out vec3 vC;
      void main(){ float a=aP.y-uT*.05,r=aP.x; vec3 p=uR*vec3(cos(a)*r,aP.z,sin(a)*r); float d=2.6/(2.6-p.z); vec2 s=uAt.xy*uCss+vec2(p.x,-p.y)*uAt.z*uCss.y*d,q=warp(s); vec2 c=q/uCss*2.-1.; gl_Position=vec4(c.x,-c.y,0,1); gl_PointSize=clamp(aP.w*uK*d*uAt.z*3.4,1.,64.); vC=aC.rgb*aC.a*uAt.w; }`,
      'in vec3 vC;out vec4 o;void main(){vec2 q=gl_PointCoord-.5;float r=dot(q,q);o=vec4(vC*exp(-r*18.)*step(r,.25),1.);}');
    const LN = S.prog(`in vec3 aP;uniform vec2 uCss;out float a;void main(){a=aP.z;vec2 c=aP.xy/uCss*2.-1.;gl_Position=vec4(c.x,-c.y,0,1);}`, 'in float a;uniform vec3 uHot;out vec4 o;void main(){o=vec4(uHot*a,1.);}');
    const buf = (P, list) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); for (const [n, d, s] of list) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); const l = P.a(n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 0, 0); } return v; };
    const N = 2600, sp = new Float32Array(N * 4), sc = new Float32Array(N * 4), TINT = [[1, 0.94, 0.86], [0.72, 0.83, 1], [1, 1, 1], [1, 0.8, 0.66], [0.8, 0.88, 1]];
    for (let i = 0; i < N; i++) { const z = i < 130 ? 0.8 + rnd() * 0.45 : 0.15 + rnd() * 0.55; sp.set([rnd(), rnd(), z, rnd()], i * 4); sc.set([...TINT[floor(rnd() * 5)], (0.35 + rnd() * 0.65) * (i < 130 ? 1 : 0.7)], i * 4); }
    const sv = buf(ST, [['aP', sp, 4], ['aC', sc, 4]]);
    const GN = 15000, gp = new Float32Array(GN * 4), gc = new Float32Array(GN * 4), gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5; let gv = null;
    const lb = gl.createBuffer(), lv = gl.createVertexArray(); let nt = null, dirty = true, par = [0, 0], met = [], spawn = 0; const comet = { t: -4, a: 0, x: 0, y: 0 };
    const paintGalaxy = () => { const [, a, b, c] = SKIES[S.o.sky] || SKIES.violet, A = rgb(a), Bc = rgb(b), C = rgb(c); let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, gs = () => (R() + R() + R() - 1.5) / 1.5;
      for (let i = 0; i < GN; i++) { const core = i < GN * 0.24, r = core ? 0.012 + pow(R(), 1.7) * 0.22 : 0.09 + pow(R(), 0.72) * 0.95, arm = floor(R() * 2) * PI + (R() < 0.3 ? R() * PI : 0), sw = core ? R() * 2 * PI : arm + Math.log(r / 0.08) * 2.35 + gs() * (0.62 - r * 0.2); const big = !core && R() < 0.045;
        gp.set([r, sw, gs() * (core ? 0.07 * (1 - r * 3) : 0.02), big ? 7 + R() * 8 : 1 + R() * 1.7], i * 4); const m = core ? [1, 0.86, 0.68] : R() < 0.5 ? A.map((v, k) => v * 0.55 + 0.45 * [0.7, 0.8, 1][k]) : R() < 0.35 ? Bc : C.map((v) => v * 0.6 + 0.35); gc.set([...m, big ? 0.035 : core ? 0.2 : 0.62 * (1.1 - r * 0.75)], i * 4); }
      gv = buf(GX, [['aP', gp, 4], ['aC', gc, 4]]); };
    const pow = Math.pow; paintGalaxy();
    return {
      resize() { dirty = true; }, set(p) { if (p.sky) { dirty = true; paintGalaxy(); } }, still() {},
      frame() {
        const K = SKIES[S.o.sky] || SKIES.violet, css = [S.w / S.k, S.h / S.k], hot = S.tint(rgb(K[2]).map((v, i) => v * 0.55 + [1, 0.92, 0.85][i] * 0.5)); S.hue = rgb(K[2]).map((v) => v * 0.6 + 0.4);
        if (dirty) { dirty = false; if (nt) nt.free(); const h = min(900, S.h), w = round((h * S.w) / S.h); nt = S.tex(w, h, gl.LINEAR); gl.viewport(0, 0, w, h); gl.useProgram(NB.p); ['a', 'b', 'c', 'd'].forEach((n, i) => gl.uniform3fv(NB.u[n], rgb(K[i + 1]))); gl.uniform1f(NB.u.uA, w / h); S.drawQuad(NB); }
        const tp = [(0.5 - S.m.x) * 2, (0.5 - S.m.y) * 2]; par = par.map((v, i) => v + (tp[i] - v) * min(1, S.dt * 2.2)); const sh = new Float32Array(16); S.shocks.forEach((s, i) => sh.set([s.x, s.y, s.t, s.p], i * 4));
        const fx = (P) => { gl.useProgram(P.p); gl.uniform4f(P.u.uMouse, S.m.x, S.m.y, S.m.on, S.m.hold); gl.uniform4fv(P.u.uSh, sh); gl.uniform2f(P.u.uCss, ...css); gl.uniform1f(P.u.uLens, S.o.lens); if (P.u.uT) gl.uniform1f(P.u.uT, S.t); if (P.u.uPar) gl.uniform2f(P.u.uPar, ...par); if (P.u.uK) gl.uniform1f(P.u.uK, S.k); };
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); fx(CP); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, nt.t); gl.uniform1i(CP.u.uN, 0); gl.uniform3fv(CP.u.uHot, hot); S.drawQuad(CP);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        if (S.o.galaxy) { const a = S.anchor || { x: 0.76, y: 0.34, s: 0.4 }, ty = 0.5 + par[0] * 0.28, tx = 0.62 + par[1] * 0.22, c1 = cos(ty), s1 = sin(ty), c2 = cos(tx), s2 = sin(tx); fx(GX); gl.uniformMatrix3fv(GX.u.uR, false, [c1, s1 * s2, -s1 * c2, 0, c2, s2, s1, -c1 * s2, c1 * c2]); gl.uniform4f(GX.u.uAt, a.x + par[0] * 0.012, a.y + par[1] * 0.012, a.s * 0.62 * (1 + 0.55 * S.dis), 0.62 * (1 + 0.35 * S.md.think)); gl.uniform1f(GX.u.uT, S.t + S.at * 9); gl.bindVertexArray(gv); gl.drawArrays(gl.POINTS, 0, GN); }
        fx(ST); gl.bindVertexArray(sv); gl.drawArrays(gl.POINTS, 0, round(N * min(1, S.o.stars * min(1, (css[0] * css[1]) / 1.1e6 + 0.35))));
        // chòm sao: nối các sao gần con trỏ + sao băng thỉnh thoảng
        const L = [], mx = S.m.x * css[0], my = S.m.y * css[1]; if (S.o.lines && S.m.on > 0.05 && S.m.hold < 0.3) { const near = []; for (let i = 0; i < 420; i++) { const z = sp[i * 4 + 2], f = (v) => v - floor(v), x = (f(sp[i * 4] + par[0] * 0.055 * z + S.t * 0.0011 * z) * 1.12 - 0.06) * css[0], y = (f(sp[i * 4 + 1] + par[1] * 0.055 * z) * 1.12 - 0.06) * css[1], d = hypot(x - mx, y - my); if (d < 210 && d > 30) { const E = S.o.lens * S.m.on * (46 + S.m.hold * 70), t = clamp((520 - d) / 400, 0, 1), k = 0.5 * (sqrt(d * d + 4 * E * E) - d) * t * t * (3 - 2 * t); near.push([x + ((x - mx) / d) * k, y + ((y - my) / d) * k, d]); } }
          near.sort((a, b) => a[2] - b[2]); near.splice(13); const seen = new Set(); for (let i = 0; i < near.length; i++) for (const [d, j] of near.map((q, j) => [hypot(near[i][0] - q[0], near[i][1] - q[1]), j]).filter((q) => q[1] !== i).sort((a, b) => a[0] - b[0]).slice(0, 2)) { const id = min(i, j) * 99 + max(i, j); if (d < 150 && !seen.has(id)) { seen.add(id); const a = (1.15 - d / 150) * 0.55 * S.m.on * (1 - S.m.hold * 3); L.push(near[i][0], near[i][1], a * (1 - near[i][2] / 260), near[j][0], near[j][1], a * (1 - near[j][2] / 260)); } } }
        comet.t += S.dt; if (comet.t > 9) { comet.t = -Math.random() * 6; comet.x = Math.random() * 0.8; comet.y = Math.random() * 0.35; comet.a = 0.25 + Math.random() * 0.4; } if (comet.t > 0 && comet.t < 1.1) { const k = comet.t * css[0] * 0.62, q = css[0] * 0.13, x = comet.x * css[0] + cos(comet.a) * k, y = comet.y * css[1] + sin(comet.a) * k, a = sin((comet.t / 1.1) * PI) * 1.1; for (const o of [0, 0.7]) L.push(x, y + o, a, x - cos(comet.a) * q, y - sin(comet.a) * q + o, 0); }
        if (S.md.edit > 0.05 && S.dt) { spawn += S.dt * 32 * S.md.edit; while (spawn > 1) { spawn--; if (met.length < 60) met.push({ x: Math.random() * 1.3 - 0.1, y: -0.05 - Math.random() * 0.2, t: 0, v: 0.55 + Math.random() * 0.7, l: 0.07 + Math.random() * 0.17 }); } }
        met = met.filter((q) => q.t < 1.8); for (const q of met) { q.t += S.dt; const x = (q.x - q.t * q.v * 0.42) * css[0], y = (q.y + q.t * q.v) * css[1], u = q.l * css[1], b = min(1, (1.8 - q.t) * 1.4) * 0.8; const w = u * 0.42 * css[0] / css[1]; L.push(x, y, b, x + w, y - u, 0, x + 1, y, b * 0.8, x + w, y - u, 0); }
        if (L.length) { gl.useProgram(LN.p); gl.uniform2f(LN.u.uCss, ...css); gl.uniform3fv(LN.u.uHot, hot); gl.bindVertexArray(lv); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.DYNAMIC_DRAW); const l = LN.a('aP'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.LINES, 0, L.length / 3); } gl.disable(gl.BLEND);
      },
    };
  });

  // Bảng màu giao diện đi kèm (cùng khoá với kho theme)
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => round((v + (y[i] - v) * t) * 255).toString(16).padStart(2, '0')).join(''); };
  function palette(kind, o) {
    const [bg, acc, tint, light] = SC[kind] ? SC[kind].tone(o) : kind === 'matrix' ? [mix((COLORS[o.color] || COLORS.green)[2], (COLORS[o.color] || COLORS.green)[1], 0.035), (COLORS[o.color] || COLORS.green)[1], (COLORS[o.color] || COLORS.green)[1]] : (() => { const s = SKIES[o.sky] || SKIES.violet; return [mix(s[4], s[1], 0.09), mix(s[2], '#ffffff', 0.32), s[1]]; })();
    if (light) { const w = mix('#16181d', tint, 0.14), t = (k) => mix(bg, w, k); return { light: true, bg, side: mix(bg, tint, 0.05), surf: mix(bg, '#ffffff', 0.62), surf2: t(0.045), text: w, text2: t(0.84), muted: t(0.66), faint: t(0.5), border: t(0.14), border2: t(0.26), acc, on: '#ffffff', user: mix(t(0.06), tint, 0.05), code: t(0.035), ok: '#1c7f45', err: '#c0342f', warn: '#94600b', blue: '#2559b8', pro: '#7a3bb0', cyan: '#12707f' }; }
    const w = mix('#ffffff', tint, 0.09), t = (k) => mix(bg, w, k);
    return { bg, side: mix(bg, '#000000', 0.3), surf: mix(t(0.07), tint, 0.03), surf2: t(0.045), text: mix(w, bg, 0.05), text2: t(0.82), muted: t(0.62), faint: t(0.44), border: t(0.13), border2: t(0.23), acc, on: '#0b0d10', user: mix(t(0.11), tint, 0.05), code: mix(bg, '#000000', 0.2), ok: '#5fd693', err: '#ff7a78', warn: '#f0c060', blue: '#7cb8ff', pro: '#c6a5ff', cyan: '#6fdce6' };
  }
  // Cổng cắm cảnh mới. d = { name, note, def: tuỳ chọn mặc định, ui: các dòng tuỳ chọn, tone(o) → [nền, nhấn, ám, sáng?], make(S) → cảnh }
  const SC = {}, add = (kind, d) => { SC[kind] = d; };
  return { add, SCENES: SC, kit: { HASH, FS_QUAD, rgb, mix, clamp }, create: (kind, host, o = {}) => (SC[kind] ? engine(host, { speed: 1, ...SC[kind].def, ...o }, SC[kind].make) : (kind === 'cosmos' ? cosmos : matrix)(host, o)), MODELS, COLORS, SKIES, parseModel, bake, makeRaw, simplify, mainPart, turn, sampleScan, palette, modelOf };
})();
