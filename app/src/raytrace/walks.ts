/**
 * Walks of light inside a sheet of paper, made ahead (photos, way 'ahead' of search.ts).
 *
 * In a photo light goes into the paper, is turned at every fibre and comes out somewhere else (matter/body.ts bodyWalk). Some walks are three steps
 * long and some three hundred, and a graphics chip works in groups that wait for their slowest: a third of the time of a photo went there. So the
 * very same walks are made here by a small program in which nobody waits (who is done starts the next one), a new lot for every batch of samples, and
 * the photo draws one of them at random where it used to walk.
 *
 * What a dot is worth on average is exactly what it was: every walk in the lot is a whole walk of a sheet this deep, with the same steps, turns and
 * end. Only the chance numbers are others, so the noise is as much as before, but not the same grains. A sheet with strands or flecks is not evenly
 * deep: light walks there as before.
 */
import type { RtMaterial } from './scene';
import { MATTER_FLOATS, matterRows } from './matter/table';

/** A lot is SIDE x SIDE walks for one depth, and no more than so many depths have one (a card has one to five; any more walk as before). */
const SIDE = 256;
export const ROWS = 16;
/** So many walks one after the other in every lane: the more, the less anyone waits at the end. */
const EACH = 64;
/** A walk is given up after so many steps (as in bodyWalk()). */
const STEPS = 600;

/** The depths of the even sheets among these, each once. */
export function depthsOf(materials: readonly RtMaterial[]): number[] {
  const rows = matterRows(materials, []), out = new Set<number>();
  for (let o = 0; o < rows.length; o += MATTER_FLOATS) if (rows[o] === 1 && rows[o + 11] === 0) out.add(rows[o + 1]);
  return [...out].slice(0, ROWS);
}

/** Into the photo's shader, before matter/body.ts. */
export const WALKS_BINDING = /* wgsl */ `
@group(0) @binding(16) var walksTex: texture_2d<f32>;   // walks.ts: the first row says which depth is where; then the walks: way, x, y, how it ended
fn readyWalk(deep: f32) -> vec4f {
  for (var r = 0; r < ${ROWS}; r++) {
    let d = textureLoad(walksTex, vec2i(r, 0), 0).x;
    if (d <= 0.0) { break; }
    if (d == deep) { let n = min(i32(walkRand() * ${SIDE * SIDE}.0), ${SIDE * SIDE - 1}); return textureLoad(walksTex, vec2i(n % ${SIDE}, 1 + n / ${SIDE} + r * ${SIDE}), 0); }
  }
  return vec4f(-1.0);
}
`;
/** In bodyWalk(), at the mark before its loop. */
export const WALKS_TAKE = `let ready = readyWalk(deep); if (ready.w >= 0.0) { way = ready.x; q = vec3f(ready.yz, 0.0); side = i32(ready.w); done = ${STEPS}; }`;

/** The same walk as in bodyWalk(), without its early end for light that is as good as gone: exp(-a * way) sees to that. */
export const WALKS_WGSL = /* wgsl */ `
struct Lot { seed: u32, row: u32, deep: f32, pad: f32 };
@group(0) @binding(0) var<uniform> lot: Lot;
@group(0) @binding(1) var out: texture_storage_2d<rgba32float, write>;
const PI = 3.14159265358979;
fn hash(x0: u32) -> u32 { var x = x0; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
var<private> wr: u32;
fn walkRand() -> f32 { wr = wr * 747796405u + 2891336453u; let w = ((wr >> ((wr >> 28u) + 4u)) ^ wr) * 277803737u; return f32((w >> 22u) ^ w) * 2.3283064e-10; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  var n = 0u; var i = 0; var q = vec3f(0.0); var way = 0.0; var d = vec3f(0.0);
  for (var turn = 0u; turn < ${EACH * (STEPS + 1)}u; turn++) {   // (as many as all its walks can take: it always ends)
    if (i == 0) {
      wr = hash(lot.seed ^ hash((id.x * ${EACH}u + n) ^ hash(lot.row + 1u)));
      let c0 = sqrt(walkRand()); let t0 = 2.0 * PI * walkRand();
      d = vec3f(sqrt(1.0 - c0 * c0) * vec2f(cos(t0), sin(t0)), c0); q = vec3f(0.0); way = 0.0;
    }
    let s = -log(1.0 - walkRand()); let to = q + d * s; var side = -1.0;
    if (to.z < 0.0) { let k = -q.z / d.z; way += k; q += d * k; side = 1.0; }
    else if (to.z > lot.deep) { let k = (lot.deep - q.z) / d.z; way += k; q += d * k; side = 2.0; }
    else {
      q = to; way += s; i++;
      let c = 2.0 * walkRand() - 1.0; let t = 2.0 * PI * walkRand();
      d = vec3f(sqrt(max(0.0, 1.0 - c * c)) * vec2f(cos(t), sin(t)), c);
      if (i == ${STEPS}) { side = 0.0; }
    }
    if (side < 0.0) { continue; }
    let at = id.x * ${EACH}u + n;
    textureStore(out, vec2u(at % ${SIDE}u, 1u + at / ${SIDE}u + lot.row * ${SIDE}u), vec4f(way, q.xy, side));
    n++; i = 0;
    if (n == ${EACH}u) { break; }
  }
}
`;

export class Walks {
  /** As large as the depths of this card need. */
  texture!: GPUTexture;
  private depths: number[] = [];
  private readonly lots: GPUBuffer;
  private binds: GPUBindGroup[] = [];

  private constructor(private readonly device: GPUDevice, private readonly pipe: GPUComputePipeline) {
    this.lots = device.createBuffer({ size: ROWS * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.room(1);
  }

  private room(rows: number): void {
    if (this.binds.length === rows) return;
    (this.texture as GPUTexture | undefined)?.destroy();
    this.texture = this.device.createTexture({ size: [SIDE, SIDE * rows + 1], format: 'rgba32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST });
    this.binds = Array.from({ length: rows }, (_, r) => this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.lots, offset: r * 256, size: 16 } }, { binding: 1, resource: this.texture.createView() }] }));
  }

  static async create(device: GPUDevice): Promise<Walks> {
    return new Walks(device, await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code: WALKS_WGSL, label: 'walks' }), entryPoint: 'main' } }));
  }

  /** Before the tracer's own bind group is made: `texture` may be another one afterwards. */
  setMaterials(materials: readonly RtMaterial[]): void {
    this.depths = depthsOf(materials);
    this.room(Math.max(1, this.depths.length));
    const head = new Float32Array(SIDE * 4);
    this.depths.forEach((d, r) => (head[r * 4] = d));
    this.device.queue.writeTexture({ texture: this.texture, origin: [0, 0] }, head, { bytesPerRow: SIDE * 16 }, [SIDE, 1]);
  }

  /** A new lot for the samples from `samples` on. The same number gives the same lot, so a photo can be taken again. */
  async make(seed: number, samples: number): Promise<void> {
    for (const [r, deep] of this.depths.entries()) {
      const head = new ArrayBuffer(16);
      new Uint32Array(head).set([(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(samples + 1, 0x85ebca6b)) >>> 0, r]);
      new Float32Array(head)[2] = deep;
      this.device.queue.writeBuffer(this.lots, r * 256, head);
      const enc = this.device.createCommandEncoder(), pass = enc.beginComputePass();
      pass.setPipeline(this.pipe);
      pass.setBindGroup(0, this.binds[r]);
      pass.dispatchWorkgroups((SIDE * SIDE) / EACH / 64);
      pass.end();
      this.device.queue.submit([enc.finish()]); // (each by itself: no long piece of work)
    }
    await this.device.queue.onSubmittedWorkDone();
  }

  destroy(): void {
    this.texture.destroy();
    this.lots.destroy();
  }
}
