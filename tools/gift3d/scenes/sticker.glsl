#define BOUND 1.42
// animated ghost. shape0 = emotion, uTime = loop phase 0..1
#define TAU 6.2831853
float heart2(vec2 p){p.x=abs(p.x);if(p.y+p.x>1.0)return length(p-vec2(0.25,0.75))-0.3535;return sqrt(min(dot(p-vec2(0.0,1.0),p-vec2(0.0,1.0)),dot(p-0.5*max(p.x+p.y,0.0),p-0.5*max(p.x+p.y,0.0))))*sign(p.x-p.y);}
float heart3(vec3 p,float s,float th){p/=s;return extr(heart2(p.xy+vec2(0.0,0.5)),p.z,th,th*0.75)*s*0.85;}
float arm(vec3 p,float sx,float ang,float len){vec3 q=vec3(p.x*sx,p.yz)-vec3(0.50,-0.06,0.13);q.xy=rot(ang)*q.xy;return sdRCone(q,vec3(-0.02,0,0),vec3(len,0,0),0.135,0.105);}
float zed(vec3 p,float s){p/=s;float d=min(sdBox(p-vec3(0,0.42,0),vec3(0.40,0.12,0.12),0.05),sdBox(p+vec3(0,0.42,0),vec3(0.40,0.12,0.12),0.05));vec3 q=p;q.xy=rot(0.83)*q.xy;return min(d,sdBox(q,vec3(0.50,0.12,0.12),0.05))*s;}
vec2 map(vec3 p){
  int e=int(uShape[0]+0.5);float t=uTime;float w=sin(t*TAU),w2=sin(t*TAU*2.0);
  vec3 o=p;vec2 r=vec2(9.0,0.0);float d;
  if(e==0)p.xy=rot(0.05*w)*p.xy;
  if(e==2){p.xy=rot(0.05*sin(t*TAU*3.0))*p.xy;p.y-=0.05*abs(sin(t*TAU*3.0));}
  if(e==6){p.x-=0.022*sin(t*TAU*6.0);}
  if(e==7){p.y-=0.12*pow(abs(sin(t*PI)),0.7);}
  if(e==8){p.y-=0.10*abs(sin(t*TAU));p.xy=rot(0.10*w)*p.xy;}
  if(e==5){p.xy=rot(0.07*w)*p.xy;}
  if(e==9){p.y-=0.05*abs(w);}
  float sq=1.0+(e==2?0.045*sin(t*TAU*6.0):e==4?0.040*w:0.028*w2);
  p.y=(p.y+0.62)/sq-0.62;p.xz*=sqrt(sq);p.y+=0.10;
  // body
  float a=atan(p.z,p.x);float b=sdRCone(p,vec3(0.0,0.22,0.0),vec3(0.0,-0.48,0.0),0.560,0.650);b=smax(b,-0.60+0.085*cos(a*6.0+0.5+(e==0||e==8?w*0.6:0.0))-p.y,0.13);
  float aL=-0.70,aR=-0.70,lL=0.23,lR=0.23;
  if(e==0){aR=0.62+0.40*w2;lR=0.43;}
  if(e==2){aL=-1.15;aR=-1.15;}
  if(e==7){aL=0.50;aR=0.50;lL=lR=0.33;}
  if(e==8){aL=0.62+0.25*w2;aR=0.62-0.25*w2;lL=lR=0.40;}
  if(e==5){aR=-0.35;}
  float hit=smoothstep(0.0,0.42,t)-smoothstep(0.46,0.54,t);
  if(e==12){aR=0.10+0.72*hit;lR=0.38;aL=-0.35;}
  float ar=min(arm(p,1.0,aR,lR),arm(p,-1.0,aL,lL));
  if(e==9||e==11||e==1||e==13){vec3 q=vec3(abs(p.x),p.yz);ar=sdRCone(q,vec3(0.50,-0.08,0.28),vec3(0.33,-0.17,0.66),0.130,0.100);}
  if(e==10){vec3 q=p;ar=min(arm(p,-1.0,-0.7,0.23),sdRCone(q,vec3(0.50,-0.14,0.28),vec3(0.20,-0.09,0.66),0.125,0.095));}
  b=smin(b,ar,0.11);r=vec2(b,0.0);
  // cheeks
  vec3 m=vec3(abs(p.x),p.yz);vec3 c=m-vec3(0.350,0.040,0.462);c.xz=rot(-0.55)*c.xz;r=U(r,sdEll(c,vec3(0.082,0.052,0.040)),3.0);
  // eyes
  vec3 ey=m-vec3(0.215,0.19,0.518);float blink=smoothstep(0.03,0.0,abs(t-0.55));
  if(e==1){float s=0.205*(1.0+0.13*w2);vec3 h=m-vec3(0.225,0.185,0.545);h.yz=rot(0.12)*h.yz;h.xy=rot(-0.14)*h.xy;r=U(r,heart3(h,s,0.22),4.0);}
  else if(e==2){vec3 h=m-vec3(0.215,0.17,0.548);r=U(r,max(sdTorusZ(h,0.078,0.020),-h.y),1.0);}
  else if(e==4){vec3 h=m-vec3(0.215,0.18,0.552);r=U(r,max(sdTorusZ(h,0.076,0.019),h.y),1.0);}
  else if(e==5){vec3 h=p-vec3(0.0,0.200,0.575);h.z+=0.32*h.x*h.x;vec3 g=vec3(abs(h.x),h.yz)-vec3(0.205,0,0);r=U(r,extr(sdBox2(g.xy+vec2(0.0,-0.005),vec2(0.170,0.108-0.03*smoothstep(0.0,-0.2,g.y)),0.055),g.z,0.040,0.02),1.0);r=U(r,sdBox(h-vec3(0,0.045,0),vec3(0.07,0.018,0.022),0.015),4.0);r=U(r,sdCaps(m,vec3(0.36,0.255,0.49),vec3(0.59,0.255,0.10),0.020),4.0);}
  else if(e==7){r=U(r,sdEll(ey+vec3(0,-0.01,-0.012),vec3(0.118,0.135,0.055)),6.0);r=U(r,sdEll(ey+vec3(0,-0.005,-0.055),vec3(0.046,0.052,0.028)),1.0);}
  else{vec3 g=ey;if(e==10){g.x-=0.0;}
    vec3 sz=vec3(0.078,0.112,0.055);if(e==0||e==8||e==9||e>=11||e==3)sz.y*=1.0-0.85*blink;
    r=U(r,sdEll(g,sz),1.0);vec3 hl=p-vec3(0.215*sign(p.x)-0.026,0.235,0.566);if(e==10)hl=p-vec3(0.215*sign(p.x)+0.022,0.250,0.562);
    if(blink<0.4||e==6||e==10)r=U(r,sdSphere(hl,0.027),6.0);
    if(e==3||e==9||e>=11)r=U(r,sdSphere(p-vec3(0.215*sign(p.x)+0.026,0.148,0.569),0.015),6.0);}
  if(e==6){vec3 h=m-vec3(0.215,0.330,0.520);h.xy=rot(0.42)*h.xy;r=U(r,sdCaps(h,vec3(-0.095,0,0),vec3(0.085,0,0),0.026),1.0);}
  if(e==3){vec3 h=m-vec3(0.215,0.345,0.515);h.xy=rot(-0.42)*h.xy;r=U(r,sdCaps(h,vec3(-0.080,0,0),vec3(0.070,0,0),0.020),1.0);}
  // mouths
  vec3 s=p-vec3(0.0,0.085,0.585);
  if(e==0||e==8||e==9||e>=11){vec3 h=p-vec3(0.0,0.062,0.562);r=U(r,smax(sdEll(h,vec3(0.092,0.100,0.050)),h.y-0.020,0.01),2.0);}
  else if(e==2){vec3 h=p-vec3(0.0,0.050,0.548);r=U(r,smax(sdEll(h,vec3(0.150,0.165+0.02*w2,0.062)),h.y-0.022,0.012),2.0);}
  else if(e==3||e==6){vec3 h=p-vec3(0.0,0.010,0.590);r=U(r,max(sdTorusZ(h,0.066,0.0185),-h.y+0.012),1.0);}
  else if(e==7){r=U(r,sdEll(p-vec3(0.0,0.000,0.570),vec3(0.066,0.088,0.045)),2.0);}
  else if(e==10){r=U(r,sdCaps(p-vec3(0.02,0.055,0.590),vec3(-0.045,0,0),vec3(0.045,0.014,0),0.0175),1.0);}
  else{s.yz=rot(-0.12)*s.yz;r=U(r,max(sdTorusZ(s,0.060,0.0185),s.y+0.010),1.0);}
  // props
  if(e==1){for(int i=0;i<4;i++){float f=float(i);float ph=fract(t+f*0.25);vec3 c0=vec3((f<1.5?-1.0:1.0)*(0.80+0.10*mod(f,2.0)),-0.20+1.10*ph,0.10);vec3 h=o-c0;h.xy=rot(0.35*sin(ph*TAU+f))*h.xy;float sc=0.20*smoothstep(0.0,0.25,ph)*smoothstep(1.0,0.72,ph);if(sc>0.02)r=U(r,heart3(h,sc,0.22),4.0);}}
  if(e==2){float ph=fract(t*2.0);vec3 h=m-vec3(0.40+0.30*ph,0.22+0.22*ph-0.62*ph*ph,0.50);r=U(r,sdEll(h,vec3(0.052,0.070,0.045)*(1.0-0.6*ph)),5.0);}
  if(e==3){for(int i=0;i<2;i++){float ph=fract(t+float(i)*0.5);vec3 h=m-vec3(0.265+0.05*ph,0.060-0.62*ph,0.565+0.05*ph);r=U(r,sdEll(h,vec3(0.050,0.072,0.040)*smoothstep(0.0,0.18,ph)+0.001),5.0);}
    r=U(r,sdEll(o-vec3(0,-0.80,0.10),vec3(0.86+0.02*w,0.050,0.62)),5.0);}
  if(e==4){vec3 h=p-vec3(0.0,0.60,0.0);float dr=smoothstep(0.0,0.62,h.y);h.x+=dr*dr*0.42;h.y+=dr*dr*0.10;d=sdCone(h-vec3(0,0.22,0),0.44,0.05,0.32,0.05)*0.75;r=U(r,d,4.0);r=U(r,sdTorus(p-vec3(0,0.525,0),0.455,0.085),6.0);r=U(r,sdSphere(p-vec3(-0.50,0.97,0.0),0.10),6.0);
    for(int i=0;i<3;i++){float ph=fract(t+float(i)/3.0);vec3 z=o-vec3(0.56+0.40*ph,0.36+0.62*ph,0.30);z.xy=rot(0.22*sin(ph*TAU))*z.xy;float sc=(0.10+0.13*ph)*smoothstep(1.0,0.80,ph)*smoothstep(0.0,0.12,ph);if(sc>0.02)r=U(r,zed(z,sc),5.0);}}
  if(e==5){for(int i=0;i<3;i++){float f=float(i);float ph=fract(t+f/3.0);float sc=0.17*sin(ph*PI);vec3 h=o-vec3(f<0.5?-0.82:0.80+0.06*f,0.55-0.42*f,0.20);if(sc>0.02){vec3 k=abs(h/sc);float st=pow(pow(k.x,0.55)+pow(k.y,0.55),1.0/0.55)-1.0;r=U(r,max(st*sc*0.28,abs(h.z)-0.035),4.0);}}}
  if(e==6){for(int i=0;i<2;i++){float ph=fract(t*2.0+float(i)*0.5);vec3 h=vec3(abs(o.x),o.yz)-vec3(0.46+0.46*ph,0.56+0.20*ph,0.0);r=U(r,sdSphere(h,0.115*sin(ph*PI)+0.001),6.0);}}
  if(e==7){vec3 h=o-vec3(0.78,0.66+0.05*w2,0.10);h.xy=rot(-0.22)*h.xy;d=min(sdRCone(h,vec3(0,-0.02,0),vec3(0,0.27,0),0.050,0.092),sdSphere(h-vec3(0,-0.19,0),0.066));r=U(r,d,4.0);}
  if(e==8){vec3 h=p-vec3(0.0,0.92,0.0);d=sdCone(h,0.25,0.015,0.27,0.012);r=U(r,d,4.0);r=U(r,sdSphere(h-vec3(0,0.28,0),0.075),5.0);r=U(r,sdTorus(h+vec3(0,0.26,0),0.240,0.035),5.0);
    vec3 q=o;q.y+=t*0.9;vec3 cell=vec3(0.45);vec3 id=floor(q/cell);float ty=mod(id.y,2.0);vec3 hh=hash3(vec3(id.x,mod(id.y,2.0),id.z)+3.0);vec3 f=q-(id+0.5)*cell-(hh-0.5)*0.16;f.xy=rot(hh.x*6.0+t*TAU)*f.xy;f.yz=rot(hh.y*6.0+t*TAU)*f.yz;if(hh.z>0.42)r=U(r,max(sdBox(f,vec3(0.050,0.034,0.012),0.006)*0.7,0.96-length(o.xz)),hh.x<0.34?2.0:hh.x<0.67?4.0:5.0);}
  if(e==9){vec3 h=p-vec3(0.0,-0.24+0.035*abs(w2),0.78);r=U(r,sdBox(h,vec3(0.255,0.200,0.200),0.03),4.0);r=U(r,sdBox(h-vec3(0,0.205,0),vec3(0.280,0.055,0.225),0.025),4.0);r=U(r,sdBox(h,vec3(0.052,0.268,0.232),0.012),5.0);r=U(r,sdBox(h,vec3(0.290,0.268,0.050),0.012)+0.004,5.0);
    vec3 k=vec3(abs(h.x)-0.095,h.y-0.325,h.z);k.xy=rot(-0.45)*k.xy;d=max(length(vec2(length(k.xy*vec2(0.8,1.25))-0.072,k.z*0.7))-0.026,-1.0);r=U(r,d,5.0);r=U(r,sdSphere(h-vec3(0,0.285,0),0.050),5.0);}
  if(e==10){for(int i=0;i<3;i++){float f=float(i);float ph=clamp(sin((t-f*0.16)*TAU),0.0,1.0);vec3 h=o-vec3(0.62+0.19*f,0.72+0.05*ph+0.05*f,0.10);r=U(r,sdSphere(h,0.070),4.0);}}
  if(e==11){float s=0.52*(1.0+0.07*pow(abs(w),2.0));vec3 h=p-vec3(0.0,-0.20,0.80);r=U(r,heart3(h,s,0.20),4.0);}
  if(e==12){ // auctioneer: bow tie and a gavel in the raised hand
    vec3 q=vec3(p.x,p.yz)-vec3(0.50,-0.06,0.13);q.xy=rot(aR)*q.xy;q-=vec3(lR+0.02,0.0,0.06);
    r=U(r,sdCaps(q,vec3(0.0,-0.13,0.0),vec3(0.0,0.44,0.0),0.036),4.0);
    vec3 k=vec3(q.y-0.50,q.x,q.z);r=U(r,sdCyl(k,0.150,0.225,0.035),4.0);r=U(r,sdCyl(vec3(k.x,abs(k.y)-0.135,k.z),0.166,0.026,0.012),5.0);
    vec3 b=p-vec3(0.0,-0.150,0.640);b.yz=rot(-0.15)*b.yz;vec3 l=vec3(abs(b.x),b.yz);l.xy-=vec2(0.105,0.0);
    r=U(r,smax(sdBox(l,vec3(0.085,0.040+0.55*max(l.x+0.085,0.0)*0.5,0.034),0.022),-1.0,0.01)*0.8,4.0);r=U(r,sdSphere(b-vec3(0,0,0.012),0.046),5.0);
    float ring=smoothstep(0.52,0.60,t)*smoothstep(0.98,0.70,t);if(ring>0.02)for(int i=0;i<3;i++){float f=float(i)-1.0;vec3 h=o-vec3(0.74+0.17*f,0.75+0.08*ring-0.05*abs(f),0.16);h.xy=rot(-0.50*f)*h.xy;r=U(r,sdCaps(h,vec3(0.0),vec3(0,0.13*ring,0),0.026),5.0);}
  }
  if(e==13){ // rich: hugs a big Boo coin that keeps turning
    vec3 h=(p-vec3(0.0,-0.30+0.025*w2,0.82))/0.92;h.xz=rot(0.62*w)*h.xz;vec3 c=vec3(h.x,h.z,h.y);
    r=U(r,sdCyl(c,0.330,0.060,0.028),4.0);vec3 f=vec3(h.xy,abs(h.z));r=U(r,sdTorusZ(f-vec3(0,0,0.060),0.262,0.018),5.0);
    float g=smax(sdBox2(h.xy-vec2(0.0,0.005),vec2(0.125,0.150),0.120),-0.125+0.020*cos(h.x*46.0)-h.y,0.02);vec2 y=vec2(abs(h.x)-0.048,h.y-0.045);g=max(g,-(length(y*vec2(1.0,0.78))-0.026));
    r=U(r,extr(g,f.z-0.058,0.020,0.008),5.0);
    for(int i=0;i<4;i++){float n=float(i);float ph=fract(t+n*0.25);float sc=0.15*sin(ph*PI);vec3 z=o-vec3((n<1.5?-1.0:1.0)*(0.76+0.12*mod(n,2.0)),0.02+0.52*mod(n,2.0)+0.20*ph,0.25);if(sc>0.02){vec3 k=abs(z/sc);float st=pow(pow(k.x,0.55)+pow(k.y,0.55),1.0/0.55)-1.0;r=U(r,max(st*sc*0.28,abs(z.z)-0.030),5.0);}}
  }
  r.x*=0.86;return r;
}
