// Mặt nước: hồ đêm nhìn ngang. Sóng lan tính bằng phương trình sóng trên lưới, phản chiếu trời, trăng, núi và hoa đăng theo tia thật.
'use strict';
CGLive.add('water', (() => {
  const { FS_QUAD, rgb, HASH } = CGLive.kit, { min, max, sin, cos, abs, hypot, random: R } = Math;
  // tên · đỉnh trời · giữa · chân trời · núi xa · núi gần · trăng / mặt trời · nước sâu · bán kính · sao · nền giao diện · nhấn · sáng?
  const SKY = {
    trang: ['Đêm trăng', '#030818', '#0c2044', '#35598c', '#1c3558', '#050b18', '#fff3d6', '#04101f', .043, 1, '#060d1b', '#9cc4ff', false],
    hoang: ['Hoàng hôn', '#1c1440', '#8c3868', '#ffa45c', '#6d3560', '#180b22', '#ffe0a0', '#1a0d28', .062, .35, '#160c20', '#ffb27a', false],
    suong: ['Sương sớm', '#c9dbe4', '#e2e9e8', '#fbeedd', '#b6c9d1', '#75909c', '#fffaf0', '#a9c2cb', .050, 0, '#eaf1f2', '#25697c', true],
  };
  const sky = (o) => SKY[o.sky] || SKY.trang, HZ = .4, X = 12.4, Z0 = 1.45, ZD = 7.25, GW = 768, GH = 448, NL = 9;
  return {
    name: 'Mặt nước', calm: 56, def: { sky: 'trang', wave: 1, lamp: true, trail: true },
    note: 'Rê chuột trên mặt hồ để rẽ nước, bấm để ném một viên sỏi. Vòng sóng lan ra, dội vào nhau và làm vỡ bóng trăng.',
    ui: [{ t: 'dots', k: 'sky', l: 'Bầu trời', m: SKY, repaint: true }, { t: 'range', k: 'wave', l: 'Sóng', lo: 0, hi: 2, st: .1 }, { t: 'switch', k: 'lamp', l: 'Hoa đăng' }, { t: 'switch', k: 'trail', l: 'Chuột rẽ nước' }],
    swatch: (v) => `linear-gradient(180deg, ${v[2]}, ${v[3]} 55%, ${v[7]} 57%)`,
    tone: (o) => { const s = sky(o); return [s[10], s[11], s[3], s[12]]; },
    make(S) {
      const { gl, prog, uni, drawQuad, ftex } = S;
      const NO = 'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){float s=0.,w=.5;for(int i=0;i<6;i++){s+=w*n(p);p=mat2(.8,.6,-.6,.8)*p*2.03+9.;w*=.5;}return s;}\n';
      // trời + núi: vẽ một lần. trục y = độ cao so với chân trời (0..1 ứng với 0..HZ chiều cao màn hình); kênh a = chỗ trống để trăng lọt qua
      const SK = prog(FS_QUAD, HASH + NO + `in vec2 v;out vec4 o;uniform vec3 uTop,uMid,uHor,uFar,uNear;uniform float uA,uStar,uLight;
        void main(){ float e=v.y*${HZ.toFixed(2)},x=(v.x-.5)*uA; vec3 k=mix(uHor,uMid,smoothstep(0.,.42,v.y)); k=mix(k,uTop,smoothstep(.3,1.,v.y));
          float c=fb(vec2(x*2.2,e*13.)+4.),c2=smoothstep(.5,.85,c)*smoothstep(1.,.35,v.y); k=mix(k,mix(uHor,vec3(1.),.25*uLight),c2*.38);
          vec2 g=vec2(x,e)*230.; float s=h2(floor(g)); vec2 f=fract(g)-.5-(vec2(h2(floor(g)+3.),h2(floor(g)+7.))-.5)*.6; k+=uStar*step(.988,s)*exp(-dot(f,f)*34.)*(.25+1.1*h2(floor(g)+11.))*smoothstep(.12,.5,v.y)*smoothstep(1.,.95,v.y)*(1.-c2);
          float open=1.; for(int i=0;i<4;i++){ float q=float(i)/3.,fr=mix(1.5,3.4,q),h=mix(.165,.030,q)*(.42+1.05*fb(vec2(x*fr+q*37.+2.,q*9.)))+ (i==3?.010*n(vec2(x*210.,1.))+.012*n(vec2(x*70.,5.)):.0025*n(vec2(x*120.,q*50.))); float m=smoothstep(h+.0016,h-.0016,e); vec3 mk=mix(uFar,uNear,pow(q,1.25)); mk=mix(mk,uHor,(1.-q)*.42*smoothstep(h*.9,0.,e)); k=mix(k,mk,m); open*=1.-m; }
          float cell=floor(x*46.),r=h2(vec2(cell,2.)); vec2 l=vec2((fract(x*46.)-.5-(h2(vec2(cell,9.))-.5)*.8)/46.,e-.006-.012*h2(vec2(cell,5.))); k+=vec3(1.,.62,.26)*step(.80,r)*exp(-dot(l,l)*330000.)*1.6*(1.-uLight); o=vec4(k,open); }`);
      const SIM = prog(FS_QUAD, `in vec2 v;out vec4 o;uniform sampler2D uX;uniform vec4 uD[12];uniform float uK;
        void main(){ vec2 e=1./vec2(${GW}.,${GH}.),c=texture(uX,v).xy; float s=texture(uX,v+vec2(e.x,0)).x+texture(uX,v-vec2(e.x,0)).x+texture(uX,v+vec2(0,e.y)).x+texture(uX,v-vec2(0,e.y)).x; float dg=texture(uX,v+e).x+texture(uX,v-e).x+texture(uX,v+vec2(e.x,-e.y)).x+texture(uX,v+vec2(-e.x,e.y)).x;
          float h=(2.*c.x-c.y+.30*((s*4.+dg-20.*c.x)/6.)); h=mix(h,c.x,.006)*.9935; vec2 w=vec2((v.x-.5)*${X.toFixed(1)},v.y*${ZD.toFixed(2)}+${Z0.toFixed(2)}); for(int i=0;i<12;i++){ if(uD[i].w==0.) continue; vec2 d=w-uD[i].xy; float q=dot(d,d)/(uD[i].z*uD[i].z); if(q<9.) h+=uD[i].w*(1.-q)*exp(-q); }
          vec2 b=min(v,1.-v)*vec2(${GW}.,${GH}.); h*=min(1.,.93+min(b.x,b.y)*.004); o=vec4(h,c.x,0.,1.); }`);
      const MAIN = prog(FS_QUAD, HASH + `in vec2 v;out vec4 o;uniform sampler2D uSky,uH;uniform float uA,uT,uH1,uWave,uLight,uRad,uRain,uGlow,uGust;uniform vec2 uMoon,uPar;uniform vec3 uMc,uDeep,uHor,uTint;uniform float uTk;uniform vec4 uL[${NL}];
        float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
        vec4 sk(float x,float e){ return texture(uSky,vec2(x/uA*.96+.5+uPar.x,clamp(e/${HZ.toFixed(2)},.004,.996))); }
        vec3 disc(vec2 p){ vec2 d=p-uMoon; float r=length(d)/uRad; float m=smoothstep(1.03,.97,r),t=0.,am=.55; vec2 mp=d/uRad*1.7+vec2(7.3,2.1); for(int i=0;i<5;i++){ t+=am*nz(mp); mp=mat2(.8,.6,-.6,.8)*mp*2.1+3.7; am*=.5; }  float lim=sqrt(max(0.,1.-r*r)); return uMc*(m*(.80+.28*lim-.20*smoothstep(.44,.74,t)*step(uRad,.055)*(1.-uLight))+ (exp(-max(r-1.,0.)*1.7)*.34+.17*exp(-r*.33)+.10*exp(-r*.11))*uGlow*(uLight>.5?.42:1.)*(1.-m)); }
        void main(){ float y=1.-v.y,x=(v.x-.5)*uA; vec3 k; float e=${HZ.toFixed(2)}-y;
          if(e>0.){ vec4 s=sk(x,e); k=s.rgb+disc(vec2(x,e))*mix(.10,1.,s.a); }
          else { float d=max(-e,.0012),z=1./d,wx=x*z,ft=z*z*uH1; vec2 p=vec2(wx,z),g=vec2(0.); float lost=0.;
            for(int i=0;i<8;i++){ float a=1.57+(h1(float(i)*3.1)-.5)*2.5,f=2.1*pow(1.62,float(i)),am=.030/pow(1.36,float(i)); vec2 q=vec2(cos(a),sin(a)); float ph=dot(q,p)*f+uT*sqrt(f)*1.25+nz(p*.35+float(i)*5.)*5.,fd=exp(-f*ft*.9); g+=q*cos(ph)*am*fd; lost+=am*am*(1.-fd*fd); }
            float pt=.55+.9*nz(p*vec2(.33,.6)+uT*.05); g*=uWave*pt*uGust; lost=sqrt(lost)*uWave*uGust;
            vec2 u=vec2(wx/${X.toFixed(1)}+.5,(z-${Z0.toFixed(2)})/${ZD.toFixed(2)}),c=1./vec2(${GW}.,${GH}.); float edge=smoothstep(0.,.06,u.x)*smoothstep(1.,.94,u.x)*smoothstep(1.,.8,u.y); if(edge>0.&&u.y>-.02) g+=vec2(texture(uH,u+vec2(c.x,0)).x-texture(uH,u-vec2(c.x,0)).x,texture(uH,u+vec2(0,c.y)).x-texture(uH,u-vec2(0,c.y)).x)*15.*edge*exp(-ft*3.);
            vec3 N=normalize(vec3(-g.x,1.,-g.y)),V=normalize(vec3(x,-d,1.)),r=reflect(V,N); r.y=abs(r.y); vec2 q=r.xy/max(r.z,.08); float bl=lost*.9+.004; vec3 s=(sk(q.x,q.y).rgb*2.+sk(q.x,q.y+bl).rgb+sk(q.x+bl*.3,max(0.,q.y-bl*.7)).rgb)*.25;
            float fr=.02+.98*pow(1.-max(0.,dot(N,-V)),5.); fr=mix(.40,1.,smoothstep(0.,.62,fr)); vec3 deep=uDeep*(.8+.8*max(0.,N.z*3.+.3)); k=mix(deep,s,fr*mix(.92,.80,uLight));
            vec2 md=q-uMoon; float wy=uRad*1.1+lost*1.7,wx2=uRad*.72+lost*.30; float sp=exp(-md.x*md.x/(wx2*wx2)-md.y*md.y/(wy*wy)); k+=uMc*(sp*1.05*min(1.,uRad/wx2*1.25)+exp(-length(md)*4.5)*.10)*fr*uGlow*(uLight>.5?.6:1.);
            for(int i=0;i<${NL};i++){ if(uL[i].w<=0.) continue; vec3 w=vec3(uL[i].x-wx,.085,uL[i].y-z); float t=dot(w,r),dd=dot(w,w)-t*t,wd=.040+lost*.55; k+=vec3(1.,.50,.17)*uL[i].w*step(0.,t)*(exp(-dd/(wd*wd))*.95+exp(-dd*30.)*.13)*(.55+.45*fr); }
            k=mix(k,uHor,exp(-d*46.)*.55); }
          if(uRain>.01){ float s=0.; for(int i=0;i<3;i++){ float f=float(i); vec2 q=vec2((v.x*uA+v.y*.10)*(58.+f*46.),v.y*(2.4+f*1.3)+uTk*(4.6+f*1.6)); vec2 id=floor(q); q.y+=h1(id.x+f*17.)*9.; id=floor(q); vec2 fq=fract(q); s+=step(1.-.24*uRain,h2(id+f*31.))*smoothstep(.5,.40,abs(fq.x-.5)*(6.+f*2.))*fq.y*(1.-fq.y)*(1.1-f*.28); } k+=mix(uHor,vec3(1.),.4)*s*(uLight>.5?.5:.38); }
          float lm=dot(k,vec3(.3,.59,.11)); k=mix(k,uTint*(lm*1.5+.02),uTint.x+uTint.y+uTint.z>0.?uGust*0.+clamp(length(uTint)*.62,0.,.86):0.); vec2 c=v-.5; k*=1.-dot(c,c)*.5*(1.-uLight*.8); k+=(h2(v*vec2(917.,731.))-.5)/255.; o=vec4(k,1.); }`);
      const LP = prog(`in vec4 aP;uniform float uA,uH;out float vK;void main(){ float z=aP.y,d=1./z; vec2 s=vec2(aP.x/z/uA*2.,1.-2.*(${HZ.toFixed(2)}+d*(1.-.075))); gl_Position=vec4(s+vec2(0.,aP.z),0,1); gl_PointSize=min(400.,uH*.52*d); vK=aP.w; }`, `in float vK;uniform vec3 uC;out vec4 o;
        void main(){ vec2 q=gl_PointCoord*2.-1.; q.y=-q.y; float r=length(q); vec3 k=vec3(0.); float a=0.; for(int j=0;j<5;j++){ int i=j==0?-2:j==1?2:j==2?-1:j==3?1:0; float f=float(i),an=f*.46; vec2 p=q-vec2(f*.085,-.16+abs(f)*.012); p=mat2(cos(an),sin(an),-sin(an),cos(an))*p; p.y-=.085; float m=smoothstep(1.05,.92,length(p/vec2(.075*(1.-.35*smoothstep(0.,.16,p.y)),.155))); vec3 c=mix(vec3(1.,.72,.34),vec3(.86,.22,.30),smoothstep(-.12,.15,p.y))*(.72+.28*float(j==4))*(1.-.28*smoothstep(.02,.075,abs(p.x))); k=mix(k,c,m); a=max(a,m); }
          vec2 l=(q-vec2(0.,.03))/vec2(.035,.075); float fl=exp(-dot(l,l)*1.6); k+=vec3(1.,.86,.5)*fl*1.1; vec3 g=uC*(exp(-r*r*7.)*.42+exp(-r*3.2)*.16)*smoothstep(1.,.55,r); o=vec4((k*a+vec3(1.,.8,.45)*fl*(1.-a)+g)*vK,a*vK); }`);
      const DR = prog('in vec3 aP;uniform float uK;out float a;void main(){a=aP.z;gl_Position=vec4(aP.x*2.-1.,1.-aP.y*2.,0,1);gl_PointSize=uK;}', 'in float a;uniform vec3 uC;out vec4 o;void main(){vec2 q=gl_PointCoord-.5;o=vec4(uC*exp(-dot(q,q)*22.)*a,0.);}');
      let sk = null, A = ftex(GW, GH, 'rg'), B = ftex(GW, GH, 'rg'), q = [], spl = [], acc = 0, em = 0, last = null, moon = null, par = 0, tk = 0, dirty = true, first = true; const lb = gl.createBuffer(), lv = gl.createVertexArray();
      const lamps = Array.from({ length: NL }, (_, i) => ({ x: [1.5, 2.9, .7, 4.1, -1.4, 2.1, -3.2, 5.2, 3.4][i], z: [3.3, 5.2, 6.6, 7.4, 5.4, 2.55, 7.2, 5.9, 3.9][i], vx: 0, vz: 0, k: 0, ph: i * 1.7 }));
      const put = (x, z, r, a) => { if (z > Z0 - .1 && z < Z0 + ZD && abs(x) < X / 2) q.push([x, z, r, a]); }, world = (x, y) => { const d = y - HZ; if (d < .115) return null; const z = 1 / d; return [(x - .5) * S.w / S.h * z, z]; };
      const splash = (x, y, p) => { for (let i = 0; i < 18 * p; i++) { const a = -Math.PI / 2 + (R() - .5) * 1.5, v = (.12 + R() * .32) * p; spl.push({ x, y, vx: cos(a) * v * .55, vy: sin(a) * v, y0: y, t: 0 }); } };
      const stone = (x, y, p) => { const w = world(x, max(y, HZ + .13)); if (!w) return; put(w[0], w[1], .055 + .035 * p, -.62 * p); splash(x, max(y, HZ + .13), min(1.4, p)); for (const l of lamps) { const dx = l.x - w[0], dz = l.z - w[1], d = hypot(dx, dz) + .2; if (d < 3) { l.vx += dx / d * .32 * p / d; l.vz += dz / d * .32 * p / d; } } };
      const sim = () => { const u = new Float32Array(48); q.splice(0, 12).forEach((d, i) => u.set(d, i * 4)); u.n = 4; gl.bindFramebuffer(gl.FRAMEBUFFER, B.f); gl.viewport(0, 0, GW, GH); uni(SIM, { uX: { tex: A.t, i: 0 }, uD: u }); drawQuad(SIM); [A, B] = [B, A]; };
      const drive = (dt) => {
        const a = S.anchor || { x: .75, y: .3 }, M = S.mode, asp = S.w / S.h; em -= dt; tk += dt;
        if (M === 'think') { if (em < 0) { em = 1.25; const w = world(a.x, .60); put(w[0], w[1], .09, -.5); } }
        else if (M === 'write') { if (em < 0) { em = .26; drive.i = ((drive.i || 0) + 1) % 11; const u = drive.i / 10, w = world(a.x + (u - .5) * .30, .66 + .03 * sin(u * 9)); if (drive.i < 10) put(w[0], w[1], .05, -.42); } }
        else if (M === 'edit' || M === 'run') { const n = M === 'edit' ? 58 : 20; drive.r = (drive.r || 0) + dt * n; while (drive.r > 1) { drive.r--; const z = Z0 + .2 + Math.pow(R(), 1.5) * 5.4; put((R() - .5) * asp * z, z, .036 + R() * .016, -.22 - R() * .2); } }
        else if (em < 0) { em = 2.2 + R() * 3.2; const z = 2.2 + R() * 4; put((R() - .3) * asp * z * .9, z, .045, -.2); }
        for (const s of S.shocks) if (!s.done) { s.done = true; if (S.win > .9) { const w = world(a.x, .62); put(w[0], w[1], .2, -1.2); } else stone(s.x, s.y, .5 + s.p * .6); }
        const m = S.m, w = world(m.x, m.y); if (w && last && S.o.trail && m.on > .05) { const d = hypot(w[0] - last[0], w[1] - last[1]); if (d > .012) { const n = min(5, Math.ceil(d / .07)); for (let i = 1; i <= n; i++) put(last[0] + (w[0] - last[0]) * i / n, last[1] + (w[1] - last[1]) * i / n, .04, -min(.12, d * .8) * 1.1); } } last = w;
        lamps.forEach((l, i) => { const on = S.md.wait > .05 ? S.md.wait : 0, base = S.o.lamp && i < 4 ? .85 : 0; l.k += (max(base, on) - l.k) * min(1, dt * 1.6); l.vx *= Math.exp(-dt * .9); l.vz *= Math.exp(-dt * .9); l.x += (l.vx - .035 - S.md.edit * .05) * dt; l.z += (l.vz + sin(tk * .2 + l.ph) * .02) * dt; l.z = min(7.8, max(2.3, l.z)); const lim = l.z * asp * .5 + .5; if (l.x < -lim) { l.x = lim; l.k = 0; } if (l.x > lim + .1) l.x = lim; if (l.k > .05 && R() < dt * .5) put(l.x, l.z, .05, -.07); });
        for (const p of spl) { p.t += dt; p.vy += dt * .95; p.x += p.vx * dt * S.h / S.w; p.y += p.vy * dt; if (p.vy > 0 && p.y > p.y0 && !p.d) { p.d = 1; const w = world(p.x, p.y0); if (w && R() < .4) put(w[0], w[1], .036, -.12); } } spl = spl.filter((p) => !p.d);
      };
      return {
        veil: false, still() {}, set(p) { if (p.sky) dirty = true; }, resize() { dirty = true; },
        send(p) { const a = S.anchor || { x: .75 }; for (let i = 0; i < 4; i++) setTimeout(() => stone(p.x + (a.x - p.x) * (i / 3), .9 - .26 * (i / 3), 1.15 - i * .22), i * 210); }, // ném thia lia từ ô nhập ra xa
        mood(k) { em = 0; if (k === 'error') { const a = S.anchor || { x: .75 }; for (let i = 0; i < 5; i++) stone(a.x + (R() - .5) * .3, .56 + R() * .25, 1); } },
        frame() {
          const K = sky(S.o), asp = S.w / S.h, a = S.anchor || { x: .75, y: .3 }; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); S.hue = rgb(K[11]);
          if (dirty) { dirty = false; if (sk) sk.free(); sk = S.tex(S.w, Math.round(S.h * HZ), gl.LINEAR); gl.viewport(0, 0, sk.w, sk.h); uni(SK, { uTop: rgb(K[1]), uMid: rgb(K[2]), uHor: rgb(K[3]), uFar: rgb(K[4]), uNear: rgb(K[5]), uA: asp, uStar: K[9], uLight: K[12] ? 1 : 0 }); drawQuad(SK); }
          if (first) { first = false; const w = world(a.x, .66); put(w[0], w[1], .11, -.9); for (let i = 0; i < 70; i++) sim(); lamps.forEach((l, i) => { l.k = S.o.lamp && i < 4 ? .85 : 0; }); put(w[0] - .7, w[1] + 1.2, .07, -.5); for (let i = 0; i < 40; i++) sim(); }
          if (S.dt) { const d = S.dt; S.dt = 0; drive(d * (S.o.speed || 1)); acc = min(acc + d * (S.o.speed || 1), .08); while (acc > 1 / 60) { acc -= 1 / 60; sim(); } par += ((.5 - S.m.x) * .012 - par) * min(1, d * 2); }
          const to = [(a.x - .5) * asp, a.hero ? .235 : .25]; if (!moon) moon = to; moon = moon.map((v, i) => v + (to[i] - v) * .06); const L = new Float32Array(NL * 4); lamps.forEach((l, i) => L.set([l.x, l.z, 0, l.k * (.86 + .14 * sin(tk * 7 + l.ph * 9) * sin(tk * 3.1 + l.ph))], i * 4)); L.n = 4;
          const b = max(S.md.bad, S.flash), w = S.md.wait * .35, ti = b > .02 ? [1.15 * b * 1.2, .16 * b, .18 * b] : [w, w * .62, w * .2];
          gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); uni(MAIN, { uSky: { tex: sk.t, i: 0 }, uH: { tex: A.t, i: 1 }, uA: asp, uT: S.t, uTk: tk, uH1: 1 / S.h, uWave: S.o.wave, uGust: 1 + S.md.edit * .55 + b * .9, uLight: K[12] ? 1 : 0, uRad: K[8], uRain: S.md.edit, uGlow: 1 + S.win * .9 + S.md.think * .28 * sin(S.clock * 2.4), uMoon: moon, uPar: [par, 0], uMc: rgb(K[6]), uDeep: rgb(K[7]), uHor: rgb(K[3]), uTint: ti, uL: L }); drawQuad(MAIN);
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(lv); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.enableVertexAttribArray(0);
          const P = lamps.map((l, i) => [l.x, l.z, sin(tk * 1.3 + l.ph) * .0016, L[i * 4 + 3]]).filter((l) => l[3] > .02).sort((x, y) => y[1] - x[1]); if (P.length) { gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P.flat()), gl.DYNAMIC_DRAW); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); uni(LP, { uA: asp, uH: S.h, uC: [1, .5, .18] }); gl.drawArrays(gl.POINTS, 0, P.length); }
          if (spl.length) { gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spl.flatMap((p) => [p.x, p.y, max(0, .8 - p.t * .5)])), gl.DYNAMIC_DRAW); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); uni(DR, { uK: max(3, S.h * .006), uC: K[12] ? [.95, .98, 1] : rgb(K[6]) }); gl.drawArrays(gl.POINTS, 0, spl.length); }
          gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
        },
      };
    },
  };
})());
