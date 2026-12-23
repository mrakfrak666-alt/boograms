// shape0 = accessory, shape1 = face
float ghostBody(vec3 p){
  float a=atan(p.z,p.x);
  float body=sdRCone(p,vec3(0.0,0.24,0.0),vec3(0.0,-0.50,0.0),0.575,0.665);
  float hem=-0.60+0.085*cos(a*6.0+0.5);
  body=smax(body,hem-p.y,0.13);
  vec3 q=vec3(abs(p.x),p.yz);
  q-=vec3(0.60,-0.10,0.14);q.xy=rot(-0.75)*q.xy;
  body=smin(body,sdEll(q,vec3(0.21,0.115,0.125)),0.13);
  return body;
}
vec2 map(vec3 p){
  p.y+=0.06;
  int acc=int(uShape[0]+0.5),face=int(uShape[1]+0.5);
  vec2 r=vec2(ghostBody(p),0.0);
  vec3 m=vec3(abs(p.x),p.yz);
  float d;
  if(face==2){ // sleepy
    vec3 e=m-vec3(0.215,0.20,0.545);e.y+=0.03;d=max(sdTorusZ(e,0.075,0.018),e.y+0.012);d=max(d,abs(e.z)-0.06);r=U(r,d,1.0);
  }else if(face==4){ // hearts
    vec3 e=m-vec3(0.215,0.215,0.555);e.yz=rot(0.24)*e.yz;vec2 h=vec2(abs(e.x),e.y);h=rot(0.72)*(h-vec2(0.0,-0.10));d=extr(sdBox2(h-vec2(0.028,0.075),vec2(0.046,0.10),0.045),e.z,0.045,0.02);r=U(r,d,4.0);
  }else if(face!=3){
    vec3 e=m-vec3(0.215,0.21,0.530);d=sdEll(e,vec3(0.078,0.112,0.055));r=U(r,d,1.0);
    d=sdSphere(vec3(p.x,p.y,p.z)-vec3(0.215*sign(p.x)-0.028,0.255,0.580),0.026);r=U(r,d,6.0);
  }
  vec3 c=m-vec3(0.355,0.055,0.475);c.xz=rot(-0.55)*c.xz;d=sdEll(c,vec3(0.082,0.052,0.040));r=U(r,d,3.0);
  if(face==1||face==4){d=sdEll(p-vec3(0.0,0.045,0.585),vec3(0.072,0.082,0.045));r=U(r,d,2.0);}
  else{vec3 s=p-vec3(0.0,0.105,0.597);s.yz=rot(-0.12)*s.yz;d=max(sdTorusZ(s,0.060,0.0185),s.y+0.010);r=U(r,d,1.0);}
  if(acc==1){ // party cone
    vec3 h=p-vec3(0.16,0.98,0.0);h.xy=rot(0.30)*h.xy;d=sdCone(h,0.25,0.015,0.30,0.012);r=U(r,d,4.0);d=sdSphere(h-vec3(0,0.31,0),0.075);r=U(r,d,5.0);
    d=sdTorus(h+vec3(0,0.29,0),0.235,0.035);r=U(r,d,5.0);
  }else if(acc==2){ // crown
    vec3 h=p-vec3(0.0,0.86,0.0);h.yz=rot(-0.08)*h.yz;float a=atan(h.x,h.z);float rr=length(h.xz);float top=0.055+0.125*abs(fract(a*5.0/6.28318+0.5)*2.0-1.0);
    d=abs(rr-0.335-h.y*0.16)-0.024;d=smax(d,h.y-top,0.02);d=smax(d,-0.13-h.y,0.02);r=U(r,d*0.8,4.0);
    float s=6.28318/5.0;float an=mod(a+s*0.5,s)-s*0.5;vec3 g=vec3(sin(an)*rr,h.y,cos(an)*rr);d=sdSphere(g-vec3(0,0.20,0.368),0.040);r=U(r,d,5.0);
    d=sdSphere(g-vec3(0,-0.045,0.352),0.042);r=U(r,d,5.0);
  }else if(acc==3){ // headphones
    vec3 h=p-vec3(0.0,0.24,-0.02);d=max(sdTorusZ(h,0.685,0.048),-h.y+0.05);r=U(r,d,4.0);
    vec3 e=vec3(abs(h.x),h.yz)-vec3(0.645,-0.02,0.0);vec3 e2=e.yxz;d=sdCyl(e2,0.205,0.085,0.055);r=U(r,d,4.0);d=sdCyl(e2-vec3(0,0.085,0),0.125,0.022,0.012);r=U(r,d,5.0);
  }else if(acc==4){ // shades
    vec3 h=p-vec3(0.0,0.215,0.585);h.z+=0.32*h.x*h.x;vec3 g=vec3(abs(h.x),h.yz)-vec3(0.205,0.0,0.0);
    float w=sdBox2(g.xy+vec2(0.0,-0.005-0.02*g.x),vec2(0.165,0.105-0.035*smoothstep(0.0,-0.2,g.y)),0.055);d=extr(w,g.z,0.040,0.02);r=U(r,d,4.0);
    d=sdBox(h-vec3(0,0.045,0.0),vec3(0.07,0.018,0.022),0.015);r=U(r,d,5.0);
    d=sdCaps(vec3(abs(p.x),p.yz),vec3(0.36,0.27,0.50),vec3(0.60,0.27,0.10),0.020);r=U(r,d,5.0);
  }else if(acc==5){ // nightcap
    vec3 h=p-vec3(0.0,0.62,0.0);float dr=smoothstep(0.0,0.62,h.y);h.x-=dr*dr*0.42;h.y+=dr*dr*0.10;
    d=sdCone(h-vec3(0,0.24,0),0.44,0.05,0.34,0.05)*0.75;r=U(r,d,4.0);d=sdTorus(p-vec3(0,0.545,0.0),0.455,0.085);r=U(r,d,5.0);
    d=sdSphere(p-vec3(0.50,1.03,0.0),0.10);r=U(r,d,5.0);
  }else if(acc==6){ // halo + wings
    d=sdTorus(p-vec3(0.0,1.04,0.0),0.27,0.036);r=U(r,d,4.0);
    vec3 w=vec3(abs(p.x),p.yz)-vec3(0.64,0.16,-0.34);w.xz=rot(0.42)*w.xz;w.xy=rot(-0.42)*w.xy;
    d=sdEll(w,vec3(0.34,0.17,0.055));d=smin(d,sdEll(w-vec3(-0.05,-0.13,0.0),vec3(0.25,0.12,0.05)),0.03);d=smin(d,sdEll(w-vec3(-0.10,-0.23,0.0),vec3(0.17,0.09,0.045)),0.03);r=U(r,d,5.0);
  }else if(acc==7){ // bow
    vec3 h=p-vec3(0.30,0.66,0.26);h.xy=rot(0.40)*h.xy;h.yz=rot(0.5)*h.yz;vec3 b=vec3(abs(h.x)-0.145,h.yz);float w=0.055+0.65*b.x;
    d=sdEll(b,vec3(0.145,0.115+0.25*clamp(b.x,-0.1,0.1),0.07));r=U(r,d,4.0);d=sdSphere(h,0.062);r=U(r,d,5.0);
  }else if(acc==8){ // horns
    vec3 h=vec3(abs(p.x),p.yz)-vec3(0.27,0.66,0.06);float a=clamp(h.y*2.2,0.0,1.0);h.x-=0.10*a*a*1.6-0.02;d=sdRCone(h,vec3(0,-0.02,0),vec3(0.06,0.30,0.0),0.10,0.018);r=U(r,d,4.0);
  }else if(acc==9){ // top hat
    vec3 h=p-vec3(-0.12,0.80,0.0);h.xy=rot(-0.20)*h.xy;d=sdCyl(h,0.44,0.028,0.02);r=U(r,d,4.0);d=sdCone(h-vec3(0,0.22,0),0.26,0.29,0.22,0.03);r=U(r,d,4.0);d=sdCyl(h-vec3(0,0.075,0),0.279,0.048,0.012);r=U(r,d,5.0);
  }else if(acc==10){ // scarf
    vec3 h=p-vec3(0,-0.12,0);h.y+=0.05*h.z;d=sdTorus(h*vec3(1.0,0.85,1.0),0.60,0.098);r=U(r,d,4.0);vec3 k=p-vec3(0.30,-0.32,0.60);k.xy=rot(-0.18)*k.xy;k.yz=rot(0.12)*k.yz;d=sdBox(k,vec3(0.105,0.22,0.05),0.045);r=U(r,d,4.0);
  }
  r.x*=0.93;
  return r;
}
