/**
 * What a very clumsy hand's cut shows on the face of the paper (pieces made from now on, drawV 5): folded-over slivers lie on the
 * edge the piece ends with (cut/lips.ts), a slit's end does not stand up as a blister, and the pencil line is where the template
 * was (cut/templateLine.ts), not a set way in from the cut.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { layLips } from '../lips';
import { drewRound, paintTemplateLine } from '../templateLine';
import { rasterizePiece } from '../../build/rasterize';
import type { CutResult, PieceSource } from '../../build/types';
import { pointInRings, type Ring } from '../../geometry/polygon';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { PieceLook, Vec2 } from '../../model/types';
import { imperfections } from '../../render/imperfections';
import { getPaperType } from '../../model/papers';
import { hashSeed } from '../../util/random';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

const W = Math.round(100 * MM), C = W / 2;
const box: Vec2[] = [[C - 35 * MM, C - 30 * MM], [C + 35 * MM, C - 30 * MM], [C + 35 * MM, C + 30 * MM], [C - 35 * MM, C + 30 * MM]];
/** A lumpy outline, as of somebody cut out of a photo. */
const blob: Vec2[] = circleRing(C, C, 34 * MM, 180).map((p, i) => {
  const k = 1 + 0.16 * Math.sin((i / 180) * Math.PI * 6) + 0.07 * Math.sin((i / 180) * Math.PI * 14);
  return [C + (p[0] - C) * k, C + (p[1] - C) * k];
});
const SHAPES: Record<string, Vec2[]> = { square: box, circle: circleRing(C, C, 34 * MM), photo: blob };

const lookOf = (skill: number, now: boolean, seed: number): PieceLook => {
  const look = lookFor('scissors', skill, { seed, fillHoles: false, marginMm: 0, roughness: 0.12, v: 2, tagsFall: true, handCut: true, ...(now ? { lips: true as const } : {}) });
  look.paper.type = 'construction';
  look.glue = { ...look.glue, type: 'glue-stick', amount: 0.1, lift: 1 };
  return look;
};
const srcOf = (shape: Vec2[], look: PieceLook, seed: number): PieceSource => source(maskFromRings([shape], W, W), look, { outline: [shape.map((p) => [p[0], p[1]] as Vec2)], seed });

const distTo = (rings: readonly Ring[], x: number, y: number): number => {
  let best = Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
      const t = l > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
      best = Math.min(best, Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y));
    }
  }
  return best / MM;
};
/** How far (mm) the flap goes out past the paper, at its farthest. */
const out = (f: Ring, rings: readonly Ring[]): number => {
  let worst = 0;
  for (let i = 0; i < f.length; i++) {
    for (let t = 0; t < 8; t++) {
      const x = f[i][0] + ((f[(i + 1) % f.length][0] - f[i][0]) * t) / 8, y = f[i][1] + ((f[(i + 1) % f.length][1] - f[i][1]) * t) / 8;
      if (!pointInRings(x, y, rings as Ring[])) worst = Math.max(worst, distTo(rings, x, y));
    }
  }
  return worst;
};

describe('folded-over slivers', () => {
  it.each(Object.keys(SHAPES))('lie on the paper of a %s cut by a very clumsy hand, along its own edge', (name) => {
    let flaps = 0, pieces = 0, before = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const cut = cutPiece(srcOf(SHAPES[name], lookOf(0, true, seed), seed), MM);
      pieces++;
      if (cut.flaps.length) flaps++;
      for (const f of cut.flaps) {
        expect(out(f, cut.rings)).toBeLessThan(0.2);
        const [a, d] = [f[0], f[f.length - 1]], len = Math.hypot(d[0] - a[0], d[1] - a[1]);
        expect(len / MM).toBeLessThan(7.6);
        for (const end of [a, d]) expect(distTo(cut.rings, end[0], end[1])).toBeLessThan(0.75);
        for (const v of f) expect(Math.abs((v[0] - a[0]) * (d[1] - a[1]) - (v[1] - a[1]) * (d[0] - a[0])) / len / MM).toBeLessThan(1.25);
      }
      for (const f of cutPiece(srcOf(SHAPES[name], lookOf(0, false, seed), seed), MM).flaps) before = Math.max(before, out(f, cut.rings));
    }
    // still a clumsy hand: most pieces have one
    expect(flaps).toBeGreaterThanOrEqual(pieces / 2);
    // and without the mark they are as they were, out past the edge
    expect(before).toBeGreaterThan(0.4);
  }, 120000);

  it('one whose paper was cut away went with it', () => {
    const ring: Ring = [[0, 0], [400, 0], [400, 400], [0, 400]];
    const lip: Ring = [[100, -80], [130, -60], [160, -80]];
    expect(layLips([lip], [ring], MM, 1)).toEqual([]);
  });
});

describe('the face of the paper', () => {
  const lifts = (src: PieceSource, cut: CutResult) => rasterizePiece(src, cut, MM).fields;
  const most = (a: Float32Array, b: Float32Array): number => {
    let worst = 0;
    for (let k = 3; k < a.length; k += 4) if (a[k - 3] > 0 && b[k - 3] > 0) worst = Math.max(worst, Math.abs(a[k] - b[k]));
    return worst;
  };
  /** A square of the youngest hand with a snip that went too far. */
  const slitted = (now: boolean) => {
    for (let seed = 1; seed < 40; seed++) {
      const src = srcOf(box, lookOf(0, now, seed), seed), cut = cutPiece(src, MM);
      if (cut.slits.length) return { src, cut: { ...cut, flaps: [] } };
    }
    throw new Error('no slit found');
  };

  it('a snip that went too far stays a slit, but its end does not stand up', () => {
    const was = slitted(false), now = slitted(true);
    const flat = (p: { src: PieceSource; cut: CutResult }) => most(lifts(p.src, p.cut), lifts(p.src, { ...p.cut, slits: [] }));
    expect(flat(was)).toBeGreaterThan(0.05);
    expect(flat(now)).toBe(0);
    // (the gap and its dark line are still there)
    expect(now.cut.slits.length).toBeGreaterThan(0);
  }, 120000);

  it('a sliver lies nearly flat', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const src = srcOf(box, lookOf(0, true, seed), seed), cut = cutPiece(src, MM);
      const bare = lifts(src, { ...cut, flaps: [] }), all = lifts(src, cut);
      expect(most(all, bare)).toBeLessThan(0.08);
    }
  }, 120000);
});

describe('the pencil line round the template', () => {
  const dark = (look: PieceLook, seed: number) => {
    const src = srcOf(box, look, seed), cut = cutPiece(src, MM);
    const piece = rasterizePiece(src, cut, MM);
    const plain = rasterizePiece(srcOf(box, { ...look, paper: { ...look.paper, template: undefined } }, seed), cut, MM);
    const at: Vec2[] = [];
    for (let k = 0; k < piece.width * piece.height; k++) {
      if (piece.fields[k * 4] <= 0 || plain.albedo.data[k * 4 + 1] - piece.albedo.data[k * 4 + 1] < 6) continue;
      at.push([(k % piece.width) + piece.x - src.originX, Math.floor(k / piece.width) + piece.y - src.originY]);
    }
    return at;
  };

  it('is where the shape was, whatever the scissors did', () => {
    let seed = 1;
    while (!drewRound({ skill: 0 }, seedKey(seed))) seed++;
    const look = lookOf(0, true, seed);
    look.paper.template = true;
    const at = dark(look, seed);
    expect(at.length).toBeGreaterThan(200);
    for (const [x, y] of at) expect(distTo([box], x + 0.5, y + 0.5)).toBeLessThan(1.6);
  }, 120000);

  it('is drawn by the youngest now and then, never from Weekend crafter up', () => {
    const n = (skill: number) => Array.from({ length: 400 }, (_, i) => drewRound({ skill }, seedKey(i))).filter(Boolean).length / 400;
    expect(n(0)).toBeGreaterThan(0.3);
    expect(n(0)).toBeLessThan(0.5);
    for (const s of [0.5, 0.75, 1]) expect(n(s)).toBe(0);
  });

  it('is not drawn a second time by the renderer, and pieces made before keep theirs', () => {
    const p = createProject({ styleId: 'cutglue' }), l = createShapeLayer(p, 'rect');
    expect(l.drawV).toBe(13);
    expect(resolveLook(p, l).paper.template).toBe(true);
    expect(resolveLook(p, l).cut.lips).toBe(true);
    for (const drawV of [undefined, 2, 3, 4] as const) {
      const look = resolveLook(p, { ...l, drawV });
      expect(look.paper.template).toBeUndefined();
      expect(look.cut.lips).toBeUndefined();
    }
    const traced = (template: boolean) => {
      let count = 0;
      for (let i = 0; i < 100; i++) {
        const u = imperfections({
          handling: 1, paper: getPaperType('construction'), paperParams: { ...resolveLook(p, l).paper, type: 'construction', ...(template ? {} : { template: undefined }) },
          skill: 0, glueAmount: 0.5, print: 'none', kind: 'shape', sheetKey: 's', pieceKey: `${i}:main`, sizeMm: [50, 50], scan: false,
        });
        if (u.imp2[3] > 0) count++;
      }
      return count;
    };
    expect(traced(false)).toBeGreaterThan(30);
    expect(traced(true)).toBe(0);
  });

  it('leaves a ring too small to be a shape alone', () => {
    const rgba = new Uint8ClampedArray(40 * 40 * 4).fill(200);
    paintTemplateLine(rgba, 40, 40, 0, 0, MM, [[[1, 1], [30, 30]]], 1);
    expect(rgba.every((v) => v === 200)).toBe(true);
  });
});

/** The key of a piece as the line's draw takes it (build/rasterize.ts templateLine). */
function seedKey(seed: number): number {
  return hashSeed(seed >>> 0, 'main');
}
