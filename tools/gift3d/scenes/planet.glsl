// shape0 ring kind 0 disc 1 double 2 none+craters ; shape1 moon kind 0 sphere 1 ghost ; shape2 bands
float ringD(vec3 q){float l=length(q.xz);float d=max(abs(q.y)-0.014,abs(l-1.02)-0.195);d=max(d,-(abs(l-1.045)-0.018));if(uShape[0]>0.5)d=max(d,-(abs(l-0.93)-0.026));return d-0.006;}
vec2 map(vec3 p){
  vec2 r;float s=length(p)-0.66;
  if(uShape[2]>0.5){for(int i=0;i<9;i++){float fi=float(i);float y=1.0-(fi+0.5)/9.0*2.0;float ph=fi*2.39996+0.7;float rr=sqrt(1.0-y*y);vec3 c=vec3(cos(ph)*rr,y,sin(ph)*rr)*0.70;float sz=0.10+0.09*hash1(fi+2.0);s=smax(s,-(length(p-c)-sz),0.045);}}
  r=vec2(s,0.0);
  vec3 q=p;q.xy=rot(0.34)*q.xy;q.yz=rot(0.10)*q.yz;
  if(uShape[0]<1.5)r=U(r,ringD(q)*0.9,1.0);
  float a=uTime*0.55+0.5;vec3 m=q-vec3(cos(a)*1.02,0.0,sin(a)*1.02);
  if(uShape[1]<0.5)r=U(r,length(m)-0.115,2.0);
  else{float g=max(sdCaps(m,vec3(0,-0.06,0),vec3(0,0.05,0),0.105),-(m.y+0.115+0.02*sin(atan(m.z,m.x)*6.0)));r=U(r,g*0.9,2.0);vec3 e=vec3(abs(m.x)-0.038,m.y-0.05,m.z-0.092);r=U(r,sdEll(e,vec3(0.016,0.026,0.014)),3.0);}
  return r;
}
