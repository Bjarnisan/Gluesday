/**
 * The '3D paper' renderer: the standard Renderer with its scene passes replaced by three.js drawing real sheets (scene3d). Everything
 * around the scene is inherited: zoom and pan frames, the desk, capture looks, print borders, tiled exports.
 *
 * A picture is the average of many passes (AA offset + one light sample set each, lighting.ts). The viewport shows the first few at
 * once and refines while nothing moves; exports run all of them.
 */
import * as THREE from 'three';
import { createGluePass } from '../../glue/gluePass';
import type { EngineRenderer, ExportQuality, OrbitShot, OrbitView, PixelImage, RenderModeHost, RenderProgress } from '../../engine/renderModes';
import type { LightInfo, RenderInput, RenderLayer } from '../../render/contracts';
import type { CaptureSettings } from '../../model/types';
import { mat3Mul, mat3Translate } from '../../render/glkit';
import { getPaperType } from '../../model/papers';
import { straightEdge } from '../../crumple/record';
import { hasHoles } from '../../model/burn';
import { layoutOf, renderedCapture } from '../../render/capture/caps';
import { edgeOcclusionSoft } from '../../render/edgeOcclusion';
import { tablePlacement } from '../../render/tablePlace';
import { hash01 } from '../../render/util';
import { legacyLook, resolveCapture, withCapture } from '../../model/capture';
import type { RasterSpec } from '../../model/captureLayout';
import { captureUniforms } from '../../render/capture/uniforms';
import { screenLookFor } from '../../render/capture/screenLook';
import { Renderer, type Frame, type Region, type RenderResult, type SceneInfo, type ViewState } from '../../render/Renderer';
import { SceneBuilder, hexLinear, type Scene3D } from '../scene3d';
import { SampledLights, sample2, type Bounds2 } from './lighting';
import { EdgeRing, facesOf, type RingLight } from './ring';
import { SheetSet } from './sheets';
import { DecalPainter } from './decals';
import { FlatPainter } from './flat';
import { Table } from './table';
import { fadeAt, ROUND_IT, WorkDesk } from './workDesk';
import { deskLightFor, surfaceForView } from '../../render/deskPass';
import { liesOnMat } from '../../render/deskSheet';
import { computeLight } from '../../render/light';
import { DeskThings } from './desk';
import type { DeskTop } from '../../desk/top';

/** Passes of a settled viewport picture, of a kept export, of a small preview and of a viewport native-raster picture. */
export const PASSES = { view: 64, final: 96, preview: 12, native: 24 } as const;
/** Passes before the first picture of a changed scene, and per refining frame. */
const FIRST = 4;
const STEP = 4;

const RESOLVE_VS = `#version 300 es
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
/** Mean of the passes over the surround, encoded; three draws y up, the app's frames have the top row first. */
const RESOLVE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_sum;
uniform sampler2D u_z;
uniform vec3 u_around;
uniform float u_aroundH;
uniform float u_h;
uniform float u_flip;
uniform float u_flat;
layout(location=0) out vec4 o_color;
layout(location=1) out vec4 o_height;
vec3 enc(vec3 v) { return mix(v * 12.92, 1.055 * pow(v, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (u_flip > 0.5) p.y = int(u_h) - 1 - p.y;
  vec4 c = texelFetch(u_sum, p, 0);
  o_color = vec4(enc(max(c.rgb + u_around * (1.0 - c.a), vec3(0.0))), 1.0);
  vec4 z = texelFetch(u_z, p, 0);
  o_height = vec4(z.a > 0.5 && u_flat < 0.5 ? z.r : u_aroundH, 0.0, 0.0, 1.0);
}`;

/** Pixels of a tilted picture at most (it is drawn in one piece, some 60 bytes each); the Engine enlarges it when more are asked for. */
const TILTED_MAX_PX = 9e6;
/** Upright field of view of the tilted view (degrees). */
const ORBIT_FOV = 28;

const TARGET: THREE.RenderTargetOptions = { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };

/** The running average of one view of one scene. */
interface Sum {
  key: string;
  w: number;
  h: number;
  mean: THREE.WebGLRenderTarget;
  z: THREE.WebGLRenderTarget;
  n: number;
  used: number;
}

type GlObject = 'Texture' | 'Framebuffer' | 'Buffer' | 'VertexArray' | 'Renderbuffer';

/**
 * three.js on the app's context, and the undo of what its constructor makes: WebGLRenderer.dispose() leaves the empty textures of
 * its state tracker and three scratch framebuffers behind (r188), which on a shared context would pile up with every switch.
 */
export function threeOn(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext): { three: THREE.WebGLRenderer; free: () => void } {
  const undo: (() => void)[] = [];
  const spied: (() => void)[] = [];
  const own = gl as unknown as Record<string, unknown>;
  for (const kind of ['Texture', 'Framebuffer', 'Buffer', 'VertexArray', 'Renderbuffer'] as GlObject[]) {
    const name = `create${kind}`;
    const real = own[name] as (() => object | null) | undefined;
    if (!real) continue;
    const had = Object.prototype.hasOwnProperty.call(own, name);
    own[name] = () => {
      const o = real.call(gl);
      if (o) undo.push(() => (own[`delete${kind}`] as (x: object) => void).call(gl, o));
      return o;
    };
    spied.push(() => (had ? (own[name] = real) : delete own[name]));
  }
  try {
    const three = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, preserveDrawingBuffer: true });
    return { three, free: () => undo.splice(0).forEach((f) => f()) };
  } finally {
    spied.forEach((f) => f());
  }
}

export class ThreeRenderer extends Renderer implements EngineRenderer {
  private three: THREE.WebGLRenderer;
  private freeThree: () => void;
  private builder = new SceneBuilder();
  private lights = new SampledLights();
  private sheets = new SheetSet(this.lights.u);
  private ring = new EdgeRing(this.lights.u);
  private ringLight: RingLight = { k: 0, dir: [0, 0, 1], soft: 0 };
  private table = new Table(this.lights.u);
  /** The mat of the straight-down view, for the tilted one. */
  private work = new WorkDesk(this.kit, this.lights.u);
  /** Beside the card, in the tilted view only. */
  private desk = new DeskThings(this.lights.u);
  private decals: DecalPainter;
  private flats: FlatPainter;
  private noise3: THREE.ExternalTexture | null = null;
  private world = new THREE.Scene();
  private ortho = new THREE.OrthographicCamera();
  private eye = new THREE.PerspectiveCamera(30, 1, 10, 5000);
  private one: THREE.WebGLRenderTarget | null = null;
  private heightMat = new THREE.ShaderMaterial({
    vertexShader: 'varying float vz; void main() { vz = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vz; void main() { gl_FragColor = vec4(vz, 0.0, 0.0, 1.0); }',
  });
  private blend: { mat: THREE.ShaderMaterial; quad: THREE.Mesh; scene: THREE.Scene; cam: THREE.OrthographicCamera };
  private env3: THREE.ExternalTexture | null = null;
  /** Where the tilted picture passes through the capture stage (the size of the canvas). */
  private tilted: Frame | null = null;
  private sums: Sum[] = [];
  private clock = 0;
  private scene: { key: unknown[]; built: Scene3D; pose?: string; scene: Scene3D; epoch: number } | null = null;
  /**
   * Moves the finished sheets (a card that stands open). `apply` leaves `scene` alone and returns a NEW one, whose version holds `key` and
   * whose moved meshes have a new meshVersion. When only `key` changes nothing is built again. `layers`: what the films and flat pictures
   * of sheets it adds are painted from, when their layers are not in the picture's own input.
   */
  pose?: { key: string; layers?: RenderLayer[]; desk?: readonly [number, number]; apply(scene: Scene3D, input: RenderInput, light: LightInfo): Scene3D };
  /** Passes wanted now, and whether they may be spread over frames. */
  private want: { passes: number; spread: boolean; first?: number } = { passes: PASSES.view, spread: true };
  private pending: { n: number; of: number } | null = null;
  /** Timing of the last picture (ms of main thread) and what it drew (docs, tests). */
  readonly info3 = { sceneMs: 0, passMs: 0, passes: 0, triangles: 0, bytes: 0 };

  constructor(private host: RenderModeHost) {
    super(host.kit, createGluePass(host.kit));
    const made = threeOn(host.canvas, host.gl);
    this.three = made.three;
    this.freeThree = made.free;
    this.three.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.three.toneMapping = THREE.NoToneMapping;
    this.three.autoClear = false;
    this.three.setClearColor(0x000000, 0);
    this.three.info.autoReset = false;
    this.world.matrixWorldAutoUpdate = false;
    this.world.add(this.sheets.group);
    this.world.add(this.table.mesh);
    this.world.add(this.work.group);
    this.world.add(this.desk.group);
    this.decals = new DecalPainter(this.kit, this.glue);
    this.flats = new FlatPainter(this.kit, (input, reg) => this.standardScene(input, reg), (f) => this.disposeFrame(f), () => !!this.pieceWait());
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, a: { value: 1 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; uniform float a; void main() { gl_FragColor = vec4(texelFetch(t, ivec2(gl_FragCoord.xy), 0) * a); }',
      depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
    });
    const scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    scene.add(quad);
    this.blend = { mat, quad, scene, cam: new THREE.OrthographicCamera() };
    host.gl.getExtension('EXT_float_blend');
    this.three.resetState();
  }

  /** The sheets themselves have the wavy edge of a crumpled card (scene3d/build.ts). */
  protected override bentIn(): boolean {
    return true;
  }

  // ------------------------------------------------------------------ the scene, straight down
  protected override drawScene(input: RenderInput, reg: Region, f: Frame): SceneInfo {
    const { project } = input;
    const gl = this.kit.gl;
    const cardThick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
    this.stats.sceneRenders++;
    const { light, cam } = this.sceneLight(input, cardThick);
    // (through a hole burnt in the card one sees the table it lies on)
    const onTable = layoutOf(project).surround === 'table' || hasHoles(project.burn);
    const scene = this.sceneFor(input, light, cam, reg.w / ((reg.cx1 - reg.cx0) * (25.4 / project.canvas.dpi)));
    // (only a hole burnt through: the cutting mat lies there, as in the flat view)
    this.setTable(scene, project, onTable ? (layoutOf(project).surround === 'table' ? project.background.surface : 'cutting-mat') : null, 200);
    this.work.show(null);
    this.sheets.showCardEdge(onTable);
    this.desk.show(null);
    const k = 25.4 / project.canvas.dpi;
    const b: Bounds2 = { x0: reg.cx0 * k, x1: reg.cx1 * k, y0: -reg.cy1 * k, y1: -reg.cy0 * k };
    const c = this.ortho;
    c.position.set(cam[0], -cam[1], cam[2]);
    c.near = 1;
    c.far = cam[2] + 10;
    const aim = (jx: number, jy: number) => {
      const px = (b.x1 - b.x0) / reg.w, py = (b.y1 - b.y0) / reg.h;
      c.left = b.x0 - c.position.x + jx * px;
      c.right = b.x1 - c.position.x + jx * px;
      c.bottom = b.y0 - c.position.y + jy * py;
      c.top = b.y1 - c.position.y + jy * py;
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      return c;
    };
    // An export fits the shadow maps to the whole frame, not to the tile: every tile then reads the same maps (no seam where a shadow
    // crosses a tile edge), and the file does not depend on the tile size. The viewport fits them to what it shows (sharper zoomed in).
    const [fx0, fy0, fx1, fy1] = layoutOf(project).frameRect;
    const seen: Bounds2 = this.want.spread ? b : { x0: fx0 * k, x1: fx1 * k, y0: -fy1 * k, y1: -fy0 * k };
    const sum = this.accumulate(scene, [reg.cx0, reg.cy0, reg.cx1, reg.cy1].map((v) => v.toFixed(3)).join(), reg.w, reg.h, aim, shadowBounds(seen, scene));
    const around = this.surround(input, scene.topMm, cardThick);
    f.acc.bind();
    f.acc.bindDrawBuffers([true, true]);
    this.resolve(sum, around.color, around.height, true);
    f.acc.bindDrawBuffers([true, false]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const rig = light.rig!;
    return {
      maxH: scene.topMm, cardH: cardThick, lampFalloff: rig.lampFalloff, finishWbS: [...rig.finishWbS], lightDir: [light.dir[0], light.dir[1], light.dir[2]],
      sceneWhite: [...rig.sceneWhite], mWhite: [...rig.mWhite], classic: rig.classic,
    };
  }

  /** The standard renderer's own picture of a scene, for what has no shape in 3D (flat.ts). Leaves the state of the 3D picture alone. */
  private standardScene(input: RenderInput, reg: Region): Frame {
    const { ambient, envFrame, clip, cardScissor, stats } = this;
    const kept = { ...stats };
    const f = this.makeFrame(reg.w, reg.h);
    try {
      super.drawScene(input, reg, f);
    } finally {
      Object.assign(this, { ambient, envFrame, clip, cardScissor });
      Object.assign(stats, kept);
    }
    return f;
  }

  protected override sceneKey(input: RenderInput, scale: number): unknown[] {
    return [...super.sceneKey(input, scale), this.pose?.key];
  }

  /** The scene, its painted films as sharp as `pxPerMm` asks for, and the light on it. */
  private sceneFor(input: RenderInput, light: LightInfo, camera: [number, number, number], pxPerMm: number): Scene3D {
    const t0 = performance.now();
    const old = this.scene;
    const { pose } = this;
    const key = super.sceneKey(input, 0);
    // (a crumpled card that stands open: its leaves meet at a straight fold)
    if (pose && input.project.crease) input = { ...input, project: straightEdge(input.project) };
    if (input.project.crease) key.push(!!pose);
    const same = !!old && old.key.length === key.length && key.every((v, i) => v === old.key[i]);
    const built = same ? old.built : this.builder.build(input, { light });
    const scene = same && old.pose === pose?.key ? old.scene : pose ? pose.apply(built, input, light) : built;
    const drawn = pose?.layers?.length ? { ...input, layers: [...input.layers, ...pose.layers] } : input;
    const env = light.rig!.envOn > 0.5 && this.envFrame ? { tex: this.envFrame.tex, floor: this.envFrame.floor, m: light.rig!.envM } : undefined;
    const films = this.decals.sync(
      scene,
      {
        input: drawn, light, camera, noise: this.noise, fibreK: this.fibreStrength(input.project), env,
        gpu: (rl, piece) => {
          const t = this.cache.get(piece, Math.min(320, Math.ceil((12 * input.project.canvas.dpi) / 25.4)));
          return { albedo: t.albedo, fields: t.fields, glue: t.glue, matrix: mat3Mul(rl.layerMatrix, mat3Translate(piece.x, piece.y)), width: piece.width, height: piece.height };
        },
      },
      pxPerMm,
    );
    this.flats.sync(scene, drawn, pxPerMm, films);
    this.three.resetState();
    const changed = this.sheets.sync(scene, films);
    this.scene = { key, built, pose: pose?.key, scene, epoch: (old?.epoch ?? 0) + (changed ? 1 : 0) };
    this.info3.sceneMs = performance.now() - t0;
    // room and bounce
    const u = this.lights.u;
    const rig = light.rig!;
    const face = scene.sheets[0].material.picture ? ([0.5, 0.5, 0.5] as const) : scene.sheets[0].material.faceColor;
    u.gdBounce.value.set(0.45 * face[0], 0.45 * face[1], 0.45 * face[2]);
    const e = rig.envOn > 0.5 ? this.envFrame : null;
    if (e) {
      if (!this.env3 || this.env3.sourceTexture !== e.tex) this.env3 = new THREE.ExternalTexture(e.tex);
      u.gdEnvTex.value = this.env3;
      u.gdEnvFloor.value.set(e.floor[0], e.floor[1], e.floor[2]);
      u.gdEnvM.value.fromArray(Array.from(rig.envM));
    }
    u.gdEnvOn.value = e ? 1 : 0;
    u.gdLampSpec.value = e ? 0 : 1;
    const amb = light.ambientColor ?? this.ambient;
    u.gdRoom.value.set(amb[0], amb[1], amb[2], light.ambient);
    const [lx, ly, lz] = light.dir;
    this.ringLight = { k: this.edgeStrength(input.project), dir: [lx, -ly, lz], soft: edgeOcclusionSoft(rig.shadow.par[1]) };
    u.gdKey.value.set(light.dir[0], -light.dir[1], light.dir[2], rig.roomWin);
    return scene;
  }

  private setTable(s: Scene3D, project: RenderInput['project'], surface: string | null, reach: number, fade = 0): void {
    if (!surface) return this.table.set(null);
    if (!this.noise3 || this.noise3.sourceTexture !== this.noise) this.noise3 = new THREE.ExternalTexture(this.noise);
    this.table.set({ surface, noise: this.noise3, widthMm: s.widthMm, heightMm: s.heightMm, reach, fade, turn: tablePlacement(project.id, s.widthMm, s.heightMm).turn });
  }

  /** What shows where there is no paper. */
  private surround(input: RenderInput, top: number, cardThick: number): { color: [number, number, number]; height: number } {
    const s = layoutOf(input.project).surround;
    if (s === 'scanner-lid') return { color: [0.85, 0.85, 0.83], height: top };
    if (s === 'scanner-void' || s === 'black') return { color: [0.003, 0.003, 0.0035], height: -200 };
    return { color: hexLinear(input.project.background.color), height: s === 'table' ? 0 : cardThick };
  }

  /** Brings the average of this view up to what is wanted now. */
  private accumulate(scene: Scene3D, view: string, w: number, h: number, aim: (jx: number, jy: number) => THREE.Camera, lit: Bounds2): Sum {
    const t3 = this.three;
    const key = `${scene.version}|${this.scene?.epoch}|${view}|${w}x${h}`;
    let s = this.sums.find((x) => x.key === key);
    if (!s) {
      s = this.sums.find((x) => x.w === w && x.h === h) ?? this.newSum(w, h);
      s.key = key;
      s.n = 0;
    }
    s.used = ++this.clock;
    const goal = this.want.passes;
    const run = this.want.spread ? Math.min(goal - s.n, s.n === 0 ? this.want.first ?? FIRST : STEP) : goal - s.n;
    if (run > 0) {
      const t0 = performance.now();
      t3.resetState();
      t3.info.reset();
      if (!this.one || this.one.width !== w || this.one.height !== h) {
        this.one?.dispose();
        this.one = new THREE.WebGLRenderTarget(w, h, { ...TARGET, type: THREE.HalfFloatType, depthBuffer: true });
      }
      if (s.n === 0) {
        this.world.overrideMaterial = this.heightMat;
        this.sheets.showFilms(false);
        t3.setRenderTarget(s.z);
        t3.clear(true, true, false);
        t3.render(this.world, aim(0, 0));
        this.world.overrideMaterial = null;
        this.sheets.showFilms(true);
      }
      const u = this.lights.u;
      u.gdLeaves.value = scene.leaves?.length ?? 0;
      scene.leaves?.forEach((l, i) => u.gdLeafM.value[i]?.set(...(l.toLeaf as Parameters<THREE.Matrix3['set']>)));
      const faces = facesOf(scene, this.ringLight, lit, scene.leaves ? this.sheets.filmKey : `${this.scene?.epoch}`);
      this.ring.update(t3, this.ringLight, faces, !!scene.leaves, this.sheets.asTops);
      for (let i = 0; i < run; i++) {
        const n = s.n;
        this.sheets.startPass(n);
        this.lights.pass(t3, this.sheets.casters, scene, n, lit, this.sheets.glowing);
        // a soft pixel: offsets with a tent profile of one pixel each way
        const [a, b] = sample2(n, 0);
        const tent = (q: number) => (q < 0.5 ? Math.sqrt(2 * q) - 1 : 1 - Math.sqrt(2 - 2 * q));
        t3.setRenderTarget(this.one);
        t3.clear(true, true, false);
        t3.render(this.world, aim(tent(a) * 0.8, tent(b) * 0.8));
        const { mat, scene: q, cam } = this.blend;
        mat.uniforms.t.value = this.one.texture;
        mat.uniforms.a.value = 1 / (n + 1);
        mat.blendAlpha = 1 / (n + 1);
        t3.setRenderTarget(s.mean);
        t3.render(q, cam);
        s.n++;
      }
      t3.setRenderTarget(null);
      this.info3.passMs = performance.now() - t0;
      this.info3.passes = run;
      this.info3.triangles = t3.info.render.triangles;
      t3.resetState();
    }
    this.info3.bytes = this.bytes3();
    this.pending = this.want.spread && s.n < goal ? { n: s.n, of: goal } : this.pending;
    return s;
  }

  private newSum(w: number, h: number): Sum {
    // (two views at most: the whole card and the zoomed region; an older one makes room. An export needs one at a time)
    while (this.sums.length >= (this.want.spread ? 2 : 1)) {
      this.sums.sort((a, b) => a.used - b.used);
      const o = this.sums.shift()!;
      o.mean.dispose();
      o.z.dispose();
    }
    const s: Sum = {
      key: '', w, h, n: 0, used: 0,
      mean: new THREE.WebGLRenderTarget(w, h, { ...TARGET, depthBuffer: false }),
      z: new THREE.WebGLRenderTarget(w, h, { ...TARGET, type: THREE.HalfFloatType, depthBuffer: true }),
    };
    this.sums.push(s);
    return s;
  }

  /** The average into the bound framebuffer. `flatH`: the height picture says `aroundH` everywhere (tilted view). */
  private resolve(s: Sum, around: readonly number[], aroundH: number, flip: boolean, flatH = false): void {
    const raw = (t: THREE.Texture) => (this.three.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture;
    const gl = this.kit.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.colorMask(true, true, true, true);
    this.kit.program('three-resolve', RESOLVE_VS, RESOLVE_FS).use()
      .tex('u_sum', raw(s.mean.texture))
      .tex('u_z', raw(s.z.texture))
      .f('u_around', around[0], around[1], around[2])
      .f('u_aroundH', aroundH)
      .f('u_h', s.h)
      .f('u_flip', flip ? 1 : 0)
      .f('u_flat', flatH ? 1 : 0);
    this.kit.drawQuad();
  }

  /**
   * The few-pixel pictures of the native camera looks (old digicam, retro computer) are drawn once and kept by the capture stage,
   * which would keep the first, grainy passes: they are finished at once. (Small pictures; an export asks for all passes anyway.)
   */
  protected override nativeScene(input: RenderInput, raster: RasterSpec, ss: number): SceneInfo {
    const keep = this.want;
    if (keep.spread) this.want = { passes: PASSES.native, spread: false };
    try {
      return super.nativeScene(input, raster, ss);
    } finally {
      this.want = keep;
    }
  }

  // ------------------------------------------------------------------ frames: refine while nothing moves
  override render(input: RenderInput, scale: number): RenderResult {
    this.beginView();
    const r = super.render(input, scale);
    this.keepRefining();
    return r;
  }

  override renderView(input: RenderInput, view: ViewState, want: { scale: number; draft: boolean; panning?: boolean }): RenderResult {
    this.beginView();
    const r = super.renderView(input, view, want);
    this.keepRefining();
    return r;
  }

  private beginView(): void {
    this.freeTilted();
    this.want = { passes: PASSES.view, spread: true };
    this.pending = null;
  }

  /** An unfinished picture must not count as drawn: the next frame adds passes to it. */
  private keepRefining(): void {
    if (!this.pending) return;
    for (const f of this.frames) f.sceneKey = null;
    if (this.viewFrame) this.viewFrame.sceneKey = null;
  }

  wantsFrame(): boolean {
    return !!this.pending;
  }

  progress(): RenderProgress | null {
    const p = this.pending;
    return p ? { value: p.n / p.of, label: `${p.n} of ${p.of} light samples` } : { value: 1 };
  }

  override renderToPixels(input: RenderInput, scale: number, quality: ExportQuality = 'final'): PixelImage {
    const keep = this.want;
    const pending = this.pending;
    this.want = { passes: PASSES[quality], spread: false };
    try {
      return super.renderToPixels(input, scale);
    } finally {
      this.want = keep;
      this.pending = pending;
      // (export tiles are big: free their targets at once)
      this.freeTargets();
    }
  }

  private freeTargets(): void {
    for (const s of this.sums.splice(0)) {
      s.mean.dispose();
      s.z.dispose();
    }
    this.one?.dispose();
    this.one = null;
  }

  // ------------------------------------------------------------------ tilted view
  renderOrbit(input: RenderInput, view: ViewState, opts: { interacting: boolean }): void {
    if (!this.ready || !view.orbit) return;
    const w = Math.max(1, Math.round(view.viewportW * view.dpr));
    const h = Math.max(1, Math.round(view.viewportH * view.dpr));
    this.want = { passes: PASSES.view, spread: true };
    this.pending = null;
    // (a card that is opening is another scene in every frame: one pass each, or it stutters)
    if (opts.interacting && this.pose) this.want.first = 1;
    this.surface = view.workSurface;
    const tilt = this.drawTilted(input, view.orbit, w, h, w / h, 12, view.desk);
    if (opts.interacting) this.pending = null;
    const { frame, capture } = this.photograph(input, tilt);
    // the card composite draws it one to one over the whole canvas ('print': no fading margin); only VHS brings a screen look
    const { project } = input;
    const vhs = resolveCapture(project.finish).mode === 'vhs';
    const shown = vhs ? input : { ...input, project: { ...project, finish: withCapture(project.finish, capture) } };
    const whole: [number, number, number, number] = [0, 0, w, h];
    this.present({ texture: frame.out.textures[0], width: w, height: h, rect: whole, frameRect: whole, presentAs: 'print' }, { ...view, zoom: 1 / view.dpr, panX: 0, panY: 0, orbit: undefined }, shown);
  }

  /** The mat of the view that was drawn last: a picture of the tilted view has the same. */
  private surface: ViewState['workSurface'];

  /** The tilted view as a picture: from the same place, its frame drawn round what of the card shows in the window. */
  orbitToPixels(input: RenderInput, shot: OrbitShot, w: number, h: number, quality: ExportQuality = 'final'): PixelImage {
    const gl = this.kit.gl;
    const most = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    const k = Math.min(1, Math.sqrt(TILTED_MAX_PX / (w * h)), most / w, most / h);
    const pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
    const keep = this.want;
    const pending = this.pending;
    this.want = { passes: PASSES[quality], spread: false };
    this.freeTilted();
    try {
      const mm = (25.4 * Math.min(input.project.canvas.widthPx, input.project.canvas.heightPx)) / input.project.canvas.dpi;
      const { frame } = this.photograph(input, this.drawTilted(input, shot, pw, ph, shot.aspect, Math.min(24, Math.max(12, Math.min(pw, ph) / mm))));
      const data = new Uint8Array(pw * ph * 4);
      frame.out.bind();
      gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const look = screenLookFor(resolveCapture(input.project.finish));
      if (look.kind > 0 && resolveCapture(input.project.finish).mode === 'vhs') this.lookPixels(data, pw, ph, look, most);
      return { width: pw, height: ph, data };
    } finally {
      this.want = keep;
      this.pending = pending;
      this.freeTilted();
      this.freeTargets();
    }
  }

  /** Draws the card from the side into a picture of w x h. `window`: the shape of the window the view is seen in (OrbitShot.aspect). */
  private drawTilted(input: RenderInput, orbit: OrbitView, w: number, h: number, window: number, pxPerMm: number, desk?: DeskTop): Tilted {
    const { project } = input;
    const cardThick = project.background.paper.thicknessMm ?? getPaperType(project.background.paper.type).thicknessMm;
    const { light, cam } = this.sceneLight(input, cardThick);
    const scene = this.sceneFor(input, light, cam, pxPerMm);
    this.sheets.showCardEdge(true);
    const mat = liesOnMat(project) ? surfaceForView(this.surface, project.canvas) : null;
    this.setTable(scene, project, mat ? null : project.background.surface, 900, fadeAt(orbit.tiltDeg));
    // (a card that is not one of ours, the pop-up, stands in the middle of it)
    const [mx, my] = this.pose?.desk ?? (this.pose && mat ? [scene.camera.target[0] - mat.mat.cx, scene.camera.target[1] + mat.mat.cy] : [0, 0]);
    this.work.show(mat && { spec: mat, light: deskLightFor(computeLight(project)), at: [mx, my], tiltDeg: orbit.tiltDeg, size: [w, h] });
    this.desk.show(desk ?? null, this.pose?.desk, this.ringLight.dir, this.pose && scene.sheets.filter((s) => s.kind === 'card').map((s) => s.mesh));
    const { yawDeg, tiltDeg, zoom } = orbit;
    const c = this.eye;
    const yaw = (yawDeg * Math.PI) / 180, tilt = (tiltDeg * Math.PI) / 180;
    const diag = Math.hypot(scene.widthMm, scene.heightMm);
    c.fov = ORBIT_FOV;
    c.aspect = w / h;
    const up = Math.tan((ORBIT_FOV * Math.PI) / 360);
    const fit = (0.56 * diag) / up / Math.min(1, window);
    const dist = fit / zoom;
    const target = new THREE.Vector3(...scene.camera.target);
    const [panX, panY] = orbit.pan ?? [0, 0];
    // tilt 0 = straight down with the card's top up; yaw turns round the card's normal
    c.position.set(target.x + dist * Math.sin(tilt) * Math.sin(yaw), target.y - dist * Math.sin(tilt) * Math.cos(yaw), target.z + dist * Math.cos(tilt));
    c.up.set(-Math.sin(yaw), Math.cos(yaw), 0);
    if (tilt > 0.02) c.up.set(0, 0, 1);
    c.near = Math.max(2, dist - diag);
    c.far = dist + 6 * diag;
    c.lookAt(target);
    c.updateMatrixWorld();
    if (Math.abs(window - c.aspect) > 1e-6) c.fov = (360 / Math.PI) * Math.atan(frameHalf(cardHalf(c, scene), up, window, c.aspect));
    const aim = (jx: number, jy: number) => {
      c.setViewOffset(w, h, jx - panX * w, jy - panY * h, w, h);
      return c;
    };
    const m = 20;
    const lit: Bounds2 = { x0: -m, x1: scene.widthMm + m, y0: -scene.heightMm - m, y1: m };
    const sum = this.accumulate(scene, `orbit|${yawDeg.toFixed(2)}|${tiltDeg.toFixed(2)}|${zoom.toFixed(3)}|${panX.toFixed(4)}|${panY.toFixed(4)}|${c.fov.toFixed(3)}|${desk?.version ?? ''}`, w, h, aim, lit);
    return { sum, light, cardThick };
  }

  /**
   * The tilted picture through the capture stage: a camera's look (camera, film, phone; VHS with its screen look) is taken of the
   * card from here too. A flatbed scanner, a photocopier and a TV screen are not ways to look at a tilted card, and the old digicam
   * and computer pictures are made on their own pixel grid from above: for those this is the clean look.
   * No depth of field (the height picture is flat: the capture's focus is by height above the card, not by distance).
   */
  private photograph(input: RenderInput, { sum, light, cardThick }: Tilted): { frame: Frame; capture: CaptureSettings } {
    const { project } = input;
    const rig = light.rig!;
    const w = sum.w, h = sum.h;
    if (!this.tilted || this.tilted.w !== w || this.tilted.h !== h) {
      this.freeTilted();
      this.tilted = this.makeFrame(w, h);
    }
    const f = this.tilted;
    f.acc.bindDrawBuffers([true, true]);
    this.resolve(sum, [...ROUND_IT], cardThick, true, true);
    f.acc.bindDrawBuffers([true, false]);
    const c = tiltedCapture(renderedCapture(project));
    // (target px per canvas px, as if the card filled the window: what sizes grain and lens softness)
    const scale = Math.min(w / project.canvas.widthPx, h / project.canvas.heightPx);
    const all = [0, 0, w / scale, h / scale];
    // (the same seed as straight down: Renderer.ts captureSeed, which is not exported)
    const seed = c.seed > 0 ? c.seed : Math.floor(hash01(project.id, 'grain') * 65535);
    const u = captureUniforms(c, {
      scale, pxPerMm: project.canvas.dpi / 25.4, frameW: w, frameRect: all, imageRect: all, seed, legacy: legacyLook(project.finish),
      maxH: cardThick, cardH: cardThick, lampFalloff: rig.lampFalloff, finishWbS: rig.finishWbS, lightDir: light.dir,
      sceneWhite: rig.sceneWhite, mWhite: rig.mWhite, classic: rig.classic,
    });
    this.optical().run({ acc: f.acc, w, h, tileX: 0, tileY: 0, fullW: w, fullH: h, seed }, f.out, u, u.glowAmt > 0 ? 'own' : null);
    return { frame: f, capture: c };
  }

  private freeTilted(): void {
    if (this.tilted) this.disposeFrame(this.tilted);
    this.tilted = null;
  }

  // ------------------------------------------------------------------ memory
  private bytes3(): number {
    let n = this.lights.bytes + this.ring.bytes + this.sheets.bytes + this.decals.bytes + this.flats.bytes + this.work.bytes;
    for (const s of this.sums) n += s.w * s.h * (16 + 8 + 4);
    if (this.one) n += this.one.width * this.one.height * 12;
    return n;
  }

  override dispose(): void {
    this.three.resetState();
    this.three.setRenderTarget(null);
    this.sheets.dispose();
    this.ring.dispose();
    this.decals.dispose();
    this.flats.dispose();
    this.table.dispose();
    this.work.dispose();
    this.desk.dispose();
    this.lights.dispose();
    this.freeTilted();
    this.freeTargets();
    this.heightMat.dispose();
    this.blend.mat.dispose();
    this.blend.quad.geometry.dispose();
    this.three.dispose();
    this.three.resetState();
    this.freeThree();
    super.dispose();
  }
}

/** A tilted picture before the camera look. */
interface Tilted {
  sum: Sum;
  light: LightInfo;
  cardThick: number;
}

/** How far the card reaches from the middle of the picture, sideways and up (tangents of the angles), with a little air for its shadow. */
function cardHalf(c: THREE.PerspectiveCamera, s: Scene3D): [number, number] {
  const p = new THREE.Vector3();
  let x = 0, y = 0;
  for (const X of [0, s.widthMm]) for (const Y of [0, -s.heightMm]) for (const Z of [0, s.topMm]) {
    p.set(X, Y, Z).applyMatrix4(c.matrixWorldInverse);
    x = Math.max(x, Math.abs(p.x / p.z));
    y = Math.max(y, Math.abs(p.y / p.z));
  }
  return [1.08 * x, 1.08 * y];
}

/**
 * Half the height (as a tangent) of a picture of shape `aspect` that has in it all of the card that a window of half height `up` and shape
 * `window` shows. A tall picture of what a wide window shows would otherwise be mostly table.
 */
export function frameHalf(card: readonly [number, number], up: number, window: number, aspect: number): number {
  return Math.max(Math.min(card[1], up), Math.min(card[0], up * window) / aspect);
}

/** The capture that is taken of the tilted card: the chosen one if it is a camera, else the clean look (photograph). */
export function tiltedCapture(c: CaptureSettings): CaptureSettings {
  const camera = c.mode === 'film' || c.mode === 'phone' || (c.mode === 'camera' && c.camera.body !== 'compact');
  return camera || c.mode === 'clean' ? c : { ...c, mode: 'clean' };
}

/** The card-plane rectangle whose light matters for what is seen in `b`: paper above it is seen where its rays cross the plane. */
function shadowBounds(b: Bounds2, s: Scene3D): Bounds2 {
  // (a point at height z looks its light up at most 6 z further on, for the lowest light that matters)
  const m = Math.min(25, 0.5 + 3 * (s.topMm - s.cardThicknessMm));
  return { x0: Math.max(-30, b.x0 - m), y0: Math.max(-s.heightMm - 30, b.y0 - m), x1: Math.min(s.widthMm + 30, b.x1 + m), y1: Math.min(30, b.y1 + m) };
}
