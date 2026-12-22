/**
 * The app's Edge shadow (Finish.edgeOcclusion): the soft darkening along the foot of a piece. Sampled light alone gives paper of 0.1 mm
 * a shadow no wider than itself, which no picture of a card can show; real glued paper stands off a little, and the standard renderer
 * draws a ring for it. This is the same ring with the same laws (render/edgeOcclusion.ts), from a map of what lies on top where:
 * drawn once per picture, read by every lit surface (litMaterial.ts gdRingAt). The pages of a folded card have a tile each, drawn as
 * the page lies flat: turning a page changes nothing in it but the side the light comes from.
 */
import * as THREE from 'three';
import { edgeOcclusionGlsl, edgeOcclusionOn } from '../../render/edgeOcclusion';
import type { Scene3D } from '../scene3d';
import { MAX_LEAVES, planeProjection, type Bounds2, type LightUniforms } from './lighting';

const SIZE = 1536;
/** Of one page of a folded card. */
const PAGE = 1024;

export interface RingLight {
  /** Strength: the setting times the look's trim. */
  k: number;
  /** Direction to the key (world, y up), and its softness 0..1. */
  dir: [number, number, number];
  soft: number;
}

/** One flat stack: the whole card, or a page of a folded one. */
export interface Face {
  /** The same string = the same things on it. */
  key: string;
  /** The key's horizontal reach per mm of height, on this face. */
  tau: [number, number];
  b: Bounds2;
  z0: number;
  top: number;
}

/**
 * The faces of a scene: what is seen of the card (`view`), or every page of a folded one. `films`: changes when a painted film does.
 */
export function facesOf(s: Scene3D, l: RingLight, view: Bounds2, films: string): Face[] {
  // (a lamp behind the page or level with it shines along it, no further than this)
  const tau = (x: number, y: number, z: number, least: number): [number, number] => [x / Math.max(z, least), y / Math.max(z, least)];
  const [x, y, z] = l.dir;
  if (!s.leaves) return [{ key: `${s.version}|${films}`, tau: tau(x, y, z, 0.05), b: view, z0: s.cardThicknessMm, top: s.topMm }];
  return s.leaves.map((q) => {
    const on = (r: number) => q.toLeaf[3 * r] * x + q.toLeaf[3 * r + 1] * y + q.toLeaf[3 * r + 2] * z;
    return { key: `${q.key}|${films}`, tau: tau(on(0), on(1), on(2), 0.25), b: { x0: -1, y0: -q.heightMm - 1, x1: q.widthMm + 1, y1: 1 }, z0: 0, top: q.topMm };
  });
}

const RING_FS = /* glsl */ `
uniform highp sampler2D tops;   // r height, g place in the stack (0 = nothing here), b how much of a ring it makes, a its colour (look.ts casterFor)
uniform vec2 mmPerUv;
uniform vec2 corner;            // of the tile it draws, pixels
uniform vec4 light;             // tau x, tau y, softness, strength
varying vec2 at;
${edgeOcclusionGlsl()}
// (what hangs high above, as a leaf of an open card, makes no edge here: its shadow is a true one)
bool onTop(vec4 q, vec4 low) { return q.g > low.g + 0.5 && q.r > low.r + 0.005 && q.r < low.r + 5.0; }
vec3 colourOf(float a) { return pow(vec3(mod(a, 12.0), mod(floor(a / 12.0), 12.0), floor(a / 144.0)) / 11.0, vec3(2.0)); }
vec2 spiral(float i, float n) { float a = 2.39996323 * i; return sqrt((i + 0.5) / n) * vec2(cos(a), sin(a)); }
void main() {
  // the lower side of a step, up to one texel into the upper sheet: what is between two texels then never mixes with 'no ring'
  ivec2 p = ivec2(gl_FragCoord.xy - corner);
  vec4 low = texelFetch(tops, p, 0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec4 q = texelFetch(tops, clamp(p + ivec2(x, y), ivec2(0), textureSize(tops, 0) - 1), 0);
    if (q.g < low.g) low = q;
  }
  gl_FragColor = vec4(0.0, low.r, 0.0, 0.0);
  if (low.g < 0.5) return;      // beside the card: the table has the true shadow
  float n = 0.0, h = 0.0, k = 0.0;
  vec3 rgb = vec3(0.0);
  for (int i = 0; i < 20; i++) {
    vec2 o = spiral(float(i), 20.0);
    vec4 q = textureLod(tops, at + o * (EO_RCAP + 0.3) / mmPerUv, 0.0);
    if (onTop(q, low)) {
      float w = 1.2 - length(o);
      n += w; h += w * (q.r - low.r); k += w * q.b; rgb += w * colourOf(q.a);
    }
  }
  if (n <= 0.0) return;
  h /= n; k /= n; rgb /= n;
  // light that still gets in here has bounced off the piece beside it: its colour without its lightness (the third channel follows)
  gl_FragColor.ba = (rgb - dot(rgb, vec3(0.2126, 0.7152, 0.0722))).rb;
  float R = eoR(h);
  vec2 lean = eoDir(light.xy) * eoShiftMm(h, light.z, length(light.xy));
  float c = 0.0, c0 = 0.0;
  for (int i = 0; i < 40; i++) {
    vec2 o = at + spiral(float(i), 40.0) * R / mmPerUv;
    vec4 a = textureLod(tops, o, 0.0), b = textureLod(tops, o + lean / mmPerUv, 0.0);
    if (onTop(a, low)) c0 += 1.0 / 40.0;
    if (onTop(b, low)) c += 1.0 / 40.0;
  }
  // (a high step already has much of this from the sampled sky)
  float ao = eoAoFloor(eoAo(c, h, light.w * k), c0, h, light.w * k);
  gl_FragColor.r = ao * (1.0 - 0.4 * smoothstep(0.3, 1.5, h));
}`;

export class EdgeRing {
  private tops: THREE.WebGLRenderTarget | null = null;
  private ring: THREE.WebGLRenderTarget | null = null;
  private keys: string[] = [];
  private cam = new THREE.Camera();
  private scene = new THREE.Scene();
  private mat = new THREE.ShaderMaterial({
    uniforms: { tops: { value: null }, mmPerUv: { value: new THREE.Vector2() }, corner: { value: new THREE.Vector2() }, light: { value: new THREE.Vector4() } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: RING_FS,
    depthTest: false, depthWrite: false,
  });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);

  constructor(private u: LightUniforms) {
    this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  get bytes(): number {
    return this.tops && this.ring ? this.tops.width ** 2 * (8 + 4) + this.ring.width ** 2 * 8 : 0;
  }

  /**
   * Draws the ring of each face that is not there already. `leaves`: they are the pages of a folded card. `casters`: the sheets' shadow
   * casters, set to write their height and place (SheetSet.asTops).
   */
  update(gl: THREE.WebGLRenderer, l: Omit<RingLight, 'dir'>, faces: Face[], leaves: boolean, casters: (draw: (s: THREE.Scene) => void) => void): void {
    const { u } = this;
    u.gdRingOn.value = edgeOcclusionOn(l.k) ? 1 : 0;
    if (!u.gdRingOn.value) return;
    const size = leaves ? PAGE : SIZE;
    if (this.tops?.width !== size) {
      this.free();
      this.keys = [];
    }
    // (a turning page: its side to the light in coarse steps, so that it is not drawn anew for each picture)
    const keys = faces.slice(0, MAX_LEAVES).map(({ key, b, tau }) => `${key}|${[b.x0, b.y0, b.x1, b.y1, l.k, l.soft].map((v) => v.toFixed(4)).join()}|${tau.map((v) => v.toFixed(leaves ? 1 : 4)).join()}`);
    if (keys.every((k, i) => k === this.keys[i])) return;
    const target = (size: number, type: THREE.TextureDataType, format: THREE.PixelFormat, filter: THREE.MagnificationTextureFilter, depthBuffer: boolean) =>
      new THREE.WebGLRenderTarget(size, size, { type, format, minFilter: filter, magFilter: filter, depthBuffer, generateMipmaps: false });
    this.tops ??= target(size, THREE.HalfFloatType, THREE.RGBAFormat, THREE.NearestFilter, true);
    this.ring ??= target(leaves ? 2 * size : size, THREE.HalfFloatType, THREE.RGBAFormat, THREE.LinearFilter, false);
    const was = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.setClearColor(0x000000, 0);
    const { tops, ring } = this;
    const m = this.mat.uniforms;
    m.tops.value = tops.texture;
    keys.forEach((key, i) => {
      if (key === this.keys[i]) return;
      const { b, z0, top, tau } = faces[i];
      planeProjection(this.cam.projectionMatrix, { x: 0, y: 0, z: 1, w: 0 }, b, z0, top + 0.5, -1.5);
      this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
      this.cam.layers.set(leaves ? i + 1 : 0);
      gl.setRenderTarget(tops);
      gl.clear(true, true, false);
      casters((s) => gl.render(s, this.cam));
      this.cam.layers.set(0);
      m.mmPerUv.value.set(b.x1 - b.x0, b.y1 - b.y0);
      m.light.value.set(tau[0], tau[1], l.soft, l.k);
      m.corner.value.set((i % 2) * size, (i >> 1) * size);
      ring.viewport.set(m.corner.value.x, m.corner.value.y, size, size);
      gl.setRenderTarget(ring);
      gl.render(this.scene, this.cam);
      u.gdRingBox.value[i].set(b.x0, b.y0, 1 / (b.x1 - b.x0), 1 / (b.y1 - b.y0));
    });
    this.keys = keys;
    gl.setClearColor(was, alpha);
    gl.autoClear = auto;
    u.gdRing.value = ring.texture;
  }

  private free(): void {
    this.tops?.dispose();
    this.ring?.dispose();
    this.tops = this.ring = null;
  }

  dispose(): void {
    this.free();
    this.mat.dispose();
    this.quad.geometry.dispose();
  }
}
