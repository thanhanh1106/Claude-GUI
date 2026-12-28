'use strict';
// Chất liệu khung: một canvas WebGL phủ cửa sổ, chỉ tô bên trong các khung (đọc vị trí khung từ DOM).
// Mỗi chất liệu chỉ lệch sáng tối vài phần trăm quanh màu gốc của khung nên chữ luôn đủ tương phản; nét mạnh chỉ nằm ở mép và chân khung.
window.CGShade = (() => {
  const N = 8; // số khung tối đa (bố cục tự xếp có thể có nhiều khung)
  const DAU = `#version 300 es
precision highp float;out vec4 o;uniform vec2 uR,uM,uX;uniform float uT,uK,uV,uB,uD,uCs,uBo,uCat,uAl,uTren;uniform vec4 uP[${N}];uniform vec3 uMa[${N}];uniform float uO[${N}];uniform vec4 uC[${N}],uA[${N}];uniform int uSo;uniform vec3 uN,uS,uG;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}vec2 h22(vec2 p){return vec2(h2(p),h2(p+37.7));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float hg(float x){return exp(-x*x);}float ke(vec2 p,float b,float w){vec2 q=abs(fract(p/b-.5)-.5)*b;return max(smoothstep(w,w*.3,q.x),smoothstep(w,w*.3,q.y));}
float sd(vec2 p,vec4 r){vec2 h=r.zw*.5,c=p-r.xy-h,q=abs(c)-h+uBo;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-uBo;if(uCat>0.)d=max(d,(abs(c.x+c.y)-(h.x+h.y-uCat))*.7071);return d;}
// độ đặc theo chỗ: uC = [cột chữ trái, phải, vùng chữ khác từ, đến], uA = [chỗ trống, chỗ có chữ, dải tiêu đề, cao dải tiêu đề]; mép khung luôn giữ một nét
float dac(vec2 p,float d,vec4 R,vec4 c,vec4 a){float k=smoothstep(c.x-90.,c.x-16.,p.x)*(1.-smoothstep(c.y+16.,c.y+90.,p.x));if(c.w>c.z)k=max(k,smoothstep(c.z-10.,c.z,p.x)*(1.-step(c.w,p.x)));float v=mix(a.x,a.y,k);if(a.w>0.)v=max(v,a.z*(1.-smoothstep(a.w,a.w+26.,R.y+R.w-p.y)));return max(v,min(1.,v+.45)*smoothstep(-2.4,-1.,d));}
vec3 chat(vec3 m,vec2 p,vec2 l,float d,vec4 R,int i);
void main(){vec2 p=gl_FragCoord.xy/uCs;float d=1e5;int i=0;for(int k=0;k<${N};k++){if(k>=uSo)break;float x=sd(p,uP[k]);if(x<d){d=x;i=k;}}if(d>1.){o=vec4(0.);return;}
vec4 R=uP[i];float A=smoothstep(.5,-.5,d)*uO[i]*uAl*(uTren>.5?1.:dac(p,d,R,uC[i],uA[i]));vec3 k=chat(uMa[i],p,uM*uR/uCs,d,R,i);if(uB<2.6){float r=length(p-uX*uR/uCs);k+=uG*exp(-pow((r-uB*620.)/60.,2.))*exp(-uB*1.7)*.35;}o=vec4(k*A,A*(1.-uTren));}
`;
  const C = 'vec3 chat(vec3 m,vec2 p,vec2 l,float d,vec4 R,int i){float g=length(p-l);float I=float(i);';
  const MAT = {
    kinh: C + `vec2 e=(p-R.xy)/R.zw;float q=e.x*.55+e.y*.9-(uM.x-.5)*.35;float v=smoothstep(.62,.66,q)*smoothstep(.98,.90,q)*.6+smoothstep(1.02,1.04,q)*smoothstep(1.14,1.10,q);
return uS*(v*.030+.045*smoothstep(.75,1.,e.y))*uK+mix(uS,uN,.35)*exp(d*.16)*(.10+.75*hg(g/250.))*uK+uS*.035*hg(g/300.)*uK;}`,
    son: C + `float n=fb(p*.007+I*7.),n2=fb(p*.013+vec2(9.,3.));vec3 c=m*(1.+(n-.45)*.34*uK);float vm=fb(vec2(p.x*.0035,p.y*.021)+I*3.);c+=uS*.040*smoothstep(.52,.80,vm)*uK;c+=uN*.045*hg(g/330.)*uK;
float gan=smoothstep(-64.,-3.,d+n2*26.-14.);vec2 w=p/5.5,id=floor(w),f=fract(w)-.5;vec2 h=h22(id+I*31.);float on=step(1.-.34*gan,h2(id+3.));float loe=pow(max(0.,sin(h.x*50.+uM.x*16.+uM.y*12.+uT*(.3+h.y*.7))),14.);float mg=smoothstep(.34*(.4+h.y),.12,abs(f.x-h.x*.4+.2)+abs(f.y-h.y*.4+.2)*(.7+h.x));c+=on*mg*uN*(.20+.9*loe*(.4+hg(g/360.)))*uK;return c;}`,
    mac: C + `float s=ns(vec2(p.x*.55,p.y*.07))*ns(p*.30+4.);float x0=smoothstep(.80,.86,ns(vec2(p.x*.16+p.y*.05,p.y*.013)))*.5;vec3 c=m*(1.+((s-.25)*.045-x0*.020)*uK);vec2 e=p-R.xy;for(int j=0;j<3;j++){float f=float(j),x=e.x*(.0052+f*.0028)+f*17.+I*6.;float hh=(178.-f*52.)*(.30+.95*fb(vec2(x,f*3.)))+5.*ns(vec2(e.x*.09,f));float bien=smoothstep(2.4,-1.2,e.y-hh);float suong=smoothstep(-hh*.10,hh*.92,e.y+18.*fb(vec2(e.x*.006-uT*.02,f+uT*.01)));c=mix(c,uN,bien*suong*(.075+f*.045)*uK);}c=mix(c,uN,.05*hg(g/120.)*fb(p*.03+uT*.05)*uK);return c;}`,
    cham: C + `float t=uT*.05;float a=ns(p*.0036+t),b=ns((p+vec2(5.,0.))*.0036+t),c0=ns((p+vec2(0.,5.))*.0036+t);vec2 q=vec2(b-a,c0-a)*38.;vec2 L=normalize(l-p+vec2(60.,90.));float nep=dot(q,L);vec2 s=p*.40,f=fract(s),id=floor(s);float k=mod(id.x+id.y,2.);float soi=k>.5?sin(f.x*3.1416):sin(f.y*3.1416);soi*=.82+.36*h2(id);float hx=hg(g/340.);
return m*(1.+((soi-.62)*(.125+.12*hx)+nep*.045+(h2(floor(p*vec2(.05,.40)))-.5)*.035+hx*.03)*uK);}`,
    hem: `float gt(vec2 p,float t){vec2 a=vec2(5.,1.);p.y+=t*.62;vec2 g=a*2.,id=floor(p*g);p.y+=h1(id.x*3.3);id=floor(p*g);vec3 n=vec3(h2(id),h2(id+9.1),h2(id+4.7));vec2 st=fract(p*g)-vec2(.5,0.);float x=(n.x-.5)*.8,y=p.y*18.;float w=sin(y+sin(y));x+=w*(.5-abs(x))*(n.z-.5);x*=.7;float ti=fract(t*.9+n.z);y=(smoothstep(0.,.85,ti)*smoothstep(1.,.85,ti)-.5)*.9+.5;float D=smoothstep(.36,0.,length((st-vec2(x,y))*a.yx));float r=sqrt(smoothstep(1.,y,st.y)),cd=abs(st.x-x);float tr=smoothstep(.20*r,.12*r*r,cd)*smoothstep(-.02,.02,st.y-y)*r*r*.35;return max(D,tr);}
` + C + `vec2 q=p/430.+I*2.;float t=uT*.13;float a=gt(q,t),b=gt(q+vec2(0.,.004),t);vec3 c=m+vec3(.75,.95,.95)*(a*.022+max(0.,b-a)*.12)*uK;vec2 e=(p-R.xy)/R.zw;c+=uN*(.10*exp(d*.05)*smoothstep(.35,1.,e.y)+.05*hg(g/280.))*uK+uS*.10*exp(d*.05)*smoothstep(.55,0.,e.y)*uK;return c;}`,
    ve: C + `float h=hg(g/300.);vec3 c=m*(1.+(fb(p*.01)-.45)*.10*uK)+uS*.018*h*uK;vec2 q=p-vec2(R.x,R.y+R.w);float a=ke(q,12.,1.)*.032+ke(q,60.,1.1)*.052;c=mix(c,uS,a*(.75+1.1*h)*uK);if(abs(p.x-l.x)<.5||abs(p.y-l.y)<.5)c=mix(c,uS,.16*uK);return c;}`,
    may: C + `float s=ns(vec2(p.x*.012,p.y*1.1))*.6+ns(vec2(p.x*.03,p.y*2.3))*.4;float b=hg((p.x-l.x)/260.+(p.y-l.y)*.0006);float e=(p.y-R.y)/R.w;return m*(1.+((s-.5)*(.030+.055*b)+b*.035+(e-.5)*.05)*uK)+uS*exp(d*.7)*.05*b*uK;}`,
    // Áp phích: mặt giấy phẳng, một hình tròn lớn lệch góc trôi nhẹ theo chuột
    poster: C + `vec3 c=m*(1.+(h2(floor(p))-.5)*.014*uK);vec2 q=vec2(R.x+R.z*(i==0?.2:.93)+(uM.x-.5)*30.,R.y+R.w*(i==0?.12:.93)+(uM.y-.5)*22.);float r=length(p-q)-min(R.z,R.w)*(i==0?.75:.30);c=mix(c,uN,smoothstep(1.,-1.,r)*.065*uK);float v=abs(p.x-R.x-R.z*.5);return c;}`,
    // Sổ tay: dòng kẻ, lề đỏ, sợi giấy; bảng phấn thì là vệt phấn lau
    so: C + `float y=R.y+R.w-p.y;vec3 c=m*(1.+((fb(p*.018+I*3.)-.45)*.07+(ns(p*.85)-.5)*.03)*uK);float x=smoothstep(1.1,.3,abs(mod(y-54.,27.)-13.5));c=mix(c,uN,x*(uD>.5?.05:.20)*uK);if(i==1)c=mix(c,uS,smoothstep(1.2,.4,abs(p.x-R.x-17.))*(uD>.5?.12:.42)*uK);if(uD>.5)c+=vec3(.05)*smoothstep(.5,.8,fb(vec2(p.x*.004+p.y*.002,p.y*.012)+I))*uK;return c;}`,
    // Đông Hồ: giấy quét điệp, hạt óng loé theo góc nhìn, vân ván in mờ ở chân khung
    dongho: C + `float v=ns(vec2(p.x*.02+sin(p.y*.01)*.6,p.y*.55))*.6+ns(vec2(p.x*.05,p.y*1.3))*.4;vec3 c=m*(1.+(v-.5)*.075*uK);vec2 id=floor(p/2.6);float on=step(.982,h2(id+I*7.)),loe=pow(max(0.,sin(h2(id)*60.+uM.x*22.+uM.y*15.+uT*.35)),9.);c+=uS*on*loe*(.16+.35*hg(g/300.))*uK;float w=sin(p.y*.17+fb(p*vec2(.004,.02)+I)*20.),ch=smoothstep(190.,0.,p.y-R.y);c=mix(c,uN,smoothstep(.45,.95,w)*ch*.085*uK);return c;}`,
    // Cyberpunk: dòng quét, lưới tổ ong hiện quanh chuột, vệt nhiễu thỉnh thoảng
    cyber: `float lg(vec2 q){const vec2 s=vec2(1.,1.732);vec2 a=mod(q,s)-s*.5,b=mod(q-s*.5,s)-s*.5,g=dot(a,a)<dot(b,b)?a:b;g=abs(g);return max(g.x,g.x*.5+g.y*.866);}
` + C + `vec3 c=m*(1.-(.5+.5*sin(p.y*2.6))*.10*uK);float x=smoothstep(.44,.49,lg(p/24.));c+=uS*x*(.012+.13*hg(g/190.))*uK;float t=floor(uT*2.5),b=step(.90,h1(t+I*3.)),y=R.y+h1(t*1.7+I)*R.w;c+=mix(uN,uS,h1(t))*b*step(abs(p.y-y),3.+8.*h1(t*.7))*step(h2(vec2(floor(p.x/40.),t)),.6)*.07*uK;c+=uN*smoothstep(-2.4,-1.,d)*(.30+.55*hg(g/300.))*uK;vec2 e=(p-R.xy)/R.zw;c+=uN*.045*smoothstep(.45,0.,e.y)*smoothstep(.75,0.,e.x)*uK;return c;}`,
    // Băng từ 80: lưới phối cảnh chạy về phía người xem ở chân khung, trời loé hồng ở đường chân trời
    bang80: C + `float y=p.y-R.y,H=150.;vec3 c=m*(1.+(y/R.w-.5)*.16*uK);c+=mix(uN,uS,(p.x-R.x)/R.z)*.055*exp(-abs(y-H)/34.)*uK;if(y<H){float k=(H-y)/H;float X=(p.x-R.x-R.z*.5)/(k*64.+5.),Z=1.6/(k+.055)+uT*(.35+uV*.9);float a=smoothstep(.055/(k+.2),0.,abs(fract(X-.5)-.5)),b=smoothstep(.10*(.4+1./(k*9.+.6)),0.,abs(fract(Z-.5)-.5));c+=mix(uN,uS,(p.x-R.x)/R.z)*max(a,b)*smoothstep(0.,.30,k)*.16*uK;}c+=uN*exp(d*.5)*.22*uK+uS*.04*hg(g/280.)*uK;return c;}`,
    // Phốt-pho: dòng quét, thanh cuộn chậm, mép ống tối
    crt: C + `float f=.985+.015*sin(uT*31.),q=mix(1.,.2,smoothstep(.35,.6,dot(m,vec3(.3,.59,.11))));vec3 c=m*f*(1.-(.5+.5*sin(p.y*2.094))*.30*q*uK);float y=fract((p.y-R.y)/R.w+uT*.06);c+=uN*.026*pow(y,5.)*uK;c+=uN*.030*hg(g/260.)*uK;c+=uN*.014*(h2(floor(p*.5)+floor(uT*20.))-.5)*uK;c*=1.-.42*q*exp(d*.024)*uK;c+=uN*smoothstep(-2.,-.8,d)*.20*q*uK;return c;}`,
    // Buồng lái: vòng ngắm, tia quét ra-đa, lưới toạ độ, đường ngắm theo chuột
    lai: C + `vec3 c=m*(1.+(p.y-R.y)/R.w*.10*uK);c=mix(c,uN,ke(p-R.xy,30.,.9)*.045*uK);vec2 q=vec2(R.x+R.z*.5,R.y+R.w*.06);float r=length(p-q);c=mix(c,uN,smoothstep(1.3,.3,abs(mod(r,130.)-65.))*.085*uK);float an=atan(p.y-q.y,p.x-q.x)/6.2832;float s=fract(an+uT*(.03+.09*uV));c+=uN*.075*pow(s,9.)*smoothstep(620.,0.,r)*uK;if(abs(p.x-l.x)<.5||abs(p.y-l.y)<.5)c=mix(c,uN,.11*uK);c+=uN*smoothstep(-1.8,-.7,d)*(.22+.4*hg(g/280.))*uK;return c;}`,
    // Đồng cỏ: giấy màu nước, mây trôi trên đầu khung, cỏ lay dưới chân; ban đêm là đom đóm
    dong: C + `float w=fb(p*.006+I*5.);vec3 c=m*(1.+((w-.45)*.09+(ns(p*.7)-.5)*.02)*uK);float y=R.y+R.w-p.y,s=smoothstep(170.,0.,y);if(uD<.5){c=mix(c,uS,s*.34*uK);float a=fb(vec2(p.x*.0065-uT*.014+I*4.,y*.016));c=mix(c,vec3(1.),smoothstep(.46,.60,a)*s*.75*uK);}
float b=p.y-R.y;if(b<74.)for(int j=0;j<3;j++){float J=float(j),cw=8.+J*2.;for(int k=-1;k<=1;k++){float id=floor(p.x/cw)+float(k),H=(58.-J*14.)*(.45+.55*h1(id*1.3+J*9.+I*50.));if(b>H)continue;float t=b/H,x=(id+.5+(h1(id+J)-.5)*.7)*cw+(sin(uT*1.15+p.x*.011+J)*5.+sin(uT*2.3+id)*1.6)*t*t*(1.+hg(g/160.)*1.6);float on=smoothstep(cw*.40*(1.-t)+.6,cw*.40*(1.-t)-.2,abs(p.x-x));c=mix(c,uN*(uD>.5?.55+J*.16:.86+J*.12),on*(uD>.5?.55:.30+J*.10)*uK);}}
if(uD>.5)for(int j=0;j<7;j++){float J=float(j)+I*9.;vec2 q=R.xy+R.zw*vec2(fract(h1(J)+.05*sin(uT*.21+J)),fract(h1(J+3.)*.55+.06*sin(uT*.33+J*2.)));float f=pow(.5+.5*sin(uT*(.7+h1(J+5.))+J*4.),3.);float r=length(p-q);c+=uS*(exp(-r*r/9.)*.9+exp(-r*r/420.)*.13)*f*uK;}return c;}`,
    // Anime: tô phẳng, chấm in chuyển sắc ở góc, vạch tốc độ khi có "nổ"
    anime: C + `vec2 e=(p-R.xy)/R.zw;vec2 q=mat2(.707,-.707,.707,.707)*p/9.,f=fract(q)-.5;float k=smoothstep(.62,1.35,e.x*.62+(1.-e.y)*.78);vec3 c=m;c=mix(c,uS,smoothstep(.06,-.06,length(f)-.56*k)*.17*uK);float k2=smoothstep(.70,1.25,(1.-e.x)*.35+e.y*.78);c=mix(c,uN,smoothstep(.06,-.06,length(f)-.40*k2)*.10*uK);if(uB<1.1){vec2 z=p-uX*uR/uCs;float an=atan(z.y,z.x),n=ns(vec2(an*24.,floor(uB*14.)*7.)),r=length(z);c=mix(c,uN,step(.60,n)*smoothstep(90.,380.,r)*(1.-uB/1.1)*.45);}return c;}`,
    // Hiệp sĩ tro tàn: đá nứt, ánh lửa chập chờn từ chân khung, tàn lửa bay lên
    hiep: C + `float n=fb(p*.011+I*9.),n2=fb(p*.055);float nut=smoothstep(.030,.0,abs(fb(p*.0075+vec2(20.,I*4.))-.47));vec3 c=m*(1.+((n-.45)*.70+(n2-.45)*.34)*uK);c*=1.-nut*.40*uK;c*=1.-.38*exp(d*.020)*uK;float fl=.82+.12*sin(uT*6.3+sin(uT*2.9)*2.)+.06*sin(uT*17.),y=p.y-R.y;c+=uN*(.115*exp(-y/150.)*fl+.055*hg(g/250.)*fl)*uK;
for(int j=0;j<3;j++){float J=float(j),s=52.+J*20.;vec2 w=vec2(p.x+sin(p.y*.021+uT*.7+J*2.)*11.,p.y-uT*(20.+J*13.+uV*16.))/s,id=floor(w),f=fract(w)-.5;vec2 h=h22(id+J*13.)-.5;float on=step(.80,h2(id+J*7.+I));float r=length(f-h*.7)*s;c+=uN*on*(exp(-r*r/2.2)*1.1+exp(-r*r/40.)*.12)*smoothstep(R.w*.85,40.,y)*(.5+.5*sin(uT*5.+h.x*40.))*uK;}
c+=uS*smoothstep(-1.6,-.6,d)*.30*uK+uS*smoothstep(1.1,.2,abs(d+6.))*.13*uK;return c;}`,
    // Game 8-bit: mọi thứ theo ô 4 px, chuyển màu bằng chấm rải, sao nhấp nháy
    pixel: C + `vec2 id=floor(p/4.);float k=(id.y*4.-R.y)/R.w;vec2 z=mod(id,4.);float th=(mod(z.x,2.)*2.+mod(z.x+z.y,2.)*3.+floor(z.y/2.)*1.+floor(z.x/2.)*.5)/7.;vec3 c=m;if(k*3.2<th)c=mix(m,m*(uD>.5?.80:.93),uK);if((1.-k)*4.6<th)c=mix(m,mix(m,uS,.10),uK);float t=floor(uT*2.);float on=step(.9935,h2(id+I*17.))*step(.45,k);c+=uN*on*step(.55,h2(id+t*.13))*(uD>.5?.30:-.14)*uK;vec2 lq=floor(l/4.);if(max(abs(id.x-lq.x),abs(id.y-lq.y))<1.)c=mix(c,uN,.35*uK);return c;}`,
    // Đồng thau: mặt da thuộc, nẹp đồng quanh khung, đinh tán ở góc
    thau: C + `float n=fb(p*.16),n2=fb(p*.012+I*5.);vec3 c=m*(1.+((n-.45)*.20+(n2-.45)*.30)*uK);c*=1.-.22*exp((d+8.)*.05)*uK;c+=uN*.035*hg(g/300.)*uK;float x=smoothstep(-8.6,-7.6,d);float s=ns(vec2(p.x*.6,p.y*.6))*.5+ns(p*vec2(.02,1.4))*.25+ns(p*vec2(1.4,.02))*.25;vec3 t=uN*(.50+.28*s+.55*hg(g/230.));t*=1.+.35*smoothstep(-2.4,-.9,d)-.45*smoothstep(-6.4,-7.6,d);vec2 q=abs(p-R.xy-R.zw*.5)-R.zw*.5+15.;float r=length(q);c=mix(c,t,x*uK);vec3 v=uN*(.62+.5*clamp((-(q.x*sign(p.x-R.x-R.z*.5))*.5+q.y*sign(p.y-R.y-R.w*.5))/5.,-1.,1.));c=mix(c,v,smoothstep(5.6,4.8,r)*uK);c*=1.-.5*smoothstep(1.2,.2,abs(r-6.))*uK;return c;}`,
  };

  function tao(host, frag, o = {}) {
    const cv = document.createElement('canvas'); host.append(cv);
    const g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!g) { cv.remove(); return null; }
    const mk = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw Error('shader: ' + g.getShaderInfoLog(x)); return x; };
    const pr = g.createProgram();
    g.attachShader(pr, mk(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(v,0,1);}'));
    g.attachShader(pr, mk(g.FRAGMENT_SHADER, DAU + frag)); g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(pr));
    g.useProgram(pr); g.bindVertexArray(g.createVertexArray());
    const loc = {}, U = (n) => (n in loc ? loc[n] : (loc[n] = g.getUniformLocation(pr, n)));
    const u = { uT: Math.random() * 40, uK: 1, uV: .15, uB: 60, uD: 0, uM: [.7, .4], uX: [.5, .5], uBo: 14, uCat: 0, uAl: 1, uTren: 0, uN: [1, 1, 1], uS: [1, 1, 1], uG: [1, 1, 1], ...o.u };
    const P = new Float32Array(N * 4), M = new Float32Array(N * 3), O = new Float32Array(N), C4 = new Float32Array(N * 4), A4 = new Float32Array(N * 4).fill(1); let so = 0;
    const m = { x: .7, y: .4 }; let net = 1, raf = 0, tr = 0, chet = false, dung = false, cham = 0, dong = performance.now(), hen = 0;
    const co = () => { const d = Math.min(1.25, devicePixelRatio || 1) * net; cv.width = Math.max(2, Math.round(innerWidth * d)); cv.height = Math.max(2, Math.round(innerHeight * d)); u.uCs = cv.width / Math.max(1, innerWidth); };
    // khung: [{ x, y, w, h, m: [r, g, b], o, c, a }] theo toạ độ cửa sổ (gốc trên trái); c, a: xem dac() ở trên
    function khung(ds) { so = Math.min(N, ds.length); ds.slice(0, N).forEach((k, i) => { P.set([k.x, innerHeight - k.y - k.h, k.w, k.h], i * 4); M.set(k.m, i * 3); O[i] = k.o; C4.set(k.c || [0, 0, 0, 0], i * 4); A4.set(k.a || [1, 1, 1, 0], i * 4); }); if (dung && !chet) ve(); }
    function ve() {
      u.uM[0] += (m.x - u.uM[0]) * .10; u.uM[1] += (m.y - u.uM[1]) * .10;
      g.viewport(0, 0, cv.width, cv.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); if (!so) return;
      g.uniform2f(U('uR'), cv.width, cv.height); g.uniform1i(U('uSo'), so); g.uniform4fv(U('uP[0]'), P); g.uniform3fv(U('uMa[0]'), M); g.uniform1fv(U('uO[0]'), O); g.uniform4fv(U('uC[0]'), C4); g.uniform4fv(U('uA[0]'), A4);
      for (const n in u) { const v = u[n], w = U(n); if (w) Array.isArray(v) ? g['uniform' + v.length + 'fv'](w, v) : g.uniform1f(w, v); }
      g.drawArrays(g.TRIANGLES, 0, 3);
    }
    // 40 hình/giây khi có thao tác hoặc Claude đang làm; ngồi yên thì 20 để đỡ tốn máy
    const lap = (t) => {
      if (chet) return; raf = requestAnimationFrame(lap);
      const nhanh = t - dong < 2500 || u.uB < 3 || u.uV > .3;
      if (document.hidden || dung || t - tr < (nhanh ? 24 : 49)) return;
      const d = Math.min(.1, (t - tr) / 1000);
      if (nhanh && d > .06 && t - hen > 400 && ++cham > 30 && net > .5) { net *= .8; cham = 0; co(); }
      tr = t; u.uT += d; u.uB += d; ve();
    };
    const di = (e) => { m.x = e.clientX / innerWidth; m.y = 1 - e.clientY / innerHeight; dong = performance.now(); };
    const cr = () => { co(); hen = performance.now(); if (dung) ve(); };
    addEventListener('pointermove', di, { passive: true }); addEventListener('resize', cr);
    const go = () => { chet = true; cancelAnimationFrame(raf); removeEventListener('pointermove', di); removeEventListener('resize', cr); cv.remove(); };
    cv.addEventListener('webglcontextlost', () => { if (chet) return; go(); if (o.mat) o.mat(); });
    co(); raf = requestAnimationFrame(lap);
    return { cv, u, khung, ve, no(x, y, mau) { u.uX = [x / innerWidth, 1 - y / innerHeight]; if (mau) u.uG = mau; u.uB = 0; dong = performance.now(); }, ngung(v) { v = !!v; if (chet) return; const cu = dung; dung = v; if (v) { cancelAnimationFrame(raf); raf = 0; ve(); } else if (cu && !raf) { tr = performance.now(); raf = requestAnimationFrame(lap); } }, get net() { return net; }, get loi() { return g.getError(); },
      huy() { go(); const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } };
  }
  // GPU sập (driver đồ hoạ khởi động lại) là mất mọi canvas WebGL và bộ giải mã video. Hẹn dựng lại, thưa dần; quá 4 lần trong 10 phút thì thôi,
  // khỏi lặp mãi trên máy hỏng driver. Trả về false khi đã thôi.
  function hoi(fn) { let n = 0, t = 0, h = 0; return () => { const nay = Date.now(); if (nay - t > 600000) n = 0; t = nay; const cho = [1200, 5000, 20000, 130000][n++]; clearTimeout(h); if (cho) h = setTimeout(fn, cho); return !!cho; }; }
  return { tao, MAT, N, hoi };
})();
