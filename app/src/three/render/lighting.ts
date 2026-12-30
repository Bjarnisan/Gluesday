/**
 * Light for the 3D render mode: area lights and the sky as MANY sampled points, one set per pass, averaged over the passes.
 *
 * Each pass picks one point on every lamp and two directions from the sky, draws one shadow map for each (tiles of one atlas) and
 * lights the sheets with them. The average converges to true soft shadows (sharp at the contact, wider with height), and to true
 * ambient occlusion, without any screen-space trick.
 *
 * Shadow maps are projected ONTO THE CARD PLANE: a point goes along the light ray to z = card face, its depth is its height. A flat
 * sheet therefore has one constant depth whatever the light's angle, so 0.1 mm paper casts its shadow without acne or a gap.
 *
 * LIGHT THROUGH THIN PAPER is scattered: it does not go on in the lamp's direction, the sheet glows on its other side. So a thin sheet
 * casts a full shadow, and what lies below it is lit by its glow: each pass looks up along one direction (chosen by the cosine law) and
 * asks a small map (GLOW) which sheet is there, how much light that lets through, and at what height.
 * The pages of a folded card are turned: there the map has a tile for each page, drawn as the page lies flat (Mesh3D.onLeaf).
 */
import * as THREE from 'three';
import type { AreaLight3D, Scene3D } from '../scene3d';

export const MAX_SAMPLES = 6;
const SKY_SAMPLES = 2;
export const TILE = 1536;
const GLOW = 768;
/** Pages of a folded card, each with a tile of its own in the maps that are made page by page (glow, ring.ts). */
export const MAX_LEAVES = 4;
const COLS = 3;
const ROWS = 2;
const GOLDEN = 0.7548776662466927;
const GOLDEN2 = 0.5698402909980532;

/** The i-th point of a 2D low-discrepancy sequence (every prefix is spread evenly), shifted per dimension pair. */
export function sample2(i: number, dim: number): [number, number] {
  const a = 0.5 + i * GOLDEN + dim * 0.6180339887;
  const b = 0.5 + i * GOLDEN2 + dim * 0.4142135624;
  return [a - Math.floor(a), b - Math.floor(b)];
}

/**
 * A MOVING CARD IS DRAWN IN ONE PASS, and one pass has two points of sky. Low ones draw the card's outline far out over the
 * table, hard and grey: a ghost beside it (only many passes together make a sky). So in such a picture they are drawn in towards
 * straight up, where their shadows stay under the card. A flat sheet gets the same light either way.
 */
export const MOVING_SKY = 0.2;

/** Uniform disc from a unit square. */
function disc(u: number, v: number): [number, number] {
  const r = Math.sqrt(u);
  const t = 2 * Math.PI * v;
  return [r * Math.cos(t), r * Math.sin(t)];
}

/** Radiance of the sky in world direction (x, y up, z) from the rig's folded SH9 of IRRADIANCE (canvas axes, y down). */
export function skyRadiance(sh: ArrayLike<number>, x: number, yUp: number, z: number): [number, number, number] {
  const y = -yUp;
  // irradiance = radiance x (1, 2/3, 1/4) per band; the last band is damped, or it rings below zero
  const b = [1, 1.5 * y, 1.5 * z, 1.5 * x, 2 * x * y, 2 * y * z, 2 * (3 * z * z - 1), 2 * x * z, 2 * (x * x - y * y)];
  const o: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let k = 0; k < 9; k++) s += sh[3 * k + c] * b[k];
    o[c] = Math.max(0.02 * Math.max(0, sh[c]), s);
  }
  return o;
}

export interface Bounds2 {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Uniforms shared by every lit material (one object: a pass changes the values, no material is touched). */
export function lightUniforms() {
  return {
    gdN: { value: 0 },
    gdLamps: { value: 0 },
    gdPos: { value: Array.from({ length: MAX_SAMPLES }, () => new THREE.Vector4(0, 0, 1, 0)) },
    gdCol: { value: Array.from({ length: MAX_SAMPLES }, () => new THREE.Vector3()) },
    gdFall: { value: Array.from({ length: MAX_SAMPLES }, () => new THREE.Vector4(1, 0, 1, 0)) },
    gdMat: { value: Array.from({ length: MAX_SAMPLES }, () => new THREE.Matrix4()) },
    gdTile: { value: Array.from({ length: MAX_SAMPLES }, () => new THREE.Vector4()) },
    gdShadow: { value: null as THREE.Texture | null },
    /** rgb: light let through by the topmost sheet, a: its height; and world -> map for this pass's direction. */
    gdGlow: { value: null as THREE.Texture | null },
    gdGlowMat: { value: Array.from({ length: MAX_LEAVES }, () => new THREE.Matrix4()) },
    gdGlowOn: { value: 0 },
    gdGlowTexel: { value: 0.2 },
    gdBias: { value: 0.01 },
    gdTexel: { value: 0.1 },
    gdBounce: { value: new THREE.Vector3() },
    /** The edge shadow (ring.ts): r how dark, g the height it is meant for, ba colour of the piece beside it (red and blue, lightness taken off); world x, y -> uv: (xy - box.xy) * box.zw. */
    gdRing: { value: null as THREE.Texture | null },
    gdRingBox: { value: Array.from({ length: MAX_LEAVES }, () => new THREE.Vector4(0, 0, 1, 1)) },
    gdRingOn: { value: 0 },
    /** A folded card (Scene3D.leaves): how many pages, 0 = one flat stack; and world direction -> page. */
    gdLeaves: { value: 0 },
    gdLeafM: { value: Array.from({ length: MAX_LEAVES }, () => new THREE.Matrix3()) },
    gdOcc: { value: new THREE.Vector4(0, 0, 0, 0) },
    gdLampSpec: { value: 1 },
    gdEnvOn: { value: 0 },
    gdEnvTex: { value: null as THREE.Texture | null },
    gdEnvFloor: { value: new THREE.Vector3(0.4, 0.4, 0.4) },
    gdEnvM: { value: new THREE.Matrix3() },
    gdRoom: { value: new THREE.Vector4(1, 1, 1, 1) },
    gdKey: { value: new THREE.Vector4(0, 0, 1, 0) },
  };
}
export type LightUniforms = ReturnType<typeof lightUniforms>;

/**
 * What a pass changes of the light is in one buffer all lit programs read, not in uniforms: three sent every one of them to its
 * program again for every mesh (the largest part of a pass on a crowded card). Samplers cannot be in a block, and gdLeaves is read
 * by vertex shaders of their own too: those stay uniforms. [name, GLSL declaration, floats it takes in std140]
 */
const BLOCK = [
  ['gdN', 'int gdN', 1], ['gdLamps', 'int gdLamps', 1], ['gdGlowOn', 'int gdGlowOn', 1], ['gdRingOn', 'int gdRingOn', 1],
  ['gdPos', `vec4 gdPos[${MAX_SAMPLES}]`, 4 * MAX_SAMPLES], ['gdCol', `vec3 gdCol[${MAX_SAMPLES}]`, 4 * MAX_SAMPLES],
  ['gdFall', `vec4 gdFall[${MAX_SAMPLES}]`, 4 * MAX_SAMPLES], ['gdMat', `mat4 gdMat[${MAX_SAMPLES}]`, 16 * MAX_SAMPLES],
  ['gdTile', `vec4 gdTile[${MAX_SAMPLES}]`, 4 * MAX_SAMPLES], ['gdGlowMat', `mat4 gdGlowMat[${MAX_LEAVES}]`, 16 * MAX_LEAVES],
  ['gdRingBox', `vec4 gdRingBox[${MAX_LEAVES}]`, 4 * MAX_LEAVES], ['gdLeafM', `mat3 gdLeafM[${MAX_LEAVES}]`, 12 * MAX_LEAVES],
  ['gdEnvM', 'mat3 gdEnvM', 12], ['gdOcc', 'vec4 gdOcc', 4], ['gdRoom', 'vec4 gdRoom', 4], ['gdKey', 'vec4 gdKey', 4],
  // (a float fills the fourth place beside a vec3)
  ['gdBounce', 'vec3 gdBounce', 3], ['gdGlowTexel', 'float gdGlowTexel', 1], ['gdEnvFloor', 'vec3 gdEnvFloor', 3], ['gdBias', 'float gdBias', 1],
  ['gdTexel', 'float gdTexel', 1], ['gdLampSpec', 'float gdLampSpec', 1], ['gdEnvOn', 'float gdEnvOn', 1],
] as const;
/** The declaration for the shaders. Its binding point is the one every program starts with, 0; nothing else uses a block. */
export const LIGHT_BLOCK = `layout(std140) uniform GdLight {\n${BLOCK.map(([, d]) => `  ${d};`).join('\n')}\n};`;
export const IN_LIGHT_BLOCK: ReadonlySet<string> = new Set(BLOCK.map(([n]) => n));

/** The values of `u` as the block holds them. */
export function packLight(u: LightUniforms, out: Float32Array): void {
  const ints = new Int32Array(out.buffer, out.byteOffset, out.length);
  let at = 0;
  for (const [name, , floats] of BLOCK) {
    const v: unknown = u[name].value;
    if (name === 'gdN' || name === 'gdLamps' || name === 'gdGlowOn' || name === 'gdRingOn') ints[at] = v as number;
    else if (typeof v === 'number') out[at] = v;
    else (Array.isArray(v) ? v : [v]).forEach((m: THREE.Vector3 | THREE.Vector4 | THREE.Matrix3 | THREE.Matrix4, k, all) => {
      const step = floats / all.length;
      if (m instanceof THREE.Matrix3) for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[at + step * k + 4 * c + r] = m.elements[3 * c + r];
      else (m as { toArray(to: Float32Array, at: number): unknown }).toArray(out, at + step * k);
    });
    at += floats;
  }
}
export const LIGHT_FLOATS = Math.ceil(BLOCK.reduce((n, [, , f]) => n + f, 0) / 4) * 4;

/** A spot of light: a point (w = 1, world mm) or a direction towards the light (w = 0). */
export type Spot = [x: number, y: number, z: number, w: number];

/** Where lamp `l` (sample `k`) shines from in pass `i`: a point of its disc. */
export function lampSpot(l: AreaLight3D, k: number, i: number): Spot {
  const [a, b] = disc(...sample2(i, 3 + 2 * k));
  const d = new THREE.Vector3(...l.direction);
  const t = new THREE.Vector3(-d.y, d.x, 0);
  if (t.lengthSq() < 1e-6) t.set(1, 0, 0);
  t.normalize();
  const q = new THREE.Vector3().crossVectors(d, t);
  if (l.position && l.falloff) {
    const p = new THREE.Vector3(...l.position).addScaledVector(t, a * l.radius).addScaledVector(q, b * l.radius);
    return [p.x, p.y, Math.max(p.z, 0.15 * l.position[2]), 1];
  }
  d.addScaledVector(t, a * l.radius).addScaledVector(q, b * l.radius).normalize();
  return [d.x, d.y, Math.max(0.05, d.z), 0];
}

/** The direction of sky sample `j` of pass `i` (`sky`: MOVING_SKY). */
export function skySpot(i: number, j: number, sky = 1): Spot {
  const [px, py] = disc(...sample2(SKY_SAMPLES * i + j, 9));
  return [px * sky, py * sky, Math.sqrt(Math.max(0.0025, 1 - (px * px + py * py) * sky * sky)), 0];
}

/** The direction the glow map of pass `i` is drawn from. */
export function glowSpot(i: number): [number, number, number] {
  const [px, py] = disc(...sample2(i, 13));
  return [px, py, Math.sqrt(Math.max(0.01, 1 - px * px - py * py))];
}

/** Every light sample of pass `i`, as pass() takes them. */
export function spotsOf(s: Pick<Scene3D, 'lights'>, i: number, sky = 1): Spot[] {
  const lamps = s.lights.slice(0, MAX_SAMPLES - SKY_SAMPLES);
  return [...lamps.map((l, k) => lampSpot(l, k, i)), ...Array.from({ length: SKY_SAMPLES }, (_, j) => skySpot(i, j, sky))];
}

export class SampledLights {
  readonly u: LightUniforms = lightUniforms();
  private rt: THREE.WebGLRenderTarget;
  private glow: THREE.WebGLRenderTarget | null = null;
  private cam = new THREE.Camera();
  private skyScale: [number, number, number] = [1, 1, 1];
  private skyKey = '';
  private block = new Float32Array(LIGHT_FLOATS);
  private ubo: { gl: WebGL2RenderingContext; buffer: WebGLBuffer } | null = null;

  constructor() {
    const depth = new THREE.DepthTexture(TILE * COLS, TILE * ROWS, THREE.FloatType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.rt = new THREE.WebGLRenderTarget(TILE * COLS, TILE * ROWS, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: depth, generateMipmaps: false });
    this.rt.scissorTest = true;
    this.u.gdShadow.value = depth;
    this.cam.matrixAutoUpdate = false;
    this.cam.matrixWorldAutoUpdate = false;
  }

  get bytes(): number {
    return TILE * COLS * TILE * ROWS * 5 + (this.glow ? this.glow.width ** 2 * 12 : 0);
  }

  /** The sky's samples are scaled so that a flat face-up sheet gets exactly the rig's ambient light on average. */
  private calibrate(sh: Float32Array): void {
    const key = Array.from(sh, (v) => v.toFixed(5)).join();
    if (key === this.skyKey) return;
    this.skyKey = key;
    const sum = [0, 0, 0];
    const n = 1024;
    for (let i = 0; i < n; i++) {
      const [px, py] = disc(...sample2(i, 9));
      const r = skyRadiance(sh, px, py, Math.sqrt(Math.max(0, 1 - px * px - py * py)));
      for (let c = 0; c < 3; c++) sum[c] += r[c] / n;
    }
    // e(up) of the folded SH: c0 + c2 + 2 c6
    for (let c = 0; c < 3; c++) this.skyScale[c] = sum[c] > 1e-6 ? Math.max(0, sh[c] + sh[6 + c] + 2 * sh[18 + c]) / sum[c] : 1;
  }

  /**
   * Chooses the light samples of pass `i` and draws their shadow maps for what is seen inside `view` (world mm, card plane).
   * `glows`: the sheets with what they let through (null when all are opaque).
   */
  pass(gl: THREE.WebGLRenderer, casters: THREE.Scene, s: Scene3D, i: number, view: Bounds2, glows: THREE.Scene | null = null, sky = 1): void {
    const { u } = this;
    this.calibrate(s.ambientSh);
    const lamps = s.lights.slice(0, MAX_SAMPLES - SKY_SAMPLES);
    const n = lamps.length + SKY_SAMPLES;
    const z0 = s.cardThicknessMm;
    const top = s.topMm + 0.5;
    const texel = Math.max(view.x1 - view.x0, view.y1 - view.y0) / TILE;
    // each pass shifts the maps by a part of a texel: their grid averages out
    const [jx, jy] = sample2(i, 21);
    const b = { x0: view.x0 - texel * (1 + jx), y0: view.y0 - texel * (1 + jy), x1: view.x1 + texel * (2 - jx), y1: view.y1 + texel * (2 - jy) };
    u.gdN.value = n;
    u.gdLamps.value = lamps.length;
    u.gdTexel.value = texel;
    u.gdOcc.value.set(s.rig.occ[0], -s.rig.occ[1], s.rig.occ[2], s.rig.occ[3]);
    const autoClear = gl.autoClear;
    gl.autoClear = false;
    for (let k = 0; k < n; k++) {
      if (k < lamps.length) this.lampSample(lamps[k], k, i);
      else {
        // (two well-spread halves of one sequence)
        const [px, py] = disc(...sample2(SKY_SAMPLES * i + k - lamps.length, 9));
        const pz = Math.sqrt(Math.max(0.0025, 1 - px * px - py * py));
        const r = skyRadiance(s.ambientSh, px, py, pz);
        // (its colour is the sky's where it was picked; `sky` draws only its direction in)
        u.gdPos.value[k].set(...skySpot(i, k - lamps.length, sky));
        u.gdCol.value[k].set((r[0] * this.skyScale[0]) / SKY_SAMPLES, (r[1] * this.skyScale[1]) / SKY_SAMPLES, (r[2] * this.skyScale[2]) / SKY_SAMPLES);
        u.gdFall.value[k].set(1, 0, 1, 0);
      }
      const P = u.gdPos.value[k];
      planeProjection(this.cam.projectionMatrix, P, b, z0, top, -1.5);
      this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
      u.gdMat.value[k].copy(this.cam.projectionMatrix);
      const cx = k % COLS, cy = Math.floor(k / COLS);
      u.gdTile.value[k].set(cx / COLS, cy / ROWS, 1 / COLS, 1 / ROWS);
      this.rt.viewport.set(cx * TILE, cy * TILE, TILE, TILE);
      this.rt.scissor.set(cx * TILE, cy * TILE, TILE, TILE);
      gl.setRenderTarget(this.rt);
      gl.clear(false, true, false);
      gl.render(casters, this.cam);
    }
    u.gdGlowOn.value = glows ? 1 : 0;
    if (glows) {
      const size = s.leaves ? 2 * GLOW : GLOW;
      if (this.glow?.width !== size) {
        this.glow?.dispose();
        this.glow = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
        this.glow.scissorTest = true;
        u.gdGlow.value = this.glow.texture;
      }
      const glow = this.glow!;
      const [x, y, z] = glowSpot(i);
      const P = { x, y, z, w: 0 };
      const was = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
      gl.setClearColor(0x000000, 0);
      const pages = s.leaves?.map((l) => ({ b: { x0: -1, y0: -l.heightMm - 1, x1: l.widthMm + 1, y1: 1 }, z0: 0, top: l.topMm + 0.5 })) ?? [{ b, z0, top }];
      pages.slice(0, MAX_LEAVES).forEach((q, k) => {
        planeProjection(this.cam.projectionMatrix, P, q.b, q.z0, q.top, -1.5);
        this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
        u.gdGlowMat.value[k].copy(this.cam.projectionMatrix);
        u.gdGlowTexel.value = Math.max(q.b.x1 - q.b.x0, q.b.y1 - q.b.y0) / GLOW;
        glow.viewport.set((k % 2) * GLOW, (k >> 1) * GLOW, GLOW, GLOW);
        glow.scissor.copy(glow.viewport);
        this.cam.layers.set(s.leaves ? k + 1 : 0);
        gl.setRenderTarget(glow);
        gl.clear(true, true, false);
        gl.render(glows, this.cam);
      });
      this.cam.layers.set(0);
      gl.setClearColor(was, alpha);
    }
    gl.autoClear = autoClear;
    this.send(gl);
  }

  /** After the last value of a pass is set: what the lit sheets are drawn with from here on. */
  private send(three: THREE.WebGLRenderer): void {
    const gl = three.getContext() as WebGL2RenderingContext;
    this.ubo ??= { gl, buffer: gl.createBuffer()! };
    packLight(this.u, this.block);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo.buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, this.block, gl.DYNAMIC_DRAW);
  }

  private lampSample(l: AreaLight3D, k: number, i: number): void {
    const { u } = this;
    const lz = Math.max(1e-3, l.direction[2]);
    u.gdPos.value[k].set(...lampSpot(l, k, i));
    if (l.position && l.falloff) u.gdFall.value[k].set(l.falloff.d2a2, l.falloff.a2, 1 / lz, l.falloff.tau);
    else u.gdFall.value[k].set(1, 0, 1 / lz, 0);
    u.gdCol.value[k].set(l.color[0], l.color[1], l.color[2]);
  }

  dispose(): void {
    this.glow?.dispose();
    this.rt.depthTexture?.dispose();
    this.rt.dispose();
    this.ubo?.gl.deleteBuffer(this.ubo.buffer);
    this.ubo = null;
  }
}

/**
 * World -> clip: along the ray to the light onto the plane z = z0 (x, y in `b`), depth = height, `top` nearest. P: lamp point (w 1) or
 * direction (w 0).
 */
export function planeProjection(m: THREE.Matrix4, P: { x: number; y: number; z: number; w: number }, b: Bounds2, z0: number, top: number, bottom: number): void {
  const sx = 2 / (b.x1 - b.x0), sy = 2 / (b.y1 - b.y0);
  const ox = -(b.x0 + b.x1) / (b.x1 - b.x0), oy = -(b.y0 + b.y1) / (b.y1 - b.y0);
  if (P.w < 0.5) {
    const kx = -P.x / P.z, ky = -P.y / P.z;
    const c = -2 / (top - bottom);
    m.set(sx, 0, sx * kx, ox - sx * kx * z0, 0, sy, sy * ky, oy - sy * ky * z0, 0, 0, c, 1 - c * bottom, 0, 0, 0, 1);
    return;
  }
  // w = (S - z) / (S - z0) with S = P.z; plane x times w = P.x (w - 1) + x
  const S = P.z, D = 1 / (S - z0);
  const wz = -D, w0 = S * D;
  const at = (z: number) => wz * z + w0;
  // clip z = a z + c with depth -1 at the top and +1 at the bottom
  const a = (-at(top) - at(bottom)) / (top - bottom);
  const c = at(bottom) - a * bottom;
  m.set(
    sx, 0, (sx * P.x + ox) * wz, sx * P.x * (w0 - 1) + ox * w0,
    0, sy, (sy * P.y + oy) * wz, sy * P.y * (w0 - 1) + oy * w0,
    0, 0, a, c,
    0, 0, wz, w0,
  );
}
