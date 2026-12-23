// landscape handheld with ghost ears. shape0 screen art 0 ghost 1 heart 2 cat
vec2 map(vec3 p){
  p.yz=rot(0.05)*p.yz;p.y+=0.06;
  float w=0.98+0.04*cos(p.y*3.0);float body=sdBox(p,vec3(w,0.56,0.165),0.15);
  vec3 h=vec3(abs(p.x)-0.77,p.y+0.10,p.z);body=smin(body,sdEll(h,vec3(0.31,0.50,0.20)),0.14);
  vec3 e=vec3(abs(p.x)-0.50,p.y-0.56,p.z);e.xy=rot(0.20)*e.xy;body=smin(body,sdRCone(e,vec3(0,-0.06,0),vec3(0,0.13,0),0.155,0.075),0.07);
  vec2 r=vec2(body,0.0);
  r=U(r,sdBox(p-vec3(0,0.035,0.140),vec3(0.515,0.425,0.055),0.085),1.0);
  r=U(r,sdBox(p-vec3(0,0.060,0.183),vec3(0.420,0.330,0.022),0.045),5.0);
  vec3 j=p-vec3(-0.745,0.090,0.190);r=U(r,sdCyl(j.xzy,0.150,0.028,0.02),1.0);j.xy-=0.018*vec2(sin(uTime*1.7),cos(uTime*1.3));float st=sdCyl(j.xzy-vec3(0,0.055,0),0.050,0.05,0.02);st=smin(st,sdEll(j-vec3(0,0,0.115),vec3(0.105,0.105,0.045)),0.02);r=U(r,st,2.0);
  vec3 b=p-vec3(0.835,0.170,0.195);r=U(r,sdEll(b,vec3(0.082,0.082,0.055)),3.0);b=p-vec3(0.690,0.010,0.198);r=U(r,sdEll(b,vec3(0.082,0.082,0.055)),4.0);
  vec3 s=vec3(abs(p.x)-0.13,p.y+0.445,p.z-0.170);r=U(r,sdCaps(s,vec3(-0.045,0,0),vec3(0.045,0,0),0.021),2.0);
  vec3 g=p-vec3(0.770,-0.300,0.195);float gi=clamp(floor(g.x/0.062+0.5),-1.0,1.0);r.x=smax(r.x,-(sdCaps(g-vec3(gi*0.062,0,0),vec3(0,-0.055,0),vec3(0,0.055,0),0.0165)),0.008);
  vec3 l=p-vec3(-0.770,-0.300,0.205);r=U(r,extr(sdStar2(l.xy,0.082,5.0,2.8),l.z,0.016,0.010)*0.8,6.0);
  r.x*=0.90;return r;
}
