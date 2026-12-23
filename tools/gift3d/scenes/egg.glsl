// dragon egg. shape0 surface 0 scales 1 smooth pattern ; shape1 stand 0 claws 1 nest 2 none ; shape2 crack
float eggD(vec3 p){float y=p.y;float k=1.0-0.17*smoothstep(-0.5,0.9,y);return sdEll(vec3(p.x/k,y,p.z/k),vec3(0.66,0.86,0.66))*0.84;}
vec2 map(vec3 p){
  p.y-=0.10;vec2 r;
  float e=eggD(p);
  if(uShape[0]<0.5&&e<0.12){
    float rows=9.0;float v=(p.y+0.90)*rows*0.56;float n=15.0;float a=atan(p.z,p.x)/6.28318*n;float best=0.0;
    for(int i=0;i<2;i++){float ro=floor(v)+float(i);float u=fract(a+0.5*mod(ro,2.0))-0.5;float dv=ro-v;float d=length(vec2(u*1.05,dv*0.62+0.05));float h=smoothstep(0.62,0.30,d)*(1.0-0.55*float(i)*0.0)*(0.55+0.55*(1.0-abs(dv)));best=max(best,h);}
    float sc=smoothstep(0.93,0.60,abs(p.y)/0.86);e-=0.046*best*sc;
  }
  r=vec2(e*0.82,0.0);
  int s=int(uShape[1]+0.5);
  if(s==0){
    float a=atan(p.z,p.x)+0.35;float s4=6.28318/4.0;float aa=mod(a,s4)-s4*0.5;float l=length(p.xz);vec3 q=vec3(cos(aa)*l,p.y,sin(aa)*l);
    float c=sdRCone(q,vec3(0.30,-0.98,0),vec3(0.60,-0.70,0),0.085,0.075);c=smin(c,sdRCone(q,vec3(0.60,-0.70,0),vec3(0.665,-0.36,0),0.075,0.022),0.05);r=U(r,c*0.9,1.0);
    r=U(r,sdCyl(p-vec3(0,-1.00,0),0.44,0.055,0.03),1.0);r=U(r,sdTorus(p-vec3(0,-0.935,0),0.40,0.030),2.0);
  }else if(s==1){
    vec3 q=p-vec3(0,-0.80,0);float a=atan(q.z,q.x);float nst=sdTorus(q*vec3(1.0,1.15,1.0),0.52,0.165)+0.030*sin(a*23.0+q.y*24.0)+0.022*sin(a*-17.0+q.y*31.0);r=U(r,nst*0.62,1.0);r=U(r,sdCyl(q+vec3(0,0.10,0),0.48,0.06,0.03),1.0);
  }
  return r;
}
