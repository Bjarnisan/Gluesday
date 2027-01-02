/**
 * The table of a photo under a card with holes: beside the card and through a hole one sees its fine tiles. The plain ground that a scene is laid on is made of patches, and
 * the sizes of about one card in five leave it a strip without width; the holes parted it along that, and the table was laid in the place of the strip only. The rest of the
 * ground stayed, over the boards, and wore their coarse picture (photo of 2 Jan: blurred wood with steps of 3 mm).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { emptyGrid, encodeBurn } from '../../../model/burn';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { holesIn, wholeInput } from '../../../holes/whole';
import { makeHoles } from '../../../holes/make';
import { SceneBuilder } from '../../../three/scene3d';
import { matSdf } from '../../../render/workSurface';
import { fromScene3D } from '../../fromScene3d';
import type { RtCamera, RtScene, V3 } from '../../scene';
import { LIFE } from '../../shape/life';
import { punchedNow } from '../../shape/poked';
import { join } from '../../shape/standing';
import { layTilted } from '../../table';
import { aim, ANGLES } from '../camera';
import { footprint, layTable, tiles, type Patch } from '../table';

// (the paper's tooth comes from the graphics card)
vi.mock('../../../build/marks/tooth', () => ({ paperData: () => ({}), toothSampler: () => (_x: number, _y: number, o: { tooth: number }) => void (o.tooth = 0) }));

let engine: typeof import('../../../engine/Engine')['engine'];
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  ({ engine } = await import('../../../engine/Engine'));
  engine.builder.setWorkers(false);
}, 90000);

const DPI = 300, K = DPI / 25.4;
type Holes = 'none' | 'poked' | 'burnt' | 'both';
/** Where the holes are, mm. */
const POKED: [number, number] = [20, 12], BURNT: [number, number] = [55, 30];
function card(widthPx: number, heightPx: number, holes: Holes): Project {
  const base = createProject({ dpi: DPI }), p: Project = { ...base, id: 'table-under-holes', canvas: { ...base.canvas, widthPx, heightPx } };
  if (holes === 'poked' || holes === 'both') p.pokes = { v: 1, list: makeHoles([[POKED[0] * K, POKED[1] * K]], { tool: 'punch', mm: 6, gapMm: 2, skill: 1, seed: 7, dpi: DPI }) } as Project['pokes'];
  if (holes === 'burnt' || holes === 'both') {
    const g = emptyGrid(0, 0, 4, Math.ceil(widthPx / 4) + 1, Math.ceil(heightPx / 4) + 1);
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const d = Math.hypot(4 * i - BURNT[0] * K, 4 * j - BURNT[1] * K) / K; g.gone[j * g.w + i] = d < 5 ? 255 : 0; g.scorch[j * g.w + i] = d < 7 ? 255 : 0; }
    p.burn = encodeBurn(g);
  }
  const l = createShapeLayer(p, 'rect', '#a02020');
  p.layers = [{ ...l, id: 'piece', seed: 3, width: 12 * K, height: 10 * K, transform: { ...l.transform, x: 36 * K, y: 48 * K, scale: 1, rotation: 0.2 } }];
  return p;
}
/** As RayRenderer.photoFlat lays it, before there is a table. */
async function laid(p: Project): Promise<RtScene> {
  for (const q of p.layers) await engine.builder.ensure(p, q);
  const input = wholeInput(engine.renderInput(p)), sc = new SceneBuilder().build(input, { photo: LIFE });
  const rt = fromScene3D(sc, { quality: 'photo', ground: { color: [0.5, 0.5, 0.5] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1 }), holes = holesIn(input);
  return holes ? punchedNow(rt, holes) : rt;
}
const MAT = { x: -30, y: -25, w: 200, h: 160, r: 3, thick: 2, colour: [0.1, 0.3, 0.2] } as unknown as NonNullable<Parameters<typeof layTable>[2]>;
function onTable(rt: RtScene, p: Project, mat: typeof MAT | null = null): { rt: RtScene; camera: RtCamera; coarse: Set<number> } {
  const w = p.canvas.widthPx / K, h = p.canvas.heightPx / K, camera = aim(ANGLES[0], w, h, 0.3, 4 / 3), dot = { width: 1, height: 1, data: new Uint8Array(4) };
  const patch = (rect: Patch['rect'], own?: boolean): Patch => ({ colour: dot, skin: dot, rect, tile: rect, mat: own }), side = mat ? Math.max(mat.w, mat.h) : 0;
  const whole = [patch([w / 2 - 1500, h / 2 - 1500, 3000, 3000]), ...(mat ? [patch([mat.x, mat.y, side, side], true)] : [])], first = rt.textures.length;
  layTable(rt, [...whole, ...tiles([{ camera, tall: 1200 }], [w / 2, h / 2], footprint(camera, [w / 2, h / 2], 900) + 5, mat).map((t) => patch(t.rect, t.mat))], mat);
  // (each patch has two pictures, its colour and its skin; the first ones are coarse)
  return { rt, camera, coarse: new Set(whole.map((_, i) => first + 2 * i)) };
}
/** What a ray from `from` through `to` meets first. */
function met(rt: RtScene, from: V3, to: V3): { texture?: number; layerId?: string; z: number } | null {
  const d = [0, 1, 2].map((k) => to[k] - from[k]);
  let near = Infinity, hit: ReturnType<typeof met> = null;
  for (const m of rt.meshes) for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * m.indices[i + k]), P = m.positions, e = [0, 1, 2].map((k) => P[b + k] - P[a + k]), f = [0, 1, 2].map((k) => P[c + k] - P[a + k]), s = [0, 1, 2].map((k) => from[k] - P[a + k]);
    const q = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = e[0] * q[0] + e[1] * q[1] + e[2] * q[2];
    if (Math.abs(det) < 1e-12) continue;
    const u = (s[0] * q[0] + s[1] * q[1] + s[2] * q[2]) / det, r = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det, t = (f[0] * r[0] + f[1] * r[1] + f[2] * r[2]) / det;
    if (u < 0 || v < 0 || u + v > 1 || t <= 1e-6 || t >= near) continue;
    near = t;
    hit = { texture: rt.materials[m.material].texture, layerId: m.layerId, z: from[2] + t * d[2] };
  }
  return hit;
}
/** 90 x 70 and 40 x 93 mm: the strip lies along the one edge, and along the other. 150 x 100: none. */
const SIZES: [number, number][] = [[1063, 827], [827, 1063], [1772, 1181]];
const strip = (px: number): boolean => { const mm = px / K; return -400 + (mm + 800) < mm + 400; };

describe('the table under a card with holes', { timeout: 120000 }, () => {
  it('(two of the sizes here leave the ground a strip, each along another edge)', () => {
    expect(SIZES.map(([w, h]) => [strip(w), strip(h)])).toEqual([[false, true], [true, false], [false, false]]);
  });
  for (const [W, H] of SIZES) for (const holes of ['none', 'poked', 'burnt', 'both'] as const) it(`${Math.round(W / K)} x ${Math.round(H / K)} mm, ${holes}: beside the card, far from it and through each hole lies a fine tile`, async () => {
    const p = card(W, H, holes), w = W / K, h = H / K;
    for (const mat of [null, MAT]) {
      const { rt, camera, coarse } = onTable(await laid(p), p, mat);
      const beside: [number, number][] = [[-8, h / 2], [w + 8, h / 2], [w / 2, -8], [w / 2, h + 8], [w + 25, h + 9], [-20, -14]];
      for (const [x, y] of beside) {
        const hit = met(rt, camera.eye, [x, y, 0]);
        expect(hit, `${x}, ${y}`).not.toBeNull();
        expect([hit!.layerId, coarse.has(hit!.texture!)], `${x}, ${y}`).toEqual([undefined, false]);
        expect(hit!.z, `${x}, ${y}`).toBeLessThan(-0.04);
        // (on the mat its own tiles)
        if (mat) expect(Math.abs(hit!.z + 0.05) < 1e-4).toBe(matSdf({ mat } as never, { x, y }) < 0);
      }
      for (const [x, y] of [...(holes === 'poked' || holes === 'both' ? [POKED] : []), ...(holes === 'burnt' || holes === 'both' ? [BURNT] : [])]) {
        const hit = met(rt, [x + 0.3, y + 0.2, 100], [x + 0.3, y + 0.2, 0])!;
        expect([hit.layerId, coarse.has(hit.texture!)], `hole at ${x}, ${y}`).toEqual([undefined, false]);
      }
    }
  });
  it('so in the view one works in, tilted: its table lies there, and no grey ground over it', async () => {
    const dot = { width: 1, height: 1, data: new Uint8Array(4) };
    for (const [W, H] of SIZES) {
      const rt = await laid(card(W, H, 'poked')), first = rt.textures.length;
      layTilted(rt, { parts: [{ rect: [-400, -400, 1000, 1000], z: -0.05, colour: dot }] } as unknown as Parameters<typeof layTilted>[1]);
      for (const [x, y] of [[-8, 20], [W / K + 8, 20], POKED]) expect(met(rt, [x + 0.3, y + 0.2, 100], [x + 0.3, y + 0.2, 0])!.texture, `${W}: ${x}, ${y}`).toBe(first);
    }
  });
  it('in a scene put together from several, as a folded card is, no page brings its ground along', async () => {
    for (const [W, H] of SIZES) {
      const one = await laid(card(W, H, 'poked')), two = join(one, [one, await laid(card(W, H, 'none'))]);
      expect(two.meshes.filter((m) => { let x0 = Infinity, x1 = -Infinity; for (const i of m.indices) { x0 = Math.min(x0, m.positions[3 * i]); x1 = Math.max(x1, m.positions[3 * i]); } return x1 - x0 > 500; })).toEqual([two.meshes[0]]);
    }
  });
});
