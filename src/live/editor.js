'use strict';
// Bộ chỉnh mô hình cho nền Ma trận 3D: xoay, phóng to, dời, cắt bằng khung hộp, bỏ mảnh vụn.
// CGEdit.open({ raw, name, ed, color, onDone(ed), onCancel }) — raw lấy từ CGLive.makeRaw / parseModel(...).raw
window.CGEdit = (() => {
  const L = window.CGLive, { min, max, abs, hypot, sin, cos, PI, round } = Math;
  const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1], fresh = () => ({ R: ID.slice(), crop: null, big: false, zoom: 1, pan: [0, 0] });
  // ma trận 3×3 theo hàng
  const mul = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]); return o; };
  const app = (m, v) => [0, 1, 2].map((i) => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]), tr = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  const rx = (a) => [1, 0, 0, 0, cos(a), -sin(a), 0, sin(a), cos(a)], ry = (a) => [cos(a), 0, sin(a), 0, 1, 0, -sin(a), 0, cos(a)], rz = (a) => [cos(a), -sin(a), 0, sin(a), cos(a), 0, 0, 0, 1];
  const tidy = (m) => { const n = (v) => { const l = hypot(...v) || 1; return v.map((x) => x / l); }, a = n(m.slice(0, 3)); let b = m.slice(3, 6); const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = n(b.map((x, i) => x - a[i] * d)); return [...a, ...b, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  function open({ raw, name, ed: ed0, color = '#2cf07a', onDone, onCancel }) {
    const ed = { ...fresh(), ...(ed0 ? JSON.parse(JSON.stringify(ed0)) : {}) }, G = raw.view || (raw.view = L.simplify(raw.P, raw.I, 150)), V = G.pos.length / 3;
    let mode = 'turn', cam = [0.62, 0.32], czoom = 0.58, dead = false, dirty = true, piv = [0, 0, 0], fit = 1, kept = V;
    // ----- khung
    const bg = el('div', 'modal-bg ed-bg'), box = el('div', 'modal ed'), view = el('div', 'ed-view'), side = el('div', 'ed-side'), cv = el('canvas'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), hint = el('div', 'ed-hint');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Chỉnh mô hình'); view.append(cv, svg, hint); box.append(view, side); bg.append(box); document.body.append(bg);
    const back = document.activeElement;
    const btn = (t, f, cls = 'k-btn', title) => { const b = el('button', cls, t); b.type = 'button'; if (title) b.title = title; b.onclick = f; return b; }, sec = (t, ...k) => { const d = el('div', 'ed-sec'); if (t) d.append(el('div', 'ed-t', t)); d.append(...k); return d; }, line = (...k) => { const d = el('div', 'ed-ln'); d.append(...k); return d; };
    const seg = el('div', 'seg'), sT = btn('Xoay và phóng', () => setMode('turn'), ''), sC = btn('Cắt phần thừa', () => setMode('cut'), ''); seg.append(sT, sC);
    const zr = el('input'); Object.assign(zr, { type: 'range', min: 0.4, max: 3, step: 0.01 }); zr.setAttribute('aria-label', 'Phóng to'); zr.oninput = () => { ed.zoom = +zr.value; look(); }; const zv = el('span', 'muted');
    const q90 = (m) => () => { ed.R = tidy(mul(m, ed.R)); refit(); };
    const pTurn = el('div'); pTurn.append(
      sec('Xoay nhanh 90°', line(btn('Ngửa lên', q90(rx(-PI / 2))), btn('Cúi xuống', q90(rx(PI / 2)))), line(btn('Quay trái', q90(ry(-PI / 2))), btn('Quay phải', q90(ry(PI / 2)))), line(btn('Lăn trái', q90(rz(PI / 2))), btn('Lăn phải', q90(rz(-PI / 2))))),
      sec('Chỉnh nghiêng', line(btn('↺ 5°', () => { ed.R = tidy(mul(rz(PI / 36), ed.R)); refit(); }), btn('↻ 5°', () => { ed.R = tidy(mul(rz(-PI / 36), ed.R)); refit(); }))),
      sec('Phóng to', line(zr, zv), line(btn('Vừa khung', () => { ed.zoom = 1; ed.pan = [0, 0]; refit(); }))));
    const pCut = el('div'); pCut.append(
      sec('Nhìn từ', line(btn('Trước', () => { cam = [0, 0]; look(); }), btn('Bên', () => { cam = [PI / 2, 0]; look(); }), btn('Trên', () => { cam = [0, PI / 2]; look(); }), btn('Chéo', () => { cam = [0.62, 0.32]; look(); }))),
      sec('Khung cắt', line(btn('Đặt lại khung', () => { ed.crop = null; boxOf(); refit(); }, 'k-btn', 'Khung ôm trọn mô hình, thẳng theo hướng đang xoay'))));
    const bigL = el('label', 'ed-chk'), big = el('input'); big.type = 'checkbox'; big.checked = ed.big; big.onchange = () => { ed.big = big.checked; refit(); }; bigL.append(big, el('span', '', 'Chỉ giữ khối lớn nhất')); const info = el('p', 'ed-info');
    const ok = btn('Dùng mô hình này', () => { ok.disabled = true; info.textContent = 'Đang dựng…'; setTimeout(() => { try { const c = ed.crop, e = { ...ed, crop: c && !full(c) ? c : null }; onDone(e); close(); } catch (x) { ok.disabled = false; info.textContent = x.message; } }, 30); }, 'btn primary');
    const foot = el('div', 'ed-foot'); foot.append(btn('Hủy', () => cancel(), 'btn'), ok);
    side.append(el('h2', '', 'Chỉnh mô hình'), el('div', 'ed-name', name || ''), seg, pTurn, pCut, sec('', bigL, el('p', 'ed-sub', 'Bỏ mảnh vụn và những thứ không dính vào phần chính. Nên cắt ghế, tường trước.')), info, line(btn('Về như ban đầu', () => { Object.assign(ed, fresh()); big.checked = false; boxOf(); refit(); })), foot);

    // ----- WebGL: vẽ mô hình, phần ngoài khung cắt mờ đỏ
    const gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }), cloud = !G.idx.length;
    const sh = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\nprecision highp float;\n' + s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); return h; };
    const P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, `in vec3 aP;in vec3 aN;in float aK;uniform mat3 uM,uA;uniform vec3 uPiv;uniform vec2 uOff;uniform float uS,uAsp,uPt;out vec3 vN,vB;out float vK,vZ;void main(){vB=aP*uA;vK=aK;vec3 p=(aP-uPiv)*uM;vN=aN*uM;vZ=p.z;float d=4.6-p.z;gl_Position=vec4((p.xy*uS*4.6/d+uOff)*vec2(1./uAsp,1.),-p.z/6.,1.);gl_PointSize=uPt*4.6/d;}`));
    gl.attachShader(P, sh(gl.FRAGMENT_SHADER, `in vec3 vN,vB;in float vK,vZ;uniform vec3 uLo,uHi,uC;uniform float uCut,uCloud;out vec4 o;void main(){if(uCloud>.5&&length(gl_PointCoord-.5)>.5)discard;bool off=any(lessThan(vB,uLo-1e-4))||any(greaterThan(vB,uHi+1e-4))||vK<.5;if(off&&uCut<.5)discard;vec3 n=normalize(vN+1e-5);if(!gl_FrontFacing&&uCloud<.5)n=-n;float l=uCloud>.5?.45+.4*smoothstep(-1.,1.,vZ):.16+.8*max(dot(n,normalize(vec3(-.45,.6,.65))),0.)+.25*pow(1.-abs(n.z),2.);vec3 c=mix(uC,vec3(1.),.35)*l;if(off){if(mod(gl_FragCoord.x+gl_FragCoord.y,3.)<1.)discard;c=vec3(1.,.27,.28)*(.28+l*.6);}o=vec4(c,1.);}`));
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P)); const U = (n) => gl.getUniformLocation(P, n), u = Object.fromEntries(['uM', 'uA', 'uPiv', 'uOff', 'uS', 'uAsp', 'uPt', 'uLo', 'uHi', 'uC', 'uCut', 'uCloud'].map((n) => [n, U(n)]));
    const buf = (n, d, k) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); const l = gl.getAttribLocation(P, n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, k === 1 ? gl.UNSIGNED_BYTE : gl.FLOAT, false, 0, 0); } return b; };
    gl.bindVertexArray(gl.createVertexArray()); buf('aP', G.pos, 3); buf('aN', G.nor, 3); let keep = new Uint8Array(V).fill(1); const kb = buf('aK', keep, 1); if (!cloud) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, G.idx, gl.STATIC_DRAW); }
    const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

    // ----- khung cắt: hộp thẳng theo hướng mô hình lúc đặt
    let whole = null; // biên của cả mô hình trong hệ trục của hộp
    function bounds(A, M) { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < V; i++) { if (M && !M[i]) continue; const x = G.pos[i * 3], y = G.pos[i * 3 + 1], z = G.pos[i * 3 + 2]; for (let k = 0; k < 3; k++) { const v = A[k * 3] * x + A[k * 3 + 1] * y + A[k * 3 + 2] * z; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } } return [lo, hi]; }
    function boxOf() { const A = ed.crop ? ed.crop.A : ed.R.slice(), [lo, hi] = bounds(A), e = 0.012; whole = { lo: lo.map((v) => v - e), hi: hi.map((v) => v + e) }; if (!ed.crop) ed.crop = { A, lo: whole.lo.slice(), hi: whole.hi.slice() }; }
    const full = (c) => whole && c.lo.every((v, k) => v <= whole.lo[k] + 1e-3) && c.hi.every((v, k) => v >= whole.hi[k] - 1e-3);
    // tính lại phần được giữ, tâm và độ vừa khung (giống lúc nung ra bản dùng thật)
    function refit() {
      const c = ed.crop, A = c.A, inb = new Uint8Array(V); for (let i = 0; i < V; i++) { const x = G.pos[i * 3], y = G.pos[i * 3 + 1], z = G.pos[i * 3 + 2]; let y1 = 1; for (let k = 0; k < 3 && y1; k++) { const v = A[k * 3] * x + A[k * 3 + 1] * y + A[k * 3 + 2] * z; if (v < c.lo[k] || v > c.hi[k]) y1 = 0; } inb[i] = y1; }
      const M = ed.big ? L.mainPart(G.pos, G.idx, inb) : inb; keep = ed.big ? M : new Uint8Array(V).fill(1); gl.bindBuffer(gl.ARRAY_BUFFER, kb); gl.bufferData(gl.ARRAY_BUFFER, keep, gl.DYNAMIC_DRAW);
      kept = M.reduce((s, v) => s + v, 0); if (kept) { const [lo, hi] = bounds(ed.R, M); piv = app(tr(ed.R), lo.map((v, k) => (v + hi[k]) / 2)); fit = max(...hi.map((v, k) => (v - lo[k]) / 2)) || 1; }
      info.textContent = kept < 10 ? 'Khung cắt đang trống, hãy nới rộng ra.' : `Giữ lại ${round((kept / V) * 100)}% mô hình.`; ok.disabled = kept < 10; look();
    }
    const Vw = () => (mode === 'cut' ? mul(mul(rx(cam[1]), ry(cam[0])), ed.R) : ed.R), scale = () => (mode === 'cut' ? czoom : (0.74 / fit) * ed.zoom), pv = () => (mode === 'cut' ? [0, 0, 0] : piv), off = () => (mode === 'cut' ? [0, 0] : [ed.pan[0] * 0.74 * ed.zoom, ed.pan[1] * 0.74 * ed.zoom]);
    let W = 1, H = 1;
    const proj = (raw3) => { const p = app(Vw(), raw3.map((v, k) => v - pv()[k])), d = 4.6 - p[2], s = (scale() * 4.6) / d, o = off(); return [((p[0] * s + o[0]) * H) / 2 + W / 2, H / 2 - ((p[1] * s + o[1]) * H) / 2, p[2]]; };

    // ----- 6 tay nắm + cạnh hộp
    const NAMES = [['trái', 'phải'], ['dưới', 'trên'], ['sau', 'trước']], hs = [], edges = [];
    for (let i = 0; i < 12; i++) { const l = document.createElementNS('http://www.w3.org/2000/svg', 'line'); svg.append(l); edges.push(l); }
    for (let k = 0; k < 3; k++) for (const up of [0, 1]) {
      const b = el('button', 'ed-h ax' + k); b.type = 'button'; b.title = 'Kéo để cắt mặt ' + NAMES[k][up]; b.setAttribute('aria-label', b.title + ' (dùng phím mũi tên cũng được)'); view.append(b); const H1 = { b, k, up }; hs.push(H1);
      const shift = (v) => { const c = ed.crop, arr = up ? c.hi : c.lo, lim = 0.03; arr[k] = up ? min(whole.hi[k], max(c.lo[k] + lim, v)) : max(whole.lo[k], min(c.hi[k] - lim, v)); look(); };
      b.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); b.focus(); b.setPointerCapture(e.pointerId); const c = ed.crop, v0 = (up ? c.hi : c.lo)[k], a = proj(mid(k, up)), t = app(tr(c.A), [0, 1, 2].map((q) => (q === k ? 0.1 : 0))), m0 = midRaw(k, up), z = proj(m0.map((v, q) => v + t[q])), dx = (z[0] - a[0]) * 10, dy = (z[1] - a[1]) * 10, l2 = dx * dx + dy * dy, x0 = e.clientX, y0 = e.clientY;
        b.onpointermove = (q) => shift(v0 + ((q.clientX - x0) * dx + (q.clientY - y0) * dy) / max(l2, 400)); b.onpointerup = b.onpointercancel = () => { b.onpointermove = b.onpointerup = b.onpointercancel = null; refit(); }; };
      b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); shift((up ? ed.crop.hi : ed.crop.lo)[k] + d * 0.02); refit(); } };
    }
    const midRaw = (k, up) => { const c = ed.crop, v = c.lo.map((a, q) => (a + c.hi[q]) / 2); v[k] = up ? c.hi[k] : c.lo[k]; return app(tr(c.A), v); }, mid = midRaw;
    function overlay() {
      const on = mode === 'cut'; svg.style.display = on ? '' : 'none'; hs.forEach((q) => { q.b.style.display = on ? '' : 'none'; }); if (!on) return; const c = ed.crop, T = tr(c.A), pt = (i) => proj(app(T, [0, 1, 2].map((k) => ((i >> k) & 1 ? c.hi[k] : c.lo[k])))), C = [...Array(8)].map((_, i) => pt(i)); let n = 0;
      for (let i = 0; i < 8; i++) for (let k = 0; k < 3; k++) if (!((i >> k) & 1)) { const a = C[i], b = C[i | (1 << k)], l = edges[n++]; for (const [q, v] of [['x1', a[0]], ['y1', a[1]], ['x2', b[0]], ['y2', b[1]]]) l.setAttribute(q, v.toFixed(1)); l.style.opacity = a[2] + b[2] < -0.2 ? 0.35 : 0.95; }
      for (const q of hs) { const p = proj(mid(q.k, q.up)); q.b.style.transform = `translate(${p[0] - 12}px,${p[1] - 12}px)`; q.b.style.opacity = p[2] < -0.15 ? 0.6 : 1; }
    }
    const look = () => { dirty = true; zr.value = ed.zoom; zv.textContent = round(ed.zoom * 100) + '%'; };
    function setMode(m) { if (m === 'cut' && ed.crop && full(ed.crop)) { ed.crop = null; boxOf(); } mode = m; sT.classList.toggle('on', m === 'turn'); sC.classList.toggle('on', m === 'cut'); pTurn.style.display = m === 'turn' ? '' : 'none'; pCut.style.display = m === 'cut' ? '' : 'none'; hint.textContent = m === 'turn' ? 'Kéo để xoay · Lăn chuột để phóng · Shift + kéo để dời' : 'Kéo chấm tròn để cắt từng mặt · Kéo chỗ trống để nhìn quanh · Phần đỏ sẽ bị bỏ'; refit(); }
    view.onpointerdown = (e) => { if (e.target.closest('button')) return; e.preventDefault(); view.setPointerCapture(e.pointerId); let x = e.clientX, y = e.clientY; const pan = e.shiftKey || e.button === 1 || e.button === 2; view.onpointermove = (q) => { const dx = q.clientX - x, dy = q.clientY - y; x = q.clientX; y = q.clientY; if (mode === 'cut') cam = [cam[0] + dx * 0.008, max(-PI / 2, min(PI / 2, cam[1] + dy * 0.008))]; else if (pan) { const s = (0.74 * ed.zoom * H) / 2; ed.pan = [max(-1.5, min(1.5, ed.pan[0] + dx / s)), max(-1.5, min(1.5, ed.pan[1] - dy / s))]; } else ed.R = tidy(mul(mul(rx(dy * 0.008), ry(dx * 0.008)), ed.R)); look(); }; view.onpointerup = view.onpointercancel = () => { view.onpointermove = view.onpointerup = view.onpointercancel = null; if (mode === 'turn' && !pan) refit(); }; };
    view.oncontextmenu = (e) => e.preventDefault(); view.addEventListener('wheel', (e) => { e.preventDefault(); const k = Math.exp(-e.deltaY * 0.0012); if (mode === 'cut') czoom = max(0.3, min(4, czoom * k)); else ed.zoom = max(0.4, min(3, ed.zoom * k)); look(); }, { passive: false });
    function frame() {
      if (dead) return; requestAnimationFrame(frame); const r = view.getBoundingClientRect(), k = min(2, window.devicePixelRatio || 1); if (r.width !== W || r.height !== H) { W = r.width; H = r.height; cv.width = max(2, round(W * k)); cv.height = max(2, round(H * k)); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); dirty = true; } if (!dirty) return; dirty = false;
      gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(P); const c = ed.crop;
      gl.uniformMatrix3fv(u.uM, false, Vw()); gl.uniformMatrix3fv(u.uA, false, c.A); gl.uniform3fv(u.uPiv, pv()); gl.uniform2fv(u.uOff, off()); gl.uniform1f(u.uS, scale()); gl.uniform1f(u.uAsp, W / H); gl.uniform1f(u.uPt, max(2, H * k * 0.0055)); gl.uniform3fv(u.uLo, c.lo); gl.uniform3fv(u.uHi, c.hi); gl.uniform3fv(u.uC, rgb(color)); gl.uniform1f(u.uCut, mode === 'cut' ? 1 : 0); gl.uniform1f(u.uCloud, cloud ? 1 : 0);
      if (cloud) gl.drawArrays(gl.POINTS, 0, V); else gl.drawElements(gl.TRIANGLES, G.idx.length, gl.UNSIGNED_INT, 0); overlay();
    }
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } }; window.addEventListener('keydown', key, true);
    function close() { dead = true; window.removeEventListener('keydown', key, true); bg.remove(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); if (back && back.focus) back.focus(); }
    function cancel() { close(); if (onCancel) onCancel(); }
    boxOf(); setMode('turn'); requestAnimationFrame(frame); sT.focus();
    return { ed, setMode, refit, look, cancel, ok: () => ok.click(), get kept() { return kept / V; }, set cam(v) { cam = v; look(); } };
  }
  return { open, fresh };
})();
