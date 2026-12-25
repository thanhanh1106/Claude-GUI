// Mực loang: mô phỏng chất lỏng thật trên GPU (đẩy theo dòng, xoáy, giữ thể tích). Con trỏ khuấy mực, bấm để nhỏ giọt.
'use strict';
CGLive.add('ink', (() => {
  const { FS_QUAD, rgb, HASH } = CGLive.kit, { min, max, sin, cos, PI, round, random: R } = Math;
  // tên · nền · ba màu mực · màu nhấn · nền sáng (mực thấm giấy) hay tối (mực phát sáng trong nước)
  const TONES = {
    giay: ['Mực tàu trên giấy dó', '#f3ede0', ['#15171d', '#2c3a55', '#b5301f'], '#a8321f', true],
    lam: ['Men lam', '#f1f5fa', ['#16348a', '#3b6fc4', '#0b1d52'], '#1f4bb0', true],
    dem: ['Mực đêm', '#05070f', ['#3f6bff', '#d9409f', '#22c9c0'], '#8fb0ff', false],
    lua: ['Khói lửa', '#0b0504', ['#ff6a24', '#ffb84d', '#a32e6b'], '#ffb066', false],
  };
  const tone = (o) => TONES[o.tone] || TONES.giay;
  return {
    name: 'Mực loang', TONES, def: { tone: 'giay', curl: 1, wet: 1, trail: true },
    note: 'Mực loang trong nước, tính bằng mô phỏng chất lỏng nên không lần nào giống lần nào. Rê chuột để khuấy, bấm vào chỗ trống để nhỏ giọt, giữ lâu thì giọt to hơn.',
    ui: [{ t: 'dots', k: 'tone', l: 'Màu mực', m: TONES, repaint: true }, { t: 'range', k: 'curl', l: 'Độ xoáy', lo: 0, hi: 2, st: .1 }, { t: 'range', k: 'wet', l: 'Lâu phai', lo: .3, hi: 2, st: .1 }, { t: 'switch', k: 'trail', l: 'Chuột ra mực' }],
    swatch: (v) => `linear-gradient(135deg, ${v[1]} 38%, ${v[2][0]} 40%, ${v[2][2]})`,
    tone: (o) => { const t = tone(o); return [t[1], t[3], t[2][0], t[4]]; },
    make(S) {
      const { gl, prog, uni, drawQuad, ftex } = S, Q = (f) => prog(FS_QUAD, 'in vec2 v;out vec4 o;' + f);
      const SP = Q('uniform sampler2D uX;uniform vec2 uP;uniform float uA,uR;uniform vec3 uC;uniform float uRag;void main(){vec2 d=(v-uP)*vec2(uA,1.);float an=atan(d.y,d.x),r=length(d)*(1.+uRag*(.16*sin(an*3.+uP.x*40.)+.10*sin(an*7.+uP.y*50.)+.06*sin(an*13.+uP.x*90.)));o=vec4(texture(uX,v).xyz+uC*exp(-r*r/(uR*uR)),1.);}');
      const RAD = Q('uniform sampler2D uX;uniform vec2 uP;uniform float uA,uR,uK;void main(){vec2 d=(v-uP)*vec2(uA,1.);float r=length(d)+1e-4;o=vec4(texture(uX,v).xy+d/r*uK*(r/uR)*exp(-r*r/(uR*uR)),0.,1.);}');
      const ADV = Q('uniform sampler2D uV,uX;uniform float uA,uDt,uF;void main(){vec2 c=v-uDt*texture(uV,v).xy*vec2(1./uA,1.);o=vec4(texture(uX,c).xy*uF,0.,1.);}');
      // mực dùng nội suy bậc ba cho sợi mảnh không bị nhoè dần
      const ADD = Q(`uniform sampler2D uV,uX;uniform vec2 uS;uniform float uA,uDt,uF,uDf;
        void main(){ vec2 c=(v-uDt*texture(uV,v).xy*vec2(1./uA,1.))*uS,f=floor(c-.5)+.5,t=c-f,w0=t*(-.5+t*(1.-.5*t)),w1=1.+t*t*(-2.5+1.5*t),w2=t*(.5+t*(2.-1.5*t)),w3=t*t*(-.5+.5*t),w12=w1+w2,p0=(f-1.)/uS,p3=(f+2.)/uS,p12=(f+w2/w12)/uS;
          vec3 k=texture(uX,vec2(p12.x,p0.y)).xyz*w12.x*w0.y+texture(uX,vec2(p0.x,p12.y)).xyz*w0.x*w12.y+texture(uX,p12).xyz*w12.x*w12.y+texture(uX,vec2(p3.x,p12.y)).xyz*w3.x*w12.y+texture(uX,vec2(p12.x,p3.y)).xyz*w12.x*w3.y; float s=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
          vec3 a=texture(uX,(f+vec2(0,0))/uS).xyz,b=texture(uX,(f+vec2(1,0))/uS).xyz,d=texture(uX,(f+vec2(0,1))/uS).xyz,e=texture(uX,(f+vec2(1,1))/uS).xyz; o=vec4(clamp(k/s,min(min(a,b),min(d,e)),max(max(a,b),max(d,e))),1.); vec2 h=1.5/uS; vec3 m=.25*(texture(uX,c/uS+vec2(h.x,0)).xyz+texture(uX,c/uS-vec2(h.x,0)).xyz+texture(uX,c/uS+vec2(0,h.y)).xyz+texture(uX,c/uS-vec2(0,h.y)).xyz); o.xyz=max(vec3(0.),mix(o.xyz,m,uDf)*uF-uDt*.004); }`);
      const NB = 'uniform vec2 uS;uniform sampler2D uX,uY;\n#define N(T,x,y) texture(T,v+vec2(x,y)/uS)\n';
      const CU = Q(NB + 'void main(){o=vec4(.5*(N(uX,1,0).y-N(uX,-1,0).y-N(uX,0,1).x+N(uX,0,-1).x),0,0,1);}');
      const VO = Q(NB + 'uniform float uE,uDt;void main(){float L=abs(N(uY,-1,0).x),r=abs(N(uY,1,0).x),T=abs(N(uY,0,1).x),B=abs(N(uY,0,-1).x),c=texture(uY,v).x;vec2 f=vec2(T-B,L-r);f/=length(f)+1e-5;o=vec4(clamp(texture(uX,v).xy+f*c*uE*uDt,-4.,4.),0,1);}');
      const DV = Q(NB + 'void main(){vec2 c=texture(uX,v).xy,q=1./uS;float L=v.x<q.x?-c.x:N(uX,-1,0).x,r=v.x>1.-q.x?-c.x:N(uX,1,0).x,B=v.y<q.y?-c.y:N(uX,0,-1).y,T=v.y>1.-q.y?-c.y:N(uX,0,1).y;o=vec4(.5*(r-L+T-B),0,0,1);}');
      const PR = Q(NB + 'void main(){o=vec4((N(uX,1,0).x+N(uX,-1,0).x+N(uX,0,1).x+N(uX,0,-1).x-texture(uY,v).x)*.25,0,0,1);}');
      const GR = Q(NB + 'void main(){o=vec4(texture(uX,v).xy-.5*vec2(N(uY,1,0).x-N(uY,-1,0).x,N(uY,0,1).x-N(uY,0,-1).x),0,1);}');
      // vân giấy: vẽ một lần. r = sần, g = sợi giấy
      const PA = prog(FS_QUAD, HASH + `in vec2 v;out vec4 o;uniform vec2 uRes;float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
        float fb(vec2 p){float s=0.,w=.5;for(int i=0;i<5;i++){s+=w*n(p);p=mat2(.8,.6,-.6,.8)*p*2.03+9.;w*=.5;}return s;}
        void main(){ vec2 p=v*uRes; float g=fb(p*.09)*.6+n(p*.55)*.4, fi=0.; for(int i=0;i<4;i++){ float a=float(i)*.83+.4; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p; q.y+=fb(q*.012+float(i)*7.)*46.; float row=floor(q.y/13.),x=h2(vec2(row,floor(q.x/170.)+float(i)*31.)); float d=abs(fract(q.y/13.)-.5)*13.; fi+=smoothstep(1.1,.2,d)*step(.93,x)*smoothstep(0.,.2,fract(q.x/170.))*smoothstep(1.,.8,fract(q.x/170.)); } o=vec4(g,clamp(fi,0.,1.),fb(p*.006),1.); }`);
      const SH = prog(FS_QUAD, `in vec2 v;out vec4 o;uniform sampler2D uD,uG;uniform vec2 uS;uniform vec3 uBg;uniform float uLight;uniform vec4 uWash;
        void main(){ vec3 g=texture(uG,v).xyz; vec2 e=1.6/uS; vec2 q=v+(g.x-.5)*e*2.2*uLight; vec3 d=texture(uD,q).xyz; vec3 l=texture(uD,q-vec2(e.x,0)).xyz,r=texture(uD,q+vec2(e.x,0)).xyz,b=texture(uD,q-vec2(0,e.y)).xyz,t=texture(uD,q+vec2(0,e.y)).xyz; vec2 gr=vec2(dot(r-l,vec3(.333)),dot(t-b,vec3(.333)));
          if(uLight>.5){ vec3 av=(l+r+b+t)*.25; vec3 w=max(vec3(0.),d+max(d-av,0.)*5.*smoothstep(0.,.5,dot(d,vec3(.333)))); float th=1.-exp(-dot(d,vec3(.7))); w*=.80+.42*g.x+.35*g.y*th; vec3 pa=uBg*(1.-.045*(g.x-.5)-.05*g.y-.05*(g.z-.5)); pa*=1.-.10*pow(length((v-.5)*vec2(1.1,1.)),2.6); o=vec4(pa*exp(-w)-uWash.rgb*0.,1.); }
          else { float lum=dot(d,vec3(.333)); vec3 n=normalize(vec3(-gr*2.6,.55)); float df=clamp(dot(n,normalize(vec3(-.45,.7,.62))),0.,1.); vec3 k=d*(.42+.95*df); k+=pow(max(0.,n.y*.75+n.z*.2),9.)*smoothstep(.12,.8,lum)*.22; k=k/(1.+.62*k); vec3 bg=uBg*(1.+.5*(1.-v.y)); bg*=1.+(g.z-.5)*.7; float z=length(v-.5); o=vec4((bg+k)*(1.-.35*z*z),1.); } }`);
      let V, V2, P, P2, C, DI, D, D2, G, sz = [1, 1], ds = [1, 1], asp = 1, first = true, next = 0, em = 0, wt = 0, tk = 0, queue = [], last = [0.5, 0.5], hue = 0, clock = 0;
      const pass = (Pg, to, o) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : S.w, to ? to.h : S.h); uni(Pg, o); drawQuad(Pg); }, T = (x, i) => ({ tex: x.t, i });
      const isL = () => tone(S.o)[4];
      // màu mực: giấy thì là độ hút sáng, nền tối thì là ánh sáng
      const dye = (c, k) => { const q = (S.md.bad > .05 || S.flash > .05) && c !== 'x' ? [.95, .1, .12] : S.md.wait > .3 ? [1, .62, .14] : typeof c === 'string' && c[0] === '#' ? rgb(c) : rgb(tone(S.o)[2][(c | 0) % 3]); return isL() ? q.map((v) => -Math.log(max(.02, v * .97)) * k * .62) : q.map((v) => v * v * k * 1.9); };
      const splat = (x, y, vx, vy, c, k, r, rag = 0) => { y = 1 - y; if (vx || vy) { pass(SP, V2, { uX: T(V, 0), uP: [x, y], uA: asp, uR: r * 1.5, uC: [vx, -vy, 0], uRag: 0 }); [V, V2] = [V2, V]; } if (k) { pass(SP, D2, { uX: T(D, 0), uP: [x, y], uA: asp, uR: r, uC: dye(c, k), uRag: rag }); [D, D2] = [D2, D]; } };
      const burst = (x, y, k, r) => { pass(RAD, V2, { uX: T(V, 0), uP: [x, 1 - y], uA: asp, uR: r, uK: k }); [V, V2] = [V2, V]; };
      const drop = (x, y, c, p = 1) => { splat(x, y, (R() - .5) * .12, (R() - .5) * .12, c, 1.25 * p, .026 + .03 * p, .9); burst(x, y, .3 * p, .04 + .05 * p); for (let i = 0; i < 6; i++) { const a = R() * 6.28, q = (.05 + R() * .06) * p; splat(x + cos(a) * q / asp, y + sin(a) * q, cos(a) * .34 * p, sin(a) * .34 * p, c, .55 * p, .006 + R() * .011, .8); } };
      const A = () => S.anchor || { x: .72, y: .45, s: .6 };
      const step = (dt) => {
        pass(CU, C, { uS: sz, uX: T(V, 0) }); pass(VO, V2, { uS: sz, uX: T(V, 0), uY: T(C, 1), uE: 7 * S.o.curl, uDt: dt }); [V, V2] = [V2, V];
        pass(DV, DI, { uS: sz, uX: T(V, 0) }); for (let i = 0; i < 18; i++) { pass(PR, P2, { uS: sz, uX: T(P, 0), uY: T(DI, 1) }); [P, P2] = [P2, P]; } pass(GR, V2, { uS: sz, uX: T(V, 0), uY: T(P, 1) }); [V, V2] = [V2, V];
        pass(ADV, V2, { uV: T(V, 0), uX: T(V, 0), uA: asp, uDt: dt, uF: Math.exp(-dt * .75) }); [V, V2] = [V2, V]; const fade = (.11 + S.md.edit * .12 + S.md.wait * .12 + S.flash * .12) / S.o.wet; pass(ADD, D2, { uV: T(V, 0), uX: T(D, 1), uS: ds, uA: asp, uDt: dt, uF: Math.exp(-dt * fade), uDf: min(.5, dt * (isL() ? 2.6 : 1.1)) }); [D, D2] = [D2, D];
      };
      const drive = (dt) => {
        const a = A(), rx = a.s * .5 / asp, ry = a.s * .5, M = S.mode; clock += dt; next -= dt; hue += dt * .22;
        while (queue.length && queue[0].t <= clock) queue.shift().f();
        const pen = (x, y, c, k, r) => { const vx = (x - pen.x) * asp / dt, vy = (y - pen.y) / dt; if (pen.x != null && Math.hypot(vx, vy) < 4) splat(x, y, vx * .07, vy * .07, c, k, r); pen.x = x; pen.y = y; };
        if (M === 'think') { tk += dt; for (const s of [0, PI]) { const an = tk * 1.5 + s, q = .62 + .22 * sin(tk * .7); splat(a.x + cos(an) * rx * q, a.y + sin(an) * ry * q, -sin(an) * .34 * dt * 9, cos(an) * .34 * dt * 9, s ? 2 : 0, dt * 4.2, .014 + .006 * sin(tk * 5 + s)); } }
        else if (M === 'write') { em += dt; const w = 3.4, u = (em % w) / w, row = Math.floor(em / w) % 3; if (u < .86) pen(a.x + rx * (-1 + 2.3 * u), a.y + ry * (-.5 + row * .5) + sin(em * 11) * ry * .13 * (.5 + .5 * sin(em * 2.3)) + sin(em * 5) * ry * .05, row === 2 ? 1 : 0, dt * 19, .0085 + .004 * sin(em * 7)); else pen.x = null; }
        else if (M === 'edit' || M === 'run') { if (next < 0) { next = M === 'edit' ? .34 : .5; const x = a.x + (R() - .5) * rx * 2, y = a.y + (R() - .5) * ry * 1.8, an = M === 'run' ? -PI / 2 + (R() - .5) * .3 : R() * 6.28, c = (R() * 3) | 0; for (let i = 0; i < 7; i++) queue.push({ t: clock + i * .022, f: () => splat(x + cos(an) * i * .022 / asp, y + sin(an) * i * .022, cos(an) * .26, sin(an) * .26, c, .5, .011, .5) }); } }
        else if (M === 'wait') { if (next < 0) { next = 1.5; splat(a.x + (R() - .5) * rx * .8, a.y - ry * .7, 0, .42, 0, 1.5, .024, .7); } }
        else if (next < 0) { next = 5.5 + R() * 4; drop(a.x + (R() - .5) * rx * 1.5, a.y + (R() - .5) * ry * 1.5, (R() * 3) | 0, .55 + R() * .5); }
        if (M !== 'write') pen.x = null; { const an = clock * .23; splat(a.x + cos(an) * rx * .7, a.y + sin(an * 1.7) * ry * .7, cos(an * 2.1) * .07 * dt * 9, sin(an * 1.3) * .07 * dt * 9, 0, 0, .12); }
        const m = S.m, vx = (m.x - last[0]) * asp / dt, vy = (m.y - last[1]) / dt, sp = Math.hypot(vx, vy); last = [m.x, m.y]; if (sp > .02 && m.on > .02) { const q = min(1, 1.6 / sp); splat(m.x, m.y, vx * q * .3, vy * q * .3, hue, S.o.trail ? min(.26, sp * .13) : 0, .012 + min(.010, sp * .007)); }
        if (m.down && S.o.trail) splat(m.x, m.y, 0, 0, hue, dt * 3.2, .012 + m.hold * .035, .7);
        for (const s of S.shocks) if (!s.done) { s.done = true; if (S.win < .9) drop(s.x, s.y, hue, .55 + s.p * .45); }
      };
      const pre = () => { first = false; const a = A(), rx = a.s * .5 / asp, ry = a.s * .5; let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 6; i++) { const x = a.x + (r() - .5) * rx * 1.7, y = a.y + (r() - .5) * ry * 1.8, c = [0, 1, 0, 1, 0, 2][i]; drop(x, y, c, .5 + r() * .7); splat(x, y, (r() - .5) * .9, (r() - .5) * .9, c, .2, .04); for (let k = 0; k < 22; k++) step(1 / 40); } next = 2.5; };
      return {
        veil: false,
        resize() { const o = [V, V2, P, P2, C, DI, D, D2, G]; asp = S.w / S.h; sz = [round(176 * asp), 176]; const h = min(720, S.h); ds = [round(h * asp), h]; const old = D; V = ftex(...sz, 'rg'); V2 = ftex(...sz, 'rg'); P = ftex(...sz, 'r'); P2 = ftex(...sz, 'r'); C = ftex(...sz, 'r'); DI = ftex(...sz, 'r'); D = ftex(...ds); D2 = ftex(...ds); G = S.tex(S.w, S.h, gl.LINEAR); pass(PA, G, { uRes: [S.w / S.k, S.h / S.k] }); if (old) pass(ADD, D, { uV: T(V, 0), uX: T(old, 1), uS: [old.w, old.h], uA: asp, uDt: 0, uF: 1, uDf: 0 }); o.forEach((x) => x && x.free()); },
        set(p) { if (p.tone) { first = true; for (const x of [V, V2, D, D2, P]) { gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } } }, still() {},
        mood(k) { next = 0; const a = A(), rx = a.s * .5 / asp, ry = a.s * .5; if (k === 'error') queue.push({ t: 0, f: () => { drop(a.x, a.y, 0, 1.6); burst(a.x, a.y, .8, .14); } }); if (k === 'done') queue.push({ t: 0, f: () => { for (let i = 0; i < 16; i++) { const an = i / 16 * 6.283; splat(a.x + cos(an) * rx * .32, a.y + sin(an) * ry * .32, cos(an) * .6, sin(an) * .6, i % 3, .9, .014, .4); } } }); if (k === 'idle') next = 3; },
        // gửi tin: giọt mực phóng từ ô nhập về chỗ trống
        send(p) { const a = A(), n = 15; for (let i = 0; i < n; i++) queue.push({ t: clock + i * .03, f: () => { const u = i / n, x = p.x + (a.x - p.x) * u, y = p.y + (a.y - p.y) * u - sin(u * PI) * .06; splat(x, y, (a.x - p.x) * asp * .7, (a.y - p.y) * .7, 0, .55 + u * .4, .012 + u * .012, .8); } }); queue.push({ t: clock + n * .03 + .02, f: () => drop(a.x, a.y, 0, 1.2) }); },
        frame() {
          if (first) pre(); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); if (S.dt) { const d = min(S.dt, 1 / 24) * (S.o.speed || 1); drive(d); step(d); } const t = tone(S.o); S.hue = rgb(t[3]); S.dt = 0;
          pass(SH, null, { uD: T(D, 0), uG: T(G, 1), uS: ds, uBg: rgb(t[1]), uLight: t[4] ? 1 : 0, uWash: [0, 0, 0, 0] }); gl.activeTexture(gl.TEXTURE0);
        },
      };
    },
  };
})());
