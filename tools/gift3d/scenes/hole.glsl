#define CUSTOM
vec2 map(vec3 p){return vec2(length(p)-0.3,0.0);}
vec4 disk(vec3 p,float l,Mat a,Mat b){
  float u=(l-0.42)/0.72;if(u<0.0||u>1.0)return vec4(0.0);float an=atan(p.z,p.x);float w=uTime*1.1/(0.35+l*l*1.6);
  float s1=noise(vec3(l*17.0,cos(an+w)*2.6,sin(an+w)*2.6)),s2=noise(vec3(l*41.0,cos(an+w*1.15)*4.4,sin(an+w*1.15)*4.4));
  float d=smoothstep(0.0,0.07,u)*pow(1.0-u,1.25);float str=0.28+1.05*s1*s1+0.55*s2;vec3 c=mix(b.a,a.a,smoothstep(0.02,0.60,u));c=mix(c,a.b,smoothstep(0.55,1.0,u));c=mix(c,vec3(1.0,0.97,0.90),exp(-u*8.5)*0.80);
  if(a.irid>0.0)c=mix(c,pal(l*1.4+an*0.16+uTime*0.04),a.irid);
  return vec4(c*str*d*3.1,clamp(d*str*1.65,0.0,1.0));
}
vec4 custom(vec3 ro,vec3 rd,float px){
  Mat A=getMat(0),B=getMat(1),C=getMat(2);float t,tm;float q=dot(ro,rd),cc=dot(ro,ro)-1.30*1.30,h=q*q-cc;if(h<0.0)return vec4(0.0);h=sqrt(h);t=-q-h;
  vec3 p=ro+rd*t,v=rd;vec3 acc=vec3(0.0);float T=1.0;float rs=0.245;mat2 tl=rot(0.30);float mn=9.0;bool dead=false;
  vec3 o=p;o.xy=tl*o.xy;vec3 vv=v;vv.xy=tl*vv.xy;p=o;v=vv;
  for(int i=0;i<84;i++){
    float r=length(p);mn=min(mn,r);if(r<rs){dead=true;break;}if(r>1.34&&dot(p,v)>0.0)break;
    float dt=clamp(r*0.075,0.012,0.055);vec3 np=p+v*dt;
    vec3 g=-p/(r*r*r*r*r);vec3 hx=cross(p,v);v=normalize(v+g*dot(hx,hx)*1.5*rs*dt*1.05);
    if(p.y*np.y<0.0){float f=p.y/(p.y-np.y);vec3 x=mix(p,np,f);float l=length(x.xz);vec4 d=disk(x,l,A,B);float dop=1.0+0.55*dot(normalize(vec3(-x.z,0,x.x)),-rd);d.rgb*=dop;acc+=T*d.rgb;T*=1.0-d.a*0.90;}
    float hz=exp(-abs(p.y)*13.0)*smoothstep(1.20,0.45,r)*smoothstep(0.30,0.50,r);acc+=T*A.a*hz*dt*0.50;
    p=np;
  }
  float ring=exp(-abs(mn-0.375)*38.0);if(!dead){acc+=T*B.a*ring*1.25+T*A.a*exp(-max(mn-0.36,0.0)*5.2)*0.22*C.x;}
  vec3 col=acc;float a=dead?1.0:clamp(1.0-T+max(acc.r,max(acc.g,acc.b))*0.55,0.0,1.0);if(dead){col=acc;}
  return vec4(col,max(a,dead?1.0:0.0));
}
