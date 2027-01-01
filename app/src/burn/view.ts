/**
 * The card while it burns, drawn live over the viewport: the app's own pictures of the card (one per stacking level,
 * so that a hole shows what really is underneath) and the fire's fields. The picture the card keeps afterwards is made
 * by the builder and the renderer from the same ramp (burn/look.ts).
 */
import { releaseGpu, watchGpu } from '../gpu/loss';
import { RAMP } from './look';
import { RAG_MM, RAG_N, ragShift, ragTile } from './rag';
import { HOLE_F, LEVELS, MAT, type Sim } from './sim';
import { scorchAt, goneAt, type CardGrid } from './grid';
import { joinedGone, joinedScorch, lipMm } from './meet';

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }`;

const tint = RAMP.slice(1)
  .map((b, i) => `t = mix(t, vec3(${b[1]},${b[2]},${b[3]}), clamp((s-${RAMP[i][0]})/${(b[0] - RAMP[i][0]).toFixed(3)}, 0.0, 1.0));`)
  .join('\n  ');

const FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
out vec4 o;
// (arrays by level and textureLod throughout: the driver compiles this in a fraction of the time)
uniform sampler2DArray cards, fields, ash;
uniform sampler2D under, have, g, noise, rag, joins;
uniform vec2 u_card;       // card size, mm
uniform vec2 u_grid;       // size the grid covers, mm
uniform vec2 u_origin;     // canvas px of the card's top left (y down)
uniform float u_ppm;       // canvas px per mm
uniform float u_height;    // canvas height, px
uniform vec3 u_flame;      // mm x, mm y, 0..1 lit
uniform float u_time, u_calm;
uniform int u_levels, u_stays;  // u_stays: a bit for each level that leaves something (remains.ts), which is in ash
const vec2 LIGHT = vec2(-0.57,-0.82);

// value noise from a texture of random numbers (quicker to compile and to run than hashing)
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return textureLod(noise, (i+f+0.5)/256.0, 0.0).r; }
float fbm(vec2 p){ return 0.55*vn(p)+0.3*vn(p*2.13+7.1)+0.15*vn(p*4.71+3.3); }
vec2 U(vec2 m){ return m/u_grid; }
// (burn/rag.ts: the same ragged edge, black and curl as the picture that stays)
// (paper glued on the card burns as one with it, burn/meet.ts: its hole is read where the card's is)
float one(vec2 m, int l){ return l > 0 ? textureLod(joins,U(m),0.0)[l] : 0.0; }
vec4 R(int l, vec2 m){ return textureLod(rag, (m + float(l)*vec2(${ragShift(1).join(',')}))/${(RAG_N * RAG_MM).toFixed(1)}, 0.0); }
vec4 S(int l, vec2 m){ return textureLod(fields, vec3(U(m), float(l)), 0.0); }
vec3 C(int l, vec2 m){ return textureLod(cards, vec3(m/u_card, float(l)), 0.0).rgb; }
// (a card with a shape: the pictures are see-through beside it, and premultiplied)
float A(int l, vec2 m){ return textureLod(cards, vec3(m/u_card, float(l)), 0.0).a; }
float has(int l, vec2 m){ vec4 h = textureLod(have,U(m),0.0); return h[l]; }
bool burnt(int l, vec2 m){ return S(l, m + R(one(m, l) > 0.5 ? 0 : l, m).xy).a > 0.5; }
float curlOf(float d, vec4 r){ return d >= 5.0 ? 0.0 : r.w*(0.5+2.3*r.z)*pow(1.0-smoothstep(-5.0,5.0,d),2.0)*4.0; }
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
  // the highest thing still there: what is above it here has burnt away
  int k = u_levels - 1;
  for (int l=u_levels-1;l>=1;l--) {
    if (has(l,m) > 0.5) { if (burnt(l,m)) k = l-1; else break; }
    else k = l-1;
  }
  int top = 0;
  for (int l=u_levels-1;l>=1;l--) if (has(l,m) > 0.5 && !burnt(l,m)) { top = l; break; }
  bool hole = top == 0 && burnt(0,m);
  vec4 G = textureLod(g,U(m),0.0);
  vec3 col; vec3 emit = vec3(0);
  float light = 1.0, there = 1.0;

  if (hole) {
    there = A(0, m);
    col = textureLod(under, m/u_card, 0.0).rgb;
    float sh = 0.0;
    for (int i=1;i<=5;i++) { vec2 a = m + LIGHT*float(i)*0.45; if (inCard(a) && !burnt(0,a)) sh += 0.2; }
    col *= (1.0 - 0.4*sh)*there;
  } else {
    vec4 st = S(top,m), rg = R(top,m), rc = R(0,m);
    // (its teeth are the edge's alone: farther in they would be dots of black in the brown)
    float d = max(0.0, S(top, m + rg.xy*(1.0-smoothstep(0.4, 1.6, S(top, m).g))).g);
    vec2 gr = vec2(S(top,m+vec2(0.8,0)).g - S(top,m-vec2(0.8,0)).g, S(top,m+vec2(0,0.8)).g - S(top,m-vec2(0,0.8)).g);
    float glen = length(gr); gr = glen > 0.05 ? gr/glen : vec2(0);
    vec2 sm = m;
    there = A(max(k, top), m);
    col = C(max(k, top), sm);
    // wax and ink soften and run down
    if (G.g > 0.05) {
      float run = G.g*(0.6 + 7.0*max(0.0, vn(vec2(m.x*0.7, 2.0))-0.35));
      for (int i=6;i>=1;i--) {
        vec3 w = C(max(k, top), sm - vec2(0.0, run*float(i)/6.0));
        if (max(w.r,max(w.g,w.b)) - min(w.r,min(w.g,w.b)) > 0.3) { col = mix(col, w, 0.8*smoothstep(0.0,0.2,G.g)); break; }
      }
    }
    float n = fbm(m*0.63+17.0);
    vec3 whole = col;
    if (st.b < -0.5) {
      // kitchen foil: temper colours and cockles
      float hot = st.r;
      vec2 p = m*0.6 + fbm(m*0.4)*2.0;
      col *= 1.0 + (fbm(p)-0.5)*0.9*min(1.0,hot*1.4);
      float t = hot + (fbm(m*0.25)-0.5)*0.35, lum = dot(col, vec3(0.333));
      vec3 c = t < 0.35 ? vec3(1.35,1.0,0.55) : t < 0.6 ? vec3(1.05,0.68,1.15) : vec3(0.55,0.95,1.75);
      col = mix(col, lum*c, clamp((t-0.08)*4.0, 0.0, 1.0));
    } else {
      float s = st.r, black = 0.05 + 0.25*n + 2.2*rc.z*rc.z, reach = black + 1.5 + 3.2*rc.z;
      if (one(m, top) > 0.5) { black = 0.1 + 0.4*n; reach = black + 0.3 + rc.z; }
      else s *= 0.8 + 0.3*rc.z;
      if (d < reach) s = max(s, 0.97*pow(1.0 - max(0.0, (d-black)/(reach-black)), 2.2));
      col *= scorch(s);
      col *= 1.0 + 0.9*(fbm(m*2.8+5.0)-0.5)*smoothstep(0.6,0.9,s);
      col *= 1.0 - 0.2*smoothstep(0.3,0.6,s)*clamp((fbm(m*1.3)-0.5)*2.0, 0.0, 1.0);
      float ash = smoothstep(0.52,0.72, fbm(m*0.25+40.0))*fbm(m*1.7+40.0)*(1.0-smoothstep(0.0,0.4,d));
      col = mix(col, vec3(0.35,0.33,0.31), ash*0.7);
    }
    // the bent rim, lit from the upper left (as build/burnPiece.ts has it)
    float lit = st.b < -0.5 ? 0.0 : (curlOf(d, rc) - curlOf(d+0.25, rc))/0.25*dot(gr, LIGHT);
    col = min(col*clamp((1.0 + lit*1.1)/sqrt(1.0 + lit*lit), 0.45, 1.35), st.b < -0.5 ? vec3(1.0) : whole);
    // the curled edge of something above stands off the paper and shades it
    float sh = 0.0;
    for (int i=1;i<=5;i++) {
      vec2 a = m + LIGHT*float(i)*0.3;
      if (top+1 < u_levels && has(top+1,a) > 0.5 && !burnt(top+1,a) && S(top+1,a).g < 2.5) sh += 0.2;
    }
    col *= 1.0 - 0.32*sh;
    // embers: broken beads of orange at the edge and in the char; they breathe slowly
    float ember = max(st.b, 0.0);
    float bead = smoothstep(0.46,0.72, fbm(m*2.1 + vec2(0.0, u_time*0.35*(1.0-u_calm))));
    float line = max(smoothstep(1.4,0.0,d), smoothstep(0.2,0.6,ember));
    float ev = clamp(ember*1.6,0.0,1.0)*line*bead;
    emit = mix(vec3(1.0,0.22,0.02), vec3(1.0,0.75,0.3), smoothstep(0.55,1.0,ev))*ev*1.3;
  }

  // a ball that drew together or the wires of a stem lie there still, where the rest of it has burnt away
  for (int l=u_levels-1;l>=1;l--) {
    bool own = has(l,m) > 0.5;
    if (own && !burnt(l,m)) break;
    if (((u_stays >> l) & 1) == 0) continue;
    vec4 a = textureLod(ash, vec3(m/u_card, float(l)), 0.0);
    // (a wire may have bent out of where the stem lay: seen as soon as that burns beside it)
    if (a.a < 0.004 || (!own && S(l,m).g > 3.5)) continue;
    float glow = clamp(S(l,m).b*1.6, 0.0, 1.0)*smoothstep(0.46,0.72, fbm(m*2.1 + vec2(0.0, u_time*0.35*(1.0-u_calm))));
    col = a.rgb + col*(1.0-a.a); there = a.a + there*(1.0-a.a);
    emit = emit*(1.0-a.a) + a.a*glow*vec3(1.1,0.35,0.06);
    break;
  }

  // (the flame's warm light on card and desk alike is the overlay's: burn/overlay.ts)
  col = min(col + emit*there, vec3(there));
  o = vec4(col, there);
}`;

const UNITS = ['cards', 'fields', 'under', 'have', 'g', 'joins', 'rag', 'ash', 'noise'] as const;

export class LiveView {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly textures: WebGLTexture[] = [];
  private fields: Float32Array[] = [];
  private dist = new Float32Array(0);
  private lip = new Float32Array(0);
  private grid: CardGrid | null = null;
  private levels = 1;
  private stays = 0;
  /** Holes per level when their distance field was last made. */
  private holes: number[] = [];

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
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(this.prog) || 'the fire could not be drawn');
    gl.useProgram(this.prog);
    UNITS.forEach((name, unit) => {
      const t = gl.createTexture()!;
      const kind = unit < 2 || name === 'ash' ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(kind, t);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, p, v);
      gl.uniform1i(gl.getUniformLocation(this.prog, name), unit);
      this.textures.push(t);
      if (name !== 'rag') return;
      gl.texImage2D(kind, 0, gl.RGBA16F, RAG_N, RAG_N, 0, gl.RGBA, gl.FLOAT, ragTile());
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(kind, p, gl.REPEAT);
    });
    // (the last unit bound above: 256 x 256 random numbers, repeating)
    const random = new Uint8Array(256 * 256);
    for (let i = 0, s = 1; i < random.length; i++) random[i] = (s = (Math.imul(s, 48271) >>> 0) % 2147483647) >>> 8;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, random);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }

  private upload(unit: number, w: number, h: number, data: Float32Array | Uint8Array): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
    if (data instanceof Float32Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  /** @param levels pictures of the card up to each stacking level (card first); `under`: what lies under the card; `stays`: by level, what is there still when
   *  all of that has burnt (remains.ts). */
  setCard(grid: CardGrid, levels: ImageBitmap[], under: ImageBitmap, stays: readonly (ImageBitmap | null)[] = []): void {
    const gl = this.gl;
    const { sim } = grid;
    this.grid = grid;
    this.holes = [];
    this.levels = levels.length;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textures[0]);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, levels[0].width, levels[0].height, levels.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    levels.forEach((b, l) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b));
    this.stays = stays.reduce((bits, b, l) => (b && l < levels.length ? bits | (1 << l) : bits), 0);
    const ash = UNITS.indexOf('ash'), some = !!this.stays;
    gl.activeTexture(gl.TEXTURE0 + ash);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textures[ash]);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, some ? levels[0].width : 1, some ? levels[0].height : 1, some ? levels.length : 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    stays.forEach((b, l) => b && l < levels.length && gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b));
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[2]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, under);
    const n = sim.w * sim.h;
    const have = new Uint8Array(n * 4);
    for (let l = 0; l < LEVELS; l++) for (let i = 0; i < n; i++) have[i * 4 + l] = sim.mat[l][i] ? 255 : 0;
    this.upload(3, sim.w, sim.h, have);
    const joins = new Uint8Array(n * 4);
    for (let l = 1; l < LEVELS; l++) for (let i = 0; i < n; i++) joins[i * 4 + l] = grid.joined[l][i] ? 255 : 0;
    this.upload(5, sim.w, sim.h, joins);
    // (how far the upper sheet stands back from the card's hole, cell by cell)
    this.lip = Float32Array.from({ length: n }, (_, i) => lipMm(((i % sim.w) + 0.5) * grid.cellMm, (Math.floor(i / sim.w) + 0.5) * grid.cellMm, grid.skill, grid.seed));
    this.fields = [0, 1, 2, 3, 4].map(() => new Float32Array(n * 4));
    this.dist = new Float32Array(n);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textures[1]);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA16F, sim.w, sim.h, LEVELS, 0, gl.RGBA, gl.FLOAT, null);
  }

  private fill(sim: Sim): void {
    const grid = this.grid!;
    const n = sim.w * sim.h;
    for (let l = 0; l < this.levels; l++) {
      // (the distance to the nearest hole only changes when a hole does: it is the costly part)
      let n2 = 0;
      for (let i = 0; i < n; i++) if (sim.mat[l][i] && sim.f[l][i] < HOLE_F) n2 += 1 + i;
      const d = this.fields[l];
      if (n2 !== this.holes[l]) {
        this.holes[l] = n2;
        sim.holeDistance(l, this.dist);
        for (let i = 0; i < n; i++) d[i * 4 + 1] = this.dist[i];
      }
      // (level 0 is filled first: what is joined to the card reads how far the card's holes are)
      const card = this.fields[0];
      for (let i = 0; i < n; i++) {
        d[i * 4] = scorchAt(grid, l, i);
        d[i * 4 + 2] = sim.mat[l][i] === MAT.foil ? -1 : sim.ember[l][i];
        d[i * 4 + 3] = goneAt(sim, l, i);
        if (l > 0 && grid.joined[l][i]) {
          const far = card[i * 4 + 1], lip = this.lip[i];
          d[i * 4] = joinedScorch(sim.scorch(0, i), d[i * 4], far - lip);
          d[i * 4 + 1] = Math.max(0, far - lip);
          d[i * 4 + 3] = Math.max(grid.before[l][i] <= 0 ? 1 : 0, joinedGone(far, lip));
        }
      }
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textures[1]);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, sim.w, sim.h, 1, gl.RGBA, gl.FLOAT, d);
    }
    const g = this.fields[4];
    for (let i = 0; i < n; i++) {
      g[i * 4] = sim.Tmax[i];
      g[i * 4 + 1] = sim.melt[i];
    }
    this.upload(4, sim.w, sim.h, g);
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
    /** The fire's fields have moved since the last frame. */
    changed: boolean;
  }): void {
    const grid = this.grid;
    if (!grid) return;
    const gl = this.gl;
    if (this.canvas.width !== o.width || this.canvas.height !== o.height) {
      this.canvas.width = o.width;
      this.canvas.height = o.height;
    }
    if (o.changed || !this.holes.length) this.fill(grid.sim);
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
    gl.uniform1i(at('u_stays'), this.stays);
    gl.viewport(0, 0, o.width, o.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    releaseGpu(this.gl.canvas);
  }
}
