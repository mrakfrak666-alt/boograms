#define HAS_GLASS
#define HAS_VOL
#define GLASS_MAT 5
// jar with weather inside. shape0 weather 0 storm 1 galaxy 2 aurora 3 fire ; shape1 stopper 0 cork 1 gold cap
float jar(vec3 p){float b=sdCyl(p-vec3(0,-0.17,0),0.62,0.62,0.20);float n=sdCyl(p-vec3(0,0.52,0),0.40,0.14,0.03);b=smin(b,n,0.16);b=smin(b,sdTorus(p-vec3(0,0.655,0),0.405,0.050),0.02);return b;}
float mapG(vec3 p){return jar(p+vec3(0,0.05,0));}
vec2 map(vec3 p){
  p.y+=0.05;vec2 r=vec2(9.0,0.0);
  float st=uShape[1]<0.5?sdCone(p-vec3(0,0.76,0),0.335,0.40,0.18,0.05)+0.010*noise(p*16.0):min(sdCyl(p-vec3(0,0.77,0),0.44,0.10,0.04),sdSphere(p-vec3(0,0.95,0),0.10));
  r=U(r,st,0.0);
  float rope=sdTorus(p-vec3(0,0.42+0.012*sin(atan(p.z,p.x)*1.0),0),0.462,0.036)+0.008*sin(atan(p.z,p.x)*46.0+p.y*70.0);r=U(r,rope*0.8,1.0);
  vec3 t=p-vec3(0.20,0.22,0.625);t.xy=rot(0.20)*t.xy;t.z+=0.35*t.x*t.x;r=U(r,extr(sdBox2(t.xy,vec2(0.135,0.105),0.03),t.z,0.018,0.012),2.0);
  vec2 g=t.xy;float bolt=min(max(abs(g.x-0.35*g.y-0.012)-0.022,abs(g.y-0.030)-0.040),max(abs(g.x-0.35*g.y+0.012)-0.022,abs(g.y+0.030)-0.040));r=U(r,extr(bolt,t.z-0.012,0.016,0.004),3.0);
  // land / pebble floor
  float fl=smax(jar(p)+0.055,p.y+0.60-0.03*sin(p.x*9.0)*cos(p.z*8.0),0.05);r=U(r,fl,4.0);
  r.x*=0.9;return r;
}
vec4 volume(vec3 ro,vec3 rd,float ta,float tb){
  int k=int(uShape[0]+0.5);Mat c=getMat(6);vec3 A=c.a,B=c.b;
  float n=26.0;float dt=min((tb-ta)/n,0.075);float t=ta+dt*0.5;vec3 acc=vec3(0.0);float T=1.0;
  float ph=floor(uTime*1.3);float fl=step(0.42,hash1(ph))*exp(-fract(uTime*1.3)*5.0)+step(0.65,hash1(ph+7.0))*exp(-abs(fract(uTime*1.3)-0.35)*16.0);if(uGlowK>0.0)fl=uGlowK;
  float bx=0.22*(hash1(ph+2.0)-0.5);
  for(int i=0;i<26;i++){
    if(t>tb||T<0.03)break;vec3 p=ro+rd*t;p.y+=0.05;float inside=smoothstep(0.0,0.10,-(jar(p)+0.045));
    if(k==0){
      float bb=fbm(p*3.1+5.0)-0.5;float h=smoothstep(-0.10,0.06,p.y+0.75*bb)*smoothstep(0.50,0.22,p.y-0.3*bb);float d=fbm(p*4.2+vec3(uTime*0.10,0.0,uTime*0.06));d=smoothstep(0.34,0.60,d+0.08*h)*h*inside;
      float li=clamp(0.10+2.1*(p.y+0.02)+0.30*dot(normalize(p+0.001),LK)+0.9*(fbm(p*6.0+2.0)-0.5),0.0,1.15);vec3 col=mix(A,B,li)*0.95+vec3(0.75,0.85,1.3)*fl*exp(-6.0*length(p.xz-vec2(bx,0.0)))*1.6;
      float a=1.0-exp(-d*dt*15.0);acc+=T*a*col;T*=1.0-a;
      vec2 q=p.xz-vec2(bx+0.10*sin(p.y*13.0+ph)+0.05*sin(p.y*31.0+ph*2.0),0.05*sin(p.y*17.0));float bl=exp(-length(q)*30.0)*step(p.y,0.10)*step(-0.56,p.y);acc+=T*mix(B,vec3(0.75,0.88,1.3),0.7)*bl*(fl*9.0+0.25)*dt*14.0*inside;
      vec2 rc=p.xz*15.0;vec2 ri=floor(rc);float rh=hash(vec3(ri,1.0));vec2 rf=fract(rc)-0.5;float rn=step(0.72,rh)*smoothstep(0.17,0.03,length(rf))*smoothstep(0.35,0.75,fract(p.y*2.4+uTime*2.6+rh*17.0));acc+=T*mix(B,vec3(0.6,0.8,1.2),0.5)*rn*step(p.y,0.02)*dt*13.0*inside;
    }else if(k==1){
      vec3 q=p-vec3(0,-0.06,0);q.yz=rot(0.55)*q.yz;float rr=length(q.xz);float a=atan(q.z,q.x);float arm=0.5+0.5*cos(2.0*a-rr*13.0+uTime*0.7);float dn=exp(-abs(q.y)*17.0)*exp(-rr*3.4)*(0.35+1.5*arm*arm)*inside;
      vec3 col=mix(B,A,smoothstep(0.05,0.48,rr))*2.3+vec3(1.0,0.85,0.6)*exp(-rr*12.0)*5.0;float al=1.0-exp(-dn*dt*12.0);acc+=T*al*col;T*=1.0-al*0.75;
      float neb=smoothstep(0.45,0.8,fbm(p*3.0+4.0))*inside;acc+=T*A*neb*dt*0.9;vec3 sc=floor(p*13.0);vec3 h=hash3(sc);float s=step(0.90,h.x)*smoothstep(0.30,0.0,length(fract(p*13.0)-0.3-0.4*h.yzx));acc+=T*s*vec3(1.0)*dt*22.0*(0.6+0.4*sin(uTime*3.0+h.y*30.0))*inside;
    }else if(k==2){
      float w=0.16*sin(p.x*4.2+uTime*0.8)+0.07*sin(p.x*9.0-uTime*1.1);float cur=exp(-abs(p.z-w)*17.0);float v=smoothstep(-0.52,-0.10,p.y)*smoothstep(0.42,0.0,p.y);float st=0.55+0.45*noise(vec3(p.x*15.0,p.y*1.2,uTime*0.7));vec3 col=mix(A,B,smoothstep(-0.45,0.28,p.y));acc+=T*col*cur*v*st*dt*19.0*inside;T*=1.0-cur*v*dt*2.0;
      vec3 h=hash3(floor(p*14.0));acc+=T*step(0.94,h.x)*smoothstep(0.3,0.0,length(fract(p*14.0)-0.5))*dt*15.0*inside*step(0.0,p.y);
    }else{
      vec3 q=p;q.y+=0.50;float w=0.36-0.30*q.y;float d=fbm(vec3(p.x*4.4,p.y*2.6-uTime*1.5,p.z*4.4));float fm=smoothstep(0.0,0.5,1.0-length(p.xz)/max(w,0.02)*0.8-q.y*0.60+(d-0.5)*1.7);float ht=clamp(fm*1.35-q.y*0.35,0.0,1.0);vec3 col=mix(A,B,ht)*2.2+vec3(1.0,0.9,0.6)*pow(ht,4.0)*1.8;float al=1.0-exp(-fm*fm*dt*9.0*inside);acc+=T*al*col;T*=1.0-al*0.8;
    }
    t+=dt;
  }
  return vec4(acc,clamp(1.0-T+max(acc.r,max(acc.g,acc.b))*0.35,0.0,1.0));
}
