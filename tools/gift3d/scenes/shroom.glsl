// shape0: friends(0/1) shape1: face(0 smile,1 sleepy) shape2: hat 1 = snail, 2 = leaf, shape3: spots kind
float capD(vec3 p,float r){ // dome with flat-ish curled underside
  float d=sdEll(p,vec3(r,r*0.80,r));float under=-(p.y+0.02*r+0.10*r*smoothstep(0.3*r,r,length(p.xz)));
  return smax(d,under,0.16*r);
}
vec2 one(vec3 p,float s,float seed){
  p/=s;vec2 r;
  float bend=0.05*sin(p.y*2.0);
  float stem=sdRCone(p-vec3(bend,0,0),vec3(0,-0.62,0),vec3(0,0.05,0),0.335,0.225);stem=smax(stem,-(p.y+0.80),0.10);
  r=vec2(stem,0.0);
  vec3 c=p-vec3(0.0,0.10,0.0);c.xy=rot(0.06)*c.xy;
  float cap=capD(c,0.78);r=U(r,cap,1.0);
  float gl=sdEll(c-vec3(0,-0.045,0),vec3(0.66,0.09,0.66));r=U(r,gl,3.0);
  // spots
  vec3 n=normalize(c/vec3(1.0,0.80,1.0));float sp=1e3;
  for(int i=0;i<11;i++){float fi=float(i);float y=1.0-(fi+0.45)/11.0*0.90;float ph=fi*2.399963+seed*2.0+0.75;float rr=sqrt(max(1.0-y*y,0.0));vec3 dir=vec3(cos(ph)*rr,y,sin(ph)*rr);
    float sz=0.095+0.055*hash1(fi+seed*7.0);vec3 q=c-dir*vec3(0.78,0.62,0.78)*0.985;float al=dot(q,dir);float dd=length(vec2(length(q-dir*al),al*2.4))-sz;sp=min(sp,dd*0.55);}
  r=U(r,sp,2.0);
  r.x*=s;return r;
}
vec2 map(vec3 p){
  p.y+=0.02;
  vec2 r=one(p-vec3(-0.06,0.05,0.0),1.0,0.0);
  vec3 f=p-vec3(-0.06,-0.30,0.315);vec3 m=vec3(abs(f.x)-0.125,f.yz);
  if(uShape[1]<0.5){r=U(r,sdEll(m,vec3(0.040,0.056,0.026)),4.0);r=U(r,sdSphere(m-vec3(-0.012*sign(f.x),0.022,0.024),0.0125),5.0);}
  else{r=U(r,max(sdTorusZ(m,0.044,0.0115),m.y),4.0);}
  r=U(r,max(sdTorusZ(f-vec3(0,-0.055,0.012),0.034,0.0105),f.y+0.055),4.0);
  vec3 ck=vec3(abs(f.x)-0.205,f.y+0.052,f.z+0.045);r=U(r,sdEll(ck,vec3(0.036,0.024,0.022)),6.0);
  if(uShape[0]>0.5){vec3 q=p-vec3(0.70,-0.46,0.22);q.xy=rot(-0.18)*q.xy;r=U(r,one(q,0.40,1.7));q=p-vec3(-0.78,-0.52,0.16);q.xy=rot(0.22)*q.xy;r=U(r,one(q,0.33,3.1));}
  r.x*=0.86;return r;
}
