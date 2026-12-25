/**
 * The outline of one poked hole, from what is saved of it (model/pokes.ts). Pure, and the same for ever: cards keep `v: 1` holes, so this file
 * is not changed any more once a release has it (a better hole is a version 2 beside it). holes/__tests__/shape.test.ts pins it by number.
 *
 * Everything here is mm in the frame of the card as it lay when the hole was made; `m` of the hole takes that to the sheet's own.
 * An outline is a distance from the middle for every direction: petals, slits and flaps are all in that one line.
 */
import { mulberry32 } from '../util/random';
import type { Vec2 } from '../model/types';
import type { Poke } from '../model/pokes';

export interface SheetGrain {
  /** Where the fibres run, radians, in the sheet's own frame. */
  angle: number;
  /** How much more easily it tears along them, 0..1. */
  strength: number;
}

export interface HoleShape {
  /** What is open, round (0, 0), turning with growing angle. */
  ring: Vec2[];
  /** Radius of the hole without tears and flaps. */
  r: number;
  /** Farthest the opening reaches. */
  far: number;
  /** Directions and lengths of the tears. */
  tears: { a: number; len: number }[];
  /** A bit of paper that still hangs in the hole: its middle and half its width as directions. */
  flap: { a: number; w: number } | null;
  /** How the tool leaned: the paper is pushed down more on this side (0 = straight). */
  lean: { a: number; by: number };
  /** 0 = a sharp tool in a sure hand .. 1: how rough the rim is. */
  rough: number;
}

const TAU = 2 * Math.PI;
/** Angle from b to a, -PI..PI. */
export const turnBetween = (a: number, b: number): number => {
  const d = (a - b) % TAU;
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
};

/** The way the fibres run, seen from the card as it lay. */
function grainOnCard(q: Poke, angle: number): number {
  if (!q.m) return angle;
  const [a, b, c, d] = q.m, x = Math.cos(angle), y = Math.sin(angle), det = a * d - b * c;
  return Math.atan2((a * y - c * x) / det, (d * x - b * y) / det);
}

export function holeShape(q: Poke, grain: SheetGrain): HoleShape {
  const next = mulberry32(q.n), u = (): number => next();
  const c = 1 - q.s, punch = q.t === 'punch', pointed = !punch;
  // (every draw is made in every case and in this order: a hole of another skill is the same accident, only smaller)
  const uSize = u(), uOval = u(), aOval = u() * TAU, uLean = u(), aLean = u() * TAU, uTears = u(), uFlap = u(), uFlapSide = u(), uFlapSize = u();
  const waves = Array.from({ length: 9 }, (_, i) => ({ n: i < 4 ? i + 3 : 5 + 4 * i, a: u() * TAU, by: u() }));
  const cuts = Array.from({ length: 7 }, () => ({ a: u(), side: u(), len: u(), w: u() }));

  const r = (q.d / 2) * (pointed ? 1 + 0.45 * c ** 1.3 * (0.35 + 0.65 * uSize) : 1);
  const oval = pointed ? 0.24 * c ** 1.1 * (0.3 + 0.7 * uOval) : 0;
  const lumps = pointed ? 0.1 * c : 0, teeth = Math.min((pointed ? 0.11 : 0.07) * r, pointed ? 0.16 : 0.09) * Math.min(1, 1.4 * c);
  const along = grainOnCard(q, grain.angle);

  const tears: HoleShape['tears'] = [], width: number[] = [];
  if (pointed && c > 0) {
    const n = Math.min(cuts.length, Math.round(2 + c * (1.2 + 2.8 * uTears)));
    const most = Math.min(3, r * (0.1 + 1.05 * c ** 1.6)) * Math.min(1, c / 0.1);
    for (let i = 0; i < n; i++) {
      const k = cuts[i];
      // the first two follow the fibres, one each way; the others go where they like
      const a = i < 2 ? along + i * Math.PI + (k.a - 0.5) * (0.5 + 1.6 * (1 - grain.strength)) : along + Math.PI * (0.5 + (i % 2)) + (k.a - 0.5) * 2.2;
      if (tears.some((t) => Math.abs(turnBetween(t.a, a)) < 0.5)) continue;
      tears.push({ a, len: most * (0.4 + 0.6 * k.len) * (i < 2 ? 1 : 0.8 - 0.35 * grain.strength) });
      width.push(0.16 + 0.2 * k.w);
    }
  }
  const hangs = c > 0.4 && uFlap < (pointed ? 0.5 : 0.35) * c ** 1.5;
  const flap = hangs ? { a: aLean + Math.PI + (uFlapSide - 0.5), w: pointed ? 0.5 + 0.35 * uFlapSize : 1.35 } : null;

  // a dot that did not come out by itself was pulled off: a stub of it stands in the hole, and beside the stub the card tore a little farther
  const pulled = punch && !hangs && c > 0.4 && uFlap < c * c ? { a: aLean, w: 0.55 + 0.5 * uFlapSize, by: r * c * (0.14 + 0.2 * uTears), side: uFlapSide < 0.5 ? 1 : -1 } : null;

  const at = (a: number): number => {
    let v = r * (1 + oval * Math.cos(2 * (a - aOval)));
    for (const [i, w] of waves.entries()) v += (i < 4 ? (r * lumps * (0.3 + 0.7 * w.by)) / (w.n - 1) : teeth * w.by * 0.45) * Math.cos(w.n * a + w.a);
    let slit = 0;
    for (const [i, t] of tears.entries()) {
      const x = Math.abs(turnBetween(a, t.a)) / width[i];
      if (x < 1) slit = Math.max(slit, t.len * (0.3 * (1 - x) ** 1.5 + 0.7 * (1 - x) ** 5));
    }
    if (flap) {
      const off = turnBetween(a, flap.a), x = Math.abs(off) / flap.w;
      if (pointed) {
        // a tongue between two small tears, its tip near the middle
        if (x < 1) return v * (1 - (0.5 + 0.25 * uFlapSize) * Math.min(1, 1.9 * (1 - x)) * (1 + 0.16 * Math.sign(off) * x));
        if (x < 1.18) slit = Math.max(slit, 0.22 * r * (1 - Math.abs(x - 1.06) / 0.12));
      } else if (x < 1) {
        // the punched dot, not quite through, hangs down by one side
        return Math.min(v, (r * (0.1 + 0.35 * uFlapSize)) / Math.max(0.05, Math.cos(off)));
      }
    }
    if (pulled) {
      const x = turnBetween(a, pulled.a) / pulled.w;
      if (Math.abs(x) < 1) v += pulled.by * (1 - x * x) * (Math.sin(Math.PI * x) * pulled.side + 0.3 * Math.cos(17 * a + waves[7].a) + 0.2 * Math.cos(29 * a + waves[8].a));
    }
    return v + slit;
  };
  // (even steps, and the very tip of every tear)
  const steps = Math.max(48, Math.min(120, Math.round(24 * Math.sqrt(r) + 60)));
  const all = Array.from({ length: steps }, (_, i) => (i / steps) * TAU);
  for (const [i, t] of tears.entries()) for (const x of [-0.6, -0.35, -0.18, -0.07, 0, 0.07, 0.18, 0.35, 0.6]) all.push((((t.a + x * width[i]) % TAU) + TAU) % TAU);
  if (flap) for (const x of [-1.06, -1, 0, 1, 1.06]) all.push((((flap.a + x * flap.w) % TAU) + TAU) % TAU);
  all.sort((p, w) => p - w);
  const ring: Vec2[] = [];
  let far = 0, last = -1;
  for (const a of all) {
    if (a - last < 0.004) continue;
    last = a;
    const v = Math.max(0.03 * r, at(a));
    far = Math.max(far, v);
    ring.push([v * Math.cos(a), v * Math.sin(a)]);
  }
  return { ring, r, far, tears, flap, lean: { a: aLean, by: pointed ? 0.55 * c * uLean : 0 }, rough: Math.min(1, c * 1.1) };
}

/** That outline in the sheet's own coordinates (`pxPerMm`: canvas px per mm on the card). */
export function holeRing(q: Poke, shape: HoleShape, pxPerMm: number): Vec2[] {
  const m = q.m ?? [1, 0, 0, 1];
  return shape.ring.map(([x, y]) => [q.x + (m[0] * x + m[1] * y) * pxPerMm, q.y + (m[2] * x + m[3] * y) * pxPerMm]);
}
