// cat loaf. shape0 eyes 0 open 1 happy ; shape1 extra 0 none 1 butter 2 fish 3 crown 4 bow 5 shades ; shape2 paws
vec2 map(vec3 p){
  p.y+=0.10;
  vec3 b=p-vec3(0.10,-0.18,-0.12);float puff=0.05*cos(b.x*2.0)*cos(b.z*2.0);
  float body=sdBox(b,vec3(0.80,0.42+puff,0.56),0.36);
  vec3 h=p-vec3(-0.20,0.20,0.34);
  float head=sdEll(h,vec3(0.49,0.415,0.405));
  vec3 e=vec3(abs(h.x)-0.295,h.y-0.355,h.z+0.02);vec3 e2=e;e2.xy=rot(0.36)*e2.xy;float ear=sdCone(e2*vec3(1.0,1.0,1.55),0.185,0.020,0.175,0.03)*0.70;
  float d=smin(body,head,0.14);d=smin(d,ear,0.07);
  vec3 t=p-vec3(0.62,-0.42,0.36);float tail=sdCaps(t,vec3(-0.62,-0.06,0.12),vec3(0.10,-0.04,0.0),0.115);tail=smin(tail,sdCaps(t,vec3(0.10,-0.04,0.0),vec3(0.26,0.02,-0.34),0.125),0.10);d=smin(d,tail,0.03);
  vec3 pw=vec3(abs(p.x+0.20)-0.17,p.y+0.50,p.z-0.52);if(uShape[2]>0.5)d=smin(d,sdEll(pw,vec3(0.13,0.085,0.15)),0.03);
  vec2 r=vec2(d,0.0);
  vec3 ie=e2-vec3(0.0,-0.02,0.095);r=U(r,sdCone(ie*vec3(1.0,1.0,2.2),0.115,0.012,0.115,0.02)*0.5,3.0);
  vec3 f=h-vec3(0,0.02,0.375);vec3 m=vec3(abs(f.x)-0.185,f.yz);m.xz=rot(-0.35)*m.xz;
  if(uShape[1]<4.5){if(uShape[0]<0.5){r=U(r,sdEll(m-vec3(0,0,-0.012),vec3(0.070,0.090,0.038)),1.0);r=U(r,sdSphere(m-vec3(-0.018*sign(f.x),0.030,0.020),0.019),5.0);}
  else r=U(r,max(sdTorusZ(m-vec3(0,-0.022,0.002),0.056,0.0145),-m.y-0.022),1.0);}
  r=U(r,sdEll(f-vec3(0,-0.075,0.034),vec3(0.034,0.024,0.022)),3.0);
  vec3 w=vec3(abs(f.x)-0.036,f.y+0.115,f.z-0.024);r=U(r,max(sdTorusZ(w,0.036,0.0105),w.y),1.0);
  vec3 k=vec3(abs(f.x)-0.285,f.y+0.095,f.z+0.075);k.xz=rot(-0.62)*k.xz;r=U(r,sdEll(k,vec3(0.055,0.034,0.022)),4.0);
  vec3 wh=vec3(abs(f.x),f.yz);float ws=min(sdCaps(wh,vec3(0.30,-0.045,-0.05),vec3(0.54,-0.005,-0.10),0.0075),sdCaps(wh,vec3(0.30,-0.095,-0.05),vec3(0.54,-0.110,-0.10),0.0075));r=U(r,ws,6.0);
  int x=int(uShape[1]+0.5);
  if(x==1){vec3 q=p-vec3(-0.20,0.655,0.30);q.xz=rot(0.5)*q.xz;q.xy=rot(0.06)*q.xy;r=U(r,sdBox(q,vec3(0.16,0.060,0.13),0.028),5.0);float dr=sdEll(q-vec3(0.05,-0.06,0.05),vec3(0.21,0.035,0.18));r=U(r,dr,5.0);}
  else if(x==2){vec3 q=f-vec3(0.0,-0.155,0.09);q.xy=rot(0.10)*q.xy;float fb=sdEll(q,vec3(0.20,0.075,0.045));fb=smin(fb,sdEll(vec3(q.x-0.22,abs(q.y)-0.035,q.z),vec3(0.07,0.050,0.022)),0.03);r=U(r,fb,5.0);r=U(r,sdSphere(q-vec3(-0.13,0.015,0.040),0.014),1.0);}
  else if(x==3){vec3 q=p-vec3(-0.20,0.70,0.30);float a=atan(q.x,q.z);float rr=length(q.xz);float top=0.05+0.10*abs(fract(a*5.0/6.28318+0.5)*2.0-1.0);float c=smax(smax(abs(rr-0.20-q.y*0.15)-0.018,q.y-top,0.015),-0.10-q.y,0.015);r=U(r,c*0.8,5.0);}
  else if(x==4){vec3 q=p-vec3(-0.20,-0.16,0.70);vec3 g=vec3(abs(q.x)-0.115,q.yz);r=U(r,sdEll(g,vec3(0.115,0.085+0.2*clamp(g.x,-0.1,0.1),0.05)),5.0);r=U(r,sdSphere(q,0.046),1.0);}
  else if(x==5){vec3 q=f-vec3(0,0.02,0.05);q.z+=0.38*q.x*q.x;vec3 g=vec3(abs(q.x)-0.175,q.yz);r=U(r,extr(sdBox2(g.xy,vec2(0.150,0.085-0.02*smoothstep(0.0,-0.1,g.y)),0.045),g.z,0.030,0.014),1.0);r=U(r,sdBox(q-vec3(0,0.03,0),vec3(0.07,0.014,0.018),0.01),1.0);}
  r.x*=0.86;return r;
}
