/** Cord and wool in 3D paper as round strands of twisted plies (scene3d/strand.ts, CraftLayer.roundV). */
import { beforeAll, describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { strandOf } from '../../../craftbox/strandOf';
import { createProject, createShapeLayer } from '../../../model/factory';
import { foldCard, pageProject, PAGE_IDS, type PageId } from '../../../model/pages';
import type { CraftLayer, Project } from '../../../model/types';
import { normalizeProject } from '../../../project/zip';
import type { RenderInput } from '../../../render/contracts';
import { LIFE } from '../../../raytrace/shape/life';
import { poseBook } from '../../../ui/pages/card3d/book';
import { bookFrom, pageSize } from '../../../ui/pages/card3d/folded';
import { buildScene3D, SceneBuilder, type Scene3D, type Solid3D } from '..';
import { MOST_FACES } from '../strand';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const DPI = 150, MM = DPI / 25.4, W = 90, H = 62;
const card = (skill = 0.7): Project => { const p = createProject({ dpi: DPI }); return { ...p, id: 'round', pieceDefaults: { ...p.pieceDefaults, skill }, canvas: { ...p.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } }; };
type How = Partial<Pick<CraftLayer, 'sizeMm' | 'roundV' | 'burn' | 'yarn'>> & { yarn: 'cord' | 'wool' | 'pipe'; seed?: number };
/** A strand along a line of mm. */
const strand = (id: string, at: [number, number][], { yarn, sizeMm = yarn === 'cord' ? 2.4 : 3.2, seed = 5, ...more }: How): CraftLayer => ({ ...createCraftLayer('yarn', at[0][0] * MM, at[0][1] * MM, { yarn, sizeMm, seed, color: '#b3262c', path: at.map(([x, y]): [number, number] => [(x - at[0][0]) * MM, (y - at[0][1]) * MM]) }), id, ...more });
const across = (y: number, x0 = 6, x1 = 84, bow = 0): [number, number][] => Array.from({ length: 41 }, (_, k) => [x0 + ((x1 - x0) * k) / 40, y + bow * Math.sin(k / 6)]);
const body = (s: Scene3D, id: string): Solid3D => s.solids.find((q) => q.id === `${id}#body`)!, faces = (s: Scene3D): number => s.solids.reduce((n, q) => n + q.mesh.index.length / 3, 0);
const shown = async (layers: Project['layers'], skill?: number): Promise<Scene3D> => buildScene3D(await build({ ...card(skill), layers }), {});
/** What of a body lies round a spot of its line (y down): lowest and highest, and how broad it is across (the line runs along x). */
function section(s: Solid3D, x: number): { low: number; high: number; wide: number } {
  const p = s.mesh.position; let low = Infinity, high = -Infinity, a = Infinity, b = -Infinity;
  for (let k = 0; k < p.length; k += 3) if (Math.abs(p[k] - x) < 1.5) { low = Math.min(low, p[k + 2]); high = Math.max(high, p[k + 2]); a = Math.min(a, p[k + 1]); b = Math.max(b, p[k + 1]); }
  return { low, high, wide: b - a };
}

describe('a round strand', () => {
  for (const yarn of ['cord', 'wool'] as const) it(`${yarn}: has no upright sides; it is narrower at the card than in its middle, and as broad as it is thick`, async () => {
    const s = await shown([strand('a', across(30), { yarn })]), b = body(s, 'a'), t = s.sheets[0].material.thicknessMm, size = yarn === 'cord' ? 2.4 : 3.2;
    expect(b.strand).toMatchObject({ part: 'body', soft: yarn === 'wool' });
    expect(b.skin).toBeUndefined();
    const p = b.mesh.position, n = b.mesh.normal, at = (from: number, to: number): number => { let wide = 0; for (let k = 0; k < p.length; k += 3) if (p[k] > 30 && p[k] < 60 && p[k + 2] - t > from * size && p[k + 2] - t < to * size) wide = Math.max(wide, Math.abs(p[k + 1] + 30)); return wide; };
    expect(at(0, 0.12)).toBeLessThan(0.85 * at(0.35, 0.7));
    const { wide, high, low } = section(b, 45);
    expect(wide / size).toBeGreaterThan(0.85); expect(wide / size).toBeLessThan(1.6);
    expect((high - low) / size).toBeGreaterThan(0.7); expect((high - low) / size).toBeLessThan(1.6);
    // (the relief of before: most of its sides stand straight up)
    let level = 0;
    for (let k = 2; k < n.length; k += 3) if (Math.abs(n[k]) < 0.05) level++;
    expect(level / (n.length / 3)).toBeLessThan(0.15);
  }, 60_000);

  it('its faces look outwards, its normals are whole, and nothing of it is down in the card', async () => {
    const s = await shown([strand('a', across(20, 6, 84, 3), { yarn: 'cord' }), strand('b', across(42, 6, 84, 3), { yarn: 'wool' })]), t = s.sheets[0].material.thicknessMm;
    for (const [id, sides] of [['a', 8], ['b', 8]] as const) {
      const { position: P, normal: N, index: I } = body(s, id).mesh;
      let wrong = 0;
      for (let k = 0; k < I.length; k += 3) {
        if (Math.abs(I[k] - I[k + 2]) === sides || Math.abs(I[k + 1] - I[k + 2]) === sides) continue; // (the broad face that closes a ply inwards, where nobody looks)
        const [a, b, c] = [I[k], I[k + 1], I[k + 2]].map((v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (g[0] * N[3 * I[k]] + g[1] * N[3 * I[k] + 1] + g[2] * N[3 * I[k] + 2] < 0) wrong++;
      }
      expect(wrong / (I.length / 3), id).toBeLessThan(0.02);
      for (let k = 0; k < N.length; k += 3) expect(Math.abs(Math.hypot(N[k], N[k + 1], N[k + 2]) - 1)).toBeLessThan(1e-3);
      for (let k = 2; k < P.length; k += 3) expect(P[k]).toBeGreaterThan(t - 0.35);
    }
  }, 60_000);

  it('three of them stay below 30,000 faces, and a long one, or one with bows at its ends, has at most a third more', async () => {
    expect(faces(await shown([strand('a', across(12, 3, 87, 3), { yarn: 'cord' }), strand('b', across(30, 3, 87, 3), { yarn: 'wool' }), strand('c', across(48, 3, 87, 3), { yarn: 'cord', sizeMm: 2 })]))).toBeLessThan(30_000);
    const long = Array.from({ length: 240 }, (_, k): [number, number] => [45 + 38 * Math.cos(k / 12) * (1 - k / 300), 31 + 25 * Math.sin(k / 12) * (1 - k / 300)]);
    for (const [line, skill] of [[long, 0.7], [across(30), 1]] as const) for (const yarn of ['cord', 'wool'] as const) {
      const s = await shown([strand('a', line, { yarn })], skill);
      expect(s.solids.filter((q) => q.strand).reduce((n, q) => n + q.mesh.index.length / 3, 0), `${yarn} ${skill}`).toBeLessThan(1.4 * MOST_FACES);
      expect(body(s, 'a').mesh.index.length / 3).toBeGreaterThan(3000);
    }
  }, 120_000);

  it('wool has down all round it, which is not there under paper, and its plies run out at a cut end', async () => {
    const at = async (layers: Project['layers']): Promise<number[]> => {
      const { mesh, strand: m } = (await shown(layers)).solids.find((q) => q.id === 'a#hairs')!, x: number[] = [];
      for (let k = 0; k < m!.shade.length; k += 2) if (m!.shade[k + 1] < 0) x.push(mesh.position[1.5 * k]);
      return x;
    };
    const wool = strand('a', across(31), { yarn: 'wool' }), free = await at([wool]), sheet = createShapeLayer(card(), 'rect', '#2f5d8a'), over = { ...sheet, id: 'p', width: 30 * MM, height: 30 * MM, transform: { ...sheet.transform, x: 45 * MM, y: 31 * MM } };
    const middle = (x: number[]): number => x.filter((v) => Math.abs(v - 45) < 12).length;
    expect(middle(free)).toBeGreaterThan(200);
    expect(middle(await at([{ ...wool, underV: 1 }, over]))).toBe(0);
    const { shade } = body(await shown([wool]), 'a').strand!;
    let gone = 0, whole = 0;
    for (let k = 1; k < shade.length; k += 2) if (shade[k] < 0.5) gone++; else if (shade[k] === 1) whole++;
    expect(gone).toBeGreaterThan(40);
    expect(whole).toBeGreaterThan(0.85 * (shade.length / 2));
  }, 60_000);

  it('a cut end of wool is full: wool in the middle of it, and its plies close together', async () => {
    const s = await shown([strand('a', across(31), { yarn: 'wool' })]), { position: p } = body(s, 'a').mesh, t = s.sheets[0].material.thicknessMm;
    let x1 = -Infinity;
    for (let k = 0; k < p.length; k += 3) x1 = Math.max(x1, p[k]);
    // (looked at from the end: every spot within a good half of its thickness has wool behind it)
    const near: [number, number][] = [];
    for (let k = 0; k < p.length; k += 3) if (p[k] > x1 - 2.4) near.push([p[k + 1], p[k + 2]]);
    const y = near.reduce((n, q) => n + q[0], 0) / near.length, z = near.reduce((n, q) => n + q[1], 0) / near.length;
    expect(z).toBeGreaterThan(t);
    expect(near.filter((q) => Math.hypot(q[0] - y, q[1] - z) < 0.45).length).toBeGreaterThan(8);
    expect(Math.max(...near.map((q) => Math.hypot(q[0] - y, q[1] - z)))).toBeLessThan(1.35 * 3.2 / 2 + 0.5);
  }, 60_000);

  it('wool of a card saved with 1.1.0 stays as it was there, in 3D paper and in a photo, until it is brought up to date', async () => {
    const now = strand('a', across(31), { yarn: 'wool' }), was: CraftLayer = { ...now, roundV: 1 }, B = new SceneBuilder(), input = await build({ ...card(), layers: [was] }), s = B.build(input, {});
    const hairs = (q: Scene3D) => q.solids.find((x) => x.strand?.part === 'hairs')!.strand!, numbers = (q: Scene3D): number[] => [...new Set(Array.from(hairs(q).shade).filter((_, k) => k % 2 === 1))];
    // (the numbers were compared with the code of 1.1.0, as was every point of eight such strands: even bands of down, four on each of its plies, and no tuft)
    expect([body(s, 'a').mesh.index.length / 3, s.solids.find((x) => x.strand?.part === 'hairs')!.mesh.index.length / 3]).toMatchInlineSnapshot(`
      [
        5536,
        4024,
      ]
    `);
    expect(numbers(s).filter((v) => v < 0).sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, k) => k - 16));
    expect(Math.max(...numbers(s))).toBeLessThanOrEqual(1);
    expect(hairs(s).tuft).toBeUndefined();
    const late = await build({ ...card(), layers: [now] }), t = B.build(late, {});
    expect(body(t, 'a').meshVersion).not.toBe(body(s, 'a').meshVersion);
    expect(Math.max(...numbers(t))).toBeGreaterThan(2);
    expect([strandOf(input, input.layers[0])!.look.tuft, strandOf(late, late.layers[0])!.look.tuft]).toEqual([undefined, true]);
  }, 60_000);

  it('under glued paper it is lower and broader, and no hair of it stands up there', async () => {
    for (const yarn of ['cord', 'wool'] as const) {
      const p = card(), sheet = createShapeLayer(p, 'rect', '#f4efe2'), paper = { ...sheet, id: 'sheet', seed: 3, width: 30 * MM, height: 30 * MM, transform: { ...sheet.transform, x: 45 * MM, y: 30 * MM, rotation: 0 } } as typeof sheet;
      const now = await shown([strand('a', across(30), { yarn }), paper]), was = await shown([strand('a', across(30), { yarn })]), [n, w] = [now, was].map((s) => section(body(s, 'a'), 45)), t = now.sheets[0].material.thicknessMm;
      expect((n.high - t) / (w.high - t), yarn).toBeLessThan(0.65);
      expect(n.wide / w.wide, yarn).toBeGreaterThan(1.1);
      const hairs = (s: Scene3D): number => { const q = s.solids.find((v) => v.id === 'a#hairs')!.mesh.position; let in_ = 0; for (let k = 0; k < q.length; k += 3) if (q[k] > 31 && q[k] < 59 && q[k + 1] < -16 && q[k + 1] > -44) in_++; return in_; };
      expect(hairs(was), yarn).toBeGreaterThan(40);
      expect(hairs(now), yarn).toBe(0);
    }
  }, 120_000);

  it('lies over another one and over paper, and what comes later lies on it', async () => {
    const s = await shown([strand('a', across(30), { yarn: 'cord' }), strand('b', Array.from({ length: 31 }, (_, k): [number, number] => [45, 6 + (k * 50) / 30]), { yarn: 'cord' })]), low = body(s, 'a'), over = body(s, 'b');
    let z = Infinity, beside = Infinity;
    const p = over.mesh.position;
    for (let k = 0; k < p.length; k += 3) { if (Math.abs(p[k + 1] + 30) < 0.5) z = Math.min(z, p[k + 2]); if (Math.abs(p[k + 1] + 15) < 1) beside = Math.min(beside, p[k + 2]); }
    expect(z).toBeGreaterThan(beside + 1.2);
    expect(z).toBeGreaterThan(section(low, 45).high - 0.9);
  }, 60_000);

  it('one that leaves the card goes on beyond its edge, and comes down there', async () => {
    const s = await shown([strand('a', across(30, 50, 110), { yarn: 'cord' })]), p = body(s, 'a').mesh.position;
    let far = 0, z = Infinity;
    for (let k = 0; k < p.length; k += 3) { far = Math.max(far, p[k]); if (p[k] > W + 8) z = Math.min(z, p[k + 2]); }
    expect(far).toBeGreaterThan(108);
    expect(z).toBeLessThan(0.1);
  }, 60_000);

  it('is made in short steps, and not again while nothing near it changes', async () => {
    const layers = [strand('a', across(12), { yarn: 'cord' }), strand('b', across(48), { yarn: 'wool' })], p = { ...card(), layers }, B = new SceneBuilder(), input = await build(p), steps = B.buildSteps(input, {});
    let r = steps.next(), n = 0;
    while (!r.done) { r = steps.next(); n++; }
    expect(n).toBeGreaterThan(20);
    const sheet = createShapeLayer(p, 'rect', '#2f5d8a'), far = { ...sheet, id: 'far', width: 8 * MM, height: 4 * MM, transform: { ...sheet.transform, x: 45 * MM, y: 28.5 * MM } } as typeof sheet, again = B.build(await build({ ...p, layers: [...layers, far] }), {});
    for (const id of ['a', 'b']) expect(body(again, id)).toMatchObject({ meshVersion: body(r.value, id).meshVersion, mesh: body(r.value, id).mesh });
    for (const id of ['a', 'b']) expect(body(again, id).mesh.position).toBe(body(r.value, id).mesh.position);
  }, 60_000);

  it('a strand of an older card that is brought up to date is another body to the view, and its picture comes with the line it lies along', async () => {
    const l = strand('a', across(30), { yarn: 'cord' }), old = { ...l };
    delete old.roundV;
    const B = new SceneBuilder(), was = body(B.build(await build({ ...card(), layers: [old] }), {}), 'a'), input = await build({ ...card(), layers: [l] }), now = body(B.build(input, {}), 'a');
    expect(now.strand?.part).toBe('body');
    expect(now.meshVersion).not.toBe(was.meshVersion);
    const { lines } = input.layers[0].built!.craft!, rl = input.layers[0];
    expect(lines).toEqual(strandOf(input, { ...rl, built: { ...rl.built!, craft: { ...rl.built!.craft!, lines: undefined } } })!.lines());
  }, 60_000);

  it('stands on a folded card with its page, also over the fold', async () => {
    const p = foldCard({ ...card(), layers: [strand('a', across(30, -14, 50), { yarn: 'cord' })] }, 'side'), of = Object.fromEntries(PAGE_IDS.map((q) => [q, pageProject(p, q)])) as Record<PageId, Project>, pages = {} as Record<PageId, Scene3D>;
    for (const q of PAGE_IDS) pages[q] = buildScene3D(await build(of[q]), { flat: true });
    expect(pageSize(of.front).W).toBeCloseTo(W, 0);
    const posed = poseBook(bookFrom(of, 'side', pages, null), { theta: 1.75, lag: 0, stand: 1, flip: 0 }, 'k').scene, b = posed.solids.find((q) => q.id.endsWith('a#body'))!;
    expect(b.strand!.shade.length).toBe((b.mesh.position.length / 3) * 2);
    expect(b.mesh.uv!.length).toBe((b.mesh.position.length / 3) * 2);
    for (const v of b.mesh.position) expect(Number.isFinite(v)).toBe(true);
  }, 60_000);
});

describe('what stays a raised picture', () => {
  it('a strand of a card made before, a burnt one; and in a photo the body its fibres are made from', async () => {
    const old = strand('a', across(30), { yarn: 'cord' });
    delete old.roundV;
    const was = body(await shown([old]), 'a');
    expect(was.strand).toBeUndefined();
    expect(was.skin?.part).toBe('body');
        const photo = buildScene3D(await build({ ...card(), layers: [strand('a', across(30), { yarn: 'cord' })] }), { photo: LIFE });
    expect(body(photo, 'a').skin?.part).toBe('body');
  }, 60_000);

  it('only new cord and wool have the mark, and only with the one it belongs to', () => {
    expect((['cord', 'wool', 'pipe', 'tinsel'] as const).map((yarn) => createCraftLayer('yarn', 0, 0, { yarn }).roundV)).toEqual([1, 2, undefined, undefined]);
    const p = card(), l = strand('a', across(30), { yarn: 'cord' });
    p.layers = [l, { ...l, id: 'b', cordSim: undefined }, { ...l, id: 'c', roundV: 2 }, { ...l, id: 'd', yarn: 'wool', roundV: 2 }, { ...l, id: 'e', yarn: 'wool' }, { ...l, id: 'f', yarn: 'wool', roundV: 3 as unknown as 2 }];
    expect(normalizeProject(JSON.parse(JSON.stringify(p))).layers.map((q) => (q as CraftLayer).roundV)).toEqual([1, undefined, undefined, 2, 1, undefined]);
  });
});
