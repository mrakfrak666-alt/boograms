#define STEP 0.95
// faceted crystal heart: union of two mirrored convex lobes
float lobe(vec3 p){
  vec2 q=p.xy;float d=-1e3;
  // outline half planes (nx,ny,offset) going round one lobe
  d=max(d,dot(q,normalize(vec2(0.80,-0.60)))-0.545);
  d=max(d,dot(q,normalize(vec2(0.985,-0.17)))-0.715);
  d=max(d,dot(q,normalize(vec2(0.96,0.28)))-0.785);
  d=max(d,dot(q,normalize(vec2(0.70,0.72)))-0.800);
  d=max(d,dot(q,normalize(vec2(0.20,0.98)))-0.690);
  d=max(d,dot(q,normalize(vec2(-0.42,0.91)))-0.455);
  d=max(d,-q.x-0.04);
  float z=abs(p.z);vec3 a=vec3(p.xy,z);
  float th=0.330;
  d=max(d,z-th);
  // bevels: every outline plane tilted to the front
  float k1=0.62,k2=0.78;
  d=max(d,dot(a,vec3(normalize(vec2(0.80,-0.60))*k1,k2))-0.545*k1-0.158*k2);
  d=max(d,dot(a,vec3(normalize(vec2(0.985,-0.17))*k1,k2))-0.715*k1-0.110*k2);
  d=max(d,dot(a,vec3(normalize(vec2(0.96,0.28))*k1,k2))-0.785*k1-0.085*k2);
  d=max(d,dot(a,vec3(normalize(vec2(0.70,0.72))*k1,k2))-0.800*k1-0.085*k2);
  d=max(d,dot(a,vec3(normalize(vec2(0.20,0.98))*k1,k2))-0.690*k1-0.100*k2);
  d=max(d,dot(a,vec3(normalize(vec2(-0.42,0.91))*k1,k2))-0.455*k1-0.150*k2);
  d=max(d,dot(a,normalize(vec3(0.55,-0.25,1.25)))-0.415);
  d=max(d,dot(a,normalize(vec3(0.42,0.52,1.25)))-0.440);
  return d;
}
vec2 map(vec3 p){p.y+=0.03;p*=1.08;vec3 q=vec3(abs(p.x),p.yz);float d=lobe(q);return vec2((d-0.008)/1.08,0.0);}
