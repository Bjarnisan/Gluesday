/**
 * The app's Edge shadow (Finish.edgeOcclusion): the soft darkening along the foot of a piece. Sampled light alone gives paper of 0.1 mm
 * a shadow no wider than itself, which no picture of a card can show; real glued paper stands off a little, and the standard renderer
 * draws a ring for it. This is the same ring with the same laws (render/edgeOcclusion.ts), from a map of what lies on top where:
 * drawn once per picture, read by every lit surface (litMaterial.ts gdRingAt).
 */
import * as THREE from 'three';
import { edgeOcclusionGlsl, edgeOcclusionOn } from '../../render/edgeOcclusion';
import { planeProjection, type Bounds2, type LightUniforms } from './lighting';

const SIZE = 1536;

export interface RingLight {
  /** Strength: the setting times the look's trim. */
  k: number;
  /** The key's horizontal reach per mm of height (world, y up), and its softness 0..1. */
  tau: [number, number];
  soft: number;
}

const RING_FS = /* glsl */ `
uniform highp sampler2D tops;   // r height, g place in the stack (0 = nothing here), b how much of a ring it makes
uniform vec2 mmPerUv;
uniform vec4 light;             // tau x, tau y, softness, strength
varying vec2 at;
${edgeOcclusionGlsl()}
// (what hangs high above, as a leaf of an open card, makes no edge here: its shadow is a true one)
bool onTop(vec4 q, vec4 low) { return q.g > low.g + 0.5 && q.r > low.r + 0.005 && q.r < low.r + 5.0; }
vec2 spiral(float i, float n) { float a = 2.39996323 * i; return sqrt((i + 0.5) / n) * vec2(cos(a), sin(a)); }
void main() {
  // the lower side of a step, up to one texel into the upper sheet: what is between two texels then never mixes with 'no ring'
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 low = texelFetch(tops, p, 0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec4 q = texelFetch(tops, clamp(p + ivec2(x, y), ivec2(0), textureSize(tops, 0) - 1), 0);
    if (q.g < low.g) low = q;
  }
  gl_FragColor = vec4(0.0, low.r, 0.0, 1.0);
  if (low.g < 0.5) return;      // beside the card: the table has the true shadow
  float n = 0.0, h = 0.0, k = 0.0;
  for (int i = 0; i < 20; i++) {
    vec2 o = spiral(float(i), 20.0);
    vec4 q = textureLod(tops, at + o * (EO_RCAP + 0.3) / mmPerUv, 0.0);
    if (onTop(q, low)) {
      float w = 1.2 - length(o);
      n += w; h += w * (q.r - low.r); k += w * q.b;
    }
  }
  if (n <= 0.0) return;
  h /= n; k /= n;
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
  private key = '';
  private cam = new THREE.Camera();
  private scene = new THREE.Scene();
  private mat = new THREE.ShaderMaterial({
    uniforms: { tops: { value: null }, mmPerUv: { value: new THREE.Vector2() }, light: { value: new THREE.Vector4() } },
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
    return this.tops ? SIZE * SIZE * (8 + 4 + 4) : 0;
  }

  /**
   * Draws the ring for what is seen in `b`, unless `key` says it is there already. `casters`: the sheets' shadow casters, set to write
   * their height and place (SheetSet.asTops).
   */
  update(gl: THREE.WebGLRenderer, key: string, l: RingLight, b: Bounds2, z0: number, top: number, casters: (draw: (s: THREE.Scene) => void) => void): void {
    const { u } = this;
    u.gdRingOn.value = edgeOcclusionOn(l.k) ? 1 : 0;
    if (!u.gdRingOn.value) return;
    const all = `${key}|${[b.x0, b.y0, b.x1, b.y1, l.k, ...l.tau, l.soft].map((v) => v.toFixed(4)).join()}`;
    if (all === this.key) return;
    this.key = all;
    const target = (type: THREE.TextureDataType, format: THREE.PixelFormat, filter: THREE.MagnificationTextureFilter, depthBuffer: boolean) =>
      new THREE.WebGLRenderTarget(SIZE, SIZE, { type, format, minFilter: filter, magFilter: filter, depthBuffer, generateMipmaps: false });
    this.tops ??= target(THREE.HalfFloatType, THREE.RGBAFormat, THREE.NearestFilter, true);
    this.ring ??= target(THREE.HalfFloatType, THREE.RGFormat, THREE.LinearFilter, false);
    planeProjection(this.cam.projectionMatrix, { x: 0, y: 0, z: 1, w: 0 }, b, z0, top + 0.5, -1.5);
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    const was = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.setClearColor(0x000000, 0);
    gl.setRenderTarget(this.tops);
    gl.clear(true, true, false);
    casters((s) => gl.render(s, this.cam));
    const m = this.mat.uniforms;
    m.tops.value = this.tops.texture;
    m.mmPerUv.value.set(b.x1 - b.x0, b.y1 - b.y0);
    m.light.value.set(l.tau[0], l.tau[1], l.soft, l.k);
    gl.setRenderTarget(this.ring);
    gl.render(this.scene, this.cam);
    gl.setClearColor(was, alpha);
    gl.autoClear = auto;
    u.gdRing.value = this.ring.texture;
    u.gdRingBox.value.set(b.x0, b.y0, 1 / (b.x1 - b.x0), 1 / (b.y1 - b.y0));
  }

  dispose(): void {
    this.tops?.dispose();
    this.ring?.dispose();
    this.mat.dispose();
    this.quad.geometry.dispose();
  }
}
