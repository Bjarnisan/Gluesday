/** A pipe cleaner that stands up as a handle (RND-228): one bent wire in every view, through two holes that come and go with it. */
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { foldCard, pageContent, switchPage } from '../../model/pages';
import { sticksOut } from '../../model/cardShapes';
import type { CraftLayer, Project, Vec2 } from '../../model/types';
import { packProject, unpackProject } from '../../project/zip';
import { beginDrag, endDrag } from '../../project/history/coalesce';
import { settleInto, setHoleSheets, unsettled, withHandleHoles } from '../../state/handleHoles';
import { useStore } from '../../state/store';
import { craftSolids, raiseOnCraft, type CraftSite } from '../../three/scene3d/craft';
import { handleForm, placeOn, settled, STEP, type HandleLook } from '../handle';
import { createCraftLayer, craftLocalBox, craftSpec, craftTopMm, feetOf, handleLook, hitCraft, newHandle, onCardPx } from '../model';
import { buildSprite } from '../sprites';

const K = 300 / 25.4;
const look = (over: Partial<HandleLook> = {}): HandleLook => ({ a: [0, 0], b: [70, 0], sizeMm: 6, seed: 5, slop: 0.3, heightMm: 50, lean: 40, ends: 'twisted', edge: [12, 12], through: [true, true], ...over });
const card = (): Project => createProject({ sizeMm: { w: 105, h: 148 }, dpi: 300 });
/** A handle between two spots of the card, mm. */
const handle = (p: Project, a: Vec2 = [15, 12], b: Vec2 = [90, 12], over: Partial<CraftLayer> = {}): CraftLayer => {
  const l = createCraftLayer('yarn', a[0] * K, a[1] * K, { yarn: 'pipe', path: [[0, 0], [(b[0] - a[0]) * K, (b[1] - a[1]) * K]], seed: 5 });
  l.handle = newHandle(p, l);
  return Object.assign(l, over);
};
const layer = (id: string): CraftLayer => useStore.getState().project.layers.find((l) => l.id === id) as CraftLayer;
const pokes = (): { x: number; y: number; n: number }[] => useStore.getState().project.pokes?.list ?? [];
/** Every foot of it stands in a hole of the card. */
const inHoles = (id: string): boolean => feetOf(layer(id)).every((f) => { const [x, y] = onCardPx(layer(id), f); return pokes().some((q) => Math.hypot(q.x - x, q.y - y) < 0.06 * K); });

describe('the wire', () => {
  it('is the same for a seed and another for another, and never a perfect arc', () => {
    expect(handleForm(look())).toEqual(handleForm(look()));
    expect(handleForm(look({ seed: 6 })).strands[0].at).not.toEqual(handleForm(look()).strands[0].at);
    const at = handleForm(look({ slop: 0 })).strands[0].at, n = at.length - 1, skew = at.slice(10, n / 2).map((p, i) => Math.abs(p[2] - at[n - 10 - i][2]));
    expect(Math.max(...skew)).toBeGreaterThan(0.05);
    expect(Math.max(...skew)).toBeLessThan(5);
  });
  it('comes up out of one hole and goes down into the other', () => {
    for (const seed of [1, 2, 3, 4]) for (const slop of [0, 0.3, 1]) {
      const { at } = handleForm(look({ seed, slop })).strands[0], last = at[at.length - 1];
      expect(Math.hypot(at[0][0], at[0][1]) + Math.hypot(last[0] - 70, last[1])).toBeLessThan(0.6 + slop);
      expect(Math.max(at[0][2], last[2])).toBeLessThan(-1);
    }
  });
  it('is bent evenly by a sure hand and crookedly by a child', () => {
    const uneven = (slop: number): number => [1, 2, 3, 4, 5, 6].reduce((sum, seed) => { const { at } = handleForm(look({ seed, slop, ends: 'flat' })).strands[0], n = at.length - 1; let e = 0; for (let i = 0; i <= n; i++) e += Math.hypot(at[i][2] - at[n - i][2], at[i][1] - at[n - i][1]); return sum + e / n; }, 0) / 6;
    expect(uneven(0)).toBeLessThan(2.5);
    expect(uneven(1)).toBeGreaterThan(3 * uneven(0));
  });
  it('leans to the side it is told, and stays under the height the shadows count with', () => {
    for (const lean of [-60, 0, 60]) for (const slop of [0, 0.5, 1]) for (const seed of [1, 2, 3, 4, 5]) {
      const f = handleForm(look({ lean, slop, seed })), out = f.strands[0].at.reduce((s, p) => s + p[1], 0);
      if (lean) expect(Math.sign(out)).toBe(-Math.sign(lean));
      expect(f.topMm + 3).toBeLessThan(craftTopMm('yarn', 6, { heightMm: 50, lean, ends: 'twisted' }));
    }
  });
  it('its ends are wound on, more often by a better hand, or bent flat where nobody sees them', () => {
    const on = (slop: number): number => handleForm(look({ slop })).strands.slice(1).reduce((n, s) => n + s.near.filter(Boolean).length, 0);
    expect(handleForm(look()).strands).toHaveLength(3);
    expect(handleForm(look({ ends: 'flat' })).strands).toHaveLength(1);
    expect(on(0)).toBeGreaterThan(on(0.6));
    expect(handleForm(look({ edge: [null, null] })).strands).toHaveLength(3);
  });
  it('any size and place makes a line, never nonsense', () => {
    for (const over of [{ b: [0, 0] as [number, number] }, { b: [1, 0] as [number, number], heightMm: 120 }, { heightMm: 8, lean: 80 }, { lean: 0, slop: 1, heightMm: 120 }, { through: [false, false] as [boolean, boolean], edge: [null, null] as [null, null] }, { b: [400, 30] as [number, number] }])
      for (const s of handleForm(look(over)).strands) expect([...s.at, ...s.side, ...s.up].flat().every(Number.isFinite) && s.at.length > 3).toBe(true);
  });
  it('hairs give way where two strands are pressed together, and in the hole', () => {
    const f = handleForm(look()), end = f.strands[1], k = end.near.findIndex((n, i) => !!n && i > 40), from = end.at[k], other = end.near[k]!.reduce((a, b) => (Math.hypot(...a.map((v, i) => v - from[i])) < Math.hypot(...b.map((v, i) => v - from[i])) ? a : b));
    const tip = settled(f, end, k, from, [0, 1, 2].map((i) => from[i] + 1.6 * (other[i] - from[i])) as [number, number, number]);
    expect(Math.hypot(...tip.map((v, i) => v - from[i]))).toBeLessThan(Math.hypot(...tip.map((v, i) => v - other[i])) + 0.8);
    const s = f.strands[0], low = placeOn(s, 1), p = settled(f, s, Math.round(1 / STEP), low.from, [low.from[0] + 5, low.from[1], low.from[2]]);
    // (as wide as a tight hole, a hair's breadth into its rim)
    expect(Math.hypot(p[0], p[1])).toBeLessThan(3.2);
  });
});

describe('in the views', () => {
  const p = card(), l = handle(p), PPM = 6;
  let painted: ReturnType<typeof buildSprite> | undefined;
  /** The wire as Standard paints it, painted once. */
  const sprite = (): ReturnType<typeof buildSprite> => (painted ??= buildSprite(craftSpec(p, l, PPM / K), PPM));
  const site = (over: Partial<CraftSite> = {}): CraftSite => ({ layer: l, sprite: sprite(), spriteVersion: 's', at: [1 / PPM, 0, 0, -1 / PPM, 15, -12], ground: () => 0.3, version: 'v', skill: 0.7, handle: handleLook(p, l), ...over });
  it('leans out over the nearer edge, and is not cut off there', () => {
    expect(handleLook(p, l)).toMatchObject({ lean: 45, edge: [12, 12], through: [true, true] });
    expect(newHandle(p, handle(p, [15, 136], [90, 136]))).toMatchObject({ lean: -45 });
    expect(sticksOut({ background: { ...p.background, overEdge: 'cut' } }, l)).toBe(true);
  });
  it('is picked where it is seen, not on the bare card between its feet', () => {
    const b = craftLocalBox(p, l, K), line = handleForm(handleLook(p, l)).strands[0].at, [x, y] = line[line.length >> 1];
    expect(b.y0 / K).toBeLessThan(-20);
    expect([hitCraft(p, l, K, x * K, y * K), hitCraft(p, l, K, 37 * K, 0)]).toEqual([true, false]);
  });
  it('is painted with its height, and nothing of it lies under the card', () => {
    const s = sprite();
    let top = 0, seen = 0;
    for (let i = 0; i < s.w * s.h; i++) { top = Math.max(top, s.geo[4 * i]); if (s.alb[4 * i + 3] > 128) seen++; }
    expect(top).toBeGreaterThan(20);
    expect(top).toBeLessThan(craftTopMm('yarn', 6, l.handle));
    expect(seen / PPM ** 2).toBeGreaterThan(400);
  });
  it('its coarse first look, of fewer and thicker hairs, covers as much of the card in the same colour as the full picture', () => {
    const look = (f: number) => {
      const s = buildSprite(craftSpec(p, l, f), K * f, f);
      let a = 0, red = 0;
      for (let i = 0; i < s.w * s.h; i++) { a += s.alb[4 * i + 3] / 255; red += (s.alb[4 * i + 3] / 255) * s.alb[4 * i]; }
      return { mm2: a / (K * f) ** 2, red: red / a };
    };
    const full = look(1), rough = look(0.3);
    expect(Math.abs(rough.mm2 / full.mm2 - 1)).toBeLessThan(0.06);
    expect(Math.abs(rough.red - full.red)).toBeLessThan(4);
  });
  it.each(['pipe', 'tinsel'] as const)('%s: a body in 3D paper with few triangles, a fine one in a photo; what lies on the card later does not climb it', (yarn) => {
    const tall = { ...l, yarn, handle: { ...l.handle!, heightMm: 120 } }, s = site({ layer: tall, handle: handleLook(p, tall) }), n = (photo: boolean): number => craftSolids({ ...s, photo }).reduce((a, q) => a + q.mesh.index.length / 3, 0);
    expect(n(false)).toBeLessThan(18000);
    expect(n(true)).toBeGreaterThan(5 * n(false));
    for (const q of craftSolids(s)) expect(q.mesh.position.every(Number.isFinite) && q.mesh.normal.every(Number.isFinite)).toBe(true);
    expect(raiseOnCraft({} as never, s, craftSolids(s))).toBeNull();
  });
  it('one that lies flat is made as it was', () => {
    const flat = createCraftLayer('yarn', 0, 0, { yarn: 'pipe', path: [[0, 0], [300, 0]] });
    expect(craftSpec(p, flat, 1)).not.toHaveProperty('handle');
    expect(craftTopMm('yarn', 6)).toBeCloseTo(14.4);
  });
});

describe('its holes', () => {
  beforeEach(() => {
    setHoleSheets(() => []);
    useStore.getState().setProject(card(), { resetHistory: true });
  });
  const st = () => useStore.getState();
  it('are made with it in one step, and gone with it', () => {
    const l = handle(st().project);
    st().addLayer(l);
    expect(pokes()).toHaveLength(2);
    expect(inHoles(l.id)).toBe(true);
    expect(st().past).toHaveLength(1);
    st().updateProject((d) => void (d.layers = d.layers.filter((q) => q.id !== l.id)));
    expect(pokes()).toHaveLength(0);
    st().undo();
    expect(inHoles(l.id)).toBe(true);
    st().undo();
    expect([pokes().length, st().project.layers.length]).toEqual([0, 0]);
  });
  it('go where it goes, turned and moved, also at the end of a drag', () => {
    const l = handle(st().project);
    st().addLayer(l);
    st().updateLayer(l.id, (q) => void ((q.transform.y += 20 * K), (q.transform.rotation = 0.2)));
    expect([pokes().length, inHoles(l.id)]).toEqual([2, true]);
    const before = st().past.length, t = beginDrag('move:1');
    for (let i = 0; i < 3; i++) st().updateLayer(l.id, (q) => void (q.transform.y += 5 * K), { coalesce: 'move:1' });
    expect([unsettled(st().project), inHoles(l.id)]).toEqual([true, false]);
    st().updateProject((d) => settleInto(d, withHandleHoles(null, st().project)), { coalesce: 'move:1' });
    endDrag(t);
    expect([unsettled(st().project), pokes().length, inHoles(l.id), st().past.length - before]).toEqual([false, 2, true, 1]);
  });
  it('a hole that is there already is used, and stays when the handle goes', () => {
    st().updateProject((d) => void (d.pokes = { v: 1, list: [{ x: 17 * K, y: 13 * K, d: 6, t: 'punch', s: 1, n: 77, f: 2 }, { x: 60 * K, y: 80 * K, d: 6, t: 'punch', s: 1, n: 78, f: 2 }] }));
    const l = handle(st().project);
    st().addLayer(l);
    expect([pokes().length, inHoles(l.id), layer(l.id).handle!.holes!.length]).toEqual([3, true, 1]);
    st().updateLayer(l.id, (q) => void delete (q as CraftLayer).handle);
    expect(pokes().map((q) => q.n)).toEqual([77, 78]);
  });
  it('a copy gets its own, and each keeps its own when the other goes', () => {
    const l = handle(st().project);
    st().addLayer(l);
    st().updateProject((d) => void d.layers.push({ ...JSON.parse(JSON.stringify(layer(l.id))), id: 'copy', transform: { ...layer(l.id).transform, y: 60 * K } }));
    expect([pokes().length, inHoles(l.id), inHoles('copy')]).toEqual([4, true, true]);
    st().updateProject((d) => void (d.layers = d.layers.filter((q) => q.id !== l.id)));
    expect([pokes().length, inHoles('copy')]).toEqual([2, true]);
  });
  it('go through a piece that lies there under it, not one above', () => {
    const p = st().project, piece = { ...createShapeLayer(p, 'rect'), id: 'under' }, over = { ...createShapeLayer(p, 'rect'), id: 'over' }, all: Vec2[][] = [[[0, 0], [p.canvas.widthPx, 0], [p.canvas.widthPx, p.canvas.heightPx], [0, p.canvas.heightPx]]];
    setHoleSheets((q) => q.layers.filter((k) => k.kind === 'shape').map((k) => ({ id: k.id, rings: all, at: (x, y) => [x, y] })));
    const l = handle(p);
    st().updateProject((d) => void d.layers.push(piece, l, over));
    const by = (id: string): number => st().project.layers.find((q) => q.id === id)!.pokes?.list.length ?? 0;
    expect([by('under'), by('over'), pokes().length]).toEqual([2, 0, 2]);
    st().updateProject((d) => void (d.layers = d.layers.filter((q) => q.id !== l.id)));
    expect([by('under'), pokes().length]).toEqual([0, 0]);
  });
  it('a leg beside the card has none, and none is asked for again and again', () => {
    const l = handle(st().project, [15, 12], [150, 12]);
    st().addLayer(l);
    expect([pokes().length, unsettled(st().project)]).toEqual([1, false]);
    expect(handleLook(st().project, layer(l.id)).through).toEqual([true, false]);
  });
  it('on a folded card they are on the other face of the leaf too, and go from there with it', () => {
    st().setProject(foldCard(card(), 'side'), { resetHistory: true });
    const l = handle(st().project), back = (): number => pageContent(st().project, 'inside-left').pokes?.list.length ?? 0;
    st().addLayer(l);
    expect([pokes().length, back()]).toEqual([2, 2]);
    // (the other page is open for a while: it is still in its holes)
    const turn = (page: 'front' | 'inside-left'): void => useStore.setState({ project: switchPage(st().project, page) });
    turn('inside-left');
    st().updateProject((d) => void (d.name = 'other'));
    expect(pokes()).toHaveLength(2);
    turn('front');
    expect(pokes()).toHaveLength(2);
    st().updateLayer(l.id, (q) => void (q.transform.y += 10 * K));
    expect(back()).toBe(2);
    st().updateProject((d) => void (d.layers = d.layers.filter((q) => q.id !== l.id)));
    expect([pokes().length, back()]).toEqual([0, 0]);
  });
});

describe('saving', () => {
  const read = (l: unknown): CraftLayer => unpackProject(packProject({ ...card(), layers: [l as CraftLayer] }, [])).project.layers[0] as CraftLayer;
  it('comes back as it was', () => {
    const l = handle(card(), undefined, undefined, { handle: { heightMm: 61, lean: -33, ends: 'flat', holes: [5, 4000000000] } });
    expect(read(l).handle).toEqual(l.handle);
  });
  it('what makes no sense is put right, and nothing else gets the field', () => {
    expect(read({ ...handle(card()), handle: { heightMm: 9000, lean: 'much', ends: 'glued', holes: 'two' } }).handle).toEqual({ heightMm: 120, lean: 40, ends: 'twisted' });
    expect('handle' in read({ ...createCraftLayer('yarn', 0, 0, { yarn: 'wool' }), handle: { heightMm: 40, lean: 0, ends: 'flat' } })).toBe(false);
    expect('handle' in read(createCraftLayer('yarn', 0, 0, { yarn: 'pipe' }))).toBe(false);
  });
});
