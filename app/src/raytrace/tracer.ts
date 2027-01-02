/**
 * Progressive path tracer on WebGPU compute. Browsers do not expose the graphics card's ray-tracing cores (WebGPU has
 * only open proposals for that, December 2026), so rays walk our own BVH in a compute shader.
 *
 *   const t = await RayTracer.create();
 *   t.setScene(scene, w, h);
 *   while (t.samples < 256) await t.step(30);
 *   const px = await t.readPixels(true);
 */
import { noteGpuDeviceLost } from '../gpu/loss';
import { gutterFor, packAtlas, withGutter, type AtlasSlot } from './atlas';
import { packSheets, type PackedSheets } from './pack';
import { flatWhite, luminance, type RtCamera, type RtMaterial, type RtScene, type RtTexture } from './scene';
import { smoothedReady } from './smoothed';
import { SHARED_LAYERS, ownLevels, paperLevels, paperLevelsFrom } from './paper';
import { drawnOnce, feltTone, warmSpecks } from '../three/material/paperTiles';
import { FORM_CELLS } from '../three/material/textures';
import type { PaperTypeId } from '../model/types';
import { breathe, heavy } from './photo/heavy';
import { PHOTO_PRESENT_WGSL } from './photo/wgsl';
import { matsFrom, PhotoMatter } from './matter/photoMatter';
import { photoMaterial } from './matter/table';
import { missing, NEEDS, type Need } from './photo/needs';
import { Pieces } from './photo/pieces';
import type { Quality } from './quality';
import { wayOf, type Way } from './search';
import { Walks } from './walks';
import { TEST_SWITCHES } from '../testSwitches';
import { fitOf, halvesOf, limitsOf, liveTooBig, splitAt, SPLIT_STORAGE_BUFFERS, TOO_BIG, type Limits } from './fit';
import { denoiseWgsl, HAND_VEC4S, LIGHT_FLOATS, MATERIAL_FLOATS, MAX_LIGHTS, PARAMS_BYTES, PRESENT_WGSL, traceWgsl } from './shaders';

export interface TraceOptions {
  bounces: number;
  /** How deep inside its own sheet a new ray starts, mm (shaders.ts STARTING RAYS). */
  sinkMm: number;
  /** Debug: everything white and opaque. */
  white: boolean;
}
export const DEFAULT_TRACE: TraceOptions = { bounces: 12, sinkMm: 0.015, white: false };

/** Bits that go with the material number of a triangle, by material (pack.ts). */
export const sheetFlags = (materials: readonly RtMaterial[]): number[] =>
  materials.map((m) => (m.film ? FILM_BIT + (m.film.shadow ? FILM_SHADE_BIT : 0) : m.body || m.gel || (m.opacity ?? 1) < 1 ? FILM_BIT + FILM_SHADE_BIT : 0));

/** Pictures that are on the graphics card already (RayTracer.pictures). */
export interface Pictures {
  atlas: GPUTexture;
  slots: AtlasSlot[];
  pages: number;
}

export interface UploadStats {
  triangles: number;
  nodes: number;
  bvhDepth: number;
  flattenMs: number;
  bvhMs: number;
  textureMs: number;
  totalMs: number;
  atlasPages: number;
  sceneBytes: number;
  imageBytes: number;
}

export class RayTraceUnavailable extends Error {}

/** A picture under way, kept off the graphics card (RayTracer.keep). `samples` 0 = nothing usable in it. */
export interface Kept {
  samples: number;
  parts: Uint8Array<ArrayBuffer>[];
}
/** Bytes that are brought back from the graphics card at a time. */
const PART = 32 << 20;
/** ... and taken there. */
const UPLOAD = 8 << 20;
/** Memory for them; none if this computer has not enough left (the picture is then not kept). */
const roomFor = (sizes: number[]): Uint8Array<ArrayBuffer>[] => {
  try {
    return sizes.map((n) => new Uint8Array(n));
  } catch {
    return [];
  }
};

const PAGE = 4096;
/** Where the materials start in the scene buffer: after the lamps and the 9 room coefficients. */
const HAND_AT = MAX_LIGHTS * LIGHT_FLOATS + 9 * 4;
const MATS_AT = HAND_AT + HAND_VEC4S * 4;
/** Bits of a triangle's material number (FILM and FILM_SHADE in shaders.ts). */
const FILM_BIT = 0x80000000, FILM_SHADE_BIT = 0x40000000;

const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
/** A number >= 0 as a 16-bit float (too small becomes 0, too large the largest). */
export function half(v: number): number {
  F32[0] = Math.min(65504, v);
  const e = (U32[0] >>> 23) - 112;
  return e <= 0 ? 0 : (e << 10) | ((U32[0] >>> 13) & 1023);
}

/** Null when WebGPU works here, else the reason in plain words. */
export async function webgpuProblem(): Promise<string | null> {
  if (typeof navigator === 'undefined' || !navigator.gpu) return 'This browser has no WebGPU, which ray tracing needs. Use a current Edge or Chrome.';
  const a = await navigator.gpu.requestAdapter();
  if (!a) return 'No graphics card is available for ray tracing.';
  if (a.info.isFallbackAdapter) return 'Ray tracing needs a graphics card, and only software drawing is available here.';
  return null;
}

export class RayTracer {
  /** The speed test (raytest/) sees here what every tracer is given. */
  static watch: ((scene: RtScene, opts: Partial<TraceOptions>, needs: ReadonlySet<Need>) => void) | null = null;
  /** Samples per pixel in the picture so far. */
  samples = 0;
  stats: UploadStats | null = null;
  width = 0;
  height = 0;
  /** Set when the device is lost: the tracer cannot be used any more. */
  lost: string | null = null;
  /** What the graphics card said when it refused work (a binding too large, out of memory): what it draws then is not to be kept. */
  failed: string | null = null;
  /** Error scopes round the upload, the bind group and the first pass of a photo: still to be read. */
  private scoped = false;
  /** What the graphics card here may bind: as the last tracer found it, else asked. */
  private static known: Limits | null = null;
  static async limitsHere(): Promise<Limits> {
    return (RayTracer.known ??= limitsOf((await navigator.gpu.requestAdapter())!.limits));
  }
  /** A measuring knob (tests, and ?splittris=N in a test build): every photo tracer in halves, at this triangle (fit.ts), whatever the size. */
  static splitAnyway: number | null = TEST_SWITCHES && typeof location !== 'undefined' ? Number(/[?&]splittris=(\d+)(&|$)/.exec(location.search)?.[1]) || null : null;
  onLost: (() => void) | null = null;
  private opts: TraceOptions = DEFAULT_TRACE;
  private scene: RtScene | null = null;
  private exposure = 1;
  private sceneRes: { destroy(): void }[] = [];
  private lookRes: { destroy(): void }[] = [];
  private lookBytes = 0;
  private room: GPUTexture | null = null;
  private imageRes: GPUBuffer[] = [];
  private bufs: { nodes: GPUBuffer; tris: GPUBuffer; attrs: GPUBuffer; more: [GPUBuffer, GPUBuffer] | null; scn: GPUBuffer; atlas: GPUTexture; room: GPUTexture; sky: GPUBuffer | null } | null = null;
  private img: { acc: GPUBuffer; aux: GPUBuffer; a: GPUBuffer | null; b: GPUBuffer | null } | null = null;
  private bind: GPUBindGroup | null = null;
  private readonly matter: PhotoMatter | null = null;
  private readonly params: GPUBuffer;
  private paper: GPUTexture;
  /** Papers with a structure of their own that `paper` holds, behind what all share, and how wide their clouds are, mm. */
  private owns = new Map<PaperTypeId, number>();
  private readonly paperSampler: GPUSampler;
  private row = 0;
  private spp = 1;
  /** Photo: where in the row the next piece starts, and how the work is cut: the light, the filter, the camera. */
  private col = 0;
  private cut: Record<'light' | 'filter' | 'camera', Pieces> | null = null;
  /** Photo: the scene is still on its way to the graphics card. */
  private fresh = false;
  /** Photo: true = the picture is not wanted any more; what is being made of it is left as it is. */
  halt: (() => boolean) | null = null;
  /** Photo: the filtered picture that is still good, and for how many samples. */
  private smooth: { of: number; row: number; epoch: number; buffer: GPUBuffer } | null = null;
  /** Measured speed, pixel samples per ms; sizes the next dispatch. */
  private rate = 20000;
  /** Bumped by every restart; a step that was under way when it changed does not count. */
  private epoch = 0;

  private constructor(
    readonly device: GPUDevice,
    readonly adapterName: string,
    private readonly tracePipe: GPUComputePipeline,
    private readonly denoisePipe: GPUComputePipeline,
    private readonly presentPipe: GPURenderPipeline,
    private readonly sampler: GPUSampler,
    readonly quality: Quality,
    /** Photo: what its shader knows. */
    private readonly needs: ReadonlySet<Need>,
    private readonly way: Way,
    /** Way 'ahead'. */
    private readonly walks: Walks | null,
    /** What one binding may hold, and how many storage buffers a stage may bind (fit.ts). */
    readonly limits: Limits,
    /** Photo: the triangles and their attributes in two halves from this one on (shaders.ts splitTris); null = in one each. */
    readonly split: number | null = null,
  ) {
    device.addEventListener('uncapturederror', (e) => {
      const m = (e as GPUUncapturedErrorEvent).error?.message || 'an error';
      console.warn('ray tracing: the graphics card refused', m);
      this.failed ??= m;
    });
    if (quality === 'photo') {
      this.matter = new PhotoMatter(device);
      this.rate = 500; // (a photo's sample costs many times a live one: do not start with a slice as large)
    }
    this.params = device.createBuffer({ size: PARAMS_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.paperSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    this.paper = this.paperTexture(paperLevels());
    void device.lost.then((i) => {
      if (i.reason === 'destroyed') return;
      this.lost = i.message || 'the graphics device was lost';
      noteGpuDeviceLost();
      this.onLost?.();
    });
  }

  /** `needs`: what the photo's shader must know (photo/needs.ts); a card that needs more is another tracer. `way`: search.ts. */
  static async create(quality: Quality = 'live', needs: ReadonlySet<Need> = new Set(NEEDS), way: Way = wayOf(quality), split = false): Promise<RayTracer> {
    const problem = await webgpuProblem();
    if (problem) throw new RayTraceUnavailable(problem);
    const adapter = (await navigator.gpu.requestAdapter())!;
    const L = adapter.limits, limits = (RayTracer.known = limitsOf(L));
    split ||= RayTracer.splitAnyway !== null && quality === 'photo';
    if (split && limits.buffers < SPLIT_STORAGE_BUFFERS) throw new RayTraceUnavailable(TOO_BIG);
    const at = split ? (RayTracer.splitAnyway ?? splitAt(limits.binding)) : null;
    const device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: limits.binding, maxBufferSize: Math.min(L.maxBufferSize, 1 << 30),
        // (two more for the halves; every other tracer asks for what it always asked for)
        ...(split ? { maxStorageBuffersPerShaderStage: SPLIT_STORAGE_BUFFERS } : {}),
      },
    });
    // (a photo's textures are seconds of work: beside the page, while the driver builds the shaders)
    const textures = quality === 'photo' ? Promise.all([matsFrom((n) => heavy('mat', { n }), breathe), paperLevelsFrom(() => heavy('paper', {}))]) : null;
    const mod = async (code: string, label: string): Promise<GPUShaderModule> => {
      const m = device.createShaderModule({ code, label });
      const bad = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
      if (bad.length) throw new Error(`${label}: ${bad.map((x) => `${x.lineNum}:${x.linePos} ${x.message}`).join('\n')}`);
      return m;
    };
    const [t, d, p] = await Promise.all([mod(traceWgsl(quality, needs, way, at ?? undefined), 'trace'), mod(denoiseWgsl(quality), 'denoise'), mod(quality === 'photo' ? PHOTO_PRESENT_WGSL : PRESENT_WGSL, 'present')]);
    const [tp, dp, pp] = await Promise.all([
      device.createComputePipelineAsync({ layout: 'auto', compute: { module: t, entryPoint: 'main' } }),
      device.createComputePipelineAsync({ layout: 'auto', compute: { module: d, entryPoint: 'main' } }),
      device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: p, entryPoint: 'vs' }, fragment: { module: p, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] }, primitive: { topology: 'triangle-list' } }),
    ]);
    await Promise.all([textures, smoothedReady()]);
    const i = adapter.info;
    return new RayTracer(device, [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' '), tp, dp, pp, device.createSampler({ magFilter: 'linear', minFilter: 'linear' }), quality, needs, way, quality === 'photo' && way === 'ahead' ? await Walks.create(device) : null, limits, at);
  }

  /** Uploads the scene and restarts. `ready`: what of it was made beforehand, off the main thread or bit by bit. */
  setScene(scene: RtScene, width: number, height: number, opts: Partial<TraceOptions> = {}, ready: { sheets?: PackedSheets; pictures?: Pictures } = {}): UploadStats {
    const dev = this.device;
    const t0 = performance.now();
    RayTracer.watch?.(scene, opts, this.needs);
    if (scene.lights.length + (scene.rigLights?.length ?? 0) > MAX_LIGHTS) throw new Error(`At most ${MAX_LIGHTS} lamps`);
    const lacks = this.quality === 'photo' ? missing(this.needs, scene.materials) : [];
    if (lacks.length) throw new Error(`This shader was built without: ${lacks.join(', ')}`); // (never a picture with something left out)
    this.sceneRes.forEach((r) => r.destroy());
    this.sceneRes = [];
    const p = ready.sheets ?? packSheets(scene.meshes, sheetFlags(scene.materials), this.way);
    // (what cannot be bound is known now, before anything is drawn: never a picture of nothing)
    const fit = fitOf({ nodes: p.nodes.byteLength, tris: p.tris.byteLength, attrs: p.attrs.byteLength }, this.limits);
    if (fit === 'too big' || (fit === 'split' && this.split === null)) throw new Error(this.quality === 'photo' ? TOO_BIG : liveTooBig(fit === 'split'));
    if (this.quality === 'photo') this.openScopes();

    const store = (data: ArrayBuffer | Float32Array<ArrayBuffer>): GPUBuffer => {
      const b = this.store(data);
      this.sceneRes.push(b);
      return b;
    };
    const look = this.lookOf(scene, ready.pictures);
    this.lookRes.forEach((r) => r.destroy());
    this.lookRes = [look.scn, look.atlas, look.room];
    if (this.quality === 'photo' && !scene.sky) throw new Error('A photo needs a room (scene.sky)');
    this.lookBytes = look.bytes;
    const halves = this.split !== null ? halvesOf(p, this.split) : null;
    this.bufs = {
      nodes: store(p.nodes), tris: store(halves?.tris[0] ?? p.tris), attrs: store(halves?.attrs[0] ?? p.attrs), more: halves && [store(halves.tris[1]), store(halves.attrs[1])], scn: look.scn, atlas: look.atlas, room: look.room, sky: scene.sky && this.quality === 'photo' ? store(scene.sky.table) : null };
    this.scene = scene;
    this.fresh = this.quality === 'photo';
    this.topMm = p.topMm;
    this.exposure = scene.exposure ?? 1 / Math.max(1e-9, luminance(flatWhite(scene, [scene.view.x + scene.view.width / 2, scene.view.y + scene.view.height / 2, 0])));
    this.opts = { ...DEFAULT_TRACE, ...opts };
    this.resize(width, height);
    this.stats = {
      triangles: p.count, nodes: p.nodeCount, bvhDepth: p.depth, flattenMs: p.flattenMs, bvhMs: p.bvhMs, textureMs: look.textureMs, totalMs: performance.now() - t0,
      atlasPages: look.pages, sceneBytes: p.nodes.byteLength + p.tris.byteLength + p.attrs.byteLength + look.bytes, imageBytes: width * height * 48,
    };
    return this.stats;
  }

  /** The same sheets with other pictures on them (sharper films after a zoom). Follow with setView. */
  setLook(scene: Pick<RtScene, 'materials' | 'textures' | 'room'>): void {
    if (!this.scene || !this.bufs || !this.stats) throw new Error('setScene first');
    if (scene.materials.length !== this.materialCount) throw new Error('setLook: other sheets');
    this.scene = { ...this.scene, materials: scene.materials, textures: scene.textures, room: scene.room };
    const look = this.lookOf(this.scene);
    this.stats.sceneBytes += look.bytes - this.lookBytes;
    this.lookBytes = look.bytes;
    this.stats.atlasPages = look.pages;
    this.bufs.scn = look.scn;
    this.bufs.atlas = look.atlas;
    this.bufs.room = look.room;
    this.lookRes.forEach((r) => r.destroy());
    this.lookRes = [look.scn, look.atlas, look.room];
  }

  /** The same scene with its lamps elsewhere. Follow with setView. */
  setLights(lights: RtScene['lights'], rigLights: RtScene['rigLights']): void {
    if (!this.scene || !this.bufs) throw new Error('setScene first');
    this.scene = { ...this.scene, lights, rigLights };
    const head = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS);
    this.lightsInto(head, this.scene);
    this.device.queue.writeBuffer(this.bufs.scn, 0, head);
  }

  get materialCount(): number {
    return this.scene?.materials.length ?? 0;
  }

  private store(data: ArrayBuffer | Float32Array<ArrayBuffer>): GPUBuffer {
    const b = this.device.createBuffer({ size: Math.max(64, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    // (a photo: in parts, each on its way by itself, so that no upload is a long piece of work either)
    if (this.quality === 'photo') {
      const all = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      for (let o = 0; o < all.length; o += UPLOAD) (this.device.queue.writeBuffer(b, o, all.subarray(o, o + UPLOAD)), this.device.queue.submit([]));
    } else this.device.queue.writeBuffer(b, 0, data);
    return b;
  }

  /** Brings pictures to the graphics card, one a step, for a caller that lets the page breathe in between. */
  *pictures(textures: RtTexture[]): Generator<void, Pictures> {
    const { slots, pages } = packAtlas(textures, PAGE);
    const atlas = this.device.createTexture({ size: [PAGE, textures.length ? PAGE : 1, Math.max(1, pages)].map((x, k) => (k === 0 && !textures.length ? 1 : x)), format: 'rgba8unorm-srgb', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    for (const [k, t] of textures.entries()) {
      const gx = gutterFor(t.width, PAGE), gy = gutterFor(t.height, PAGE), w = t.width + 2 * gx, h = t.height + 2 * gy;
      const data = withGutter(t, gx, gy), rows = this.quality === 'photo' ? Math.max(1, Math.floor(UPLOAD / (w * 4))) : h;
      for (let y = 0; y < h; y += rows) {
        this.device.queue.writeTexture({ texture: atlas, origin: [slots[k].x - gx, slots[k].y - gy + y, slots[k].page] }, data, { offset: y * w * 4, bytesPerRow: w * 4 }, [w, Math.min(rows, h - y)]);
        if (this.quality === 'photo') this.device.queue.submit([]); // (each on its way by itself: else all of them wait for the first piece of work, and make it a long one)
      }
      yield;
    }
    return { atlas, slots, pages };
  }

  private paperTexture(levels: Uint8Array<ArrayBuffer>[][]): GPUTexture {
    const texture = this.device.createTexture({ size: [1024, 1024, levels.length], mipLevelCount: levels[0].length, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    levels.forEach((l, layer) => l.forEach((data, mipLevel) => {
      const n = 1024 >> mipLevel;
      this.device.queue.writeTexture({ texture, mipLevel, origin: [0, 0, layer] }, data, { bytesPerRow: n * 4 }, [n, n]);
    }));
    return texture;
  }

  /** Papers with a structure of their own: theirs is added when a card first has one. */
  private bringOwn(materials: readonly RtMaterial[]): void {
    const more = new Map<PaperTypeId, number>();
    for (const { paper: p } of materials) if (p?.own && !this.owns.has(p.own)) more.set(p.own, p.form.tileMm / FORM_CELLS);
    if (!more.size) return;
    this.owns = new Map([...this.owns, ...more]);
    const old = this.paper;
    this.paper = this.paperTexture([...paperLevels(), ...[...this.owns].flatMap(([id, mm]) => ownLevels(id, mm))]);
    old.destroy();
  }

  /** The lamps as the shader reads them, at the front of `scn`. */
  private lightsInto(scn: Float32Array, scene: RtScene): void {
    let power = 0;
    scene.rigLights?.forEach((l, k) => {
      const w = Math.max(1e-9, luminance(l.color));
      power += w;
      const f = l.falloff;
      scn.set([...(l.position ?? [0, 0, 0]), w, l.radius, f?.d2a2 ?? 1, f?.a2 ?? 0, 1, f?.tau ?? 0, Math.max(1e-3, l.direction[2]), 0, l.position ? 1 : 2, ...l.direction, 0, ...l.color, 0], (scene.lights.length + k) * LIGHT_FLOATS);
    });
    scene.lights.forEach((l, k) => {
      const o = k * LIGHT_FLOATS;
      const area = 4 * Math.hypot(...l.u) * Math.hypot(...l.v);
      const w = Math.max(1e-9, luminance(flatWhite({ lights: [l], env: { zenith: [0, 0, 0], horizon: [0, 0, 0] } }, [scene.view.x + scene.view.width / 2, scene.view.y + scene.view.height / 2, 0])));
      power += w;
      // (last: the beam of a flash, and in the first lamp where that flash is, as -1, -2...: shaders.ts lead)
      scn.set([...l.center, w, ...l.u, area, ...l.v, 0, ...l.dir, l.shape ?? 0, ...l.radiance, l.beam ?? (k ? 0 : -Math.max(0, scene.lights.findIndex((x) => x.beam)))], o);
    });
    this.lightPower = power;
  }

  /** Lamps, room, materials and their pictures, uploaded. */
  private lookOf(scene: RtScene, ready?: Pictures): { scn: GPUBuffer; atlas: GPUTexture; room: GPUTexture; pages: number; bytes: number; textureMs: number } {
    const dev = this.device;
    const t3 = performance.now();
    let made = ready;
    for (const todo = this.pictures(scene.textures); !made; ) {
      const r = todo.next();
      if (r.done) made = r.value;
    }
    const { atlas, slots, pages } = made;
    const t4 = performance.now();

    const seen = this.quality === 'photo' ? scene.sky : scene.room; // (what mirrors see, or the whole room as a light)
    const side = seen?.size ?? 1;
    const room = dev.createTexture({ size: [side, side], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    if (seen) dev.queue.writeTexture({ texture: room }, Uint16Array.from(seen.data, half), { bytesPerRow: side * 8 }, [side, side]);

    // (behind the materials, for a card that stands: how the page each is on lies, photo/wgsl.ts A CARD THAT STANDS)
    const count = scene.materials.length, standing = this.needs.has('leaf') && this.quality === 'photo';
    const scn = new Float32Array(MATS_AT + (standing ? 2 : 1) * count * MATERIAL_FLOATS);
    if (standing) {
      const numbers = new Map<readonly number[], number>();
      scene.materials.forEach(({ leaf }, k) => {
        if (leaf && !numbers.has(leaf)) numbers.set(leaf, numbers.size + 1);
        const [a, b, c] = [0, 4, 8].map((i) => (leaf ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]).slice(i, i + 4)), o = MATS_AT + (count + k) * MATERIAL_FLOATS;
        scn.set([...a, ...b], o);
        scn.set([...c, leaf ? numbers.get(leaf)! : 0], o + 16);
      });
    }
    const scnI = new Int32Array(scn.buffer);
    if (scene.env.sh) for (let i = 0; i < 9; i++) scn.set(scene.env.sh.subarray(i * 3, i * 3 + 3), MAX_LIGHTS * LIGHT_FLOATS + i * 4);
    this.lightsInto(scn, scene);
    if (scene.shade) scn.set(scene.shade, HAND_AT);
    this.bringOwn(scene.materials);
    this.matter?.setMaterials(scene.materials, (i) => [slots[i].x / PAGE, slots[i].y / PAGE, scene.textures[i].width / PAGE, scene.textures[i].height / PAGE, slots[i].page]);
    this.walks?.setMaterials(scene.materials);
    scene.materials.forEach((asIs, k) => {
      const m = this.matter ? photoMaterial(asIs) : asIs;
      const o = MATS_AT + k * MATERIAL_FLOATS;
      scn.set([...m.color, m.transmit], o);
      const t = m.texture === undefined ? null : scene.textures[m.texture];
      if (t) {
        const s = slots[m.texture!];
        scn.set([s.x / PAGE, s.y / PAGE, t.width / PAGE, t.height / PAGE], o + 4);
      }
      scnI[o + 8] = t ? slots[m.texture!].page : -1;
      scn.set([m.thicknessMm, m.roughness, m.f0, m.paper?.own ? -8 - (m.paper.grain ?? 0) : m.tooth, m.metal ?? 0, m.netColor ? 1 : 0, !m.paper ? 0 : m.paper.own ? SHARED_LAYERS + 1 + 2 * [...this.owns.keys()].indexOf(m.paper.own) + (drawnOnce(m.paper.own) ? 0.25 : 0) + (warmSpecks(m.paper.own) ? 0.5 : feltTone(m.paper.own) && m.paper.own !== 'felt' ? 0.0625 : 0) : 1], o + 9);
      const p = m.paper;
      if (p) scn.set([p.fibre.tileMm, p.fibre.slope, p.fibre.diffuse, p.fibre.cv, p.tooth.tileMm, p.tooth.slope, p.tooth.diffuse, p.crumple.slope,
        p.own ? p.ownTone ?? 1 : p.form.tileMm, p.form.mottleCv, p.form.blotchCv, p.form.glossMottle, p.lightFibres, p.darkFlecks, p.specks ?? 0, p.crumple.tileMm, ...(p.lain ?? p.fleckTint), p.seed], o + 16);
      if (m.film) scn.set([...m.film.crop, m.film.under ? 1 : 0, 0, m.film.loose ?? 0], o + 16);
      else if (m.body) {
        scn.set([m.opacity ?? 1, ...m.body.veil, ...m.body.absorb, m.body.flank], o + 21);
        scn.set([m.body.wet, m.body.rim, m.body.soft], o + 28);
      } else if (m.gel) {
        scn.set([...m.gel.origin, m.gel.seed, (m.gel.wet ? 1 : 0) + (m.gel.clear ? (m.gel.wet ? -0.25 : 0.25) : 0), m.gel.sparse ? 3 : 2, m.opacity ?? 1], o + 16);   // (2: flakes in gel; 3: fewer of them, gel 2)
      }
      else if ((m.opacity ?? 1) < 1) scn.set([1, m.opacity!], o + 21);
      const i = m.print, c = m.coat;
      if (i) scn.set([i.absorption, i.floor, i.cellMm, i.dotGain, ...i.sheet, { ink: 1, photocopy: 2, screen: i.riso ? 4 : 3 }[i.kind]], o + 36);
      if (c) scn.set([c.sigmaUm, c.alpha, c.peelSlope, c.peelTileMm], o + 44);
      scn.set([m.flakeMm || -(c?.smudge ?? 0), p?.cavity ?? m.grain ?? 0, m.mirrors ? -m.mirrors : m.dome ?? 0, c?.waveSlope ?? 0], o + 48);
      // (behind.w: -2 = the same as this side, -1 = a plain colour, else the page of its picture)
      const h = m.behind, ht = h?.texture;
      scn.set(h ? [...h.color, ht === undefined ? -1 : slots[ht].page] : [0, 0, 0, -2], o + 52);
      const at = (i: number): number[] => [slots[i].x / PAGE, slots[i].y / PAGE, scene.textures[i].width / PAGE, scene.textures[i].height / PAGE];
      if (ht !== undefined) {
        const [x, y, w, hh] = at(ht), [u0, du, v0, dv] = h!.uv ?? [0, 1, 0, 1];
        scn.set([x + u0 * w, y + v0 * hh, du * w, dv * hh], o + 56);
      }
      if (m.age) scn.set([...m.age.at, m.age.much, m.age.turn], o + 60);
      if (m.smoothed) scn.set([m.smoothed.slope, m.smoothed.torn, ...m.smoothed.at], o + 66);
      if (m.skin) { // (fleck.y: 0 = none)
        scn.set([m.skin.round ?? 0, { painted: 1, tape: 1.2, own: 2, whole: 3, soft: 4 }[m.skin.relief], slots[m.skin.texture].page, m.skin.metal ?? 0], o + 32);
        scn.set(at(m.skin.texture), o + 56);
      }
    });

    const bytes = scn.byteLength + pages * PAGE * PAGE * 4;
    return { scn: this.store(scn), atlas, room, pages, bytes: bytes + side * side * 8, textureMs: t4 - t3 };
  }

  private lightPower = 0;
  /** Photo: how much light the camera takes in; 1 = white paper is nearly the white of the picture. */
  bright = 1;
  /** Photo: how much darker the corners of the picture are (the lens), 0..1. */
  corner = 0;
  /** Photo: how much of a phone's camera shows, 0..1: a little grain where it is dark, its sharpening. */
  sensor = 0;
  /** Photo: how little light the phone had to work with, 0 by day to 1 by a candle: more grain. */
  night = 0;
  /** Photo: a noisier sensor, times; and a soft lens, spread in dots of this picture. */
  noise = 1;
  soft = 0;
  /** Photo: its sharpening (fine, wide), the colour in its grain, and what strong colours get near the top (photo/device.ts). */
  finish: readonly [number, number, number, number] = [1, 1, 0.4, 0];
  /** Photo: does the camera set its black point by the picture, and where it is now (photo/black.ts). */
  deep = false;
  black = 0;
  /** Photo: how the camera took white, rgb. */
  balance: readonly [number, number, number] = [1.015, 1, 0.968];
  /** Photo: how the lens shifts colours away from the middle: red against blue towards one side, x and y, and towards all corners (photo/casual.ts lensTint). */
  drift: readonly [number, number, number] = [0, 0, 0];
  /** Photo: by lamp, the end of the picture that is a little warmer: x and y (photo/casual.ts warmLean). */
  lean: readonly [number, number, number, number] = [0, 0, 0, 0];
  /** Photo: the colour white paper has in this light, its strongest channel 1. */
  lamp: readonly [number, number, number] = [1, 1, 1];
  /** Photo: this is only a part of a picture: the size of all of it, and where the part begins (photo/session.ts part). */
  whole: readonly [number, number, number, number] | null = null;
  /** Photo: its dots are so small that single fibres show (photo/fine.ts). */
  fine = false;
  private topMm = 1;

  /** Same sheets, another part of the card (or another camera) or size. Restarts. */
  setView(view: RtScene['view'], width: number, height: number, camera?: RtCamera): void {
    if (!this.scene) throw new Error('setScene first');
    this.scene = { ...this.scene, view, camera };
    this.resize(width, height);
  }

  /** Same scene, other picture size. Restarts. */
  resize(width: number, height: number): void {
    if (!this.bufs) throw new Error('setScene first');
    if (width !== this.width || height !== this.height || !this.img) {
      this.imageRes.forEach((b) => b.destroy());
      const mk = (bytes: number): GPUBuffer => this.device.createBuffer({ size: width * height * bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
      this.img = { acc: mk(16), aux: mk(32), a: null, b: null };
      this.imageRes = [this.img.acc, this.img.aux];
      if (this.stats) this.stats.imageBytes = width * height * 48;
      this.width = width;
      this.height = height;
    }
    const b = this.bufs, r = (buffer: GPUBuffer): GPUBufferBinding => ({ buffer });
    this.bind = this.device.createBindGroup({
      layout: this.tracePipe.getBindGroupLayout(0),
      entries: [r(this.params), r(b.nodes), r(b.tris), r(b.attrs), r(b.scn), r(this.img.acc), r(this.img.aux), b.atlas.createView({ dimension: '2d-array' }), this.sampler, this.paper.createView({ dimension: '2d-array' }), this.paperSampler, b.room.createView(), ...(b.sky ? [r(b.sky)] : [])].map((resource, binding) => ({ binding, resource })).concat(this.matter?.bindings() ?? [], this.walks ? [{ binding: 16, resource: this.walks.texture.createView() }] : [], b.more ? [{ binding: 17, resource: r(b.more[0]) }, { binding: 18, resource: r(b.more[1]) }] : []),
    });
    this.restart();
  }

  /** Start the picture again (same scene). */
  restart(): void {
    this.samples = this.row = this.col = 0;
    this.spp = 1;
    this.epoch++;
    this.smooth = null;
    // (another view costs differently in other places: measured anew, from small pieces on)
    if (this.quality === 'photo') this.cut = { light: new Pieces(this.width, this.height), filter: new Pieces(this.width, this.height), camera: new Pieces(this.width, this.height) };
  }

  /** The scene has light in it: a lamp, the room's lamps or a room to light it. */
  get lit(): boolean {
    const s = this.scene;
    return !!s && (s.lights.length + (s.rigLights?.length ?? 0) > 0 || !!s.sky);
  }

  /** Error scopes round this scene's upload, bind group and first pass (popped in step). Those of a photo given up before its first pass are
   *  closed first: what is in them is not this scene's. */
  private openScopes(): void {
    if (this.scoped) for (let k = 0; k < 2; k++) this.device.popErrorScope().catch(() => null);
    this.device.pushErrorScope('out-of-memory');
    this.device.pushErrorScope('validation');
    this.scoped = true;
  }

  /** Pixels times samples per ms, lately. */
  get speed(): number {
    return this.rate;
  }

  /** A pass over the whole picture has just ended. */
  get betweenPasses(): boolean {
    return !this.row && !this.col && this.samples > 0;
  }

  /** Whether readPixels / present have a whole picture to show. */
  get hasImage(): boolean {
    return this.samples > 0;
  }

  /**
   * Traces for about `budgetMs` of graphics time, then resolves. Big pictures go in bands so that the desktop stays
   * responsive (Windows resets a driver that is busy for 2 s). `samples` moves when a pass over the whole picture ends. The pieces of a
   * photo are cut by photo/pieces.ts.
   */
  async step(budgetMs = 30, maxSamples = Infinity): Promise<void> {
    if (!this.bind || !this.scene || this.lost) return;
    const { width: W, height: H, scene: s, opts: o, epoch } = this;
    if (this.fresh) {
      this.fresh = false;
      this.device.queue.submit([]);
      await this.device.queue.onSubmittedWorkDone(); // (not measured as part of the first piece)
      this.trips = [];
    }
    if (this.cut && !this.row && !this.col) {
      await this.roundTrip();
      if (epoch !== this.epoch || this.lost) return;
    }
    const room = Math.max(1, Math.min(maxSamples - this.samples, 64));
    // (a photo is summed in batches that do not depend on the clock, so that the same card gives the very same bytes)
    if (this.row === 0) this.spp = Math.max(1, Math.min(room, Math.floor((this.quality === 'photo' ? 3e6 : this.rate * budgetMs) / (W * H)), this.samples || 1));
    if (this.walks && !this.row && !this.col) {
      await this.walks.make(s.seed, this.samples);
      if (epoch !== this.epoch || this.lost) return;
    }
    const piece = this.cut?.light.next(this.col, this.row, this.spp, budgetMs);
    const rows = piece?.h ?? Math.min(H - this.row, Math.max(8, Math.ceil((this.rate * budgetMs) / (W * this.spp) / 8) * 8));
    const buf = new ArrayBuffer(PARAMS_BYTES);
    const f = new Float32Array(buf), u = new Uint32Array(buf);
    u.set([W, H, this.row, this.samples], 0);
    f.set([s.view.x, s.view.y, s.view.width, s.view.height], 4);
    f.set([...s.env.zenith, s.cameraHeightMm, ...s.env.horizon, this.exposure * this.bright], 8);
    f.set([...(s.env.side?.radiance ?? [0, 0, 0]), o.sinkMm, ...(s.env.side?.dir ?? [0, 0, 1])], 16);
    u.set([s.seed >>> 0, this.spp, o.bounces, s.lights.length + (s.rigLights?.length ?? 0), (s.env.sh ? 1 : 0) | (o.white ? 2 : 0) | (s.room && this.quality === 'live' ? 4 : 0) | (this.fine ? 8 : 0)], 23);
    // (a photo has no use for the one path in a million that finds a flame in a mirror by chance)
    f.set([this.topMm + 10, this.lightPower, (this.quality === 'photo' ? 25 : 1e6) / this.exposure], 28); // (not `bright`: the same rays, however much of them the camera takes in)
    u[31] = rows;
    if (s.camera) f.set([...s.camera.eye, 1, ...s.camera.forward, 0, ...s.camera.right, 0, ...s.camera.down, 0], 32);
    else if (s.room) [f[39], f[43], f[47]] = s.room.eye;
    if (this.fine && this.whole) [f[39], f[43], f[47]] = [this.whole[2], this.whole[3], this.whole[0]];
    const lens = s.camera?.lens;
    if (lens) f.set([lens.radius, s.materials.length, this.soft, 0, ...lens.normal, lens.normal[0] * lens.at[0] + lens.normal[1] * lens.at[1] + lens.normal[2] * lens.at[2]], 48);
    f[51] = piece?.x ?? 0;
    this.device.queue.writeBuffer(this.params, 0, buf);
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(this.tracePipe);
    pass.setBindGroup(0, this.bind);
    pass.dispatchWorkgroups(Math.ceil((piece?.w ?? W) / 8), Math.ceil(rows / 8));
    pass.end();
    const t0 = performance.now();
    this.device.queue.submit([enc.finish()]);
    if (this.scoped) {
      // (the upload, the bind group and this first pass: whatever the graphics card refused of them)
      this.scoped = false;
      // (a card lost meanwhile: nothing to say here, the restart takes over, photo/take.ts)
      const pop = (): Promise<GPUError | null> => this.device.popErrorScope().catch(() => null), [v, m] = [await pop(), await pop()];
      const e = v ?? m;
      if (e) (console.warn('ray tracing: the graphics card refused', e.message), (this.failed ??= e.message));
    }
    await this.device.queue.onSubmittedWorkDone();
    const ms = Math.max(0.5, performance.now() - t0);
    if (!piece) this.rate = Math.max(200, this.rate * 0.5 + ((W * rows * this.spp) / ms) * 0.5);
    if (epoch !== this.epoch || (piece && this.lost)) return;
    if (piece) {
      this.cut!.light.done(piece, this.spp, ms);
      this.col = piece.x + piece.w;
      if (this.col < W) return;
      this.col = 0;
    }
    this.row += rows;
    if (this.row >= H) {
      this.row = 0;
      this.samples += this.spp;
      // (a photo's speed is that of the whole picture: its middle costs more than its edge.
      // Without the trips there and back: a small picture is nothing but trips, and a large one has one for every tenth of a second)
      if (piece) (this.rate = (0.95 * W * H * this.spp) / Math.max(0.1, this.cut!.light.work)), (this.cut!.light.work = 0);
    }
  }

  /** The filter for a scene with dark varnish in it, made when the first one comes. */
  private shinePipe(): GPUComputePipeline {
    return (this.shine ??= this.device.createComputePipeline({ layout: 'auto', compute: { module: this.device.createShaderModule({ code: denoiseWgsl(this.quality, true), label: 'denoise-shine' }), entryPoint: 'main' } }));
  }
  private shine: GPUComputePipeline | null = null;

  /** Filters the current average into a buffer of its own; the running average is untouched. */
  private denoise(enc: GPUCommandEncoder, samples: number, passes = 5): GPUBuffer {
    let src!: GPUBuffer;
    for (let k = 0; k < passes; k++) src = this.denoisePass(enc, samples, k, passes, 0, this.height);
    return src;
  }

  /** One round of the filter, for some rows of the picture; returns what it writes to. */
  private denoisePass(enc: GPUCommandEncoder, samples: number, k: number, passes: number, top: number, rows: number): GPUBuffer {
    const { device, width, height } = this;
    const img = this.img!, pipe = this.scene?.materials.some((m) => m.varnish) ? this.shinePipe() : this.denoisePipe;
    if (!img.a || !img.b) {
      const mk = (): GPUBuffer => device.createBuffer({ size: width * height * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      img.a = mk();
      img.b = mk();
      this.imageRes.push(img.a, img.b);
    }
    const [src, dst] = k % 2 ? [img.b, img.a] : [img.a, img.b], photo = this.quality === 'photo';
    const ub = device.createBuffer({ size: photo ? 48 : 32, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
    const m = ub.getMappedRange();
    new Uint32Array(m).set([width, height, 1 << k]);
    new Float32Array(m).set([samples], 3);
    new Uint32Array(m)[4] = k === 0 ? 1 : 0;
    new Float32Array(m).set([3, 0.05], 5);
    new Uint32Array(m)[7] = k === passes - 1 ? 1 : 0;
    if (photo) new Uint32Array(m).set([top, this.deep ? 1 : 0], 8);
    ub.unmap();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [ub, img.acc, img.aux, src, dst].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(rows / 8));
    pass.end();
    return dst;
  }

  /** Photo: the last times an empty piece took. */
  private trips: number[] = [];
  /** Photo: how long nothing takes on this computer just now: the shortest of the last three times. */
  private async roundTrip(): Promise<void> {
    do {
      const t0 = performance.now();
      this.device.queue.submit([this.device.createCommandEncoder().finish()]);
      await this.device.queue.onSubmittedWorkDone();
      this.trips = [...this.trips, performance.now() - t0].slice(-3);
    } while (this.trips.length < 3);
    for (const c of Object.values(this.cut!)) c.idle = Math.min(15, ...this.trips);
  }

  /** Photo: whole rows of the picture, piece by piece, each waited for. */
  private async inPieces(cut: Pieces, work: (enc: GPUCommandEncoder, top: number, rows: number) => void): Promise<void> {
    for (let y = 0; y < this.height && !this.lost && !this.halt?.(); ) {
      const p = cut.next(0, y, 1), piece = { ...p, w: this.width }, enc = this.device.createCommandEncoder();
      work(enc, y, piece.h);
      const t0 = performance.now();
      this.device.queue.submit([enc.finish()]);
      await this.device.queue.onSubmittedWorkDone();
      cut.done(piece, 1, Math.max(0.5, performance.now() - t0));
      y += piece.h;
    }
  }

  /** Photo: the filtered picture, made in pieces; kept until there are more samples. */
  private async smoothed(): Promise<GPUBuffer> {
    const { samples, row, epoch } = this;
    if (this.smooth?.of === samples && this.smooth.row === row && this.smooth.epoch === epoch) return this.smooth.buffer;
    this.smooth = null;
    let buffer!: GPUBuffer;
    for (let k = 0; k < 5; k++) await this.inPieces(this.cut!.filter, (enc, top, rows) => void (buffer = this.denoisePass(enc, samples, k, 5, top, rows)));
    if (epoch === this.epoch && !this.lost && !this.halt?.()) this.smooth = { of: samples, row, epoch, buffer };
    return buffer;
  }

  /** Draws the picture into `ctx` (configured with format rgba8unorm on this.device, canvas = picture size). */
  present(ctx: GPUCanvasContext, denoised: boolean): void {
    const enc = this.device.createCommandEncoder();
    this.draw(enc, ctx.getCurrentTexture().createView(), denoised);
    this.device.queue.submit([enc.finish()]);
  }

  /** `band`: only these rows (top, how many), of a picture that is filtered already. */
  private draw(enc: GPUCommandEncoder, view: GPUTextureView, denoised: boolean, band?: { src: GPUBuffer; top: number; rows: number }): void {
    const src = band?.src ?? (denoised ? this.denoise(enc, this.samples) : this.img!.acc);
    const photo = this.quality === 'photo', ub = this.device.createBuffer({ size: photo ? 128 : 32, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
    const m = ub.getMappedRange();
    new Uint32Array(m).set([this.width, this.height]);
    if (photo) new Float32Array(m).set([this.corner, denoised ? 1 : 0, this.sensor, ((this.scene!.seed ?? 0) >>> 0) % 65521, this.night, this.noise, ...this.balance, this.black, ...this.lamp, this.soft, ...this.finish, ...this.drift, this.deep ? 1 : 0, ...(this.whole ?? [this.width, this.height, 0, 0]), ...this.lean], 2);
    else new Float32Array(m)[2] = denoised ? 1 : 1 / this.samples;
    ub.unmap();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: band?.top ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(this.presentPipe);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: this.presentPipe.getBindGroupLayout(0), entries: [ub, src, ...(this.quality === 'photo' ? [this.img!.aux] : [])].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    if (band) pass.setScissorRect(0, band.top, this.width, band.rows);
    pass.draw(3);
    pass.end();
  }

  /** RGBA8, row 0 = the top. */
  async readPixels(denoised: boolean): Promise<Uint8Array<ArrayBuffer>> {
    const { width: W, height: H, device } = this;
    const tex = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const bpr = Math.ceil((W * 4) / 256) * 256;
    const rb = device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const copy = (enc: GPUCommandEncoder, top: number, rows: number): void => enc.copyTextureToBuffer({ texture: tex, origin: [0, top] }, { buffer: rb, offset: top * bpr, bytesPerRow: bpr }, [W, rows]);
    if (this.cut) {
      const src = denoised ? await this.smoothed() : this.img!.acc, view = tex.createView();
      await this.inPieces(this.cut.camera, (enc, top, rows) => (this.draw(enc, view, denoised, { src, top, rows }), copy(enc, top, rows)));
    } else {
      const enc = device.createCommandEncoder();
      this.draw(enc, tex.createView(), denoised);
      copy(enc, 0, H);
      device.queue.submit([enc.finish()]);
    }
    await rb.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(rb.getMappedRange());
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) out.set(src.subarray(y * bpr, y * bpr + W * 4), y * W * 4);
    rb.destroy();
    tex.destroy();
    return out;
  }

  /** Linear rgb (float), noisy or filtered: for measuring. */
  async readLinear(denoised: boolean): Promise<Float32Array> {
    const { width: W, height: H, device } = this;
    const ready = denoised && this.cut ? await this.smoothed() : null, enc = device.createCommandEncoder();
    const src = ready ?? (denoised ? this.denoise(enc, this.samples) : this.img!.acc);
    const rb = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    enc.copyBufferToBuffer(src, 0, rb, 0, W * H * 16);
    device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const s = new Float32Array(rb.getMappedRange());
    const out = new Float32Array(W * H * 3);
    const k = denoised ? 1 : 1 / this.samples;
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = s[i * 4 + c] * k;
    rb.destroy();
    return out;
  }

  /** Photo: brings what there is of the picture into memory, so that it can go on after the graphics card was restarted. Between two passes. */
  async keep(into: Kept): Promise<void> {
    if (this.row || this.col || !this.samples) return;
    const { device, samples } = this, { acc, aux } = this.img!, total = acc.size + aux.size;
    into.samples = 0;
    if (into.parts.reduce((a, p) => a + p.length, 0) !== total) into.parts = roomFor([acc, aux].flatMap((b) => Array.from({ length: Math.ceil(b.size / PART) }, (_, i) => Math.min(PART, b.size - i * PART))));
    if (!into.parts.length) return;
    const rb = device.createBuffer({ size: PART, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    try {
      for (let k = 0, at = 0; k < into.parts.length; k++) {
        const p = into.parts[k], enc = device.createCommandEncoder();
        enc.copyBufferToBuffer(at < acc.size ? acc : aux, at < acc.size ? at : at - acc.size, rb, 0, p.length);
        device.queue.submit([enc.finish()]);
        await rb.mapAsync(GPUMapMode.READ, 0, p.length);
        p.set(new Uint8Array(rb.getMappedRange(0, p.length)));
        rb.unmap();
        at += p.length;
        await breathe();
      }
      into.samples = samples;
    } finally {
      rb.destroy();
    }
  }

  /** Goes on from a picture that was kept; the scene, the view and the size are the same. */
  takeUp(from: Kept): void {
    const { acc, aux } = this.img!;
    let at = 0;
    for (const p of from.parts) {
      this.device.queue.writeBuffer(at < acc.size ? acc : aux, at < acc.size ? at : at - acc.size, p);
      at += p.length;
    }
    this.samples = from.samples;
  }

  /** Photo: another tracer with the same scene and the same camera, after the graphics card was restarted. This one is put away. */
  async again(signal?: AbortSignal): Promise<RayTracer> {
    const scene = this.scene!, { width, height, opts } = this;
    let t: RayTracer | null = null;
    // (Windows and the browser need a moment before there is a graphics card again)
    for (let k = 0; !t; k++) {
      try {
        t = await RayTracer.create(this.quality, this.needs, this.way, this.split !== null);
      } catch (e) {
        if (k >= 5 || signal?.aborted) throw e;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    const sheets = await heavy('sheets', { meshes: scene.meshes, flags: sheetFlags(scene.materials) }, signal), todo = t.pictures(scene.textures);
    let r = todo.next();
    for (; !r.done; r = todo.next()) await breathe();
    t.setScene(scene, width, height, opts, { sheets, pictures: r.value });
    const { bright, corner, sensor, night, noise, soft, finish, deep, black, balance, drift, lean, lamp, whole, fine } = this;
    Object.assign(t, { bright, corner, sensor, night, noise, soft, finish, deep, black, balance, drift, lean, lamp, whole, fine });
    this.dispose();
    return t;
  }

  dispose(): void {
    this.lost ??= 'put away'; // (whoever still waits for its picture must not wait for ever)
    this.epoch++;
    this.sceneRes.forEach((r) => r.destroy());
    this.lookRes.forEach((r) => r.destroy());
    this.imageRes.forEach((b) => b.destroy());
    this.params.destroy();
    this.matter?.destroy();
    this.walks?.destroy();
    this.device.destroy();
    this.bufs = null;
    this.bind = null;
    this.img = null;
  }
}
