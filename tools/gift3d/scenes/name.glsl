#define BOX
// a username in balloon letters. uText holds the distance to the middle line of the letters,
// uTextBox their half width, half height and thickness, all in scene units
uniform sampler2D uText;
uniform vec4 uTextBox;
vec3 boxSize(){return vec3(uTextBox.xy+0.05,uTextBox.z+0.05);}
vec2 map(vec3 p){
  p.y+=uTextBox.z*0.32*sin(uTime*1.6+p.x*2.4);
  vec2 h=uTextBox.xy,q=p.xy/h*0.5+0.5;
  float d=textureLod(uText,clamp(vec2(q.x,1.0-q.y),0.0,1.0),0.0).r+length(max(abs(p.xy)-h,0.0));
  return vec2((length(vec2(d,p.z))-uTextBox.z)*0.94,0.0);
}
