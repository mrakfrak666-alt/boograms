struct Mat{vec3 a;vec3 b;float kind;float pat;float gloss;float metal;float glow;float sss;float scale;float irid;float bump;float x;};
Mat getMat(int i){
  vec4 m0=uMat[i*4],m1=uMat[i*4+1],m2=uMat[i*4+2],m3=uMat[i*4+3];
  return Mat(m0.rgb,m1.rgb,m0.w,m1.w,m2.x,m2.y,m2.z,m2.w,m3.x,m3.y,m3.z,m3.w);
}
vec2 map(vec3 p);
vec3 calcN(vec3 p){
  vec3 n=vec3(0.0);
  for(int i=min(uAA,0);i<4;i++){vec3 e=0.5773*(2.0*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.0);n+=e*map(p+0.0014*e).x;}
  return normalize(n);
}
float softsh(vec3 ro,vec3 rd){
  float res=1.0,t=0.03;
  for(int i=0;i<18;i++){float h=map(ro+rd*t).x;res=min(res,9.0*h/t);t+=clamp(h,0.025,0.16);if(res<0.02||t>1.9)break;}
  res=clamp(res,0.0,1.0);return res*res*(3.0-2.0*res);
}
float calcAO(vec3 p,vec3 n){
  float o=0.0,s=1.0;
  for(int i=0;i<5;i++){float h=0.015+0.085*float(i);float d=map(p+n*h).x;o+=(h-d)*s;s*=0.78;}
  return clamp(1.0-1.45*o,0.0,1.0);
}
float vor(vec3 p,out vec3 id){
  vec3 i=floor(p),f=fract(p);float md=9.0,m2=9.0;id=vec3(0);
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
    vec3 g=vec3(x,y,z);vec3 r=g+hash3(i+g)-f;float d=dot(r,r);
    if(d<md){m2=md;md=d;id=i+g;}else if(d<m2)m2=d;}
  return sqrt(m2)-sqrt(md);
}
int pix(int art,int y){
  if(art==0)return int[11](240,1020,2046,1638,1638,4095,4095,3855,4095,3687,1122)[y];
  if(art==1)return int[11](0,924,2046,4095,4095,4095,2046,1020,504,240,96)[y];
  return int[11](3075,3591,4095,3315,3315,4095,3999,3951,2046,1020,0)[y];
}
void pattern(Mat m,vec3 p,vec3 n,vec3 rd,inout vec3 alb,inout float gloss,inout float metal,inout vec3 glow){
  int k=int(m.pat+0.5);float s=m.scale;
  if(k==0)return;
  if(k==1){float w=sin((p.y+p.x*0.35)*s);alb=mix(m.a,m.b,smoothstep(-0.15,0.15,w));}
  else if(k==2){vec3 id;vec3 q=p*s;vec3 c=floor(q)+0.5;vec3 o=(hash3(c)-0.5)*0.35;float d=length(q-c-o);alb=mix(m.b,m.a,smoothstep(0.24,0.30,d));}
  else if(k==3){float v=fbm(p*s+fbm(p*s*0.7)*2.2);float l=smoothstep(0.06,0.0,abs(v-0.5));alb=mix(m.a,m.b,l*0.9+0.25*smoothstep(0.4,0.65,v));}
  else if(k==4){ // galaxy
    float f=fbm(p*s*0.55+3.0),g=fbm(p*s*0.9+vec3(7.0,1.0,4.0));
    alb=mix(m.a,m.b,smoothstep(0.35,0.72,f));glow+=m.b*smoothstep(0.5,0.85,g)*0.55;
    for(int i=0;i<2;i++){vec3 q=p*s*(3.0+float(i)*3.2);vec3 c=floor(q);vec3 h=hash3(c+float(i)*11.0);float d=length(fract(q)-0.25-0.5*h);
      float st=step(0.80,h.x)*smoothstep(0.20,0.0,d);glow+=st*mix(vec3(1.0),m.b+0.4,h.y)*(1.3+0.7*sin(uTime*2.2+h.z*40.0));}
  }
  else if(k==5){ // holographic
    vec3 c=toCam(n);float t=c.x*0.42+c.y*0.55+dot(p,vec3(0.18,0.3,0.12))*s*0.25+uTime*0.03;
    vec3 h=pal(t);alb=mix(m.a,mix(m.a,h,0.85),0.9);glow+=h*0.13;}
  else if(k==6){ // lava cracks
    vec3 id;float v=vor(p*s,id);float c=smoothstep(0.16,0.0,v);float f=0.75+0.35*noise(p*4.0+uTime*0.6);
    alb=mix(m.a,m.a*0.55,hash(id)*0.6);glow+=mix(m.b,vec3(1.0,0.92,0.55),c*c*0.6)*c*2.1*f;gloss*=1.0-c;}
  else if(k==7){float f=fbm(p*s);alb=mix(m.a,m.b,smoothstep(0.47,0.50,f));alb=mix(alb,m.a*0.45,smoothstep(0.60,0.62,fbm(p*s*1.1+9.0)));}
  else if(k==8){alb=mix(m.a,m.b,smoothstep(-0.75,0.75,p.y*s));}
  else if(k==9){vec3 q=floor(p*s+0.001);float c=mod(q.x+q.y+q.z,2.0);alb=mix(m.a,m.b,c);}
  else if(k==10){float a=atan(p.z,p.x);float w=sin(a*s+p.y*7.0);alb=mix(m.a,m.b,smoothstep(-0.12,0.12,w));}
  else if(k==11){ // code rain
    vec3 q=vec3(atan(p.x,p.z)*4.5,p.y*7.5,0.0)*s*0.34;vec2 c=floor(q.xy*vec2(1.0,1.0));float sp=0.5+hash1(c.x)*1.4;
    float r=fract(hash1(c.x*3.7)+q.y*0.11+uTime*0.09*sp);vec2 f=fract(q.xy*vec2(4.0,4.0));vec2 cc=floor(q.xy*4.0);
    float bit=step(0.52,hash(vec3(cc,floor(uTime*0.8))))*smoothstep(0.5,0.32,max(abs(f.x-0.5),abs(f.y-0.5)));
    glow+=m.b*bit*pow(r,3.0)*1.5*step(abs(fract(q.x)-0.5),0.40);alb=m.a;}
  else if(k==12){float r=length(p.xz*vec2(1.0,1.25)+0.25*vec2(noise(p*1.7),noise(p*1.3+4.0)))*s;alb=mix(m.a,m.b,0.5+0.5*sin(r*6.0+noise(p*vec3(9.0,1.2,9.0))*2.5));}
  else if(k==13){ // glitter
    vec3 q=p*s*9.0;vec3 h=hash3(floor(q));vec3 v=normalize(h-0.5);float g=pow(max(dot(reflect(rd,normalize(n+v*0.55)),LK),0.0),14.0);
    glow+=mix(vec3(1.0),pal(h.x),0.45)*g*1.7*step(0.45,h.y);alb=mix(m.a,m.b,h.z*0.55);}
  else if(k==14){ // knitted
    vec2 q=vec2(atan(p.x,p.z)*s*1.1,p.y*s*1.7);float row=floor(q.y);vec2 f=vec2(fract(q.x)-0.5,fract(q.y)-0.5);
    float v=abs(f.y-abs(f.x)*0.9+0.18);alb=mix(m.a,m.a*0.62,smoothstep(0.20,0.34,v));
    float band=step(0.5,fract(row*0.125));alb=mix(alb,alb*0.0+mix(m.b,m.b*0.62,smoothstep(0.20,0.34,v)),step(0.62,fract((row+1.0)*0.125)));}
  else if(k==15){ // toast gradient
    float f=fbm(p*3.0)*0.35;alb=mix(m.a,m.b,smoothstep(-0.25,0.75,p.y*s+f));}
  else if(k==17){ // pixel screen
    vec2 q=(p.xy-vec2(0.0,0.060))/vec2(0.420,0.330);q.y+=0.05*step(0.0,sin(uTime*4.0));vec2 g=floor(vec2(q.x*9.4+6.0,5.2-q.y*7.4));float on=0.0;
    if(g.x>=0.0&&g.x<12.0&&g.y>=0.0&&g.y<11.0)on=float((pix(int(uShape[0]+0.5),int(g.y))>>(11-int(g.x)))&1);
    vec2 c=fract(vec2(q.x*9.4,-q.y*7.4+0.2));float cell=smoothstep(0.5,0.40,max(abs(c.x-0.5),abs(c.y-0.5)));
    float bar=step(-0.86,q.x)*step(q.x,0.35)*step(abs(q.y-0.84),0.040);float l=0.90+0.10*sin(p.y*190.0);
    alb=vec3(0.0);glow+=(mix(m.a,m.b,max(on*(0.55+0.45*cell),bar))*1.25+m.a*0.25)*l;}
  else if(k==16){ // stars print
    vec2 q=vec2(atan(p.x,p.z)*1.6,p.y*1.6)*s;vec2 c=floor(q);vec2 f=fract(q)-0.5;float h=hash(vec3(c,3.0));
    f*=rot(h*6.0);float d=sdStar2(f,0.26+0.10*h,5.0,2.6);alb=mix(m.a,m.b,smoothstep(0.02,-0.02,d));}
}
vec3 shadeAt(vec3 p,vec3 rd,float id,vec3 n){
  Mat m=getMat(int(id+0.5));
  if(m.bump>0.0){float e=m.bump;vec3 g=vec3(noise(p*70.0),noise(p*70.0+31.0),noise(p*70.0+63.0))-0.5;vec3 g2=vec3(noise(p*28.0),noise(p*28.0+13.0),noise(p*28.0+27.0))-0.5;n=normalize(n+e*(g*0.75+g2*0.45));}
  vec3 alb=m.a;float gloss=m.gloss,metal=m.metal;vec3 glow=vec3(0.0);
  pattern(m,p,n,rd,alb,gloss,metal,glow);
  glow+=m.glow*alb;
  if(m.kind>2.5&&m.kind<3.5){
    if(m.x>0.5){float c=clamp(dot(n,-rd),0.0,1.0);return alb*(0.30+1.15*c*c)+vec3(1.0,0.98,0.95)*pow(c,8.0)*0.9;} // neon tube: white-hot middle
    return glow+alb*0.25;
  }
  float ndv=clamp(dot(n,-rd),0.0,1.0);
  float ao=calcAO(p,n);
  float sh=softsh(p+n*0.012,LK);
  float ndl=dot(n,LK);
  float dif=clamp(ndl,0.0,1.0)*sh;
  float wrap=clamp((ndl+0.55)/1.55,0.0,1.0)*mix(sh,1.0,0.55);
  float kd=mix(dif,wrap,m.sss);
  vec3 nc=toCam(n);
  vec3 amb=mix(vec3(0.46,0.36,0.50),vec3(0.80,0.88,1.08),nc.y*0.5+0.5);
  amb=mix(amb,vec3(dot(amb,vec3(0.333))),0.35);
  vec3 col=alb*(amb*0.60*mix(ao,1.0,0.25*m.sss)+vec3(1.32,1.25,1.14)*kd+vec3(0.30,0.36,0.52)*clamp(dot(n,LF),0.0,1.0)*ao);
  if(m.sss>0.0){float th=clamp(map(p+LK*0.18).x/0.18,-1.0,1.0)*0.5+0.5;col+=alb*alb*vec3(1.0,0.82,0.75)*m.sss*0.34*th*ao;}
  if(m.kind>1.5&&m.kind<2.5){float f=pow(1.0-ndv,2.2);col+=mix(alb,vec3(1.0),0.55)*f*0.50*(0.55+0.45*ao);col*=0.97;}
  col*=1.0-metal*0.92;
  if(m.irid>0.0){vec3 ir=pal(ndv*1.15+nc.x*0.28+nc.y*0.32+0.08);alb=mix(alb,ir*mix(vec3(1.0),alb,0.35),m.irid);if(metal<0.5)col=mix(col,ir*(0.5+0.7*kd)*ao,m.irid*0.65);}
  vec3 F0=mix(vec3(0.045),alb,metal);
  float rough=1.0-gloss;
  vec3 F=F0+(max(vec3(gloss),F0)-F0)*pow(1.0-ndv,5.0);
  vec3 r=reflect(rd,n);
  float so=clamp(ao*1.25,0.0,1.0)*mix(1.0,0.45+0.55*sh,0.35);
  col+=env(toCam(r),rough*rough)*F*so*(0.35+0.75*gloss+metal*0.35);
  vec3 h=normalize(LK-rd);float a=mix(9.0,340.0,gloss*gloss);
  col+=vec3(1.0,0.97,0.92)*F*pow(max(dot(n,h),0.0),a)*(a*0.045+0.6)*dif*(0.35+gloss);
  float rim=pow(1.0-ndv,3.2)*clamp(0.35+dot(n,LB)*0.9,0.0,1.0);
  col+=mix(vec3(0.75,0.85,1.10),alb,0.35)*rim*0.62*ao*(1.0-0.6*metal);
  return col+glow;
}
