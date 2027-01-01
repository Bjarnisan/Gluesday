/** The cutting mat in a photo: the one of the straight-down view, as a body on the table. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { DESK_FS, MAT_INK, MAT_PRINT_FUNCS } from '../../render/shaders/desk';
import { MAT_THICK_MM, matSdf, workSurfaceFor } from '../../render/workSurface';
import { cutToOutline, matEdge, matOutline } from '../mat';
import { aim, ANGLES } from '../photo/camera';
import { MAT } from '../photo/matLook';
import { footprint, layTable, tablePrograms, tiles, type Patch } from '../photo/table';
import type { RtScene } from '../scene';

const desk = workSurfaceFor(148, 210, 'right', 'kraft'), { mat } = desk;
const area = (p: readonly (readonly number[])[]): number => p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + (x * b - a * y) / 2; }, 0);

describe('the body of the mat', () => {
  it('its outline is the mat of the straight-down view', () => {
    for (const inset of [0, 0.6]) for (const [x, y] of matOutline(mat, inset)) expect(matSdf({ mat }, { x, y })).toBeCloseTo(-inset, 5);
    expect(area(matOutline(mat))).toBeCloseTo(mat.w * mat.h - (4 - Math.PI) * mat.radius ** 2, 0);
  });
  it('its edge is closed and looks outward, from the flat top down to its foot', () => {
    const { positions: p, normals: n, indices } = matEdge(mat, -0.05, -3.35), at = (a: Float32Array, i: number) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
    const z = Array.from({ length: p.length / 3 }, (_, i) => p[3 * i + 2]);
    expect(Math.max(...z)).toBeCloseTo(-0.05);
    expect(Math.min(...z)).toBeCloseTo(-3.35);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(p, indices[i + k])), u = b.map((v, k) => v - a[k]), v = c.map((v, k) => v - a[k]);
      const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = at(n, indices[i]);
      if (Math.hypot(...x) > 1e-5) expect((x[0] * m[0] + x[1] * m[1] + x[2] * m[2]) / Math.hypot(...x)).toBeGreaterThan(0.9);
    }
  });
  it('tiles are cut to it: whole inside, a round corner, nothing beside it', () => {
    const edge = matOutline(mat);
    expect(area(cutToOutline([mat.cx, mat.cy, 20, 20], edge))).toBeCloseTo(400, 3);
    expect(cutToOutline([mat.x - 50, mat.y, 20, 20], edge)).toEqual([]);
    const corner = area(cutToOutline([mat.x, mat.y, 20, 20], edge));
    expect(corner).toBeCloseTo(400 - (1 - Math.PI / 4) * 64, 0);
  });
});

describe('a photo of a card on the mat', () => {
  it('the mat is painted all over, the wood where it shows', () => {
    for (const a of ANGLES) {
      const camera = aim(a, 148, 210, 0.3, 0.75), half = footprint(camera, [74, 105], 900) + 5, t = tiles([{ camera, tall: 3000 }], [74, 105], half, mat);
      const green = t.filter((x) => x.mat), wood = t.filter((x) => !x.mat), has = (q: typeof t, x: number, y: number) => q.some(({ rect: [a, b, c, d] }) => x >= a && y >= b && x < a + c && y < b + d);
      for (let y = 105 - half + 1; y < 105 + half; y += 7) for (let x = 74 - half + 1; x < 74 + half; x += 7) {
        const d = matSdf({ mat }, { x, y });
        if (d < 0) expect(has(green, x, y)).toBe(true);
        else expect(has(wood, x, y)).toBe(true);
      }
      expect(t.reduce((s, x) => s + x.px ** 2, 0)).toBeLessThan(31e6);
    }
  });
  it('the card lies on the mat, and the wood is as much lower as the mat is thick', () => {
    const tex = { width: 1, height: 1, data: new Uint8Array(4) }, patch = (tile: Patch['rect'], own?: boolean): Patch => ({ colour: tex, skin: tex, tile, rect: tile, mat: own });
    const rt = { textures: [], materials: [{}], meshes: [{}] } as unknown as RtScene;
    layTable(rt, [patch([-1400, -1400, 3000, 3000]), patch([mat.x, mat.y, mat.w, mat.w], true), patch([mat.x - 50, mat.y, 50, 50]), patch([0, 0, 50, 50], true), patch([mat.x - 60, mat.y, 50, 50], true)], mat);
    const [wood, edge, whole, tile, green] = rt.meshes.map((m) => m.positions[2]);
    expect(rt.meshes).toHaveLength(5); // (a tile beside the mat is left out)
    expect([tile - green, whole - green].map((v) => +v.toFixed(3))).toEqual([-MAT_THICK_MM, -0.02]);
    expect(edge).toBeCloseTo(green);
    expect(wood).toBeLessThan(tile);
    expect(rt.meshes.every((m) => m.material < rt.materials.length)).toBe(true);
  });
  it('has the print of the straight-down view, word for word', () => {
    expect(DESK_FS).toContain(MAT_INK);
    expect(MAT).toContain(MAT_INK);
    expect(MAT).toContain(MAT_PRINT_FUNCS);
    const p = createProject();
    p.background.surface = 'cutting-mat';
    expect(tablePrograms(p).map(([n]) => n)).toEqual(['raytrace-photo-boards', 'raytrace-photo-mat']); // (a new card: RND-232)
    p.background.surface = 'felt';
    expect(tablePrograms(p).map(([n]) => n)).toEqual(['raytrace-photo-felt']);
  });
});
