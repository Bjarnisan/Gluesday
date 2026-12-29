/** Shapes of the card and pieces over its edge in the model and in the file (CUT-190, CUT-192, CUT-193). */
import { describe, expect, it } from 'vitest';
import { docForWrite, normalizeProject, packProject, unpackProject } from '../../project/zip';
import { asCut, asRectangle, beyondCard, CARD_SHAPE_KINDS, CARD_SHAPE_VERSION, hasShapeOrOver, normalizeShape, ownShape, shapeBox, sticksOut, type CardShapeKind, reachesEdge, wholeInHand, SHOWN_STEP } from '../cardShapes';
import { layoutOf, screenRect } from '../../render/capture/caps';
import { createCraftLayer } from '../../craftbox/model';
import { createGlitterLayer } from '../../glitter/model';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer, startStickingOut } from '../factory';
import type { Layer, Project, ShapeKind, Vec2 } from '../types';

const at = (x: number, y: number, more: Partial<Project> = {}): Project => {
  const p = { ...createProject({ styleId: 'cutglue' }), ...more };
  const l = createShapeLayer(p, 'star');
  l.transform.x = x;
  l.transform.y = y;
  p.layers = [l];
  return p;
};
const shaped = (kind: CardShapeKind) => ({ v: CARD_SHAPE_VERSION, kind }) as const;

describe('proportions', () => {
  it('a circle stays round and a heart a heart on a long card; an oval fills it', () => {
    for (const [W, H] of [[1500, 2100], [2100, 1500], [1000, 3000]]) {
      const box = (k: CardShapeKind) => shapeBox(shaped(k), W, H);
      expect(box('circle')[2]).toBeCloseTo(box('circle')[3], 6);
      expect(box('heart')[2] / box('heart')[3]).toBeGreaterThanOrEqual(0.9 - 1e-9);
      expect(box('heart')[2] / box('heart')[3]).toBeLessThanOrEqual(1.15 + 1e-9);
      expect(box('oval')).toEqual([0, 0, W, H]);
      for (const k of CARD_SHAPE_KINDS) {
        const [x, y, w, h] = box(k);
        expect(Math.min(x, y, W - x - w, H - y - h)).toBeGreaterThan(-1e-6);
      }
    }
  });
});

describe('a shape of one’s own', () => {
  const loop: Vec2[] = Array.from({ length: 200 }, (_, i) => [700 + 300 * Math.cos(i * 0.0314159), 900 + 500 * Math.sin(i * 0.0314159)]);
  it('drawn on the card it stays where it was drawn; taken from a piece it is as large as fits', () => {
    const drawn = ownShape(loop, { w: 1500, h: 2100 })!, [x, y, w, h] = shapeBox(drawn, 1500, 2100);
    expect(x).toBeCloseTo(400, -1);
    expect(y).toBeCloseTo(400, -1);
    expect(w).toBeCloseTo(600, -1);
    expect(h).toBeCloseTo(1000, -1);
    const piece = ownShape(loop)!, box = shapeBox(piece, 1500, 2100);
    expect(box[3]).toBeCloseTo(2100, 0);
    expect(box[2] / box[3]).toBeCloseTo(0.6, 2);
    expect(drawn.ring!.length).toBeLessThan(120);
  });
  it('nothing that is no area', () => {
    expect(ownShape([[1, 1], [5, 5]])).toBeNull();
    expect(ownShape([[1, 1], [5, 1], [9, 1]])).toBeNull();
  });
});

describe('the file', () => {
  it('shape, own shape and pieces over the edge come back as they were', () => {
    for (const shape of [shaped('heart'), ownShape([[0, 0], [90, 10], [50, 80]], { w: 100, h: 100 })!]) {
      const p = at(20, 20);
      p.background.shape = shape;
      p.background.overEdge = 'out';
      p.layers[0].overEdge = 'cut';
      const { project, warnings } = unpackProject(packProject(p, []));
      expect(warnings).toEqual([]);
      expect(project.background.shape).toEqual(shape);
      expect(project.background.overEdge).toBe('out');
      expect(project.layers[0].overEdge).toBe('cut');
    }
  });
  it('a missing value means a rectangle, and a rectangle is saved without one', () => {
    const doc = JSON.parse(JSON.stringify(docForWrite(at(20, 20))));
    expect('shape' in doc.background || 'overEdge' in doc.background || 'overEdge' in doc.layers[0]).toBe(false);
    const back = normalizeProject(doc);
    expect('shape' in back.background || 'overEdge' in back.background || 'overEdge' in back.layers[0]).toBe(false);
  });
  it('nonsense is a rectangle, not a broken card', () => {
    for (const bad of [null, 7, 'heart', {}, { v: 99, kind: 'heart' }, { v: 1, kind: 'dragon' }, { v: 1, kind: 'own' }, { v: 1, kind: 'own', aspect: 1, ring: [[0, 0], [1, NaN], [1, 1]] }, { v: 1, kind: 'own', aspect: 0, ring: [[0, 0], [1, 0], [1, 1]] }]) expect(normalizeShape(bad)).toBeUndefined();
  });
});

describe('pieces over the edge', () => {
  it('cut off unless asked; the piece decides before the card; glue never sticks out', () => {
    const p = at(0, 900);
    expect(sticksOut(p, p.layers[0])).toBe(false);
    expect(beyondCard(p)).toBeUndefined();
    p.background = { ...p.background, overEdge: 'out' };
    expect(sticksOut(p, p.layers[0])).toBe(true);
    expect(sticksOut(p, { ...p.layers[0], overEdge: 'cut' })).toBe(false);
    expect(sticksOut(p, createGlueLayer(p))).toBe(false);
  });
  it('the picture gets room only when something does stick out', () => {
    const bg = { ...createProject({ styleId: 'cutglue' }).background, overEdge: 'out' as const };
    expect(beyondCard(at(0, 900, { background: bg }))!.px).toBeGreaterThan(0);
    expect(beyondCard(at(750, 1000, { background: bg }))).toBeUndefined();
  });
  it('a piece that is hidden needs no room, whether by its own eye or by its group', () => {
    const p = at(0, 900, { background: { ...createProject({ styleId: 'cutglue' }).background, overEdge: 'out' } }), id = p.layers[0].id;
    expect(beyondCard(p)).toBeDefined();
    expect(beyondCard({ ...p, layers: [{ ...p.layers[0], visible: false }] })).toBeUndefined();
    // (the same layers: only the group says whether they are seen)
    const grouped = (visible: boolean): Project => ({ ...p, groups: { v: 1, list: [{ id: 'g1', name: 'Group', visible, locked: false }], parent: { [id]: 'g1' } } });
    expect(beyondCard(grouped(true))).toBeDefined();
    expect(beyondCard(grouped(false))).toBeUndefined();
  });
  it('for a view that knows rectangles only: a plain card, the same object every time', () => {
    const p = at(0, 900);
    expect(asRectangle(p)).toBe(p);
    p.background = { ...p.background, shape: shaped('star') };
    p.layers = [{ ...p.layers[0], overEdge: 'out' }];
    expect(asRectangle(p)).toBe(asRectangle(p));
    expect(hasShapeOrOver(asRectangle(p))).toBe(false);
    expect(asCut(p).background.shape).toEqual(shaped('star'));
    expect(sticksOut(asCut(p), asCut(p).layers[0])).toBe(false);
  });
  // (a Record, so the type check fails when a shape kind is added and not listed here)
  const SHAPE_KINDS = Object.keys({
    rect: 0, circle: 0, star: 0, heart: 0, tree: 0, snowflake: 0, ornament: 0, stocking: 0, bell: 0, 'candy-cane': 0, gift: 0, moon: 0, polygon: 0,
    balloon: 0, cake: 0, flower: 0, leaf: 0, egg: 0, rabbit: 0, pumpkin: 0, bat: 0, sun: 0, cloud: 0, house: 0, bird: 0, boat: 0, 'star-hole': 0,
    crescent: 0, lantern: 0, diya: 0, mortarboard: 0, dreidel: 0, hanukkiah: 0,
  } satisfies Record<ShapeKind, 0>) as ShapeKind[];
  it('a piece over the edge keeps its own shape in a view for rectangles and in a cut one: every kind of piece, every shape', () => {
    const p = at(0, 900);
    const pieces: Layer[] = [
      ...SHAPE_KINDS.map((k) => createShapeLayer(p, k)),
      createTextLayer(p, 'Hi'),
      createImageLayer(p, { sourceAssetId: 'a1', maskAssetId: null, crop: { x: 0, y: 0, w: 100, h: 100 } }),
      createTapeLayer(p, 10, 10),
      createGlueLayer(p),
      createGlitterLayer(p),
      createCraftLayer('button', 10, 10),
    ];
    for (const over of ['out', 'cut'] as const) {
      const q: Project = { ...p, background: { ...p.background, shape: shaped('heart'), overEdge: 'out' }, layers: pieces.map((l) => ({ ...l, overEdge: over })) };
      for (const view of [asRectangle(q), asCut(q)]) {
        expect(view.layers.map((l) => l.kind === 'shape' && l.shape)).toEqual(q.layers.map((l) => l.kind === 'shape' && l.shape));
        view.layers.forEach((l, i) => {
          const { overEdge: _, ...own } = q.layers[i];
          expect(l).toEqual(own);
          expect('overEdge' in l).toBe(false);
        });
      }
      expect(asRectangle(q).background.shape).toBeUndefined();
      expect(asCut(q).background.shape).toEqual(shaped('heart'));
    }
  });
});

describe('a piece in the hand, and a new card', () => {
  const card = () => {
    const p = createProject({ styleId: 'cutglue' });
    p.layers = [createShapeLayer(p, 'star'), createGlueLayer(p)];
    return p;
  };
  it('is whole while held, on a card that trims too; the card itself when nothing differs', () => {
    const p = card(), [star, glue] = p.layers.map((l) => l.id);
    expect(wholeInHand(p, new Set())).toBe(p);
    expect(wholeInHand(p, new Set([glue]))).toBe(p);
    const held = wholeInHand(p, new Set([star, glue]));
    expect(held.layers.map((l) => l.overEdge)).toEqual(['out', undefined]);
    expect(p.layers[0].overEdge).toBeUndefined();
    // (the same piece gives the same one again: the views keep what they made for it)
    expect(wholeInHand(p, new Set([star])).layers[0]).toBe(held.layers[0]);
  });
  it('knows whether a piece comes to the edge', () => {
    const p = card(), l = p.layers[0];
    expect(reachesEdge(p, l)).toBe(false);
    expect(reachesEdge(p, { ...l, transform: { ...l.transform, x: p.canvas.widthPx } })).toBe(true);
    expect(reachesEdge({ ...p, background: { ...p.background, shape: shaped('heart') } }, l)).toBe(true);
  });
  it('a new card lets its pieces stick out; a saved card without the field trims', async () => {
    expect(createProject({}).background.overEdge).toBeUndefined();
    expect(startStickingOut(createProject({})).background.overEdge).toBe('out');
  });
});

describe('the room a screen draws', () => {
  const out = () => ({ ...createProject({ styleId: 'cutglue' }).background, overEdge: 'out' as const });
  it('only on the side where something sticks out, inside the file’s frame; the file keeps the same room all round', () => {
    const p = at(0, 900, { background: out() }), { widthPx: W, heightPx: H } = p.canvas;
    const frame = layoutOf(p).frameRect, [x0, y0, x1, y1] = screenRect(p), m = -frame[0];
    expect(m).toBeGreaterThan(0);
    expect(frame).toEqual([-m, -m, W + m, H + m]);
    // (1 mm past the card's own line elsewhere)
    const mm = Math.round(p.canvas.dpi / 25.4);
    expect([y0, x1, y1]).toEqual([-mm, W + mm, H + mm]);
    expect(x0).toBeLessThan(0);
    expect(x0).toBeGreaterThanOrEqual(-m);
    const step = SHOWN_STEP * W;
    expect(x0 === -m || Math.abs(x0 / step - Math.round(x0 / step)) < 1e-9).toBe(true);
  });
  it('further out, more of it; never more than the file has', () => {
    let last = 0;
    for (const x of [100, 0, -100, -400, -3000]) {
      const p = at(x, 900, { background: out() }), [x0] = screenRect(p);
      expect(-x0).toBeGreaterThanOrEqual(last);
      expect(x0).toBeGreaterThanOrEqual(layoutOf(p).frameRect[0]);
      last = -x0;
    }
    expect(last).toBeGreaterThan(0);
  });
  it('the whole frame where something is seen around the card (the table) or the edge is torn', () => {
    const p = at(0, 900, { background: out() });
    const table: Project = { ...p, finish: { ...p.finish, showSurface: true } };
    const torn: Project = { ...p, edgeSeen: 1, background: { ...p.background, edge: 'torn', overEdge: undefined } };
    for (const q of [table, torn]) expect(screenRect(q)).toEqual([...layoutOf(q).frameRect]);
  });
  it('a card with nothing over its edge: the card', () => {
    const p = at(750, 1000, { background: out() });
    expect(screenRect(p).map((v) => v + 0)).toEqual([0, 0, p.canvas.widthPx, p.canvas.heightPx]);
  });
});
