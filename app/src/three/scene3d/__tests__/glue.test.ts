/**
 * Glue with a body: closed solids that stand on what is under them, inside the card, where the painted glue is, the same bytes every
 * time, and not made again while other things move.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import type { GlueLayer, GlueStroke, GlueTypeId, Project, ShapeKind, ShapeLayer } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { SceneBuilder, buildScene3D, type Mesh3D, type Scene3D, type Sheet3D, type Solid3D } from '..';
import { glueStats, isSolidGlue, raiseGround } from '../glue';
import { isGlueMesh } from '../glueMesh';
import { makeGrid } from '../heightfield';

let E: typeof import('../../../engine/Engine');

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  // (loading the engine takes its time on a busy machine)
}, 60000);

interface Put {
  kind?: ShapeKind;
  /** Middle, as a share of the card. */
  x: number;
  y: number;
  glue: GlueTypeId;
  rotation?: number;
  flipX?: boolean;
}
type Lines = { glue: GlueTypeId; strokes: GlueStroke[]; opacity?: number };

/** A 5 x 7 inch card; strokes in mm. */
async function inputFor(puts: Put[], lines: Lines[] = [], tweak?: (p: Project) => void): Promise<RenderInput> {
  const p = createProject({ dpi: 100 });
  p.id = 'glue-test';
  const mm = p.canvas.dpi / 25.4;
  p.layers = puts.map((q, i) => {
    const l = createShapeLayer(p, q.kind ?? 'star', '#c03028') as ShapeLayer;
    l.id = `layer-${i}`;
    l.seed = 700 + i;
    l.transform = { ...l.transform, x: q.x * p.canvas.widthPx, y: q.y * p.canvas.heightPx, rotation: q.rotation ?? 0, scale: 0.8, flipX: !!q.flipX };
    l.look = { ...l.look, cut: { ...l.look.cut, seed: 11 + i, skill: 0.1 }, glue: { ...l.look.glue, type: q.glue, mess: 0.95, amount: 0.9 } };
    return l;
  });
  lines.forEach((q, i) => {
    const strokes = q.strokes.map((s) => ({ widthMm: s.widthMm, points: s.points.map(([x, y]) => [x * mm, y * mm] as [number, number]) }));
    p.layers.push({
      id: `glue-${i}`, kind: 'glue', name: 'glue', visible: true, locked: false, opacity: q.opacity ?? 1, blend: 'normal', elevationMm: 0,
      transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, look: {}, seed: 4242 + i, glue: q.glue, strokes,
    } as unknown as GlueLayer);
  });
  tweak?.(p);
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  return E.engine.renderInput(p);
}

const wave = (x0: number, y0: number, len: number, amp = 4): [number, number][] => Array.from({ length: 40 }, (_, i) => [x0 + (len * i) / 39, y0 + amp * Math.sin(i / 6)]);
const glueOf = (s: Scene3D): Solid3D[] => s.solids.filter((q) => q.kind === 'glue');
type Tris = Pick<Mesh3D, 'position' | 'index'>;

/** Edges (by position) that are not used as often one way as the other. */
function openEdges(m: Tris): number {
  const ids = new Map<string, number>();
  const id = (v: number) => {
    const k = `${m.position[3 * v]},${m.position[3 * v + 1]},${m.position[3 * v + 2]}`;
    if (!ids.has(k)) ids.set(k, ids.size);
    return ids.get(k)!;
  };
  const e = new Map<string, number>();
  for (let t = 0; t < m.index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = id(m.index[t + k]), b = id(m.index[t + ((k + 1) % 3)]);
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      e.set(key, (e.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  return [...e.values()].filter((v) => v !== 0).length;
}

function volume({ position: p, index }: Tris): number {
  let v = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/** Height of the triangles start..end of the index at (x, y), or null beside them. */
function heightAt({ position: p, index }: Tris, start: number, end: number, x: number, y: number): number | null {
  for (let t = start; t < end; t += 3) {
    const [a, b, c] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]];
    if (Math.max(p[a], p[b], p[c]) < x || Math.min(p[a], p[b], p[c]) > x || Math.max(p[a + 1], p[b + 1], p[c + 1]) < y || Math.min(p[a + 1], p[b + 1], p[c + 1]) > y) continue;
    const d = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
    const u = ((p[b] - x) * (p[c + 1] - y) - (p[b + 1] - y) * (p[c] - x)) / d;
    const v = ((p[c] - x) * (p[a + 1] - y) - (p[c + 1] - y) * (p[a] - x)) / d;
    if (u >= 0 && v >= 0 && u + v <= 1) return u * p[a + 2] + v * p[b + 2] + (1 - u - v) * p[c + 2];
  }
  return null;
}
const frontAt = (s: Sheet3D, x: number, y: number) => {
  const g = s.mesh.groups[0];
  return heightAt(s.mesh, g.start, g.start + g.count, x, y);
};
const sizeOf = (s: Solid3D) => {
  const p = s.mesh.position;
  const b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (let k = 0; k < p.length; k += 3) {
    b.x0 = Math.min(b.x0, p[k]); b.x1 = Math.max(b.x1, p[k]);
    b.y0 = Math.min(b.y0, p[k + 1]); b.y1 = Math.max(b.y1, p[k + 1]);
    b.z0 = Math.min(b.z0, p[k + 2]); b.z1 = Math.max(b.z1, p[k + 2]);
  }
  return b;
};

const everything = () =>
  inputFor(
    [
      { x: 0.3, y: 0.25, glue: 'hot-glue', rotation: 0.4 },
      { x: 0.7, y: 0.25, glue: 'pva', flipX: true },
      { x: 0.96, y: 0.6, glue: 'hot-glue' },
      { x: 0.3, y: 0.6, glue: 'glitter-glue' },
    ],
    [
      { glue: 'hot-glue', strokes: [{ widthMm: 4, points: wave(20, 100, 60) }, { widthMm: 5, points: [[2, 150], [40, 152]] }] },
      { glue: 'pva', strokes: [{ widthMm: 3, points: wave(20, 130, 60) }] },
      { glue: 'glitter-glue', strokes: [{ widthMm: 3, points: wave(20, 140, 130) }] },
    ],
  );

// (real piece builds: seconds on a busy machine)
/** Heights over the table are read here: the card's own bend would be in them (everyKind.test.ts has the bent card). */
const ON_FLAT = { flat: true };

describe('glue solids', { timeout: 60000 }, () => {
  it('are closed, face outwards, stay on the card and above it, with sane normals', async () => {
    const scene = buildScene3D(await everything());
    const glue = glueOf(scene);
    const ids = glue.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const want of [/^layer-0.*#under/, /^layer-1.*#under/, /^layer-2.*#under/, /^layer-3.*#under/, /^glue-0#layer-glue/, /^glue-1#layer/, /^glue-2#layer/])
      expect(ids.some((i) => want.test(i)), `${want} in ${ids.join(' ')}`).toBe(true);
    expect(glue.some((s) => isGlueMesh(s.mesh) && s.mesh.look === 'thread')).toBe(true);
    for (const s of glue) {
      const m = s.mesh;
      expect(openEdges(m), s.id).toBe(0);
      expect(volume(m), s.id).toBeGreaterThan(0);
      const b = sizeOf(s);
      expect(b.x0, s.id).toBeGreaterThan(0);
      expect(b.y1, s.id).toBeLessThan(0);
      expect(b.x1, s.id).toBeLessThan(scene.widthMm);
      expect(b.y0, s.id).toBeGreaterThan(-scene.heightMm);
      expect(b.z0, s.id).toBeGreaterThan(scene.cardThicknessMm);
      let bad = 0;
      for (let k = 0; k < m.position.length; k += 3) {
        if (!Number.isFinite(m.position[k] + m.position[k + 1] + m.position[k + 2])) bad++;
        if (Math.abs(Math.hypot(m.normal[k], m.normal[k + 1], m.normal[k + 2]) - 1) > 1e-3) bad++;
      }
      if (!isGlueMesh(m)) throw new Error('no glue mesh');
      if (m.look !== 'thread') for (let t = 0; t < m.topCount; t++) if (!(m.normal[3 * m.index[t] + 2] > 0)) bad++;
      expect(bad, s.id).toBe(0);
    }
  });

  it('stand on the paper, not in it', async () => {
    const scene = buildScene3D(await inputFor([{ x: 0.4, y: 0.4, glue: 'none' }, { x: 0.5, y: 0.45, glue: 'none', kind: 'rect' as ShapeKind }], [{ glue: 'hot-glue', strokes: [{ widthMm: 4, points: wave(15, 75, 90, 9) }] }]));
    const glue = glueOf(scene).find((s) => s.id.includes('glue0'))!;
    const m = glue.mesh;
    if (!isGlueMesh(m)) throw new Error('no glue mesh');
    let n = 0, onPaper = 0, worst = Infinity, thin = Infinity;
    const b = sizeOf(glue);
    for (let x = b.x0 + 0.3; x < b.x1; x += 1.3)
      for (let y = b.y0 + 0.2; y < b.y1; y += 1.1) {
        const low = heightAt(m, m.topCount, m.index.length, x, y);
        if (low === null) continue;
        const tops = scene.sheets.map((s) => frontAt(s, x, y));
        if (tops.slice(1).some((z) => z !== null)) onPaper++;
        worst = Math.min(worst, low - Math.max(...tops.map((z) => z ?? 0)));
        thin = Math.min(thin, heightAt(m, 0, m.topCount, x, y)! - low);
        n++;
      }
    expect(n).toBeGreaterThan(80);
    expect(onPaper).toBeGreaterThan(20);
    expect(thin).toBeGreaterThan(0);
    // (0.03: between two nodes at the very edge of a sheet)
    expect(worst).toBeGreaterThan(-0.03);
  });

  it('are as high as the app says and lie where the line was drawn', async () => {
    const high: Record<string, number> = {};
    for (const [type, w] of [['hot-glue', 5], ['pva', 3], ['glitter-glue', 3]] as const) {
      const scene = buildScene3D(await inputFor([], [{ glue: type, strokes: [{ widthMm: w, points: wave(20, 60, 60, 0) }] }]), ON_FLAT);
      const b = sizeOf(glueOf(scene)[0]);
      high[type] = b.z1 - scene.cardThicknessMm;
      expect(b.x0, type).toBeGreaterThan(20 - w);
      expect(b.x1, type).toBeLessThan(80 + w);
      expect(-b.y1, type).toBeGreaterThan(60 - w);
      expect(-b.y0, type).toBeLessThan(60 + w);
      expect(b.y1 - b.y0, type).toBeGreaterThan(0.7 * w);
    }
    expect(high['hot-glue']).toBeGreaterThan(0.8);
    expect(high['hot-glue']).toBeLessThan(3);
    expect(high.pva).toBeGreaterThan(0.1);
    expect(high.pva).toBeLessThan(high['hot-glue']);
    expect(high['glitter-glue']).toBeLessThan(high['hot-glue']);
  });

  it.each(['hot-glue', 'pva', 'glitter-glue'] as const)('squeezed-out %s never comes up through its own paper', async (glue) => {
    const scene = buildScene3D(await inputFor([{ x: 0.5, y: 0.5, glue, rotation: 0.3 }]));
    const m = glueOf(scene).find((s) => s.id.includes('#under'))!.mesh;
    if (!isGlueMesh(m)) throw new Error('no glue mesh');
    const paper = scene.sheets.find((s) => s.layerId === 'layer-0' && s.kind !== 'film')!;
    let covered = 0, through = 0, n = 0;
    // in the middle and near the corners of every triangle seen from above
    const at = (t: number, w: number[], q: number) => w[0] * m.position[3 * m.index[t] + q] + w[1] * m.position[3 * m.index[t + 1] + q] + w[2] * m.position[3 * m.index[t + 2] + q];
    for (let t = 0; t < m.topCount; t += 3)
      for (const w of [[0.34, 0.33, 0.33], [0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9]]) {
        n++;
        const top = frontAt(paper, at(t, w, 0), at(t, w, 1));
        if (top === null) continue;
        covered++;
        if (at(t, w, 2) > top) through++;
      }
    // (it does reach under: the seam is hidden)
    expect(covered).toBeGreaterThan(0);
    expect(through / n, `${through} of ${covered} of ${n}`).toBeLessThan(0.003);
  });

  it('the raised ground is as high as the glue, and as it was beside it', async () => {
    const scene = buildScene3D(await inputFor([], [{ glue: 'hot-glue', strokes: [{ widthMm: 5, points: wave(20, 60, 60) }] }]));
    const glue = glueOf(scene);
    const m = glue[0].mesh;
    if (!isGlueMesh(m)) throw new Error('no glue mesh');
    const g = makeGrid(-2, -scene.heightMm - 2, scene.widthMm + 2, 2, 0);
    const [box] = raiseGround(g, glue);
    expect(box.top).toBeCloseTo(sizeOf(glue[0]).z1, 5);
    let on = 0, worst = 0;
    for (let j = 0; j < g.h; j += 3)
      for (let i = 0; i < g.w; i += 3) {
        const z = heightAt(m, 0, m.topCount, g.x0 + i * g.cell, g.y0 + j * g.cell);
        worst = Math.max(worst, Math.abs(g.z[j * g.w + i] - (z ?? 0)));
        if (z !== null) on++;
      }
    expect(on).toBeGreaterThan(100);
    expect(worst).toBeLessThan(1e-3);
  });

  it('only glue with a body is solid; then its film is left out', async () => {
    const line = (glue: GlueTypeId, widthMm: number): Lines => ({ glue, strokes: [{ widthMm, points: wave(20, 60, 60) }] });
    const input = await inputFor([{ x: 0.5, y: 0.5, glue: 'hot-glue' }], [line('glue-stick', 9), line('pva', 9), line('pva', 3), line('hot-glue', 4)]);
    const solid = (i: number) => isSolidGlue(input.layers.find((l) => l.layer.id === `glue-${i}`)!, null, 'layer');
    expect([0, 1, 2, 3].map(solid)).toEqual([false, false, true, true]);
    const films = buildScene3D(input).sheets.filter((s) => s.kind === 'film').map((s) => s.layerId);
    expect(films).toContain('glue-0');
    expect(films).toContain('glue-1');
    for (const id of ['glue-2', 'glue-3', 'layer-0']) expect(films).not.toContain(id);
  });

  it('are the same bytes for the same card', async () => {
    const a = glueOf(buildScene3D(await everything())), b = glueOf(buildScene3D(await everything()));
    expect(b.map((s) => `${s.id} ${s.meshVersion}`)).toEqual(a.map((s) => `${s.id} ${s.meshVersion}`));
    a.forEach((s, i) => {
      expect(b[i].mesh.position).toEqual(s.mesh.position);
      expect(b[i].mesh.index).toEqual(s.mesh.index);
    });
  });

  it('unchanged glue is not made again while something else moves; paper pushed under it lifts it', async () => {
    let project!: Project;
    const input = await inputFor([{ x: 0.3, y: 0.7, glue: 'none' }, { x: 0.7, y: 0.8, glue: 'hot-glue' }], [{ glue: 'hot-glue', strokes: [{ widthMm: 4, points: wave(20, 40, 60) }] }], (p) => (project = p));
    const builder = new SceneBuilder();
    const first = glueOf(builder.build(input, ON_FLAT));
    const before = { ...glueStats };
    const moved = (x: number, y: number) => {
      const p = { ...project, layers: project.layers.map((l, i) => (i ? l : { ...l, transform: { ...l.transform, x: x * project.canvas.widthPx, y: y * project.canvas.heightPx } })) } as Project;
      return glueOf(builder.build(E.engine.renderInput(p), ON_FLAT));
    };
    const same = moved(0.25, 0.65);
    expect(same.length).toBe(first.length);
    same.forEach((s, i) => expect(s.mesh, s.id).toBe(first[i].mesh));
    expect([glueStats.fields, glueStats.plans, glueStats.meshes]).toEqual([before.fields, before.plans, before.meshes]);

    const lifted = moved(0.4, 0.23);
    const line = (q: Solid3D[]) => q.find((s) => s.id === 'glue-0#layer-glue0')!;
    expect(line(lifted).mesh).not.toBe(line(first).mesh);
    expect(sizeOf(line(lifted)).z1).toBeGreaterThan(sizeOf(line(first)).z1 + 0.05);
    // (the drops of the other piece stay as they are; the bead is pressed by the step it now crosses, so its shape is worked out again)
    const drops = (q: Solid3D[]) => q.find((s) => s.layerId === 'layer-1')!;
    expect(drops(lifted).mesh).toBe(drops(first).mesh);
    expect([glueStats.fields, glueStats.plans]).toEqual([before.fields + 1, before.plans + 1]);
  });

  it('fades with its layer and keeps to a sensible number of triangles', async () => {
    const big: Lines = { glue: 'hot-glue', strokes: Array.from({ length: 12 }, (_, i) => ({ widthMm: 8, points: wave(8, 12 + 13 * i, 110) })) };
    const [full] = glueOf(buildScene3D(await inputFor([], [big])));
    const [half] = glueOf(buildScene3D(await inputFor([], [{ ...big, opacity: 0.5 }])));
    expect(half.meshVersion).not.toBe(full.meshVersion);
    expect(isGlueMesh(half.mesh) && half.mesh.opacity).toBe(0.5);
    expect(full.mesh.index.length / 3).toBeLessThan(25000);
    const all = glueOf(buildScene3D(await everything())).reduce((n, s) => n + s.mesh.index.length / 3, 0);
    expect(all).toBeLessThan(60000);
  });
});

describe('what is put down after the glue', { timeout: 60000 }, () => {
  it('tape over a line of hot glue goes over it and is drawn after it', async () => {
    const tape = async (lines: Lines[]) => {
      const scene = buildScene3D(await inputFor([], lines, (p) => {
        const t = createTapeLayer(p, 0.5 * p.canvas.widthPx, 0.5 * p.canvas.heightPx);
        t.lengthMm = 40;
        p.layers.push(t);
      }), ON_FLAT);
      const at = scene.sheets.findIndex((s) => s.kind === 'tape');
      let top = 0;
      for (let k = 2; k < scene.sheets[at].mesh.position.length; k += 3) top = Math.max(top, scene.sheets[at].mesh.position[k]);
      return { top, at, glue: glueOf(scene), scene };
    };
    const flat = await tape([]);
    const over = await tape([{ glue: 'hot-glue', strokes: [{ widthMm: 4, points: wave(35, 88.9, 57, 0) }] }]);
    expect(over.glue.length).toBeGreaterThan(0);
    expect(over.top).toBeGreaterThan(flat.top + 0.8);
    expect(over.scene.topMm).toBeGreaterThanOrEqual(over.top);
    for (const g of over.glue) expect(g.above).toBeLessThanOrEqual(over.at);
  });
});

describe('glue laid in small parts', () => {
  const LINES: Lines[] = [{ glue: 'hot-glue', strokes: [{ widthMm: 5, points: [[30, 40], [70, 46]] }] }, { glue: 'pva', strokes: [{ widthMm: 3, points: [[30, 90], [80, 100]] }] }];
  const glueOf = (s: Scene3D): unknown => s.solids.filter((q) => q.kind === 'glue').map((q) => [q.id, q.meshVersion, q.mesh.position, q.mesh.normal, q.mesh.index]);
  it('is the same when another builder lays the same glue elsewhere in between, or it was given up half way before', async () => {
    const here = await inputFor([{ x: 0.4, y: 0.4, glue: 'hot-glue' }], LINES);
    // (the very same layers, each a little further on)
    const there = { ...here, layers: here.layers.map((l) => ({ ...l, layerMatrix: l.layerMatrix.map((v, i) => (i === 6 ? v + 17 : v)) as unknown as typeof l.layerMatrix })) };
    const want = glueOf(new SceneBuilder().build(here));
    new SceneBuilder().build(there);
    for (const stops of [3, 10, 25, 60]) {
      const given = new SceneBuilder().buildSteps(here);
      for (let i = 0; i < stops; i++) given.next();
      expect(glueOf(new SceneBuilder().build(here))).toEqual(want);
      new SceneBuilder().build(there);
    }
    const steps = new SceneBuilder().buildSteps(here);
    let n = 0, built: Scene3D | null = null;
    while (!built) {
      const r = steps.next();
      if (r.done) built = r.value;
      else n++, new SceneBuilder().build(there); // (at every stop: what is kept is another's each time)
    }
    expect(n).toBeGreaterThan(40);
    expect(glueOf(built)).toEqual(want);
  }, 30000);
});
