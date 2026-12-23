/**
 * The pop-up's promises, on many made-up cards: everything folds flat inside the shut card, nothing cuts through anything
 * while it opens, tabs have paper to hold, and the sheets hold exactly the solved parts with matching glue numbers.
 */
import { describe, expect, it } from 'vitest';
import { footprint, HEAD_MM, HINGE_TAB, planSheets, type Group, type Op } from '../sheets';
import { framing, seen } from '../frame';
import { GAP, hidden, hides, MARGIN, point, quads, solidAt, solve, stripKey, STRUT_TAB, TAB, type Keep, type Quad, type Solution, type V3, type PieceIn } from '../solver';
import { unitsOf, type Member, type Ring } from '../units';
import { SHEETS, SHEET_MARGIN_MM, type SheetId } from '../../export/fold';
import { CANVAS_PRESETS } from '../../model/units';

function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const box = (x: number, y: number, w: number, h: number): Ring => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const circle = (x: number, y: number, r: number): Ring => Array.from({ length: 40 }, (_, i) => [x + r * Math.cos((i / 40) * 2 * Math.PI), y + r * Math.sin((i / 40) * 2 * Math.PI)]);
/** Points at the top, a narrow trunk below. */
const tree = (x: number, y: number, w: number, h: number): Ring => [[x, y - h], [x + w / 2, y - h * 0.2], [x + 4, y - h * 0.2], [x + 4, y], [x - 4, y], [x - 4, y - h * 0.2], [x - w / 2, y - h * 0.2]];
const star = (x: number, y: number, r: number): Ring => Array.from({ length: 10 }, (_, i) => {
  const q = i % 2 ? r * 0.45 : r, a = (i / 10) * 2 * Math.PI - Math.PI / 2;
  return [x + q * Math.cos(a), y + q * Math.sin(a)];
});

function card(seed: number): { W: number; D: number; members: Member[] } {
  const r = random(seed);
  const between = (a: number, b: number) => a + r() * (b - a);
  const W = between(90, 200), D = between(100, 210);
  const members = Array.from({ length: 1 + Math.floor(r() * 9) }, (_, z): Member => {
    const w = between(12, 0.8 * W), h = between(14, 0.75 * D);
    const x = between(0, W), y = between(h * 0.6, D);
    const kind = Math.floor(r() * 4);
    const ring = kind === 0 ? box(x - w / 2, y - h, w, h) : kind === 1 ? circle(x, y - Math.min(w, h) / 2, Math.min(w, h) / 2) : kind === 2 ? tree(x, y, w, h) : star(x, y - w / 2, w / 2);
    return { layerId: `p${z}`, z, rings: [ring] };
  });
  return { W, D, members };
}

const solved = (seed: number): Solution => {
  const c = card(seed);
  return solve(unitsOf(c.members, c.W * c.D).map((u) => u.piece), c.W, c.D);
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Does the segment pass through the inside of the triangle (ends and rims not counted)? */
function pierces(a: V3, b: V3, t0: V3, t1: V3, t2: V3): boolean {
  const d = sub(b, a), e1 = sub(t1, t0), e2 = sub(t2, t0);
  const h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-7) return false;
  const s = sub(a, t0), u = dot(s, h) / det, q = cross(s, e1), v = dot(d, q) / det, k = dot(e2, q) / det;
  const eps = 1e-3;
  return u > eps && v > eps && u + v < 1 - eps && k > eps && k < 1 - eps;
}

/** Shrunk a little: paper glued edge to face is not paper cutting through paper. */
function shrink(q: V3[]): V3[] {
  const c = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4] as V3, [0, 0, 0] as V3);
  return q.map((p) => {
    const d = sub(p, c), len = Math.hypot(...d) || 1, k = Math.max(0, 1 - 0.3 / len);
    return [c[0] + d[0] * k, c[1] + d[1] * k, c[2] + d[2] * k];
  });
}

function crossings(list: readonly Quad[]): string[] {
  const out: string[] = [];
  const small = list.map((x) => shrink(x.q));
  const lo = small.map((q) => [0, 1, 2].map((i) => Math.min(...q.map((p) => p[i]))));
  const hi = small.map((q) => [0, 1, 2].map((i) => Math.max(...q.map((p) => p[i]))));
  for (let i = 0; i < list.length; i++)
    for (let j = 0; j < list.length; j++) {
      if (list[i].owner === list[j].owner || [0, 1, 2].some((k) => lo[i][k] > hi[j][k] || lo[j][k] > hi[i][k])) continue;
      const a = small[i], b = small[j];
      if (a.some((p, k) => pierces(p, a[(k + 1) % 4], b[0], b[1], b[2]) || pierces(p, a[(k + 1) % 4], b[0], b[2], b[3]))) out.push(`${list[i].name} x ${list[j].name}`);
    }
  return out;
}

function check(s: Solution, degrees: number[]): void {
  const { W, D } = s;
  // (the extremes over every corner, each checked once: the same limits as one check per corner, and a NaN still fails)
  let lift = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of quads(s, 0).flatMap((x) => x.q)) {
    lift = Math.max(lift, Math.abs(q[2]));
    x0 = Math.min(x0, q[0]), x1 = Math.max(x1, q[0]), y0 = Math.min(y0, -q[1]), y1 = Math.max(y1, -q[1]);
  }
  // shut: flat (toBeCloseTo(0, 6): within 0.5e-6), inside the card with room to spare
  expect(lift).toBeLessThan(0.5e-6);
  expect(x0).toBeGreaterThanOrEqual(0);
  expect(x1).toBeLessThanOrEqual(W);
  expect(y0).toBeGreaterThanOrEqual(0);
  expect(y1).toBeLessThanOrEqual(D - MARGIN + 1e-6);
  for (const deg of degrees) {
    const th = (deg * Math.PI) / 180;
    let low = Infinity, steep = -Infinity;
    for (const p of quads(s, th).flatMap((x) => x.q)) {
      low = Math.min(low, p[2]);
      if (Math.hypot(p[1], p[2]) > 1e-3) steep = Math.max(steep, Math.atan2(p[2], -p[1]));
    }
    expect(low, `${deg} degrees`).toBeGreaterThanOrEqual(-1e-9);
    expect(steep, `${deg} degrees`).toBeLessThanOrEqual(th + 1e-6);
    if (deg > 0 && deg < 180) expect(crossings(quads(s, th))).toEqual([]);
  }
  for (const [i, l] of s.layers.entries()) {
    expect(l.a).toBeGreaterThanOrEqual(TAB + 3 - 1e-9);
    expect(l.a + l.piece.h).toBeLessThanOrEqual(D - MARGIN + 1e-6);
    expect(l.tabs.length).toBeGreaterThan(0);
    for (const [a, b] of l.tabs) expect(b - a).toBeGreaterThanOrEqual(8 - 1e-6);
    expect(l.struts.length).toBeGreaterThan(0);
    for (const t of l.struts) {
      // (never too narrow to glue, never more than about a third of the piece)
      expect(t.x1 - t.x0).toBeGreaterThanOrEqual(6 - 1e-6);
      expect(t.x1 - t.x0).toBeLessThanOrEqual(Math.max(6, l.piece.w / 3) + 1e-6);
      expect(l.a - t.pBack).toBeGreaterThanOrEqual(GAP - 1e-6);
      // paper under the whole end tab, on the piece and on what it is glued to behind
      const back = t.back ? s.layers.find((q) => q.piece.id === t.back)! : null;
      for (const on of back ? [l, back] : [l])
        for (const x of [t.x0, (t.x0 + t.x1) / 2, t.x1]) expect(solidAt([...on.piece.rects, ...(on.post ? [on.post] : [])], x - on.piece.cx, t.b - STRUT_TAB + 0.5)).toBe(true);
      // two strips never lie in one another
      for (const other of s.layers.slice(0, i))
        for (const u of other.struts) expect(u.x1 > t.x0 && u.x0 < t.x1 && Math.abs(u.b - t.b) < 1 && other.a > t.pBack + 0.01).toBe(false);
    }
  }
}

const CARDS = 160;

describe('pop-up solver', () => {
  it('hides its strips behind the pieces, and keeps them short', () => {
    const block = (id: string, cx: number, w: number, h: number, bottom: number, z: number): PieceIn => ({ id, cx, w, h, rects: [{ x0: -w / 2, x1: w / 2, v0: 0, v1: h }], bottom, z, over: [], want: true });
    const s = solve([block('fir', 35, 52, 62, 125, 0), block('pine', 96, 42, 52, 135, 1), block('heart', 64, 30, 30, 160, 2)], 127, 178);
    expect(s.layers).toHaveLength(3);
    for (const l of s.layers) for (const t of l.struts) {
      expect(l.a - t.pBack).toBeLessThanOrEqual(36);
      expect(t.b + 0.6 * (l.a - t.pBack), l.piece.id).toBeLessThanOrEqual(l.piece.h);
    }
  });
  it(`${CARDS} random cards: folds flat inside, nothing cuts through anything, tabs have paper`, () => {
    let stood = 0, flat = 0;
    for (let seed = 1; seed <= CARDS; seed++) {
      const s = solved(seed);
      check(s, [1, 30, 90, 150, 179]);
      stood += s.layers.length;
      flat += s.flat.length;
    }
    // it is not clean because nothing stands
    expect(stood).toBeGreaterThan(CARDS);
    expect(flat).toBeGreaterThan(0);
  });

  it('every degree of opening, on a few busy cards', () => {
    const busy = Array.from({ length: 60 }, (_, i) => solved(i + 1)).filter((s) => s.layers.length >= 3).slice(0, 4);
    expect(busy.length).toBe(4);
    for (const s of busy) check(s, Array.from({ length: 181 }, (_, i) => i));
  });

  it('the check does see a strip driven through a piece', () => {
    const c = solve(unitsOf([{ layerId: 'back', z: 0, rings: [box(40, 40, 50, 80)] }, { layerId: 'front', z: 1, rings: [box(45, 100, 40, 50)] }], 127 * 178).map((u) => u.piece), 127, 178);
    expect(c.layers.map((l) => l.piece.id)).toEqual(['back', 'front']);
    const front = c.layers[1];
    front.struts[0] = { ...front.struts[0], back: null, pBack: 0 };
    expect(crossings(quads(c, Math.PI / 2)).length).toBeGreaterThan(0);
  });

  it('says why a piece stays flat, and obeys the person where paper allows', () => {
    const members: Member[] = [
      { layerId: 'tall', z: 0, rings: [box(10, 2, 30, 172)] },
      { layerId: 'crumb', z: 1, rings: [box(60, 60, 6, 6)] },
      { layerId: 'words', z: 2, rings: [box(20, 140, 8, 20), box(40, 140, 8, 20)] },
      { layerId: 'ground', z: 3, rings: [box(6, 40, 115, 100)] },
      { layerId: 'gift', z: 4, rings: [box(80, 120, 30, 30)] },
    ];
    const why = (want: Record<string, boolean>) => {
      const s = solve(unitsOf(members, 127 * 178, want).map((u) => u.piece), 127, 178);
      return Object.fromEntries([...s.flat.map((f) => [f.id, f.why]), ...s.layers.map((l) => [l.piece.id, 'stands'])]);
    };
    expect(why({})).toEqual({ tall: 'tall', crumb: 'small', words: 'loose', ground: 'background', gift: 'stands' });
    expect(why({ gift: false, tall: true }).gift).toBe('you');
    expect(why({ tall: true }).tall).toBe('tall');
  });

  it(`${CARDS} random cards with words and decoration on the wall: no strip on words, decoration only with a note`, () => {
    let covered = 0, clear = 0, refused = 0;
    for (let seed = 1; seed <= CARDS; seed++) {
      const c = card(seed), r = random(seed + 9000);
      const keep: Keep[] = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, i) => {
        const w = 15 + r() * c.W * 0.7, h = 6 + r() * 25, x0 = r() * (c.W - w), v0 = r() * (c.D - h);
        return { owner: 'wall', x0, x1: x0 + w, v0, v1: v0 + h, strong: i % 2 === 0 };
      });
      const s = solve(unitsOf(c.members, c.W * c.D).map((u) => u.piece), c.W, c.D, keep);
      check(s, [30, 90]);
      for (const l of s.layers) {
        for (const t of l.struts) expect(hides(keep, t, l.a)).toBeLessThan(2);
        const onDecoration = l.struts.some((t) => hides(keep, t, l.a) === 1);
        expect(!!l.covers).toBe(onDecoration);
        if (onDecoration) covered++;
        else clear++;
      }
      refused += s.flat.filter((f) => f.why === 'words').length;
    }
    expect(clear).toBeGreaterThan(covered);
    expect(covered).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });

  it('words that go up with a piece are no longer in the way', () => {
    const c = card(1);
    const keep: Keep[] = [{ owner: 'p0', x0: 0, x1: c.W, v0: 0, v1: c.D, strong: true }];
    const pieces = unitsOf([{ layerId: 'p0', z: 0, rings: [box(30, 150, 40, 60)] }], 127 * 178).map((u) => u.piece);
    expect(solve(pieces, 127, 178, keep).layers.length).toBe(1);
    expect(solve(pieces, 127, 178, [{ ...keep[0], owner: 'title' }]).flat).toEqual([{ id: 'p0', why: 'words' }]);
  });

  it(`${CARDS} random cards with words: none is hidden by a standing piece; hidden ones lie on the floor in front`, () => {
    let moved = 0, stayed = 0;
    for (let seed = 1; seed <= CARDS; seed++) {
      const c = card(seed), r = random(seed + 500);
      const keep: Keep[] = Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => {
        const w = 20 + r() * c.W * 0.6, h = 6 + r() * 16, x0 = r() * (c.W - w), v0 = r() * (c.D - h);
        return { owner: `w${i}`, x0, x1: x0 + w, v0, v1: v0 + h, strong: true, words: true };
      });
      const s = solve(unitsOf(c.members, c.W * c.D).map((u) => u.piece), c.W, c.D, keep);
      check(s, [45, 90]);
      const front = Math.max(0, ...s.layers.map((l) => l.a));
      for (const k of keep) {
        const m = s.moved.find((q) => q.id === k.owner);
        if (!m) {
          for (const l of s.layers) expect(hidden(k, l)).toBe(false);
          stayed++;
          continue;
        }
        moved++;
        // in front of every standing piece, wholly on the floor, its own size, and only ever moved away from the fold
        expect(m.top).toBeGreaterThanOrEqual(front + 4 - 1e-6);
        expect(m.top + m.h).toBeLessThanOrEqual(c.D - MARGIN + 1e-6);
        expect(m.h).toBeGreaterThanOrEqual(k.v1 - k.v0 - 1e-6);
        expect(c.D - k.v1 + m.dy).toBeCloseTo(m.top, 6);
      }
      for (const [i, m] of s.moved.entries()) for (const o of s.moved.slice(0, i)) expect(m.x1 <= o.x0 || o.x1 <= m.x0 || m.top + m.h <= o.top || o.top + o.h <= m.top).toBe(true);
    }
    expect(moved).toBeGreaterThan(20);
    expect(stayed).toBeGreaterThan(20);
  });

  it('a piece stays flat, and says why, when the words it would hide have no room on the floor', () => {
    const pieces = unitsOf([{ layerId: 'p', z: 0, rings: [box(40, 140, 40, 35)] }], 127 * 178).map((u) => u.piece);
    const words: Keep = { owner: 'title', x0: 5, x1: 120, v0: 2, v1: 172, strong: true, words: true };
    expect(solve(pieces, 127, 178, [words]).flat).toEqual([{ id: 'p', why: 'floor' }]);
    const short = solve(pieces, 127, 178, [{ ...words, v0: 2, v1: 14 }]);
    expect([short.layers.length, short.moved.map((m) => m.id)]).toEqual([1, ['title']]);
  });

  it('the whole card is in the window at every opening, for every format', () => {
    for (const [W, D] of [[127, 178], [178, 127], [105, 148], [210, 99], [99, 210], [150, 150], [297, 210]])
      for (const aspect of [0.7, 1.02, 1.6])
        for (const yaw of [-80, -10, 0, 45])
          for (const tilt of [20, 60, 80]) {
            const f = framing(W, D, aspect, yaw, tilt);
            let most = 0;
            for (let deg = 0; deg <= 90; deg += 2) {
              const th = (deg * Math.PI) / 180;
              for (const x of [0, W]) for (const [p, q] of [[0, 0], [D, 0], [0, D]]) most = Math.max(most, ...seen(point(th, x, p, q), f, W, D, aspect, yaw, tilt).map(Math.abs));
            }
            expect(most, `${W}x${D} a${aspect} y${yaw} t${tilt}`).toBeLessThanOrEqual(0.95);
            expect(most).toBeGreaterThan(0.75);
          }
  });

  it('short strips, each piece at its own depth', () => {
    const members: Member[] = [0, 1, 2].map((i) => ({ layerId: `p${i}`, z: i, rings: [box(8 + 42 * i, 130 + 12 * i, 30, 40)] }));
    const s = solve(unitsOf(members, 127 * 178).map((u) => u.piece), 127, 178);
    expect(s.layers.map((l) => l.a)).toEqual([18, 26, 34]);
  });

  it('a piece on a piece stands with it', () => {
    const u = unitsOf([{ layerId: 'bauble', z: 0, rings: [circle(60, 100, 20)] }, { layerId: 'spot', z: 1, rings: [circle(60, 100, 6)] }, { layerId: 'other', z: 2, rings: [box(100, 100, 20, 20)] }], 127 * 178);
    expect(u.map((x) => x.members)).toEqual([['bauble', 'spot'], ['other']]);
  });
});

describe('pop-up sheets', () => {
  const sizes: [number, number][] = [[105, 148], [127, 178], [148, 105], [90, 120], [210, 297]];
  it('everything on the paper, nothing on top of anything, every glue number twice, lengths as solved', () => {
    let checked = 0;
    for (let seed = 1; seed <= 40; seed++)
      for (const sheet of ['a4', 'letter'] as SheetId[]) {
        const c = card(seed);
        const [W, D] = sizes[seed % sizes.length];
        const scaled = c.members.map((m) => ({ ...m, rings: m.rings.map((r) => r.map(([x, y]): [number, number] => [(x * W) / c.W, (y * D) / c.D])) }));
        const s = solve(unitsOf(scaled, W * D).map((u) => u.piece), W, D);
        if (!s.layers.length) continue;
        checked++;
        const plan = planSheets(s, new Map(), sheet);
        const paper = SHEETS[sheet];
        for (const page of plan.pages) {
          const boxes = page.groups.map(footprint);
          boxes.forEach((b, i) => {
            expect(b.x, page.title).toBeGreaterThanOrEqual(SHEET_MARGIN_MM - 0.01);
            expect(b.x + b.w).toBeLessThanOrEqual(paper.shortMm - SHEET_MARGIN_MM + 0.01);
            expect(b.y, page.title).toBeGreaterThanOrEqual(SHEET_MARGIN_MM + HEAD_MM - 0.01);
            expect(b.y + b.h, `${page.title} ${page.groups[i].name} ${W}x${D}`).toBeLessThanOrEqual(paper.longMm - SHEET_MARGIN_MM + 0.01);
            for (const o of boxes.slice(0, i)) expect(b.x + b.w <= o.x + 0.01 || o.x + o.w <= b.x + 0.01 || b.y + b.h <= o.y + 0.01 || o.y + o.h <= b.y + 0.01).toBe(true);
          });
        }
        // true size unless the card itself cannot go on this paper
        if (W <= 127 && D <= 178) expect(plan.scale).toBe(1);
        const ops = plan.pages.slice(1).flatMap((p) => p.groups.flatMap((g) => g.ops.map((o) => ({ o, g: g.name }))));
        const glued = ops.map((x) => x.o).filter((o): o is Extract<Op, { t: 'glue' }> => o.t === 'glue');
        for (const j of plan.joints) {
          const same = glued.filter((o) => o.n === j.n);
          expect(same.length, `joint ${j.n} ${j.kind}`).toBe(j.kind === 'hinge' ? 1 : 2);
          // both faces of a glued place: one shape, one size
          if (same.length === 2) {
            expect(same[0].w, `joint ${j.n} ${j.kind}`).toBeCloseTo(same[1].w, 6);
            expect(same[0].h, `joint ${j.n} ${j.kind}`).toBeCloseTo(same[1].h, 6);
          }
        }
        for (const [li, l] of s.layers.entries())
          for (const [i, t] of l.struts.entries()) {
            const lines = ops.filter((x) => x.g === `${l.piece.id} strip ${i}`).map((x) => x.o).filter((o): o is Extract<Op, { t: 'line' }> => o.t === 'line');
            const ys = lines.flatMap((o) => [o.y1, o.y2]);
            // (an end that goes on the front of a piece has a flap with that piece's picture, folded under)
            expect(Math.max(...ys)).toBeCloseTo((t.back ? 3 : 2) * STRUT_TAB * plan.scale + (l.a - t.pBack) * plan.scale, 6);
            expect(lines.filter((o) => o.kind === 'mountain').length).toBe(t.back ? 3 : 2);
            const patch = ops.filter((x) => x.g === `${l.piece.id} strip ${i}`).map((x) => x.o).filter((o): o is Extract<Op, { t: 'patch' }> => o.t === 'patch');
            expect(patch.map((o) => o.unit)).toEqual(t.back ? [t.back] : []);
            // its end on the wall is marked where the solver glues it
            if (!t.back) {
              const n = plan.joints.find((q) => q.kind === 'wall' && q.layer === li && q.i === i)!.n;
              const mark = ops.find((x) => x.o.t === 'glue' && x.o.n === n && (x.g === 'card' || x.g === 'wall'))!.o as Extract<Op, { t: 'glue' }>;
              expect([mark.x, mark.y]).toEqual([t.x0 * plan.scale, (s.D - t.b) * plan.scale]);
            }
          }
        // the floor's fold and the foot marks agree with the solved depth
        for (const [li, l] of s.layers.entries()) {
          const n = plan.joints.find((q) => q.kind === 'foot' && q.layer === li)!.n;
          const mark = ops.find((x) => x.o.t === 'glue' && x.o.n === n && (x.g === 'card' || x.g === 'floor'))!.o as Extract<Op, { t: 'glue' }>;
          const fold = plan.halves ? HINGE_TAB : s.D;
          expect(mark.y + mark.h - fold).toBeCloseTo(l.a * plan.scale, 6);
        }
      }
    expect(checked).toBeGreaterThan(40);
  });

  it('the outside lands behind the inside, and strips carry their colour', () => {
    for (const [W, D, sheet] of [[105, 120, 'a4'], [127, 178, 'a4'], [127, 178, 'letter'], [148, 105, 'letter']] as const) {
      const members: Member[] = [{ layerId: 'p', z: 0, rings: [box(20, D - 20, 40, 45)] }];
      const s = solve(unitsOf(members, W * D).map((u) => u.piece), W, D);
      const colors = new Map([[stripKey('p', 0), [1, 2, 3]]]);
      const plan = planSheets(s, new Map(), sheet, { colors, cover: { front: true, back: true } });
      const inside = plan.pages.filter((p) => !p.outside).slice(1).flatMap((p) => p.groups).filter((g) => ['card', 'wall', 'floor'].includes(g.name));
      const outside = plan.pages.filter((p) => p.outside).flatMap((p) => p.groups);
      expect(outside.map((g) => g.name)).toEqual(inside.map((g) => `${g.name} outside`));
      // the sheet turned over like a page: left and right change places, top stays top
      outside.forEach((g, i) => {
        const a = footprint(inside[i]), b = footprint(g);
        expect(b.x).toBeCloseTo(SHEETS[sheet].shortMm - a.x - a.w, 6);
        expect([b.y, b.w, b.h]).toEqual([a.y, a.w, a.h]);
      });
      const sides = outside.flatMap((g) => g.ops).map((o) => (o.t === 'cover' ? o.side : o.t));
      expect(sides.sort()).toEqual(['back', 'front']);
      expect(plan.pages.findIndex((p) => p.outside)).toBe(plan.pages.length - plan.pages.filter((p) => p.outside).length);
      expect(plan.pages.flatMap((p) => p.groups).find((g) => g.name === 'p strip 0')!.ops[0]).toMatchObject({ t: 'fill', color: [1, 2, 3] });
      expect(plan.steps.at(-1)).toContain('print page');
      // a card of one page: nothing on the outside
      expect(planSheets(s, new Map(), sheet).pages.some((p) => p.outside)).toBe(false);
    }
  });

  it('each corner of the outside pages is printed behind its own corner of the card: every card size, both ways round, on both papers', () => {
    const ways = new Set<string>();
    const cards = CANVAS_PRESETS.flatMap(({ widthMm: a, heightMm: b }) => [[a, b], [b, a]]);
    for (const sheet of ['a4', 'letter'] as SheetId[])
      for (const [W, D] of cards) {
        const s = solve(unitsOf([{ layerId: 'p', z: 0, rings: [box(20, D - 20, 40, 45)] }], W * D).map((u) => u.piece), W, D);
        const plan = planSheets(s, new Map(), sheet, { cover: { front: true, back: true } }), cardPages = plan.pages.filter((p) => !p.outside).slice(1);
        const on = (g: Group, u: number, v: number): [number, number] => (g.turned ? [g.x + g.h - v, g.y + u] : [g.x + u, g.y + v]);
        for (const [out, face, side] of plan.pages.filter((p) => p.outside).flatMap((p) => p.groups).flatMap((g) => g.ops.map((o) => [g, o.t === 'cover' && o.side === 'front' ? 'wall' : 'floor', o] as const))) {
          if (side.t !== 'cover') throw new Error(side.t);
          const own = cardPages.flatMap((p) => p.groups).find((g) => `${g.name} outside` === out.name)!, f = own.ops.find((o): o is Extract<Op, { t: 'face' }> => o.t === 'face' && o.face === face)!;
          ways.add(`${out.name}${out.turned ? ' turned' : ''}`);
          for (const [across, down] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            // a spot of the page as one reads it (its top is at the fold), and the spot of the inside that is behind it (the front hangs head down
            // behind the wall: left stays left)
            const flip = side.upsideDown, [x, y] = on(out, side.x + side.w * (flip ? 1 - across : across), side.y + side.h * (flip ? 1 - down : down));
            const [a, b] = on(own, f.x + f.w * (face === 'wall' ? across : 1 - across), f.y + f.h * (face === 'wall' ? 1 - down : down));
            expect(SHEETS[sheet].shortMm - x, `${sheet} ${W}x${D} ${out.name} across`).toBeCloseTo(a, 6);
            expect(y, `${sheet} ${W}x${D} ${out.name} down`).toBeCloseTo(b, 6);
          }
        }
      }
    // (all the ways a card goes on paper have been looked at)
    expect([...ways].sort()).toEqual(['card outside', 'floor outside', 'floor outside turned', 'wall outside', 'wall outside turned']);
  });

  it('the fold at point() is the drawing: the wall strip and the piece meet at every opening', () => {
    const p = point(1, 10, 30, 0), q = point(1, 10, 0, 30);
    expect(p).toEqual([10, -30, 0]);
    expect(Math.hypot(q[1], q[2])).toBeCloseTo(30, 9);
  });
});
