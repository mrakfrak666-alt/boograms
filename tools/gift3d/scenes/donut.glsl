// shape0 topping: 0 sprinkles 1 pearls 2 drizzle 3 stars; shape1 bite
vec2 map(vec3 p){
  p.yz=rot(0.74)*p.yz;
  float R=0.66,r=0.335;float a=atan(p.z,p.x);float lr=length(p.xz)-R;
  float wob=0.010*sin(a*3.0+1.0);
  vec2 q=vec2(lr,p.y*1.10);
  float dough=length(q)-r-wob;
  float drip=0.015+0.055*sin(a*5.0+0.6)+0.035*sin(a*11.0+2.0);
  float glaze=length(q)-r-0.040-wob;glaze=smax(glaze,drip-p.y,0.055);
  float bite=1e3;
  if(uShape[1]>0.5){vec3 b=p-vec3(0.90,0.0,0.62);bite=min(length(b)-0.36,min(length(b-vec3(-0.24,0.0,0.20))-0.27,length(b-vec3(0.18,0.0,-0.26))-0.28));dough=smax(dough,-bite,0.03);glaze=smax(glaze,-bite-0.012,0.03);}
  vec2 res=vec2(dough,0.0);res=U(res,glaze*0.95,1.0);
  int k=int(uShape[0]+0.5);
  float tb=atan(p.y*1.10,lr);
  if(k!=2){
    float na=k==0?21.0:15.0;float nb=k==0?0.46:0.62;
    float bi=clamp(floor(tb/nb),0.0,floor(PI/nb)-0.0);float off=mod(bi,2.0)*0.5;float ai=floor(a/6.28318*na+off);
    vec3 h=hash3(vec3(ai,bi,3.0)+0.5);
    if(h.x>0.16){
      float ca=(ai+0.5-off+(h.y-0.5)*0.35)/na*6.28318;float cb=(bi+0.5+(h.z-0.5)*0.3)*nb;float rr=r+0.050;
      vec3 er=vec3(cos(ca),0,sin(ca));vec3 c=er*(R+rr*cos(cb))+vec3(0,rr*sin(cb)/1.10,0);
      vec3 nn=normalize(er*cos(cb)+vec3(0,sin(cb),0));vec3 t1=vec3(-sin(ca),0,cos(ca));vec3 t2=cross(nn,t1);
      float an=h.y*6.28318;vec3 dd=t1*cos(an)+t2*sin(an);
      float yok=step(0.10+0.02,c.y-0.10);
      if(c.y>0.13&&(uShape[1]<0.5||length(c-vec3(0.90,0.0,0.62))>0.62)){
        float d;if(k==0)d=sdCaps(p,c-dd*0.050,c+dd*0.050,0.024);
        else if(k==1)d=sdSphere(p-c,0.040+0.022*h.z);
        else{vec3 l=p-c;vec3 lp=vec3(dot(l,dd),dot(l,cross(nn,dd)),dot(l,nn));d=extr(sdStar2(lp.xy,0.085,5.0,2.7),lp.z,0.030,0.010)*0.85;}
        res=U(res,d*0.8,2.0+floor(h.z*2.99));
      }
    }
  }else{
    float w=abs(fract(a*2.55+tb*0.55)-0.5);float d=max(abs(length(q)-r-0.052)-0.016,(w-0.11)*0.35);d=max(d,0.12-p.y);if(uShape[1]>0.5)d=max(d,-bite-0.01);res=U(res,smax(d,-1.0,0.02)*0.8,2.0);
  }
  res.x*=0.9;return res;
}
