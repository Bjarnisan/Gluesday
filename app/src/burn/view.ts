/** Draws the card in its burnt state: the app's renders + the simulation's fields, lit by the room and the flame. */
import type { CardRenders } from './scene';
import { GLUE, MM_H, MM_W, OUT_H, OUT_W, TAPE } from './scene';
import { CELL, type Sim } from './sim';

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }`;

const FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D c0,c1,c2,cov,s0,s1,s2,g,glow;
uniform vec3 flame;      // mm x, mm y, strength
uniform float time, tapeShrink, glueSoft, room, flare, ss;
uniform vec3 view;       // centre mm, zoom
const vec2 MM = vec2(${MM_W.toFixed(1)}, ${MM_H.toFixed(1)});
const vec2 TAPE = vec2(${TAPE.x.toFixed(1)}, ${TAPE.y.toFixed(1)});
const float TROT = ${TAPE.rot.toFixed(3)}, TLEN = ${TAPE.len.toFixed(1)}, TWID = ${TAPE.wid.toFixed(1)};
const vec2 GLUE = vec2(${GLUE.x.toFixed(1)}, ${GLUE.y.toFixed(1)});
const vec2 LIGHT = vec2(-0.57,-0.82);

float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return 0.55*vn(p)+0.3*vn(p*2.13+7.1)+0.15*vn(p*4.71+3.3); }
vec2 U(vec2 m){ return m/MM; }
vec2 warp(vec2 m){ return m + (vec2(fbm(m*0.9), fbm(m*0.9+31.0))-0.5)*1.5 + (vec2(vn(m*3.1), vn(m*3.1+9.0))-0.5)*0.45; }
vec4 S(int l, vec2 m){ return l==0 ? texture(s0,U(m)) : l==1 ? texture(s1,U(m)) : texture(s2,U(m)); }
vec3 C(int l, vec2 m){ return l==0 ? texture(c0,U(m)).rgb : l==1 ? texture(c1,U(m)).rgb : texture(c2,U(m)).rgb; }
bool burnt(int l, vec2 q){ return S(l,q).r + (fbm(q*1.7+float(l)*13.0)-0.5)*0.5 > 1.55; }

// tape shrinks along its length and puckers: where does this spot of tape come from?
vec2 tapeSrc(vec2 m){
  vec2 ax = vec2(cos(TROT), sin(TROT)), ay = vec2(-ax.y, ax.x), d = m - TAPE;
  float u = dot(d,ax), v = dot(d,ay);
  if (abs(u) > TLEN*0.9 || abs(v) > TWID*1.2) return m;
  float nu = u*(1.0+0.55*tapeShrink), nv = v*(1.0+0.18*tapeShrink) + sin(u*1.3)*0.9*tapeShrink;
  return TAPE + ax*nu + ay*nv;
}
float coverAt(int l, vec2 m){
  if (l==2) { vec2 s = tapeSrc(m); return texture(cov,U(s)).b; }
  vec4 c = texture(cov,U(m)); return l==0 ? c.r : c.g;
}
// bites out of the card's free edge, as deep as the edge got hot
float bite(vec2 m){
  vec2 e = min(m - vec2(20.0,8.0), vec2(172.0,112.0) - m);
  float de = min(e.x, e.y) + (vn(m*2.3)-0.5)*0.35;
  float hot = smoothstep(0.3,0.75,texture(g,U(m)).r);
  return hot*(0.25 + 4.2*pow(fbm(m*0.19+11.0),3.0) + 0.5*fbm(m*0.9)) - de;
}
int top(vec2 m, vec2 q){
  if (bite(m) > 0.0) return -1;
  for (int l=2;l>=0;l--) if (coverAt(l,m) > 0.5 && !burnt(l,q)) return l;
  return -1;
}
int topCheap(vec2 m){
  vec4 c = texture(cov,U(m));
  if (bite(m) > 0.0) return -1;
  if (c.g > 0.5 && S(1,m).r < 1.55) return 1;
  if (c.r > 0.5 && S(0,m).r < 1.55) return 0;
  return -1;
}

vec3 wood(vec2 m){
  float plank = floor((m.y+7.0)/37.0);
  vec2 p = vec2(m.x + plank*53.0, m.y);
  float grain = fbm(vec2(p.x*0.045, p.y*0.75 + fbm(p*0.05)*5.0));
  vec3 c = mix(vec3(0.17,0.095,0.052), vec3(0.36,0.22,0.12), grain);
  c *= 0.9 + 0.2*h21(vec2(plank,3.0));
  c *= 0.93 + 0.14*vn(p*vec2(0.6,4.0));
  float gap = abs(fract((m.y+7.0)/37.0+0.5)-0.5)*37.0;
  return c * (0.55 + 0.45*smoothstep(0.0,0.7,gap));
}

vec3 scorch(vec3 col, float s){
  vec3 t = vec3(1.0);
  t = mix(t, vec3(0.97,0.88,0.66), smoothstep(0.02,0.24,s));
  t = mix(t, vec3(0.84,0.60,0.32), smoothstep(0.22,0.44,s));
  t = mix(t, vec3(0.52,0.28,0.12), smoothstep(0.42,0.64,s));
  t = mix(t, vec3(0.23,0.11,0.06), smoothstep(0.62,0.82,s));
  vec3 r = col*t;
  return mix(r, vec3(0.055,0.040,0.034), smoothstep(0.74,0.97,s));
}

void main(){
  vec2 px = vec2(gl_FragCoord.x/ss, ${OUT_H.toFixed(1)} - gl_FragCoord.y/ss);   // ss 2 for clean edges in films
  vec2 m = px/vec2(${OUT_W.toFixed(1)}, ${OUT_H.toFixed(1)})*MM;
  m = view.xy + (m - view.xy)/view.z;
  vec2 q = warp(m);
  vec4 G = texture(g,U(m));      // heat max, stain, melt, heat now
  int k = top(m,q);
  vec3 col; vec3 emit = vec3(0);
  float fk = 0.0;

  if (k < 0) {
    col = wood(m);
    // shadow of what is left of the card
    float sh = 0.0;
    for (int i=1;i<=5;i++) { vec2 a = m + LIGHT*float(i)*0.55; if (topCheap(warp(a)) >= 0) sh += 0.2; }
    col *= 1.0 - 0.5*sh;
    // crumbs of ash that stayed lying where paper used to be
    if (coverAt(0,m) > 0.5) {
      float d0 = 9.0;
      for (int i=0;i<8;i++) { float a=float(i)*0.785; if (!burnt(0,q+vec2(cos(a),sin(a))*2.0)) d0 = 1.0; }
      float fl = smoothstep(0.66,0.74, fbm(m*1.15+4.0) + (d0<2.0?0.08:-0.04));
      vec3 ash = mix(vec3(0.07,0.065,0.06), vec3(0.42,0.40,0.38), smoothstep(0.45,0.8,vn(m*3.3)));
      // none hang on beyond the card's own outline
      vec2 ee = min(m - vec2(20.0,8.0), vec2(172.0,112.0) - m);
      col = mix(col, ash, fl*0.92*smoothstep(0.5, 3.5, min(ee.x,ee.y) + (vn(m*0.7)-0.5)*3.0));
    }
    col *= mix(vec3(1.0), vec3(0.7,0.63,0.52), G.g*0.5);
  } else {
    vec4 st = S(k,q);
    float d = st.g;
    // direction away from the nearest hole
    vec2 gr = vec2(S(k,q+vec2(0.7,0)).g - S(k,q-vec2(0.7,0)).g, S(k,q+vec2(0,0.7)).g - S(k,q-vec2(0,0.7)).g);
    float glen = length(gr); gr = glen > 0.05 ? gr/glen : vec2(0);
    float nd = d + (fbm(m*1.3)-0.5)*1.1;
    float bi = -bite(m);                      // mm to the bitten edge
    if (texture(g,U(m)).r > 0.3 && bi < nd) { nd = bi; vec2 ee = vec2(0.5,0.0); gr = normalize(vec2(bite(m-ee.xy)-bite(m+ee.xy), bite(m-ee.yx)-bite(m+ee.yx)) + 1e-4); d = min(d, bi); }
    float curl = pow(1.0-smoothstep(0.0, 2.6, nd), 2.0);
    vec2 sm = m + gr*curl*0.9;                 // the rim rolls up: its print goes with it

    // is anything above this level missing here? then this is what was underneath
    bool under = false;
    for (int l=k+1;l<3;l++) if (coverAt(l,m) > 0.5) under = true;
    bool orig = !under && k < 2;
    if (k==2) { sm = tapeSrc(m); col = C(2,sm); }
    else {
      col = orig ? C(2,sm) : C(k,sm);
      if (orig && texture(cov,U(sm)).b > 0.02) col = C(k,sm);
    }

    // wax crayon softens and runs down the card
    float melt = G.b;
    if (k==0 && melt > 0.02) {
      float colx = m.x*1.15;
      float run = melt*15.0*pow(vn(vec2(colx, 2.0)),2.5) + melt*1.5;
      for (int i=12;i>=1;i--) {
        float t = float(i)/12.0;
        vec2 a = sm - vec2((vn(vec2(m.y*0.3, colx))-0.5)*0.8, run*t);
        vec3 w = C(0,a);
        float chroma = max(w.r,max(w.g,w.b)) - min(w.r,min(w.g,w.b));
        if (chroma > 0.24 && texture(cov,U(a)).g < 0.5) {
          col = mix(col, w*1.02, 0.93*smoothstep(0.0,0.1,melt));
          float gloss = smoothstep(0.55,0.9, fbm(m*vec2(2.2,0.9)+8.0));
          col += gloss*0.28*smoothstep(0.05,0.4,melt);
          break;
        }
      }
    }

    // kitchen foil: does not burn, takes temper colours and cockles
    bool foil = k==1 && texture(cov,U(m)).a > 0.5;
    if (foil) {
      float hot = smoothstep(0.16,0.75,G.r);
      vec2 p = m*0.55 + fbm(m*0.4)*2.0;
      float e = 0.12;
      float a = abs(fbm(p)-0.5), ax = abs(fbm(p+vec2(e,0))-0.5), ay = abs(fbm(p+vec2(0,e))-0.5);
      vec3 n = normalize(vec3(-(ax-a)*hot*5.0, -(ay-a)*hot*5.0, 1.0));
      float li = dot(n, normalize(vec3(LIGHT,0.9)))/dot(vec3(0,0,1), normalize(vec3(LIGHT,0.9)));
      col *= mix(1.0, clamp(li,0.72,1.3), hot);
      float ht = hot + (fbm(m*0.25)-0.5)*0.35;
      float lum = dot(col, vec3(0.33));
      vec3 tint = mix(col, lum*vec3(1.35,1.0,0.55), smoothstep(0.1,0.35,ht));
      tint = mix(tint, lum*vec3(1.05,0.68,1.15), smoothstep(0.38,0.58,ht));
      tint = mix(tint, lum*vec3(0.55,0.95,1.75), smoothstep(0.6,0.82,ht));
      col = tint;
      col += pow(max(n.x*LIGHT.x+n.y*LIGHT.y,0.0),2.0)*0.5*hot;
    } else {
      // browning and char
      float n = fbm(m*0.55+17.0);
      float heated = smoothstep(0.2,0.5,G.r);
      float sB = st.r*0.72;
      float sT = smoothstep(0.17,0.62,G.r + (n-0.5)*0.35)*(0.22+0.42*fbm(m*0.21+5.0)+0.1*fbm(m*1.4));
      float sD = d < 30.0 ? (1.0 - smoothstep(0.1, 2.2+3.4*n, nd))*(0.86+0.14*heated) : 0.0;
      if (k==0 && texture(cov,U(m)).g > 0.5) { sT *= 0.55; sB *= 0.6; }   // the card stayed cleaner under the piece
      float s = max(max(sB,sT), sD);
      if (nd < 0.55+0.5*n) s = 1.0;
      col = scorch(col, s*(k==2?0.7:1.0));
      // fibre speckle inside the brown
      col *= 1.0 - 0.28*smoothstep(0.25,0.6,s)*smoothstep(0.55,0.8,vn(m*4.2));
      // char: grey ash bloom and crazing
      float black = smoothstep(0.85,1.0,s);
      float ashy = smoothstep(0.62,0.82, fbm(m*2.4+40.0))*smoothstep(1.6,0.2,nd);
      col = mix(col, vec3(0.34,0.32,0.30), ashy*black*0.75);
      col += black*(vn(m*5.0)-0.5)*0.05;
    }

    // curled rim, lit from the upper left
    float lit = dot(gr, LIGHT);
    col *= 1.0 + curl*lit*0.55;
    col += curl*max(lit,0.0)*0.09*(0.5+vn(m*3.0));
    col += (1.0-smoothstep(0.0,0.45,nd))*max(lit,0.0)*0.16;

    // shadow of the layer above: its curled edge stands off the paper
    float sh = 0.0;
    for (int i=1;i<=7;i++) {
      vec2 a = m + LIGHT*float(i)*0.28;
      vec2 aq = warp(a);
      int t = topCheap(aq);
      if (t > k && S(t,aq).g < 2.5) sh += 0.143;
    }
    col *= 1.0 - 0.34*sh;

    // embers: broken beads of orange in the char
    float e = st.b * smoothstep(1.0,1.35,st.r);
    float bead = smoothstep(0.46,0.7, fbm(m*2.1 + vec2(0.0, time*0.7)) + 0.12*sin(time*9.0+h21(floor(m*1.4))*40.0));
    float line = max(smoothstep(1.2,0.0,nd)*step(0.05,st.b), e);
    float ev = clamp(st.b*1.6,0.0,1.0)*line*bead;
    emit = mix(vec3(1.0,0.22,0.02), vec3(1.0,0.78,0.32), smoothstep(0.55,1.0,ev*bead))*ev*1.7;
    col *= mix(vec3(1.0), vec3(0.66,0.56,0.42), G.g*(1.0-smoothstep(0.5,0.9,st.r))*(k==2?0.5:1.0));
    fk = float(k);
  }

  // the dab of hot glue: softens, spreads and sags
  {
    float s = glueSoft;
    vec2 c = GLUE + vec2(0.0, 2.6*s);
    vec2 d = (m - c)/vec2(4.0*(1.0+0.35*s), 3.4*(1.0+0.7*s));
    d *= 1.0 + (fbm(m*0.45+3.0)-0.5)*(0.3+0.2*s);
    float below = max(d.y,0.0);
    d.x *= 1.0 + 0.9*s*below*below;
    d.y /= 1.0 + s*0.9*smoothstep(0.0,0.8,below);
    float r = length(d);
    if (k >= 0 && r < 1.0) {
      float hz = sqrt(1.0-r*r)*(1.0-0.55*s);
      vec3 n = normalize(vec3(d*(1.0-0.45*s), hz+0.25));
      int l = min(k,1);
      vec3 through = C(l, m - n.xy*1.4)*vec3(1.02,0.99,0.91);
      if (k==1 || k==2) through = C(k==2?2:1, m - n.xy*1.4)*vec3(1.02,0.99,0.91);
      through = mix(through, col, 0.3);
      through *= 0.93 + 0.2*dot(n.xy, -LIGHT);
      through *= 1.0 - 0.36*smoothstep(0.7,1.0,r);
      vec3 hv = normalize(normalize(vec3(LIGHT,1.0))+vec3(0,0,1));
      through += pow(max(dot(n,hv),0.0),60.0)*0.75 + pow(max(dot(n,hv),0.0),8.0)*0.1;
      col = mix(col, through, smoothstep(1.0,0.9,r));
    } else if (k >= 0) {
      col *= 1.0 - 0.2*smoothstep(1.3,1.0,length(d + vec2(-0.12,-0.18)));
    }
  }

  // light: a dim room and the flame held above the card
  vec3 albedo = col;
  float d2 = dot(m-flame.xy, m-flame.xy);
  float fl = flame.z/(1.0 + d2/900.0);
  vec3 lightc = vec3(room)*vec3(0.98,0.99,1.02) + vec3(1.0,0.62,0.30)*fl*(0.9+0.1*vn(vec2(time*13.0,1.0)));
  col = col*lightc;
  float gw = texture(glow,U(m)).r;
  col += vec3(1.0,0.38,0.07)*gw*(albedo*0.9+0.10)*min(flare,2.0);
  col += emit*flare;
  vec2 vg = m/MM - 0.5;
  col *= 1.0 - 0.35*dot(vg,vg)*(1.0-room*0.6);
  col = mix(col, 1.0 - exp(-col*1.0)*0.36, step(0.83,col));
  col += (h21(px+fract(time))-0.5)*0.012;
  o = vec4(col,1);
}`;

export class BurnView {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly fields: WebGLTexture[];
  private readonly data: Float32Array[];
  private readonly glowData: Float32Array;
  private readonly tmp: Float32Array;
  private readonly dist: Float32Array;

  private readonly sw: number;
  private readonly sh: number;

  private readonly ss: number;

  constructor(r: CardRenders, sw: number, sh: number, ss: number) {
    this.ss = ss;
    this.sw = sw;
    this.sh = sh;
    this.canvas.width = OUT_W * ss;
    this.canvas.height = OUT_H * ss;
    const gl = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false })!;
    this.gl = gl;
    const sh_ = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    this.prog = gl.createProgram()!;
    gl.attachShader(this.prog, sh_(gl.VERTEX_SHADER, VS));
    gl.attachShader(this.prog, sh_(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(this.prog);
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.prog) ?? 'link');
    gl.useProgram(this.prog);
    const tex = (unit: number, name: string): WebGLTexture => {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.uniform1i(gl.getUniformLocation(this.prog, name), unit);
      return t;
    };
    r.color.forEach((b, i) => {
      tex(i, `c${i}`);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
    });
    tex(3, 'cov');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, OUT_W, OUT_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, r.cover);
    this.fields = ['s0', 's1', 's2', 'g', 'glow'].map((n, i) => tex(4 + i, n));
    this.data = [0, 1, 2, 3].map(() => new Float32Array(sw * sh * 4));
    this.glowData = new Float32Array(sw * sh * 4);
    this.tmp = new Float32Array(sw * sh);
    this.dist = new Float32Array(sw * sh);
  }

  private upload(i: number, d: Float32Array): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + 4 + i);
    gl.bindTexture(gl.TEXTURE_2D, this.fields[i]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, this.sw, this.sh, 0, gl.RGBA, gl.FLOAT, d);
  }

  private blurGlow(sim: Sim): void {
    const { sw: w, sh: h, tmp, glowData } = this;
    const src = new Float32Array(w * h);
    for (let l = 0; l < 3; l++) for (let i = 0; i < w * h; i++) src[i] = Math.min(1, src[i] + (sim.gone(l, i) ? 0 : sim.ember[l][i]));
    const R = Math.round(3.5 / CELL);
    const pass = (a: Float32Array, b: Float32Array, step: number, n: number, m: number, stride: number): void => {
      for (let j = 0; j < m; j++) {
        let acc = 0;
        const base = j * stride;
        for (let i = -R; i < n; i++) {
          if (i + R < n) acc += a[base + (i + R) * step];
          if (i - R - 1 >= 0) acc -= a[base + (i - R - 1) * step];
          if (i >= 0) b[base + i * step] = acc / (2 * R + 1);
        }
      }
    };
    for (let it = 0; it < 2; it++) {
      pass(src, tmp, 1, w, h, w);
      pass(tmp, src, w, h, w, 1);
    }
    for (let i = 0; i < w * h; i++) glowData[i * 4] = Math.min(1, src[i] * 3.2);
  }

  draw(sim: Sim, u: { flame: [number, number, number]; time: number; tapeShrink: number; glueSoft: number; room: number; flare: number; view: [number, number, number] }): void {
    const gl = this.gl;
    for (let l = 0; l < 3; l++) {
      sim.holeDistance(l, this.dist);
      const d = this.data[l];
      for (let i = 0; i < this.sw * this.sh; i++) {
        d[i * 4] = sim.mat[l][i] ? sim.c[l][i] + (1 - sim.f[l][i]) : 0;
        d[i * 4 + 1] = this.dist[i];
        d[i * 4 + 2] = sim.ember[l][i];
      }
      this.upload(l, d);
    }
    const g = this.data[3];
    for (let i = 0; i < this.sw * this.sh; i++) {
      g[i * 4] = sim.Tmax[i];
      g[i * 4 + 1] = sim.stain[i];
      g[i * 4 + 2] = sim.melt[i];
      g[i * 4 + 3] = sim.T[i];
    }
    this.upload(3, g);
    this.blurGlow(sim);
    this.upload(4, this.glowData);
    const loc = (n: string): WebGLUniformLocation | null => gl.getUniformLocation(this.prog, n);
    gl.uniform3f(loc('flame'), ...u.flame);
    gl.uniform1f(loc('time'), u.time);
    gl.uniform1f(loc('tapeShrink'), u.tapeShrink);
    gl.uniform1f(loc('glueSoft'), u.glueSoft);
    gl.uniform1f(loc('room'), u.room);
    gl.uniform1f(loc('flare'), u.flare);
    gl.uniform3f(loc('view'), ...u.view);
    gl.uniform1f(loc('ss'), this.ss);
    gl.viewport(0, 0, OUT_W * this.ss, OUT_H * this.ss);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
