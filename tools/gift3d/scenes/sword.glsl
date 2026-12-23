// shape0 blade 0 crystal 1 flamberge 2 wide ; shape1 guard 0 wings 1 moon
vec2 map(vec3 p){
  p.xy=rot(0.62)*p.xy;p.y+=0.05;
  float y=p.y;int k=int(uShape[0]+0.5);
  float w=k==2?0.205:0.155;if(k==1)w+=0.032*sin(y*17.0);
  w*=1.0-0.18*smoothstep(-0.3,0.8,y);float tip=1.20;w=min(w,(tip-y)*0.62);
  float th=0.075;th*=0.25+0.75*smoothstep(0.0,0.30,tip-y);float dz=abs(p.z)-th*clamp(1.0-abs(p.x)/max(w,0.001),0.0,1.0);
  float bl=max(max((abs(p.x)-w)*0.80,dz*0.80),-(y+0.42));bl=max(bl,y-tip);
  vec2 r=vec2(bl,0.0);
  float ful=max(max(abs(p.x)-0.030,abs(abs(p.z)-0.055)-0.012),abs(y-0.10)-0.52);r=U(r,ful,1.0);
  vec3 q=vec3(abs(p.x),p.yz);
  float gd;
  if(uShape[1]<0.5){gd=sdRCone(q,vec3(0.0,-0.46,0),vec3(0.40,-0.36,0),0.085,0.050);gd=smin(gd,sdRCone(q,vec3(0.36,-0.37,0),vec3(0.47,-0.20,0),0.052,0.018),0.05);}
  else{gd=max(sdTorusZ(p-vec3(0,-0.24,0),0.31,0.062),p.y+0.22);gd=smin(gd,sdBox(p-vec3(0,-0.50,0),vec3(0.12,0.06,0.08),0.03),0.05);}
  r=U(r,gd,2.0);
  r=U(r,sdEll(p-vec3(0,-0.45,0.075),vec3(0.074,0.074,0.045)),3.0);r=U(r,sdEll(p-vec3(0,-0.45,-0.075),vec3(0.074,0.074,0.045)),3.0);
  float gr=sdCaps(p,vec3(0,-0.56,0),vec3(0,-0.90,0),0.064+0.011*sin(y*62.0));r=U(r,gr*0.8,4.0);
  float pm=sdSphere(p-vec3(0,-1.02,0),0.105);r=U(r,pm,2.0);r=U(r,sdSphere(p-vec3(0,-1.02,0.066),0.060),3.0);
  r.x*=0.90;return r;
}
