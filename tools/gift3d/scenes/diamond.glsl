#define STEP 0.95
float gem(vec3 p){
  float a=atan(p.z,p.x);float l=length(p.xz);float d;
  float s8=6.28318/8.0;float a0=mod(a+s8*0.5,s8)-s8*0.5;float a1=mod(a,s8)-s8*0.5;
  float s16=6.28318/16.0;float a2=mod(a,s16)-s16*0.5;
  vec2 m=vec2(cos(a0)*l,p.y),st=vec2(cos(a1)*l,p.y),g=vec2(cos(a2)*l,p.y);
  d=p.y-0.375;                                              // table
  d=max(d,dot(m,normalize(vec2(0.68,1.0)))-0.625);          // bezel mains
  d=max(d,dot(st,normalize(vec2(0.42,1.0)))-0.512);         // stars
  d=max(d,dot(g,normalize(vec2(1.02,1.0)))-0.748);          // upper girdle
  d=max(d,g.x-0.985);                                       // girdle
  d=max(d,dot(m,normalize(vec2(1.0,-1.16)))-0.622);         // pavilion mains
  d=max(d,dot(g,normalize(vec2(1.0,-0.98)))-0.700);         // lower girdle
  return d;
}
vec2 map(vec3 p){p.yz=rot(-0.10)*p.yz;p.y-=0.22;return vec2(gem(p)-0.004,0.0);}
