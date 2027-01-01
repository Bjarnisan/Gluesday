/**
 * A crease on a folding card goes on beyond its fold (CUT-227, Pinch.across): one put on the outside goes through both leaves of the shut card, one put on an inside
 * page straight over the fold of the open one. Where each page shows it, that the leaves lie in each other, and that they stay joined.
 */
import { describe, expect, it } from 'vitest';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { normalizeProject } from '../../project/zip';
import { cardPinches, cardSheet } from '../../sheet/card';
import { placedPages, runOut, type Map3, type V3 } from '../../ui/pages/card3d/book';
import { bookFrom, nominalTarget, opened, pageSize, reachOf } from '../../ui/pages/card3d/folded';
import type { Scene3D } from '../../three/scene3d';
import { createProject } from '../factory';
import { creasesDrawn, flattenCard, foldCard, HINGE_EDGE, OTHER_FACE, PAGE_IDS, pageProject, switchPage, type FoldKind, type PageId } from '../pages';
import { SAME_WAY } from '../foldCreases';
import { foldedAt } from '../foldShape';
import { SOFT } from '../../sheet/pinch';
import type { Pinch, Pinches } from '../pinches';
import type { Project } from '../types';

const ACROSS: Record<PageId, PageId> = { front: 'back', back: 'front', 'inside-left': 'inside-right', 'inside-right': 'inside-left' };
/** A slanting crease on `page`, from edge to edge as the tool makes one (12 mm past each), that comes to the fold about in its middle. `folder`: how well the card itself was folded; 1: in the very middle. */
function card(fold: FoldKind, page: PageId, across = true, skill = 0.5, folder = 1): { p: Project; W: number; H: number } {
  const made = createProject({ dpi: 100 }), p = switchPage(foldCard({ ...made, id: 'crossed', pieceDefaults: { ...made.pieceDefaults, skill: folder } }, fold), page), { widthPx: W, heightPx: H } = p.canvas, past = 12 * (100 / 25.4), edge = HINGE_EDGE[fold][page];
  const up = edge === 'top' || edge === 'bottom', to = up ? H : W, at = (far: number): [number, number] => { const side = up ? W * (0.45 + 0.2 * (far / to)) : H * (0.45 + 0.2 * (far / to)); return edge === 'left' ? [far, side] : edge === 'right' ? [W - far, side] : edge === 'top' ? [side, far] : [side, H - far]; };
  const [a, b] = [at(-past), at(to + past)];
  const list: Pinch[] = [{ kind: 'crease', x: a[0], y: a[1], x2: b[0], y2: b[1], much: 0.6, skill, n: 5, ...(across ? { across: 1 } : {}) }];
  return { p: switchPage({ ...p, pinches: { v: 1, list } }, 'front'), ...pageSize(p) };
}
const FOLDS = ['side', 'top'] as const;
const every = FOLDS.flatMap((fold) => PAGE_IDS.map((page) => [fold, page] as const));
/** Put on the outside: through the shut card. On an inside page: over the fold of the open one. */
const outside = every.filter(([, page]) => page === 'front' || page === 'back'), within = every.filter(([, page]) => page !== 'front' && page !== 'back');
/** A spot `s` mm from the fold, `v` of the way along it as the page `on` has it; and the same spot of the sheet as the page across has it, beyond its own edge. */
function spot(fold: FoldKind, page: PageId, s: number, v: number, W: number, H: number): [number, number] {
  const e = HINGE_EDGE[fold][page];
  return e === 'left' ? [s, v * H] : e === 'right' ? [W - s, v * H] : e === 'top' ? [v * W, s] : [v * W, H - s];
}

const along = (fold: FoldKind, a: PageId, b: PageId): ((v: number) => number) => (HINGE_EDGE[fold][a] === HINGE_EDGE[fold][b] && a !== b && SAME_WAY[a] !== b ? (v) => 1 - v : (v) => v);
const shapeOf = (p: Project, page: PageId) => cardPinches(pageProject(p, page))!;

describe('the crease on the four pages', () => {
  it.each(outside)('%s fold, from the %s: on the page across the fold it is the mirror image about the fold, a valley, over its whole length', (fold, page) => {
    const { p, W, H } = card(fold, page), to = ACROSS[page], here = shapeOf(p, page), there = shapeOf(p, to), half = along(fold, page, to), far = fold === 'side' ? W : H;
    const k = SOFT.high;
    for (const s of [0, 1, 10, 30, far / 2, far - 20, far - 1, far]) {
      let high = 0, at = 0, low = 0, lowAt = 0;
      for (let v = 0.2; v < 0.9; v += 0.0005) {
        const up = here.z(...spot(fold, page, s, v, W, H)), down = there.z(...spot(fold, to, s, half(v), W, H));
        expect(up).toBeGreaterThanOrEqual(0); expect(down).toBeLessThanOrEqual(0);
        if (up > high) (high = up), (at = v);
        if (down < low) (low = down), (lowAt = v);
      }
      // the same line (to a tenth of a mm), right up to either edge, and nearly as deep as the ridge is high
      expect(high, `${s} mm from the fold`).toBeGreaterThan(0.5);
      expect(Math.abs(lowAt - at) * (fold === 'side' ? H : W)).toBeLessThan(0.15);
      expect(-low / high).toBeGreaterThan(k - 0.03); expect(-low / high).toBeLessThan(k + 0.03);
    }
  });

  it.each(outside)('%s fold, from the %s: a ridge on the page that looks the same way when it is shut, a valley on the other faces of both leaves', (fold, page) => {
    const { p, W, H } = card(fold, page), twin = SAME_WAY[page], here = shapeOf(p, page), same = shapeOf(p, twin), back = shapeOf(p, OTHER_FACE[page]), far = shapeOf(p, OTHER_FACE[twin]);
    const a = along(fold, page, OTHER_FACE[page]), c = along(fold, page, ACROSS[page]);
    expect(OTHER_FACE[twin]).toBe(ACROSS[page]);
    for (const s of [5, 40, 80]) for (let v = 0.3; v < 0.75; v += 0.003) {
      const z = here.z(...spot(fold, page, s, v, W, H));
      // (its own sheet: one and the same board)
      expect(back.z(...spot(fold, OTHER_FACE[page], s, a(v), W, H))).toBeCloseTo(-z, 6);
      // (and the other leaf's: what stands out on the one face goes in on the other)
      const t = same.z(...spot(fold, twin, s, fold === 'top' && (page === 'inside-left' || page === 'back') ? 1 - v : v, W, H));
      expect(t).toBeGreaterThanOrEqual(0);
      expect(far.z(...spot(fold, ACROSS[page], s, c(v), W, H))).toBeCloseTo(-t, 6);
      if (z > 0.3) expect(t).toBeGreaterThan(0.2);
    }
  });

  it('the leaf that was not pressed is creased a little softer: a rounder ridge, and fewer broken fibres; in a valley hardly any', () => {
    const { p, W, H } = card('side', 'front'), lines = (page: PageId): number => { const q = shapeOf(p, page); let n = 0; for (let x = 5; x < W - 5; x += 0.25) for (let y = 0.3 * H; y < 0.8 * H; y += 0.1) n += q.line(x, y); return n; };
    const [own, twin, back, far] = (['front', 'inside-right', 'inside-left', 'back'] as const).map(lines);
    expect(own).toBeGreaterThan(50);
    expect(twin / own).toBeGreaterThan(0.35); expect(twin / own).toBeLessThan(0.85);
    expect(back / own).toBeLessThan(0.35); expect(far / own).toBeLessThan(0.3); expect(far).toBeGreaterThan(0);
  }, 30000);

  it('is the same on the page being worked on, its own page has nothing changed, and nothing of it is saved', () => {
    const { p } = card('side', 'front'), back = switchPage(p, 'back');
    expect(creasesDrawn(back).pinches).toEqual(pageProject(p, 'back').pinches);
    expect(creasesDrawn(back).pinches).toBe(creasesDrawn({ ...back, name: 'other' }).pinches);
    expect(back.pinches).toBeUndefined();
    expect(creasesDrawn(p).pinches).toBe(p.pinches);
    expect(flattenCard(p).pinches).toEqual(p.pinches);
    expect(JSON.stringify(normalizeProject(JSON.parse(JSON.stringify(pageProject(p, 'back')))).pinches)).not.toContain('"seen"');
  });

  it('goes through both leaves also where it does not come to the fold; one placed before stays on its leaf, until Update', () => {
    const { p, W, H } = card('side', 'front'), old = card('side', 'front', false).p, one = p.pinches!.list[0], px = 100 / 25.4;
    const short: Project = { ...p, pinches: { v: 1, list: [{ ...one, skill: 1, x: 40 * px, y: 50 * px, x2: 80 * px, y2: 50 * px }] } };
    expect(shapeOf(short, 'back').z(W - 60, 50)).toBeLessThan(-0.5);
    expect(shapeOf(short, 'inside-right').z(60, 50)).toBeGreaterThan(0.5);
    expect(shapeOf(short, 'back').z(W - 5, 50)).toBe(0);
    expect(H).toBeGreaterThan(50);
    for (const page of ['back', 'inside-left', 'inside-right'] as const) expect(pageProject(old, page).pinches).toBeUndefined();
    expect(pageProject(old, 'front').pinches).toBe(old.pinches);
    const again = normalizeProject(JSON.parse(JSON.stringify(old)));
    expect(again.pinches as Pinches).toEqual(old.pinches);
    expect(olderLook(again).items.map((i) => i.id)).toContain('creases');
    expect(pageProject(toNewestLook(again), 'back').pinches).toBeDefined();
    expect(olderLook(toNewestLook(again)).items.map((i) => i.id)).not.toContain('creases');
  });
});

/** The sheet lying open, seen from the inside (or from the outside, `out`): a page to either side of its middle; u across the fold from there, v along it, mm. */
const sheetSpot = (fold: FoldKind, out: boolean, u: number, v: number, W: number, H: number): [PageId, number, number] => {
  const near = u < 0, inside: [PageId, number, number] = near ? ['inside-left', fold === 'side' ? W + u : v, fold === 'side' ? v : H + u] : ['inside-right', fold === 'side' ? u : v, fold === 'side' ? v : u];
  if (!out) return inside;
  const [page, x, y] = inside;
  return [OTHER_FACE[page], ...((fold === 'side' ? [W - x, y] : near ? [x, H - y] : [W - x, y]) as [number, number])];
};
describe('a crease put on an inside page, the card lying open', () => {
  it.each(within.flatMap(([fold, page]) => [1, 0.5, 0].map((folder) => [fold, page, folder] as const)))('%s fold, from the %s, folded by a hand of %s: one straight line over the fold to the far edge, a ridge inside and a valley outside', (fold, page, folder) => {
    const { p, W, H } = card(fold, page, true, 1, folder), along = fold === 'side' ? H : W, size = fold === 'side' ? W : H, shapes = Object.fromEntries(PAGE_IDS.map((q) => [q, shapeOf(p, q)])) as Record<PageId, ReturnType<typeof shapeOf>>;
    const z = (out: boolean, u: number, v: number): number => { const [q, x, y] = sheetSpot(fold, out, u, v, W, H); return shapes[q].z(x, y); };
    const ridge: [number, number, number][] = [];
    for (const u of [-size, -size + 1, -size / 2, -10, -1, -0.01, 0.01, 1, 10, size / 2, size - 1, size]) {
      let high = 0, at = 0;
      for (let v = 0.02 * along; v < 0.98 * along; v += 0.05) {
        const h = z(false, u, v);
        expect(h).toBeGreaterThanOrEqual(0);
        if (h > high) (high = h), (at = v);
      }
      for (const dv of [-3, 0, 2]) expect(z(true, u, at + dv), `${u}`).toBeCloseTo(-z(false, u, at + dv), 6);
      ridge.push([u, at, high]);
    }
    const [a, b] = [ridge[0], ridge[ridge.length - 1]], tilt = (b[1] - a[1]) / (b[0] - a[0]);
    expect(Math.abs(tilt)).toBeGreaterThan(0.1);
    for (const [u, at, high] of ridge) {
      expect(Math.abs(at - a[1] - tilt * (u - a[0])), `${u}`).toBeLessThan(0.15);
      expect(high, `${u}`).toBeGreaterThan(0.97 * ridge[2][2]);
    }
  });

  it('by a clumsy hand it goes over the fold without a step, and its broken fibres too', () => {
    for (const fold of FOLDS) {
      const { p, W, H } = card(fold, 'inside-left', true, 0), along = fold === 'side' ? H : W, at = (u: number, v: number, what: 'z' | 'line'): number => { const [q, x, y] = sheetSpot(fold, false, u, v, W, H); return shapeOf(p, q)[what](x, y); };
      let most = 0;
      for (let v = 0.2 * along; v < 0.8 * along; v += 0.5) most = Math.max(most, Math.abs(at(-0.001, v, 'z') - at(0.001, v, 'z')));
      expect(most, fold).toBeLessThan(0.01);
    }
  });

  it('one that does not come to the fold stays on its leaf', () => {
    for (const fold of FOLDS) for (const page of ['inside-left', 'inside-right'] as const) {
      const { p } = card(fold, page), at = switchPage(p, page), { widthPx: w, heightPx: h } = at.canvas, one = at.pinches!.list[0], q = switchPage({ ...at, pinches: { v: 1, list: [{ ...one, x: 0.3 * w, y: 0.4 * h, x2: 0.7 * w, y2: 0.6 * h }] } }, 'front');
      expect(pageProject(q, ACROSS[page]).pinches).toBeUndefined();
      expect(pageProject(q, SAME_WAY[page]).pinches).toBeUndefined();
      expect(pageProject(q, OTHER_FACE[page]).pinches!.list).toHaveLength(1);
    }
  });
});

describe('a fold off the middle and askew', () => {
  it('a flat page shows the turn without a smudge, and rests on its valleys', () => {
    const { p, W, H } = card('side', 'front', true, 1, 0.5), b = card('side', 'front', true, 1, 1);
    const steep = (q: Project, page: PageId): number => { const s = cardSheet(pageProject(q, page))!.sheet; let most = 0; for (let x = 0.3; x < W; x += x < 8 || x > W - 8 ? 0.1 : 3) for (let y = 0.3 * H; y < 0.7 * H; y += 0.5) most = Math.max(most, Math.hypot(...s.slope(x, y))); return most; };
    // (hardly steeper than the crease itself on the leaf that was pressed: the sheet leans a little too. With the smudge it was a quarter more)
    const most = steep(b.p, 'front');
    for (const page of PAGE_IDS) {
      expect(steep(p, page), page).toBeLessThan(1.15 * most);
      const s = shapeOf(p, page); let low = 0;
      for (let x = 0; x <= W; x += 1) for (let y = 0; y <= H; y += 0.5) low = Math.min(low, s.z(x, y));
      expect(low + s.deep, page).toBeGreaterThanOrEqual(0);
    }
  });
  it.each(FOLDS.flatMap((f) => [0, 0.25, 0.5].flatMap((k) => [false, true].map((out) => [f, k, out] as const))))('%s fold, a hand of %s, outside %s: the crease turns at the fold, not where the pages meet', (fold, folder, out) => {
    const { p, W, H } = card(fold, 'front', true, 1, folder), { off, slope } = foldedAt(p), along = fold === 'side' ? H : W, shapes = Object.fromEntries(PAGE_IDS.map((q) => [q, shapeOf(p, q)])) as Record<PageId, ReturnType<typeof shapeOf>>;
    // where the broken fibres lie, `u` across from the middle
    const lineAt = (u: number, a: number, b: number): number | null => { let sum = 0, n = 0; for (let v = a; v < b; v += 0.05) { const [page, x, y] = sheetSpot(fold, out, u, v, W, H), k = shapes[page].line(x, y); sum += k * v; n += k; } return n > 0.15 ? sum / n : null; };
    const seen: [number, number][] = [];
    for (let u = -16; u <= 16; u += 0.25) { const v = lineAt(u, 0.25 * along, 0.75 * along); if (v !== null) seen.push([u, v]); }
    expect(seen.length).toBeGreaterThan(30);
    // folded about the line (off, slope) all of it is one straight line
    const shut = seen.map(([u, v]): [number, number] => { const s = u - off - slope * (v - along / 2), k = (2 * s) / (1 + slope * slope); return s > 0 ? [u - k, v + k * slope] : [u, v]; });
    const mean = [0, 1].map((i) => shut.reduce((n, q) => n + q[i], 0) / shut.length), tilt = shut.reduce((n, q) => n + (q[0] - mean[0]) * (q[1] - mean[1]), 0) / shut.reduce((n, q) => n + (q[0] - mean[0]) ** 2, 0);
    for (const [u, v] of shut) expect(Math.abs(v - mean[1] - tilt * (u - mean[0])), `${u} ${v}`).toBeLessThan(0.3);
    expect(Math.abs(tilt)).toBeGreaterThan(0.1);
  });
});

describe('the folded card', () => {
  const NONE = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Record<PageId, Scene3D>;
  const book = (p: Project, fold: FoldKind) => bookFrom(Object.fromEntries(PAGE_IDS.map((q) => [q, pageProject(p, q)])) as Record<PageId, Project>, fold, NONE, null);
  const hands = every.flatMap((e) => [1, 0.5, 0].map((folder) => [...e, folder] as const));
  it.each(hands)('%s fold, a crease on the %s, folded by a hand of %s: its panels stay joined at the fold in every pose, with the crease going over it', (fold, page, folder) => {
    const { p, W, H } = card(fold, page, true, 0.5, folder), b = book(p, fold), flat = book({ ...p, pinches: undefined, opening: { ...p.opening!, parked: {} } }, fold);
    for (const [pose, theta, stand] of [['standing', nominalTarget('standing', fold), 1], ['open', Math.PI, 0], ['half', 2, 0], ['shut', 0, 0]] as const) {
      const at = (q: typeof b) => placedPages(q, { theta: opened(reachOf(p, b), theta), lag: 0, stand, flip: 0 }), now = at(b), was = at(flat);
      let gap = 0, out = 0;
      for (let v = 0.03; v < 0.98; v += 0.01) {
        const to = ACROSS[page], half = HINGE_EDGE[fold][page] === HINGE_EDGE[fold][to];
        const place = (q: (page: PageId) => Map3, from: typeof b, on: PageId, w: number): V3 => {
          // (the fold itself, which runs a little askew over the page's edge)
          let s = 0;
          for (let i = 0; i < 4; i++) { const [x, y] = spot(fold, on, s, w, W, H); s -= runOut(from, on, x, -y, from.crease); }
          const [x, y] = spot(fold, on, s, w, W, H), r: V3 = [0, 0, 0];
          q(on)(x, -y, from.dents?.[on]?.z(x, -y) ?? 0, 0, 0, 1, r, [0, 0, 0]);
          return r;
        };
        const [A, B, C, D] = [place(now, b, page, v), place(now, b, to, half ? 1 - v : v), place(was, flat, page, v), place(was, flat, to, half ? 1 - v : v)];
        const apart = (m: V3, n: V3): number => Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]);
        gap = Math.max(gap, apart(A, B) - apart(C, D));
        out = Math.max(out, apart(A, C));
      }
      expect(gap, pose).toBeLessThan(0.02);
      // (lying open the fold stays straight, and the crease comes down to it from either side)
      // (one that runs straight over the fold of the open card goes over it at its full height, and is pressed flat there when the card is shut)
      const level = page === 'inside-left' || page === 'inside-right';
      if (pose === (level ? 'shut' : 'open')) expect(out, pose).toBeLessThan(level ? 0.35 : 0.1); else expect(out, pose).toBeGreaterThan(level && pose === 'open' ? 0.9 : 0.4);
    }
  });

  it.each(hands.filter(([, page]) => page === 'front' || page === 'back'))('%s fold, a crease on the %s, folded by a hand of %s: shut, the two leaves lie in each other, and the same way up', (fold, page, folder) => {
    const { p, W, H } = card(fold, page, true, 0.5, folder), b = book(p, fold), flat = book({ ...p, pinches: undefined, opening: { ...p.opening!, parked: {} } }, fold);
    const pose = { theta: 0, lag: 0, stand: 0, flip: 0 }, now = placedPages(b, pose), was = placedPages(flat, pose), q: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
    const up = (of: typeof now, from: typeof b, on: PageId, x: number, y: number): V3 => { of(on)(x, -y, from.dents?.[on]?.z(x, -y) ?? 0, 0, 0, 1, q, n); return [...q]; };
    let most = 0, least = 0, moved = 0, tight = 0, far = 0;
    // (the inside left lies face down on the inside right; a spot of it is the spot of the front behind it)
    const over = (x: number, y: number): [number, number] => (fold === 'side' ? [W - x, y] : [x, H - y]);
    for (let x = 12; x < W - 2; x += 1.7) for (let y = 12; y < H - 2; y += 1.7) {
      const top = up(now, b, 'inside-left', ...over(x, y)), beside = up(now, b, 'inside-right', x, y), d = [top[0] - beside[0], top[1] - beside[1]];
      // (the leaves are a board's turn apart sideways: the spot right under it)
      far = Math.max(far, Math.hypot(...d));
      const along = up(now, b, 'inside-right', x + 1, y), down = up(now, b, 'inside-right', x, y + 1), by = (v: V3): number => (v[0] - beside[0]) * d[0] + (v[1] - beside[1]) * d[1], [lx, ly] = [x + by(along), y + by(down)], low = up(now, b, 'inside-right', lx, ly), lay = up(was, flat, 'inside-right', lx, ly);
      if (lx < 0 || ly < 0 || lx > W || ly > H) continue; // (folded off the middle, one leaf stands out over the other)
      expect(Math.hypot(top[0] - low[0], top[1] - low[1])).toBeLessThan(0.05);
      const gap = top[2] - low[2], own = Math.abs(low[2] - lay[2]);
      most = Math.max(most, gap); least = Math.min(least, gap); moved = Math.max(moved, own);
      if (own > 0.5) tight = Math.max(tight, gap);
    }
    // (and nothing of it holds the card open: it shuts as far as a card without)
    expect(reachOf(p, b).shut).toBeCloseTo(reachOf(p, flat).shut, 6);
    expect(moved, 'the lower leaf goes with it').toBeGreaterThan(0.6);
    expect(least, 'neither goes into the other').toBeGreaterThan(-0.1);
    expect(tight, 'nor stands off it').toBeLessThan(0.45);
  });
});
