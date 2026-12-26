/**
 * The 3D scene: closed sheets of the right thickness, lying on (never in) what is under them, the same bytes every time, built from
 * real piece builds in node.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import type { Project, ShapeKind, ShapeLayer } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { SceneBuilder, ambientAt, buildScene3D, irradianceAt, type Mesh3D, type Scene3D, type Sheet3D } from '..';
import { cardSheet } from '../../../sheet/card';
import { dropNeedles, triangulateSheet } from '../triangulate';
import { bendRadiusMm, drape, makeGrid, soften } from '../heightfield';

type EngineModule = typeof import('../../../engine/Engine');
let E: EngineModule;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
});

interface Put {
  kind?: ShapeKind;
  x: number;
  y: number;
  rotation?: number;
  scale?: number;
  flipX?: boolean;
  tool?: string;
  paper?: string;
  lift?: number;
  glue?: string;
  seed?: number;
}

async function inputFor(puts: Put[], tweak?: (p: Project) => void): Promise<RenderInput> {
  const p = createProject({ dpi: 100 });
  p.id = 'scene-test';
  p.layers = puts.map((q, i) => {
    const l = createShapeLayer(p, q.kind ?? 'star', '#c03028') as ShapeLayer;
    l.id = `layer-${i}`;
    // (a new layer has a random seed, and its cut follows it)
    l.seed = q.seed ?? 101 + i;
    l.transform = { ...l.transform, x: q.x * p.canvas.widthPx, y: q.y * p.canvas.heightPx, rotation: q.rotation ?? 0, scale: q.scale ?? 0.5, flipX: !!q.flipX };
    l.look = {
      ...l.look,
      cut: { ...l.look.cut, seed: 11 + i, ...(q.tool ? { tool: q.tool as never } : {}) },
      paper: { ...l.look.paper, ...(q.paper ? { type: q.paper as never } : {}) },
      glue: { ...l.look.glue, ...(q.glue ? { type: q.glue as never } : {}), ...(q.lift !== undefined ? { lift: q.lift } : {}) },
    };
    return l;
  });
  tweak?.(p);
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  return E.engine.renderInput(p);
}

/** Every edge of the solid (by POSITION) is used exactly once in each direction. */
function openEdges(m: Pick<Mesh3D, 'position' | 'index'>): number {
  const ids = new Map<string, number>();
  const id = (v: number) => {
    const k = `${m.position[3 * v]},${m.position[3 * v + 1]},${m.position[3 * v + 2]}`;
    let i = ids.get(k);
    if (i === undefined) ids.set(k, (i = ids.size));
    return i;
  };
  const e = new Map<string, number>();
  for (let t = 0; t < m.index.length; t += 3) {
    const c = [id(m.index[t]), id(m.index[t + 1]), id(m.index[t + 2])];
    for (let k = 0; k < 3; k++) {
      const a = c[k], b = c[(k + 1) % 3];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      e.set(key, (e.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return [...e.values()].filter((v) => v !== 0).length;
}

function volume(m: Pick<Mesh3D, 'position' | 'index'>): number {
  let v = 0;
  const p = m.position;
  for (let t = 0; t < m.index.length; t += 3) {
    const [a, b, c] = [3 * m.index[t], 3 * m.index[t + 1], 3 * m.index[t + 2]];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/** Height of one part of a sheet at (x, y), or null beside it. */
function heightAt(s: Sheet3D, part: 'front' | 'back', x: number, y: number): number | null {
  const m = s.mesh;
  const g = m.groups.find((q) => q.part === part)!;
  const p = m.position;
  for (let t = g.start; t < g.start + g.count; t += 3) {
    const [a, b, c] = [3 * m.index[t], 3 * m.index[t + 1], 3 * m.index[t + 2]];
    const d = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
    const u = ((p[b] - x) * (p[c + 1] - y) - (p[b + 1] - y) * (p[c] - x)) / d;
    const v = ((p[c] - x) * (p[a + 1] - y) - (p[c + 1] - y) * (p[a] - x)) / d;
    if (u >= 0 && v >= 0 && u + v <= 1) return u * p[a + 2] + v * p[b + 2] + (1 - u - v) * p[c + 2];
  }
  return null;
}

/** The real sheets, without the painted films (glue smears, glitter), which take no room. */
const solid = (scene: Scene3D): Sheet3D[] => scene.sheets.filter((s) => s.kind !== 'film');

function deepest(scene: Scene3D): number {
  let worst = Infinity;
  const sheets = solid(scene);
  for (let i = 1; i < sheets.length; i++)
    for (let j = 0; j < i; j++) {
      const up = sheets[i], low = sheets[j];
      for (let x = 0.7; x < scene.widthMm; x += 2.3)
        for (let y = -0.9; y > -scene.heightMm; y -= 2.9) {
          const zu = heightAt(up, 'back', x, y);
          if (zu === null) continue;
          const zl = heightAt(low, 'front', x, y);
          if (zl !== null) worst = Math.min(worst, zu - zl);
        }
    }
  return worst;
}

// (real piece builds: seconds on a busy machine)
describe('sheets', { timeout: 60000 }, () => {
  it('are closed solids that face outwards, also when torn, mirrored, turned or trimmed at the card edge', async () => {
    const input = await inputFor([
      { x: 0.3, y: 0.3 },
      { x: 0.55, y: 0.5, tool: 'torn', rotation: 0.6 },
      { x: 0.4, y: 0.7, flipX: true, rotation: -0.3, kind: 'moon' as ShapeKind },
      { x: 0.98, y: 0.4, tool: 'torn' },
      { x: 0.02, y: 0.02, kind: 'rect' as ShapeKind },
    ]);
    const scene = buildScene3D(input);
    expect(solid(scene).length).toBeGreaterThanOrEqual(6);
    for (const s of scene.sheets) {
      expect(openEdges(s.mesh), s.id).toBe(0);
      expect(volume(s.mesh), s.id).toBeGreaterThan(0);
      for (const g of s.mesh.groups) expect(g.count, `${s.id} ${g.part}`).toBeGreaterThan(0);
      for (let k = 0; k < s.mesh.position.length; k += 3) {
        expect(s.mesh.position[k]).toBeGreaterThan(-0.01);
        expect(s.mesh.position[k]).toBeLessThan(scene.widthMm + 0.01);
      }
    }
  });

  it('have the thickness of their paper and the area of their outline', async () => {
    const input = await inputFor([{ x: 0.5, y: 0.5, kind: 'rect' as ShapeKind, paper: 'cardstock' }]);
    const s = solid(buildScene3D(input))[1];
    const n = s.mesh.edgeMm.length;
    const g = s.mesh.groups[0];
    const front = new Set(s.mesh.index.slice(g.start, g.start + g.count));
    for (const v of front) expect(s.mesh.position[3 * v + 2] - s.mesh.position[3 * (v + front.size) + 2]).toBeCloseTo(s.material.thicknessMm, 4);
    expect(n).toBeGreaterThan(2 * front.size);
    expect(s.material.thicknessMm).toBeGreaterThan(0.28);
    expect(s.material.thicknessMm).toBeLessThan(0.32);
  });

  // (2 and 42: cuts with a needle; 37: a star point with a corner of the cut 0.15 mm from its tip)
  it.each([1, 2, 3, 37, 42, 80])('match the piece outline to a few hundredths of a millimetre (seed %i)', async (seed) => {
    // (a piece without the mark of handling: one with it may have a knocked corner, which is not its rings' outline; corners.test.ts)
    const input = await inputFor([{ x: 0.5, y: 0.5, rotation: 0.4, seed }], (p) => delete p.layers[0].handV);
    const s = solid(buildScene3D(input))[1];
    const rl = input.layers[0];
    const ppm = input.project.canvas.dpi / 25.4;
    const m = rl.layerMatrix;
    // all of it, but for needles: points where the outline goes out and comes back to the same place (thinner than 0.04 mm)
    const world = rl.built!.pieces[0].rings.flatMap((r) => {
      const q = r.map(([x, y]) => [(m[0] * x + m[3] * y + m[6]) / ppm, -(m[1] * x + m[4] * y + m[7]) / ppm]);
      const at = (i: number) => q[(i + q.length) % q.length];
      const toSeg = (p: number[], a: number[], b: number[]) => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
      };
      const kept = q.filter((p, i) => !(toSeg(at(i - 1), p, at(i + 1)) < 0.04 || toSeg(at(i + 1), p, at(i - 1)) < 0.04) || Math.hypot(at(i - 1)[0] - p[0], at(i - 1)[1] - p[1]) < 0.05);
      expect(q.length - kept.length, 'needles').toBeLessThan(6);
      return kept;
    });
    const w = s.mesh.groups[2];
    const p = s.mesh.position;
    /** Worst distance of the outline from one rim of the wall (offsets of its two corners in the index list). */
    const off = (i: number, j: number) => {
      const segs: number[][] = [];
      for (let t = w.start; t < w.start + w.count; t += 6) {
        const a = 3 * s.mesh.index[t + i], b = 3 * s.mesh.index[t + j];
        segs.push([p[a], p[a + 1], p[b], p[b + 1]]);
      }
      let worst = 0;
      for (const [x, y] of world) {
        let d = Infinity;
        for (const [ax, ay, bx, by] of segs) {
          const dx = bx - ax, dy = by - ay;
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
          d = Math.min(d, Math.hypot(ax + t * dx - x, ay + t * dy - y));
        }
        worst = Math.max(worst, d);
      }
      return worst;
    };
    // the lower rim is the outline; the face's rim sits inside it by the slant of the cut (0.1 mm at most)
    expect(off(1, 2)).toBeLessThan(0.04);
    expect(off(0, 5)).toBeLessThan(0.14);
  });

  it('never go through each other: a stack of stiff, thin and lifted paper', async () => {
    const scene = buildScene3D(
      await inputFor([
        { x: 0.45, y: 0.5, paper: 'cardstock', kind: 'rect' as ShapeKind },
        { x: 0.55, y: 0.55, paper: 'printer', lift: 1 },
        { x: 0.5, y: 0.45, paper: 'tissue', rotation: 0.5 },
        { x: 0.6, y: 0.5, paper: 'cardstock', rotation: -0.4, scale: 0.7 },
      ]),
    );
    expect(deepest(scene)).toBeGreaterThan(0);
  });

  it('are the same bytes for the same card, and an unchanged piece keeps its mesh object', async () => {
    const input = await inputFor([{ x: 0.3, y: 0.3 }, { x: 0.7, y: 0.7, tool: 'torn' }]);
    const a = buildScene3D(input);
    const b = buildScene3D(input);
    expect(b.version).toBe(a.version);
    a.sheets.forEach((s, i) => {
      expect(b.sheets[i].mesh.position).toEqual(s.mesh.position);
      expect(b.sheets[i].mesh.index).toEqual(s.mesh.index);
    });
    const keep = new SceneBuilder();
    const first = keep.build(input);
    const moved: RenderInput = { ...input, layers: input.layers.map((l, i) => (i === 1 ? { ...l, layerMatrix: Float32Array.from(l.layerMatrix, (v, k) => (k === 6 ? v + 5 : v)) } : l)) };
    const second = keep.build(moved);
    const [, a1, b1] = solid(first), [, a2, b2] = solid(second);
    expect(a2.mesh).toBe(a1.mesh);
    expect(b2.mesh).not.toBe(b1.mesh);
    // the moved piece is laid down again, and the box of glue under it; its outline is not cut into triangles again
    const films = second.sheets.filter((s) => s.kind === 'film' && s.id.startsWith('layer-1/')).length;
    expect(keep.stats).toMatchObject({ meshed: 1 + films, triangulated: films });
  });

  it('foam pads are closed blocks between the raised piece and what it stands on', async () => {
    const scene = buildScene3D(await inputFor([{ x: 0.5, y: 0.5, kind: 'rect' as ShapeKind, paper: 'cardstock', glue: 'foam-pads' }, { x: 0.2, y: 0.2 }]));
    expect(scene.solids.map((s) => s.id)).toEqual([expect.stringMatching(/^layer-0\/.*#foam$/)]);
    const { mesh } = scene.solids[0];
    expect(openEdges(mesh)).toBe(0);
    expect(volume(mesh)).toBeGreaterThan(5);
    const paper = solid(scene).find((s) => s.layerId === 'layer-0')!, card = scene.sheets[0];
    for (let k = 0; k < mesh.position.length; k += 3) {
      const [x, y, z] = mesh.position.slice(k, k + 3);
      const above = heightAt(paper, 'back', x, y), below = heightAt(card, 'front', x, y);
      if (above !== null) expect(z).toBeLessThan(above);
      if (below !== null) expect(z).toBeGreaterThan(below);
    }
  });

  it('solids know which sheets are below them, and count for the height of the scene', async () => {
    const scene = buildScene3D(await inputFor([{ x: 0.3, y: 0.3, glue: 'hot-glue' }, { x: 0.7, y: 0.7, kind: 'rect' as ShapeKind, glue: 'foam-pads' }], (p) => {
      // (a careless hand: a good one lets no hot glue show)
      const l = p.layers[0];
      l.look = { ...l.look, cut: { ...l.look.cut, skill: 0.05 }, glue: { ...l.look.glue, mess: 0.9 } } as never;
    }));
    expect(scene.solids.length).toBeGreaterThan(1);
    for (const s of scene.solids) {
      const own = scene.sheets.findIndex((q) => q.layerId === s.layerId && q.kind === 'paper');
      const under = s.kind === 'foam' || s.id.includes('#under');
      expect(s.above, s.id).toBe(under ? own : own + 1);
      for (let k = 2; k < s.mesh.position.length; k += 3) expect(s.mesh.position[k]).toBeLessThanOrEqual(scene.topMm);
    }
  });

  it('dyed-through paper has the colour of the piece on its back and in its edge, not the catalogue colour of the paper', async () => {
    const input = await inputFor([{ x: 0.5, y: 0.5, paper: 'construction' }], (p) => {
      const l = p.layers[0] as ShapeLayer;
      l.fill = { ...l.fill, kind: 'color', color: '#1f7a3c' } as never;
      l.look = { ...l.look, paper: { ...l.look.paper, tint: null } } as never;
    });
    const { material } = solid(buildScene3D(input))[1];
    for (const c of [material.backColor, material.coreColor]) {
      expect(c[1]).toBeGreaterThan(2 * c[0]);
      expect(c[1]).toBeGreaterThan(2 * c[2]);
    }
  });

  it('the card lies as its sheet says, on the table and not in it; never handled, or for the folded card, it is flat', async () => {
    const input = await inputFor([{ x: 0.5, y: 0.5 }]), t = buildScene3D(input).cardThicknessMm;
    const of = (tweak: (p: Project) => void, flat = false) => {
      const project = structuredClone(input.project);
      tweak(project);
      const { mesh } = buildScene3D({ ...input, project }, { flat }).sheets[0], v = mesh.position, s = cardSheet(project)?.sheet;
      let hi = 0, off = 0, turn = 0;
      for (let k = 0; k < v.length; k += 3) {
        const up = mesh.normal[k + 2] > 0.5, z = v[k + 2] - (up ? t : 0);
        if (Math.abs(mesh.normal[k + 2]) < 0.5) continue;
        expect(z).toBeGreaterThan(-1e-4);
        hi = Math.max(hi, z);
        if (!s) continue;
        off = Math.max(off, Math.abs(z - s.height(v[k], -v[k + 1])));
        if (up && v[k] > 1 && v[k] < s.w - 1 && v[k + 1] < -1 && -v[k + 1] < s.h - 1) turn = Math.max(turn, Math.abs(-mesh.normal[k] / mesh.normal[k + 2] - s.slope(v[k], -v[k + 1])[0]));
      }
      return { hi, off, turn };
    };
    for (const id of ['a', 'b', 'c', 'd']) {
      const a = of((p) => void (p.id = id));
      expect(a.hi).toBeGreaterThan(1.5);
      expect(a.off).toBeLessThan(0.05);
      expect(a.turn).toBeLessThan(0.02);
      expect(of((p) => void ((p.id = id), (p.pieceDefaults = { ...p.pieceDefaults, skill: 1 }))).hi).toBeLessThan(a.hi);
    }
    expect(of((p) => void (p.finish.handling = 0)).hi).toBeLessThan(1e-4);
    expect(of(() => undefined, true).hi).toBeLessThan(1e-4);
  });

  it('another hand bends the card another way: everything on it is laid down again, and only then', async () => {
    const input = await inputFor([{ x: 0.5, y: 0.5 }]), b = new SceneBuilder(), first = b.build(input);
    expect(b.build(input).sheets.map((s) => s.meshVersion)).toEqual(first.sheets.map((s) => s.meshVersion));
    expect(b.stats.meshed).toBe(0);
    const next = b.build({ ...input, project: { ...input.project, finish: { ...input.project.finish, handling: 0.6 } } });
    next.sheets.forEach((s, i) => expect(s.meshVersion).not.toBe(first.sheets[i].meshVersion));
  });

  it('tape is a strip lying over the step of the paper under it; films are thin, cast no shadow and take no room', async () => {
    const input = await inputFor([{ x: 0.5, y: 0.5, kind: 'rect' as ShapeKind, paper: 'cardstock' }], (p) => {
      const t = createTapeLayer(p, 0.5 * p.canvas.widthPx, 0.5 * p.canvas.heightPx);
      t.id = 'tape';
      t.lengthMm = 130;
      p.layers.push(t);
    });
    const scene = buildScene3D(input);
    const tape = scene.sheets.find((s) => s.kind === 'tape')!;
    expect(tape.material.decal?.what).toBe('layer');
    expect(openEdges(tape.mesh)).toBe(0);
    expect(deepest(scene)).toBeGreaterThan(0);
    const z = scene.camera.target;
    const paper = solid(scene)[1];
    expect(heightAt(tape, 'back', z[0], z[1])!).toBeGreaterThan(heightAt(paper, 'front', z[0], z[1])!);
    for (const s of scene.sheets) {
      expect(s.castsShadow, s.id).toBe(s.kind !== 'film');
      if (s.kind === 'film') expect(s.material.thicknessMm).toBeLessThan(0.03);
    }
  });
});

describe('light', () => {
  it('a flat white card in the middle shows 1', async () => {
    const s = buildScene3D(await inputFor([]));
    const up = [0, 0, 1];
    const c = s.camera.target;
    const e = ambientAt(s, up);
    for (const l of s.lights) irradianceAt(l, c, up).forEach((v, k) => (e[k] += v));
    const lum = 0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2];
    expect(lum).toBeGreaterThan(0.85);
    expect(lum).toBeLessThan(1.15);
  });
});

describe('parts', () => {
  it('triangulates a plate with a hole into good triangles', () => {
    const r = (a: number): [number, number][] => [[-a, -a], [a, -a], [a, a], [-a, a]];
    const t = triangulateSheet([r(10), r(4)], 1, (x, y) => Math.min(10 - Math.max(Math.abs(x), Math.abs(y)), Math.max(Math.abs(x), Math.abs(y)) - 4))!;
    let area = 0;
    let worst = 180;
    for (let k = 0; k < t.index.length; k += 3) {
      const p = [0, 1, 2].map((i) => [t.xy[2 * t.index[k + i]], t.xy[2 * t.index[k + i] + 1]]);
      const a = ((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0])) / 2;
      expect(a).toBeGreaterThan(0);
      area += a;
      for (let i = 0; i < 3; i++) {
        const u = [p[(i + 1) % 3][0] - p[i][0], p[(i + 1) % 3][1] - p[i][1]], v = [p[(i + 2) % 3][0] - p[i][0], p[(i + 2) % 3][1] - p[i][1]];
        worst = Math.min(worst, (Math.acos((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v))) * 180) / Math.PI);
      }
    }
    expect(area).toBeCloseTo(400 - 64, 3);
    expect(worst).toBeGreaterThan(12);
  });

  it('needles and slits thinner than paper can hold are taken out, real points stay', () => {
    const plate = [[0, 0], [10, 0], [10, 10], [5.01, 10], [5, 12], [4.99, 10], [0, 10], [0, 5.01], [3, 5], [0, 4.99]] as [number, number][];
    expect(dropNeedles(plate).some(([x, y]) => y > 10.001 || (x > 0.001 && y > 1 && y < 9))).toBe(false);
    const star = [[0, 0], [10, 1], [0, 2]] as [number, number][];
    expect(dropNeedles(star)).toEqual(star);
    const sharp = [[0, 0], [10, 0.5], [0, 1], [-5, 0.5]] as [number, number][];
    expect(dropNeedles(sharp)).toEqual(sharp);
    const cornerByTheTip = [[66.2, -81.05], [67.121, -80.102], [67.164, -79.955], [67.138, -80.315], [67.2, -82]] as [number, number][];
    expect(dropNeedles(cornerByTheTip)).toEqual(cornerByTheTip);
  });

  it('a lifted edge keeps its height but bends gently, and nothing leaks in from beside the paper', () => {
    const g = makeGrid(0, 0, 40, 8, 0);
    const a = new Float32Array(g.z.length);
    for (let j = 0; j < g.h; j++)
      for (let i = 0; i < g.w; i++) {
        const x = i * g.cell;
        if (x > 30) g.z[j * g.w + i] = -1e9; // no paper here
        a[j * g.w + i] = x > 28 ? 3 : 0;
      }
    soften(a, g, 4);
    const row = Array.from({ length: Math.floor(30 / g.cell) }, (_, i) => a[5 * g.w + i]);
    const steepest = Math.max(...row.slice(1).map((v, i) => Math.abs(v - row[i]) / g.cell));
    expect(steepest).toBeLessThan(1);
    expect(row[row.length - 1]).toBeGreaterThan(1.5);
    expect(Math.max(...row)).toBeLessThanOrEqual(3.0001);
    expect(row[20]).toBe(0);
  });

  it('stiff card bridges a step further than tissue, neither dips into it', () => {
    const step = () => {
      const g = makeGrid(0, 0, 40, 4, 0);
      for (let j = 0; j < g.h; j++) for (let i = 0; i * g.cell < 20; i++) g.z[j * g.w + i] = 0.3;
      return g;
    };
    const reach = (stiff: number) => {
      const s = step();
      const b = drape(s, bendRadiusMm(stiff), 0.5);
      for (let i = 0; i < b.z.length; i++) expect(b.z[i]).toBeGreaterThan(s.z[i]);
      let n = 0;
      for (let i = 0; i < b.w; i++) if (b.x0 + i * b.cell > 20 && b.z[2 * b.w + i] > 0.05) n++;
      return n * b.cell;
    };
    expect(reach(0.95)).toBeGreaterThan(reach(0.05) + 2);
    expect(reach(0.05)).toBeLessThan(4);
  });
});
