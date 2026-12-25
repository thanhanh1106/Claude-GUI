// Mô hình 3D thật (cơ giáp, xe) cho các cảnh robot: nạp gói nén, vẽ có texture / kim loại / kính, khớp xương, tách mảnh rồi ráp lại.
// Gói mô hình xuất bằng Blender từ tệp .blend / .fbx / .glb gốc; mỗi gói là một tệp .js gọi CGLive.nap(...) nên mở được cả từ file://.
'use strict';
(() => {
  const K = CGLive.mech, { HASH, clamp, rgb } = CGLive.kit, { add, sub, mulS, qmul, qrot, E, tf, at, on, O3, NB } = K, { min, max, hypot, floor, round, PI } = Math;

  // ===================== Kho gói: CGLive.nap(tên, mô tả, hình nén gzip + base64, [ảnh màu], [ảnh phụ]) =====================
  // Đưa lên card màn hình xong thì bỏ bản trong bộ nhớ, lần sau đọc lại từ tệp; gói nhúng sẵn trong trang (bản demo một tệp) thì giữ
  const KHO = {}, CHO = {}, XONG = {}, here = (document.currentScript && document.currentScript.src) || '', GOC = here.replace(/src\/live\/[^/]*$/, 'assets/live/mo-hinh/');
  CGLive.nap = (n, ...g) => { if (CHO[n]) { CHO[n](g); delete CHO[n]; } else KHO[n] = g; };
  const b64 = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const bung = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const anh = (s) => createImageBitmap(new Blob([b64(s)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const lay = (n) => KHO[n] ? Promise.resolve(KHO[n]) : new Promise((ok, loi) => { CHO[n] = ok; const s = document.createElement('script'); s.src = GOC + n + '.js'; s.onload = () => s.remove(); s.onerror = () => { s.remove(); delete CHO[n]; loi(new Error('Không đọc được mô hình ' + n)); }; document.head.append(s); });
  // → { m: mô tả, V: đỉnh (20 byte mỗi đỉnh), I: chỉ số, B / A: ảnh }
  const tai = (n) => (XONG[n] || (XONG[n] = lay(n).then(async ([m, gz, tb = [], ta = []]) => {
    const [u, B, A] = await Promise.all([bung(b64(gz)), Promise.all(tb.map(anh)), Promise.all(ta.map(anh))]), V = u.slice(0, m.nv * 20), D = new Uint32Array(u.slice(m.nv * 20).buffer), I = new Uint32Array(m.ni); let h = 0;
    for (let i = 0; i < m.ni; i++) { const v = h - D[i]; I[i] = v; if (v === h) h++; } return { ten: n, m, V, I, B, A, ...(m.kieu === 'mech' ? rig(m) : null) };
  }).finally(() => { delete XONG[n]; }))).then((a) => ({ ...a }));

  // ===================== Khung xương: khớp lấy từ mô hình, góc tư thế là phần xoay thêm so với dáng đứng sẵn có =====================
  // bu: dáng đứng sẵn đã dang tay chân chừng nào (để trừ vào bảng tư thế chung); m: độ mềm khi cử động; mat: chỗ hai mắt; phun: họng lửa [xương, vị trí, hướng]
  const RIENG = {
    bael: { bu: { arm: [0, 0, .2], fore: [-.1, 0, 0], thigh: [0, 0, .17], foot: [0, .1, 0] }, mem: {}, phun: [['chest', [.32, 3.5, -.75], [.1, -1, -.55]], ['chest', [-.32, 3.5, -.75], [-.1, -1, -.55]]] },
    nu: { bu: { arm: [0, 0, .28], fore: [-.3, 0, 0], thigh: [0, 0, .17], foot: [0, .2, 0] }, mem: {}, phun: [['chest', [.24, 3.3, -.78], [.05, -1, -.5]], ['chest', [-.24, 3.3, -.78], [-.05, -1, -.5]]] },
    unicorn: { bu: { arm: [0, 0, .2], fore: [-.4, 0, 0], thigh: [0, 0, .2], foot: [0, .2, 0] }, mem: { arm: .55, fore: .6, hand: .6, chest: .7 }, phun: [['chest', [1.42, .42, -4.2], [.2, -.62, -.75]], ['chest', [-1.42, .42, -4.2], [-.2, -.62, -.75]]] },
  };
  const Z3 = [0, 0, 0], THU = 'banchan ong dui khoa vayS vayT vayN nguc co coi balo balo2 duoi bap tay ban vai mu canh long khien sung kiem'.split(' ');
  function rig(m) {
    const J = m.J, r = RIENG[Object.keys(RIENG).find((k) => m.J && m.ten === k)] || RIENG[m.ten] || { bu: {}, mem: {}, phun: [] }, of = (a, b) => sub(J[b], J[a]);
    const parts = m.parts.map((p, i) => ({ id: i, name: p.n, bone: p.b, goc: p.p, piv: sub(p.p, J[p.b]), cen: sub(mulS(add(p.lo, p.hi), .5), p.p), rad: max(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1]) / 2 })), ngoi = (n) => { const k = n.replace(/[LR]$/, ''), i = THU.indexOf(k); return (i < 0 ? 7 : i) * 2 + (/R$/.test(n) ? 1 : 0); };
    const skel = (P, root) => {
      const B = { root }, bu = (n) => r.bu[n] || Z3, mm = (n) => (r.mem[n] == null ? 1 : r.mem[n]), g = (n, a, s) => { const b = bu(n), k = mm(n); return E((a[0] - b[0]) * k, (a[1] - b[1]) * k * s, (a[2] - b[2]) * k * s); };
      const j = (k, par, off, q) => (B[k] = on(B[par], tf(off, q))); j('hip', 'root', [0, 0, 0], g('hip', P.hip || Z3, 1)); j('waist', 'hip', of('hip', 'waist'), g('waist', P.waist || Z3, 1)); j('chest', 'waist', of('waist', 'chest'), g('chest', P.chest || Z3, 1)); j('neck', 'chest', of('chest', 'neck'), g('neck', P.neck || Z3, 1)); j('head', 'neck', of('neck', 'head'), g('head', P.head || Z3, 1));
      for (const [k, s] of [['L', 1], ['R', -1]]) {
        const a = (n) => P[n + k] || P[n] || Z3; for (const [n, p] of [['arm', 'chest'], ['fore', 'arm' + k], ['hand', 'fore' + k], ['thigh', 'hip'], ['shin', 'thigh' + k]]) j(n + k, p, of(p, n + k), g(n, a(n), s));
        const f = g('foot', a('foot'), s), kn = B['shin' + k]; B['foot' + k] = { p: at(kn, of('shin' + k, 'foot' + k)), q: P.free ? qmul(kn.q, f) : qmul(root.q, f), s: root.s };
      }
      if (!P.free) { const dy = root.p[1] - min(B.footL.p[1] - J.footL[1] * root.s, B.footR.p[1] - J.footR[1] * root.s); for (const k in B) if (k !== 'root') B[k].p = [B[k].p[0], B[k].p[1] + dy, B[k].p[2]]; }
      return B;
    };
    const phun = (B) => r.phun.map(([b, p, d]) => ({ p: at(B[b], sub(p, J[b])), d: qrot(B[b].q, K.norm(d)) }));
    // cánh, ống phóng xoè ra khi bay (k 0..1): sửa phép đặt h của mảnh p
    const goc = (n) => m.parts.find((q) => q.n === n), xoe = (p, h, k, B) => {
      const s = /L$/.test(p.name) ? 1 : -1, n = p.name.replace(/[LR]$/, ''); if (k < .002) return h;
      if (m.ten === 'bael' && (n === 'canh' || n === 'long')) { const c = goc('canh' + (s > 0 ? 'L' : 'R')).p, a = on(on(B.chest, tf(sub(c, J.chest))), tf(O3, E(-.10 * k, -s * .25 * k, s * .62 * k))); return n === 'canh' ? a : on(on(a, tf(sub(p.goc, c))), tf(O3, E(0, 0, s * .42 * k))); }
      if (m.ten === 'nu' && n === 'canh') return on(h, tf(O3, E(-.05 * k, 0, .16 * k))); if (m.ten === 'unicorn' && n === 'duoi') return on(h, tf(O3, E(.10 * k, s * .10 * k, 0))); return h;
    };
    return { parts, xoe, by: Object.fromEntries(parts.map((p) => [p.name, p])), order: parts.map((p) => p.name).sort((a, b) => ngoi(a) - ngoi(b)), skel, cao: J.hip[1], phun };
  }
  // chỗ đứng của một điểm (toạ độ mô hình) trên xương b
  const diem = (G, B, b, p) => at(B[b], sub(p, G.m.J[b]));

  // mắt sáng: hai quầng nhỏ trước mặt
  const MAT = { unicorn: [.088, 4.40, .36], nu: [.082, 4.345, .43], bael: null };
  const mat = (st, G, B, c, k = 1) => { const m = MAT[G.ten]; if (m && k > .02) for (const s of [1, -1]) { const p = diem(G, B, 'head', [m[0] * s, m[1], m[2]]); st.fx.spot(p, .055 * B.head.s, c, 2.2 * k); st.fx.spot(p, .2 * B.head.s, c, .35 * k); } };

  // ===================== Chương trình vẽ =====================
  const NM = 32, VS = `layout(location=0) in vec3 aP;layout(location=1) in vec4 aN;layout(location=2) in vec2 aU;layout(location=3) in vec2 aK;layout(location=4) in float aC;
    uniform vec4 uB[${NB * 3}],uUv,uMor;uniform mat4 uVP,uLV;uniform vec3 uLo;uniform float uR,uMir;uniform sampler2D uCl;out vec3 vW,vN,vS;out vec2 vU;out vec3 vA;flat out ivec2 vK;
    vec3 xoay(vec3 v,vec3 k,float a){ float c=cos(a),s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c); }
    void main(){ int b=int(aK.x+.5)*3; vec4 a=uB[b],c=uB[b+1],d=uB[b+2],p=vec4((aP+32767.)/65534.*uR+uLo,1.); vW=vec3(dot(a,p),dot(c,p),dot(d,p)); vN=vec3(dot(a.xyz,aN.xyz),dot(c.xyz,aN.xyz),dot(d.xyz,aN.xyz)); vU=uUv.xy+aU*uUv.zw; vK=ivec2(aK+.5); vA=vec3(aN.w,0.,0.); float on=dot(vN,vN);
      if(uMor.y>.5){ int i=int(aC+.5); vec4 m=texelFetch(uCl,ivec2(i,0),0),g=texelFetch(uCl,ivec2(i,1),0); vec4 q=vec4(m.xyz,1.); vec3 w=vec3(dot(a,q),dot(c,q),dot(d,q)); float t=clamp(uMor.x*(1.+uMor.z)-m.w*uMor.z,0.,1.),e=t*t*(3.-2.*t),z=1.-smoothstep(.62,1.,t); vec3 ax=normalize(vec3(sin(g.w*39.),cos(g.w*17.),sin(g.w*71.)+.2)),o=vec3(-(g.z-w.z),0.,g.x-w.x); float h=sin(e*3.1416);
        vec3 r=vW-w; vW=mix(w,g.xyz,e)+vec3(0.,.55+.6*g.w,0.)*h*uMor.w+(normalize(w-vec3(0.,1.6,0.)+1e-3)*.55+normalize(o+1e-3)*.35*(g.w-.5))*h*uMor.w+xoay(r,ax,e*(2.+4.*g.w))*z; vN=xoay(vN,ax,e*(2.+4.*g.w)); vA.y=h; vA.z=t; if(z<.01) on=0.; }
      vS=(uLV*vec4(vW+normalize(vN+1e-6)*.02,1.)).xyz*.5+.5; vec3 q=vW; q.y*=uMir; gl_Position=on<1e-9?vec4(2.,2.,2.,1.):uVP*vec4(q,1.); }`;
  const FS = (env, envR) => HASH + `precision highp sampler2DShadow;precision highp sampler2DArray;in vec3 vW,vN,vS;in vec2 vU;in vec3 vA;flat in ivec2 vK;uniform vec3 uCam,uL,uLc,uA1,uA2,uFog,uPc[3],uHiC,uRim,uScC,uSon,uSon2,uEye,uMorC;uniform vec4 uPt[3],uHi[4],uLt,uMa[${NM}],uMb[${NM}],uMc[${NM}],uTint;uniform vec2 uScan;uniform float uFogK,uMir,uT,uRun,uShK,uLine,uLdr,uKinh,uAo,uHo;uniform sampler2DShadow uSh;uniform sampler2DArray uTb,uTa;out vec4 o;
    ${env}
    ${envR || 'vec3 envR(vec3 r,float gl){ vec3 a=mix(uA2,uA1,r.y*.5+.5); return mix(a*.8,env(r),smoothstep(.12,.8,gl)); }'}
    void main(){ if(uMir<0.&&vW.y<.0) discard; vec4 A=uMa[vK.y],M=uMb[vK.y],C=uMc[vK.y]; int kd=int(M.z+.5); bool glass=kd==7; if(glass!=(uKinh>.5)) discard;
      vec3 cam=vec3(uCam.x,uCam.y*uMir,uCam.z),V=normalize(cam-vW),N=normalize(vN); if(!gl_FrontFacing&&dot(N,V)<0.) N=-N; vec3 b=A.rgb,em=vec3(0.); float gl=1.-A.a,me=M.x,al=M.y,ao=mix(1.,clamp(vA.x,0.,1.),uAo); vec4 tx=vec4(1.);
      if(uHo>0.){ float e=length(fwidth(N)),n=max(dot(N,V),0.),v=.80+.20*sin(vW.y*70.-uT*3.); float a=clamp(((uHo>1.?.28:.13)+.75*pow(1.-n,2.2)+.75*smoothstep(.10,.55,e))*v*(uHo>1.?1.5:1.),0.,1.)*(uHo>1.?uHo-1.:uHo); o=vec4(uMorC*a,a*(uHo>1.?1.:.55)); return; }
      if(M.w>-.5){ tx=texture(uTb,vec3(vU,M.w)); if(C.z>.5&&tx.a<.45) discard; vec3 t=tx.rgb*tx.rgb; b=kd==0||kd>2?t:b*(.35+t*.9); }
      if(kd==1) b=uSon; else if(kd==2) b=uSon2;
      if(C.x>-.5){ vec3 n=texture(uTa,vec3(vU,C.x)).xyz*2.-1.; vec3 q1=dFdx(vW),q2=dFdy(vW); vec2 s1=dFdx(vU),s2=dFdy(vU); vec3 T=q1*s2.y-q2*s1.y,B=q2*s1.x-q1*s2.x; float dt=max(dot(T,T),dot(B,B)); if(dt>1e-14){ float iv=inversesqrt(dt)*(s1.x*s2.y-s1.y*s2.x<0.?-1.:1.); N=normalize(N*n.z+T*iv*n.x-B*iv*n.y); } }
      if(C.y>-.5){ vec3 q=texture(uTa,vec3(vU,C.y)).rgb; gl=1.-q.g; me=q.b; em=uEye*smoothstep(.15,.5,q.r)*3.; } else if(C.w>.5){ float l=dot(b,vec3(.3,.6,.1)); gl=mix(.42,.62,smoothstep(.1,.6,l)); me=.55*smoothstep(.16,.02,l); }
      if(uTint.a>.01){ float hi=max(b.r,max(b.g,b.b)),lo=min(b.r,min(b.g,b.b)),w=smoothstep(.38,.16,(hi-lo)/(hi+1e-3))*smoothstep(.10,.30,hi); b=mix(b,uTint.rgb*(.25+.9*dot(b,vec3(.33))),w*uTint.a); }
      vec3 n1=dFdx(N),n2=dFdy(N); float va=min(.6*(dot(n1,n1)+dot(n2,n2)),.30),cg=1.-sqrt(.0009+va*.7); gl=1.-sqrt(min(1.,(1.-gl)*(1.-gl)+va)); float nv=max(dot(N,V),0.),F=.04+.96*pow(1.-nv,5.)*(1.-min(1.,va*3.)),coat=kd==1||kd==2?1.:0.; vec3 k,r=reflect(-V,N);
      float nl=dot(N,uL),s=1.; if(uShK>0.&&vS.x>0.&&vS.x<1.&&vS.y>0.&&vS.y<1.){ s=0.; for(int i=0;i<4;i++) s+=texture(uSh,vec3(vS.xy+(vec2(i&1,i>>1)-.5)*.0016,vS.z-.0022)); s=mix(1.,s*.25,uShK); } nl=max(nl,0.)*s;
      vec3 H=normalize(V+uL),am=mix(uA2,uA1,N.y*.5+.5)*mix(.62,1.,smoothstep(-.1,1.3,vW.y))*ao,df=am+uLc*nl*mix(ao,1.,.5); float g2=max(gl,.02),pw=mix(6.,180.,g2*g2); vec3 sp=uLc*pow(max(dot(N,H),0.),pw)*nl*g2*(.5+g2*2.2);
      for(int i=0;i<3;i++){ vec3 l=uPt[i].xyz-vW; float q=dot(l,l),a=uPt[i].w/(1.+q*1.4); l*=inversesqrt(q+1e-4); df+=uPc[i]*a*max(dot(N,l),0.)*ao; sp+=uPc[i]*a*pow(max(dot(N,normalize(V+l)),0.),pw)*g2; }
      float oc=mix(ao,1.,.25)*smoothstep(-.2,.35,ao+nv*.3); vec3 en=envR(r,gl)*oc; sp*=mix(vec3(1.),b*1.6,me);
      k=b*(1.-me*.86)*df+sp+en*mix(vec3(F*gl*gl*1.3+.02*gl),b*(.30+.85*gl)+F*.3,me); if(coat>.5){ float fl=h2(floor(vU*3000.)+floor(vW.xy*900.)); k+=b*df*.35*smoothstep(.82,1.,fl)*pow(nv,3.); k+=envR(r,cg)*oc*(.045+.955*pow(1.-nv,5.)*(1.-min(1.,va*3.)))*1.15; }
      k+=uRim*pow(1.-nv,3.)*(.25+.75*max(N.y,0.))*(1.-me*.4)*ao;
      float lx=dot(tx.rgb,vec3(.33)); if(kd==3) k+=mix(vec3(1.),vec3(.82,.9,1.),.5)*(M.w>-.5?smoothstep(.25,.75,lx)*3.4+.10:1.6)*uLt.w; else if(kd==4) k+=vec3(1.,.03,.015)*(.10+uLt.y*1.9)*(M.w>-.5?.25+lx:1.); else if(kd==5) k+=vec3(1.,.32,.02)*uLt.z*2.6; else if(kd==6) k+=mix(b,vec3(.35,.65,1.),.35)*.8*uLt.x;
      k+=em*uLt.x+uScC*uScan.y*(exp(-pow((vW.y-uScan.x)*16.,2.))*1.5+.10*step(vW.y,uScan.x)*.45); float e=length(fwidth(N)); for(int i=0;i<4;i++) if(abs(float(vK.x)-uHi[i].x)<.5) k+=uHiC*uHi[i].y*(.22+1.5*pow(1.-nv,2.)+.5*smoothstep(.1,.6,e));
      if(vA.y>.001) k+=uMorC*vA.y*(.10+2.2*pow(1.-nv,2.)+1.1*smoothstep(.15,.8,e));
      if(uLine>.5) k=mix(k,uFog*1.3+uRim*(.05+smoothstep(.12,.6,e)*.8+pow(1.-nv,2.5)*.6),.86);
      if(uMir<0.) k*=exp(-vW.y*.18); k=mix(k,uFog,1.-exp(-max(0.,distance(vW,cam)-6.)*uFogK)); if(uLdr>.5) k=sqrt(clamp((k*(2.51*k+.03))/(k*(2.43*k+.59)+.14),0.,1.));
      if(glass){ float a=clamp(al+F*.8,0.,1.); vec3 g=b*df*al+sp+envR(r,cg)*oc*(.05+F*1.1); if(uMir<0.) g*=exp(-vW.y*.18); o=vec4(g+em,a); return; } o=vec4(k,1.); }`;
  const SHV = VS.replace(/out vec3 vW/, 'out vec3 vW').replace(/gl_Position=on<1e-9\?vec4\(2\.,2\.,2\.,1\.\):uVP\*vec4\(q,1\.\);/, 'gl_Position=on<1e-9?vec4(2.,2.,2.,1.):uLV*vec4(vW,1.);');
  const LOAI = { son: 1, son2: 2, pha: 3, hau: 4, xinhan: 5, man: 6, kinh: 7, kep: 0 };

  // Bộ vẽ mô hình gắn với một sân khấu (K.stage gọi khi cần)
  K.moHinh = ({ S, env, envR, SH, vp, cam, L }) => {
    const { gl, prog, uni } = S, P = prog(VS, FS(env, envR)), PS = prog(SHV, 'void main(){}'), trong = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, trong); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), bo = [], lop = (bm) => { if (!bm.length) return trong; const t = gl.createTexture(), w = bm[0].width, h = bm[0].height; gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, floor(Math.log2(max(w, h))) + 1, gl.RGBA8, w, h, bm.length); bm.forEach((b, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 6); bo.push(t); return t; };
    const nap4 = (u, n, a) => { a.n = n; return a; };
    return {
      free() { bo.forEach((t) => gl.deleteTexture(t)); },
      may(a) {
        const m = a.m, v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a.V, gl.STATIC_DRAW); [[0, 3, gl.SHORT, false, 0], [4, 1, gl.UNSIGNED_SHORT, false, 6], [1, 4, gl.BYTE, true, 8], [2, 2, gl.UNSIGNED_SHORT, true, 12], [3, 2, gl.UNSIGNED_BYTE, false, 16]].forEach(([i, n, t, q, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, q, 20, o); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a.I, gl.STATIC_DRAW); gl.bindVertexArray(null);
        const A = new Float32Array(NM * 4), B = new Float32Array(NM * 4), C = new Float32Array(NM * 4); [A, B, C].forEach((x) => nap4(0, 4, x)); m.mats.slice(0, NM).forEach((q, i) => { A.set([...(q.c || [.8, .8, .8]), q.r == null ? .5 : q.r], i * 4); B.set([q.m || 0, q.a == null ? 1 : q.a, LOAI[q.k] || 0, q.b == null ? -1 : q.b], i * 4); C.set([q.n == null ? -1 : q.n, q.o == null ? -1 : q.o, q.ca || 0, m.kieu === 'mech' && q.o == null ? 1 : 0], i * 4); });
        // bảng cụm: hàng 0 = tâm cụm (toạ độ mô hình) + độ trễ, hàng 1 = nơi bay tới (toạ độ cảnh) + số ngẫu nhiên
        const n = m.cum.length, D = new Float32Array(n * 8); m.cum.forEach((c, i) => { D.set([c[0], c[1], c[2], 0], i * 4); D.set([0, 0, 0, (i * .6180339) % 1], (n + i) * 4); }); const cl = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, cl); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 2, 0, gl.RGBA, gl.FLOAT, D); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); bo.push(cl);
        const rows = new Float32Array(NB * 12); rows.n = 4; const base = K.setRow(rows), mo = { goi: a, v, rows, n: m.ni, nk: m.nk, A, B, C, tb: lop(a.B), ta: lop(a.A), cl, D, mor: [0, 0, 1.6, 1], set: base,
          // tới đích: hàm(i, tâm cụm trong cảnh) → { p: nơi bay tới, tre: 0..1 }
          bay(f) { for (let i = 0; i < n; i++) { const c = m.cum[i], o = c[3] * 12, w = [0, 4, 8].map((k) => rows[o + k] * c[0] + rows[o + k + 1] * c[1] + rows[o + k + 2] * c[2] + rows[o + k + 3]), r = f(i, w, n); D[i * 4 + 3] = r.tre; D[(n + i) * 4] = r.p[0]; D[(n + i) * 4 + 1] = r.p[1]; D[(n + i) * 4 + 2] = r.p[2]; } gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, cl); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 2, gl.RGBA, gl.FLOAT, D); gl.activeTexture(gl.TEXTURE0); },
          tam(i) { const c = m.cum[i % n], o = c[3] * 12; return [0, 4, 8].map((k) => rows[o + k] * c[0] + rows[o + k + 1] * c[1] + rows[o + k + 2] * c[2] + rows[o + k + 3]); }, get cum() { return n; }, xoa() { gl.deleteVertexArray(v); } };
        for (let i = 0; i < m.parts.length; i++) mo.set(i, tf(m.parts[i].p), m.parts[i].p); a.V = a.I = a.A = a.B = null; return mo;
      },
      hinh(mo) { return { uB: mo.rows, uLo: mo.goi.m.lo, uR: mo.goi.m.r, uUv: [...mo.goi.m.u0, ...mo.goi.m.du], uCl: { tex: mo.cl, i: 7 }, uMor: mo.mor }; },
      ve(mo, { mir = 1, hi = [], hiC = [1, 1, 1], light = [1, 1, 0, 1], line = 0, tint = null, son = [.5, .02, .02], son2 = [.8, .07, .01], eye = [.3, 1, .7], morC = [.5, .8, 1], ao = 1, ho = 0 }) {
        const l = L(), H = new Float32Array(16).fill(-9); H.n = 4; hi.slice(0, 4).forEach(([i, k], j) => { H[j * 4] = i; H[j * 4 + 1] = k; }); const p3 = new Float32Array(12), pc = new Float32Array(9); p3.n = 4; pc.n = 3; (l.pts || []).slice(0, 3).forEach((q, i) => { p3.set([...q.p, q.k], i * 4); pc.set(q.c, i * 3); });
        uni(P, { ...this.hinh(mo), uMir: mir, uCam: cam().eye, uL: l.dir, uLc: l.col, uA1: l.up, uA2: l.down, uFog: l.fog, uFogK: l.fogK, uRim: l.rim || Z3, uPt: p3, uPc: pc, uHi: H, uHiC: hiC, uScC: l.scanC || Z3, uScan: l.scan || [0, 0], uLdr: l.ldr || 0, uLt: light, uT: S.t, uRun: l.run || 0, uShK: SH && mir > 0 ? (l.sh == null ? .85 : l.sh) : 0, uLine: line, uMa: mo.A, uMb: mo.B, uMc: mo.C, uTint: tint ? [...tint, 1] : [0, 0, 0, 0], uSon: son, uSon2: son2, uEye: eye, uMorC: morC, uAo: ao, uHo: ho, ...(l.u || {}), ...(SH ? { uSh: { tex: SH.t, i: 6 } } : {}) });
        for (const [t, i, u] of [[mo.tb, 8, 'uTb'], [mo.ta, 9, 'uTa']]) if (P.u[u]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.uniform1i(P.u[u], i); } gl.activeTexture(gl.TEXTURE0); vp(P); gl.bindVertexArray(mo.v);
        const nk = mo.nk, no = mo.n - nk; gl.uniform1f(P.u.uKinh, 0);
        // hình chiếu (ho 0..1, xưởng sáng thì 1..2 cho nét đậm): ghi độ sâu trước rồi mới tô, chỉ thấy lớp vỏ ngoài chứ không lộ ruột
        if (ho > 0) { gl.colorMask(false, false, false, false); gl.drawElements(gl.TRIANGLES, no, gl.UNSIGNED_INT, 0); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawElements(gl.TRIANGLES, no, gl.UNSIGNED_INT, 0); gl.disable(gl.BLEND); gl.depthFunc(gl.LESS); return; }
        gl.drawElements(gl.TRIANGLES, no, gl.UNSIGNED_INT, 0);
        if (nk) { gl.uniform1f(P.u.uKinh, 1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawElements(gl.TRIANGLES, nk, gl.UNSIGNED_INT, no * 4); gl.depthMask(true); gl.disable(gl.BLEND); }
      },
      bong(mo) { uni(PS, this.hinh(mo)); vp(PS); gl.bindVertexArray(mo.v); gl.drawElements(gl.TRIANGLES, mo.n - mo.nk, gl.UNSIGNED_INT, 0); },
    };
  };

  // Giữ mô hình đang chọn cho một cảnh: đổi tên thì tự nạp và thay, chưa nạp xong thì mo = null
  K.giu = (S, st, ten, xong) => { let cur = '', han = 0; const T = { mo: null, G: null, xem() { const k = ten(); if (k && k !== cur) { cur = k; const h = ++han; K.tai(k).then((a) => { if (h !== han) return; const cu = T.mo; T.G = a; T.mo = st.may(a); if (cu) cu.xoa(); if (xong) xong(a, T.mo); if (S.ve) S.ve(); }, (e) => { cur = ''; if (!T.loi) { T.loi = 1; console.warn(e.message); } }); } return T.mo; }, thoi() { han = -1; } }; T.xem(); return T; };

  // ===================== Tư thế và cách đặt từng mảng giáp =====================
  // Đặt cả robot theo khung xương B. fit(mảng, chỗ đúng) → phép đặt khác (đang bay, ở khung nhựa…) hoặc null để ẩn
  function dress(model, G, B, fit) { for (const p of G.parts) { const home = on(B[p.bone], tf(p.piv)); model.set(p.id, fit ? fit(p, home) : home, p.goc || p.piv); } }
  const POSE = {
    dung: { arm: [.06, .1, .2], fore: [-.28, 0, 0], thigh: [-.05, .16, .13], shin: [.1, 0, -.02], foot: [0, .2, 0], chest: [-.03, 0, 0] },
    nghi: { armL: [.05, .1, .2], foreL: [-.3, 0, 0], armR: [-.75, .25, .28], foreR: [-1.9, .5, 0], thigh: [-.05, .16, .13], shin: [.1, 0, 0], foot: [0, .2, 0], head: [.12, -.12, 0], chest: [.02, .08, 0] },
    noi: { armL: [-.55, .2, .35], foreL: [-1.0, .3, 0], armR: [.05, .1, .2], foreR: [-.4, 0, 0], thigh: [-.05, .16, .13], shin: [.1, 0, 0], foot: [0, .2, 0], chest: [0, -.12, 0] },
    han: { armR: [-1.15, -.2, .12], foreR: [-.55, 0, 0], armL: [-.95, -.35, .15], foreL: [-1.0, 0, 0], thighL: [-.32, .16, .16], shinL: [.45, 0, 0], thighR: [.12, .16, .16], shinR: [.18, 0, 0], foot: [0, .2, 0], head: [.22, 0, 0], chest: [.1, .06, 0], waist: [.06, 0, 0] },
    thu: { arm: [.35, .1, .5], fore: [-.6, 0, 0], thigh: [-.4, .22, .24], shin: [.75, 0, 0], foot: [0, .3, 0], chest: [.12, 0, 0], waist: [.12, 0, 0], head: [-.2, 0, 0] },
    ngoi: { arm: [.5, .1, .42], fore: [-.5, 0, 0], thigh: [-1.0, .22, .2], shin: [1.7, 0, 0], foot: [0, .3, 0], chest: [.3, 0, 0], waist: [.25, 0, 0], head: [-.45, 0, 0] },
    bay: { free: 1, arm: [.35, .1, .32], fore: [-.35, 0, 0], thighL: [-.25, .1, .1], shinL: [.55, 0, 0], thighR: [.18, .1, .1], shinR: [.3, 0, 0], foot: [.6, 0, 0], head: [-.25, 0, 0] },
    choang: { arm: [.3, .2, .62], fore: [-.9, 0, 0], thighL: [-.42, .2, .2], shinL: [.5, 0, 0], thighR: [.25, .2, .2], shinR: [.3, 0, 0], foot: [0, .25, 0], chest: [-.2, .15, .08], waist: [-.12, 0, 0], head: [.35, .2, .15] },
    mung: { armR: [-2.7, .1, .28], foreR: [-.25, 0, 0], armL: [.1, .1, .35], foreL: [-1.1, .4, 0], thigh: [-.05, .16, .16], shin: [.1, 0, 0], foot: [0, .2, 0], chest: [-.1, 0, 0], head: [-.18, 0, 0] },
  };

  // ===================== Màu =====================
  const NUOC = { // nước sơn phủ lên phần giáp trắng / xám của cơ giáp
    goc: ['Nguyên bản', { main: '#eef0f4', sub: '#2c3f8c', acc: '#ffb52e', eye: '#58ffc0' }], den: ['Đen', { main: '#2a2d37', sub: '#14151b', acc: '#ff9a3c', eye: '#ff5a3c', t: '#3a3f4d' }], do: ['Đỏ', { main: '#c4212c', sub: '#4a1218', acc: '#ffc24a', eye: '#ffe07a', t: '#e03038' }], vang: ['Vàng kim', { main: '#d9a53a', sub: '#6b4a12', acc: '#fff0b8', eye: '#7df0ff', t: '#ffc24a' }], lam: ['Xanh', { main: '#2f6fe0', sub: '#e4e8f0', acc: '#ffc42e', eye: '#7df0ff', t: '#4688ff' }],
  };
  const SONMH = { goc: ['Đen cam', '#0b0c0f', '#f04a08'], do: ['Đỏ', '#b40d14', '#15161a'], vang: ['Vàng', '#e8a800', '#15161a'], lam: ['Xanh dương', '#0d3fb8', '#e9edf3'], trang: ['Trắng', '#dfe3e8', '#c21018'], xam: ['Xám xi măng', '#6d7479', '#e0a010'], luc: ['Xanh lá', '#0c5a32', '#e6c200'] };
  const MECH = { unicorn: 'Unicorn', nu: 'Nu', bael: 'Bael' }, XE = { bugatti: 'Bugatti Chiron', porsche: 'Porsche GT4' };
  Object.assign(K, { dress, POSE, tai, diem, mat, NUOC, SONMH, MECH, XEMH: XE, nuoc: (k) => (NUOC[k] || NUOC.goc)[1], tint: (k) => { const n = (NUOC[k] || NUOC.goc)[1]; return n.t ? K.lin(n.t) : null; } });
})();
