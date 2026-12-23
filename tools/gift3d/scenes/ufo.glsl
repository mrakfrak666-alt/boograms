#define HAS_GLASS
#define HAS_VOL
#define GLASS_MAT 5
// shape0 passenger 0 ghost 1 alien ; shape1 cargo 0 star 1 donut 2 cow-ish cube
float mapG(vec3 p){p.y-=0.30;p.xy=rot(0.10)*p.xy;return smax(length((p-vec3(0,0.085,0))*vec3(1.0,0.95,1.0))-0.41,-(p.y-0.02),0.02);}
vec2 map(vec3 p){
  vec3 o=p;p.y-=0.30;p.xy=rot(0.10)*p.xy;
  float l=length(p.xz);
  float top=sdEll(p-vec3(0,0.0,0),vec3(0.98,0.215,0.98));float bot=sdEll(p-vec3(0,-0.02,0),vec3(0.98,0.20,0.98));
  float d=smin(smax(top,-p.y,0.03),smax(bot,p.y,0.03),0.02);d=smax(d,-(length(p-vec3(0,0.10,0))-0.37),0.02);vec2 r=vec2(d,0.0);
  r=U(r,sdTorus(p,0.945,0.050),1.0);r=U(r,sdTorus(p-vec3(0,0.115,0),0.44,0.040),1.0);r=U(r,sdCone(p-vec3(0,-0.215,0),0.27,0.40,0.045,0.015),1.0);r=U(r,sdCyl(p-vec3(0,-0.262,0),0.235,0.012,0.006),3.0);
  float n=10.0;float a=atan(p.z,p.x)+uTime*0.25;float s=6.28318/n;float ai=floor(a/s);float aa=mod(a,s)-s*0.5;vec3 q=vec3(cos(aa)*l,p.y,sin(aa)*l);
  r=U(r,sdSphere(q-vec3(0.735,0.125,0),0.062),mod(ai,2.0)<0.5?2.0:3.0);
  vec3 g=p-vec3(0.02,0.185,0);g.xz=rot(-0.42)*g.xz;
  float b=sdCaps(g,vec3(0,-0.10,0),vec3(0,0.085,0),0.165);r=U(r,b,4.0);
  g.yz=rot(0.10)*g.yz;vec3 e=vec3(abs(g.x)-0.068,g.y-0.100,g.z-0.156);if(uShape[0]>0.5)e.xy=rot(0.5)*e.xy;r=U(r,sdEll(e,uShape[0]>0.5?vec3(0.056,0.038,0.030):vec3(0.031,0.048,0.024)),6.0);
  vec3 c=o-vec3(0.0,-0.52+0.07*sin(uTime*1.4),0.0);c.xz=rot(uTime*0.8-1.62)*c.xz;int k=int(uShape[1]+0.5);
  if(k==0)r=U(r,extr(sdStar2(c.xy,0.205,5.0,2.8),c.z,0.055,0.035)*0.8,2.0);
  else if(k==1){c.yz=rot(0.9)*c.yz;r=U(r,sdTorus(c,0.115,0.062),2.0);}
  else {float cw=sdBox(c,vec3(0.15,0.10,0.09),0.05);cw=min(cw,sdBox(c-vec3(0.16,0.07,0.0),vec3(0.065,0.055,0.055),0.025));vec3 lg=vec3(abs(c.x)-0.09,c.y+0.12,abs(c.z)-0.05);cw=min(cw,sdCaps(lg,vec3(0,0.04,0),vec3(0,-0.05,0),0.022));r=U(r,cw,2.0);}
  r.x*=0.88;return r;
}
vec4 volume(vec3 ro,vec3 rd,float ta,float tb){
  // the abduction beam is drawn by beam() below, the dome itself stays clear
  return vec4(0.0);
}
#define HAS_BEAM
vec4 beam(vec3 ro,vec3 rd,float th){
  Mat m=getMat(3);float ta,tb;vec4 acc=vec4(0.0);float b=dot(ro,rd),c=dot(ro,ro)-1.75,h=b*b-c;if(h<0.0)return acc;h=sqrt(h);ta=-b-h;tb=min(-b+h,th);
  float dt=(tb-ta)/34.0;float t=ta+dt*0.5;vec3 col=vec3(0.0);
  for(int i=0;i<34;i++){if(t>tb)break;vec3 p=ro+rd*t;float y=p.y-0.02;float r=0.22+0.40*clamp(-y,0.0,1.3);float l=length(p.xz-vec2(0.03,0.0));float d=smoothstep(r,r*0.62,l)*step(y,0.02)*smoothstep(-1.12,-0.62,y);float st=0.72+0.28*sin(y*26.0+uTime*5.0);vec3 cc=m.b;col+=cc*d*st*dt*0.95;
    vec3 q=p*vec3(9.0,9.0,9.0)-vec3(0,uTime*1.8,0);vec3 hh=hash3(floor(q));col+=d*step(0.93,hh.x)*smoothstep(0.32,0.0,length(fract(q)-0.5))*dt*9.0;t+=dt;}
  float a=clamp(max(col.r,max(col.g,col.b))*0.85,0.0,0.85);return vec4(col,a);
}
