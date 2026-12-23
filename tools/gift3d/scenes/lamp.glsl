#define HAS_GLASS
#define HAS_VOL
#define GLASS_MAT 5
// lava lamp. shape0 blob seed
float vessel(vec3 p){float y=p.y;float r=0.40-0.13*smoothstep(-0.30,0.72,y)-0.10*smoothstep(-0.30,-0.62,y);return (length(p.xz)-r)*0.94;}
float mapG(vec3 p){p.y+=0.0;return smax(vessel(p),abs(p.y-0.04)-0.66,0.03);}
float blobs(vec3 p){
  float d=length(p-vec3(0,-0.60,0))-0.27;d=smax(d,-(p.y+0.62),0.02);
  for(int i=0;i<6;i++){float f=float(i);float sp=0.20+0.07*hash1(f+uShape[0]);float y=-0.46+0.98*(0.5+0.5*sin(uTime*sp+f*2.1+uShape[0]));float r=0.085+0.055*hash1(f*3.1+uShape[0]);float w=0.115*(1.0-smoothstep(-0.2,0.7,y)*0.5);vec3 c=vec3(w*sin(f*2.4+uTime*0.21),y,w*cos(f*1.9+uTime*0.17));d=smin(d,sdEll(p-c,vec3(r,r*1.25,r)),0.17);}
  return d;
}
vec2 map(vec3 p){
  vec2 r=vec2(smax(blobs(p),vessel(p)+0.035,0.03),0.0);
  float base=sdCone(p-vec3(0,-0.83,0),0.47,0.325,0.26,0.03);r=U(r,base,1.0);r=U(r,sdTorus(p-vec3(0,-0.575,0),0.335,0.028),2.0);r=U(r,sdCyl(p-vec3(0,-1.085,0),0.50,0.035,0.02),2.0);
  float cap=sdCone(p-vec3(0,0.86,0),0.262,0.165,0.17,0.03);r=U(r,cap,1.0);r=U(r,sdTorus(p-vec3(0,0.70,0),0.268,0.022),2.0);
  vec3 k=p-vec3(0.0,-0.88,0.425);k.yz=rot(-0.28)*k.yz;r=U(r,sdCyl(k.xzy,0.055,0.030,0.012),2.0);
  r.x*=0.88;return r;
}
vec4 volume(vec3 ro,vec3 rd,float ta,float tb){
  Mat c=getMat(6);float len=min(tb-ta,0.9);vec3 m=ro+rd*(ta+0.5*len);float g=len*(0.55+0.55*smoothstep(0.5,-0.6,m.y));vec3 col=mix(c.a,c.b,smoothstep(-0.6,0.6,m.y));float a=1.0-exp(-g*1.35);return vec4(col*a*0.95,a*0.88);
}
