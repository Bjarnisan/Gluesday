/**
 * The card while it burns, drawn live over the viewport: the app's own pictures of the card (one per stacking level,
 * so that a hole shows what really is underneath) and the fire's fields. The picture the card keeps afterwards is made
 * by the builder and the renderer from the same ramp (burn/look.ts).
 */
import { RAMP } from './look';
import { LEVELS, MAT, type Sim } from './sim';
import { scorchAt, goneAt, type CardGrid } from './grid';

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }`;

const tint = RAMP.slice(1)
  .map((b, i) => `t = mix(t, vec3(${b[1]},${b[2]},${b[3]}), clamp((s-${RAMP[i][0]})/${(b[0] - RAMP[i][0]).toFixed(3)}, 0.0, 1.0));`)
  .join('\n  ');

const FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D c0,c1,c2,c3,under,s0,s1,s2,s3,have,g;
uniform vec2 u_card;       // card size, mm
uniform vec2 u_grid;       // size the grid covers, mm
uniform vec2 u_origin;     // canvas px of the card's top left (y down)
uniform float u_ppm;       // canvas px per mm
uniform float u_height;    // canvas height, px
uniform vec3 u_flame;      // mm x, mm y, 0..1 lit
uniform float u_time, u_calm;
uniform int u_levels;
const vec2 LIGHT = vec2(-0.57,-0.82);

float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return 0.55*vn(p)+0.3*vn(p*2.13+7.1)+0.15*vn(p*4.71+3.3); }
vec2 U(vec2 m){ return m/u_grid; }
vec2 warp(vec2 m){ return m + (vec2(fbm(m*0.9), fbm(m*0.9+31.0))-0.5)*1.5 + (vec2(vn(m*3.1), vn(m*3.1+9.0))-0.5)*0.4; }
vec4 S(int l, vec2 m){ return l==0 ? texture(s0,U(m)) : l==1 ? texture(s1,U(m)) : l==2 ? texture(s2,U(m)) : texture(s3,U(m)); }
vec3 C(int l, vec2 m){ vec2 u = m/u_card; return l==0 ? texture(c0,u).rgb : l==1 ? texture(c1,u).rgb : l==2 ? texture(c2,u).rgb : texture(c3,u).rgb; }
float has(int l, vec2 m){ vec4 h = texture(have,U(m)); return l==0 ? h.r : l==1 ? h.g : l==2 ? h.b : h.a; }
bool burnt(int l, vec2 q){ return S(l,q).a + (fbm(q*1.7+float(l)*13.0)-0.5)*0.5 > 0.55; }
bool inCard(vec2 m){ return m.x>=0.0 && m.y>=0.0 && m.x<=u_card.x && m.y<=u_card.y; }

vec3 scorch(float s){
  vec3 t = vec3(1.0);
  ${tint}
  return t;
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, u_height - gl_FragCoord.y);
  vec2 m = (px - u_origin)/u_ppm;
  if (!inCard(m)) { o = vec4(0); return; }
  vec2 q = warp(m);
  // the highest thing still there: what is above it here has burnt away
  int k = u_levels - 1;
  for (int l=u_levels-1;l>=1;l--) {
    if (has(l,m) > 0.5) { if (burnt(l,q)) k = l-1; else break; }
    else k = l-1;
  }
  int top = 0;
  for (int l=u_levels-1;l>=1;l--) if (has(l,m) > 0.5 && !burnt(l,q)) { top = l; break; }
  bool hole = top == 0 && burnt(0,q);
  vec4 G = texture(g,U(m));
  vec3 col; vec3 emit = vec3(0);
  float light = 1.0;

  if (hole) {
    col = texture(under, m/u_card).rgb;
    float sh = 0.0;
    for (int i=1;i<=5;i++) { vec2 a = m + LIGHT*float(i)*0.45; if (inCard(a) && !burnt(0,warp(a))) sh += 0.2; }
    col *= 1.0 - 0.55*sh;
  } else {
    vec4 st = S(top,q);
    float d = st.g + (fbm(m*1.3)-0.5)*1.1;
    vec2 gr = vec2(S(top,q+vec2(0.8,0)).g - S(top,q-vec2(0.8,0)).g, S(top,q+vec2(0,0.8)).g - S(top,q-vec2(0,0.8)).g);
    float glen = length(gr); gr = glen > 0.05 ? gr/glen : vec2(0);
    float curl = pow(1.0-smoothstep(0.0, 2.6, d), 2.0);
    vec2 sm = m + gr*curl*0.9;                 // the rim rolls up: its print goes with it
    col = C(max(k, top), sm);
    // wax and ink soften and run down
    if (G.g > 0.05) {
      float run = G.g*(0.6 + 7.0*max(0.0, vn(vec2(m.x*0.7, 2.0))-0.35));
      for (int i=6;i>=1;i--) {
        vec3 w = C(max(k, top), sm - vec2(0.0, run*float(i)/6.0));
        if (max(w.r,max(w.g,w.b)) - min(w.r,min(w.g,w.b)) > 0.3) { col = mix(col, w, 0.8*smoothstep(0.0,0.2,G.g)); break; }
      }
    }
    float n = fbm(m*0.63+17.0), n2 = fbm(m*0.21+5.0);
    if (st.b < -0.5) {
      // kitchen foil: temper colours and cockles
      float hot = st.r;
      vec2 p = m*0.6 + fbm(m*0.4)*2.0;
      col *= 1.0 + (fbm(p)-0.5)*0.9*min(1.0,hot*1.4);
      float t = hot + (fbm(m*0.25)-0.5)*0.35, lum = dot(col, vec3(0.333));
      vec3 c = t < 0.35 ? vec3(1.35,1.0,0.55) : t < 0.6 ? vec3(1.05,0.68,1.15) : vec3(0.55,0.95,1.75);
      col = mix(col, lum*c, clamp((t-0.08)*4.0, 0.0, 1.0));
    } else {
      float s = st.r*(0.72+0.56*n2);
      if (d < 30.0) s = max(s, (1.0 - smoothstep(0.4, 2.2+3.2*n, d))*0.86);
      if (d < 0.55+0.55*n) s = 1.0;
      col *= scorch(s);
      col *= 1.0 - 0.2*smoothstep(0.3,0.6,s)*clamp((fbm(m*1.3)-0.5)*2.0, 0.0, 1.0);
      float ash = smoothstep(0.6,0.8, fbm(m*2.0+40.0))*step(0.9,s)*(1.0-smoothstep(0.4,1.4,d));
      col = mix(col, vec3(0.35,0.33,0.31), ash*0.7);
    }
    // curled rim, lit from the upper left
    float lit = dot(gr, LIGHT);
    col *= 1.0 + curl*lit*0.6;
    col += curl*max(lit,0.0)*0.07 + (1.0-smoothstep(0.0,0.5,d))*max(lit,0.0)*0.2;
    // the curled edge of something above stands off the paper and shades it
    float sh = 0.0;
    for (int i=1;i<=5;i++) {
      vec2 a = m + LIGHT*float(i)*0.3, aq = warp(a);
      for (int l=top+1;l<u_levels;l++) if (has(l,a) > 0.5 && !burnt(l,aq) && S(l,aq).g < 2.5) { sh += 0.2; break; }
    }
    col *= 1.0 - 0.32*sh;
    // embers: broken beads of orange at the edge and in the char; they breathe slowly
    float ember = max(st.b, 0.0);
    float bead = smoothstep(0.46,0.72, fbm(m*2.1 + vec2(0.0, u_time*0.35*(1.0-u_calm))));
    float line = max(smoothstep(1.4,0.0,d), smoothstep(0.2,0.6,ember));
    float ev = clamp(ember*1.6,0.0,1.0)*line*bead;
    emit = mix(vec3(1.0,0.22,0.02), vec3(1.0,0.75,0.3), smoothstep(0.55,1.0,ev))*ev*1.3;
  }

  // the room goes a little darker while the match burns, so the flame reads on white paper
  vec2 d2 = m - u_flame.xy;
  float pool = u_flame.z / (1.0 + dot(d2,d2)/700.0);
  vec3 lightc = vec3(1.0 - 0.3*u_flame.z) + vec3(0.42,0.2,0.02)*pool;
  col = min(col*lightc + emit, vec3(1.0));
  o = vec4(col, 1.0);
}`;

export class LiveView {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly textures: WebGLTexture[] = [];
  private fields: Float32Array[] = [];
  private dist = new Float32Array(0);
  private grid: CardGrid | null = null;
  private levels = 1;

  constructor() {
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
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(this.prog) || 'the fire could not be drawn');
    gl.useProgram(this.prog);
    ['c0', 'c1', 'c2', 'c3', 'under', 's0', 's1', 's2', 's3', 'have', 'g'].forEach((name, unit) => {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      gl.uniform1i(gl.getUniformLocation(this.prog, name), unit);
      this.textures.push(t);
    });
  }

  private upload(unit: number, w: number, h: number, data: Float32Array | Uint8Array): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
    if (data instanceof Float32Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  /** @param levels pictures of the card up to each stacking level (card first); `under`: what lies under the card. */
  setCard(grid: CardGrid, levels: ImageBitmap[], under: ImageBitmap): void {
    const gl = this.gl;
    const { sim } = grid;
    this.grid = grid;
    this.levels = levels.length;
    for (let i = 0; i < 5; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i === 4 ? under : levels[Math.min(i, levels.length - 1)]);
    }
    const n = sim.w * sim.h;
    const have = new Uint8Array(n * 4);
    for (let l = 0; l < LEVELS; l++) for (let i = 0; i < n; i++) have[i * 4 + l] = sim.mat[l][i] ? 255 : 0;
    this.upload(9, sim.w, sim.h, have);
    this.fields = [0, 1, 2, 3, 4].map(() => new Float32Array(n * 4));
    this.dist = new Float32Array(n);
    for (let l = 0; l < LEVELS; l++) this.upload(5 + l, sim.w, sim.h, this.fields[l]);
  }

  private fill(sim: Sim): void {
    const grid = this.grid!;
    const n = sim.w * sim.h;
    for (let l = 0; l < this.levels; l++) {
      sim.holeDistance(l, this.dist);
      const d = this.fields[l];
      for (let i = 0; i < n; i++) {
        d[i * 4] = scorchAt(grid, l, i);
        d[i * 4 + 1] = this.dist[i];
        d[i * 4 + 2] = sim.mat[l][i] === MAT.foil ? -1 : sim.ember[l][i];
        d[i * 4 + 3] = goneAt(sim, l, i);
      }
      this.upload(5 + l, sim.w, sim.h, d);
    }
    const g = this.fields[4];
    for (let i = 0; i < n; i++) {
      g[i * 4] = sim.Tmax[i];
      g[i * 4 + 1] = sim.melt[i];
    }
    this.upload(10, sim.w, sim.h, g);
  }

  draw(o: {
    width: number;
    height: number;
    /** canvas px of the card's top left and canvas px per mm. */
    origin: [number, number];
    ppm: number;
    card: [number, number];
    flame: [number, number, number];
    time: number;
    calm: boolean;
  }): void {
    const grid = this.grid;
    if (!grid) return;
    const gl = this.gl;
    if (this.canvas.width !== o.width || this.canvas.height !== o.height) {
      this.canvas.width = o.width;
      this.canvas.height = o.height;
    }
    this.fill(grid.sim);
    const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(this.prog, name);
    gl.uniform2f(at('u_card'), ...o.card);
    gl.uniform2f(at('u_grid'), grid.sim.w * grid.cellMm, grid.sim.h * grid.cellMm);
    gl.uniform2f(at('u_origin'), ...o.origin);
    gl.uniform1f(at('u_ppm'), o.ppm);
    gl.uniform1f(at('u_height'), o.height);
    gl.uniform3f(at('u_flame'), ...o.flame);
    gl.uniform1f(at('u_time'), o.time);
    gl.uniform1f(at('u_calm'), o.calm ? 1 : 0);
    gl.uniform1i(at('u_levels'), this.levels);
    gl.viewport(0, 0, o.width, o.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
