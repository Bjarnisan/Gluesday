/**
 * Round-2 behaviours: detail scaled to the LOCAL width of the piece (thin strips survive torn /
 * burned edges), letter notches and counters at margin 0, folds that follow concavities, dog-ear
 * sizes, crisp pro mitres.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { area, pointInRing, rdp, signedArea } from '../../geometry/polygon';
import type { Vec2 } from '../../model/types';
import { circleRing, lookFor, maskFromRings, MM, source, starRing, treeSource } from './fixtures';
import { insideField, ringHalfWidths } from '../width';
import { analyze } from '../path';

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0], [x1, y0], [x1, y1], [x0, y1],
];

/** A 60 mm disc with a 2.5 mm wide, 30 mm long strip sticking out of it (a "trunk"). */
function lollipop() {
  const W = Math.ceil(110 * MM);
  const c = 40 * MM;
  const disc = circleRing(c, c, 30 * MM);
  const strip = rect(c - 1.25 * MM, c + 28 * MM, c + 1.25 * MM, c + 60 * MM);
  return { mask: maskFromRings([disc, strip], W, W), W, c };
}

/** Block letter E: 6 x 8 mm, 1.75 mm strokes, notches ~1.4 mm. */
function letterE(ox: number, oy: number): Vec2[] {
  const w = 6 * MM, h = 8 * MM, s = 1.75 * MM, mid = 4.2 * MM;
  const g = (h - 3 * s) / 2;
  const pts: [number, number][] = [
    [0, 0], [w, 0], [w, s], [s, s], [s, s + g], [mid, s + g], [mid, 2 * s + g], [s, 2 * s + g], [s, 2 * s + 2 * g], [w, 2 * s + 2 * g], [w, h], [0, h],
  ];
  return pts.map(([x, y]) => [ox + x, oy + y] as Vec2);
}

const inside = (rings: Vec2[][], p: Vec2) => rings.reduce((n, r) => n + (pointInRing(p[0], p[1], r) ? (signedArea(r) > 0 ? 1 : -1) : 0), 0) > 0;

describe('local width', () => {
  it('measures the half width of a strip', () => {
    const r = rect(0, 0, 100 * MM, 4 * MM);
    const f = insideField([r], MM)!;
    expect(f).toBeTruthy();
    const info = analyze(r, 0.5 * MM);
    const w = ringHalfWidths(f, info.pts, info.nrm, info.spacing, 20 * MM);
    // middle of the long edge: 2 mm half width (+- a cell)
    const k = info.pts.findIndex((p) => Math.abs(p[0] - 50 * MM) < 0.5 * MM && p[1] < MM);
    expect(w[k] / MM).toBeGreaterThan(1.6);
    expect(w[k] / MM).toBeLessThan(2.4);
  });

  it('a 2.5 mm strip survives torn and burned edges (skill >= 0.15)', () => {
    const { mask, c } = lollipop();
    for (const tool of ['torn', 'burned'] as const)
      for (const skill of [0.2, 0.5, 1]) {
        for (const seed of [1, 2, 3]) {
          const res = cutPiece(source(mask, lookFor(tool, skill, { marginMm: 0 }), { seed }), MM);
          // points along the strip's centre line stay paper
          let kept = 0;
          for (let y = 32; y <= 56; y += 4) if (inside(res.rings, [c, c + y * MM])) kept++;
          expect(kept, `${tool}@${skill} seed ${seed}`).toBeGreaterThanOrEqual(6);
        }
      }
    // 18 cuts (~1.8 s alone); the default 5 s is too tight when the whole suite runs in parallel
  }, 30000);
});

describe('lettering at margin 0', () => {
  it('keeps the notches of an 8 mm E for every tool at skill >= 0.5', () => {
    const W = Math.ceil(16 * MM);
    const ring = letterE(5 * MM, 4 * MM);
    const mask = maskFromRings([ring], W, W);
    // middle of the upper notch, 1 mm in from the spine
    const notch: Vec2 = [5 * MM + 3.2 * MM, 4 * MM + 1.75 * MM + 0.7 * MM];
    for (const tool of ['scissors', 'knife', 'torn', 'folded', 'burned', 'deckle'] as const)
      for (const skill of [0.5, 1]) {
        let open = 0;
        for (const seed of [1, 2, 3, 4]) {
          const res = cutPiece(source(mask, lookFor(tool, skill, { marginMm: 0, fillHoles: false }), { seed }), MM);
          if (!inside(res.rings, notch)) open++;
        }
        expect(open, `${tool}@${skill}`).toBeGreaterThanOrEqual(3);
      }
  });

  it('a skilled knife keeps a 0.5 mm counter, a beginner fills it', () => {
    const W = Math.ceil(16 * MM);
    const outer = circleRing(8 * MM, 8 * MM, 3 * MM);
    const counter = circleRing(8 * MM, 8 * MM, 0.55 * MM).reverse();
    const mask = maskFromRings([outer, counter], W, W);
    const holes = (skill: number) => cutPiece(source(mask, lookFor('knife', skill, { marginMm: 0 }), { seed: 3 }), MM).rings.filter((r) => signedArea(r) < 0).length;
    expect(holes(1)).toBe(1);
    expect(holes(0.05)).toBe(0);
  });
});

describe('folded', () => {
  it('follows the concave notches of a tree at high skill, bridges them at low skill', () => {
    const src = (skill: number) => treeSource(80, lookFor('folded', skill, { marginMm: 2 }));
    const a = (skill: number) => cutPiece(src(skill), MM).rings.filter((r) => signedArea(r) > 0).reduce((s, r) => s + area(r), 0);
    const pro = a(1), kid = a(0.05);
    expect(pro).toBeLessThan(kid * 0.85);
    // a pro's folded outline has reflex corners (the notches between the tiers); simplified first
    // so the small relief tears at those corners (and tip chamfers) don't hide them
    const ring = rdp(cutPiece(src(1), MM).rings[0], 0.8 * MM);
    let reflex = 0;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[(i - 1 + ring.length) % ring.length], q = ring[i], r = ring[(i + 1) % ring.length];
      const cr = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
      if (cr < 0 && Math.hypot(q[0] - p[0], q[1] - p[1]) > MM && Math.hypot(r[0] - q[0], r[1] - q[1]) > MM) reflex++;
    }
    expect(reflex).toBeGreaterThanOrEqual(4);
  });

  it('dog-ears scale with the piece', () => {
    const legs = (sizeMm: number) => {
      let sum = 0, n = 0;
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const s = treeSource(sizeMm, lookFor('folded', 0.3, { marginMm: 2 }));
        s.seed = seed;
        for (const f of cutPiece(s, MM).flaps) {
          sum += Math.sqrt(area(f)) / MM;
          n++;
        }
      }
      return n ? sum / n : 0;
    };
    const small = legs(50), big = legs(200);
    expect(big).toBeGreaterThan(small * 1.8);
    expect(big).toBeGreaterThan(5);
  }, 30000);
});

/** A heavy 8 mm "C": annulus sector (outer 4 mm, inner 2.1 mm radius) open on the right. */
function letterC(cx: number, cy: number): Vec2[] {
  const out: Vec2[] = [];
  const a0 = 0.6, a1 = 2 * Math.PI - 0.6;
  for (let i = 0; i <= 60; i++) {
    const a = a0 + ((a1 - a0) * i) / 60;
    out.push([cx + Math.cos(a) * 4 * MM, cy + Math.sin(a) * 4 * MM]);
  }
  for (let i = 60; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / 60;
    out.push([cx + Math.cos(a) * 2.1 * MM, cy + Math.sin(a) * 2.1 * MM]);
  }
  return out;
}

describe('lettering curves', () => {
  it('pro scissors / knife follow letter bowls at margin 0 (no mitre horns)', () => {
    const W = Math.ceil(16 * MM);
    const c = letterC(8 * MM, 8 * MM);
    const mask = maskFromRings([c], W, W);
    const segD = (p: Vec2, a: Vec2, b: Vec2) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
    };
    for (const tool of ['scissors', 'knife'] as const)
      for (const seed of [1, 2, 3]) {
        const res = cutPiece(source(mask, lookFor(tool, 1, { marginMm: 0 }), { seed }), MM);
        let worst = 0;
        for (const r of res.rings)
          for (const p of r) {
            if (pointInRing(p[0], p[1], c)) continue;
            let d = Infinity;
            for (let i = 0; i < c.length; i++) d = Math.min(d, segD(p, c[i], c[(i + 1) % c.length]));
            worst = Math.max(worst, d);
          }
        expect(worst / MM, `${tool} seed ${seed}`).toBeLessThan(0.35);
      }
  });

  it('burned (skill >= 0.15) never breaks a letter stroke at margin 0', () => {
    const W = Math.ceil(16 * MM);
    const mask = maskFromRings([letterC(8 * MM, 8 * MM)], W, W);
    for (const skill of [0.2, 0.5, 1])
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const res = cutPiece(source(mask, lookFor('burned', skill, { marginMm: 0 }), { seed }), MM);
        let broken = 0;
        // the centre line of the C's stroke (the ends may burn back up to a cap)
        for (let a = 0.9; a < 2 * Math.PI - 0.9; a += 0.1) if (!inside(res.rings, [8 * MM + Math.cos(a) * 3.05 * MM, 8 * MM + Math.sin(a) * 3.05 * MM])) broken++;
        expect(broken, `burned@${skill} seed ${seed}`).toBe(0);
      }
  });
});

describe('pro scissors', () => {
  it('cut star tips as sharp mitres (skill >= 0.8)', () => {
    const W = Math.ceil(80 * MM);
    const mask = maskFromRings([starRing(W / 2, W / 2, 25 * MM, 10.5 * MM)], W, W);
    for (const skill of [0.8, 1]) {
      const ring = cutPiece(source(mask, lookFor('scissors', skill, { marginMm: 2.5 }), { seed: 5 }), MM).rings[0];
      // the outermost point must reach close to the mitre apex (a rounded offset arc stays at
      // R + margin = 27.5 mm; a mitre of a 36 deg tip with a 2.5 mm margin reaches ~33 mm)
      let far = 0;
      for (const p of ring) far = Math.max(far, Math.hypot(p[0] - W / 2, p[1] - W / 2));
      expect(far / MM, `skill ${skill}`).toBeGreaterThan(30);
    }
  });
});
