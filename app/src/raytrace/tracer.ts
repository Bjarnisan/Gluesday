/**
 * Progressive path tracer on WebGPU compute. Browsers do not expose the graphics card's ray-tracing cores (WebGPU has
 * only open proposals for that, December 2026), so rays walk our own BVH in a compute shader.
 *
 *   const t = await RayTracer.create();
 *   t.setScene(scene, w, h);
 *   while (t.samples < 256) await t.step(30);
 *   const px = await t.readPixels(true);
 */
import { buildBvh } from './bvh';
import { gutterFor, packAtlas, withGutter } from './atlas';
import { flatten, flatWhite, luminance, type FlatScene, type RtCamera, type RtScene } from './scene';
import { paperLevels } from './paper';
import { PHOTO_PRESENT_WGSL } from './photo/wgsl';
import { PhotoMatter } from './matter/photoMatter';
import { photoMaterial } from './matter/table';
import type { Quality } from './quality';
import { denoiseWgsl, LIGHT_FLOATS, MATERIAL_FLOATS, MAX_LIGHTS, PARAMS_BYTES, PRESENT_WGSL, traceWgsl } from './shaders';

export interface TraceOptions {
  bounces: number;
  /** How deep inside its own sheet a new ray starts, mm (shaders.ts STARTING RAYS). */
  sinkMm: number;
  /** Debug: everything white and opaque. */
  white: boolean;
}
export const DEFAULT_TRACE: TraceOptions = { bounces: 12, sinkMm: 0.015, white: false };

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

const PAGE = 4096;
/** Where the materials start in the scene buffer: after the lamps and the 9 room coefficients. */
const MATS_AT = MAX_LIGHTS * LIGHT_FLOATS + 9 * 4;
/** Bits of a triangle's material number (FILM and FILM_SHADE in shaders.ts). */
const FILM_BIT = 0x80000000, FILM_SHADE_BIT = 0x40000000;

const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
/** A number >= 0 as a 16-bit float (too small becomes 0, too large the largest). */
export function half(v: number): number {
  F32[0] = Math.min(65504, v);
  const e = (U32[0] >>> 23) - 112;
  return e <= 0 ? 0 : (e << 10) | ((U32[0] >>> 13) & 1023);
}

/** Turns every triangle so that cross(b - a, c - a) points the way its vertex normals do: faces are one-sided. */
function turnOutward(f: FlatScene): void {
  const swap = (a: Float32Array, i: number, j: number, n: number): void => { for (let c = 0; c < n; c++) { const t = a[i + c]; a[i + c] = a[j + c]; a[j + c] = t; } };
  const v = f.verts, n = f.normals;
  for (let t = 0; t < f.count; t++) {
    const o = t * 9;
    const ax = v[o + 3] - v[o], ay = v[o + 4] - v[o + 1], az = v[o + 5] - v[o + 2];
    const bx = v[o + 6] - v[o], by = v[o + 7] - v[o + 1], bz = v[o + 8] - v[o + 2];
    const d = (ay * bz - az * by) * (n[o] + n[o + 3] + n[o + 6]) + (az * bx - ax * bz) * (n[o + 1] + n[o + 4] + n[o + 7]) + (ax * by - ay * bx) * (n[o + 2] + n[o + 5] + n[o + 8]);
    if (d >= 0) continue;
    swap(v, o + 3, o + 6, 3);
    swap(n, o + 3, o + 6, 3);
    swap(f.uvs, t * 6 + 2, t * 6 + 4, 2);
  }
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
  /** Samples per pixel in the picture so far. */
  samples = 0;
  stats: UploadStats | null = null;
  width = 0;
  height = 0;
  /** Set when the device is lost: the tracer cannot be used any more. */
  lost: string | null = null;
  onLost: (() => void) | null = null;
  private opts: TraceOptions = DEFAULT_TRACE;
  private scene: RtScene | null = null;
  private exposure = 1;
  private sceneRes: { destroy(): void }[] = [];
  private lookRes: { destroy(): void }[] = [];
  private lookBytes = 0;
  private room: GPUTexture | null = null;
  private imageRes: GPUBuffer[] = [];
  private bufs: { nodes: GPUBuffer; tris: GPUBuffer; attrs: GPUBuffer; scn: GPUBuffer; atlas: GPUTexture; room: GPUTexture; sky: GPUBuffer | null } | null = null;
  private img: { acc: GPUBuffer; aux: GPUBuffer; a: GPUBuffer | null; b: GPUBuffer | null } | null = null;
  private bind: GPUBindGroup | null = null;
  private readonly matter: PhotoMatter | null = null;
  private readonly params: GPUBuffer;
  private readonly paper: GPUTexture;
  private readonly paperSampler: GPUSampler;
  private row = 0;
  private spp = 1;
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
  ) {
    if (quality === 'photo') {
      this.matter = new PhotoMatter(device);
      this.rate = 500; // (a photo's sample costs many times a live one: do not start with a slice as large)
    }
    this.params = device.createBuffer({ size: PARAMS_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.paperSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    const levels = paperLevels();
    this.paper = device.createTexture({ size: [1024, 1024, levels.length], mipLevelCount: levels[0].length, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    levels.forEach((l, layer) => l.forEach((data, mipLevel) => {
      const n = 1024 >> mipLevel;
      device.queue.writeTexture({ texture: this.paper, mipLevel, origin: [0, 0, layer] }, data, { bytesPerRow: n * 4 }, [n, n]);
    }));
    void device.lost.then((i) => {
      if (i.reason === 'destroyed') return;
      this.lost = i.message || 'the graphics device was lost';
      this.onLost?.();
    });
  }

  static async create(quality: Quality = 'live'): Promise<RayTracer> {
    const problem = await webgpuProblem();
    if (problem) throw new RayTraceUnavailable(problem);
    const adapter = (await navigator.gpu.requestAdapter())!;
    const L = adapter.limits;
    const device = await adapter.requestDevice({
      requiredLimits: { maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 1 << 30), maxBufferSize: Math.min(L.maxBufferSize, 1 << 30) },
    });
    const mod = async (code: string, label: string): Promise<GPUShaderModule> => {
      const m = device.createShaderModule({ code, label });
      const bad = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
      if (bad.length) throw new Error(`${label}: ${bad.map((x) => `${x.lineNum}:${x.linePos} ${x.message}`).join('\n')}`);
      return m;
    };
    const [t, d, p] = await Promise.all([mod(traceWgsl(quality), 'trace'), mod(denoiseWgsl(quality), 'denoise'), mod(quality === 'photo' ? PHOTO_PRESENT_WGSL : PRESENT_WGSL, 'present')]);
    const [tp, dp, pp] = await Promise.all([
      device.createComputePipelineAsync({ layout: 'auto', compute: { module: t, entryPoint: 'main' } }),
      device.createComputePipelineAsync({ layout: 'auto', compute: { module: d, entryPoint: 'main' } }),
      device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: p, entryPoint: 'vs' }, fragment: { module: p, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] }, primitive: { topology: 'triangle-list' } }),
    ]);
    const i = adapter.info;
    return new RayTracer(device, [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' '), tp, dp, pp, device.createSampler({ magFilter: 'linear', minFilter: 'linear' }), quality);
  }

  /** Uploads the scene and restarts. */
  setScene(scene: RtScene, width: number, height: number, opts: Partial<TraceOptions> = {}): UploadStats {
    const dev = this.device;
    const t0 = performance.now();
    if (scene.lights.length + (scene.rigLights?.length ?? 0) > MAX_LIGHTS) throw new Error(`At most ${MAX_LIGHTS} lamps`);
    this.sceneRes.forEach((r) => r.destroy());
    this.sceneRes = [];
    const flags = scene.materials.map((m) => (m.film ? FILM_BIT + (m.film.shadow ? FILM_SHADE_BIT : 0) : m.body || m.gel || (m.opacity ?? 1) < 1 ? FILM_BIT + FILM_SHADE_BIT : 0));
    const flat = flatten(scene);
    const t1 = performance.now();
    const bvh = buildBvh(flat.verts, flat.count);
    const t2 = performance.now();

    turnOutward(flat);
    const tris = new Float32Array(Math.max(1, flat.count) * 12);
    const triU = new Uint32Array(tris.buffer);
    const attrs = new Float32Array(Math.max(1, flat.count) * 16);
    for (let i = 0; i < flat.count; i++) {
      const s = bvh.order[i];
      const v = s * 9, o = i * 12, a = i * 16, q = s * 6;
      for (let c = 0; c < 3; c++) {
        tris[o + c] = flat.verts[v + c];
        tris[o + 4 + c] = flat.verts[v + 3 + c] - flat.verts[v + c];
        tris[o + 8 + c] = flat.verts[v + 6 + c] - flat.verts[v + c];
        attrs[a + c] = flat.normals[v + c];
        attrs[a + 4 + c] = flat.normals[v + 3 + c];
        attrs[a + 8 + c] = flat.normals[v + 6 + c];
      }
      triU[o + 3] = flat.material[s] + flags[flat.material[s]];
      attrs[a + 3] = flat.uvs[q];
      attrs[a + 7] = flat.uvs[q + 1];
      attrs[a + 11] = flat.uvs[q + 2];
      attrs[a + 12] = flat.uvs[q + 3];
      attrs[a + 13] = flat.uvs[q + 4];
      attrs[a + 14] = flat.uvs[q + 5];
    }

    const store = (data: ArrayBuffer | Float32Array<ArrayBuffer>): GPUBuffer => {
      const b = this.store(data);
      this.sceneRes.push(b);
      return b;
    };
    const look = this.lookOf(scene);
    this.lookRes.forEach((r) => r.destroy());
    this.lookRes = [look.scn, look.atlas, look.room];
    if (this.quality === 'photo' && !scene.sky) throw new Error('A photo needs a room (scene.sky)');
    this.lookBytes = look.bytes;
    this.bufs = { nodes: store(bvh.nodes), tris: store(tris), attrs: store(attrs), scn: look.scn, atlas: look.atlas, room: look.room, sky: scene.sky && this.quality === 'photo' ? store(scene.sky.table) : null };
    this.scene = scene;
    this.topMm = 1;
    for (let i = 2; i < flat.verts.length; i += 3) if (flat.verts[i] > this.topMm) this.topMm = flat.verts[i];
    this.exposure = scene.exposure ?? 1 / Math.max(1e-9, luminance(flatWhite(scene, [scene.view.x + scene.view.width / 2, scene.view.y + scene.view.height / 2, 0])));
    this.opts = { ...DEFAULT_TRACE, ...opts };
    this.resize(width, height);
    this.stats = {
      triangles: flat.count, nodes: bvh.nodeCount, bvhDepth: bvh.depth, flattenMs: t1 - t0, bvhMs: t2 - t1, textureMs: look.textureMs, totalMs: performance.now() - t0,
      atlasPages: look.pages, sceneBytes: bvh.nodes.byteLength + tris.byteLength + attrs.byteLength + look.bytes, imageBytes: width * height * 48,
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

  get materialCount(): number {
    return this.scene?.materials.length ?? 0;
  }

  private store(data: ArrayBuffer | Float32Array<ArrayBuffer>): GPUBuffer {
    const b = this.device.createBuffer({ size: Math.max(64, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(b, 0, data);
    return b;
  }

  /** Lamps, room, materials and their pictures, uploaded. */
  private lookOf(scene: RtScene): { scn: GPUBuffer; atlas: GPUTexture; room: GPUTexture; pages: number; bytes: number; textureMs: number } {
    const dev = this.device;
    const t3 = performance.now();
    const { slots, pages } = packAtlas(scene.textures, PAGE);
    const atlas = dev.createTexture({ size: [PAGE, scene.textures.length ? PAGE : 1, Math.max(1, pages)].map((x, k) => (k === 0 && !scene.textures.length ? 1 : x)), format: 'rgba8unorm-srgb', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    scene.textures.forEach((t, k) => {
      const gx = gutterFor(t.width, PAGE), gy = gutterFor(t.height, PAGE), w = t.width + 2 * gx, h = t.height + 2 * gy;
      dev.queue.writeTexture({ texture: atlas, origin: [slots[k].x - gx, slots[k].y - gy, slots[k].page] }, withGutter(t, gx, gy), { bytesPerRow: w * 4 }, [w, h]);
    });
    const t4 = performance.now();

    const seen = this.quality === 'photo' ? scene.sky : scene.room; // (what mirrors see, or the whole room as a light)
    const side = seen?.size ?? 1;
    const room = dev.createTexture({ size: [side, side], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    if (seen) dev.queue.writeTexture({ texture: room }, Uint16Array.from(seen.data, half), { bytesPerRow: side * 8 }, [side, side]);

    const scn = new Float32Array(MATS_AT + scene.materials.length * MATERIAL_FLOATS);
    const scnI = new Int32Array(scn.buffer);
    let power = 0;
    scene.rigLights?.forEach((l, k) => {
      const w = Math.max(1e-9, luminance(l.color));
      power += w;
      const f = l.falloff;
      scn.set([...(l.position ?? [0, 0, 0]), w, l.radius, f?.d2a2 ?? 1, f?.a2 ?? 0, 1, f?.tau ?? 0, Math.max(1e-3, l.direction[2]), 0, l.position ? 1 : 2, ...l.direction, 0, ...l.color, 0], (scene.lights.length + k) * LIGHT_FLOATS);
    });
    if (scene.env.sh) for (let i = 0; i < 9; i++) scn.set(scene.env.sh.subarray(i * 3, i * 3 + 3), MAX_LIGHTS * LIGHT_FLOATS + i * 4);
    scene.lights.forEach((l, k) => {
      const o = k * LIGHT_FLOATS;
      const area = 4 * Math.hypot(...l.u) * Math.hypot(...l.v);
      const w = Math.max(1e-9, luminance(flatWhite({ lights: [l], env: { zenith: [0, 0, 0], horizon: [0, 0, 0] } }, [scene.view.x + scene.view.width / 2, scene.view.y + scene.view.height / 2, 0])));
      power += w;
      scn.set([...l.center, w, ...l.u, area, ...l.v, 0, ...l.dir, l.shape ?? 0, ...l.radiance, 0], o);
    });
    this.lightPower = power;
    this.matter?.setMaterials(scene.materials);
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
      scn.set([m.thicknessMm, m.roughness, m.f0, m.tooth, m.metal ?? 0, m.netColor ? 1 : 0, m.paper ? 1 : 0], o + 9);
      const p = m.paper;
      if (p) scn.set([p.fibre.tileMm, p.fibre.slope, p.fibre.diffuse, p.fibre.cv, p.tooth.tileMm, p.tooth.slope, p.tooth.diffuse, p.crumple.slope,
        p.form.tileMm, p.form.mottleCv, p.form.blotchCv, p.form.glossMottle, p.lightFibres, p.darkFlecks, 0, p.crumple.tileMm, ...p.fleckTint, p.seed], o + 16);
      if (m.film) scn.set([...m.film.crop, m.film.under ? 1 : 0, 0, m.film.loose ?? 0], o + 16);
      else if (m.body) {
        scn.set([m.opacity ?? 1, ...m.body.veil, ...m.body.absorb, m.body.flank], o + 21);
        scn.set([m.body.wet, m.body.rim, m.body.soft], o + 28);
      } else if (m.gel) {
        scn.set([...m.gel.origin, m.gel.seed, m.gel.wet ? 1 : 0, 2, m.opacity ?? 1], o + 16);
      }
      else if ((m.opacity ?? 1) < 1) scn.set([1, m.opacity!], o + 21);
      const i = m.print, c = m.coat;
      if (i) scn.set([i.absorption, i.floor, i.cellMm, i.dotGain, ...i.sheet, { ink: 1, photocopy: 2, screen: 3 }[i.kind]], o + 36);
      if (c) scn.set([c.sigmaUm, c.alpha, c.peelSlope, c.peelTileMm], o + 44);
      scn.set([m.flakeMm ?? 0, p?.cavity ?? m.grain ?? 0, m.dome ?? 0, c?.waveSlope ?? 0], o + 48);
      // (behind.w: -2 = the same as this side, -1 = a plain colour, else the page of its picture)
      const h = m.behind, ht = h?.texture;
      scn.set(h ? [...h.color, ht === undefined ? -1 : slots[ht].page] : [0, 0, 0, -2], o + 52);
      const at = (i: number): number[] => [slots[i].x / PAGE, slots[i].y / PAGE, scene.textures[i].width / PAGE, scene.textures[i].height / PAGE];
      if (ht !== undefined) scn.set(at(ht), o + 56);
      if (m.skin) { // (fleck.y: 0 = none)
        scn.set([m.skin.round ?? 0, { painted: 1, tape: 1.2, own: 2, whole: 3, soft: 4 }[m.skin.relief], slots[m.skin.texture].page, m.skin.metal ?? 0], o + 32);
        scn.set(at(m.skin.texture), o + 56);
      }
    });

    const bytes = scn.byteLength + pages * PAGE * PAGE * 4;
    return { scn: this.store(scn), atlas, room, pages, bytes: bytes + side * side * 8, textureMs: t4 - t3 };
  }

  private lightPower = 0;
  /** Photo: how much darker the corners of the picture are (the lens), 0..1. */
  corner = 0;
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
      const mk = (bytes: number): GPUBuffer => this.device.createBuffer({ size: width * height * bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      this.img = { acc: mk(16), aux: mk(32), a: null, b: null };
      this.imageRes = [this.img.acc, this.img.aux];
      if (this.stats) this.stats.imageBytes = width * height * 48;
      this.width = width;
      this.height = height;
    }
    const b = this.bufs, r = (buffer: GPUBuffer): GPUBufferBinding => ({ buffer });
    this.bind = this.device.createBindGroup({
      layout: this.tracePipe.getBindGroupLayout(0),
      entries: [r(this.params), r(b.nodes), r(b.tris), r(b.attrs), r(b.scn), r(this.img.acc), r(this.img.aux), b.atlas.createView({ dimension: '2d-array' }), this.sampler, this.paper.createView({ dimension: '2d-array' }), this.paperSampler, b.room.createView(), ...(b.sky ? [r(b.sky)] : [])].map((resource, binding) => ({ binding, resource })).concat(this.matter?.bindings() ?? []),
    });
    this.restart();
  }

  /** Start the picture again (same scene). */
  restart(): void {
    this.samples = 0;
    this.row = 0;
    this.spp = 1;
    this.epoch++;
  }

  /** Pixels times samples per ms, lately. */
  get speed(): number {
    return this.rate;
  }

  /** Whether readPixels / present have a whole picture to show. */
  get hasImage(): boolean {
    return this.samples > 0;
  }

  /**
   * Traces for about `budgetMs` of graphics time, then resolves. Big pictures go in bands so that the desktop stays
   * responsive (Windows resets a driver that is busy for 2 s). `samples` moves when a pass over the whole picture ends.
   */
  async step(budgetMs = 30, maxSamples = Infinity): Promise<void> {
    if (!this.bind || !this.scene || this.lost) return;
    const { width: W, height: H, scene: s, opts: o, epoch } = this;
    const room = Math.max(1, Math.min(maxSamples - this.samples, 64));
    // (a photo is summed in batches that do not depend on the clock, so that the same card gives the very same bytes)
    if (this.row === 0) this.spp = Math.max(1, Math.min(room, Math.floor((this.quality === 'photo' ? 3e6 : this.rate * budgetMs) / (W * H)), this.samples || 1));
    const rows = Math.min(H - this.row, Math.max(8, Math.ceil((this.rate * budgetMs) / (W * this.spp) / 8) * 8));
    const buf = new ArrayBuffer(PARAMS_BYTES);
    const f = new Float32Array(buf), u = new Uint32Array(buf);
    u.set([W, H, this.row, this.samples], 0);
    f.set([s.view.x, s.view.y, s.view.width, s.view.height], 4);
    f.set([...s.env.zenith, s.cameraHeightMm, ...s.env.horizon, this.exposure], 8);
    f.set([...(s.env.side?.radiance ?? [0, 0, 0]), o.sinkMm, ...(s.env.side?.dir ?? [0, 0, 1])], 16);
    u.set([s.seed >>> 0, this.spp, o.bounces, s.lights.length + (s.rigLights?.length ?? 0), (s.env.sh ? 1 : 0) | (o.white ? 2 : 0) | (s.room && this.quality === 'live' ? 4 : 0)], 23);
    // (a photo has no use for the one path in a million that finds a flame in a mirror by chance)
    f.set([this.topMm + 10, this.lightPower, (this.quality === 'photo' ? 25 : 1e6) / this.exposure], 28);
    u[31] = rows;
    if (s.camera) f.set([...s.camera.eye, 1, ...s.camera.forward, 0, ...s.camera.right, 0, ...s.camera.down, 0], 32);
    else if (s.room) [f[39], f[43], f[47]] = s.room.eye;
    const lens = s.camera?.lens;
    if (lens) f.set([lens.radius, 0, 0, 0, ...lens.normal, lens.normal[0] * lens.at[0] + lens.normal[1] * lens.at[1] + lens.normal[2] * lens.at[2]], 48);
    this.device.queue.writeBuffer(this.params, 0, buf);
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(this.tracePipe);
    pass.setBindGroup(0, this.bind);
    pass.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(rows / 8));
    pass.end();
    const t0 = performance.now();
    this.device.queue.submit([enc.finish()]);
    await this.device.queue.onSubmittedWorkDone();
    const ms = Math.max(0.5, performance.now() - t0);
    this.rate = Math.max(200, this.rate * 0.5 + ((W * rows * this.spp) / ms) * 0.5);
    if (epoch !== this.epoch) return;
    this.row += rows;
    if (this.row >= H) {
      this.row = 0;
      this.samples += this.spp;
    }
  }

  /** Filters the current average into a buffer of its own; the running average is untouched. */
  private denoise(enc: GPUCommandEncoder, samples: number, passes = 5): GPUBuffer {
    const { device, width, height } = this;
    const img = this.img!;
    if (!img.a || !img.b) {
      const mk = (): GPUBuffer => device.createBuffer({ size: width * height * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      img.a = mk();
      img.b = mk();
      this.imageRes.push(img.a, img.b);
    }
    let src = img.a, dst = img.b;
    for (let k = 0; k < passes; k++) {
      const ub = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
      const m = ub.getMappedRange();
      new Uint32Array(m).set([width, height, 1 << k]);
      new Float32Array(m).set([samples], 3);
      new Uint32Array(m)[4] = k === 0 ? 1 : 0;
      new Float32Array(m).set([3, 0.05], 5);
      new Uint32Array(m)[7] = k === passes - 1 ? 1 : 0;
      ub.unmap();
      const pass = enc.beginComputePass();
      pass.setPipeline(this.denoisePipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: this.denoisePipe.getBindGroupLayout(0), entries: [ub, img.acc, img.aux, src, dst].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
      pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      pass.end();
      [src, dst] = [dst, src];
    }
    return src;
  }

  /** Draws the picture into `ctx` (configured with format rgba8unorm on this.device, canvas = picture size). */
  present(ctx: GPUCanvasContext, denoised: boolean): void {
    const enc = this.device.createCommandEncoder();
    this.draw(enc, ctx.getCurrentTexture().createView(), denoised);
    this.device.queue.submit([enc.finish()]);
  }

  private draw(enc: GPUCommandEncoder, view: GPUTextureView, denoised: boolean): void {
    const src = denoised ? this.denoise(enc, this.samples) : this.img!.acc;
    const ub = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
    const m = ub.getMappedRange();
    new Uint32Array(m).set([this.width, this.height]);
    if (this.quality === 'photo') new Float32Array(m).set([this.corner, denoised ? 1 : 0], 2);
    else new Float32Array(m)[2] = denoised ? 1 : 1 / this.samples;
    ub.unmap();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(this.presentPipe);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: this.presentPipe.getBindGroupLayout(0), entries: [ub, src, ...(this.quality === 'photo' ? [this.img!.aux] : [])].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.draw(3);
    pass.end();
  }

  /** RGBA8, row 0 = the top. */
  async readPixels(denoised: boolean): Promise<Uint8Array<ArrayBuffer>> {
    const { width: W, height: H, device } = this;
    const tex = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const bpr = Math.ceil((W * 4) / 256) * 256;
    const rb = device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    this.draw(enc, tex.createView(), denoised);
    enc.copyTextureToBuffer({ texture: tex }, { buffer: rb, bytesPerRow: bpr }, [W, H]);
    device.queue.submit([enc.finish()]);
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
    const enc = device.createCommandEncoder();
    const src = denoised ? this.denoise(enc, this.samples) : this.img!.acc;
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

  dispose(): void {
    this.epoch++;
    this.sceneRes.forEach((r) => r.destroy());
    this.lookRes.forEach((r) => r.destroy());
    this.imageRes.forEach((b) => b.destroy());
    this.params.destroy();
    this.matter?.destroy();
    this.device.destroy();
    this.bufs = null;
    this.bind = null;
    this.img = null;
  }
}
