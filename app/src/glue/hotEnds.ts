/**
 * How a hot-glue bead starts and ends (owner, 22 Dec: "the start is too evenly round and the tip is a bit too perfect as it's
 * difficult to end the glue line properly"). Amounts come from the task model (model/skillTasks.ts 'glue.hot',
 * docs/SKILL_MODEL.md C.14; all estimates).
 *
 * Start: ONE dab that pools before the hand moves, a bit too wide, leaning the way the gun set off and merging smoothly into
 * the bead, sometimes with a shallow dimple where the nozzle sat. Mild for most; now and then a clear blob from a clumsy hand.
 * End: on 92 / 82 / 54 / 45 % of beads (Daycare .. Master) a worked end: a blunt lump, a peak pulled up where the nozzle
 * lifted, a tail curled off to the side, or a small second blob. Otherwise the bead just stops, soft and blunt.
 * String: per nozzle lift-off, a hair-thin thread starting at the bead end and lying in a loose curve.
 *
 * Pure and DOM-free.
 */
import type { GlueField } from './field';
import { hash1 } from './noise';
import type { BeadHand } from './strokeHand';
import type { HotLobe, HotTail } from './hotGlue';
import { taskSkill } from '../model/skillTasks';
import { threadAlong } from './strings/thread';

/** How much a thread bends (rad / mm), as those of the pieces (hotStringMap.ts STRING_CURL): a poor hand's more. */
const lerpCurl = (skill: number): number => 0.16 - 0.12 * Math.min(1, Math.max(0, skill));

export type EndKind = 'plain' | 'stub' | 'peak' | 'curl' | 'blob';

/** What the task model says about this hand's hot glue. */
export interface HotHand {
  /** Height variation of the ridge along the bead (CV). */
  ridgeCv: number;
  /** How far the crest wanders off the middle, as a share of the bead width. */
  wander: number;
  /** How far the starting dab is from round. */
  lopsided: number;
  /** Chance of a worked end, and its size (mm). */
  messy: number;
  endMm: number;
  /** Chance of a string left on the card at a lift-off, and its longest length (mm). */
  string: number;
  stringMm: number;
}

export function hotHand(skill: number): HotHand {
  const k = taskSkill(skill, 'glue.hot');
  return {
    ridgeCv: k.measures.ridgeHeightCv.value,
    wander: k.measures.ridgeWanderFrac.value,
    lopsided: k.measures.startLopsidedFrac.value,
    messy: k.faults.messyEnd.rate,
    endMm: k.faults.messyEnd.sizeHi,
    string: k.faults.string.visibleRate,
    stringMm: k.faults.string.sizeHi,
  };
}

/** How much too much hot glue this hand lays, against the Weekend crafter's (1); 0 = just enough (God-like). */
export function hotOverdose(skill: number): number {
  const amount = (s: number) => Math.max(1, taskSkill(s, 'glue.hot').measures.amountFactor.value);
  return Math.min(1.6, (amount(skill) - 1) / (amount(0.5) - 1));
}

/** The ending of the bead with this seed. */
export function endKind(hand: BeadHand, seed: number): EndKind {
  if (hash1(101, seed) >= hotHand(hand.skill).messy) return 'plain';
  const u = hash1(103, seed + 17);
  // (wiping the nozzle off sideways is the better hand's cure for strings: more curled tails)
  const curl = 0.22 + 0.25 * hand.skill;
  return u < curl ? 'curl' : u < curl + 0.3 ? 'peak' : u < curl + 0.54 ? 'stub' : 'blob';
}

/** Narrowest the bead itself gets at its end (fraction of its width), before the ending's own shape. */
export const endWidth: Record<EndKind, number> = { plain: 0.72, stub: 0.92, peak: 0.6, curl: 0.6, blob: 0.55 };

/** Unit direction of the bead at its start (from = 0) or its end (from = 1), in the direction of travel. */
function heading(pts: readonly (readonly [number, number])[], from: 0 | 1): [number, number] {
  const n = pts.length, k = Math.min(n - 1, 4);
  const a = from ? pts[n - 1 - k] : pts[0], b = from ? pts[n - 1] : pts[k];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

export interface EndShapes {
  lobes: HotLobe[];
  tails: HotTail[];
}

/** The extra glue of both ends, plus the lift-off's string (pushed to the field's stamps). */
export function beadEnds(f: GlueField, pts: readonly (readonly [number, number])[], halfW: number, total: number, Tm: number, hand: BeadHand, seed: number, threads = false): EndShapes {
  const lobes: HotLobe[] = [];
  const tails: HotTail[] = [];
  const r01 = (i: number) => hash1(i, seed);
  const H = hotHand(hand.skill);
  // 0 = a round dab (God-like), 1 = the Weekend crafter's lean
  const k = H.lopsided / 0.3;

  // ---- the start: one dab, a bit too wide, leaning the way the gun set off
  const [sx, sy] = pts[0];
  const [hx, hy] = heading(pts, 0);
  // (most are mild; a clumsy hand now and then lets a real blob pool)
  const pooled = r01(102) < 0.35 * Math.max(0, H.lopsided - 0.25) / 0.25 ? 0.45 : 0;
  const fat = 1.02 + (0.06 + 0.2 * r01(105)) * Math.min(1.4, k) + pooled;
  const along = (0.45 + 0.6 * r01(103)) * Math.min(1.4, k);
  const across = (r01(104) - 0.5) * 0.45 * k;
  lobes.push({
    x: sx + (hx * along - hy * across) * halfW,
    y: sy + (hy * along + hx * across) * halfW,
    a: halfW * fat * (1.2 + 0.6 * r01(106) * k),
    b: halfW * fat,
    ang: Math.atan2(hy, hx) + (r01(107) - 0.5) * 0.7 * k,
    T: Tm,
  });

  // ---- the end
  if (total < halfW * 3) return { lobes, tails };
  const kind = endKind(hand, seed);
  const [ex, ey] = pts[pts.length - 1];
  const [dx, dy] = heading(pts, 1);
  const es = r01(112) < 0.5 ? -1 : 1;
  const base = Math.atan2(dy, dx);
  const w = halfW * endWidth[kind];
  // how far this ending reaches, against the Weekend crafter's
  const z = Math.max(0.65, Math.min(1.8, H.endMm / 2.7));
  // (where the string leaves the bead: the last thing the nozzle touched)
  let tip: [number, number, number] = [ex + dx * w * 0.6, ey + dy * w * 0.6, base];
  if (kind === 'stub') {
    const a = base + es * (0.4 + r01(113)) * Math.min(1.3, k);
    const cx = ex + Math.cos(a) * halfW * 0.4 * z, cy = ey + Math.sin(a) * halfW * 0.4 * z;
    lobes.push({ x: cx, y: cy, a: halfW * (0.9 + 0.35 * r01(114)) * Math.sqrt(z), b: halfW * (0.7 + 0.25 * r01(115)), ang: a + 1.1, T: Tm * (0.85 + 0.35 * r01(116)) });
    tip = [cx, cy, a];
  } else if (kind === 'peak') {
    // a short cone drawn up after the nozzle, leaning over
    const a = base + es * (0.2 + 0.9 * r01(113));
    const len = halfW * (1 + 0.7 * r01(114)) * z;
    tip = [ex + Math.cos(a) * len, ey + Math.sin(a) * len, a];
    tails.push({ x0: ex, y0: ey, x1: tip[0], y1: tip[1], r0: halfW * 0.62, r1: 0.16, T: Tm * 1.15 });
  } else if (kind === 'curl') {
    let x = ex, y = ey, a = base, rad = Math.max(0.3, halfW * 0.5);
    const step = halfW * (0.2 + 0.14 * r01(113)) * z;
    for (let i = 0; i < 15; i++) {
      a += es * (0.08 + 0.022 * i);
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step, nr = Math.max(0.16, rad * 0.91);
      tails.push({ x0: x, y0: y, x1: nx, y1: ny, r0: rad, r1: nr, T: Tm * 0.5 * (1 - i * 0.04) });
      x = nx;
      y = ny;
      rad = nr;
    }
    tip = [x, y, a];
  } else if (kind === 'blob') {
    const a = base + es * (0.2 + 0.7 * r01(113));
    const d = halfW * (1.2 + 0.5 * r01(114)) * z;
    const cx = ex + Math.cos(a) * d, cy = ey + Math.sin(a) * d;
    tails.push({ x0: ex, y0: ey, x1: cx, y1: cy, r0: w, r1: halfW * 0.34, T: Tm * 0.55 });
    lobes.push({ x: cx, y: cy, a: halfW * (0.75 + 0.3 * r01(115)) * Math.sqrt(z), b: halfW * 0.68, ang: a + r01(116) - 0.5, T: Tm * 0.85 });
    tip = [cx, cy, a];
  }
  if (r01(117) < H.string && H.stringMm > 0) {
    // drawn out of the tip, then it falls in a loose curve
    const path: [number, number][] = [[tip[0], tip[1]]];
    let a = tip[2], curv = es * 0.02;
    const n = Math.round((H.stringMm * (0.3 + 0.7 * r01(118))) / 0.5);
    for (let i = 0; i < n; i++) {
      curv = curv * 0.95 + (hash1(200 + i, seed) - 0.5) * 0.07;
      a += curv;
      const [px, py] = path[path.length - 1];
      const nx = px + Math.cos(a) * 0.5, ny = py + Math.sin(a) * 0.5;
      // (turn back before it leaves the map)
      if (nx < 1 || ny < 1 || nx > f.widthMm - 1 || ny > f.heightMm - 1) a += Math.PI * 0.6;
      else path.push([nx, ny]);
    }
    // (GlueLayer.laid.thread: along the same line, as the melt draws out)
    const t = threads ? threadAlong(path, Math.floor(r01(131) * 4294967296), lerpCurl(hand.skill)) : null;
    if (t) f.stamps.push({ kind: 'hotstring', pts: t.pts, widthMm: 0.1 + 0.08 * r01(119), thread: { r: t.r, bent: t.bent, firm: t.firm, rise: t.rise } });
    else f.stamps.push({ kind: 'hotstring', pts: path, widthMm: 0.1 + 0.08 * r01(119) });
  }
  return { lobes, tails };
}

/** The shallow dimple the nozzle left in some start dabs. Call after the bead is in the field. */
export function nozzleDimple(f: GlueField, pts: readonly (readonly [number, number])[], halfW: number, hand: BeadHand, seed: number): void {
  if (hash1(122, seed) > 0.4) return;
  const [hx, hy] = heading(pts, 0);
  const x0 = pts[0][0] + hx * halfW * 0.15 + (hash1(120, seed) - 0.5) * halfW * 0.5;
  const y0 = pts[0][1] + hy * halfW * 0.15 + (hash1(121, seed) - 0.5) * halfW * 0.5;
  const R = Math.max(0.5, halfW * 0.55);
  const depth = 0.05 + 0.08 * Math.min(1, hotHand(hand.skill).lopsided / 0.3);
  f.box(x0 - R * 2, y0 - R * 2, x0 + R * 2, y0 + R * 2, (k, x, y) => {
    const r2 = ((x - x0) ** 2 + (y - y0) ** 2) / (R * R);
    f.height[k] *= 1 - depth * Math.exp(-r2 * 1.6);
  });
}
