/** A piece just laid down is picked, framed and outlined at once, by what is planned for it; the cut line takes over when it is there. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MaskData } from '../../assets/assetStore';
import { packStroke } from '../../build/drawing';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import type { ImageLayer, Layer, Project, ShapeKind, ShapeLayer, Vec2 } from '../../model/types';
import type { onPlanned as OnPlanned, plannedOf as PlannedOf } from '../planned';

const store = vi.hoisted(() => ({ mask: null as unknown }));
vi.mock('../../assets/assetStore', async (real) => ({ ...(await real<object>()), peekMaskData: () => store.mask }));

let E: typeof import('../Engine'), G: typeof import('../../ui/viewport/geometry');
let plannedOf: typeof PlannedOf, onPlanned: typeof OnPlanned;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../Engine');
  G = await import('../../ui/viewport/geometry');
  ({ plannedOf, onPlanned } = await import('../planned'));
  E.engine.builder.setWorkers(false);
});
beforeEach(() => void (store.mask = null));

const MM = 60 / 25.4;
const card = (): Project => ({ ...createProject({ dpi: 60 }), id: 'p_planned' });
const at = <T extends Layer>(l: T, x: number, y: number, rotation = 0, scale = 1): T => ({ ...l, transform: { ...l.transform, x, y, rotation, scale } });
const shape = (p: Project, kind: ShapeLayer['shape'], id: string): ShapeLayer => ({ ...createShapeLayer(p, kind, '#c33'), id, seed: 7 });
const latest = (l: Layer) => E.engine.builder.latest(l.id);
/** A round subject in the middle of a picture of 200 x 100. */
const round = (): MaskData => ({ width: 200, height: 100, data: Uint8Array.from({ length: 20000 }, (_, i) => (Math.hypot((i % 200) - 99.5, Math.floor(i / 200) - 49.5) < 40 ? 255 : 0)) });
const photo = (p: Project, id: string, mask = false): ImageLayer => ({
  ...createImageLayer(p, { sourceAssetId: 'src', maskAssetId: mask ? 'mask' : null, crop: { x: 0, y: 0, w: 200, h: 100 } }), id, sourceScale: 1, look: { cut: { marginMm: 2 } },
});

const KINDS: ShapeKind[] = ['rect', 'circle', 'star', 'heart', 'tree', 'snowflake', 'ornament', 'stocking', 'bell', 'candy-cane', 'gift', 'moon', 'cake', 'star-hole', 'house'];
const boxOf = (r: Vec2[][]): number[] => { const b = G.cornersBox(r.flat()); return [b.x0, b.y0, b.x1, b.y1]; };

describe('what is planned', () => {
  it.each(KINDS)('a %s: the drawn line lies where it is cut, within 2 mm (a snowflake: the round it is folded from, 4)', async (kind) => {
    const p = card(), l = at(shape(p, kind, `s_${kind}`), 150, 200);
    p.layers = [l];
    const plan = plannedOf(p, l)!;
    const built = (await E.engine.builder.ensure(p, l))!, k = 1 / built.buildScale;
    const cut = boxOf(built.pieces.flatMap((q) => q.rings.map((r) => r.map(([x, y]): Vec2 => [x * k, y * k]))));
    boxOf(plan.flat() as Vec2[][]).forEach((v, i) => expect(Math.abs(v - cut[i]), `side ${i}`).toBeLessThan((kind === 'snowflake' ? 4 : 2) * MM));
  });

  it('a photo: the print, or the subject with its margin as soon as its mask is known; not what lies beside it', () => {
    const p = card(), whole = photo(p, 'a'), cut = photo(p, 'b', true), m = 2 * MM;
    expect(onPlanned(plannedOf(p, whole)!, 98, 48)).toBe(true);
    expect(onPlanned(plannedOf(p, cut)!, 90, 40)).toBe(true); // (not decoded yet: its box)
    store.mask = round();
    const is = plannedOf(p, cut)!;
    for (const [r, on] of [[0, true], [38, true], [40 + m - 2, true], [40 + m + 2, false]] as const)
      for (const a of [0, 1, 2, 3, 4, 5]) expect(onPlanned(is, r * Math.cos(a), r * Math.sin(a)), `${r} from the middle, ${a}`).toBe(on);
    // twice as large on the card the margin stays as wide there
    const big = plannedOf(p, at(cut, 0, 0, 0, 2))!;
    expect(onPlanned(big, 40 + m / 2 - 2, 0)).toBe(true);
    expect(onPlanned(big, 40 + m / 2 + 2, 0)).toBe(false);
    // a subject with nothing in it is no piece
    store.mask = { width: 200, height: 100, data: new Uint8Array(20000) };
    expect(plannedOf(p, cut)).toBeNull();
  });

  it('lettering and drawings by their box, and nothing for what is empty or needs no cutting', () => {
    const p = card(), text = { ...createTextLayer(p, 'HELLO'), sizeMm: 10 };
    expect(onPlanned(plannedOf(p, text)!, 0, 0)).toBe(true);
    expect(onPlanned(plannedOf(p, text)!, 0, 12 * MM)).toBe(false);
    expect(plannedOf(p, { ...text, text: ' ' })).toBeNull();
    const drawn = { ...text, text: '', written: { v: 1 as const, tool: 'pencil' as const, strokes: [packStroke('pencil', '#222', 1, [[10, 5], [30, 15]], 0.5, 1)] } };
    expect(boxOf(plannedOf(p, drawn)!.flat() as Vec2[][]).map((v) => Math.round((v / MM) * 10) / 10)).toEqual([9.5, 4.5, 30.5, 15.5]);
  });
});

describe('picking before it is cut', () => {
  it('a click finds the new piece and never the one under it; the cut line takes over', async () => {
    const p = card(), under = at(shape(p, 'rect', 'under'), 150, 200), star = at(shape(p, 'star', 'star'), 150, 200, 0.3, 0.8);
    under.width = under.height = 60 * MM;
    p.layers = [under];
    await E.engine.builder.ensure(p, under);
    const now: Project = { ...p, layers: [under, star] };
    E.engine.setProject(now);
    expect(latest(star)).toBeUndefined();
    const tip = (star.width / 2) * 0.8 - 3, up: [number, number] = [150 + tip * Math.sin(0.3), 200 - tip * Math.cos(0.3)];
    const beside: [number, number] = [150 + tip * Math.sin(0.3 + Math.PI / 5), 200 - tip * Math.cos(0.3 + Math.PI / 5)];
    const see = () => [E.engine.hitTest(150, 200), E.engine.hitTest(...up), E.engine.hitTest(...beside)];
    expect(see()).toEqual(['star', 'star', 'under']);
    expect(G.hitTestAll(now, 150, 200)).toBe('star');
    // its frame (the marquee, the handles) and the line round it
    const was = G.layerFrame(now, star)!, line = G.layerOutlineLocal(now, star)!;
    expect(line.rings[0].length).toBeGreaterThan(5);
    await E.engine.builder.ensure(now, star);
    expect(latest(star)).toBeDefined();
    expect(E.engine.planned(now, star)).toBeNull();
    expect(see()).toEqual(['star', 'star', 'under']);
    const is = G.layerFrame(now, star)!;
    was.corners.forEach((c, i) => expect(Math.hypot(c[0] - is.corners[i][0], c[1] - is.corners[i][1])).toBeLessThan(2 * MM));
    expect(G.layerOutlineLocal(now, star)!.d).not.toBe(line.d);
  });

  it('hidden and locked pieces are left alone, and one that could not be made does not hide what is under it', () => {
    const p = card(), a = at(shape(p, 'rect', 'h_a'), 150, 200), b = at(shape(p, 'rect', 'h_b'), 150, 200);
    const on = (more: Partial<ShapeLayer>) => { E.engine.setProject({ ...p, layers: [a, { ...b, ...more }] }); return E.engine.hitTest(150, 200); };
    expect(on({})).toBe('h_b');
    expect(on({ visible: false })).toBe('h_a');
    expect(on({ locked: true })).toBe('h_a');
    const failed = vi.spyOn(E.engine.builder, 'failed').mockImplementation((id) => id === 'h_b');
    expect(on({})).toBe('h_a');
    failed.mockRestore();
  });
});
