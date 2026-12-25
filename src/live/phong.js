// Phòng dựng sẵn cho các cảnh 3D: lưới và ánh sáng nướng bằng Blender, ảnh 360° để kim loại soi đúng phòng, gương sàn.
// Gói phòng nằm ở assets/live/mo-hinh, nạp bằng CGLive.mech.tai như các mô hình khác.
'use strict';
CGLive.mech.phong = (S, st) => {
  const { gl } = S, aniso = gl.getExtension('EXT_texture_filter_anisotropic'), tx = [], { max } = Math; gl.getExtension('OES_texture_float_linear');
  const doc = (bm) => { const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0); return g.getImageData(0, 0, bm.width, bm.height).data; };
  const T = {
    // ảnh 360° (mã hoá căn bậc ba, trần 24) → texture 16 bit, mip tính trong không gian tuyến tính để vệt đèn không tối đi khi nhoè. phu: ảnh thứ hai (đèn màu) cất ở kênh a
    pano(bm, phu) {
      let w = bm.width, h = bm.height; const d = doc(bm), f = phu && doc(phu), L = Float32Array.from({ length: 256 }, (_, i) => 24 * (i / 255) ** 3); let a = new Float32Array(w * h * 4); for (let i = 0; i < a.length; i += 4) { a[i] = L[d[i]]; a[i + 1] = L[d[i + 1]]; a[i + 2] = L[d[i + 2]]; a[i + 3] = f ? L[f[i]] : 1; }
      const t = gl.createTexture(), n = Math.floor(Math.log2(h)) - 1; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texStorage2D(gl.TEXTURE_2D, n, gl.RGBA16F, w, h);
      for (let l = 0; l < n; l++) { gl.texSubImage2D(gl.TEXTURE_2D, l, 0, 0, w, h, gl.RGBA, gl.FLOAT, a); if (l === n - 1) break; const W = w >> 1, H = h >> 1, b = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4, p = (y * 2 * w + x * 2) * 4, q = p + w * 4; for (let j = 0; j < 4; j++) b[o + j] = (a[p + j] + a[p + 4 + j] + a[q + j] + a[q + 4 + j]) / 4; } a = b; w = W; h = H; }
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); tx.push(t); return t;
    },
    anh(bm, wrap = gl.CLAMP_TO_EDGE, t = null) { const moi = !t; t = t || gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bm); gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); if (moi) tx.push(t); return t; },
    vao(V, I, f) { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, V, gl.STATIC_DRAW); f(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); return v; },
    // lưới trong gói: đỉnh 20 byte như mô hình thường (xem mo-hinh.js)
    luoi(a) { return { v: T.vao(a.V, a.I, () => [[0, 3, gl.SHORT, false, 0], [1, 4, gl.BYTE, true, 8], [2, 2, gl.UNSIGNED_SHORT, true, 12], [3, 2, gl.UNSIGNED_BYTE, false, 16]].forEach(([i, n, t, q, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, q, 20, o); })), n: a.m.ni, hinh: { uLo: a.m.lo, uR: a.m.r, uUv: [...a.m.u0, ...a.m.du] } }; },
    ve(l) { gl.bindVertexArray(l.v); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, 0); },
    // gương sàn: vẽ phòng và nhân vật lật ngược vào ảnh nhỏ hơn, sàn lấy mẫu theo độ nhám
    G: null, D: null,
    resize() { st.resize(); T.bo(); const w = max(8, S.w >> 1), h = max(8, S.h >> 1); T.G = S.ftex(w, h, 'rgba', gl.LINEAR); gl.bindTexture(gl.TEXTURE_2D, T.G.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); T.D = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.D); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, T.G.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.D); },
    bo() { if (T.G) { T.G.free(); gl.deleteRenderbuffer(T.D); T.G = null; } },
    guong(ve) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.G.f); gl.viewport(0, 0, T.G.w, T.G.h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); ve(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.G.t); gl.generateMipmap(gl.TEXTURE_2D); },
    free() { tx.forEach((t) => gl.deleteTexture(t)); T.bo(); },
  };
  return T;
};
// GLSL dùng chung
CGLive.mech.PHONG = {
  // tra ảnh 360°: hướng d, mức nhoè l
  TRA: 'uniform sampler2D uPano;vec4 pn(vec3 d,float l){ return textureLod(uPano,vec2(.5+atan(d.x,-d.z)*.15915494,acos(clamp(d.y,-1.,1.))*.31830989),l); }\n',
  // ba đèn điểm (tia hàn, lửa…) gần chỗ đang xét
  DIEM: 'uniform vec3 uPc[3];uniform vec4 uPt[3];vec3 diem(vec3 p,vec3 n){ vec3 k=vec3(0.); for(int i=0;i<3;i++){ vec3 l=uPt[i].xyz-p; float q=dot(l,l); k+=uPc[i]*uPt[i].w/(1.+q*1.4)*max(dot(n,l)*inversesqrt(q+1e-4),0.); } return k; }\n',
  VS: 'layout(location=0) in vec3 aP;layout(location=1) in vec4 aN;layout(location=2) in vec2 aU;layout(location=3) in vec2 aK;uniform vec3 uLo;uniform float uR,uMir;uniform vec4 uUv;uniform mat4 uVP,uLV;out vec3 vW,vN,vS;out vec2 vU;flat out ivec2 vK;void main(){vW=(aP+32767.)/65534.*uR+uLo;vN=aN.xyz;vU=uUv.xy+aU*uUv.zw;vK=ivec2(aK+.5);vS=(uLV*vec4(vW+normalize(vN+1e-6)*.03,1.)).xyz*.5+.5;vec3 q=vW;q.y*=uMir;gl_Position=uVP*vec4(q,1.);}',
};
