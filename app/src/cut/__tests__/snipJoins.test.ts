/**
 * Patterned scissors show a hand where the snips join (cut/snipJoins.ts, CUT-238): pieces from drawV 10 on, below God-like. From drawV 11: cut/seatedJoins.ts.
 * The numbers for the pieces of drawV 9 were written down with the program as it was before. They are never written anew to fit.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { cardOutline, cardOutlineKey } from '../cardOutline';
import { trimThorns } from '../snipJoins';
import { CARD_SHAPE_VERSION } from '../../model/cardShapes';
import { OPENING_VERSION, type FoldKind } from '../../model/pages';
import { packProject, unpackProject } from '../../project/zip';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { CutParams, CutToolId, Project, Vec2 } from '../../model/types';
import { hashSeed } from '../../util/random';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

const W = Math.round(110 * MM), C = W / 2;
const SHAPES: Record<'rect' | 'circle', Vec2[]> = {
  rect: [[C - 40 * MM, C - 27 * MM], [C + 40 * MM, C - 27 * MM], [C + 40 * MM, C + 27 * MM], [C - 40 * MM, C + 27 * MM]],
  circle: circleRing(C, C, 28 * MM),
};
const NINE: Partial<CutParams> = { v: 2, tagsFall: true, handCut: true, lips: true, steered: true, unevenRim: true, smallRound: true };
const TEN: Partial<CutParams> = { ...NINE, snipJoins: true };
const ELEVEN: Partial<CutParams> = { ...NINE, snipJoins: 2 };

function cut(shape: Vec2[], tool: CutToolId, skill: number, seed: number, mark: Partial<CutParams>, cutOut?: true) {
  const look = lookFor(tool, skill, { ...mark, seed, marginMm: 1 });
  return cutPiece(source(maskFromRings([shape], W, W), look, { outline: [shape.map(([x, y]) => [x - C, y - C] as Vec2)], seed, ...(cutOut ? { cutOut } : {}) }), MM);
}
const line = (rings: readonly Vec2[][]) => rings.map((r) => r.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' '));
const num = (shape: Vec2[], tool: CutToolId, skill: number, mark: Partial<CutParams>) =>
  hashSeed([1, 2, 3, 4, 5, 6].flatMap((seed) => line(cut(shape, tool, skill, seed, mark).rings)).join('#'));

/** Properly crossing pairs of segments of one ring. */
function crossings(r: readonly Vec2[]): number {
  const n = r.length;
  const segs = r.map((a, i) => ({ a, b: r[(i + 1) % n], i, x0: Math.min(a[0], r[(i + 1) % n][0]), x1: Math.max(a[0], r[(i + 1) % n][0]) })).sort((p, q) => p.x0 - q.x0);
  const side = (p: Vec2, q: Vec2, s: Vec2) => (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
  let hits = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n && segs[j].x0 <= segs[i].x1; j++) {
      const s = segs[i], t = segs[j], d = Math.abs(s.i - t.i);
      if (d <= 1 || d === n - 1) continue;
      if (side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < -1e-9 && side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < -1e-9) hits++;
    }
  return hits;
}

describe('patterned scissors: the joins between snips', () => {
  it('come with drawV 10, the mark of a new piece', () => {
    const p = createProject({ styleId: 'cutglue' });
    const l = createShapeLayer(p, 'circle');
    expect(l.drawV).toBe(11);
    expect(resolveLook(p, l).cut.snipJoins).toBe(2);
    expect(resolveLook(p, { ...l, drawV: 10 }).cut.snipJoins).toBe(true);
    expect(resolveLook(p, { ...l, drawV: 9 }).cut.snipJoins).toBeUndefined();
  });

  it('pieces of drawV 9 keep their lines to the dot', () => {
    const was: [CutToolId, 'rect' | 'circle', number, number][] = [
      ['pinking', 'rect', 0.25, 2598293802], ['pinking', 'rect', 0.5, 1025212345], ['pinking', 'rect', 0.75, 684836414],
      ['pinking', 'circle', 0, 3650205389], ['pinking', 'circle', 0.5, 3678637807], ['pinking', 'circle', 1, 127037791],
      ['deckle', 'rect', 0.25, 97783277], ['deckle', 'rect', 0.75, 464998184], ['deckle', 'circle', 0.5, 3967545356],
    ];
    for (const [tool, shape, skill, hash] of was) expect(num(SHAPES[shape], tool, skill, NINE), `${tool} ${shape} ${skill}`).toBe(hash);
  }, 120000);

  it('pieces of drawV 10 keep theirs too, a cut-out photo as well (numbers written down before drawV 11 came)', () => {
    const was: [CutToolId, 'rect' | 'circle', number, number][] = [
      ['pinking', 'rect', 0.25, 3218987267], ['pinking', 'rect', 0.5, 3389747281], ['pinking', 'rect', 0.75, 171784210],
      ['pinking', 'circle', 0, 2047099542], ['pinking', 'circle', 0.5, 1977381969],
      ['deckle', 'rect', 0.25, 3201232803], ['deckle', 'rect', 0.75, 3517264685], ['deckle', 'circle', 0, 2035142893], ['deckle', 'circle', 0.5, 3767100508],
    ];
    for (const [tool, shape, skill, hash] of was) expect(num(SHAPES[shape], tool, skill, TEN), `${tool} ${shape} ${skill}`).toBe(hash);
    for (const tool of ['pinking', 'deckle'] as const) expect(line(cut(SHAPES.circle, tool, 0.25, 3, TEN, true).rings)).toEqual(line(cut(SHAPES.circle, tool, 0.25, 3, TEN).rings));
  }, 120000);

  it('a God-like hand misses none: the same cut as before', () => {
    for (const tool of ['pinking', 'deckle'] as const) for (const cutOut of [undefined, true] as const) expect(line(cut(SHAPES.circle, tool, 1, 3, ELEVEN, cutOut).rings)).toEqual(line(cut(SHAPES.circle, tool, 1, 3, NINE).rings));
    for (const tool of ['pinking', 'deckle'] as const) expect(line(cut(SHAPES.circle, tool, 1, 3, TEN).rings)).toEqual(line(cut(SHAPES.circle, tool, 1, 3, NINE).rings));
  });

  it('below it the new cut is another line', () => {
    for (const tool of ['pinking', 'deckle'] as const)
      for (const skill of [0, 0.5, 0.75]) expect(line(cut(SHAPES.rect, tool, skill, 3, TEN).rings), `${tool} ${skill}`).not.toEqual(line(cut(SHAPES.rect, tool, skill, 3, NINE).rings));
  });

  it('a thorn thinner than paper holds comes off, the tip of a tooth stays', () => {
    // a 20 mm square with a tooth of a right angle on top, and on its right side a needle .3 mm wide and 2 mm long
    const mm = (x: number, y: number): Vec2 => [x * MM, y * MM];
    const ring: Vec2[] = [mm(0, 0), mm(8, 0), mm(10, -2), mm(12, 0), mm(20, 0), mm(20, 9), mm(22, 9.15), mm(20, 9.3), mm(20, 20), mm(0, 20)];
    const out = trimThorns(ring, MM, 0.5);
    expect(Math.min(...out.map((p) => p[1]))).toBeCloseTo(-2 * MM, 6);
    expect(Math.max(...out.map((p) => p[0]))).toBeLessThan(20.6 * MM);
  });

  it('no outline crosses itself, on large pieces and on small ones', () => {
    for (const r of [3, 6, 28])
      for (const tool of ['pinking', 'deckle'] as const)
        for (const skill of [0, 0.25, 0.5, 0.75])
          for (const [seed, mark] of [[1, TEN], [2, TEN], [1, ELEVEN], [2, ELEVEN]] as const) {
            const c = cut(circleRing(C, C, r * MM), tool, skill, seed, mark);
            expect(c.rings.length).toBeGreaterThan(0);
            for (const ring of c.rings) expect(crossings(ring), `${tool} r ${r} skill ${skill} seed ${seed}`).toBe(0);
          }
  }, 120000);
});

/** Points every tenth of a mm along the edge. */
function walk(r: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [], step = 0.1 * MM;
  let left = 0;
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = left;
    for (; t < d; t += step) out.push([a[0] + ((b[0] - a[0]) * t) / d, a[1] + ((b[1] - a[1]) * t) / d]);
    left = t - d;
  });
  return out;
}
/** Splinters and hairs of gaps: places where the edge comes back to within .7 mm of itself on a way of 1.6 mm (a tip of under 52 degrees; the teeth have 90). */
function sharp(r: readonly Vec2[]): number {
  const q = walk(r), n = q.length;
  let found = 0, last = -99;
  for (let i = 0; i < n; i++) {
    const a = q[(i - 8 + n) % n], b = q[(i + 8) % n];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= 0.7 * MM) continue;
    if (i - last > 6) found++;
    last = i;
  }
  return found;
}
const inside = (p: Vec2, r: readonly Vec2[]): boolean => r.reduce((is, a, i) => { const b = r[(i + 1) % r.length]; return a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0] ? !is : is; }, false);
/** How far (mm) the cut goes into the subject. The rings are about the middle of the piece. */
function bite(subject: readonly Vec2[], r: readonly Vec2[]): number {
  let most = 0;
  for (const [x, y] of walk(subject)) {
    const p: Vec2 = [x - C, y - C];
    if (inside(p, r)) continue;
    most = Math.max(most, Math.min(...r.map((a, i) => { const b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); })));
  }
  return most / MM;
}
/** A subject with lobes and hollows, about 70 x 60 mm. */
const LOBES: Vec2[] = Array.from({ length: 300 }, (_, i) => {
  const a = (i / 300) * 2 * Math.PI, r = (25 + 6 * Math.sin(3 * a + 1) + 3 * Math.sin(5 * a)) * MM;
  return [C + 1.2 * r * Math.cos(a), C + r * Math.sin(a)];
});
const outer = (c: { rings: Vec2[][] }): Vec2[] => c.rings.reduce((a, b) => (b.length > a.length ? b : a));

describe('patterned scissors from drawV 11: the blades are set in again in the last tooth', () => {
  it('no splinter and no lone spike round a curve, where the cut of drawV 10 had several on every piece', () => {
    let before = 0;
    for (const tool of ['pinking', 'deckle'] as const)
      for (const skill of [0, 0.25, 0.5, 0.75])
        for (const seed of [1, 2, 3, 4]) {
          expect(sharp(outer(cut(SHAPES.circle, tool, skill, seed, ELEVEN))), `${tool} ${skill} seed ${seed}`).toBe(0);
          before += sharp(outer(cut(SHAPES.circle, tool, skill, seed, TEN)));
        }
    expect(before).toBeGreaterThan(60);
  }, 120000);

  it('the joins are still seen: other teeth than those of a blade that never misses, below God-like', () => {
    // the widths of the teeth along a straight side, notch to notch
    const widths = (skill: number, seed: number): number[] => {
      const r = outer(cut(SHAPES.rect, 'pinking', skill, seed, ELEVEN)).filter(([x, y]) => Math.abs(x) < 34 * MM && y < 0);
      const at = r.filter((q, i) => i > 2 && i < r.length - 3 && [1, 2, 3].every((k) => q[1] > r[i - k][1] && q[1] >= r[i + k][1])).map((q) => q[0] / MM).sort((a, b) => a - b);
      return at.slice(1).map((x, i) => x - at[i]);
    };
    const off = (skill: number) => [1, 2, 3, 4, 5, 6].flatMap((seed) => widths(skill, seed)).filter((w) => Math.abs(w - 4.6) > 0.25).length;
    expect(off(0.25)).toBeGreaterThan(4);
    expect(off(0.75)).toBeLessThan(off(0.25));
  }, 120000);

  it('the pattern stays out of the subject of a cut-out photo', () => {
    let before = 0;
    for (const tool of ['pinking', 'deckle'] as const)
      for (const skill of [0, 0.25, 0.5, 0.75])
        for (const seed of [1, 2, 3]) {
          // (a hand of Daycare may graze it)
          expect(bite(LOBES, outer(cut(LOBES, tool, skill, seed, ELEVEN, true))), `${tool} ${skill} seed ${seed}`).toBeLessThan(skill ? 0.2 : 0.35);
          before = Math.max(before, bite(LOBES, outer(cut(LOBES, tool, skill, seed, TEN, true))));
        }
    expect(before).toBeGreaterThan(1);
  }, 120000);
});

describe("the card's own edge (Project.snippedAs)", () => {
  const card = (kind: 'circle' | 'heart', edge: 'pinking' | 'deckle', skill: number, id: string, old = false, fold?: FoldKind) => {
    const p = createProject({ styleId: 'cutglue' });
    p.id = id;
    p.background.edge = edge;
    p.background.shape = { v: CARD_SHAPE_VERSION, kind };
    p.pieceDefaults = { skill };
    if (old) delete p.snippedAs;
    if (fold) p.opening = { v: OPENING_VERSION, fold, open: 'front', parked: {} };
    return p;
  };
  /** Its line in the scale of `sharp`. */
  const edgeOf = (p: Project): Vec2[] => {
    const o = cardOutline(p)!;
    return outer({ rings: o.rings.map((r) => r.map(([x, y]) => [(x / o.pxPerMm) * MM, (y / o.pxPerMm) * MM] as Vec2)) });
  };
  it('is cut as a new piece is: no splinter and no lone spike, where it had some before', () => {
    let before = 0;
    for (const kind of ['circle', 'heart'] as const) for (const edge of ['pinking', 'deckle'] as const) for (const skill of [0, 0.25, 0.5]) for (const id of ['one', 'two']) {
      // (the notch and the tip of a heart are as narrow as they were drawn)
      if (kind === 'circle') expect(sharp(edgeOf(card(kind, edge, skill, id))), `${edge} ${skill} ${id}`).toBe(0);
      before += sharp(edgeOf(card(kind, edge, skill, id, true)));
      expect(crossings(edgeOf(card(kind, edge, skill, id)))).toBe(0);
    }
    expect(before).toBeGreaterThan(20);
  }, 120000);
  it('on a card that folds the edge is the new one too, and both leaves still meet in the whole fold', () => {
    const p = card('circle', 'pinking', 0.25, 'fold', false, 'side'), was = card('circle', 'pinking', 0.25, 'fold', true, 'side');
    /** How long the paper is along the fold, mm. */
    const along = (q: Project): number => { const o = cardOutline(q)!, r = o.rings[0]; return r.reduce((t, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return x < 0.01 && u < 0.01 ? t + Math.abs(v - y) / o.pxPerMm : t; }, 0); };
    expect(along(was)).toBeGreaterThan(20);
    expect(Math.abs(along(p) - along(was))).toBeLessThan(3);
    expect(edgeOf(p)).not.toEqual(edgeOf(was));
  });
  it('a card of before, one cut with another tool and one of a God-like hand keep their line; the mark is saved', () => {
    const was = card('heart', 'deckle', 0.5, 'old', true);
    expect(cardOutlineKey(was)).not.toContain('snips');
    expect(hashSeed(line(cardOutline(was)!.rings as Vec2[][]).join('#'))).toBe(2813009202);
    expect(edgeOf(card('circle', 'pinking', 1, 'x'))).toEqual(edgeOf(card('circle', 'pinking', 1, 'x', true)));
    const p = card('heart', 'deckle', 0.5, 'old'), knife = { ...p, background: { ...p.background, edge: 'knife' as const } };
    expect(cardOutlineKey(knife)).toBe(cardOutlineKey({ ...knife, snippedAs: undefined }));
    expect(p.snippedAs).toBe(1);
    expect(unpackProject(packProject(p, [])).project.snippedAs).toBe(1);
    expect('snippedAs' in unpackProject(packProject(was, [])).project).toBe(false);
  });
});
