/**
 * Standalone glue & tape debug page (gluedebug.html). OWNER: glue agent.
 *
 * Has its own tiny compositor (background paper, fake pieces with exact SDF fields, drop shadows,
 * height buffer) so the glue/tape passes can be developed and checked visually independently of
 * the real renderer. Same call order and blend contract as render/contracts.ts.
 *
 *   /gluedebug.html?scene=types&scale=0.5&bg=construction&bgc=%23c8302c
 *   scenes: types | tape | brush | close (one glue type big: &glue=pva&mess=0.8)
 */
import { GLKit, mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type Mat3, type RenderTarget } from '../render/glkit';
import { createGluePass } from '../glue/gluePass';
import { buildGlueMap } from '../glue/glueMap';
import { signedDistance } from '../glue/sdf';
import { COPY_FS, COPY_VS, GLUE_VS, TAPE_VS, glueFS, tapeFS } from '../glue/shaders';
import { createGlueLayer, createProject, createTapeLayer } from '../model/factory';
import { getPaperType } from '../model/papers';
import { getStyle } from '../model/styles';
import { computeLight } from '../render/light';
import type { BuiltPiece } from '../build/types';
import type { GlueLayer, GlueTypeId, PaperTypeId, PieceLook, Project, TapeKind, TapeLayer } from '../model/types';
import type { PassContext, PieceGpu, RenderLayer } from '../render/contracts';
import { Rng } from '../util/random';

declare global {
  interface Window {
    __harnessDone?: boolean;
    __harnessError?: string;
  }
}

type Pt = [number, number];

interface PieceCell {
  kind: 'piece';
  label?: string;
  x: number; // mm centre
  y: number;
  shape: Pt[]; // mm, centred
  color: string;
  stripes?: string;
  rot: number;
  look: PieceLook;
  elevMm: number;
  seed: number;
}
interface TapeCell {
  kind: 'tape';
  label?: string;
  x: number;
  y: number;
  tape: TapeKind;
  lengthMm: number;
  widthMm: number;
  color: string;
  pattern: number;
  rot: number;
  seed: number;
}
interface GlueCell {
  kind: 'glue';
  label?: string;
  glue: GlueTypeId;
  strokes: { points: Pt[]; widthMm: number }[]; // mm, absolute
  seed: number;
}
type Cell = PieceCell | TapeCell | GlueCell;

interface Scene {
  wMm: number;
  hMm: number;
  cells: Cell[];
}

const params = new URLSearchParams(location.search);
const logEl = document.getElementById('log')!;
const log = (s: string) => {
  logEl.textContent += s + '\n';
  console.log(s);
};

// ---------------------------------------------------------------------------
// shapes (mm, centred), with slight hand-cut wobble
// ---------------------------------------------------------------------------
function wobble(pts: Pt[], amt: number, seed: number): Pt[] {
  const r = new Rng(seed);
  return pts.map(([x, y]) => [x + r.gauss() * amt, y + r.gauss() * amt]);
}
function rectShape(w: number, h: number, seed: number): Pt[] {
  const out: Pt[] = [];
  const n = 10;
  for (let i = 0; i < n; i++) out.push([-w / 2 + (w * i) / n, -h / 2]);
  for (let i = 0; i < n; i++) out.push([w / 2, -h / 2 + (h * i) / n]);
  for (let i = 0; i < n; i++) out.push([w / 2 - (w * i) / n, h / 2]);
  for (let i = 0; i < n; i++) out.push([-w / 2, h / 2 - (h * i) / n]);
  return wobble(out, 0.08, seed);
}
function starShape(r: number, seed: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    out.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  return wobble(out, 0.1, seed);
}
function circleShape(r: number, seed: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return wobble(out, 0.12, seed);
}
function treeShape(s: number, seed: number): Pt[] {
  const pts: Pt[] = [[0, -s]];
  const tiers = 3;
  for (let i = 1; i <= tiers; i++) {
    const y = -s + (1.6 * s * i) / tiers;
    const half = s * (0.3 + 0.22 * i);
    pts.push([half, y]);
    if (i < tiers) pts.push([half * 0.45, y]);
  }
  pts.push([s * 0.15, 0.6 * s], [s * 0.15, 0.9 * s], [-s * 0.15, 0.9 * s], [-s * 0.15, 0.6 * s]);
  for (let i = tiers; i >= 1; i--) {
    const y = -s + (1.6 * s * i) / tiers;
    const half = s * (0.3 + 0.22 * i);
    if (i < tiers) pts.push([-half * 0.45, y]);
    pts.push([-half, y]);
  }
  return wobble(pts, 0.1, seed);
}

function look(glue: GlueTypeId, mess: number, amount = 0.7, paper: PaperTypeId = 'cardstock', lift = 0.2): PieceLook {
  return {
    cut: { tool: 'scissors', skill: 0.6, marginMm: 0, marginFill: 'paper', fillHoles: true, roughness: 0.2, seed: 1 },
    paper: { type: paper, tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0.1 },
    glue: { type: glue, amount, mess, lift },
  };
}

const PIECE_COLORS = ['#c8302c', '#1f6b3a', '#2a4d8f', '#e8b23a', '#f4efe2', '#7a1c22'];

// ---------------------------------------------------------------------------
// scenes
// ---------------------------------------------------------------------------
const GLUES: GlueTypeId[] = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads', 'tape-corners'];

function sceneTypes(): Scene {
  const messes = [0, 0.35, 0.7, 1];
  const only = params.get('glue') as GlueTypeId | null;
  const glues = only ? [only] : GLUES;
  const cs = 46;
  const cells: Cell[] = [];
  glues.forEach((g, r) => {
    messes.forEach((m, c) => {
      const seed = 1000 + r * 17 + c * 3;
      const shapeKind = (r + c) % 3;
      const shape = shapeKind === 0 ? rectShape(24, 19, seed) : shapeKind === 1 ? starShape(14, seed) : circleShape(11, seed);
      cells.push({
        kind: 'piece',
        label: `${g} mess ${m}`,
        x: cs * c + cs / 2,
        y: cs * r + cs / 2,
        shape,
        color: PIECE_COLORS[(r + c) % PIECE_COLORS.length],
        stripes: (r + c) % 2 ? '#ffffff' : undefined,
        rot: ((c - 1.5) * 0.08),
        look: look(g, m, parseFloat(params.get('amount') ?? '0.7')),
        elevMm: g === 'foam-pads' ? 2 : g === 'hot-glue' ? 0.8 : 0,
        seed,
      });
    });
  });
  return { wMm: cs * messes.length, hMm: cs * glues.length, cells };
}

function sceneClose(): Scene {
  const g = (params.get('glue') ?? 'pva') as GlueTypeId;
  const m = parseFloat(params.get('mess') ?? '0.8');
  const a = parseFloat(params.get('amount') ?? '0.7');
  const seed = parseInt(params.get('seed') ?? '7', 10);
  const shape = params.get('shape') ?? 'rect';
  const s = shape === 'star' ? starShape(24, seed) : shape === 'circle' ? circleShape(20, seed) : shape === 'tree' ? treeShape(24, seed) : rectShape(44, 34, seed);
  return {
    wMm: 80,
    hMm: 70,
    cells: [{ kind: 'piece', label: `${g} mess ${m} amount ${a}`, x: 40, y: 35, shape: s, color: params.get('pc') ?? '#c8302c', stripes: '#f4efe2', rot: 0.06, look: look(g, m, a, (params.get('paper') as PaperTypeId) ?? 'cardstock'), elevMm: g === 'foam-pads' ? 2 : g === 'hot-glue' ? 0.8 : 0, seed }],
  };
}

function sceneTape(): Scene {
  const kinds: TapeKind[] = ['clear', 'masking', 'washi', 'duct', 'electrical'];
  const colors: Record<TapeKind, string[]> = {
    clear: ['#f4f1e6'],
    masking: ['#e6d9b3'],
    washi: ['#f2b8c0', '#b9dcc8', '#f3dc8a', '#a9c4ea'],
    duct: ['#a7abb0', '#c0392b'],
    electrical: ['#1c1c1e', '#c0392b', '#2a5fbf'],
    glitter: ['#57b6cc', '#d9b25a', '#c4518f'],
  };
  const cells: Cell[] = [];
  const cw = 70, ch = 46;
  kinds.forEach((k, r) => {
    for (let c = 0; c < 3; c++) {
      const cx = cw * c + cw / 2, cy = ch * r + ch / 2;
      const seed = 200 + r * 11 + c * 5;
      // a piece under the tape (tape crosses its edge), raised for the right column
      cells.push({ kind: 'piece', x: cx - 6, y: cy + 2, shape: rectShape(30, 22, seed), color: PIECE_COLORS[(r + c) % PIECE_COLORS.length], stripes: '#ffffff', rot: -0.05 + c * 0.04, look: look('none', 0), elevMm: c === 2 ? 1.5 : 0, seed });
      cells.push({
        kind: 'tape',
        label: `${k} ${c}`,
        x: cx + 8,
        y: cy - 4,
        tape: k,
        lengthMm: 46,
        widthMm: k === 'washi' ? 15 : k === 'electrical' ? 19 : k === 'duct' ? 24 : 19,
        color: colors[k][c % colors[k].length],
        pattern: c + r,
        rot: -0.35 + c * 0.3,
        seed,
      });
    }
  });
  return { wMm: cw * 3, hMm: ch * kinds.length, cells };
}

function sceneBrush(): Scene {
  const glues: GlueTypeId[] = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads'];
  const cells: Cell[] = [];
  const cw = 120, ch = 30;
  glues.forEach((g, r) => {
    const y = ch * r + ch / 2;
    const pts: Pt[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push([12 + t * 96, y + Math.sin(t * 6) * 5]);
    }
    cells.push({ kind: 'glue', label: g, glue: g, strokes: [{ points: pts, widthMm: g === 'glue-stick' ? 16 : g === 'spray' ? 12 : g === 'foam-pads' ? 8 : 4 }], seed: 50 + r });
  });
  return { wMm: cw, hMm: ch * glues.length, cells };
}

// ---------------------------------------------------------------------------
// mini compositor shaders
// ---------------------------------------------------------------------------
const H = `#version 300 es
precision highp float;
`;
const NOISE = `
float hh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(hh(i),hh(i+vec2(1,0)),u.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(7.1,3.3); a*=0.5; } return s/0.9375; }
vec3 toLin(vec3 c){ return pow(max(c,vec3(0)),vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(max(c,vec3(0)),vec3(1.0/2.2)); }
`;
const BG_VS = `${H}
layout(location=0) in vec2 a_unit;
uniform vec2 u_canvas;
out vec2 v_c;
void main(){ v_c = a_unit * u_canvas; gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
const BG_FS = `${H}
in vec2 v_c;
uniform vec3 u_col; uniform float u_pxPerMm; uniform float u_fib;
layout(location=0) out vec4 o; layout(location=1) out vec4 oh;
${NOISE}
void main(){
  vec2 p = v_c / u_pxPerMm;
  float f = fbm(p * 2.2) - 0.5;
  float m = fbm(p * 0.08 + 3.0) - 0.5;
  float fibre = smoothstep(0.6, 0.8, vn(vec2(p.x * 0.6 + vn(p*0.3)*2.0, p.y * 6.0))) * 0.5 + smoothstep(0.6, 0.8, vn(vec2(p.x * 6.0, p.y * 0.6 + vn(p*0.3)*2.0))) * 0.5;
  vec3 c = toLin(u_col) * (1.0 + f * 0.06 * u_fib + m * 0.05 + fibre * 0.05 * u_fib);
  o = vec4(toSrgb(c), 1.0);
  oh = vec4(0.0, 1.0, 1.0, 1.0);
}`;
const PIECE_VS = `${H}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view; uniform mat3 u_piece; uniform vec2 u_size; uniform float u_grow;
out vec2 v_tex;
void main(){
  vec2 t = mix(vec2(-u_grow), u_size + u_grow, a_unit);
  v_tex = t;
  vec3 c = u_piece * vec3(t, 1.0);
  gl_Position = vec4((u_view * vec3(c.xy, 1.0)).xy, 0.0, 1.0);
}`;
const SHADOW_FS = `${H}
in vec2 v_tex;
uniform sampler2D u_fields; uniform vec2 u_size; uniform vec2 u_off; uniform float u_blur; uniform float u_str;
out vec4 o;
float sdAt(vec2 t){ return texture(u_fields, t / u_size).r; }
void main(){
  float s = 0.0;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) {
    float d = sdAt(v_tex + u_off + vec2(float(i), float(j)) * u_blur * 0.6);
    s += clamp(d / max(u_blur, 1.0) + 0.5, 0.0, 1.0);
  }
  s /= 9.0;
  float contact = clamp(sdAt(v_tex) / 3.0 + 0.8, 0.0, 1.0) * 0.25;
  o = vec4(0.0, 0.0, 0.0, clamp(s * u_str + contact * u_str, 0.0, 0.85));
}`;
const PAPER_FS = `${H}
in vec2 v_tex;
uniform sampler2D u_albedo; uniform sampler2D u_fields; uniform vec2 u_size; uniform float u_scale; uniform float u_pxPerMm; uniform float u_height;
uniform vec3 u_L;
layout(location=0) out vec4 o; layout(location=1) out vec4 oh;
${NOISE}
void main(){
  vec2 uv = v_tex / u_size;
  float sd = texture(u_fields, uv).r;
  float cov = clamp(sd * u_scale + 0.5, 0.0, 1.0);
  if (cov <= 0.0) discard;
  vec3 a = toLin(texture(u_albedo, uv).rgb);
  vec2 p = v_tex / u_pxPerMm;
  a *= 1.0 + (fbm(p * 3.0) - 0.5) * 0.06;
  // white core at the cut + slight bevel shading
  float emm = sd / u_pxPerMm;
  float core = 1.0 - smoothstep(0.04, 0.16, emm);
  a = mix(a, vec3(0.92), core * 0.55);
  vec2 g = vec2(texture(u_fields, uv + vec2(1.0/u_size.x, 0)).r - texture(u_fields, uv - vec2(1.0/u_size.x, 0)).r,
                texture(u_fields, uv + vec2(0, 1.0/u_size.y)).r - texture(u_fields, uv - vec2(0, 1.0/u_size.y)).r);
  float bevel = (1.0 - smoothstep(0.0, 0.12, emm)) * dot(normalize(g + 1e-5), -u_L.xy) * 0.12;
  a *= 1.0 - bevel;
  o = vec4(toSrgb(a) * cov, cov);
  oh = vec4(u_height * cov, cov, cov, cov);
}`;

// ---------------------------------------------------------------------------
// piece building
// ---------------------------------------------------------------------------
interface Built {
  cell: PieceCell;
  piece: BuiltPiece;
  layerM: Mat3;
  gpu: PieceGpu;
  heightMm: number;
}

function buildPiece(cell: PieceCell, ppm: number): { piece: BuiltPiece; ms: number } {
  const pts: Pt[] = cell.shape.map(([x, y]) => [x * ppm, y * ppm]);
  const pad = Math.ceil(14 * ppm);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const ox = Math.floor(minX) - pad, oy = Math.floor(minY) - pad;
  const w = Math.ceil(maxX) - ox + pad, h = Math.ceil(maxY) - oy + pad;
  const cv = new OffscreenCanvas(w, h);
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x - ox, y - oy) : g.moveTo(x - ox, y - oy)));
  g.closePath();
  g.fill();
  const cov = g.getImageData(0, 0, w, h).data;
  const inside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inside[i] = cov[i * 4 + 3] > 127 ? 1 : 0;
  const { sd } = signedDistance(inside, w, h);
  const fields = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    // refine with coverage near the edge
    const c = cov[i * 4 + 3] / 255;
    const d = Math.abs(sd[i]) < 1.5 ? c - 0.5 : sd[i];
    fields[i * 4] = Math.max(-pad, Math.min(pad, d));
  }
  // albedo
  g.clearRect(0, 0, w, h);
  g.fillStyle = cell.color;
  g.fillRect(0, 0, w, h);
  if (cell.stripes) {
    g.fillStyle = cell.stripes;
    for (let x = -h; x < w; x += 2.2 * ppm * 2) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 2.2 * ppm, 0);
      g.lineTo(x + 2.2 * ppm + h, h);
      g.lineTo(x + h, h);
      g.fill();
    }
  }
  const alb = g.getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) alb.data[i * 4 + 3] = inside[i] ? 255 : 0;
  const paper = getPaperType(cell.look.paper.type);
  const t0 = performance.now();
  const glue = buildGlueMap({ cut: { rings: [pts], slits: [], creases: [], flaps: [] }, rectX: ox, rectY: oy, width: w, height: h, look: cell.look, paper, pxPerMm: ppm, seed: cell.seed });
  const ms = performance.now() - t0;
  return {
    ms,
    piece: {
      key: 'main',
      x: ox,
      y: oy,
      width: w,
      height: h,
      pad,
      albedo: { width: w, height: h, data: alb.data },
      fields,
      glue,
      look: cell.look,
      paper,
      elevationMm: 0,
      rings: [pts],
      seed: cell.seed,
      version: `dbg:${cell.seed}:${w}x${h}:${cell.look.glue.type}:${cell.look.glue.mess}`,
    },
  };
}

// ---------------------------------------------------------------------------
async function main() {
  const sceneName = params.get('scene') ?? 'types';
  const scene = sceneName === 'tape' ? sceneTape() : sceneName === 'brush' ? sceneBrush() : sceneName === 'close' ? sceneClose() : sceneTypes();
  const scale = parseFloat(params.get('scale') ?? '0.5');
  const dpi = 300;
  const ppm = dpi / 25.4;
  const styleId = params.get('style') ?? 'kindergarten';
  const project: Project = createProject({ styleId });
  const cw = Math.round(scene.wMm * ppm), ch = Math.round(scene.hMm * ppm);
  project.canvas = { widthPx: cw, heightPx: ch, dpi, presetId: 'custom' };
  const bgType = (params.get('bg') ?? 'construction') as PaperTypeId;
  project.background = { ...project.background, paper: { ...project.background.paper, type: bgType }, color: params.get('bgc') ?? (bgType === 'construction' ? '#2f6d3f' : getPaperType(bgType).baseColor) };
  if (params.get('az')) project.lighting.azimuthDeg = parseFloat(params.get('az')!);
  if (params.get('el')) project.lighting.elevationDeg = parseFloat(params.get('el')!);
  if (params.get('soft')) project.lighting.softness = parseFloat(params.get('soft')!);
  const W = Math.max(1, Math.round(cw * scale)), Hh = Math.max(1, Math.round(ch * scale));

  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: true })!;
  const kit = new GLKit(gl);
  const glue = createGluePass(kit);
  const colorFmt = params.get('f16') === '1' && kit.colorBufferFloat ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  const acc: RenderTarget = kit.target(W, Hh, [colorFmt, { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }]);
  const view: Mat3 = mat3Mul(mat3Translate(-1, -1), mat3Scale(2 / cw, 2 / ch));
  const light = computeLight(project);
  const style = getStyle(styleId);
  const ctx: PassContext = {
    gl,
    kit,
    target: acc,
    view,
    scale,
    pxPerMm: ppm,
    light,
    heightTex: acc.textures[1],
    targetSize: [W, Hh],
    style,
    project,
    noiseTex: kit.texture({ width: 1, height: 1, data: new Uint8Array([128, 128, 128, 128]) }),
  };

  // ---- build pieces
  const built: Built[] = [];
  let glueMs = 0;
  for (const c of scene.cells) {
    if (c.kind !== 'piece') continue;
    const { piece, ms } = buildPiece(c, ppm);
    glueMs += ms;
    const layerM = mat3Mul(mat3Translate(c.x * ppm, c.y * ppm), mat3Rotate(c.rot));
    const gpu: PieceGpu = {
      albedo: kit.texture({ width: piece.width, height: piece.height, data: new Uint8Array(piece.albedo.data.buffer) }),
      fields: kit.floatTexture(piece.width, piece.height, piece.fields),
      glue: piece.glue ? kit.texture({ width: piece.width, height: piece.height, data: new Uint8Array(piece.glue.buffer) }) : null,
      matrix: mat3Mul(layerM, mat3Translate(piece.x, piece.y)),
      width: piece.width,
      height: piece.height,
    };
    built.push({ cell: c, piece, layerM, gpu, heightMm: c.elevMm + piece.paper.thicknessMm });
  }
  log(`glue maps: ${built.length} pieces in ${glueMs.toFixed(0)} ms`);

  if (params.get('ctime')) {
    const progs: [string, string, string][] = [['glue-copy', COPY_VS, COPY_FS]];
    for (let t = 1; t <= 7; t++) progs.push([`glue-surface-${t}`, GLUE_VS, glueFS(t)]);
    for (let k = 0; k <= 4; k++) progs.push([`glue-tape-${k}`, TAPE_VS, tapeFS(k)]);
    for (const [n, vs, fs] of progs) {
      const tc = performance.now();
      kit.program(n, vs, fs);
      log(`compile ${n}: ${(performance.now() - tc).toFixed(0)} ms`);
    }
  }
  // ---- composite
  const t0 = performance.now();
  acc.bindDrawBuffers([true, true]);
  gl.disable(gl.BLEND);
  const bgP = kit.program('dbg-bg', BG_VS, BG_FS);
  bgP.use().f('u_canvas', cw, ch).f('u_col', ...hex(project.background.color)).f('u_pxPerMm', ppm).f('u_fib', getPaperType(bgType).fiberStrength + 0.3);
  kit.drawQuad();
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const shP = kit.program('dbg-shadow', PIECE_VS, SHADOW_FS);
  const paP = kit.program('dbg-paper', PIECE_VS, PAPER_FS);
  const L = light.dir;
  const layerFor = (layer: RenderLayer['layer'], m: Mat3): RenderLayer => ({ layer, built: null, baseHeightMm: 0, elevationMm: 0, layerMatrix: m });
  const dummyLayer = createTapeLayer(project, 0, 0);
  for (const b of built) {
    const rl = layerFor({ ...dummyLayer, opacity: 1 }, b.layerM);
    acc.bindDrawBuffers([true, false]);
    if (!params.get('nounder')) glue.drawGlueUnderlay(ctx, b.piece, b.gpu, rl);
    // shadow (multiply)
    gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    const hgt = b.heightMm + 0.15;
    const offMm = hgt / Math.max(0.15, L[2]);
    // offset towards the light in texel space (inverse of the layer rotation)
    const c = Math.cos(-b.cell.rot), s = Math.sin(-b.cell.rot);
    const lx = L[0] * offMm * ppm, ly = L[1] * offMm * ppm;
    shP.use().mat3('u_view', view).mat3('u_piece', b.gpu.matrix).f('u_size', b.piece.width, b.piece.height).f('u_grow', 0).tex('u_fields', b.gpu.fields)
      .f('u_off', c * lx - s * ly, s * lx + c * ly).f('u_blur', (0.4 + hgt * 0.8) * ppm).f('u_str', 0.35);
    kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    acc.bindDrawBuffers([true, true]);
    paP.use().mat3('u_view', view).mat3('u_piece', b.gpu.matrix).f('u_size', b.piece.width, b.piece.height).f('u_grow', 0).tex('u_albedo', b.gpu.albedo).tex('u_fields', b.gpu.fields)
      .f('u_scale', scale).f('u_pxPerMm', ppm).f('u_height', b.heightMm).f('u_L', L[0], L[1], L[2]);
    kit.drawQuad();
    acc.bindDrawBuffers([true, false]);
    if (!params.get('noover')) glue.drawPieceOverlay(ctx, b.piece, b.gpu, rl);
  }
  for (const c of scene.cells) {
    if (c.kind === 'tape') {
      const tl: TapeLayer = { ...createTapeLayer(project, c.x * ppm, c.y * ppm, c.rot), tape: c.tape, lengthMm: c.lengthMm, widthMm: c.widthMm, color: c.color, pattern: c.pattern, seed: c.seed };
      const m = mat3Mul(mat3Translate(c.x * ppm, c.y * ppm), mat3Rotate(c.rot));
      glue.drawTapeLayer(ctx, tl, layerFor(tl, m));
    } else if (c.kind === 'glue') {
      const gl0: GlueLayer = { ...createGlueLayer(project), glue: c.glue, seed: c.seed, strokes: c.strokes.map((s) => ({ widthMm: s.widthMm, points: s.points.map(([x, y]) => [x * ppm, y * ppm] as Pt) })) };
      glue.drawGlueLayer(ctx, gl0, layerFor(gl0, mat3Translate(0, 0)));
    }
  }
  // check the blend contract
  const blendOk = gl.isEnabled(gl.BLEND) && gl.getParameter(gl.BLEND_SRC_RGB) === gl.ONE && gl.getParameter(gl.BLEND_DST_RGB) === gl.ONE_MINUS_SRC_ALPHA;
  const px = new Uint8Array(W * Hh * 4);
  acc.bind();
  if (colorFmt.type === gl.HALF_FLOAT) {
    const f = new Float32Array(W * Hh * 4);
    gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.FLOAT, f);
    for (let i = 0; i < f.length; i++) px[i] = Math.max(0, Math.min(255, f[i] * 255 + 0.5));
  } else gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const err = gl.getError();
  log(`composite ${(performance.now() - t0).toFixed(1)} ms, blend contract ${blendOk ? 'ok' : 'BROKEN'}, gl error ${err}`);
  const out = document.getElementById('out') as HTMLCanvasElement;
  out.width = W;
  out.height = Hh;
  const g2 = out.getContext('2d')!;
  const img = g2.createImageData(W, Hh);
  img.data.set(px);
  g2.putImageData(img, 0, 0);
  if (params.get('labels') !== '0') {
    const wrap = document.getElementById('wrap')!;
    for (const c of scene.cells) {
      if (!c.label) continue;
      const el = document.createElement('div');
      el.className = 'lbl';
      el.textContent = c.label;
      let x = 0, y = 0;
      if (c.kind === 'glue') {
        x = c.strokes[0].points[0][0];
        y = c.strokes[0].points[0][1] - 12;
      } else {
        x = c.x - 22;
        y = c.y - (c.kind === 'tape' ? 22 : 22);
      }
      el.style.left = `${Math.max(0, x * ppm * scale)}px`;
      el.style.top = `${Math.max(0, y * ppm * scale)}px`;
      wrap.appendChild(el);
    }
  }
  glue.dispose();
}

function hex(h: string): [number, number, number] {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

main()
  .then(() => {
    window.__harnessDone = true;
  })
  .catch((e) => {
    const msg = e instanceof Error ? `${e.message}\n${e.stack}` : String(e);
    log('ERROR: ' + msg);
    window.__harnessError = msg;
    window.__harnessDone = true;
  });
