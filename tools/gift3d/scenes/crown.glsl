// shape0 style 0 royal arches 1 spikes 2 antlers ; shape1 velvet
vec2 map(vec3 p){
  p.y+=0.10;p.yz=rot(-0.06)*p.yz;
  float a=atan(p.x,p.z),l=length(p.xz);int k=int(uShape[0]+0.5);vec2 r;
  float n=8.0;float s=6.28318/n;float ai=floor(a/s+0.5);float aa=a-ai*s;vec3 q=vec3(sin(aa)*l,p.y,cos(aa)*l);
  float fl=0.71+0.10*smoothstep(-0.45,0.40,p.y);
  float band=smax(abs(l-0.715)-0.030,abs(p.y+0.44)-0.135,0.02);r=vec2(band,0.0);
  r=U(r,sdTorus(p-vec3(0,-0.565,0),0.722,0.047),0.0);r=U(r,sdTorus(p-vec3(0,-0.315,0),0.728,0.040),0.0);
  vec3 g=q-vec3(0,-0.44,0.745);bool ev=mod(ai,2.0)<0.5;
  if(ev)r=U(r,sdEll(g,vec3(0.082,0.082,0.052)),1.0);else r=U(r,sdBox(vec3((g.xy)*rot(0.785),g.z),vec3(0.058,0.058,0.040),0.012),2.0);
  float pt;
  if(k==1){float h=ev?0.62:0.34;float t=clamp((p.y+0.30)/(h+0.30),0.0,1.0);float w=0.205*(1.0-t);pt=max(max(abs(q.x)-w,abs(q.z-fl)-0.030),p.y-h)*0.80;pt=max(pt,-(p.y+0.32));r=U(r,pt,0.0);r=U(r,sdSphere(q-vec3(0,h+0.045,0.80),ev?0.070:0.052),ev?1.0:3.0);
    vec3 d2=q-vec3(0,-0.08,fl+0.030);if(ev)r=U(r,sdEll(d2,vec3(0.040,0.088,0.030)),2.0);}
  else{
    vec3 f=q-vec3(0,-0.10,0.775);float cr=min(sdEll(f,vec3(0.055,0.175,0.036)),sdEll(f-vec3(0,0.0,0),vec3(0.150,0.052,0.036)));cr=smin(cr,sdSphere(f,0.055),0.03);r=U(r,ev?cr:sdSphere(f+vec3(0,0.075,0),0.070),ev?0.0:3.0);if(ev)r=U(r,sdSphere(f-vec3(0,0,0.036),0.034),1.0);
    // four arches
    float s4=6.28318/4.0;float a4=mod(a+s4*0.5,s4)-s4*0.5;vec3 h=vec3(sin(a4)*l,p.y,cos(a4)*l);vec2 c=h.zy-vec2(0.40,-0.10);float ar=length(c)-0.365;float sx=c.y>-0.06?1.0:0.0;float arch=max(length(vec2(ar,h.x*0.72))-0.044,-(c.y+0.06));r=U(r,arch*0.9,0.0);
    float bi=floor(atan(c.y,c.x)/0.30+0.5);float ba=clamp(bi,0.0,9.0)*0.30;vec2 bc=vec2(cos(ba),sin(ba))*0.412;r=U(r,sdSphere(vec3(h.x,c.y-bc.y,c.x-bc.x),0.036),3.0);
    r=U(r,sdSphere(p-vec3(0,0.36,0),0.120),0.0);r=U(r,sdTorus(p-vec3(0,0.36,0),0.120,0.020),3.0);
    vec3 t=p-vec3(0,0.60,0);r=U(r,extr(sdStar2(t.xy,0.150,5.0,2.8),t.z,0.040,0.026)*0.8,1.0);
  }
  if(uShape[1]<0.5&&k!=1){float ve=sdEll(p-vec3(0,-0.26,0),vec3(0.655,0.50,0.655));ve+=0.030*cos(a*8.0)*smoothstep(0.1,0.5,l);ve=smax(ve,-(p.y+0.40),0.03);r=U(r,ve*0.85,4.0);}
  float fur=sdTorus(p-vec3(0,-0.655,0),0.735,0.098)+0.016*noise(p*24.0);if(uShape[1]<1.5)r=U(r,fur*0.85,5.0);
  r.x*=0.86;return r;
}
