#define BOUND 1.40
// shape0 = how hard it boils (0..1), shape1 = flash
vec2 map(vec3 p){
  float boil=uShape[0];p.x+=0.018*boil*sin(uTime*31.0);p.y+=0.10;
  float o=sdEll(p-vec3(0,-0.10,0),vec3(0.86,0.72,0.86));float i=sdEll(p-vec3(0,-0.04,0),vec3(0.76,0.66,0.76));
  float pot=smax(o,-i,0.03);pot=smax(pot,p.y-0.30,0.05);
  vec2 r=vec2(pot,0.0);
  r=U(r,sdTorus(p-vec3(0,0.30,0),0.735,0.078),1.0);
  float a=atan(p.z,p.x);float l=length(p.xz);
  float s3=6.28318/3.0;float aa=mod(a+0.52,s3)-s3*0.5;vec3 q=vec3(cos(aa)*l,p.y,sin(aa)*l);r=U(r,sdRCone(q,vec3(0.50,-0.62,0),vec3(0.62,-0.92,0),0.115,0.070),1.0);
  vec3 h=vec3(abs(p.x)-0.90,p.y-0.02,p.z);r=U(r,length(vec2(length(h.xy)-0.135,h.z))-0.040,1.0);
  // ghost emblem
  vec3 g=p-vec3(0.0,-0.14,0.80);g.z+=0.42*g.x*g.x+0.30*g.y*g.y;float ga=max(sdBox2(g.xy-vec2(0,0.02),vec2(0.150,0.185),0.145),-(g.y+0.115+0.024*cos(g.x*42.0)));vec2 e=vec2(abs(g.x)-0.056,g.y-0.055);ga=max(ga,-(length(e*vec2(1.0,0.78))-0.030));r=U(r,extr(ga,g.z,0.075,0.018)*0.8,3.0);
  // liquid with bubbles
  float lv=0.155+0.020*sin(p.x*7.0+uTime*2.2)*cos(p.z*6.0-uTime*1.7)*(0.6+boil*1.6);float w=max(p.y-lv,l-0.72);
  for(int k=0;k<7;k++){float f=float(k);float t=fract(uTime*(0.34+0.10*hash1(f))*(1.0+boil*1.6)+hash1(f*3.7));float an=f*2.39996+floor(uTime*0.34+f)*1.7;float rr=0.16+0.40*hash1(f*7.3);vec3 c=vec3(cos(an)*rr,0.10+0.12*t,sin(an)*rr);w=smin(w,length(p-c)-(0.050+0.085*hash1(f*1.9))*smoothstep(0.0,0.35,t)*smoothstep(1.0,0.86,t),0.09);}
  w=max(w,-(p.y+0.12));r=U(r,w,2.0);
  r.x*=0.86;return r;
}
