// shape0 top: 0 flower 1 sombrero 2 star 3 crown of flowers ; shape1 face 0 smile 1 shades ; shape2 pot kind
float pot(vec3 p){float d=sdCone(p,0.36,0.47,0.26,0.03);d=min(d,sdCyl(p-vec3(0,0.22,0),0.525,0.075,0.03));return d;}
float ribs(vec3 q,vec3 a,vec3 b,float r,float n){vec3 pa=q-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0);vec3 c=pa-ba*h;vec3 bb=normalize(ba);vec3 u=normalize(cross(bb,vec3(0.0,0.2,1.0)));vec3 v=cross(bb,u);float an=atan(dot(c,v),dot(c,u));float k=1.0-abs(dot(normalize(c+1e-4),bb));return length(c)-r-0.022*cos(an*n)*k*r*3.2;}
vec2 map(vec3 p){
  p.y+=0.10;
  vec2 r=vec2(pot(p-vec3(0,-0.72,0)),1.0);
  r=U(r,sdCyl(p-vec3(0,-0.50,0),0.47,0.05,0.02)-0.012*noise(p*22.0),2.0);
  float c=ribs(p,vec3(0,-0.50,0),vec3(0,0.36,0),0.345,9.0);
  c=smin(c,ribs(p,vec3(0.30,-0.10,0.0),vec3(0.55,-0.02,0.0),0.115,6.0),0.09);c=smin(c,ribs(p,vec3(0.58,-0.03,0.0),vec3(0.62,0.22,0.0),0.122,6.0),0.07);
  c=smin(c,ribs(p,vec3(-0.30,0.06,0.0),vec3(-0.54,0.12,0.0),0.105,6.0),0.09);c=smin(c,ribs(p,vec3(-0.56,0.12,0.0),vec3(-0.60,0.42,0.0),0.112,6.0),0.07);
  r=U(r,c*0.9,0.0);
  // spines
  float a=atan(p.z,p.x);float n=9.0;float ai=floor(a/6.28318*n+0.5);float ca=ai/n*6.28318;float yi=clamp(floor((p.y+0.34)/0.17+0.5),0.0,4.0);float cy=-0.34+yi*0.17;
  vec3 s=vec3(cos(ca)*0.372,cy,sin(ca)*0.372);if(!(abs(ca-1.5708)<0.75&&cy>-0.2&&cy<0.25))r=U(r,length((p-s)*vec3(1.0,1.0,1.0))-0.020,5.0);
  vec3 f=p-vec3(0.0,0.06,0.352);vec3 m=vec3(abs(f.x)-0.135,f.yz);
  if(uShape[1]<0.5){r=U(r,sdEll(m,vec3(0.044,0.060,0.030)),4.0);r=U(r,sdSphere(m-vec3(-0.012*sign(f.x),0.024,0.028),0.0135),5.0);}
  else{float w=sdBox2(m.xy-vec2(-0.005,0.0),vec2(0.100,0.062),0.035);r=U(r,extr(w,m.z-0.035,0.024,0.012),4.0);r=U(r,sdBox(f-vec3(0,0.03,0.035),vec3(0.06,0.012,0.014),0.01),4.0);}
  r=U(r,max(sdTorusZ(f-vec3(0,-0.062,0.018),0.038,0.0115),f.y+0.062),4.0);
  int k=int(uShape[0]+0.5);
  if(k==0||k==3){
    vec3 q=p-vec3(0.08,0.70,0.12);if(k==3)q=p-vec3(0.0,0.70,0.0);q.xy=rot(-0.25)*q.xy;q.yz=rot(0.62)*q.yz;float an=atan(q.z,q.x);float s6=6.28318/6.0;float aa=mod(an+s6*0.5,s6)-s6*0.5;float l=length(q.xz);vec3 t=vec3(cos(aa)*l,q.y,sin(aa)*l);t-=vec3(0.135,0.02,0.0);t.xy=rot(-0.45)*t.xy;
    r=U(r,sdEll(t,vec3(0.135,0.034,0.082))*0.9,3.0);r=U(r,sdSphere(q-vec3(0,0.03,0),0.066),6.0);
  }else if(k==1){
    vec3 q=p-vec3(0.0,0.66,0.0);q.xy=rot(0.12)*q.xy;float l=length(q.xz);q.y-=0.30*l*l;r=U(r,sdCyl(q,0.66,0.030,0.026)*0.8,3.0);q=p-vec3(0.0,0.82,0.0);q.xy=rot(0.12)*q.xy;r=U(r,sdCone(q,0.29,0.12,0.19,0.07),3.0);r=U(r,sdTorus(q+vec3(0,0.10,0),0.262,0.036),6.0);
  }else if(k==2){
    vec3 q=p-vec3(0.0,0.92,0.0);r=U(r,extr(sdStar2(q.xy,0.25,5.0,2.9),q.z,0.075,0.05)*0.8,3.0);
  }
  r.x*=0.88;return r;
}
