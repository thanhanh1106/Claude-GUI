// Bộ dựng dùng chung cho các cảnh robot / xe: khối vát cạnh, tấm vỏ cong, khung xương, ánh kim loại, bóng đổ, tia lửa, khói.
// Mô hình 3D thật (có texture) do mo-hinh.js vẽ, dùng chung sân khấu này. Hệ trục: x sang trái robot, y lên, z về trước mặt robot.
'use strict';
CGLive.mech = (() => {
  const { FS_QUAD, HASH, clamp, rgb } = CGLive.kit, { PI, sin, cos, abs, min, max, hypot, sqrt, floor, round, exp, random: R } = Math;

  // ===================== Toán: véc-tơ, quay (quaternion), phép đặt { p: vị trí, q: hướng, s: cỡ } =====================
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mulS = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, t) => a + (b - a) * t, mixV = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qrot = (q, v) => { const x = q[0], y = q[1], z = q[2], w = q[3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
  const E = (x = 0, y = 0, z = 0) => { const a = sin(x / 2), b = cos(x / 2), c = sin(y / 2), d = cos(y / 2), e = sin(z / 2), f = cos(z / 2); return qmul(qmul([0, c, 0, d], [a, 0, 0, b]), [0, 0, e, f]); };
  const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
  const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; } let u = 1 - t, v = t; if (d < 0.9995) { const th = Math.acos(d), n = sin(th); u = sin(u * th) / n; v = sin(v * th) / n; } v *= s; const q = [a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v, a[3] * u + b[3] * v], l = hypot(...q); return q.map((k) => k / l); };
  // hướng quay sao cho trục +z nhìn theo d (up gần trục y)
  const qlook = (d, up = [0, 1, 0]) => { const z = norm(d), x = norm(cross(up, z)), y = cross(z, x), t = x[0] + y[1] + z[2]; if (t > 0) { const s = sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; } if (x[0] > y[1] && x[0] > z[2]) { const s = sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; } if (y[1] > z[2]) { const s = sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; } const s = sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; };
  const Q0 = [0, 0, 0, 1], O3 = [0, 0, 0], tf = (p = O3, q = Q0, s = 1) => ({ p, q, s }), at = (a, v) => add(a.p, qrot(a.q, mulS(v, a.s))), on = (a, b) => ({ p: at(a, b.p), q: qmul(a.q, b.q), s: a.s * b.s });
  const mixT = (a, b, t) => ({ p: mixV(a.p, b.p, t), q: slerp(a.q, b.q, t), s: lerp(a.s, b.s, t) });
  // đường cong qua các mốc [[x, y], …] (mềm, không vọt)
  const curve = (K) => (x) => { if (x <= K[0][0]) return K[0][1]; const n = K.length - 1; if (x >= K[n][0]) return K[n][1]; let i = 0; while (x > K[i + 1][0]) i++; const [x0, y0] = K[i], [x1, y1] = K[i + 1], h = x1 - x0, t = (x - x0) / h, sl = (y1 - y0) / h, m = (j) => { if (j <= 0 || j >= n) return j <= 0 ? (K[1][1] - K[0][1]) / (K[1][0] - K[0][0]) : (K[n][1] - K[n - 1][1]) / (K[n][0] - K[n - 1][0]); const a = (K[j][1] - K[j - 1][1]) / (K[j][0] - K[j - 1][0]), b = (K[j + 1][1] - K[j][1]) / (K[j + 1][0] - K[j][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); }, a = m(i), b = m(i + 1); return y0 + h * t * (a + t * ((3 * sl - 2 * a - b) + t * (a + b - 2 * sl))); };

  // ===================== Lưới: mỗi đỉnh có vị trí, pháp tuyến, toạ độ mặt (để vẽ nét chia tấm), [mã khối, chất liệu, kiểu vẽ] =====================
  // chất liệu: 0 sơn chính · 1 sơn phụ · 2 nhấn · 3 khung tối · 4 thép · 5 mắt sáng · 6 đèn đỏ · 7 kính · 8 cao su · 9 viền vàng · 10 lửa đẩy · 11 đèn pha
  const M = { main: 0, sub: 1, acc: 2, frame: 3, steel: 4, eye: 5, tail: 6, glass: 7, rubber: 8, trim: 9, thr: 10, head: 11 };
  function mesh() {
    const V = [], I = []; let id = 0, mat = 0, decal = 0, T = tf(); const st = [];
    const vert = (p, n, u) => { V.push(...at(T, p), ...qrot(T.q, n), u[0], u[1], u[2], u[3], id, mat, decal); return V.length / 13 - 1; }, NO = [0, 0, 0, 0], BV = [0, 0, -1, -1];
    const poly = (P, u, c) => { let n = norm(cross(sub(P[1], P[0]), sub(P[2], P[0]))); if (!isFinite(n[0])) return; const m = P.reduce((s, p) => add(s, mulS(p, 1 / P.length)), O3); if (dot(n, sub(m, c)) < 0) n = mulS(n, -1); const k = P.map((p, i) => vert(p, n, Array.isArray(u[0]) ? u[i] : u)); for (let i = 2; i < k.length; i++) I.push(k[0], k[i - 1], k[i]); };
    const X = {
      V, I, get n() { return I.length; },
      part(i, m = mat, d = 0) { id = i; mat = m; decal = d; return X; }, mat(m, d = 0) { mat = m; decal = d; return X; },
      push(p, q, s) { st.push(T); T = on(T, tf(p, q, s)); return X; }, pop() { T = st.pop(); return X; },
      // khối hộp vát cạnh. o: at, rot, b = cỡ vát, t = [thu nhỏ x, z ở đỉnh], sh = [lệch x, z ở đỉnh]
      box(w, h, d, o = {}) {
        const H = [w / 2, h / 2, d / 2], b = min(o.b == null ? 0.035 : o.b, min(...H) * 0.8), [tx, tz] = o.t || [1, 1], [ox, oz] = o.sh || [0, 0]; if (o.at || o.rot) X.push(o.at || O3, o.rot ? E(...o.rot) : Q0);
        const tp = (p) => { const k = p[1] / h + 0.5; return [p[0] * lerp(1, tx, k) + ox * k, p[1], p[2] * lerp(1, tz, k) + oz * k]; }, c = tp(O3), cor = (a, s) => tp([0, 1, 2].map((i) => s[i] * (H[i] - (i === a ? 0 : b))));
        for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (const g of [-1, 1]) { const P = [], U = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const s = []; s[a] = g; s[u] = i; s[v] = j; P.push(cor(a, s)); U.push([i, j, H[u] - b, H[v] - b]); } poly(P, U, c); } }
        for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, q = (e + 2) % 3; for (const i of [-1, 1]) for (const j of [-1, 1]) { const s = (k) => { const r = []; r[e] = k; r[a] = i; r[q] = j; return r; }; poly([cor(a, s(-1)), cor(a, s(1)), cor(q, s(1)), cor(q, s(-1))], BV, c); } }
        for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) { const s = [i, j, k]; poly([cor(0, s), cor(1, s), cor(2, s)], BV, c); }
        if (o.at || o.rot) X.pop(); return X;
      },
      // trụ tròn dọc trục y (ax = 'x' | 'z' để nằm ngang)
      cyl(r0, r1, h, o = {}) {
        const n = o.n || 18, b = min(o.b == null ? 0.02 : o.b, h * 0.4, min(r0, r1) * 0.6 || 0.02), q = o.ax === 'x' ? E(0, 0, -PI / 2) : o.ax === 'z' ? E(PI / 2, 0, 0) : o.rot ? E(...o.rot) : Q0; X.push(o.at || O3, q);
        const ring = (r, y, ny, u) => { const k = []; for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * PI, c = cos(a), s = sin(a), l = hypot(1, ny); k.push(vert([c * r, y, s * r], [c / l, ny / l, s / l], u || NO)); } return k; }, join = (a, c) => { for (let i = 0; i < n; i++) I.push(a[i], a[i + 1], c[i + 1], a[i], c[i + 1], c[i]); };
        const sl = (r0 - r1) / h, a = ring(r0, -h / 2 + b, sl), c = ring(r1, h / 2 - b, sl); join(a, c); join(ring(r0, -h / 2 + b, -1, BV), ring(max(0, r0 - b), -h / 2, -1, BV)); join(ring(r1, h / 2 - b, 1, BV), ring(max(0, r1 - b), h / 2, 1, BV));
        for (const [y, r, g] of [[-h / 2, r0 - b, -1], [h / 2, r1 - b, 1]]) if (!o.open && r > 0) { const m = vert([0, y, 0], [0, g, 0], [0, 0, r, -2]), k = []; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 * PI; k.push(vert([cos(t) * r, y, sin(t) * r], [0, g, 0], [1, 0, r, -2])); } for (let i = 0; i < n; i++) I.push(m, k[i], k[i + 1]); }
        X.pop(); return X;
      },
      // tấm cắt theo đường viền [[x, y], …] (hình sao quanh tâm), dày d theo z
      prism(P, d, o = {}) {
        const b = min(o.b == null ? 0.02 : o.b, d * 0.4), n = P.length, c = P.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]), sh = (p) => { const l = hypot(p[0] - c[0], p[1] - c[1]) || 1, k = max(0.3, 1 - b * 1.4 / l); return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]; }, C = [c[0], c[1], 0]; X.push(o.at || O3, o.rot ? E(...o.rot) : Q0);
        for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n], p1 = sh(p), q1 = sh(q); poly([[...p, -d / 2 + b], [...q, -d / 2 + b], [...q, d / 2 - b], [...p, d / 2 - b]], NO, C); for (const g of [-1, 1]) { poly([[...p, g * (d / 2 - b)], [...q, g * (d / 2 - b)], [...q1, g * d / 2], [...p1, g * d / 2]], BV, C); poly([[...c, g * d / 2], [...p1, g * d / 2], [...q1, g * d / 2]], NO, C); } }
        X.pop(); return X;
      },
      // vỏ cong: f(u, v) → điểm; dày th về phía trong. inn = một điểm nằm bên trong để biết mặt nào là mặt ngoài
      shell(f, [u0, u1, nu], [v0, v1, nv], th, inn) {
        const P = [], e = 1e-3, m0 = mat, d0 = decal; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = lerp(u0, u1, i / nu), v = lerp(v0, v1, j / nv), p = f(u, v), du = sub(f(u + e, v), f(u - e, v)), dv = sub(f(u, v + e), f(u, v - e)); let n = cross(du, dv); n = hypot(...n) < 1e-12 ? norm(sub(p, inn(p))) : norm(n); if (dot(n, sub(p, inn(p))) < 0) n = mulS(n, -1); P.push([p, n]); }
        const w = nu + 1, a = P.map(([p, n]) => vert(p, n, NO)); mat = M.frame; decal = 0; const c = P.map(([p, n]) => vert(sub(p, mulS(n, th)), mulS(n, -1), NO)); mat = m0; decal = d0;
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * w + i; I.push(a[k], a[k + 1], a[k + w + 1], a[k], a[k + w + 1], a[k + w], c[k], c[k + 1], c[k + w + 1], c[k], c[k + w + 1], c[k + w]); }
        const rim = (L) => { for (let i = 0; i + 1 < L.length; i++) { const [p, n] = P[L[i]], [q, m] = P[L[i + 1]], mid = P[(nv >> 1) * w + (nu >> 1)][0]; poly([p, q, sub(q, mulS(m, th)), sub(p, mulS(n, th))], BV, mid); } }; mat = M.frame; decal = 0; const r = (n, g) => Array.from({ length: n + 1 }, (_, i) => g(i)); rim(r(nu, (i) => i)); rim(r(nu, (i) => nv * w + i)); rim(r(nv, (j) => j * w)); rim(r(nv, (j) => j * w + nu)); mat = m0; decal = d0; return X;
      },
      ball(r, o = {}) { const nu = o.n || 16, nv = round(nu / 2), k = [], s = o.s || [1, 1, 1]; X.push(o.at || O3, o.rot ? E(...o.rot) : Q0); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = (i / nu) * 2 * PI, b = (j / nv) * PI, n = [cos(a) * sin(b), cos(b), sin(a) * sin(b)]; k.push(vert(n.map((v, q) => v * r * s[q]), norm(n.map((v, q) => v / s[q])), NO)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; I.push(k[q], k[q + 1], k[q + nu + 2], k[q], k[q + nu + 2], k[q + nu + 1]); } X.pop(); return X; },
    };
    return X;
  }

  // ===================== Khung xương người =====================
  // D: kích thước; P: góc từng khớp (x: gập trước sau, y: xoay ra ngoài, z: dang ra), bên phải tự đối xứng. Bàn chân luôn phẳng và chạm đất y = 0
  const Z3 = [0, 0, 0], DIM = { waist: 0.17, chest: 0.3, neck: 0.78, head: 0.1, sx: 0.78, sy: 0.56, sz: 0, up: 0.68, fore: 0.68, hx: 0.29, hy: -0.06, thigh: 0.92, shin: 0.98, ankle: 0.2 };
  function skel(D, P, root) {
    const B = { root }, g = (k) => P[k] || Z3, j = (k, par, off, a = g(k)) => (B[k] = on(B[par], tf(off, E(a[0], a[1], a[2]))));
    j('hip', 'root', O3); j('waist', 'hip', [0, D.waist, 0]); j('chest', 'waist', [0, D.chest, 0]); j('neck', 'chest', [0, D.neck, 0]); j('head', 'neck', [0, D.head, 0]);
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      const m = (n) => { const a = P[n + k] || P[n] || Z3; return [a[0], a[1] * s, a[2] * s]; };
      j('arm' + k, 'chest', [D.sx * s, D.sy, D.sz], m('arm')); j('fore' + k, 'arm' + k, [0, -D.up, 0], m('fore')); j('hand' + k, 'fore' + k, [0, -D.fore, 0], m('hand'));
      j('thigh' + k, 'hip', [D.hx * s, D.hy, 0], m('thigh')); j('shin' + k, 'thigh' + k, [0, -D.thigh, 0], m('shin'));
      const f = m('foot'), kn = B['shin' + k]; B['foot' + k] = { p: at(kn, [0, -D.shin, 0]), q: P.free ? qmul(kn.q, E(...f)) : qmul(root.q, E(...f)), s: root.s };
    }
    if (!P.free) { const dy = root.p[1] - min(B.footL.p[1], B.footR.p[1]) + D.ankle * root.s; for (const k in B) if (k !== 'root') B[k].p = [B[k].p[0], B[k].p[1] + dy, B[k].p[2]]; }
    return B;
  }
  const BONES = ['hip', 'waist', 'chest', 'neck', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
  // tư thế trượt dần sang tư thế mới; góc nào thiếu coi như 0
  function poser(P0) {
    const cur = {}, KEY = [...BONES, 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot'], full = (P) => { const o = {}; for (const b of BONES) { const g = b.replace(/[LR]$/, ''); o[b] = P[b] || P[g] || Z3; } return o; }; Object.assign(cur, JSON.parse(JSON.stringify(full(P0))));
    return { cur, to(P, k) { const t = full(P); for (const b of BONES) for (let i = 0; i < 3; i++) cur[b][i] += (t[b][i] - cur[b][i]) * k; return cur; }, KEY };
  }

  // ghi phép đặt t của khối i vào bảng xương; piv = điểm gốc của khối trong toạ độ dựng hình. t = null → ẩn
  const setRow = (rows) => (i, t, piv = O3) => { const o = i * 12; if (!t || t.s < 0.004) { rows.fill(0, o, o + 12); return; } const [x, y, z, w] = t.q, s = t.s, r = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; for (let a = 0; a < 3; a++) { const q = r[a * 3] * s, u = r[a * 3 + 1] * s, h = r[a * 3 + 2] * s; rows[o + a * 4] = q; rows[o + a * 4 + 1] = u; rows[o + a * 4 + 2] = h; rows[o + a * 4 + 3] = t.p[a] - q * piv[0] - u * piv[1] - h * piv[2]; } };

  // ===================== Chương trình vẽ =====================
  const NB = 72;
  const VS = `in vec3 aP;in vec3 aN;in vec4 aG;in vec3 aA;uniform vec4 uB[${NB * 3}];uniform mat4 uVP,uLV;uniform float uMir;out vec3 vW,vN,vR,vS;out vec4 vU;flat out vec3 vD;
    void main(){ int b=int(aA.x+.5)*3; vec4 p=vec4(aP,1.),a=uB[b],c=uB[b+1],d=uB[b+2]; vW=vec3(dot(a,p),dot(c,p),dot(d,p)); vN=vec3(dot(a.xyz,aN),dot(c.xyz,aN),dot(d.xyz,aN)); vR=aP; vU=aG; vD=aA; vS=(uLV*vec4(vW+normalize(vN+1e-6)*.02,1.)).xyz*.5+.5; vec3 q=vW; q.y*=uMir; gl_Position=dot(vN,vN)<1e-9?vec4(2.,2.,2.,1.):uVP*vec4(q,1.); }`;
  const FSH = (env, decal) => HASH + `precision highp sampler2DShadow;in vec3 vW,vN,vR,vS;in vec4 vU;flat in vec3 vD;uniform vec3 uCam,uL,uLc,uA1,uA2,uFog,uPal[12],uPc[3],uHiC,uRim;uniform vec4 uPt[3],uHi[4],uLt;uniform float uFogK,uMir,uT,uRun,uShK,uLine;uniform vec3 uScC;uniform vec2 uScan;uniform float uLdr;uniform sampler2DShadow uSh;out vec4 o;
    ${env}
    void decal(int k,vec3 p,inout vec3 b,inout float gl,inout float me,inout vec3 em){ ${decal || ''} }
    const vec2 MT[12]=vec2[12](vec2(.62,0.),vec2(.55,0.),vec2(.55,0.),vec2(.42,.80),vec2(.80,1.),vec2(0.),vec2(0.),vec2(1.,0.),vec2(.10,0.),vec2(.60,.45),vec2(0.),vec2(0.));
    void main(){ int m=int(vD.y+.5); vec3 cam=vec3(uCam.x,uCam.y*uMir,uCam.z),N=normalize(vN),V=normalize(cam-vW),b=uPal[m],em=vec3(0.); float gl=MT[m].x,me=MT[m].y,ln=0.;
      if(uMir<0.&&vW.y<.0) discard;
      if(vD.z>.5) decal(int(vD.z+.5),vR,b,gl,me,em);
      else if(vU.w>0.){ vec2 h=vU.zw,e=(1.-abs(vU.xy))*h; float d=min(e.x,e.y),px=max(fwidth(vU.x*h.x),fwidth(vU.y*h.y))+1e-5,big=smoothstep(.05,.11,min(h.x,h.y)),id=h1(vD.x*3.7+floor(h.x*99.+.5)*1.31+floor(h.y*99.+.5)*2.17+vD.y*9.),in_=.024+.022*id,fd=smoothstep(.022,.006,px);
        ln=smoothstep(.0055+px,.0015,abs(d-in_)); float my=abs(vU.y*h.y-(id-.5)*h.y); ln=max(ln,smoothstep(.005+px,.001,my)*step(.42,id)*step(in_,d)); float mx=abs(vU.x*h.x-(fract(id*7.)-.5)*h.x); ln=max(ln,smoothstep(.005+px,.001,mx)*step(id,.35)*step(in_,d)*step(.16,h.x)); vec2 c=abs(vU.xy)*h-(h-vec2(in_+.026)); float rv=smoothstep(.009+px,.004,length(c)); ln=max(ln,rv*.7)*big*fd;
        if(m==3&&id>.45) b*=1.-.42*big*smoothstep(.013,.005,px)*smoothstep(-.3,.3,sin(vU.y*h.y*150.)); b*=.95+.10*id; b*=1.-.62*ln; gl*=1.-.7*ln; }
      else if(vU.w<-1.5){ float r=vU.x*vU.z,px=fwidth(r)+1e-5; ln=max(smoothstep(.006+px,.002,abs(vU.x-.62)*vU.z),smoothstep(.006+px,.002,abs(vU.x-.30)*vU.z)); b*=1.-.6*ln; }
      else if(vU.w<-.5){ b=b*1.22+.012; gl=min(1.,gl+.15); }
      float nv=max(dot(N,V),0.),F=.04+.96*pow(1.-nv,5.); vec3 k;
      if(m==5) k=b*uLt.x*2.6*(.55+.75*nv); else if(m==6) k=b*(.10+uLt.y*2.2); else if(m==10) k=b*(.06+uLt.z*3.4); else if(m==11) k=b*(.22+uLt.w*2.8);
      else { float nl=dot(N,uL),s=1.; if(uShK>0.&&vS.x>0.&&vS.x<1.&&vS.y>0.&&vS.y<1.){ s=0.; for(int i=0;i<4;i++) s+=texture(uSh,vec3(vS.xy+(vec2(i&1,i>>1)-.5)*.0016,vS.z-.0022)); s=mix(1.,s*.25,uShK); } nl=max(nl,0.)*s;
        vec3 H=normalize(V+uL),r=reflect(-V,N),am=mix(uA2,uA1,N.y*.5+.5)*mix(.62,1.,smoothstep(-.1,1.3,vW.y)),df=am+uLc*nl; float pw=mix(6.,140.,gl*gl); vec3 sp=uLc*pow(max(dot(N,H),0.),pw)*nl*gl*(.5+gl*2.2);
        for(int i=0;i<3;i++){ vec3 l=uPt[i].xyz-vW; float q=dot(l,l),a=uPt[i].w/(1.+q*1.4); l*=inversesqrt(q+1e-4); df+=uPc[i]*a*max(dot(N,l),0.); sp+=uPc[i]*a*pow(max(dot(N,normalize(V+l)),0.),pw)*gl; }
        sp*=mix(vec3(1.),b*1.6,me); vec3 en=env(r); k=b*(1.-me*.86)*df+sp+en*mix(vec3(F*gl*gl*1.3+.02*gl),b*(.30+.75*gl)+F*.3,me); k+=uRim*pow(1.-nv,3.)*(.25+.75*max(N.y,0.))*(1.-me*.4); }
      k+=em+uScC*uScan.y*(exp(-pow((vW.y-uScan.x)*16.,2.))*1.5+.10*step(vW.y,uScan.x)*(.35+ln)); for(int i=0;i<4;i++) if(abs(vD.x-uHi[i].x)<.5) k+=uHiC*uHi[i].y*(.22+1.5*pow(1.-nv,2.)+.6*ln);
      if(uLine>.5){ float g=vU.w>0.?ln*.8:vU.w<-.5&&vU.w>-1.5?1.:.0; k=mix(k,uFog*1.3+uRim*(.05+g*.9+pow(1.-nv,2.5)*.6),.86); }
      if(uMir<0.) k*=exp(-vW.y*.18); k=mix(k,uFog,1.-exp(-max(0.,distance(vW,cam)-6.)*uFogK)); if(uLdr>.5) k=sqrt(clamp((k*(2.51*k+.03))/(k*(2.43*k+.59)+.14),0.,1.)); o=vec4(k,1.); }`;
  const SHV = `in vec3 aP;in vec3 aA;uniform vec4 uB[${NB * 3}];uniform mat4 uLV;void main(){ int b=int(aA.x+.5)*3; vec4 p=vec4(aP,1.); gl_Position=uLV*vec4(dot(uB[b],p),dot(uB[b+1],p),dot(uB[b+2],p),1.); }`;
  // vệt sáng (0), quầng (1), khói (2), vòng sóng (3), mảnh giấy (4): cùng một đợt vẽ, màu nhân sẵn độ phủ
  const FXV = 'in vec3 aP;in vec3 aN;in vec4 aG;uniform mat4 uVP;out vec3 vC;out vec4 vU;void main(){vC=aN;vU=aG;gl_Position=uVP*vec4(aP,1.);}';
  const FXF = HASH + `in vec3 vC;in vec4 vU;out vec4 o;float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
    void main(){ int t=int(vU.z+.5); if(t==0){ float x=1.-abs(vU.x); o=vec4(vC*x*x*vU.y,0.); } else if(t==1){ float r=dot(vU.xy,vU.xy); o=vec4(vC*(exp(-r*5.)-.0067)*step(r,1.),0.); }
      else if(t==2){ float r=length(vU.xy),a=smoothstep(1.,.1,r+.55*(n(vU.xy*2.3+vU.w*37.)-.5)); a*=a*fract(vU.w); o=vec4(vC*a,a); } else if(t==3){ float r=length(vU.xy),x=(r-.86)*9.; o=vec4(vC*exp(-x*x)*step(r,1.),0.); } else o=vec4(vC,1.); }`;

  // ===================== Sân khấu: khung hình HDR khử răng cưa, bóng đổ, loá sáng, hạt =====================
  function stage(S, { env, envR, decal, shadow = 1024 }) {
    const { gl, prog, uni, drawQuad } = S, P = prog(VS, FSH(env, decal)), PS = prog(SHV, 'void main(){}'), PF = prog(FXV, FXF), hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); gl.getExtension('OES_texture_float_linear');
    const BL = prog(FS_QUAD, 'in vec2 v;uniform sampler2D uX;uniform vec2 uD;uniform float uCut;out vec4 o;vec3 g(vec2 p){vec3 c=min(texture(uX,p).rgb,vec3(6.));float m=max(c.r,max(c.g,c.b));return uCut>0.?c*smoothstep(uCut,uCut+.9,m):c;}void main(){vec3 k=g(v)*.2;for(int i=1;i<5;i++){float f=float(i),w=.2*exp(-f*f*.14);k+=(g(v+uD*f)+g(v-uD*f))*w;}o=vec4(k*.62,1.);}');
    const FIN = prog(FS_QUAD, HASH + `in vec2 v;uniform sampler2D uX,uB,uB2;uniform float uK,uBad,uVig,uGl,uT,uExp;uniform vec2 uC;out vec4 o;
      void main(){ vec2 p=v; float gs=0.; if(uGl>.01){ float r=floor(v.y*46.); gs=(h2(vec2(r,floor(uT*24.)))-.5)*step(.82,h2(vec2(floor(uT*17.),r*.37)))*uGl; p.x+=gs*.05; } vec3 k=texture(uX,p).rgb; if(uGl>.01){ k.r=mix(k.r,texture(uX,p+vec2(.004*uGl,0.)).r,.8); k.b=mix(k.b,texture(uX,p-vec2(.004*uGl,0.)).b,.8); }
        k+=(texture(uB,p).rgb*.85+texture(uB2,p).rgb*1.15)*uK; k*=uExp; vec2 c=v-uC; k*=1.-min(.8,dot(c,c)*uVig); k=sqrt(clamp((k*(2.51*k+.03))/(k*(2.43*k+.59)+.14),0.,1.)); k=mix(k,vec3(dot(k,vec3(.3,.59,.11)))*vec3(1.25,.45,.42)+k*.25*vec3(1.,.3,.3),uBad); k+=(h2(v*vec2(917.,731.))-.5)/255.; o=vec4(k,1.); }`);
    let F = null, X, B, B2, D1, D2, SH = null;
    if (shadow) { SH = { f: gl.createFramebuffer(), t: gl.createTexture(), n: shadow }; gl.bindTexture(gl.TEXTURE_2D, SH.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, shadow, shadow, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, SH.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, SH.t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    const I4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); let LV = I4, cam = null, L = {};
    const model = (m) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.V), gl.STATIC_DRAW); [[3, 0], [3, 3], [4, 6], [3, 10]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 52, o * 4); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.I), gl.STATIC_DRAW); gl.bindVertexArray(null); const rows = new Float32Array(NB * 12); rows.n = 4;
      return { v, n: m.I.length, rows, tris: m.I.length / 3, T: [],
        set: setRow(rows) };
    };
    // máy quay: nhìn từ eye tới tgt; tâm nhìn dời tới (ox, oy) trên màn hình (−1..1)
    const camera = ({ eye, tgt, f = 2.4, ox = 0, oy = 0, roll = 0, near = 0.15, far = 400 }) => {
      const z = norm(sub(eye, tgt)), x0 = norm(cross([0, 1, 0], z)), y0 = cross(z, x0), c = cos(roll), s = sin(roll), x = add(mulS(x0, c), mulS(y0, s)), y = sub(mulS(y0, c), mulS(x0, s)), a = S.w / S.h, V = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1], Pm = [f / a, 0, 0, 0, 0, f, 0, 0, -ox, -oy, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0], VP = new Float32Array(16);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let q = 0; for (let k = 0; k < 4; k++) q += Pm[k * 4 + j] * V[i * 4 + k]; VP[i * 4 + j] = q; }
      cam = { VP, eye, x, y, z, f, a, ox, oy, proj(p) { const q = [0, 1, 3].map((j) => VP[j] * p[0] + VP[4 + j] * p[1] + VP[8 + j] * p[2] + VP[12 + j]); return [q[0] / q[2] * 0.5 + 0.5, 0.5 - q[1] / q[2] * 0.5, q[2]]; }, ray(mx, my) { const u = (mx * 2 - 1 - ox) * a / f, v = (1 - my * 2 - oy) / f; return norm(x.map((k, i) => k * u + y[i] * v - z[i])); } }; return cam;
    };
    const camU = () => ({ uCam: cam.eye, uX: cam.x, uY: cam.y, uZ: cam.z, uLens: [cam.a / cam.f, 1 / cam.f, cam.ox, cam.oy] });
    const vp = (p) => { gl.useProgram(p.p); if (p.u.uVP) gl.uniformMatrix4fv(p.u.uVP, false, cam.VP); if (p.u.uLV) gl.uniformMatrix4fv(p.u.uLV, false, LV); };
    let MH = null; const mh = () => MH || (MH = K0.moHinh({ S, env, envR, SH, vp, cam: () => cam, L: () => L })), may = (a) => mh().may(a); // mô hình thật: dựng bộ vẽ khi cần tới
    const draw = (mo, o) => {
      if (mo.goi) return mh().ve(mo, o); const { pal, mir = 1, hi = [], hiC = [1, 1, 1], light = [1, 1, 0, 1], line = 0 } = o;
      const H = new Float32Array(16).fill(-9); H.n = 4; hi.slice(0, 4).forEach(([i, k], j) => { H[j * 4] = i; H[j * 4 + 1] = k; }); const p3 = new Float32Array(12), pc = new Float32Array(9); p3.n = 4; pc.n = 3; (L.pts || []).slice(0, 3).forEach((q, i) => { p3.set([...q.p, q.k], i * 4); pc.set(q.c, i * 3); });
      uni(P, { uB: mo.rows, uMir: mir, uCam: cam.eye, uL: L.dir, uLc: L.col, uA1: L.up, uA2: L.down, uFog: L.fog, uFogK: L.fogK, uRim: L.rim || [0, 0, 0], uPal: pal, uPt: p3, uPc: pc, uHi: H, uHiC: hiC, uScC: L.scanC || [0, 0, 0], uScan: L.scan || [0, 0], uLdr: L.ldr || 0, uLt: light, uT: S.t, uRun: L.run || 0, uShK: SH && mir > 0 ? (L.sh == null ? 0.85 : L.sh) : 0, uLine: line, ...(L.u || {}), ...(SH ? { uSh: { tex: SH.t, i: 6 } } : {}) }); vp(P); gl.bindVertexArray(mo.v); gl.drawElements(gl.TRIANGLES, mo.n, gl.UNSIGNED_INT, 0);
    };
    const shadowPass = (list, c, r) => {
      if (!SH) return; const z = norm(L.dir), x = norm(cross([0, 1, 0], z)), y = cross(z, x), k = 1 / r, kz = -1 / (r * 2.2); LV = new Float32Array([x[0] * k, y[0] * k, z[0] * kz, 0, x[1] * k, y[1] * k, z[1] * kz, 0, x[2] * k, y[2] * k, z[2] * kz, 0, -dot(x, c) * k, -dot(y, c) * k, -dot(z, c) * kz, 1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, SH.f); gl.viewport(0, 0, SH.n, SH.n); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); for (const mo of list) { if (mo.goi) { mh().bong(mo); continue; } uni(PS, { uB: mo.rows }); vp(PS); gl.bindVertexArray(mo.v); gl.drawElements(gl.TRIANGLES, mo.n, gl.UNSIGNED_INT, 0); } gl.disable(gl.POLYGON_OFFSET_FILL);
    };

    // ---------- hạt và vệt sáng ----------
    const fxV = gl.createVertexArray(), fxB = gl.createBuffer(); let Fv = []; gl.bindVertexArray(fxV); gl.bindBuffer(gl.ARRAY_BUFFER, fxB); [[0, 3, 0], [1, 3, 3], [2, 4, 6]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, o * 4); }); gl.bindVertexArray(null);
    const quad = (a, b, c, d) => Fv.push(...a, ...b, ...c, ...a, ...c, ...d);
    const fx = {
      line(p, q, w0, w1, c, k0 = 1, k1 = k0) { const d = sub(q, p), m = sub(cam.eye, p), s = norm(cross(d, m)), v = (a, w, g, k) => [a[0] + s[0] * w * g, a[1] + s[1] * w * g, a[2] + s[2] * w * g, c[0], c[1], c[2], g, k, 0, 0]; quad(v(p, w0, -1, k0), v(p, w0, 1, k0), v(q, w1, 1, k1), v(q, w1, -1, k1)); },
      spot(p, r, c, k = 1, type = 1, w = 0) { const v = (a, b) => [p[0] + (cam.x[0] * a + cam.y[0] * b) * r, p[1] + (cam.x[1] * a + cam.y[1] * b) * r, p[2] + (cam.x[2] * a + cam.y[2] * b) * r, c[0] * k, c[1] * k, c[2] * k, a, b, type, w]; quad(v(-1, -1), v(1, -1), v(1, 1), v(-1, 1)); },
      jet(p, d, l, w, k = 1, c = [.35, .62, 1]) { const f = .8 + .2 * R(); fx.line(p, add(p, mulS(d, l * f)), w, w * .15, c, 2.4 * k, 0); fx.line(p, add(p, mulS(d, l * .5 * f)), w * .5, .01, mixV(c, [1, 1, 1], .75), 4 * k, 0); fx.spot(p, w * 3, c, .8 * k); },
      // hình phẳng trên mặt có hai trục u, v (vòng sóng trên đất, quầng sáng)
      flat(p, u, v, c, k = 1, type = 1) { const g = (a, b) => [p[0] + u[0] * a + v[0] * b, p[1] + u[1] * a + v[1] * b, p[2] + u[2] * a + v[2] * b, c[0] * k, c[1] * k, c[2] * k, a, b, type, 0]; quad(g(-1, -1), g(1, -1), g(1, 1), g(-1, 1)); },
      ring(p, r, c, k = 1, n = 40, w = 0.012, u = [1, 0, 0], v = [0, 0, 1], a0 = 0, a1 = 2 * PI) { for (let i = 0; i < n; i++) { const g = (j) => { const a = a0 + (a1 - a0) * j / n; return add(p, add(mulS(u, cos(a) * r), mulS(v, sin(a) * r))); }; fx.line(g(i), g(i + 1), w, w, c, k); } },
    };
    const sp = [], sm = [], cf = [];
    const spark = (p, d, n, v = 3, c = [1, 0.72, 0.32], life = 0.7) => { for (let i = 0; i < n && sp.length < 420; i++) { const e = [d[0] + (R() - 0.5) * 1.5, d[1] + (R() - 0.5) * 1.5, d[2] + (R() - 0.5) * 1.5], k = v * (0.35 + R() * 0.9); sp.push({ p: [...p], v: mulS(e, k), t: 0, l: life * (0.4 + R()), c }); } };
    const smoke = (p, v, c, r = 0.2, a = 0.35, life = 1.8) => { if (sm.length < 90) sm.push({ p: [...p], v: [...v], c, r, a, t: 0, l: life * (0.7 + R() * 0.6), s: floor(R() * 90) }); };
    const paper = (p, n, cs) => { for (let i = 0; i < n && cf.length < 220; i++) cf.push({ p: add(p, [(R() - 0.5) * 2.4, R() * 0.6, (R() - 0.5) * 1.2]), v: [(R() - 0.5) * 3.4, 2 + R() * 3, (R() - 0.5) * 3], c: cs[floor(R() * cs.length)], t: 0, a: R() * 6, w: 3 + R() * 7 }); };
    const step = (dt, wind = O3) => {
      for (const s of sp) { s.t += dt; s.v[1] -= 9 * dt; s.p = add(s.p, mulS(s.v, dt)); if (s.p[1] < 0.01 && s.v[1] < 0) { s.p[1] = 0.01; s.v[1] *= -0.35; s.v[0] *= 0.6; s.v[2] *= 0.6; } } for (let i = sp.length; i--;) if (sp[i].t > sp[i].l) sp.splice(i, 1);
      for (const s of sm) { s.t += dt; s.p = add(s.p, mulS(add(s.v, wind), dt)); s.v = mulS(s.v, exp(-dt * 0.9)); } for (let i = sm.length; i--;) if (sm[i].t > sm[i].l) sm.splice(i, 1);
      for (const s of cf) { s.t += dt; s.v[1] -= 4.2 * dt; s.v = mulS(s.v, exp(-dt * 1.1)); s.p = add(s.p, mulS(add(s.v, wind), dt)); } for (let i = cf.length; i--;) if (cf[i].t > 4.5 || cf[i].p[1] < 0) cf.splice(i, 1);
    };
    const parts = () => {
      for (const s of sm) { const k = s.t / s.l; fx.spot(s.p, s.r * (1 + k * 3.2), s.c, 1, 2, s.s + min(0.98, s.a * min(1, k * 8) * (1 - k))); }
      for (const s of sp) { const k = 1 - s.t / s.l; fx.line(s.p, sub(s.p, mulS(s.v, 0.045)), 0.011, 0.003, s.c, 3.2 * k, 0); }
      for (const s of cf) { const a = s.a + s.t * s.w, u = mulS([cos(a), sin(a * 0.7), sin(a)], 0.035), v = mulS([-sin(a * 0.6), cos(a * 0.9), 0.4], 0.055); fx.flat(s.p, u, v, s.c, 0.9, 4); }
    };
    const flush = (depth = true) => { if (!Fv.length) return; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (depth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.bindVertexArray(fxV); gl.bindBuffer(gl.ARRAY_BUFFER, fxB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Fv), gl.DYNAMIC_DRAW); vp(PF); gl.drawArrays(gl.TRIANGLES, 0, Fv.length / 10); gl.depthMask(true); gl.disable(gl.BLEND); Fv = []; };

    const tgt = (w, h) => (hdr ? S.ftex(w, h, 'rgba', gl.LINEAR) : S.tex(w, h, gl.LINEAR)), free = () => { [X, B, B2, D1, D2].forEach((t) => t && t.free()); if (F) { gl.deleteFramebuffer(F.f); gl.deleteRenderbuffer(F.c); gl.deleteRenderbuffer(F.d); } F = null; };
    const resize = () => {
      free(); X = tgt(S.w, S.h); const q = (k) => tgt(max(4, S.w >> k), max(4, S.h >> k)); B = q(2); D1 = q(2); B2 = q(4); D2 = q(4); const n = min(4, gl.getParameter(gl.MAX_SAMPLES)); F = { f: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, F.f);
      gl.bindRenderbuffer(gl.RENDERBUFFER, F.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, hdr ? gl.RGBA16F : gl.RGBA8, S.w, S.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, F.c); gl.bindRenderbuffer(gl.RENDERBUFFER, F.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, S.w, S.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, F.d);
    };
    const begin = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, F.f); gl.viewport(0, 0, S.w, S.h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); };
    const end = ({ bloom = 1, cut = 0.75, bad = 0, vig = 0.5, glitch = 0, exp: ex = 1 }) => {
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, X.f); gl.blitFramebuffer(0, 0, S.w, S.h, 0, 0, S.w, S.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      if (bloom) for (const [to, from, d, c] of [[D1, X, [1.4 / B.w, 0], cut], [B, D1, [0, 1.4 / B.h], 0], [D2, B, [1.5 / B2.w, 0], 0], [B2, D2, [0, 1.5 / B2.h], 0]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); uni(BL, { uX: { tex: from.t, i: 0 }, uD: d, uCut: c }); drawQuad(BL); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); uni(FIN, { uX: { tex: X.t, i: 0 }, uB: { tex: B.t, i: 1 }, uB2: { tex: B2.t, i: 2 }, uK: bloom, uBad: bad, uVig: vig, uC: [(cam.ox + 1) / 2, (cam.oy + 1) / 2], uGl: glitch, uT: S.t, uExp: ex }); drawQuad(FIN); gl.activeTexture(gl.TEXTURE0);
    };
    return { P, model, may, get bong() { return SH && SH.t; }, camera, camU, vp, draw, shadowPass, fx, spark, smoke, paper, step, parts, flush, resize, begin, end, rebind() { gl.bindFramebuffer(gl.FRAMEBUFFER, F.f); gl.viewport(0, 0, S.w, S.h); }, free() { free(); if (MH) MH.free(); }, light(l) { L = l; }, get cam() { return cam; }, set cam(v) { cam = v; }, get L() { return L; }, sparks: sp };
  }
  // máy quay theo chỗ trống của giao diện: chủ thể cao h nằm đúng điểm neo, cỡ theo neo. o: h, yaw, el, tgt, f, shake, roll
  const follow = (S) => { let c = null; return (dt, o) => { const a = S.anchor || { x: 0.5, y: 0.5, s: 0.6 }, f = o.f || 2.4, g = { ox: a.x * 2 - 1, oy: 1 - a.y * 2, d: (o.h * f) / (2 * max(0.2, a.s)) * (o.zoom || 1), yaw: o.yaw, el: o.el, x: o.tgt[0], y: o.tgt[1], z: o.tgt[2], f }; if (!c) c = { ...g }; const e = dt ? 1 - exp(-dt * (o.k || 2.2)) : S.o.move === false ? 1 : 0; for (const k in g) c[k] += (g[k] - c[k]) * e; const j = o.shake || 0, r = () => (R() - 0.5) * j, tgt = [c.x + r(), c.y + r(), c.z]; return { tgt, eye: [tgt[0] + c.d * sin(c.yaw) * cos(c.el), max(0.12, tgt[1] + c.d * sin(c.el)), tgt[2] + c.d * cos(c.yaw) * cos(c.el)], f: c.f, ox: c.ox, oy: c.oy, roll: o.roll || 0 }; }; };
  // tia nhìn của từng điểm ảnh, dùng trong các chương trình vẽ nền
  const RAY = 'in vec2 v;uniform vec3 uCam,uX,uY,uZ;uniform vec4 uLens;vec3 ray(){vec2 n=(v*2.-1.-uLens.zw)*uLens.xy;return normalize(uX*n.x+uY*n.y-uZ);}\n';
  const NOISE = 'float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}\nfloat fbm(vec2 p){return nz(p)*.5+nz(p*2.1+7.)*.3+nz(p*4.4+3.)*.2;}\n';
  // bảng màu 12 chất liệu từ ít màu
  const paint = ({ main, sub, acc, eye, frame = '#23262d', steel = '#8b929e', trim = '#e8b13a', glass = '#0b0f16', tail = '#ff2a2a', thr = '#6fc8ff', head = '#fff2d8' }) => { const a = new Float32Array(36); a.n = 3; const lin = (h) => rgb(h).map((v) => v ** 2.0); [main, sub, acc, frame, steel, eye, tail, glass, '#121316', trim, thr, head].forEach((h, i) => a.set(lin(h), i * 3)); return a; };
  const lin = (h) => rgb(h).map((v) => v ** 2.0);
  const K0 = { add, sub, mulS, cross, dot, norm, lerp, mixV, ss, qmul, qrot, E, qinv, slerp, qlook, tf, at, on, mixT, curve, Q0, O3, M, mesh, skel, poser, DIM, BONES, NB, stage, paint, lin, follow, RAY, NOISE, setRow }; return K0;
})();
