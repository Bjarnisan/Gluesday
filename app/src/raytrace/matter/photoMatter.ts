/** What the photo shader reads about matter: the fibre mats, the walk table and one row per material. Made when a photo is asked for. */
import { mipChain } from '../paper';
import type { RtMaterial } from '../scene';
import { DROP_SIDE, dropOrder } from './drops';
import { MATS, matTexels } from './fibres';
import { NOISE_SIDE, printNoise } from './print';
import { matterRows } from './table';
import { COLOURS, DEPTHS, absorptionTable } from './walk';

const SIDE = 2048;
const LAYERS = ['coarse', 'fine'] as const;
let mats: Uint8Array<ArrayBuffer>[][] | null = null;
let table: Float32Array<ArrayBuffer> | null = null;
let drops: Float32Array<ArrayBuffer> | null = null;
/** Mat number n with its levels: seconds of work. */
export const matLevels = (n: number): Uint8Array<ArrayBuffer>[] => mipChain(matTexels(SIDE, MATS[LAYERS[n]], 101 + n), SIDE);
/** The same mats, made by workers (photo/heavy.ts) before the first PhotoMatter. */
export async function matsFrom(make: (n: number) => Promise<Uint8Array<ArrayBuffer>[]>, rest: () => Promise<void>): Promise<void> {
  if (!mats) mats = await Promise.all(LAYERS.map((_, n) => make(n)));
  await rest();
  table ??= absorptionTable();
  await rest();
  drops ??= dropOrder();
  await rest();
}

export class PhotoMatter {
  private readonly mat: GPUTexture;
  private readonly walk: GPUTexture;
  private rows: GPUBuffer | null = null;

  constructor(private readonly device: GPUDevice) {
    mats ??= LAYERS.map((_, n) => matLevels(n));
    table ??= absorptionTable();
    drops ??= dropOrder();
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    this.mat = device.createTexture({ size: [SIDE, SIDE, LAYERS.length], mipLevelCount: mats[0].length, format: 'rgba8unorm', usage });
    mats.forEach((l, layer) => l.forEach((data, mipLevel) => {
      const n = SIDE >> mipLevel;
      device.queue.writeTexture({ texture: this.mat, mipLevel, origin: [0, 0, layer] }, data, { bytesPerRow: n * 4 }, [n, n]);
    }));
    this.walk = device.createTexture({ size: [DROP_SIDE, DEPTHS + NOISE_SIDE + DROP_SIDE], format: 'r32float', usage });
    device.queue.writeTexture({ texture: this.walk }, table, { bytesPerRow: COLOURS * 4 }, [COLOURS, DEPTHS]);
    // (below it the noise of the prints: print.ts)
    device.queue.writeTexture({ texture: this.walk, origin: [0, DEPTHS] }, printNoise(), { bytesPerRow: NOISE_SIDE * 4 }, [NOISE_SIDE, NOISE_SIDE]);
    // (and the order in which an ink-jet lays its drops: drops.ts)
    device.queue.writeTexture({ texture: this.walk, origin: [0, DEPTHS + NOISE_SIDE] }, drops, { bytesPerRow: DROP_SIDE * 4 }, [DROP_SIDE, DROP_SIDE]);
  }

  /** at: where in the atlas a texture is: x, y, width, height (0..1), page. */
  setMaterials(m: readonly RtMaterial[], at: (texture: number) => readonly number[]): void {
    const rows = matterRows(m, LAYERS, at);
    this.rows?.destroy();
    this.rows = this.device.createBuffer({ size: rows.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(this.rows, 0, rows);
  }

  /** Of body.ts. (12 is the room, photo/wgsl.ts.) */
  bindings(): { binding: number; resource: GPUBindingResource }[] {
    return [
      { binding: 13, resource: { buffer: this.rows! } },
      { binding: 14, resource: this.mat.createView({ dimension: '2d-array' }) },
      { binding: 15, resource: this.walk.createView() },
    ];
  }

  destroy(): void {
    this.mat.destroy();
    this.walk.destroy();
    this.rows?.destroy();
  }
}
