// shape0 face 0 grin 1 cute 2 evil ; shape1 hat 1 witch 2 bat ears
#define BOUND 1.36
float tri(vec2 p,float s){p.x=abs(p.x);return max(p.x*0.866+p.y*0.5,-p.y)-s*0.5;}
float shell(vec3 p,float s){float a=atan(p.z,p.x);float l=length(p.xz);float rb=0.045*abs(sin(a*5.0));vec3 q=p;q.y-=-0.10*exp(-l*l*14.0)*sign(p.y)*1.0;float d=sdEll(q,vec3(0.86,0.68,0.86)*s);return d+rb*smoothstep(0.0,0.35,l);}
float faceCut(vec3 p){
  if(p.z<0.15)return 1.0;
  int k=int(uShape[0]+0.5);vec2 q=vec2(abs(p.x),p.y);float d;
  if(k==1){d=length((q-vec2(0.28,0.14))*vec2(1.0,0.82))-0.105;vec2 m=p.xy-vec2(0,-0.13);float s=max(length(m)-0.23,m.y);d=min(d,s);d=max(d,-sdBox2(p.xy-vec2(0.0,-0.14),vec2(0.055,0.055),0.01));}
  else if(k==2){vec2 e=q-vec2(0.30,0.16);e=rot(0.45)*e;d=max(length(e*vec2(0.8,1.5))-0.17,e.y-0.035);vec2 m=p.xy-vec2(0,-0.05);float c=length(m-vec2(0,0.32))-0.56;float c2=length(m-vec2(0,0.44))-0.56;float s=max(c,-c2);s=max(s,abs(m.x)-0.47);float z=abs(fract(m.x*7.0)-0.5)*0.17-0.055;d=min(d,max(s,-max(s+0.055,-0.02+z)));d=min(d,max(c,max(-c2,abs(m.x)-0.47)));}
  else{d=tri(q-vec2(0.29,0.12),0.20);d=min(d,tri(vec2(p.x,p.y+0.035),0.085));vec2 m=p.xy-vec2(0,-0.07);float s=max(length(m*vec2(0.92,1.15))-0.36,m.y+0.055);s=max(s,-sdBox2(vec2(abs(m.x)-0.15,m.y+0.075),vec2(0.050,0.065),0.008));s=max(s,-sdBox2(vec2(m.x-0.02,m.y+0.36),vec2(0.052,0.085),0.008));d=min(d,s);}
  return d;
}
vec2 map(vec3 p){
  p.y+=0.14;if(uShape[1]>0.5&&uShape[1]<1.5)p.y+=0.10;
  float o=shell(p,1.0);float fc=faceCut(p);
  vec2 r=vec2(smax(o,-fc,0.025),0.0);
  r=U(r,shell(p,0.86),1.0);
  vec3 s=p-vec3(0,0.58,0);s.x-=0.25*s.y*s.y*1.6;s.xz=rot(s.y*2.0)*s.xz;float a=atan(s.z,s.x);
  int h=int(uShape[1]+0.5);
  if(h!=1){float st=sdCone(s-vec3(0,0.09,0),0.155,0.085,0.19,0.04)+0.012*cos(a*6.0);r=U(r,st,2.0);
    vec3 l=p-vec3(0.27,0.64,0.10);l.xy=rot(-0.35)*l.xy;l.y-=0.35*l.x*l.x;r=U(r,sdEll(l,vec3(0.20,0.022,0.115))*0.85,3.0);}
  if(h==1){vec3 q=p-vec3(0.05,0.62,0.0);q.xy=rot(-0.16)*q.xy;float l=length(q.xz);r=U(r,sdCyl(q-vec3(0,0.05*sin(l*5.0),0),0.70,0.028,0.024)*0.85,4.0);vec3 c=q-vec3(0,0.36,0);float t=clamp(c.y+0.36,0.0,1.0);c.x-=0.34*t*t;r=U(r,sdCone(c,0.38,0.03,0.38,0.03)*0.80,4.0);r=U(r,sdCyl(q-vec3(0,0.085,0),0.372,0.055,0.015),5.0);r=U(r,sdBox(q-vec3(0.0,0.085,0.372),vec3(0.085,0.072,0.03),0.02),6.0);}
  if(h==2){vec3 q=vec3(abs(p.x),p.yz)-vec3(0.44,0.60,0.0);q.xy=rot(0.40)*q.xy;float e=sdCone(q*vec3(1.0,1.0,2.0),0.20,0.012,0.21,0.02)*0.6;r=U(r,e,4.0);}
  r.x*=0.84;return r;
}
