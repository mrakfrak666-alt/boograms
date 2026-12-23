#ifdef CRYSTAL
vec3 crystal(vec3 p,vec3 rd,vec3 n,Mat m){
  float ior=m.x>0.5?m.x:1.6;
  float ndv=clamp(dot(n,-rd),0.0,1.0);
  float F=0.05+0.95*pow(1.0-ndv,5.0);
  vec3 refl=env(toCam(reflect(rd,n)),0.0);
  vec3 ri=refract(rd,n,1.0/ior);vec3 q=p-n*0.006;float path=0.0;vec3 acc=vec3(0.0);float w=1.0;
  for(int b=0;b<4;b++){
    float t=0.012;
    for(int i=0;i<36;i++){float d=-map(q+ri*t).x;if(d<0.0008)break;t+=max(d,0.005);if(t>3.0)break;}
    q+=ri*t;path+=t;
    vec3 ni=-calcN(q);
    vec3 o=refract(ri,ni,ior);
    if(dot(o,o)>0.0001){float f=pow(1.0-clamp(dot(-ri,ni),0.0,1.0),4.0);vec3 oc=toCam(o);
      vec3 e=env(oc,0.05);e*=mix(vec3(1.0),pal(dot(oc,vec3(0.7,1.1,0.4))*1.7+0.1)*1.7,0.28+0.5*m.irid);acc+=w*(1.0-f)*e;w*=f;}
    if(w<0.03)break;
    ri=reflect(ri,ni);q+=ni*0.006;w*=0.93;
  }
  acc+=w*mix(m.a,m.b,0.5)*0.55;
  vec3 ab=exp(-(vec3(1.03)-m.a)*path*(1.6*m.scale));
  vec3 c=acc*ab*1.25+mix(m.a,m.b,0.35)*0.16;
  c+=m.b*m.glow*(0.35+0.65*pow(1.0-ndv,1.5));
  if(m.pat>3.5&&m.pat<4.5){vec3 alb=vec3(0.0),gl=vec3(0.0);float g=0.0,mt=0.0;pattern(m,p-n*0.25,n,rd,alb,g,mt,gl);c+=gl*0.8;}
  c+=refl*F*1.25;
  vec3 h=normalize(LK-rd);c+=vec3(1.0)*pow(max(dot(n,h),0.0),220.0)*2.6;
  float rim=pow(1.0-ndv,3.0)*clamp(0.4+dot(n,LB),0.0,1.0);c+=mix(m.b,vec3(1.0),0.5)*rim*0.7;
  return c;
}
#endif
vec3 shadeHit(vec3 p,vec3 rd,float id){
  vec3 n=calcN(p);
#ifdef CRYSTAL
  Mat m=getMat(int(id+0.5));
  if(m.kind>0.5&&m.kind<1.5)return crystal(p,rd,n,m);
#endif
  return shadeAt(p,rd,id,n);
}
#ifndef BOUND
#define BOUND 1.32
#endif
#ifndef STEP
#define STEP 0.92
#endif
#ifdef BOX
bool bnd(vec3 ro,vec3 rd,out float a,out float b){vec3 m=1.0/rd,n=m*ro,k=abs(m)*boxSize(),x=-n-k,y=k-n;a=max(max(x.x,max(x.y,x.z)),0.0);b=min(y.x,min(y.y,y.z));return a<b;}
#else
bool bnd(vec3 ro,vec3 rd,out float a,out float b){float q=dot(ro,rd),c=dot(ro,ro)-BOUND*BOUND,h=q*q-c;if(h<0.0)return false;h=sqrt(h);a=max(-q-h,0.0);b=-q+h;return true;}
#endif
vec4 opaque(vec3 ro,vec3 rd,float px,out float th){
  float t,tm;th=1e3;if(!bnd(ro,rd,t,tm))return vec4(0.0);
  float cov=9.0,tc=t,idc=0.0;bool hit=false;vec2 d;
  for(int i=0;i<104;i++){
    d=map(ro+rd*t);
    if(d.x<0.0007*t*0.35){hit=true;break;}
    float q=d.x/(t*px);if(q<cov){cov=q;tc=t;idc=d.y;}
    t+=d.x*STEP;if(t>tm)break;
  }
  if(hit){th=t;return vec4(shadeHit(ro+rd*t,rd,d.y),1.0);}
  if(uAA<2&&cov<1.0){th=tc;return vec4(shadeHit(ro+rd*tc,rd,idc),1.0-cov);}
  return vec4(0.0);
}
#ifdef HAS_GLASS
float mapG(vec3 p);
vec3 calcNG(vec3 p){vec3 n=vec3(0.0);for(int i=min(uAA,0);i<4;i++){vec3 e=0.5773*(2.0*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.0);n+=e*mapG(p+0.0014*e);}return normalize(n);}
#ifndef GLASS_MAT
#define GLASS_MAT 6
#endif
#endif
#ifdef HAS_VOL
vec4 volume(vec3 ro,vec3 rd,float ta,float tb);
#endif
vec4 trace(vec3 ro,vec3 rd,float px){
#ifdef CUSTOM
  return custom(ro,rd,px);
#else
  float th;vec4 base=opaque(ro,rd,px,th);
#ifdef HAS_GLASS
  float t,tm;float tg=1e3,tx=1e3;vec4 front=vec4(0.0),back=vec4(0.0);
  if(bnd(ro,rd,t,tm)){
    Mat g=getMat(GLASS_MAT);bool in0=false;float cov=9.0,tc=t;
    for(int i=0;i<80;i++){float d=mapG(ro+rd*t);if(d<0.0009){in0=true;break;}float q=d/(t*px);if(q<cov){cov=q;tc=t;}t+=d;if(t>tm||t>th)break;}
    if(!in0&&uAA<2&&cov<1.0&&tc<th){t=tc;in0=true;}else cov=0.0;
    if(in0){
      tg=t;vec3 p=ro+rd*t;vec3 n=calcNG(p);float ndv=clamp(dot(n,-rd),0.0,1.0);
      float F=0.04+0.96*pow(1.0-ndv,4.0);
      vec3 rc=toCam(reflect(rd,n));vec3 e=env(rc,0.0);
      float hl=smoothstep(1.2,2.2,max(e.r,max(e.g,e.b)));
      vec3 h=normalize(LK-rd);float sp=pow(max(dot(n,h),0.0),260.0)*2.0;
      float a=clamp(F*0.80+hl*0.38+g.glow,0.0,0.95);
      vec3 c=(e*mix(vec3(1.0),g.a,0.35))*(F*0.95+hl*0.42)+g.a*g.glow+vec3(sp);
      a=clamp(a+sp,0.0,1.0);if(uAA<2&&cov>0.0){c*=1.0-cov;a*=1.0-cov;}
      front=vec4(c,a);
      float u=t+0.02;for(int i=0;i<60;i++){float d=-mapG(ro+rd*u);if(d<0.0009)break;u+=max(d,0.004);if(u>tm)break;}
      tx=u;
      if(u<th){vec3 q=ro+rd*u;vec3 m=-calcNG(q);float nb=clamp(dot(m,-rd),0.0,1.0);float Fb=0.03+0.97*pow(1.0-nb,5.0);
        vec3 eb=env(toCam(reflect(rd,m)),0.0);float hb=smoothstep(1.2,2.2,max(eb.r,max(eb.g,eb.b)));
        float ab=clamp(Fb*0.5+hb*0.16+g.glow*0.6,0.0,0.8);back=vec4(eb*(Fb*0.5+hb*0.16)+g.b*g.glow*0.6,ab);}
    }
  }
  vec4 acc=base;
  acc=vec4(back.rgb+acc.rgb*acc.a*(1.0-back.a),back.a+acc.a*(1.0-back.a));
#ifdef HAS_VOL
  if(tg<900.0){vec4 v=volume(ro,rd,tg,min(tx,th));acc=vec4(v.rgb+acc.rgb*(1.0-v.a),v.a+acc.a*(1.0-v.a));}
#endif
  acc=vec4(front.rgb+acc.rgb*(1.0-front.a),front.a+acc.a*(1.0-front.a));
#ifdef HAS_BEAM
  vec4 bm=beam(ro,rd,th);acc=vec4(bm.rgb+acc.rgb*(1.0-bm.a*0.35),bm.a+acc.a*(1.0-bm.a));
#endif
  return acc;
#else
  vec4 acc=vec4(base.rgb*base.a,base.a);
#ifdef HAS_VOL
  float ta,tb;if(bnd(ro,rd,ta,tb)){vec4 v=volume(ro,rd,ta,min(tb,th));acc=vec4(v.rgb+acc.rgb*(1.0-v.a),v.a+acc.a*(1.0-v.a));}
#endif
  return acc;
#endif
#endif
}
vec3 tone(vec3 c){c*=0.92;c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);c=clamp(c,0.0,1.0);float l=dot(c,vec3(0.299,0.587,0.114));c=clamp(mix(vec3(l),c,1.16),0.0,1.0);return pow(c,vec3(0.4545));}
void main(){
  float yaw=uRot.x,pit=uRot.y;
  vec3 dir=vec3(sin(yaw)*cos(pit),sin(pit),cos(yaw)*cos(pit));
  vec3 ro=dir*5.2;CZ=dir;CX=normalize(cross(vec3(0,1,0),CZ));CY=cross(CZ,CX);
  LK=normalize(CX*-0.52+CY*0.72+CZ*0.58);LF=normalize(CX*0.8+CY*0.05+CZ*0.45);LB=normalize(CX*0.55+CY*0.35-CZ*0.75);
  float f=3.55*uZoom;float mn=min(uRes.x,uRes.y);float px=2.0/(mn*f);
  vec4 sum=vec4(0.0);int aa=uAA;
  for(int j=0;j<aa;j++)for(int i=0;i<aa;i++){
    vec2 o=(vec2(float(i),float(j))+0.5)/float(aa)-0.5;
    vec2 uv=(2.0*(gl_FragCoord.xy+o)-uRes)/mn-uShift;
    vec3 rd=normalize(CX*uv.x+CY*uv.y-CZ*f);
    vec4 c=trace(ro,rd,px);
    vec3 un=c.a>0.0?c.rgb/c.a:vec3(0.0);
    sum+=vec4(tone(max(un,0.0))*c.a,c.a);
  }
  outColor=sum/float(aa*aa);
}
