/**
 * A crease and a pucker on a folding card as it stands or lies open (CUT-227): the panels show them, a ridge on one page is a valley on the
 * other, the pages meet at the fold, and what is glued on goes with the paper.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createShapeLayer } from '../../../../model/factory';
import { OPENING_VERSION, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../../model/pages';
import type { Pinches } from '../../../../model/pinches';
import type { Project } from '../../../../model/types';
import type { RenderInput } from '../../../../render/contracts';
import { buildScene3D, type Scene3D, type Sheet3D } from '../../../../three/scene3d';
import { isGlueMesh } from '../../../../three/scene3d/glueMesh';
import { panel } from '../../../../raytrace/shape/standing';
import { poseBook } from '../book';
import { pageDents } from '../dents';
import { bookFrom, pageSize } from '../folded';

let renderInput: (p: Project) => RenderInput;
let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  renderInput = (p) => E.engine.renderInput(p);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const DPI = 100, MM = 25.4 / DPI;
/** A crease straight across the middle of the front, and a pucker above it. */
function card(fold: FoldKind, pinched: boolean): Project {
  const p = createProject({ dpi: DPI });
  p.id = 'dented';
  const { widthPx: w, heightPx: h } = p.canvas;
  const list: Pinches = { v: 1, list: [{ kind: 'crease', x: -40, y: h / 2, x2: w + 40, y2: h / 2, much: 0.8, skill: 1, n: 3 }, { kind: 'pucker', x: w * 0.3, y: h * 0.2, much: 0.8, skill: 1, n: 4 }] };
  const piece = createShapeLayer(p, 'rect', '#c8372d');
  piece.id = 'across';
  piece.seed = 7;
  piece.width = piece.height = w * 0.3;
  piece.transform = { ...piece.transform, x: w * 0.6, y: h / 2, rotation: 0 };
  p.layers = [piece];
  if (pinched) p.pinches = list;
  p.opening = { v: OPENING_VERSION, fold, open: 'front', parked: {} };
  return p;
}

async function folded(p: Project, fold: FoldKind) {
  const of = Object.fromEntries(PAGE_IDS.map((page) => [page, pageProject(p, page)])) as Record<PageId, Project>;
  const { W, H } = pageSize(of.front), dents = pageDents(of, fold, W, H);
  const pages = {} as Record<PageId, Scene3D>;
  for (const page of PAGE_IDS) pages[page] = buildScene3D(await build(of[page]), { flat: true, dented: dents?.[page] });
  return { book: bookFrom(of, fold, pages, null), dents, W, H };
}

/** The highest z of a sheet's face at a spot, seen from above; NaN beside it. */
function heightAt(s: Sheet3D, X: number, Y: number): number {
  const { position: p, index } = s.mesh, face = s.mesh.groups?.[0] ?? { start: 0, count: index.length };
  let top = NaN;
  for (let k = face.start; k < face.start + face.count; k += 3) {
    const [a, b, c] = [index[k], index[k + 1], index[k + 2]].map((v) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]]);
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / d, v = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / d, w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    const z = u * a[2] + v * b[2] + w * c[2];
    if (!(z <= top)) top = z;
  }
  return top;
}

describe('a crease on a folded card', () => {
  for (const fold of ['side', 'top'] as const) {
    it(`${fold} fold: a ridge in front is a valley behind, and it has run out at the fold`, () => {
      const p = card(fold, true), of = Object.fromEntries(PAGE_IDS.map((page) => [page, pageProject(p, page)])) as Record<PageId, Project>;
      const { W, H } = pageSize(of.front), d = pageDents(of, fold, W, H)!;
      expect(d['inside-right']).toBeUndefined();
      expect(d.back).toBeUndefined();
      const y = -H / 2, behind: [number, number] = fold === 'side' ? [W / 2, y] : [W / 2, -H - y];
      expect(d.front!.z(W / 2, y)).toBeGreaterThan(0.5);
      expect(d['inside-left']!.z(...behind)).toBeCloseTo(-d.front!.z(W / 2, y), 6);
      // (at the fold the two panels meet: left edge of a side fold's front, top of a top fold's)
      expect(Math.abs(fold === 'side' ? d.front!.z(0, y) : d.front!.z(W / 2, 0))).toBe(0);
      expect(pageDents(Object.fromEntries(PAGE_IDS.map((page) => [page, pageProject(card(fold, false), page)])) as Record<PageId, Project>, fold, W, H)).toBeUndefined();
    });
  }

  it('a page looked at on its own lies on its valleys, not down in the table, and its crease runs to the edge by the fold', async () => {
    const p = card('side', true);
    p.pinches = { v: 1, list: [{ ...p.pinches!.list[0], across: 1 }] };
    const { W, H } = pageSize(p), sheetOf = async (q: Project) => buildScene3D(await build(q), {}).sheets.find((s) => s.kind === 'card')!;
    for (const page of ['front', 'back', 'inside-left', 'inside-right'] as const) {
      const now = await sheetOf(pageProject(p, page)), was = await sheetOf(pageProject(card('side', false), page)), low = (s: Sheet3D): number => { let z = Infinity; for (let i = 2; i < s.mesh.position.length; i += 3) z = Math.min(z, s.mesh.position[i]); return z; };
      expect(low(now), page).toBeGreaterThan(low(was) - 0.02);
      const dip = page === 'back' || page === 'inside-left', x = page === 'back' || page === 'inside-left' ? W - 0.5 : 0.5;
      const high = (q: Sheet3D, far: number): number => { let m = dip ? Infinity : -Infinity; for (let y = -H / 2 - 4; y < -H / 2 + 4; y += 0.1) { const z = heightAt(q, far, y); if (Number.isFinite(z)) m = dip ? Math.min(m, z) : Math.max(m, z); } return m - heightAt(q, far, -H * 0.9); };
      const by = (far: number): number => Math.abs(high(now, far) - high(was, far));
      expect(by(x), page).toBeGreaterThan(0.75 * by(W / 2));
    }
  }, 120_000);

  it('lying open, the panel stands up there and what is glued across the crease goes with it', async () => {
    const lying = { theta: Math.PI, lag: 0, stand: 0, flip: 0 };
    const dented = await folded(card('side', true), 'side'), plain = await folded(card('side', false), 'side');
    const a = poseBook(dented.book, lying, 'a').scene, b = poseBook(plain.book, lying, 'b').scene;
    const sheet = (s: Scene3D, id: string) => s.sheets.find((q) => q.id === id)!;
    // the swinging panel lies to the left: the front face down under it, the inside left on top
    const inLeft = (s: Scene3D, x: number, y: number) => heightAt(sheet(s, 'card-inside-left'), x, y);
    const { W, H } = dented;
    // (the inside left lies over x 0..W; its crease is the front's, mirrored across the fold)
    const up = (s: Scene3D) => inLeft(s, W / 2, -H / 2) - inLeft(s, W / 2, -H * 0.85);
    expect(up(a) - up(b)).toBeLessThan(-0.5);
    // on the front's side of the board, seen from above after closing: the piece stays as far over its card as it was
    const closed = { theta: 0.02, lag: 0, stand: 0, flip: 0 };
    const c = poseBook(dented.book, closed, 'c').scene, e = poseBook(plain.book, closed, 'e').scene;
    expect(c.sheets.length).toBe(e.sheets.length);
    const piece = (s: Scene3D) => s.sheets.find((q) => q.kind !== 'card' && q.layerId === 'across')!;
    const cardFront = (s: Scene3D) => sheet(s, 'card-front');
    for (const [dx, dy] of [[0, 0], [8, 0.3], [-7, -2], [3, 5]] as const) {
      const at = (s: Scene3D): number => {
        const p = piece(s).mesh.position;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < p.length; i += 3) (x0 = Math.min(x0, p[i])), (x1 = Math.max(x1, p[i])), (y0 = Math.min(y0, p[i + 1])), (y1 = Math.max(y1, p[i + 1]));
        // (the front faces down when the card is shut: the piece is the lower of the two)
        return -heightAt(piece(s), (x0 + x1) / 2 + dx, (y0 + y1) / 2 + dy) + heightAt(cardFront(s), (x0 + x1) / 2 + dx, (y0 + y1) / 2 + dy);
      };
      expect(Number.isFinite(at(c))).toBe(Number.isFinite(at(e)));
      if (Number.isFinite(at(c))) expect(Math.abs(at(c) - at(e))).toBeLessThan(0.12);
    }
  }, 120_000);

  it('new hot glue throws its 3D paper shadow on a card that lies, not on a page that stands', async () => {
    const p = card('side', false), { widthPx: w, heightPx: h } = p.canvas, g = createGlueLayer(p);
    g.id = 'hot';
    g.seed = 11 * 977; // (one that leaves a thread too)
    g.glue = 'hot-glue';
    g.laid = { v: 1, skill: 0.5, over: 1, meet: 1, foot: 1, shade: 1 };
    g.strokes = [{ points: [[w * 0.2, h * 0.8], [w * 0.8, h * 0.82]], widthMm: 4 }];
    p.layers.push(g);
    let { book } = await folded(p, 'side');
    // (shut, the front lies uppermost; standing, it is upright; a thread of glue as thin as a hair throws none)
    const marked = (stand: number): boolean[] => poseBook(book, { theta: stand ? Math.PI / 2 : 0.02, lag: 0, stand, flip: 0 }, `glue${stand}`).scene.solids.filter((s) => isGlueMesh(s.mesh) && !s.id.endsWith('-hair')).map((s) => isGlueMesh(s.mesh) && !!s.mesh.shade);
    // (the mark comes with the slow shape of the glue, which a busy computer has ready later: the card is made again until it is there)
    for (let i = 0; i < 40 && !marked(0).some((v) => v); i++) {
      await new Promise((r) => setTimeout(r, 500));
      ({ book } = await folded(p, 'side'));
    }
    expect(marked(0).length).toBeGreaterThan(0);
    expect(marked(0).every((v) => v)).toBe(true);
    expect(marked(1).some((v) => v)).toBe(false);
  }, 120_000);

  it('a photo has fine triangles and leaning faces along the ridge', async () => {
    const dented = await folded(card('side', true), 'side'), plain = await folded(card('side', false), 'side');
    const a = panel(dented.book, 'front'), b = panel(plain.book, 'front');
    const near = (m: typeof a): number => {
      let n = 0;
      for (let i = 0; i < m.position.length; i += 3) if (Math.abs(m.position[i + 1] + dented.H / 2) < 1 && m.position[i] > 20 && m.position[i] < 60) n++;
      return n;
    };
    expect(near(a)).toBeGreaterThan(3 * near(b) + 50);
  }, 120_000);
});
