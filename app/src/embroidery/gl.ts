/**
 * Sewing on the card: the renderer. Paper, pieces, buttons and thread go into two buffers (colour, height), pricked
 * holes into a third; one lighting pass makes the normals from the heights and marches them for shadows. The needle and
 * the thread in the air are drawn over that with their own shadow. All in card mm, so any zoom stays sharp.
 */
import { getPaperType, sheetTransmittance } from '../model/papers';
import type { P, Plan, Rgb, Thread } from './plan';

export interface View {
  cx: number;
  cy: number;
  /** Width of the view in mm. */
  mm: number;
}

/** A thread or the needle above the card. Points carry their own radius. */
export interface Air {
  pts: { x: number; y: number; z: number; r: number }[];
  color: Rgb;
  metal?: boolean;
  seed: number;
}

export interface FrameState {
  view: View;
  side: 'front' | 'back';
  /** Holes pricked so far (all when undefined). */
  holes?: number;
  /** Stitches finished (all when undefined). */
  stitches?: number;
  /** The stitch being laid down. */
  partial?: Thread;
  air?: Air[];
  /** 0 = daylight, 1 = a candle behind the card. */
  candle?: number;
  flame?: P;
  time?: number;
}

const NOISE = `
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return 0.5*vnoise(p)+0.3*vnoise(p*2.13+7.1)+0.2*vnoise(p*4.7+3.3); }
`;

const CAM = `
uniform vec4 uView; // cx, cy, half width mm, half height mm
vec2 toClip(vec2 mm){ return vec2((mm.x-uView.x)/uView.z, -(mm.y-uView.y)/uView.w); }
`;

/* ---- ribbons: thread and needle ---- */
const RIBBON_VS = `#version 300 es
layout(location=0) in vec4 aPos;   // x, y, z, radius
layout(location=1) in vec4 aUv;    // s mm, v -1..1, seed, metal
layout(location=2) in vec2 aTan;
layout(location=3) in vec3 aCol;
${CAM}
uniform int uMode; // 0 card, 1 in the air, 2 shadow on the card
uniform vec2 uCast; // ground offset per mm of height
out vec4 vUv; out vec2 vTan; out vec3 vCol; out float vZ; out float vR; out vec2 vP;
void main(){
  vec2 n = vec2(-aTan.y, aTan.x);
  float r = aPos.w;
  float wide = uMode==2 ? r*1.25 + 0.15 + max(aPos.z,0.0)*0.07 : r;
  vec2 p = aPos.xy + n*aUv.y*wide;
  if (uMode==1) p.y -= aPos.z*0.22;
  if (uMode==2) p += uCast*max(aPos.z,0.0);
  vUv = aUv; vTan = aTan; vCol = aCol; vZ = aPos.z; vR = r; vP = p;
  gl_Position = vec4(toClip(p), 0.0, 1.0);
}`;

const THREAD_FN = `
/* two plies of mercerised cotton twisted around each other */
bool thread(out float h, out float ao, out vec3 col, out vec2 tang, out float across){
  float r = vR, s = vUv.x, v = vUv.y, seed = vUv.z;
  float rb = vUv.w < 0.0 ? -vUv.w : r; // the twist keeps its pitch where the thread narrows into a hole
  float pitch = rb*3.1;
  float bend = asin(clamp(v,-1.0,1.0));
  float ph = (s + bend*rb*1.25)/pitch + seed + 0.12*vnoise(vec2(s*0.6, seed));
  float u = fract(ph*1.0);
  float ply = sqrt(max(0.0, 1.0-pow(2.0*u-1.0, 2.0)));
  float lim = 0.84 + 0.16*ply + 0.07*(vnoise(vec2(s*5.0, seed+v))-0.5);
  if (abs(v) > lim) return false;
  float q = v/lim;
  h = sqrt(max(0.0,1.0-q*q))*r*(0.72+0.28*ply) + 0.06*r*ply;
  ao = mix(0.3, 1.0, smoothstep(0.0, 0.8, ply)) * mix(0.75,1.0,1.0-q*q);
  float fib = vnoise(vec2(ph*19.0, bend*2.2 + floor(ph)*13.0));
  float fine = vnoise(vec2((s - bend*rb*0.9)*16.0, bend*9.0+seed));
  float two = mod(floor(ph), 2.0);
  col = vCol*(0.74 + 0.5*fib + 0.2*(fine-0.5) + 0.1*two);
  float a = 0.52; // the fibres run at an angle to the thread: that is where its sheen bands come from
  tang = mat2(cos(a), sin(a), -sin(a), cos(a))*vTan;
  across = q;
  return true;
}`;

const CARD_THREAD_FS = `#version 300 es
precision highp float; precision highp int;
in vec4 vUv; in vec2 vTan; in vec3 vCol; in float vZ; in float vR; in vec2 vP;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
${NOISE}${THREAD_FN}
void main(){
  float h, ao, across; vec3 col; vec2 t;
  if (!thread(h, ao, col, t, across)) discard;
  float top = vZ + h;
  if (top < 0.02) discard; // down the hole
  ao *= mix(0.35, 1.0, smoothstep(0.0, vR*1.3, top));
  o0 = vec4(col, 0.5); o1 = vec4(top, t, ao);
  gl_FragDepth = clamp(0.6 - top*0.06, 0.0, 1.0);
}`;

const AIR_FS = `#version 300 es
precision highp float; precision highp int;
in vec4 vUv; in vec2 vTan; in vec3 vCol; in float vZ; in float vR; in vec2 vP;
uniform vec3 uLight; uniform vec3 uLightCol; uniform vec3 uAmb; uniform int uMode;
out vec4 o;
${NOISE}${THREAD_FN}
void main(){
  if (vZ < -0.05) discard; // under the paper
  if (uMode==2) { float e = 1.0-smoothstep(0.45, 1.0, abs(vUv.y)); o = vec4(e/(1.0+vZ*0.12)); return; }
  vec2 n2 = vec2(-vTan.y, vTan.x);
  if (vUv.w > 0.5) { // steel
    float v = vUv.y; if (abs(v)>1.0) discard;
    vec3 N = normalize(vec3(n2*v, sqrt(max(0.0,1.0-v*v))));
    vec3 R = reflect(vec3(0,0,-1), N);
    float env = 0.2 + 0.55*smoothstep(-0.2,0.5,dot(R,normalize(vec3(-0.4,-0.6,0.7)))) + 0.5*pow(max(0.0,dot(R,normalize(vec3(0.55,0.35,0.6)))),12.0);
    float sp = pow(max(0.0,dot(R,uLight)), 40.0);
    vec3 c = vec3(0.60,0.62,0.66)*env*(uLightCol*0.55+uAmb) + uLightCol*sp*1.4;
    c *= 0.93+0.14*vnoise(vec2(vUv.x*1.5, v*14.0));
    o = vec4(pow(c, vec3(1.0/2.2)), smoothstep(1.0,0.86,abs(v))); return;
  }
  float h, ao, across; vec3 col; vec2 t;
  if (!thread(h, ao, col, t, across)) discard;
  vec3 N = normalize(vec3(n2*across, sqrt(max(0.05,1.0-across*across))));
  vec3 alb = pow(col, vec3(2.2));
  float d = max(0.0, (dot(N,uLight)+0.3)/1.3);
  vec3 H = normalize(uLight+vec3(0,0,1));
  vec3 T = normalize(vec3(t,0.0));
  float sh = pow(sqrt(max(0.0,1.0-pow(dot(T,H),2.0))), 30.0)*d;
  vec3 c = alb*(uLightCol*d + uAmb)*ao + (alb*0.8+0.05)*sh*uLightCol*0.35;
  o = vec4(pow(c, vec3(1.0/2.2)), 1.0);
}`;

/* ---- flat things: the sheet, pieces sewn on, buttons, tape ---- */
const FULL_VS = `#version 300 es
${CAM}
out vec2 vP;
void main(){
  vec2 c = vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.0-1.0;
  vP = vec2(uView.x + c.x*uView.z, uView.y - c.y*uView.w);
  gl_Position = vec4(c,0,1);
}`;

const SHEET_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform vec3 uCol; uniform float uSeed; uniform vec2 uCard;
uniform int uPencilN; uniform sampler2D uPencil;
${NOISE}
void main(){
  float big = fbm(vP*0.18+uSeed), mid = fbm(vP*1.3+uSeed*3.0), fine = vnoise(vP*9.0);
  vec3 c = uCol*(0.965 + 0.05*big + 0.03*(mid-0.5) + 0.035*(fine-0.5));
  // fibres and flecks
  for (int k=0;k<2;k++){
    vec2 g = vP*(k==0?0.9:0.55) + float(k)*17.3;
    vec2 cell = floor(g); vec2 f = fract(g)-0.5;
    float a = hash(cell)*6.283; vec2 d = vec2(cos(a),sin(a));
    float along = dot(f,d), side = abs(dot(f,vec2(-d.y,d.x)) + 0.12*along*along*4.0);
    float m = smoothstep(0.022,0.0,side)*smoothstep(0.42,0.2,abs(along))*step(0.55,hash(cell+9.0));
    c *= 1.0 - m*(k==0 ? 0.09 : -0.05);
  }
  float fleck = step(0.992, hash(floor(vP*3.1)))*smoothstep(0.5,0.1,length(fract(vP*3.1)-0.5));
  c = mix(c, vec3(0.45,0.36,0.27), fleck*0.45);
  if (uPencilN > 0) { // the pattern, traced on the back in pencil
    float p = texture(uPencil, vP/uCard).r;
    c = mix(c, vec3(0.42,0.42,0.45), p*(0.35+0.45*vnoise(vP*7.0)));
  }
  float tooth = 0.036*(fbm(vP*3.2+uSeed)-0.5) + 0.018*(vnoise(vP*11.0)-0.5);
  o0 = vec4(c, 0.0); o1 = vec4(tooth, 1.0, 0.0, 1.0);
  gl_FragDepth = 0.6;
}`;

const PIECE_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform vec3 uCol; uniform float uLift; uniform int uN; uniform vec2 uPoly[80]; uniform int uPinN; uniform vec2 uPins[80];
${NOISE}
void main(){
  vec2 w = vP + (vec2(fbm(vP*1.1), fbm(vP*1.1+5.0))-0.5)*0.28;
  float d = 1e9; float s = 1.0;
  for (int i=0, j=uN-1; i<uN; j=i, i++){
    vec2 e = uPoly[j]-uPoly[i], q = w-uPoly[i];
    vec2 b = q - e*clamp(dot(q,e)/dot(e,e), 0.0, 1.0);
    d = min(d, dot(b,b));
    bvec3 c = bvec3(w.y>=uPoly[i].y, w.y<uPoly[j].y, e.x*q.y>e.y*q.x);
    if (all(c) || all(not(c))) s = -s;
  }
  float sd = s*sqrt(d);
  if (sd > 0.0) discard;
  float soft = 0.0;
  for (int i=0;i<uPinN;i++) soft += exp(-distance(vP, uPins[i])*1.6);
  float pin = max(0.0, -log(max(soft,1e-6))/1.6);
  // held only where the thread goes through: what is further from a stitch stands up
  float up = smoothstep(0.3, 6.0, pin);
  float h = 0.3 + uLift*up*up*(0.85+0.3*fbm(vP*0.07+2.0));
  float core = smoothstep(-0.42, -0.08, sd + 0.18*(vnoise(vP*4.0)-0.5));
  vec3 c = uCol*(0.95 + 0.08*fbm(vP*1.7) + 0.05*(vnoise(vP*10.0)-0.5));
  c = mix(c, vec3(0.94,0.91,0.84), core*0.8);
  float ao = 1.0;
  o0 = vec4(c, 0.0); o1 = vec4(h + 0.02*(fbm(vP*3.0)-0.5), 1.0, 0.0, ao);
  gl_FragDepth = clamp(0.6 - h*0.06, 0.0, 1.0);
}`;

const BUTTON_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform vec4 uB; uniform vec3 uCol;
${NOISE}
void main(){
  vec2 d = vP-uB.xy; float r = length(d), R = uB.z, q = r/R;
  if (q > 1.0) discard;
  float T = R*0.36;
  float dish = 0.56 + 0.05*q*q;
  float rim = clamp((q-0.8)/0.2, -1.0, 1.0);
  float h = mix(dish, 0.62+0.38*sqrt(max(0.0,1.0-rim*rim)), smoothstep(0.62,0.78,q))*T;
  float hole = 1e9;
  for (int k=0;k<4;k++){ float a = 0.785398+float(k)*1.570796; hole = min(hole, length(d - vec2(cos(a),sin(a))*R*0.27)); }
  float pit = smoothstep(R*0.13, R*0.085, hole);
  float marble = fbm(vec2(d.x*1.2, d.y*0.45)+3.0);
  vec3 c = uCol*(0.86+0.28*marble)*(1.0-0.8*pit);
  h -= pit*T*0.3;
  o0 = vec4(c, 1.0); o1 = vec4(h+0.2, 1.0, 0.0, 1.0-0.4*pit);
  gl_FragDepth = clamp(0.6 - (h+0.2)*0.06, 0.0, 1.0);
}`;

const TAPE_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; out vec4 o;
uniform vec4 uT; uniform float uAngle;
${NOISE}
void main(){
  float c = cos(uAngle), s = sin(uAngle); vec2 d = mat2(c,-s,s,c)*(vP-uT.xy);
  vec2 half_ = uT.zw*0.5;
  float torn = (fbm(vec2(d.y*2.2, uT.x))-0.5)*1.1;
  if (abs(d.x) > half_.x + torn || abs(d.y) > half_.y) discard;
  float crinkle = fbm(d*vec2(0.5,2.6)+uT.y);
  vec3 col = vec3(0.86,0.76,0.52)*(0.88+0.24*crinkle) + 0.1*smoothstep(0.62,0.8,fbm(d*vec2(1.5,0.4)));
  float edge = smoothstep(0.35,0.0,half_.y-abs(d.y));
  o = vec4(col*(1.0-0.1*edge), 0.64);
}`;

/* ---- pricked holes and the dents of tight thread: added into their own buffer ---- */
const MARK_VS = `#version 300 es
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aSeg; layout(location=2) in vec4 aPar;
${CAM}
out vec2 vP; flat out vec4 vSeg; flat out vec4 vPar;
void main(){ vP = aPos; vSeg = aSeg; vPar = aPar; gl_Position = vec4(toClip(aPos),0,1); }`;

const MARK_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; flat in vec4 vSeg; flat in vec4 vPar; out vec4 o;
uniform float uBurr;
${NOISE}
void main(){
  vec2 e = vSeg.zw - vSeg.xy, q = vP - vSeg.xy;
  float t = clamp(dot(q,e)/max(dot(e,e),1e-4), 0.0, 1.0);
  float d = length(q - e*t);
  float r = vPar.x;
  if (vPar.y > 0.5) { // dent: the paper gives under a tight stitch, most at the holes
    float end = 1.0 - smoothstep(0.0, 0.45, min(t,1.0-t));
    float a = exp(-d*d/(r*r))*(0.55+0.45*end);
    o = vec4(-0.11*a*vPar.z, 0.0, 0.0, 0.0); return;
  }
  vec2 c = vP - (vSeg.xy + e*t);
  float ang = atan(c.y,c.x);
  float rag = 1.0 + 0.4*(vnoise(vec2(ang*3.0 + vPar.w, vPar.w*7.0))-0.5) + 0.25*(vnoise(vP*9.0)-0.5);
  if (vSeg.z != vSeg.x || vSeg.w != vSeg.y) rag *= 1.0 + 0.9*(vnoise(vP*3.5)-0.5);
  float x = d/(r*rag);
  float cover = smoothstep(1.12, 0.82, x);
  // a small crater: fibres pushed out around the hole, lobed where they split
  float lip = exp(-pow((x-1.45)/0.55, 2.0))*(0.6+0.8*vnoise(vec2(ang*4.0, vPar.w*3.0)));
  float h = lip*0.12*uBurr - cover*0.35;
  o = vec4(h, cover, lip, 0.0);
}`;

const LIGHT_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; out vec4 o;
uniform sampler2D uG0, uG1, uM, uShadow;
uniform vec4 uView; uniform vec2 uRes; uniform vec2 uCard;
uniform vec3 uLight, uLightCol, uAmb; uniform float uCandle, uT, uFlicker; uniform vec2 uFlame;
uniform int uCardOnly;
${NOISE}
vec2 uvOf(vec2 mm){ return vec2((mm.x-uView.x)/uView.z, -(mm.y-uView.y)/uView.w)*0.5+0.5; }
float H(vec2 mm){ vec2 uv = uvOf(mm); return texture(uG1,uv).r + texture(uM,uv).r; }
float cardSd(vec2 p){ vec2 q = abs(p-uCard*0.5) - uCard*0.5 + 0.8; return length(max(q,0.0)) + min(max(q.x,q.y),0.0) - 0.8; }
vec3 table(vec2 p, float shade){
  // dark linen
  float wx = vnoise(vec2(p.x*2.6, p.y*0.5)), wy = vnoise(vec2(p.x*0.5, p.y*2.6));
  float weave = 0.5*(sin(p.x*7.5+wy*3.0) + sin(p.y*7.5+wx*3.0));
  vec3 c = vec3(0.17,0.20,0.19)*(0.82 + 0.22*wx*wy*2.0 + 0.07*weave + 0.14*(fbm(p*0.07)-0.5));
  float sd = cardSd(p - vec2(1.1,1.5));
  c *= mix(1.0, mix(0.45, 1.0, smoothstep(-0.6, 2.6, sd)), shade);
  return c;
}
void main(){
  vec2 uv = uvOf(vP);
  vec4 g0 = texture(uG0,uv), g1 = texture(uG1,uv), m = texture(uM,uv);
  float px = 2.0*uView.z/uRes.x;
  float sd = cardSd(vP);
  if (uCardOnly == 2 || (sd > 0.0 && g0.a < 0.25)) {
    if (uCardOnly == 1) { o = vec4(0); return; }
    vec3 t = table(vP, uCardOnly == 2 ? 0.0 : 1.0);
    float dk = mix(1.0, 0.07, uCandle);
    o = vec4(t*dk*mix(vec3(1), vec3(1.0,0.72,0.45), uCandle), 1.0); return;
  }
  float isThread = step(0.25, g0.a)*step(g0.a, 0.75), isButton = step(0.75, g0.a);
  float h0 = g1.r + m.r;
  float e = max(px, 0.035);
  float dx = H(vP+vec2(e,0)) - H(vP-vec2(e,0)), dy = H(vP+vec2(0,e)) - H(vP-vec2(0,e));
  vec3 N = normalize(vec3(-dx/(2.0*e), -dy/(2.0*e), 1.0));
  vec3 L = uLight;
  // shadow: walk toward the light over the heights
  vec2 ld = normalize(L.xy); float rise = L.z/length(L.xy);
  float sh = 0.0; float jit = hash(vP*37.0);
  for (int i=1;i<=26;i++){
    float k = (float(i)-jit*0.6); float d = 0.075*k + 0.0045*k*k;
    float over = H(vP + ld*d) - (h0 + d*rise);
    sh = max(sh, smoothstep(-0.02-d*0.035, 0.05+d*0.035, over));
  }
  float ao = 0.0;
  for (int i=0;i<10;i++){
    float a = float(i)*0.6283 + jit; float rr = (i%2==0) ? 0.35 : 0.95;
    ao += clamp((H(vP+vec2(cos(a),sin(a))*rr) - h0)/(rr*1.2), 0.0, 1.0);
  }
  ao = 1.0 - 0.75*ao/10.0;
  float air = texture(uShadow, uv).r;
  float lit = (1.0 - 0.85*sh)*(1.0 - 0.78*air);
  vec3 alb = pow(clamp(g0.rgb,0.0,1.0), vec3(2.2));
  float ndl = dot(N,L);
  float d = max(0.0, mix(ndl, (ndl+0.3)/1.3, isThread));
  vec3 V = vec3(0,0,1), Hh = normalize(L+V);
  vec3 col = alb*(uLightCol*d*lit + uAmb*ao*(1.0 - 0.22*air))*mix(1.0, g1.a, 0.9);
  if (isThread > 0.5) {
    vec3 T = normalize(vec3(g1.g, g1.b, 0.0));
    T = normalize(T - N*dot(T,N));
    float th = dot(T,Hh);
    float s1 = pow(sqrt(max(0.0,1.0-th*th)), 36.0), s2 = pow(sqrt(max(0.0,1.0-th*th)), 8.0);
    col += (alb*0.9+0.035)*uLightCol*(s1*0.55 + s2*0.1)*max(0.0,ndl+0.2)*lit*g1.a;
  } else {
    float sp = pow(max(0.0,dot(N,Hh)), isButton>0.5 ? 70.0 : 14.0);
    col += uLightCol*sp*(isButton>0.5 ? 0.5 : 0.012)*lit;
  }
  float cover = clamp(m.g,0.0,1.0)*(1.0-isThread)*(1.0-isButton);
  col = mix(col, col*0.09, cover);
  col = mix(col, col*1.05 + 0.02*uLightCol*lit, clamp(m.b,0.0,1.0)*0.4*(1.0-isThread));
  // the cut edge of the card
  if (g0.a < 0.25) col *= mix(1.0, 0.82, smoothstep(-0.5, 0.0, sd));

  if (uCandle > 0.0) {
    float fd = length((vP-uFlame)*vec2(1.0,0.82));
    float glow = uFlicker*(1.0/(1.0+pow(fd/27.0, 2.2)));
    // a flame behind the sheet: what the paper lets through, mottled by how the pulp settled
    float form = 0.74 + 0.52*fbm(vP*0.55) + 0.26*(fbm(vP*2.4)-0.5);
    vec3 warm = vec3(1.0, 0.43, 0.11);
    float layers = 1.0;
    if (g1.r > 0.15 && g0.a < 0.25) layers = 0.3;       // a second sheet on top
    if (isThread > 0.5) layers = 0.06;
    if (isButton > 0.5) layers = 0.02;
    vec3 through = warm*glow*uT*2.3*form*layers*mix(vec3(1), alb*1.3, 0.7);
    through += vec3(1.0,0.75,0.42)*cover*clamp(glow*2.2,0.25,1.3)*1.6;
    vec3 front = alb*uAmb*ao*vec3(0.20,0.16,0.20)*0.35;
    col = mix(col, front + through, uCandle);
  }
  o = vec4(pow(col/(1.0+max(col-0.85,0.0)*0.6), vec3(1.0/2.2)), 1.0);
}`;

/** The light of a candle through a hole, as an eye sees a tiny bright point: a core, a halo, six faint rays. */
const STAR_VS = `#version 300 es
layout(location=0) in vec4 aStar; // x, y, strength, angle
${CAM}
uniform float uPx;
out float vS; out float vA;
void main(){
  vS = aStar.z; vA = aStar.w;
  gl_Position = vec4(toClip(aStar.xy),0,1);
  gl_PointSize = min(uPx*7.5*(0.4+0.6*aStar.z), 500.0);
}`;
const STAR_FS = `#version 300 es
precision highp float; precision highp int;
in float vS; in float vA; out vec4 o;
void main(){
  vec2 p = gl_PointCoord*2.0-1.0; float r = length(p); if (r>1.0) discard;
  float halo = exp(-r*r*34.0)*0.75 + exp(-r*4.5)*0.15;
  float rays = 0.0;
  for (int i=0;i<3;i++){ float a = vA*0.15 + float(i)*1.0472; vec2 d = vec2(cos(a),sin(a));
    float side = abs(dot(p, vec2(-d.y,d.x))), al = abs(dot(p,d));
    rays += exp(-side*side*2600.0)*exp(-al*3.6)*0.6; }
  o = vec4(vec3(1.0,0.72,0.36)*(halo+rays)*vS*(1.0-r), 0.0);
}`;

function program(gl: WebGL2RenderingContext, vs: string, fs: string): { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null } {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  const cache = new Map<string, WebGLUniformLocation | null>();
  return { p, u: (n) => (cache.has(n) ? cache.get(n)! : (cache.set(n, gl.getUniformLocation(p, n)), cache.get(n)!)) };
}

/** x, y, z, r, s, v, seed, metal, tx, ty, cr, cg, cb */
const STRIDE = 13;

function ribbon(out: number[], pts: { x: number; y: number; z: number; r: number }[], color: Rgb, seed: number, metal = 0): void {
  const n = pts.length;
  if (n < 2) return;
  let s = 0;
  const rows: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i];
    let tx = b.x - a.x, ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    if (i) s += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z);
    rows.push([p.x, p.y, p.z, p.r, s, 0, seed, metal, tx, ty, ...color]);
  }
  for (let i = 0; i + 1 < n; i++) {
    const v = (row: number[], side: number) => {
      const q = row.slice();
      q[5] = side;
      out.push(...q);
    };
    v(rows[i], -1);
    v(rows[i], 1);
    v(rows[i + 1], -1);
    v(rows[i + 1], -1);
    v(rows[i], 1);
    v(rows[i + 1], 1);
  }
}

/** A thread of the plan as a ribbon, with the stray fibres cotton always has, and a frayed end where it was cut. */
function threadRibbon(out: number[], t: Thread): void {
  const last = t.pts.length - 1;
  ribbon(out, t.pts.map(([x, y, z], i) => ({ x, y, z, r: t.r * (0.55 + 0.45 * Math.min(1, Math.min(i, t.fray ? last : last - i) / 4)) })), t.color, t.seed, -t.r);
  let k = Math.floor(t.seed * 977);
  const rnd = () => ((k = (k * 16807 + 11) % 2147483647), (k % 10000) / 10000);
  const hair = (x: number, y: number, z: number, dir: number, len: number, rad: number) => {
    const bend = (rnd() - 0.5) * 1.4;
    ribbon(out, [0, 0.5, 1].map((u) => ({ x: x + Math.cos(dir + bend * u) * len * u, y: y + Math.sin(dir + bend * u) * len * u, z: z * (1 - 0.6 * u), r: rad * (1 - 0.5 * u) })), t.color, t.seed + u0, 0);
  };
  const u0 = 0.37;
  for (let i = 2; i < t.pts.length - 2; i += 3) {
    if (rnd() > 0.4) continue;
    const [x, y, z] = t.pts[i];
    const a = t.pts[i - 1], b = t.pts[i + 1];
    const tan = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const side = rnd() < 0.5 ? 1 : -1;
    if (z > 0) hair(x - Math.sin(tan) * t.r * 0.8 * side, y + Math.cos(tan) * t.r * 0.8 * side, z + t.r * 0.3, tan + side * (0.2 + rnd() * 0.5), 0.25 + rnd() * 0.55, 0.018);
  }
  if (t.fray) {
    const n = t.pts.length;
    const [x, y, z] = t.pts[n - 1];
    const tan = Math.atan2(y - t.pts[n - 2][1], x - t.pts[n - 2][0]);
    for (let i = 0; i < 16; i++) hair(x + (rnd() - 0.5) * t.r, y + (rnd() - 0.5) * t.r, z + t.r * 0.3, tan + (rnd() - 0.5) * 1.1, 0.3 + rnd() * 1.1, 0.035);
  }
}

export class StitchRenderer {
  readonly gl: WebGL2RenderingContext;
  private thread;
  private air;
  private sheet;
  private piece;
  private button;
  private tape;
  private mark;
  private light;
  private star;
  private vao: WebGLVertexArrayObject;
  private markVao: WebGLVertexArrayObject;
  private starVao: WebGLVertexArrayObject;
  private empty: WebGLVertexArrayObject;
  private buf: WebGLBuffer;
  private markBuf: WebGLBuffer;
  private starBuf: WebGLBuffer;
  private fbG: WebGLFramebuffer;
  private fbM: WebGLFramebuffer;
  private fbS: WebGLFramebuffer;
  private tex: WebGLTexture[] = [];
  private depth: WebGLRenderbuffer;
  private pencil: WebGLTexture;
  private pencilOf: Plan | null = null;
  private size = [0, 0];
  /** The share of light a sheet of card lets through (the app's own number). */
  private T = sheetTransmittance(getPaperType('cardstock'));

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float targets');
    this.thread = program(gl, RIBBON_VS, CARD_THREAD_FS);
    this.air = program(gl, RIBBON_VS, AIR_FS);
    this.sheet = program(gl, FULL_VS, SHEET_FS);
    this.piece = program(gl, FULL_VS, PIECE_FS);
    this.button = program(gl, FULL_VS, BUTTON_FS);
    this.tape = program(gl, FULL_VS, TAPE_FS);
    this.mark = program(gl, MARK_VS, MARK_FS);
    this.light = program(gl, FULL_VS, LIGHT_FS);
    this.star = program(gl, STAR_VS, STAR_FS);
    this.empty = gl.createVertexArray()!;
    const make = (stride: number, sizes: number[]) => {
      const vao = gl.createVertexArray()!, buf = gl.createBuffer()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let off = 0;
      sizes.forEach((n, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4);
        off += n;
      });
      return [vao, buf] as const;
    };
    [this.vao, this.buf] = make(STRIDE, [4, 4, 2, 3]);
    [this.markVao, this.markBuf] = make(10, [2, 4, 4]);
    [this.starVao, this.starBuf] = make(4, [4]);
    this.fbG = gl.createFramebuffer()!;
    this.fbM = gl.createFramebuffer()!;
    this.fbS = gl.createFramebuffer()!;
    this.depth = gl.createRenderbuffer()!;
    this.pencil = gl.createTexture()!;
  }

  private targets(w: number, h: number): void {
    const gl = this.gl;
    if (this.size[0] === w && this.size[1] === h) return;
    this.size = [w, h];
    for (const t of this.tex) gl.deleteTexture(t);
    const mk = (internal: number) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.tex = [mk(gl.RGBA8), mk(gl.RGBA16F), mk(gl.RGBA16F), mk(gl.RGBA8)];
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbG);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[0], 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.tex[1], 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbM);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[2], 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbS);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[3], 0);
  }

  private tracePencil(plan: Plan): void {
    if (this.pencilOf === plan) return;
    this.pencilOf = plan;
    const k = 14;
    const c = document.createElement('canvas');
    c.width = Math.round(plan.w * k);
    c.height = Math.round(plan.h * k);
    const x = c.getContext('2d')!;
    x.fillStyle = '#000';
    x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#fff';
    x.lineWidth = 0.22 * k;
    x.lineCap = 'round';
    for (const path of plan.pencil) {
      x.beginPath();
      path.forEach((p, i) => x[i ? 'lineTo' : 'moveTo']((plan.w - p[0]) * k + (i % 3) - 1, p[1] * k + ((i + 1) % 3) - 1));
      x.stroke();
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.pencil);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private ribbons(prog: ReturnType<typeof program>, data: number[], view: [number, number, number, number], mode: number, cast: P): void {
    const gl = this.gl;
    if (!data.length) return;
    gl.useProgram(prog.p);
    gl.uniform4f(prog.u('uView'), ...view);
    gl.uniform1i(prog.u('uMode'), mode);
    gl.uniform2f(prog.u('uCast'), ...cast);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / STRIDE);
  }

  /** Draws one frame of the card into the canvas (which should be twice the size it will be shown at). */
  draw(plan: Plan, f: FrameState, cardOnly: 0 | 1 | 2 = 0): void {
    const gl = this.gl;
    const W = this.canvas.width, Hh = this.canvas.height;
    this.targets(W, Hh);
    const view: [number, number, number, number] = [f.view.cx, f.view.cy, f.view.mm / 2, (f.view.mm * Hh) / W / 2];
    const back = f.side === 'back';
    const mx = (x: number) => (back ? plan.w - x : x);
    const full = (p: ReturnType<typeof program>) => {
      gl.useProgram(p.p);
      gl.uniform4f(p.u('uView'), ...view);
      gl.bindVertexArray(this.empty);
    };
    const nStitch = f.stitches ?? plan.stitches.length;
    const nHole = f.holes ?? plan.holes.length;
    const candle = f.candle ?? 0;

    /* 1. colour and height */
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbG);
    gl.viewport(0, 0, W, Hh);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (back) this.tracePencil(plan);
    full(this.sheet);
    gl.uniform3f(this.sheet.u('uCol'), ...((back ? [0.9, 0.86, 0.77] : [0.94, 0.905, 0.82]) as Rgb));
    gl.uniform1f(this.sheet.u('uSeed'), back ? 11 : 2);
    gl.uniform2f(this.sheet.u('uCard'), plan.w, plan.h);
    gl.uniform1i(this.sheet.u('uPencilN'), back ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pencil);
    gl.uniform1i(this.sheet.u('uPencil'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!back) {
      for (const pc of plan.pieces) {
        full(this.piece);
        const poly = pc.poly.length > 80 ? pc.poly.filter((_, i) => i % Math.ceil(pc.poly.length / 80) === 0) : pc.poly;
        gl.uniform3f(this.piece.u('uCol'), ...pc.color);
        gl.uniform1f(this.piece.u('uLift'), pc.lift);
        gl.uniform1i(this.piece.u('uN'), poly.length);
        gl.uniform2fv(this.piece.u('uPoly'), new Float32Array(poly.flat()));
        // only the stitches already sewn hold it; before that it just lies there
        const sewn = plan.stitches.slice(0, nStitch).filter((s) => s.base > 0).flatMap((s) => [s.a, s.b]);
        const pins = sewn.filter((p) => pc.pins.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.6)).slice(0, 80);
        gl.uniform1i(this.piece.u('uPinN'), pins.length);
        if (pins.length) gl.uniform2fv(this.piece.u('uPins'), new Float32Array(pins.flat()));
        else gl.uniform1f(this.piece.u('uLift'), 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      for (const b of plan.buttons) {
        full(this.button);
        gl.uniform4f(this.button.u('uB'), b.x, b.y, b.r, 0);
        gl.uniform3f(this.button.u('uCol'), ...b.color);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    const data: number[] = [];
    if (back) {
      // the reverse as it stands after the same number of stitches
      const share = plan.stitches.length ? nStitch / plan.stitches.length : 1;
      for (const t of plan.back.slice(0, Math.round(share * plan.back.length))) threadRibbon(data, { ...t, pts: t.pts.map(([x, y, z]) => [plan.w - x, y, z]) });
    } else {
      for (const s of plan.stitches.slice(0, nStitch)) threadRibbon(data, s);
      for (const e of plan.extras) if (e.after < nStitch) threadRibbon(data, e);
      if (f.partial) threadRibbon(data, f.partial);
    }
    this.ribbons(this.thread, data, view, 0, [0, 0]);
    if (back) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      // masking tape: over the colour only, the heights keep what is under it
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
      gl.colorMask(true, true, true, false);
      for (const t of plan.tapes) {
        full(this.tape);
        gl.uniform4f(this.tape.u('uT'), plan.w - t.x, t.y, t.w, t.h);
        gl.uniform1f(this.tape.u('uAngle'), -t.angle);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.colorMask(true, true, true, true);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }

    /* 2. holes and dents */
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbM);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const marks: number[] = [];
    const quad = (a: P, b: P, pad: number, par: [number, number, number, number]) => {
      const x0 = Math.min(a[0], b[0]) - pad, x1 = Math.max(a[0], b[0]) + pad, y0 = Math.min(a[1], b[1]) - pad, y1 = Math.max(a[1], b[1]) + pad;
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x0, y1], [x1, y0], [x1, y1]]) marks.push(x, y, a[0], a[1], b[0], b[1], ...par);
    };
    for (const h of plan.holes.slice(0, nHole)) {
      if (!back && plan.buttons.some((b) => Math.hypot(h.x - b.x, h.y - b.y) < b.r)) continue;
      const a: P = [mx(h.x), h.y];
      quad(a, h.to ? [mx(h.to[0]), h.to[1]] : a, h.r * 3.2, [h.to ? h.r * 1.5 : h.r, 0, 0, (h.order % 61) + 1]);
    }
    for (const s of plan.stitches.slice(0, nStitch)) if (s.base === 0) quad([mx(s.a[0]), s.a[1]], [mx(s.b[0]), s.b[1]], 2, [0.75, 1, back ? -0.6 : 1, 0]);
    if (marks.length) {
      gl.useProgram(this.mark.p);
      gl.uniform4f(this.mark.u('uView'), ...view);
      gl.uniform1f(this.mark.u('uBurr'), back ? 1.5 : 1);
      gl.bindVertexArray(this.markVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.markBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(marks), gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, marks.length / 10);
    }

    /* 3. the shadow of what is in the air */
    const light = norm3(-0.55, -0.62, 0.56);
    const cast: P = [-light[0] / light[2], -light[1] / light[2]];
    const airData: number[] = [];
    for (const a of f.air ?? []) ribbon(airData, a.pts, a.color, a.seed, a.metal ? 1 : 0); // threads in the air keep one radius
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbS);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendEquation(gl.MAX);
    this.ribbons(this.air, airData, view, 2, cast);
    gl.blendEquation(gl.FUNC_ADD);

    /* 4. light */
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    full(this.light);
    const u = this.light.u;
    this.tex.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u(['uG0', 'uG1', 'uM', 'uShadow'][i]), i);
    });
    gl.uniform2f(u('uRes'), W, Hh);
    gl.uniform2f(u('uCard'), plan.w, plan.h);
    gl.uniform3f(u('uLight'), ...light);
    const lightCol: Rgb = [1.06, 1.0, 0.92], amb: Rgb = [0.34, 0.35, 0.39];
    gl.uniform3f(u('uLightCol'), ...lightCol);
    gl.uniform3f(u('uAmb'), ...amb);
    gl.uniform1f(u('uCandle'), candle);
    gl.uniform1f(u('uT'), this.T * 1.6 + 0.12);
    const tm = f.time ?? 0;
    const flicker = 1 + 0.06 * Math.sin(tm * 11.3) + 0.04 * Math.sin(tm * 23.7 + 1);
    gl.uniform1f(u('uFlicker'), flicker);
    const flame: P = f.flame ?? [plan.w / 2, plan.h * 0.6];
    gl.uniform2f(u('uFlame'), ...flame);
    gl.uniform1i(u('uCardOnly'), cardOnly);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 5. over it: the needle, and by candlelight the stars */
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (airData.length) {
      gl.useProgram(this.air.p);
      gl.uniform3f(this.air.u('uLight'), ...light);
      gl.uniform3f(this.air.u('uLightCol'), ...lightCol);
      gl.uniform3f(this.air.u('uAmb'), ...amb);
      this.ribbons(this.air, airData, view, 1, cast);
    }
    if (candle > 0) {
      gl.blendFunc(gl.ONE, gl.ONE);
      const stars: number[] = [];
      for (const h of plan.holes.slice(0, nHole)) {
        const d = Math.hypot(mx(h.x) - flame[0], h.y - flame[1]);
        const sewn = h.used && plan.stitches.length > 0;
        const under = plan.buttons.some((b) => Math.hypot(h.x - b.x, h.y - b.y) < b.r);
        const s = under ? 0 : candle * flicker * (sewn ? 0.16 : 0.95) * Math.min(1, h.r / 0.42) ** 2 * (1 / (1 + (d / 42) ** 2) + 0.12);
        if (s > 0.01) stars.push(mx(h.x), h.y, s, (h.order * 2.4) % 6.28);
      }
      gl.useProgram(this.star.p);
      gl.uniform4f(this.star.u('uView'), ...view);
      gl.uniform1f(this.star.u('uPx'), W / f.view.mm);
      gl.bindVertexArray(this.starVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.starBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(stars), gl.STREAM_DRAW);
      gl.drawArrays(gl.POINTS, 0, stars.length / 4);
    }
    gl.disable(gl.BLEND);
  }
}

function norm3(x: number, y: number, z: number): [number, number, number] {
  const k = 1 / Math.hypot(x, y, z);
  return [x * k, y * k, z * k];
}
