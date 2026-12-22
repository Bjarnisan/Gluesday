/** What the photo shader reads about matter: the fibre mats, the walk table and one row per material. Made when a photo is asked for. */
import { mipChain } from '../paper';
import type { RtMaterial } from '../scene';
import { MATS, matTexels } from './fibres';
import { matterRows } from './table';
import { COLOURS, DEPTHS, absorptionTable } from './walk';

const SIDE = 2048;
const LAYERS = ['coarse', 'fine'] as const;
let mats: Uint8Array<ArrayBuffer>[][] | null = null;
let table: Float32Array<ArrayBuffer> | null = null;

export class PhotoMatter {
  private readonly mat: GPUTexture;
  private readonly walk: GPUTexture;
  private rows: GPUBuffer | null = null;

  constructor(private readonly device: GPUDevice) {
    mats ??= LAYERS.map((id, i) => mipChain(matTexels(SIDE, MATS[id], 101 + i), SIDE));
    table ??= absorptionTable();
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    this.mat = device.createTexture({ size: [SIDE, SIDE, LAYERS.length], mipLevelCount: mats[0].length, format: 'rgba8unorm', usage });
    mats.forEach((l, layer) => l.forEach((data, mipLevel) => {
      const n = SIDE >> mipLevel;
      device.queue.writeTexture({ texture: this.mat, mipLevel, origin: [0, 0, layer] }, data, { bytesPerRow: n * 4 }, [n, n]);
    }));
    this.walk = device.createTexture({ size: [COLOURS, DEPTHS], format: 'r32float', usage });
    device.queue.writeTexture({ texture: this.walk }, table, { bytesPerRow: COLOURS * 4 }, [COLOURS, DEPTHS]);
  }

  setMaterials(m: readonly RtMaterial[]): void {
    const rows = matterRows(m, LAYERS);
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
