'use strict';
// Màn chuyển cảnh bằng shader: mỗi kiểu một cách lộ ra (mo), tan đi (tan), phủ lại (phu) và một nhịp bấm (bam).
// Một canvas phủ cửa sổ, chỉ vẽ trong đúng ô đang chuyển, không nhận chuột, nghỉ hẳn khi không có gì chạy.
// tt: thứ tự lộ của từng điểm (0 lộ trước, 1 lộ sau). ph: màu của phần còn che và mép (d = khoảng cách tới mép, 0…W là vùng mép).
window.CGMan = (() => {
  const DAU = `#version 300 es
precision highp float;out vec4 o;uniform vec4 uR;uniform vec2 uV,uG;uniform float uCs,uk,uS,uBo,uD,uT,uZ;uniform int uM;uniform vec3 uP,uA,uB,uE,uI,uL,uW;vec3 gv;
float h1(float n){return fract(sin(n*127.1+3.7)*43758.5453);}float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}vec2 h22(vec2 p){return vec2(h2(p),h2(p+37.7));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float hg(float x){return exp(-x*x);}float ra(float k){k=1.-clamp(k,0.,1.);return 1.-k*k*k;}
float ke(vec2 p,float b,float w){vec2 q=abs(fract(p/b-.5)-.5)*b;return max(smoothstep(w,w*.3,q.x),smoothstep(w,w*.3,q.y));}
vec4 tr(vec4 c,vec3 m,float a){a=clamp(a,0.,1.);return vec4(m*a+c.rgb*(1.-a),a+c.a*(1.-a));}
vec3 vo(vec2 x){vec2 n=floor(x),f=fract(x),id=n;float m=9.,b=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),q=g+h22(n+g)-f;float d=dot(q,q);if(d<m){b=m;m=d;id=n+g;}else if(d<b)b=d;}return vec3(h2(id+uS),sqrt(m),sqrt(b)-sqrt(m));}
float lg(vec2 q){const vec2 s=vec2(1.,1.732);vec2 a=mod(q,s)-s*.5,b=mod(q-s*.5,s)-s*.5,g=dot(a,a)<dot(b,b)?a:b;g=abs(g);return max(g.x,g.x*.5+g.y*.866);}
float b2(vec2 a){a=floor(a);return fract(a.x*.5+a.y*a.y*.75);}float by(vec2 a){return b2(.5*a)*.25+b2(a);}
#define NEN vec4(uP,1.)
#define O(a,b) (step(a,d)*step(d,b))
`;
  const CUOI = `
void main(){vec2 p=vec2(gl_FragCoord.x/uCs,uV.y-gl_FragCoord.y/uCs)-uR.xy;if(uM==2){o=clamp(bam((p-uG)/uZ,uk),0.,1.);return;}
vec2 z=uR.zw,u=p/z,h=z*.5,q=abs(p-h)-h+uBo;float g=length(max(q,0.))+min(max(q.x,q.y),0.)-uBo,m=smoothstep(.6,-.4,g);if(m<=0.){o=vec4(0.);return;}
float k=uM==1?clamp((uk-.24)/.76,0.,1.):uM==3?1.-uk:uk,d=clamp(tt(p,u,z),0.,1.)-mix(-.21,1.03,k);vec4 c=ph(p,u,z,d);o=c*m*(uM==1?smoothstep(0.,.2,uk):1.);}`;
  // mỗi kiểu: [tt, ph, bam, nhịp gấp (số nấc, 0 = trơn)]
  const F = {
    // Kính: các lát kính xếp chéo trượt mở, mép tán sắc
    kinh: [`float s=p.x+p.y*.32,L=z.x+z.y*.32,b=max(46.,L/9.),i=floor(s/b);return (i+fract(s/b)*.55+.3*h1(i+uS))*b/(L+b*.4);`,
      `vec4 c=NEN*smoothstep(0.,.005,d);c=tr(c,vec3(1.,.36,.32),hg((d-.120)/.024)*.62);c=tr(c,vec3(.34,.92,.55),hg((d-.085)/.024)*.62);c=tr(c,vec3(.36,.60,1.),hg((d-.050)/.024)*.62);return tr(c,mix(uA,vec3(1.),uD),hg((d-.012)/.016)*.85);`,
      `float r=length(q),R=6.+ra(k)*46.,a=1.-k;vec4 c=vec4(0.);c=tr(c,vec3(1.,.36,.32),hg((r-R-4.)/2.4)*a);c=tr(c,vec3(.34,.92,.55),hg((r-R)/2.4)*a);c=tr(c,vec3(.36,.60,1.),hg((r-R+4.)/2.4)*a);return tr(c,mix(uA,vec3(1.),uD),hg(r/(8.+12.*k))*a*a*.55);`, 0],
    // Bàn máy: bảng đèn chấm sáng lên rồi tắt
    may: [`vec2 c=floor(p/8.),v=(c*8.+4.)/z;return v.x*.62+v.y*.08+h2(c+uS)*.28;`,
      `float n=smoothstep(.38,.29,length(fract(p/8.)-.5));vec4 c=NEN*step(0.,d);c=tr(c,uI,step(.17,d)*n*.11);return tr(c,uB,O(0.,.17)*n);`,
      `vec2 c=floor(q/7.)*7.+3.5;float r=length(c),R=k*60.,n=smoothstep(3.,2.2,length(q-c));return vec4(uB,1.)*n*(step(abs(r-R),8.)*(1.-k*.7)+step(r,R)*.28*(1.-k));`, 14],
    // Bản vẽ: lưới kẻ ô, từng ô được gạch nét vàng rồi mở
    ve: [`vec2 c=floor(p/26.),n=ceil(z/26.);return (c.x+c.y+h2(c+uS)*1.6)/(n.x+n.y);`,
      `vec2 g=abs(fract(p/26.)-.5)*26.;float l=max(smoothstep(11.9,12.7,g.x),smoothstep(11.9,12.7,g.y)),x=smoothstep(1.1,.3,abs(g.x-g.y));vec4 c=NEN*step(0.,d);c=tr(c,uB,step(0.,d)*l*.26);c=tr(c,uA,O(0.,.10)*x*.8);return tr(c,uA,O(-.05,.13)*l);`,
      `float R=ra(k)*40.,a=1.-smoothstep(.5,1.,k),l=max(smoothstep(1.3,.5,abs(q.x))*step(abs(q.y),R*1.5),smoothstep(1.3,.5,abs(q.y))*step(abs(q.x),R*1.5))*.8,v=smoothstep(1.5,.5,abs(length(q)-R*.75-3.))*step(atan(q.y,q.x)/6.2832+.5,k*1.9);return vec4(uA,1.)*max(l,v)*a;`, 0],
    // Áp phích: các cột màu đặc kéo lên lần lượt
    poster: [`float n=max(2.,floor(z.x/170.));return (1.-u.y)*.60+floor(u.x*n)/n*.38;`,
      `vec4 c=NEN*step(.16,d);c=tr(c,uA,O(0.,.13));return tr(c,uI,O(.13,.16));`,
      `float R=ra(k)*34.,m=max(abs(q.x),abs(q.y));return vec4(uA,1.)*step(m,R)*step(R*smoothstep(.12,.95,k),m);`, 0],
    // Sổ tay: xé giấy, mép xơ trắng, gạch chì
    so: [`return u.x*.70+u.y*.24+(ns(p*.045+uS)-.5)*.12+(ns(p*.38+uS)-.5)*.02+.03;`,
      `vec4 c=NEN*smoothstep(0.,.004,d);c=tr(c,uB,O(.05,.18)*smoothstep(.30,.42,abs(fract((p.x-p.y)*.12)-.5))*.55);c=tr(c,vec3(1.,.995,.97),step(.002,d)*step(d,.026+.03*ns(p*.13)));return tr(c,vec3(0.),hg((d+.004)/.010)*.28);`,
      `float a=atan(q.y,q.x),t=fract(a/6.2832+.25+uS),R=(10.+ra(k)*20.)*(1.+.10*sin(a*3.+uS*9.)+.05*sin(a*5.+uS*5.)),f=1.-smoothstep(.6,1.,k);float v=smoothstep(1.8,.7,abs(length(q)-R))*step(t,k*2.4),w=smoothstep(1.6,.6,abs(length(q-vec2(2.,-1.))-R*1.14))*step(fract(t+.6),k*2.4-.5);return vec4(uA,1.)*max(v,w)*f;`, 0],
    // Sơn mài: vàng quỳ bong từng lá
    son: [`gv=vo(p/20.);return gv.x*.50+length((u-.5)*vec2(1.,.85))*.60;`,
      `vec4 c=NEN*step(0.,d);vec3 g=mix(uB,vec3(1.,.95,.78),smoothstep(.5,1.,sin(gv.x*60.+uk*9.)*.5+.5));return tr(c,g,O(0.,.16)*smoothstep(.02,.09,gv.z));`,
      `vec3 v=vo(q/8.+uS*9.);float r=length(q),R=8.+ra(k)*42.,n=step(r,R)*step(.34+.55*k,v.x)*smoothstep(.02,.12,v.z);return vec4(mix(uB,vec3(1.,.95,.78),step(.8,v.x)),1.)*n*(1.-k*k);`, 0],
    // Thuỷ mặc: mực loang trên giấy ướt
    mac: [`return fb(p*.0085+uS*9.)*.78+length(p-uG)/length(z)*.44-.14;`,
      `vec4 c=NEN*smoothstep(0.,.05,d);return tr(c,uB,smoothstep(-.02,.025,d)*smoothstep(.18,.03,d)*(.38+.55*ns(p*.05+uS)));`,
      `float a=atan(q.y,q.x),R=(6.+ra(k)*34.)*(1.+.17*sin(a*3.+uS*9.)+.07*sin(a*7.+uS*5.)+.03*sin(a*13.)),e=R-length(q);return vec4(uB,1.)*smoothstep(0.,5.,e)*(.32+.68*smoothstep(12.,1.,e))*(1.-k)*.8;`, 0],
    // Chàm: sợi ngang rút xen kẽ hai chiều, đầu chỉ màu
    cham: [`float r=floor(p.y/7.);return (mod(r,2.)<1.?u.x:1.-u.x)*.84+h1(r+uS)*.15;`,
      `float r=mod(floor(p.y/7.),3.),y=fract(p.y/7.);vec4 c=NEN*step(0.,d);c=tr(c,uI,step(0.,d)*smoothstep(.72,1.,y)*.12);return tr(c,r<1.?uA:r<2.?uL:uW,O(0.,.17)*step(.32,fract(p.x/9.))*smoothstep(.5,.34,abs(y-.45)));`,
      `vec2 c=floor(q/7.+.5),f=q/7.+.5-c-.5;float x=smoothstep(.17,.07,abs(abs(f.x)-abs(f.y)))*step(max(abs(f.x),abs(f.y)),.43),m=abs(c.x)+abs(c.y),R=k*8.5,j=mod(m,3.);return vec4(j<1.?uA:j<2.?uL:uW,1.)*x*step(m,R)*step(R-4.,m)*(1.-k*.7);`, 0],
    // Đông Hồ: ván khắc gạt ngang, ba lượt mực nối nhau
    dongho: [`return u.x*.82+sin(p.y*.11+ns(p*.012+uS)*7.)*.035+ns(vec2(p.x*.01,p.y*.35))*.08+.04;`,
      `vec4 c=NEN*step(.14,d);c=tr(c,uI,step(.14,d)*smoothstep(.62,.9,ns(vec2(p.x*.015,p.y*.5)))*.12);c=tr(c,vec3(.90,.66,.14),O(.095,.145));c=tr(c,vec3(.18,.56,.39),O(.047,.098));return tr(c,vec3(.80,.21,.17),O(0.,.05));`,
      `float R=24.*ra(k*2.2),f=1.-smoothstep(.45,1.,k),e=1.-min(1.,k*2.);vec4 c=vec4(0.);for(int i=0;i<3;i++){vec2 s=q-(i==0?vec2(6.,-5.):i==1?vec2(-5.,4.):vec2(0.))*e;float r=length(s),n=step(r,R*(.70+.30*abs(cos(atan(s.y,s.x)*4.))))*step(R*.30,r);c=tr(c,i==0?vec3(.90,.66,.14):i==1?vec3(.18,.56,.39):vec3(.80,.21,.17),n*(i==2?.92:.75));}return c*f;`, 0],
    // Hẻm đêm: nước mưa chảy từng dòng, ánh đèn ở đầu giọt
    hem: [`return h1(floor(p.x/6.)+uS)*.42+u.y*.56;`,
      `float e=O(0.,.21);vec4 c=NEN*step(0.,d);c=tr(c,h1(floor(p.x/6.)*3.+1.)<.5?uB:uE,e*pow(1.-d/.21,2.)*.95);return tr(c,vec3(1.),O(0.,.018)*.85);`,
      `float r=length(q),R=8.+ra(k)*32.,f=(h1(floor(k*16.)+uS)>.35||k>.42)?1.:.12,a=(1.-smoothstep(.5,1.,k))*f;vec4 c=vec4(uB,1.)*min(1.,exp(-abs(r-R)/5.)*.7+smoothstep(1.9,.6,abs(r-R)))*a;return tr(c,uE,smoothstep(1.5,.5,abs(r-R*.6))*a);`, 0],
    // Cyberpunk: khối dữ liệu lỗi rụng từng mảng
    cyber: [`float y=floor(p.y/11.),w=26.+90.*h1(y+uS);return h2(vec2(floor((p.x+h1(y*3.)*w)/w),y)+uS)*.55+u.x*.44;`,
      `float g=h2(vec2(floor(p.x/40.),floor(p.y/11.))+uS);vec4 c=NEN*step(0.,d);c.rgb*=1.-.22*step(.5,fract(p.y/3.));c=tr(c,uA,O(.07,.105)*.35);return tr(c,g<.45?uA:g<.8?uE:vec3(1.,.18,.43),O(0.,.07));`,
      `float r=length(q),R=k*56.,x=smoothstep(.40,.47,lg(q/11.));vec4 c=vec4(uA,1.)*x*hg((r-R)/10.);float y=floor(q.y/4.),s=step(.62,h1(y+floor(k*14.)*7.+uS))*step(abs(q.x+8.*h1(y)),36.*h1(y*2.+uS))*step(abs(q.y),18.)*(1.-k);return tr(c,mod(y,2.)<1.?uE:vec3(1.,.18,.43),s);`, 16],
    // Băng từ 80: sọc mặt trời mở từ đường chân trời
    bang80: [`return abs(u.y-.5)*1.22+fract(u.y*max(3.,floor(z.y/46.)))*.32+.03;`,
      `vec3 g=mix(uB,uE,u.x);vec4 c=NEN*step(0.,d);c=tr(c,g,smoothstep(.21,.10,d)*step(0.,d)*.45);return tr(c,g,O(0.,.09));`,
      `float S=8.+ra(k)*32.;vec2 v=q/S;float e=abs(max(abs(v.x)*.866+v.y*.5,-v.y)-.55)*S;return vec4(mix(uB,uE,clamp(v.y*.5+.5,0.,1.)),1.)*min(1.,smoothstep(2.2,.8,e)+exp(-e/5.)*.45)*(1.-k);`, 0],
    // Phốt-pho: quét từng hàng ký tự
    crt: [`float n=floor(z.y/14.)+1.;return (floor(p.y/14.)+floor(u.x*24.)/24.*.9)/n;`,
      `vec2 g=floor(p/vec2(8.,14.)),f=fract(p/vec2(8.,14.));float n=step(.45,h2(g*7.+floor(f*vec2(4.,6.))+floor(uT*20.)))*step(.1,f.x)*step(f.y,.85);vec4 c=NEN*step(0.,d);c=tr(c,uA,O(0.,.14)*n);c=tr(c,uA,O(0.,.012));c.rgb*=1.-.22*step(.5,fract(p.y/3.));return c;`,
      `vec2 C=vec2(7.,12.),g=floor(q/C+.5),f=fract(q/C+.5);float r=length(g*C),R=k*58.,n=step(.42,h2(g*5.+floor(f*vec2(4.,6.))+uS+floor(k*9.)))*step(f.x,.85)*step(f.y,.85);return vec4(uA,1.)*n*step(r,R)*step(R-26.,r)*(1.-floor(k*6.)/6.);`, 12],
    // Buồng lái: tia ra-đa quét một vòng
    lai: [`vec2 q=p-z*.5;return fract(atan(q.y,q.x)/6.28318+1.25)*.96+.02;`,
      `float r=length(p-z*.5),s=step(0.,d);vec4 c=NEN*s;c=tr(c,uB,s*(smoothstep(1.4,.4,abs(mod(r,64.)-32.))*.24+ke(p,32.,.8)*.10));c=tr(c,uB,s*exp(-d/.05)*.55);return tr(c,uA,smoothstep(2.4,.8,abs(d)*6.28*r));`,
      `float R=mix(36.,12.,ra(k*1.7)),m=max(abs(q.x),abs(q.y)),l=smoothstep(1.7,.7,abs(m-R))*step(R*.45,min(abs(q.x),abs(q.y))),e=smoothstep(2.6,1.6,length(q));bool b=k>.5;return vec4(b?uE:uB,1.)*max(l,e)*(b&&mod(floor(k*20.),2.)<1.?.3:1.)*(1.-smoothstep(.82,1.,k));`, 0],
    // Đồng cỏ: các vệt màu nước loang mở
    dong: [`vec2 x=p/70.,n=floor(x),f=fract(x);float m=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j);m=min(m,length(g+h22(n+g+uS)-f)+h2(n+g+uS)*.7);}return m*.62+(ns(p*.06)-.5)*.14;`,
      `vec4 c=NEN*smoothstep(0.,.02,d);return tr(c,mix(uB,uE,ns(p*.012+uS)),smoothstep(-.01,.015,d)*smoothstep(.17,.02,d)*.75);`,
      `float a=atan(q.y,q.x)+k*1.6+uS*6.,r=length(q),R=5.+ra(k)*22.,e=R*(.42+.58*pow(abs(cos(a*2.5)),.7))-r;vec4 c=vec4(mix(vec3(.93,.42,.58),vec3(1.,.76,.82),r/R),1.)*smoothstep(0.,1.6,e);return tr(c,vec3(1.,.80,.26),smoothstep(R*.26,R*.20,r))*(1.-smoothstep(.45,1.,k));`, 0],
    // Anime: vạch tốc độ nổ ra từ chỗ bấm
    anime: [`vec2 q=p-uG;return length(q)/length(max(uG,z-uG))*.79+h1(floor((atan(q.y,q.x)/6.2832+.5)*46.)+uS)*.20;`,
      `vec4 c=NEN*step(.10,d);c=tr(c,uB,O(0.,.08));return tr(c,uI,O(.08,.104));`,
      `float n=(atan(q.y,q.x)/6.2832+.5)*12.,i=floor(n),r=length(q),R=12.+ra(k)*(30.+14.*h1(i+uS)),r0=R*mix(.3,1.,k),w=.32*(1.-k)+.02,v=step(r0,r)*step(r,R)*step(abs(fract(n)-.5),w*(1.-(r-r0)/max(1.,R-r0)*.7)),j=mod(i,3.);return vec4(j<1.?uI:j<2.?uB:uE,1.)*v;`, 0],
    // Hiệp sĩ: cháy như giấy từ dưới lên, mép than hồng
    hiep: [`return fb(p*.011+uS*9.)*.72+(1.-u.y)*.38-.14;`,
      `vec4 c=NEN*smoothstep(0.,.006,d);c.rgb*=mix(.12,1.,smoothstep(.02,.18,d));float s=smoothstep(-.004,.004,d);c=tr(c,uB,s*exp(-max(d,0.)/.022)*1.2);c=tr(c,vec3(1.,.93,.72),s*exp(-max(d,0.)/.007)*.95);return tr(c,uB,step(.982,h2(floor((p+vec2(0.,uT*70.))/3.)))*smoothstep(.13,0.,abs(d+.05)));`,
      `vec4 c=vec4(uB,1.)*exp(-length(q)/13.)*(1.-k)*(1.-k)*.9;for(int i=0;i<14;i++){float I=float(i),a=h1(I+uS)*6.2832;vec2 s=vec2(cos(a),sin(a)*.7)*(16.+30.*h1(I+uS+3.))*ra(k)+vec2(0.,14.*k*k-26.*k*h1(I+7.));float r=length(q-s);c=tr(c,mix(uB,vec3(1.,.95,.8),h1(I+9.)),(smoothstep(2.9-1.5*k,.4,r)+exp(-r/4.)*.5)*(1.-k*k));}return c;`, 0],
    // 8-bit: tan theo lưới chấm rải
    pixel: [`return by(floor(p/6.))*.46+floor(u.x*12.)/12.*.5;`,
      `vec4 c=NEN*step(0.,d);c=tr(c,uI,O(.07,.12)*step(.5,by(floor(p/6.))));return tr(c,uB,O(0.,.07));`,
      `vec2 c=floor(q/5.+.5);float m=max(abs(c.x),abs(c.y)),R=floor(k*8.);return vec4(mod(m,2.)<1.?uB:uI,1.)*step(abs(m-R),.5)*step(mod(c.x+c.y,2.),.5)*step(k,.95);`, 10],
    // Đồng thau: cửa sập bánh răng vặn mở từ giữa
    thau: [`vec2 q=p-z*.5;float r=length(q)/length(z*.5);return r*.86+.05+.055*smoothstep(-.35,.35,sin((atan(q.y,q.x)+uk*.9)*16.))*min(1.,r*3.);`,
      `vec4 c=NEN*step(.11,d);vec3 m=mix(uB*.5,mix(uB,vec3(1.,.93,.72),.55),sin(clamp(d/.11,0.,1.)*3.1416));c=tr(c,m,O(0.,.11));return tr(c,vec3(.10,.06,.03),smoothstep(.010,0.,abs(d-.11))*.8+smoothstep(.008,0.,abs(d))*.7);`,
      `float r=length(q),R=9.+ra(k)*13.,T=R+3.2*smoothstep(-.3,.3,sin((atan(q.y,q.x)+k*2.4)*9.));vec4 c=vec4(mix(uB,vec3(1.,.93,.72),.45*(1.-r/T)),1.)*step(r,T)*step(R*.60,r)*(1.-smoothstep(.45,.9,k));return tr(c,vec3(1.,.98,.94),smoothstep(.35,.75,fb((q+vec2(0.,k*30.))*.07+uS*9.))*smoothstep(46.*k+6.,0.,length(q+vec2(0.,22.*k)))*(1.-k)*.55);`, 0],
  };
  const BAN = 78; // nửa cạnh ô vẽ của nhịp bấm

  let cv = null, g = null, pr = null, U = {}, id = '', mau = null, ds = [], raf = 0, san = false, hong = false, cu = '', cs = 1;
  const px = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  function tao() {
    cv = document.createElement('canvas'); cv.id = 'sk-man'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv);
    g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!g) { cv.remove(); cv = null; hong = true; return false; }
    cv.addEventListener('webglcontextlost', () => { if (!g) return; huy(); if (tra.khiMat) tra.khiMat(); }); return true;
  }
  function huy() { ds = []; san = false; id = ''; pr = null; if (raf) cancelAnimationFrame(raf); raf = 0; if (cv) cv.remove(); cv = g = null; }
  const nghi = () => { ds = []; if (cv) cv.classList.remove('on'); }; // bỏ mọi cảnh đang chạy và giấu canvas ngay, không để hình cuối đọng lại
  // nạp shader của kiểu ở nền; xong thì gọi lại. Gọi lại với cùng kiểu chỉ đổi màu
  function chuan(ten, b, xong) {
    if (hong || !F[ten]) return; mau = { P: b.p[1], A: b.a, B: b.s[0], E: b.s[1], I: b.t[0], L: b.b, W: b.w, D: b.d ? 1 : 0, o: b.o, e: b.e };
    if (ten === id) { if (san && xong) xong(); return; }
    if (!g && !tao()) return; id = ten; san = false; nghi(); const f = F[ten], x = g, mk = (t, s) => { const y = x.createShader(t); x.shaderSource(y, s); x.compileShader(y); return y; };
    const vs = mk(x.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(v,0,1);}'), fs = mk(x.FRAGMENT_SHADER, `${DAU}float tt(vec2 p,vec2 u,vec2 z){${f[0]}}\nvec4 ph(vec2 p,vec2 u,vec2 z,float d){${f[1]}}\nvec4 bam(vec2 q,float k){${f[2]}}${CUOI}`);
    const m = x.createProgram(); x.attachShader(m, vs); x.attachShader(m, fs); x.linkProgram(m); const ext = x.getExtension('KHR_parallel_shader_compile');
    const cho = () => { if (g !== x || id !== ten) return; if (ext && !x.getProgramParameter(m, ext.COMPLETION_STATUS_KHR)) return setTimeout(cho, 16);
      if (!x.getProgramParameter(m, x.LINK_STATUS)) { console.warn('[man]', ten, x.getShaderInfoLog(fs) || x.getProgramInfoLog(m)); id = ''; return; }
      if (pr) x.deleteProgram(pr); pr = m; U = {}; for (const n of ['uR', 'uV', 'uG', 'uCs', 'uk', 'uS', 'uBo', 'uD', 'uT', 'uZ', 'uM', 'uP', 'uA', 'uB', 'uE', 'uI', 'uL', 'uW']) U[n] = x.getUniformLocation(m, n); x.useProgram(m); x.bindVertexArray(x.createVertexArray()); x.enable(x.BLEND); x.blendFunc(x.ONE, x.ONE_MINUS_SRC_ALPHA); x.enable(x.SCISSOR_TEST); san = true; if (xong) xong(); };
    cho();
  }
  const co = () => { cs = Math.min(1.25, devicePixelRatio || 1); const k = innerWidth + 'x' + innerHeight + '@' + cs; if (k === cu && cv.width > 1) return; cu = k; cv.width = Math.round(innerWidth * cs); cv.height = Math.round(innerHeight * cs); };
  const rec = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  function ve(t) {
    if (!g || !san) return; if (!cv.classList.contains('on')) cv.classList.add('on'); co(); const W = cv.width, H = cv.height; g.viewport(0, 0, W, H); g.disable(g.SCISSOR_TEST); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.enable(g.SCISSOR_TEST);
    g.uniform2f(U.uV, H ? W / cs : 1, H / cs); g.uniform1f(U.uCs, cs); g.uniform1f(U.uD, mau.D); g.uniform1f(U.uT, t / 1000 % 1000); for (const [n, c] of [['uI', mau.I], ['uL', mau.L], ['uW', mau.W]]) g.uniform3fv(U[n], px(c));
    const con = [], nac = F[id][3];
    for (const j of ds) {
      let k = (t - j.t0) / j.ms; if (k >= 1) { if (j.xong) j.xong(); continue; } con.push(j); if (k < 0) { if (j.m !== 0) continue; k = 0; }
      if (j.el) { if (!j.el.isConnected) { con.pop(); continue; } const r = rec(j.el); if (r.w < 2 || r.h < 2) { if (j.m === 3 || t - j.t0 > 120) con.pop(); continue; } j.r = r; }
      k = j.m === 2 ? k : 1 - (1 - k) ** 1.5; if (nac && j.m !== 2) k = Math.floor(k * nac + .999) / nac; const r = j.r; let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h; if (j.m === 2) { x0 = r.x - BAN * j.z; y0 = r.y - BAN * j.z; x1 = r.x + BAN * j.z; y1 = r.y + BAN * j.z; }
      if (j.trong && j.trong.isConnected) { const c = rec(j.trong); x0 = Math.max(x0, c.x); y0 = Math.max(y0, c.y); x1 = Math.min(x1, c.x + c.w); y1 = Math.min(y1, c.y + c.h); } x0 = Math.max(0, x0); y0 = Math.max(0, y0); if (x1 <= x0 || y1 <= y0) continue;
      const sx = Math.floor(x0 * cs), sy = Math.floor(H - y1 * cs); g.scissor(sx, sy, Math.ceil(x1 * cs) - sx, Math.ceil(H - y0 * cs) - sy);
      g.uniform4f(U.uR, r.x, r.y, r.w || 1, r.h || 1); g.uniform2f(U.uG, j.m === 2 ? 0 : j.g[0] - r.x, j.m === 2 ? 0 : j.g[1] - r.y); g.uniform1f(U.uk, k); g.uniform1f(U.uS, j.s); g.uniform1f(U.uBo, j.bo || 0); g.uniform1f(U.uZ, j.z || 1); g.uniform1i(U.uM, j.m);
      g.uniform3fv(U.uP, j.p); g.uniform3fv(U.uA, px(j.a || mau.A)); g.uniform3fv(U.uB, px(j.a || mau.B)); g.uniform3fv(U.uE, px(j.a || mau.E)); g.drawArrays(g.TRIANGLES, 0, 3);
    }
    ds = con; if (!ds.length) cv.classList.remove('on');
  }
  // đồng hồ của mỗi cảnh chỉ chạy từ khung hình đầu tiên: app bận dựng nội dung mới thì không bị mất phần đầu
  const lap = () => { raf = 0; const t = performance.now(); for (const j of ds) if (j.moi) { j.moi = false; j.t0 = t + (j.tre || 0); } try { ve(t); } catch (e) { console.warn('[man]', e.message); hong = true; huy(); return; } // hỏng giữa chừng thì gỡ hẳn, không để màn che kẹt lại
    if (ds.length) raf = requestAnimationFrame(lap); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) nghi(); });
  function them(j) {
    if (!san || document.hidden) return false; if (j.el) ds = ds.filter((x) => x.el !== j.el); if (ds.length > 14) ds.splice(0, ds.length - 14);
    j.s = Math.random(); j.t0 = performance.now() + (j.tre || 0); j.moi = true; j.p = j.p || px(mau.P); if (j.m !== 2 && !j.g) j.g = [j.r.x + j.r.w / 2, j.r.y + j.r.h / 2]; ds.push(j); ve(performance.now()); if (!raf) raf = requestAnimationFrame(lap); return true; // vẽ ngay để che kịp trong cùng khung hình
  }
  const tra = {
    khiMat: null, F, chuan, huy, get san() { return san; }, get so() { return ds.length; }, get mau() { return mau; },
    // el hoặc r (ô cửa sổ); g = điểm bắt đầu; p = màu che; bo = bo góc; trong = khung cắt
    mo: (o) => them({ m: 0, ms: 360, ...o, r: o.r || rec(o.el) }), tan: (o) => them({ m: 1, ms: 320, ...o, r: o.r || rec(o.el) }), phu: (o) => them({ m: 3, ms: 240, ...o, r: o.r || rec(o.el) }),
    bam: (x, y, o = {}) => them({ m: 2, ms: 460, z: 1, ...o, r: { x, y, w: 0, h: 0 } }), dung: nghi,
  };
  return tra;
})();
