/**
 * The card with the cocoa on it, drawn live over the viewport: the app's own pictures of the card,
 * darkened and see-through where wet, stained, dyed, cockled, with the liquid standing on it.
 */
import { releaseGpu, watchGpu } from '../gpu/loss';
import { MAX_PIECES, type Card } from './card';
import { blur, type Spill } from './sim';

export const MAX_BEADS = 24;

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
out vec4 o;
uniform sampler2DArray cards;
uniform sampler2D under, f0, f1, f2, meta, noise, ids;
uniform vec2 u_card, u_g0, u_gsize, u_origin, u_cell;
uniform float u_ppm, u_height;
uniform int u_levels, u_np, u_nm;
uniform vec4 u_piece[${MAX_PIECES}];   // centre x, y, shift x, y (mm)
uniform vec3 u_turn[${MAX_PIECES}];    // turn (rad), lift 0..1, level
uniform vec4 u_mallow[4];   // x, y, angle, how deep it sits
uniform vec4 u_drop;        // x, y, height, radius
uniform vec2 u_tilt;
uniform vec3 u_bead[${MAX_BEADS}]; // drops thrown clear of the puddle: x, y, radius
uniform int u_nb;
const vec2 L2 = vec2(-0.57,-0.82);
const vec3 L = vec3(-0.40,-0.57,0.72);
const vec3 COCOA = vec3(0.40,0.235,0.135);

float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return textureLod(noise,(i+f+0.5)/256.0,0.0).r; }
float fbm(vec2 p){ return 0.55*vn(p)+0.3*vn(p*2.13+7.1)+0.15*vn(p*4.71+3.3); }
vec2 U(vec2 m){ return (m-u_g0)/u_gsize; }
vec3 C(int l, vec2 m){ vec4 c = textureLod(cards, vec3(m/u_card, float(l)), 0.0); return c.rgb/max(c.a, 0.02); }
bool inCard(vec2 m){ return m.x>=0.0 && m.y>=0.0 && m.x<=u_card.x && m.y<=u_card.y; }
// (a card with a shape: the pictures are see-through beside it)
float A(int l, vec2 m){ return textureLod(cards, vec3(m/u_card, float(l)), 0.0).a; }
float paper(vec2 m){ return inCard(m) ? A(u_levels-1, m) : 0.0; }
// piece slot and stacking level
ivec2 M(vec2 m){ if (!inCard(m)) return ivec2(0); vec4 t = textureLod(ids, m/u_card, 0.0); return ivec2(int(t.r*25.5+0.5), int(t.g*6.375+0.5)); }

// cubic B-spline through four bilinear taps: the outline of a puddle must be round, not made of cells
vec4 smoothTex(sampler2D s, vec2 m){
  vec2 p = U(m)/u_cell - 0.5, i = floor(p), f = p - i;
  vec2 f2_ = f*f, f3 = f2_*f;
  vec2 w0 = (1.0-3.0*f+3.0*f2_-f3)/6.0, w1 = (4.0-6.0*f2_+3.0*f3)/6.0, w3 = f3/6.0, w2 = 1.0-w0-w1-w3;
  vec2 g0 = w0+w1, g1 = w2+w3, h0 = i - 1.0 + w1/g0 + 0.5, h1 = i + 1.0 + w3/g1 + 0.5;
  return g0.y*(g0.x*textureLod(s, vec2(h0.x,h0.y)*u_cell, 0.0) + g1.x*textureLod(s, vec2(h1.x,h0.y)*u_cell, 0.0))
       + g1.y*(g0.x*textureLod(s, vec2(h0.x,h1.y)*u_cell, 0.0) + g1.x*textureLod(s, vec2(h1.x,h1.y)*u_cell, 0.0));
}
float inside(vec2 m){ vec2 u = U(m); return step(0.012,u.x)*step(u.x,0.988)*step(0.012,u.y)*step(u.y,0.988); }
// how much of the neighbourhood stands under liquid: surface tension pulls the outline into round lobes
float cover(vec2 m){ return inside(m)*smoothTex(f2, m).a; }
// the drops lying clear of it: 1 in the middle, 0.5 at their rim
float bead(vec2 m){
  float c = 0.0;
  for (int i=0;i<u_nb;i++) { vec3 b = u_bead[i]; if (b.z <= 0.0) continue; vec2 d = m - b.xy; c = max(c, clamp(1.0 - 0.5*dot(d,d)/(b.z*b.z), 0.0, 1.0)); }
  return c;
}
float H(vec2 m){ return max(cover(m), bead(m)); }
// the height of the liquid's surface: a fat rounded edge, nearly flat inside it
float top(float c){ return sqrt(clamp((c - 0.47)*2.2, 0.0, 1.0)); }
// the cockled sheet: waves a centimetre or so long, running with the grain
float wave(vec2 m){ vec2 q = vec2(m.x*0.12, m.y*0.07) + 1.1*vec2(vn(m*0.06), vn(m*0.06+13.0)); return (vn(q)-0.5) + 0.3*(vn(q*2.1+11.0)-0.5); }
float cockle(vec2 m){ return textureLod(f2, U(m), 0.0).b * wave(m); }

// absorbance of dried cocoa
vec3 stainOf(vec2 m, out float wet){
  vec4 a = smoothTex(f0, m + (vec2(fbm(m*1.1), fbm(m*1.1+31.0))-0.5)*1.3);
  wet = a.g;
  float grain = 0.72 + 0.56*fbm(m*2.6) + 0.5*(fbm(m*0.35+9.0)-0.5);
  float body = a.b*inside(m), rim = a.a*inside(m)*(1.0-0.75*clamp(wet*1.6,0.0,1.0));
  return vec3(0.42,0.72,1.12)*(1.0 - exp(-body*3.2))*0.62*grain + vec3(0.62,1.08,1.62)*rim*(0.8+0.4*vn(m*3.0))*0.95;
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, u_height - gl_FragCoord.y);
  vec2 sm = (px - u_origin)/u_ppm;
  // the tilted card: the far side shrinks, the near side grows
  vec2 mid = u_card*0.5;
  vec2 r = sm - mid;
  float persp = 1.0 + dot(r, u_tilt)*0.0016;
  vec2 m = mid + r*persp*(1.0 + abs(u_tilt)*0.05);
  float tilted = length(u_tilt);
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  vec2 grad = vec2(cockle(m+vec2(1.0,0.0)) - cockle(m-vec2(1.0,0.0)), cockle(m+vec2(0.0,1.0)) - cockle(m-vec2(0.0,1.0)))*0.5;
  // (is there card or a piece here? beside a card with a shape that is known only once the pieces that slid are found)
  bool card = inCard(m), left = false;
  vec2 src = card ? m - grad*1.6 : m;
  int lv = 0;
  float lifted = 0.0, shade = 0.0;
  if (card) {
    ivec2 here = M(src);
    lv = here.y;
    vec2 at = src;
    bool found = false;
    for (int i=u_np-1;i>=0;i--) {
      vec4 pc = u_piece[i]; vec3 t = u_turn[i];
      float ca = cos(t.x), sa = sin(t.x);
      vec2 d = at - pc.xy - pc.zw;
      vec2 q = pc.xy + vec2(ca*d.x + sa*d.y, -sa*d.x + ca*d.y);
      if (M(q).x == i+1) { src = q; lv = int(t.z+0.5); lifted = t.y; found = true; break; }
      // a lifted corner throws its shadow past the piece
      if (t.y > 0.02) {
        float n_ = 0.0;
        for (int s=1;s<=6;s++) { vec2 cq = q + L2*float(s)*0.45*(0.4+t.y); if (M(cq).x == i+1) n_ += 1.0/6.0; }
        shade = max(shade, t.y*n_*smoothstep(6.0, 22.0, length(q - pc.xy)));
      }
    }
    // what a moved piece has left behind shows what was under it
    if (!found && here.x > 0 && here.x <= u_np && length(u_piece[here.x-1].zw) + abs(u_turn[here.x-1].x) > 0.001) { lv = max(here.y - 1, 0); left = true; }
    if (!found && here.x == 0) {
      for (int s=0;s<8;s++) {
        float an = float(s)*0.7854;
        ivec2 near_ = M(src + vec2(cos(an), sin(an))*3.0);
        if (near_.x > 0 && near_.x <= u_np && length(u_piece[near_.x-1].zw) + abs(u_turn[near_.x-1].x)*10.0 > 0.35) { lv = max(near_.y - 1, 0); break; }
      }
    }
    lv = min(lv, u_levels-1);
    int layer = found || lv < here.y ? lv : u_levels-1;
    card = A(layer, src) > 0.5;
    if (card) { col = C(layer, src); alpha = 1.0; }
  }
  // the desk, where the card or a piece lay and is not now (the picture under this one still shows it there)
  vec4 bg = vec4(0);
  if (!card && (tilted > 0.01 || left) && paper(sm) > 0.5) bg = vec4(textureLod(under, sm/u_card, 0.0).rgb, 1.0);
  if (!card && tilted > 0.01) {
    float s = 0.0;
    for (int i=1;i<=4;i++) if (paper(m + L2*float(i)*tilted*1.4) > 0.5) s += 0.25;
    bg = bg.a > 0.0 ? vec4(bg.rgb*(1.0-0.35*s),1.0) : vec4(0,0,0,0.35*s);
  }

  vec2 on = card ? m - grad*1.6 : m;
  float wet; vec3 dried = stainOf(on, wet);
  vec4 F1 = smoothTex(f1, on + (vec2(vn(on*1.7), vn(on*1.7+3.0))-0.5)*0.8);
  vec4 F2 = textureLod(f2, U(on), 0.0);
  if (card && textureLod(ids, src/u_card, 0.0).b > 0.5) { dried *= 0.06; wet = 0.0; F1.rgb *= 0.1; }
  if (card && textureLod(meta, U(on), 0.0).a > 0.5) dried *= 0.3;

  if (card) {
    // wet paper: darker, richer, and a little see-through
    float w = smoothstep(0.02, 0.55, wet);
    if (w > 0.0 && lv > 0) col = mix(col, C(lv-1, src + vec2(0.3,0.3)), 0.13*w);
    float lum = dot(col, vec3(0.3,0.59,0.11));
    col = mix(col, clamp(mix(vec3(lum), col, 1.28), 0.0, 1.0)*vec3(0.80,0.765,0.71), w);
    col *= exp(-dried);
    // dye that bled out of coloured paper and felt tip
    col *= exp(-F1.rgb*2.3*(0.15 + 0.85*smoothstep(0.2,0.65,dot(col, vec3(0.3,0.59,0.11)))));
    // fibres rubbed into little rolls
    if (F2.g > 0.02) {
      float n = fbm(src*vec2(2.2,3.4)), n2 = fbm(src*vec2(2.2,3.4) + L2*0.6);
      float roll = smoothstep(0.52, 0.68, n), shad = smoothstep(0.52,0.68,n2);
      float k = clamp(F2.g*1.6, 0.0, 1.0);
      col = mix(col, col*1.03 + 0.035, roll*k);
      col *= 1.0 + (shad - roll)*0.2*k;
    }
    // the dried sheet stands in waves
    col *= 1.0 + clamp(dot(grad, L2)*1.0, -0.15, 0.15);
    col += max(dot(grad, L2),0.0)*0.04;
    col *= 1.0 - 0.3*shade;
    col *= 1.0 + lifted*0.05;
    // tilt: the raised side catches the light
    col *= 1.0 + dot(r/u_card, u_tilt)*0.05;
  }

  // the liquid
  float h = H(m);
  float depth = max(smoothTex(f0, m).r - 0.05, 0.0)*inside(m);
  if (!card) {
    // on the desk a stain is brown and shines a little at its rim: a plain darkening reads as a shadow
    float a = clamp(dot(dried, vec3(0.3,0.4,0.3))*1.5, 0.0, 0.8);
    col = vec3(0.47,0.27,0.11) + 0.25*vec3(smoothTex(f0,on).a); alpha = a;
  }
  float edge = smoothstep(0.47, 0.52, h);
  if (edge < 1.0) {
    // the puddle's shadow on the paper down-light of it
    float s = smoothstep(0.4, 0.75, H(m + L2*1.1))*(1.0-edge);
    if (card) col *= 1.0 - 0.34*s;
    else alpha = max(alpha, 0.34*s);
  }
  if (edge > 0.0) {
    float e = 0.45;
    float z0 = top(h);
    vec3 n = normalize(vec3(-(top(H(m+vec2(e,0)))-top(H(m-vec2(e,0))))/(2.0*e)*2.4, -(top(H(m+vec2(0,e)))-top(H(m-vec2(0,e))))/(2.0*e)*2.4, 1.0));
    float conc = clamp(F2.r, 0.5, 1.4);
    float deep = depth*(0.6 + 0.4*conc) + 0.55*smoothstep(0.55, 0.95, h) + 0.12*bead(m);
    vec3 below = card ? col : vec3(0.50,0.33,0.18);
    // cocoa with milk hides what it covers; only the very shallow lets a little through
    float milk = 1.0 - exp(-deep*3.4);
    vec3 body = mix(vec3(0.62,0.42,0.27), vec3(0.47,0.285,0.165), smoothstep(0.25, 1.1, deep));
    body = mix(body, vec3(0.30,0.165,0.090), smoothstep(1.1, 3.2, deep));
    // the milk has not mixed evenly
    float swirl = fbm(m*0.11 + 2.6*vec2(vn(m*0.07), vn(m*0.07+9.0)));
    body *= 0.90 + 0.21*swirl;
    vec3 liq = mix(below*vec3(0.80,0.62,0.44), body, milk);
    float slope = 1.0 - n.z;
    vec2 nd = normalize(n.xy + 1e-5);
    float rim = smoothstep(0.03,0.3,slope);
    // matt on top; the thick edge is dark where it turns from the window and lit on the near side
    liq *= 0.93 + 0.14*max(dot(n,L),0.0);
    liq *= 1.0 - 0.55*rim*max(dot(nd, -L2), 0.0);
    liq += vec3(0.24,0.15,0.08)*rim*max(dot(nd, L2), 0.0);
    // the steep very edge is dark: it is what makes the liquid look thick
    liq *= 1.0 - 0.3*smoothstep(0.35, 0.7, slope);
    // the thick edge shines: a bright line just inside it on the side of the window
    liq += vec3(0.55,0.44,0.34)*smoothstep(0.12,0.28,slope)*(1.0-smoothstep(0.34,0.55,slope))*pow(max(dot(nd, L2), 0.0), 2.0)*0.75;
    // the window caught along the rounded edge
    vec3 H3 = normalize(L + vec3(0,0,1));
    liq += vec3(1.0,0.97,0.92)*(pow(max(dot(n,H3),0.0), 30.0)*rim*0.6 + pow(max(dot(n,H3),0.0), 220.0)*rim*1.1);
    liq += vec3(0.05,0.045,0.04)*smoothstep(0.55,0.9,vn(m*0.045+n.xy+3.0))*(1.0-rim);
    // small bubbles, crowded along the edge
    vec2 bm = m*0.75 + 0.7*vec2(vn(m*0.5), vn(m*0.5+7.0));
    vec2 bi = floor(bm);
    float crowd = (1.0 - smoothstep(0.62, 0.95, h))*smoothstep(0.3, 0.62, fbm(m*0.11+40.0))*1.1 + 0.03;
    for (int bx=-1;bx<=1;bx++) for (int by=-1;by<=1;by++) {
      vec2 c = bi + vec2(bx,by);
      if (vn(c*3.1+1.7) > crowd) continue;
      vec2 bf = bm - c - vec2(vn(c*1.37+3.3), vn(c*1.71+9.1));
      float br = 0.10 + 0.40*pow(vn(c*2.3+5.0), 2.0);
      float d = length(bf)/br;
      if (d > 1.0) continue;
      liq = mix(liq, liq*1.18 + 0.05, smoothstep(1.0,0.7,d));
      liq *= 1.0 - 0.3*smoothstep(0.55,0.85,d)*smoothstep(1.05,0.85,d);
      liq += vec3(0.75)*smoothstep(0.34,0.0,length(bf/br + vec2(0.32,0.42)));
    }
    float a = edge*(card ? 1.0 : 0.97);
    col = card ? mix(col, liq, a) : mix(col*alpha, liq, a);
    if (!card) { alpha = mix(alpha, 1.0, a); col /= max(alpha, 1e-3); }
  }

  // the drop that flies
  if (u_drop.w > 0.0) {
    vec2 sh = sm - (u_drop.xy - L2*u_drop.z*0.35);
    float s = smoothstep(u_drop.w*1.3, u_drop.w*0.7, length(sh))*0.35;
    col = mix(col, vec3(0), s*(alpha>0.0?1.0:1.0)); alpha = max(alpha, s);
    vec2 d = (sm - u_drop.xy)/(u_drop.w*(1.0+u_drop.z*0.012));
    if (length(d) < 1.0) {
      vec3 n = vec3(d, sqrt(1.0-dot(d,d)));
      col = COCOA*(0.6+0.6*max(dot(n,L),0.0)) + pow(max(dot(n,normalize(L+vec3(0,0,1))),0.0),40.0)*0.8;
      alpha = 1.0;
    }
  }

  // marshmallows
  for (int i=0;i<u_nm;i++) {
    vec4 mm = u_mallow[i];
    float ca = cos(mm.z), sa = sin(mm.z);
    vec2 d = sm - mm.xy; vec2 q = vec2(ca*d.x+sa*d.y, -sa*d.x+ca*d.y);
    float sd = length(max(abs(q)-vec2(2.4,2.9),0.0)) - 1.9;
    vec2 ds = d + L2*2.6; vec2 qs = vec2(ca*ds.x+sa*ds.y, -sa*ds.x+ca*ds.y);
    float shd = length(max(abs(qs)-vec2(2.4,2.9),0.0)) - 1.9;
    float s = smoothstep(1.4,-1.0,shd)*0.42*smoothstep(-0.1,0.3,sd);
    col = mix(col, vec3(0.05,0.02,0.0), s); alpha = max(alpha, s);
    float cover = smoothstep(0.25,-0.25,sd);
    if (cover > 0.0) {
      vec2 n2 = normalize(d+1e-5);
      float round_ = smoothstep(-2.4, 0.0, sd);
      vec3 w = vec3(0.985,0.955,0.905) * (1.0 + round_*dot(n2,L2)*0.2) - round_*0.07;
      w *= 0.97 + 0.06*vn(q*3.0);
      // it drinks too: brown from the side it floats on
      float soak = smoothstep(0.0, 1.0, mm.w)*smoothstep(-2.6,-0.2,sd + (fbm(q*0.9+float(i)*5.0)-0.5)*2.5);
      w = mix(w, vec3(0.62,0.43,0.27), soak*0.8);
      col = mix(col, w, cover); alpha = max(alpha, cover);
    }
  }

  col = clamp(col, 0.0, 1.0);
  vec4 top = vec4(col*alpha, alpha);
  o = top + bg*(1.0-top.a);
}`;

const UNITS = ['cards', 'under', 'f0', 'f1', 'f2', 'meta', 'noise', 'ids'] as const;

export class SpillView {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly tex: WebGLTexture[] = [];
  private card: Card | null = null;
  private fields: Float32Array[] = [];
  private cockle: Float32Array = new Float32Array(0);
  private wetted: Float32Array = new Float32Array(0);
  private frame = 0;

  constructor() {
    watchGpu(this.canvas);
    const gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    const compile = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    this.prog = gl.createProgram()!;
    const vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    gl.attachShader(this.prog, vs);
    gl.attachShader(this.prog, fs);
    gl.linkProgram(this.prog);
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(this.prog) || 'the spill could not be drawn');
    gl.useProgram(this.prog);
    UNITS.forEach((name, unit) => {
      const t = gl.createTexture()!;
      const kind = unit === 0 ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(kind, t);
      const f = name === 'meta' || name === 'ids' ? gl.NEAREST : gl.LINEAR;
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, p, v);
      gl.uniform1i(gl.getUniformLocation(this.prog, name), unit);
      this.tex.push(t);
    });
    gl.activeTexture(gl.TEXTURE6);
    const random = new Uint8Array(256 * 256);
    for (let i = 0, s = 1; i < random.length; i++) random[i] = (s = (Math.imul(s, 48271) >>> 0) % 2147483647) >>> 8;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, random);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }

  setCard(card: Card): void {
    const gl = this.gl;
    this.card = card;
    const { levels, under } = card;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex[0]);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, levels[0].width, levels[0].height, levels.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    levels.forEach((b, l) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, under);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[5]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, card.w, card.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, card.meta);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[7]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, card.ids);
    const n = card.w * card.h;
    this.fields = [0, 1, 2].map(() => new Float32Array(n * 4));
    this.cockle = new Float32Array(n);
    this.wetted = new Float32Array(n);
    this.frame = 0;
  }

  private fill(sim: Spill): void {
    const card = this.card!;
    const gl = this.gl;
    const { w, h } = card;
    const [a, b, c] = this.fields;
    sim.updateTide();
    // cockling: paper that has been wet, once it dries
    if (this.frame++ % 6 === 0) {
      const raw = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const cap = sim.g.cap[i] || 1;
        raw[i] = sim.wetMax[i] * Math.max(0, 1 - sim.s[i] / cap) * sim.g.onCard[i];
      }
      this.cockle = blur(raw, w, 1, 1, w - 2, h - 2, 5);
    }
    for (let i = 0; i < w * h; i++) this.wetted[i] = Math.min(1, Math.max(0, (sim.h[i] - 0.06) / 0.12));
    const round = blur(this.wetted, w, 1, 1, w - 2, h - 2, Math.max(1, Math.round(1.3 / sim.g.cell)));
    for (let i = 0; i < w * h; i++) {
      const cap = sim.g.cap[i] || 1;
      a[i * 4] = sim.h[i];
      a[i * 4 + 1] = sim.g.onCard[i] ? Math.min(1, sim.s[i] / cap) : 0;
      a[i * 4 + 2] = sim.q[i] + sim.d[i];
      a[i * 4 + 3] = sim.tide[i];
      b[i * 4] = sim.ink[i * 3] + sim.bloom[i * 3];
      b[i * 4 + 1] = sim.ink[i * 3 + 1] + sim.bloom[i * 3 + 1];
      b[i * 4 + 2] = sim.ink[i * 3 + 2] + sim.bloom[i * 3 + 2];
      b[i * 4 + 3] = sim.wetMax[i];
      c[i * 4] = sim.h[i] > 0.06 ? sim.p[i] / sim.h[i] : 1;
      c[i * 4 + 1] = sim.pill[i];
      c[i * 4 + 2] = this.cockle[i] * 3.4;
      c[i * 4 + 3] = round[i];
    }
    [a, b, c].forEach((data, n) => {
      gl.activeTexture(gl.TEXTURE2 + n);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[2 + n]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    });
  }

  draw(sim: Spill, o: {
    width: number;
    height: number;
    origin: [number, number];
    ppm: number;
    card: [number, number];
    tilt: [number, number];
    /** per card piece: shift mm, turn rad, lift */
    moved: ReadonlyArray<{ dx: number; dy: number; rot: number; lift: number }>;
    mallows: ReadonlyArray<{ x: number; y: number; a: number; deep: number }>;
    drop: [number, number, number, number];
    beads: ReadonlyArray<{ x: number; y: number; r: number }>;
    changed: boolean;
  }): void {
    const card = this.card;
    if (!card) return;
    const gl = this.gl;
    if (this.canvas.width !== o.width || this.canvas.height !== o.height) {
      this.canvas.width = o.width;
      this.canvas.height = o.height;
    }
    if (o.changed) this.fill(sim);
    const at = (name: string) => gl.getUniformLocation(this.prog, name);
    const gr = card.ground;
    gl.uniform2f(at('u_card'), ...o.card);
    gl.uniform2f(at('u_g0'), gr.x0, gr.y0);
    gl.uniform2f(at('u_gsize'), gr.w * gr.cell, gr.h * gr.cell);
    gl.uniform2f(at('u_cell'), 1 / gr.w, 1 / gr.h);
    gl.uniform2f(at('u_origin'), ...o.origin);
    gl.uniform1f(at('u_ppm'), o.ppm);
    gl.uniform1f(at('u_height'), o.height);
    gl.uniform1i(at('u_levels'), card.levels.length);
    gl.uniform2f(at('u_tilt'), ...o.tilt);
    const pc = new Float32Array(MAX_PIECES * 4), tn = new Float32Array(MAX_PIECES * 3);
    card.pieces.forEach((p, i) => {
      const m = o.moved[i] ?? { dx: 0, dy: 0, rot: 0, lift: 0 };
      pc.set([p.cx, p.cy, m.dx, m.dy], i * 4);
      tn.set([m.rot, m.lift, p.level], i * 3);
    });
    gl.uniform4fv(at('u_piece[0]'), pc);
    gl.uniform3fv(at('u_turn[0]'), tn);
    gl.uniform1i(at('u_np'), card.pieces.length);
    const mm = new Float32Array(16);
    o.mallows.slice(0, 4).forEach((m, i) => mm.set([m.x, m.y, m.a, m.deep], i * 4));
    gl.uniform4fv(at('u_mallow[0]'), mm);
    gl.uniform1i(at('u_nm'), Math.min(4, o.mallows.length));
    gl.uniform4f(at('u_drop'), ...o.drop);
    const bb = new Float32Array(MAX_BEADS * 3);
    o.beads.slice(0, MAX_BEADS).forEach((b, i) => bb.set([b.x, b.y, b.r], i * 3));
    gl.uniform3fv(at('u_bead[0]'), bb);
    gl.uniform1i(at('u_nb'), Math.min(MAX_BEADS, o.beads.length));
    gl.viewport(0, 0, o.width, o.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    releaseGpu(this.gl.canvas);
  }
}
