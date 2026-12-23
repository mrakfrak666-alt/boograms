#version 300 es
precision highp float;
precision highp int;
out vec4 outColor;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uRot;
uniform float uZoom;
uniform vec2 uShift;
uniform int uAA;
uniform vec4 uMat[28];
uniform float uShape[10];
uniform float uGlowK;

#define PI 3.14159265359
#define MAXT 7.0

vec3 CX, CY, CZ;         // camera basis, world space
vec3 LK, LF, LB;         // key, fill, back lights, world space

mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float hash(vec3 p){p=fract(p*0.3183099+vec3(.1,.17,.13));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float hash1(float n){return fract(sin(n*127.1)*43758.5453);}
vec3 hash3(vec3 p){return vec3(hash(p),hash(p+19.7),hash(p+47.3));}
float noise(vec3 x){
  vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){float s=0.0,a=0.5;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=0.5;}return s;}

float smin(float a,float b,float k){float h=max(k-abs(a-b),0.0)/k;return min(a,b)-h*h*k*0.25;}
float smax(float a,float b,float k){float h=max(k-abs(a-b),0.0)/k;return max(a,b)+h*h*k*0.25;}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 U(vec2 a,float d,float m){return a.x<d?a:vec2(d,m);}

float sdSphere(vec3 p,float r){return length(p)-r;}
float sdEll(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.0)/k1;}
float sdBox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-r;}
float sdBox2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;}
float sdCaps(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0);return length(pa-ba*h)-r;}
float sdRCone(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0);return length(pa-ba*h)-mix(r1,r2,h);}
float sdTorus(vec3 p,float R,float r){return length(vec2(length(p.xz)-R,p.y))-r;}
float sdTorusZ(vec3 p,float R,float r){return length(vec2(length(p.xy)-R,p.z))-r;}
float sdCyl(vec3 p,float r,float h,float k){vec2 d=vec2(length(p.xz)-r+k,abs(p.y)-h+k);return min(max(d.x,d.y),0.0)+length(max(d,0.0))-k;}
float sdCone(vec3 p,float r1,float r2,float h,float k){ // capped cone along y, r1 bottom, r2 top, half height h
  vec2 q=vec2(length(p.xz),p.y);h-=k;r1-=k;r2-=k;
  vec2 k1=vec2(r2,h),k2=vec2(r2-r1,2.0*h);
  vec2 ca=vec2(q.x-min(q.x,(q.y<0.0)?r1:r2),abs(q.y)-h);
  vec2 cb=q-k1+k2*clamp(dot(k1-q,k2)/dot(k2,k2),0.0,1.0);
  float s=(cb.x<0.0&&ca.y<0.0)?-1.0:1.0;
  return s*sqrt(min(dot(ca,ca),dot(cb,cb)))-k;
}
float sdStar2(vec2 p,float r,float n,float m){
  float an=PI/n,en=PI/m;vec2 acs=vec2(cos(an),sin(an)),ecs=vec2(cos(en),sin(en));
  float bn=mod(atan(p.x,p.y),2.0*an)-an;p=length(p)*vec2(cos(bn),abs(sin(bn)));
  p-=r*acs;p+=ecs*clamp(-dot(p,ecs),0.0,r*acs.y/ecs.y);return length(p)*sign(p.x);
}
float extr(float d2,float z,float h,float k){vec2 w=vec2(d2+k,abs(z)-h+k);return min(max(w.x,w.y),0.0)+length(max(w,0.0))-k;}

vec3 pal(float t){return 0.5+0.5*cos(6.28318*(t+vec3(0.0,0.33,0.67)));}
vec3 toCam(vec3 v){return vec3(dot(v,CX),dot(v,CY),dot(v,CZ));}

// procedural studio, direction in camera space (x right, y up, z to viewer)
vec3 env(vec3 d,float rough){
  float y=d.y*0.5+0.5;
  float e=0.02+rough*0.55;
  vec3 c=mix(vec3(0.20,0.18,0.27),vec3(0.62,0.68,0.86),smoothstep(0.15,0.95,y));
  c=mix(c,vec3(0.10,0.09,0.15),smoothstep(0.30+e,-0.1-e,abs(d.y+0.12))*0.55*(1.0-rough));
  float k=dot(d,normalize(vec3(-0.52,0.70,0.50)));
  c+=vec3(1.55,1.50,1.42)*smoothstep(0.86-e*0.9,0.90+e*0.35,k);
  float k2=smoothstep(0.17+e,0.10-e*0.5,abs(d.x-0.80))*smoothstep(0.75+e,0.55-e*0.5,abs(d.y-0.05))*step(-0.6,d.z);
  c+=vec3(0.55,0.72,1.10)*k2*(1.0-0.45*rough);
  float k3=smoothstep(0.80-e,0.93,dot(d,normalize(vec3(0.15,-0.80,0.55))));
  c+=vec3(0.55,0.35,0.50)*k3*0.55;
  return c;
}
