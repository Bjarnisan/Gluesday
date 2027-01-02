/**
 * Cord and wool in 3D paper as what they are: plies twisted round each other, round underneath too, with shade in under their sides (CraftLayer.roundV).
 * A photo makes the same strand with every strand of its plies and thousands of hairs (raytrace/shape/yarn.ts). Here it has the very same line, twist, plies
 * and loose ends (twistOf), but round plies of few faces, a picture of fibres on them (render/strandLook.ts), and a few hairs or, on wool, bands and wisps of down: it is drawn many times a second.
 * Each ply is closed, by one broad face where it lies against the others. In the world: mm, y up.
 */
import { isPipe } from '../../craftbox/model';
import { strandOf, type StrandOf } from '../../craftbox/strandOf';
import { add, cross, unit, type V3 } from '../../craftbox/pompom';
import { closed, makeOf, pressedAt, twistOf, type Twist } from '../../raytrace/shape/yarn';
import { mulberry32 } from '../../util/random';
import type { RenderInput, RenderLayer } from '../../render/contracts';
import type { Solid3D } from './types';

/**
 * No strand has more faces than this, its hairs included: with three of them a card stays below 30,000. One that is longer than LONG_MM has more by its
 * length, up to a third: its rings may be a little further apart than on a short one, but not further than its plies turn.
 */
export const MOST_FACES = 9800;
const LONG_MM = 110;
export const mostFaces = (mm: number): number => MOST_FACES * Math.min(1.33, Math.max(1, mm / LONG_MM));
/**
 * Faces round a ply, all of them on its outer side (this far to either side of straight out, radians): inwards it lies against the others. A strand shorter than
 * SHORT_MM has faces to spare, and more of them round each ply.
 */
const SIDES = { cord: [8, 12], wool: [8, 11] } as const, ROUND = { cord: 1.85, wool: 2.1 } as const, SHORT_MM = 48;
/** The rings along it are no closer than this, mm, and, while there are faces enough, no further apart (share of its thickness). */
const CLOSE_MM = 0.2, APART = { cord: 0.09, wool: 0.13 } as const;
/** A strand of wool with full ends (YarnLook.tuft; absent: one of 1.1.0, which stays as it was) makes do with so many fewer. */
const TUFT_LESS = 60;
/**
 * Hairs on a mm of it and at each end of a ply; into how many parts they bend, and half their width, mm. Of cord they are single ones, wider than a real one, or none
 * would be seen. Of wool each is a wisp: a small card on which render/strandLook.ts leaves a handful of fine curled fibres standing.
 */
const HAIRS = { wool: { mm: 1.6, end: 30, parts: 2, wide: 0.24, long: [0.9, 2.4] }, cord: { mm: 0.4, end: 11, parts: 3, wide: 0.018, long: [0.5, 1.7] } } as const, MOST_HAIRS = { wool: 200, cord: 260 } as const, MOST_ENDS = { wool: 240, cord: 80 } as const, TUFT = { end: 36, most: 288 } as const;
/**
 * The down of wool: bands along each ply, at these angles to straight out (radians) and about so far off it (share of half the strand), on which render/strandLook.ts
 * leaves short fine fibres that lie along the strand, in some places more and longer ones than in others. From the front one looks at their edge; at the rim they are
 * its soft outline. A fringe of the same hangs from its lower flanks, where its plies meet the card: from and to so far out from its middle, and below it.
 */
const DOWN = { at: [-0.7, 0, 0.7], high: 0.4, mm: 0.8, share: 0.24, fringe: [[0.7, 0.5], [1.02, 0.86]] } as const;
/** That of 1.1.0: even bands that stand straight up. */
const DOWN_FIRST = { at: [-1, -0.35, 0.35, 1], high: 0.42, mm: 0.9, share: 0.26 } as const;
/** So much of a ply the picture of fibres covers, mm (raytrace/shape/yarn.ts FIBRES_MM). */
const FIBRES_MM = 12;

const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface StrandPart {
  part: 'body' | 'hairs';
  soft: boolean;
  /** Cotton string: matt, with specks (raytrace/shape/yarn.ts cordFibres). */
  cotton: boolean;
  /** Wool with full cut ends and down that lies (CraftLayer.roundV 2). */
  tuft?: true;
  /**
   * Per point: how much light comes there between the plies and over the card, about 0..1, and how far it is from a
   * cut end, 1: far. Of hairs of wool: how light they are, and the number of the wisp, in 250 parts (from 2 on: one of a tuft), or less than nothing: that of a band of down.
   */
  shade: Float32Array;
}
interface Buf { p: number[]; n: number[]; t: number[]; s: number[]; i: number[] }
const empty = (): Buf => ({ p: [], n: [], t: [], s: [], i: [] });

/** What the builder gives a site (craft.ts) for a strand that is round: nothing for any other thing, for one as it was before, and for one whose picture has more on it than a strand (paint, holes, what fire left: a photo makes that too, 3D paper shows the picture of it). */
export function roundStrand(input: RenderInput, rl: RenderLayer, on: (X: number, Y: number) => boolean, lies: (X: number, Y: number) => number): { strand?: StrandOf & { on: typeof on; lies: typeof lies } } {
  const l = rl.layer;
  if (l.kind !== 'craft' || !(isPipe(l.yarn) ? l.stemV : l.roundV) || l.spill || l.pokes || l.burn) return {};
  const strand = strandOf(input, rl);
  return strand ? { strand: { ...strand, on, lies } } : {};
}

/** `ground`: how high it is under a spot over the card as that is bent, `lies` (y down as in a photo). */
export interface StrandSite { strand: StrandOf; id: string; layerId: string; color: [number, number, number]; opacity: number; version: string; ground(x: number, y: number): number; lies(x: number, y: number): number }

export function* strandSolids(o: StrandSite): Generator<void, Solid3D[]> {
  const { look, to } = o.strand, { tuft } = look, make = makeOf(look), rnd = mulberry32(look.seed), lines = o.strand.lines().filter((l) => l.pts.length > 1), body = empty(), hairs = empty();
  yield;
  const twists: Twist[] = [];
  // (finer than a photo takes it: a ring may lie anywhere on it, and they come out evenly apart. A very long one keeps to fewer)
  const length = lines.reduce((a, l) => a + l.pts.length, 0) * 0.5, apart = length > 160 ? 0.3 : 0.15;
  for (const l of lines) { const t = twistOf(l, look, make, to, o.ground, rnd, apart); if (tuft && make.Y.plies > 2) closed(t, make.Y.mid); twists.push(t); yield; }
  const whole = twists.reduce((a, t) => a + t.long, 0), kind = HAIRS[look.soft ? 'wool' : 'cord'], { Y } = make;
  // (inside a knot nothing was cut: no tuft there, no heart, no brush; and its bends are tight, so it has its rings where they are)
  const cuts = Math.max(1, twists.reduce((a, t) => a + cutsOf(t), 0)), tied = twists.some((t) => t.wound), close = (t: Twist): number => (t.wound ? TIED.close : 1), shown = twists.reduce((a, t) => a + t.long / close(t), 0);
  const many = Math.min(MOST_HAIRS[look.soft ? 'wool' : 'cord'], Math.round(whole * kind.mm)), brush = Math.max(1, Math.min(tuft ? TUFT.end : kind.end, Math.round((tuft ? TUFT.most : MOST_ENDS[look.soft ? 'wool' : 'cord']) / (cuts * Y.plies)))), ends = cuts * Y.plies * brush, sides = tied ? TIED.sides : SIDES[look.soft ? 'wool' : 'cord'][whole < SHORT_MM ? 1 : 0], tufts = twists.filter((t) => t.long >= FREE_MM).reduce((a, t) => a + cutsOf(t) / 2, 0), most = tuft ? mostFaces(whole) * (1 - TUFT_LESS / MOST_FACES) : mostFaces(whole);
  const D = tuft ? DOWN : DOWN_FIRST, bands = 2 * D.at.length * Y.plies + (tuft ? 4 : 0), hasDown = (t: Twist): boolean => !(t.shut?.[0] && t.shut[1] && t.wound), downy = twists.reduce((a, t) => a + (hasDown(t) ? t.long : 0), 0), downMm = Math.max(D.mm, (bands * downy) / (D.share * (tied ? TIED.down : 1) * most)), down = look.soft ? bands * (downy / downMm + twists.filter(hasDown).length) : 0;
  const left = most - down - 2 * kind.parts * (many + ends) - (4 * twists.length + (look.soft ? 16 * tufts : 0)) * Y.plies * (sides + 1) - (tuft ? cuts * HEART.faces : 0);
  const far = Math.max(CLOSE_MM, APART[look.soft ? 'wool' : 'cord'] * look.sizeMm, (shown * 2 * (sides + 1) * Y.plies * (tied ? TIED.seen : 1)) / Math.max(1500, left));
  const own = mulberry32(look.seed ^ 0x51ed);
  for (const t of twists) {
    const thick = thickOf(t, make, own);
    yield* plies(body, t, o, make, far * close(t), sides, thick, own, tied);
    if (tuft) heartOn(body, t, o, make);
    if (look.soft && hasDown(t)) { (tuft ? downOn : downFirst)(hairs, t, o, downMm, thick); yield; }
    yield* strew(hairs, t, o, make, kind, Math.round((many * t.long) / Math.max(1, whole)), brush, thick, own);
  }
  // (all of it was made for a card that lies flat: now it goes along with the card as that is bent, and is the same strand on either)
  for (const b of [body, hairs]) for (let k = 0; k < b.p.length; k += 3) b.p[k + 2] += o.lies(b.p[k], -b.p[k + 1]);
  yield;
  const solid = (part: StrandPart['part'], b: Buf): Solid3D => ({
    id: `${o.id}#${part}`, layerId: o.layerId, kind: 'craft', meshVersion: o.version, color: o.color, roughness: 0.95, opacity: o.opacity, ior: 1.5,
    mesh: { position: Float32Array.from(b.p), normal: Float32Array.from(b.n), index: Uint32Array.from(b.i), uv: Float32Array.from(b.t) },
    strand: { part, soft: look.soft, cotton: !!look.cotton, ...(tuft && { tuft }), shade: Float32Array.from(b.s) },
  });
  return [solid('body', body), solid('hairs', hairs)];
}

/** How much light comes to a spot of it: little in the groove between two plies, and little right over the card. */
const lightAt = (t: Twist, i: number, v: V3, over: number): number => {
  const d = add(v, t.ax.at[i], -1), across = dot(d, t.ax.side[i]) / (t.ax.wide?.[i] ?? 1), up = dot(d, t.ax.up[i]) / (t.ax.low?.[i] ?? 1), out = Math.min(1.15, Math.hypot(across, up) / t.ax.r[i]);
  const k = Math.min(1, Math.max(0, (out - 0.5) / 0.45)), c = Math.min(1, Math.max(0, over / (0.9 * t.ax.r[i])));
  return (0.42 + 0.58 * k * k * (3 - 2 * k)) * (0.5 + 0.5 * Math.sqrt(c));
};

/** A strand that is tied in a bow (craftbox/knot.ts) is three times as long as it looks: fewer faces round each ply, its rings so much closer on the bow than on the strand, and less down.
 *  What nobody sees of it is left out (against the card, and where its plies lie against each other): that much of its plies is left. */
const TIED = { sides: 5, close: 0.72, down: 0.6, seen: 0.8 } as const;
/** How many of its two ends were cut. */
const cutsOf = (t: Twist): number => 2 - (t.shut?.[0] ? 1 : 0) - (t.shut?.[1] ? 1 : 0);

/** The rings along it, `far` mm apart: their numbers on its line. */
function ringsOf(t: Twist, far: number): number[] {
  const n = t.ax.at.length, step = Math.max(1, (far * (n - 1)) / Math.max(far, t.long)), rings: number[] = [];
  for (let i = 0; i < n - 1; i += step) rings.push(Math.round(i));
  // (the last ring at its very end, and none right before it)
  if (rings.length > 1 && n - 1 - rings[rings.length - 1] < 0.5 * step) rings.pop();
  rings.push(n - 1);
  return rings;
}
/** ... and a few more where a tuft of wool runs out, or it would be a cone. */
const TUFT_RINGS = [0.25, 0.6, 1.1, 1.8], FREE_MM = 25; // (the short lines are bows)
function withEnds(rings: number[], t: Twist): number[] {
  const n = t.ax.at.length, per = (n - 1) / Math.max(0.1, t.long), all = new Set(rings);
  if (t.long < FREE_MM) return rings;
  for (const mm of TUFT_RINGS) if (2.2 * mm < t.long) { if (!t.shut?.[0]) all.add(Math.round(mm * per)); if (!t.shut?.[1]) all.add(n - 1 - Math.round(mm * per)); }
  return [...all].sort((a, b) => a - b);
}

/** Half the thickness of ply q at ring i. Cord is cut square; loose wool gets thinner, and its look lets it run out in streaks (render/strandLook.ts). */
function thickOf({ ax, big, coming, long }: Twist, { Y, cord }: ReturnType<typeof makeOf>, rnd: () => number): (q: number, i: number) => number {
  const n = ax.at.length, fat = Array.from({ length: Y.plies }, () => (cord ? 1 + 0.3 * (rnd() - 0.5) : 1)), tuft = Array.from({ length: 2 * Y.plies }, () => 0.8 + 0.8 * rnd());
  return (q, i) => {
    const s = ax.s[i], end = coming(s), last = i === 0 || i === n - 1, whole = Y.ply * ax.r[i] * fat[q] * big(q, s);
    if (cord || Y.plies < 4) return whole * (1 - (cord ? 0.4 : 0.25) * end) * (last ? (cord ? 0.6 : 0.8) : 1);
    const k = Math.min(1, Math.min(s, long - s) / (ax.r[i] * tuft[2 * q + (s < long / 2 ? 0 : 1)]));
    return whole * (0.34 + 0.66 * k * (2 - k));
  };
}

function* plies(b: Buf, t: Twist, o: StrandSite, { Y }: ReturnType<typeof makeOf>, far: number, sides: number, thick: (q: number, i: number) => number, rnd: () => number, tied = false): Generator<void, void> {
  const { ax, mids, coming } = t, n = ax.at.length, { soft } = o.strand.look, rings = soft ? withEnds(ringsOf(t, far), t) : ringsOf(t, far), M = sides + 1;
  for (let q = 0; q < Y.plies; q++) {
    const mid = mids[q], first = b.p.length / 3, tone = toneOf(t.long, soft, rnd);
    let turned = 0;
    const under: boolean[] = [];
    for (const [r, i] of rings.entries()) {
      if (r % 40 === 39) yield;
      const along = unit(add(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)], -1)), away = add(mid[i], ax.at[i], -1), e1 = unit(add(away, along, -dot(away, along))), e2 = cross(along, e1), s = ax.s[i], round = ROUND[soft ? 'wool' : 'cord'], half = Math.min(Math.PI, round + (Math.PI - round) * 12 * coming(s)), wide = thick(q, i), i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const open = o.strand.look.tuft && Y.plies > 2 ? Math.max(0, 1 - Math.min(s, t.long - s) / (OPEN.far * ax.r[i])) : 0;
      // (where it runs to a point its sides look along it too)
      const slope = soft ? Math.max(-2, Math.min(2, (thick(q, i1) - thick(q, i0)) / Math.max(1e-3, ax.s[i1] - ax.s[i0]))) : 0;
      // (its fibres turn against the plies: on the outside they run along the strand)
      if (r) turned += (dot(ax.long[i], e2) / Math.max(0.3, dot(ax.long[i], along)) / (Y.ply * ax.r[i])) * Math.hypot(...add(mid[i], mid[rings[r - 1]], -1));
      for (let k = 0; k < M; k++) {
        const a = half * ((2 * k) / sides - 1), out = add(mul(e1, Math.cos(a)), e2, Math.sin(a)), v = pressedAt(ax, i, add(mid[i], out, wide)), low = o.ground(v[0], v[1]) + 0.005, z = Math.max(low, v[2]), deep = lightAt(t, i, v, z - low), light = open ? deep + open * Math.max(0, OPEN.light - deep) : deep;
        // (loose wool has no hard sides: its light goes half by the whole strand)
        const face = soft ? unit(add(out, unit(add(v, ax.at[i], -1)), 0.7 * Math.max(0, Math.cos(a)))) : out;
        const leans = unit(add(face, along, -slope));
        if (tied) under.push(z - low < ax.r[i] && out[2] < -0.35);
        b.p.push(v[0], -v[1], z); b.n.push(leans[0], -leans[1], leans[2]); b.t.push((a - turned) / Math.PI, s / FIBRES_MM + 0.37 * q); b.s.push(light * tone(s, a), Math.min(1, 0.3 + Math.min(s, t.long - s) / ((o.strand.look.tuft ? 0.8 : 0.5) * ax.r[i])));
      }
      if (!r) continue;
      // (k = sides: the broad one, back to the first corner)
      for (let k = 0; k < M; k++) {
        const c = first + r * M + k, d = first + r * M + ((k + 1) % M), u = c - M, w = d - M;
        if (tied && ((k === sides && Math.min(s, t.long - s) > 3 * ax.r[i]) || [c, d, u, w].every((v) => under[v - first]))) continue;
        b.i.push(u, d, w, u, c, d);
      }
    }
    // where it was cut: round, and a little darker
    for (const [r, back] of [[0, -1], [rings.length - 1, 1]] as const) {
      const i = rings[r], face = mul(ax.long[i], back), c = b.p.length / 3, v = pressedAt(ax, i, add(mid[i], face, 0.25 * ax.r[i]));
      b.p.push(v[0], -v[1], Math.max(o.ground(v[0], v[1]) + 0.005, v[2])); b.n.push(face[0], -face[1], face[2]); b.t.push(0.5, 0.5); b.s.push(soft ? 0.85 : 0.7, 0.15);
      for (let k = 0; k < sides; k++) { const a = first + r * M + k; if (back > 0) b.i.push(c, a + 1, a); else b.i.push(c, a, a + 1); }
    }
    yield;
  }
}

/** Dye and light are never even in wool: a ply is a little lighter or darker than the next, and than itself some mm further on or round its side. */
function toneOf(long: number, soft: boolean, rnd: () => number): (s: number, a: number) => number {
  if (!soft) return () => 1;
  const own = 1 + 0.2 * (rnd() - 0.5), [far, near] = [5.5, 1.9].map((mm) => slowly(long, mm, rnd));
  return (s, a) => own + 0.15 * far(s) + 0.11 * near(s) * Math.cos(a) + 0.05 * Math.sin(1.7 * a + 2 * far(s));
}

/** A cut end is no hollow: its plies come apart there, and light comes in between them and through their loose fibres. So light at the very end, no longer so from this far on (share of half the strand), and the heart where it starts. */
const OPEN = { light: 0.95, far: 1.8, heart: 0.7 } as const;

/** Between the plies of a cut end, where one looks in, is wool as well: a soft heart that comes to a point there. */
const HEART = { sides: 7, from: 2, rings: [0.5, 0.62, 0.6, 0.42, 0.12], faces: 66 } as const;
function heartOn(b: Buf, t: Twist, o: StrandSite, { Y }: ReturnType<typeof makeOf>): void {
  const { ax } = t, n = ax.at.length, per = (n - 1) / Math.max(0.1, t.long), last = HEART.rings.length - 1;
  if (Y.plies < 3 || t.long < 5 * ax.r[0]) return;
  for (const [end, back] of [[0, 1], [n - 1, -1]] as const) {
    if (t.shut?.[end ? 1 : 0]) continue;
    const first = b.p.length / 3, far = HEART.from * ax.r[end];
    for (let k = 0; k <= last; k++) {
      // (the last ring a little beyond its plies)
      const out = (k * far) / (last - 0.5), i = Math.min(n - 1, Math.max(0, end + back * Math.round(Math.max(0, far - out) * per))), at = add(ax.at[i], ax.long[i], -back * Math.max(0, out - far));
      for (let q = 0; q < HEART.sides; q++) {
        const a = (q * 2 * Math.PI) / HEART.sides, d = add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a)), v = pressedAt(ax, i, add(at, d, HEART.rings[k] * ax.r[i])), face = unit(add(d, ax.long[i], (-back * k) / last));
        b.p.push(v[0], -v[1], Math.max(o.ground(v[0], v[1]) + 0.005, v[2])); b.n.push(face[0], -face[1], face[2]); b.t.push((3 * q) / HEART.sides, ax.s[i] / FIBRES_MM + 0.05 * k); b.s.push(OPEN.heart + (OPEN.light - OPEN.heart) * (k / last), k === last ? 0.25 : 1);
        if (k) { const c = first + k * HEART.sides + q, e = first + k * HEART.sides + ((q + 1) % HEART.sides), u = c - HEART.sides, w = e - HEART.sides; if (back > 0) b.i.push(u, w, e, u, e, c); else b.i.push(u, e, w, u, c, e); }
      }
    }
    // (a closed body, also where it starts)
    for (const [ring, out] of [[0, -back], [last, back]] as const) { const f = first + ring * HEART.sides; for (let q = 1; q < HEART.sides - 1; q++) if (out > 0) b.i.push(f, f + q, f + q + 1); else b.i.push(f, f + q + 1, f + q); }
  }
}

/** Slowly changing, -1..1, along `long` mm. */
function slowly(long: number, mm: number, rnd: () => number): (s: number) => number {
  const v = Array.from({ length: Math.ceil(long / mm) + 3 }, () => 2 * rnd() - 1);
  return (s) => { const f = Math.max(0, s) / mm, i = Math.min(v.length - 2, Math.floor(f)), t = f - i, u = t * t * (3 - 2 * t); return v[i] * (1 - u) + v[i + 1] * u; };
}

/** The down of wool made with 1.1.0: DOWN_FIRST. */
function downFirst(b: Buf, t: Twist, o: StrandSite, mm: number, thick: (q: number, i: number) => number): void {
  const { ax, mids } = t, n = ax.at.length, rings = ringsOf(t, mm);
  for (const [q, mid] of mids.entries()) for (const [e, a] of DOWN_FIRST.at.entries()) {
    const number = -(1 + q * DOWN_FIRST.at.length + e);
    let open = false;
    for (const i of rings) {
      // (under paper it is pressed flat and not seen)
      if (o.strand.under?.(ax.at[i][0], ax.at[i][1])) { open = false; continue; }
      const along = unit(add(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)], -1)), away = add(mid[i], ax.at[i], -1), e1 = unit(add(away, along, -dot(away, along))), out = add(mul(e1, Math.cos(a)), cross(along, e1), Math.sin(a)), R = thick(q, i), high = DOWN_FIRST.high * ax.r[i] * Math.min(1, 0.25 + (0.5 * Math.min(ax.s[i], t.long - ax.s[i])) / ax.r[i]), first = b.p.length / 3, lit = unit(add(out, [0, 0, 0.7]));
      for (const v of [0, 1]) {
        const at = pressedAt(ax, i, add(mid[i], out, 0.94 * R + v * high));
        b.p.push(at[0], -at[1], Math.max(at[2], o.ground(at[0], at[1]) + 0.01 + 0.02 * v)); b.n.push(lit[0], -lit[1], lit[2]); b.t.push(ax.s[i], v); b.s.push(0.72 + 0.28 * v, number);
      }
      if (open) b.i.push(first - 2, first, first + 1, first - 2, first + 1, first - 1);
      open = true;
    }
  }
}

/** The down along its plies, and the fringe where it lies: DOWN. */
function downOn(b: Buf, t: Twist, o: StrandSite, mm: number, thick: (q: number, i: number) => number): void {
  const { ax, mids } = t, n = ax.at.length, rings = ringsOf(t, mm), rnd = mulberry32(o.strand.look.seed ^ 0x2d0b), flat = rings.map((i) => !!o.strand.under?.(ax.at[i][0], ax.at[i][1]));
  const near = (i: number): number => Math.min(1, 0.25 + (0.5 * Math.min(ax.s[i], t.long - ax.s[i])) / ax.r[i]);
  /** A band: for a ring, where it starts, where it ends, and how it is lit. */
  const band = (number: number, at: (i: number) => [V3, V3, V3]): void => {
    let open = false;
    for (const [k, i] of rings.entries()) {
      // (under paper it is pressed flat and not seen)
      if (flat[k]) { open = false; continue; }
      const [root, tip, out] = at(i), first = b.p.length / 3, lit = unit(add(out, [0, 0, 0.7]));
      for (const [v, p] of [root, tip].entries()) { b.p.push(p[0], -p[1], Math.max(p[2], o.ground(p[0], p[1]) + 0.01 + 0.02 * v)); b.n.push(lit[0], -lit[1], lit[2]); b.t.push(ax.s[i], v); b.s.push(0.72 + 0.28 * v, -number); }
      if (open) b.i.push(first - 2, first, first + 1, first - 2, first + 1, first - 1);
      open = true;
    }
  };
  for (const [q, mid] of mids.entries()) for (const [e, a] of DOWN.at.entries()) {
    const high = slowly(t.long, 4.5, rnd), leans = slowly(t.long, 3, rnd);
    band(1 + q * DOWN.at.length + e, (i) => {
      const along = unit(add(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)], -1)), away = add(mid[i], ax.at[i], -1), e1 = unit(add(away, along, -dot(away, along))), e2 = cross(along, e1), to = (v: number): V3 => add(mul(e1, Math.cos(v)), e2, Math.sin(v)), out = to(a), root = add(mid[i], out, 0.94 * thick(q, i));
      // (it leans to a side as well, one way here and the other there)
      return [pressedAt(ax, i, root), pressedAt(ax, i, add(root, to(a + 0.9 * leans(ax.s[i])), DOWN.high * ax.r[i] * near(i) * (1 + 0.5 * high(ax.s[i])))), out];
    });
  }
  for (const side of [-1, 1]) {
    const far = slowly(t.long, 3.5, rnd);
    band(90 + side, (i) => {
      const out = mul(ax.side[i], side), put = ([w, z]: readonly [number, number] | readonly number[], more = 0): V3 => pressedAt(ax, i, add(add(ax.at[i], out, (w + more) * ax.r[i]), ax.up[i], -z * ax.r[i]));
      return [put(DOWN.fringe[0]), put(DOWN.fringe[1], 0.16 * far(ax.s[i]) - 0.3 * (1 - near(i))), unit(add(out, [0, 0, 1]))];
    });
  }
}

/** The hairs: thin strips that start in it, come off it and turn back; at its cut ends the brush of what came undone. */
function* strew(b: Buf, t: Twist, o: StrandSite, { Y, cord }: ReturnType<typeof makeOf>, kind: (typeof HAIRS)['wool' | 'cord'], many: number, brush: number, thick: (q: number, i: number) => number, rnd: () => number): Generator<void, void> {
  const { ax, mids } = t, n = ax.at.length, full = !!o.strand.look.tuft;
  const hair = (i: number, from: V3, way0: V3, up: V3, long: number, off: number): void => {
    let at = from, way = way0;
    // (light shines through a single fibre: one on the far side is as light as one on top)
    const lit = unit(add(up, [0, 0, 1.3]));
    const first = b.p.length / 3, faces = b.i.length;
    let flat = false;
    const bow: V3 = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], step = long / kind.parts;
    for (let k = 0; k <= kind.parts; k++) {
      // (its flat side up, whichever way it runs)
      const side = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), w = kind.wide * (1 - 0.7 * (k / kind.parts)), z = Math.max(at[2], o.ground(at[0], at[1]) + 0.03), fade = 0.75 + 0.25 * (k / kind.parts);
      for (const e of [-w, w]) { b.p.push(at[0] + e * side[0], -(at[1] + e * side[1]), z + e * side[2]); b.n.push(lit[0], -lit[1], lit[2]); b.t.push(0.5, 0.5); b.s.push(fade, 1); }
      if (o.strand.under?.(at[0], at[1])) flat = true;
      if (k) { const c = first + 2 * k; b.i.push(c - 2, c - 1, c + 1, c - 2, c + 1, c); }
      way = unit(add(add(way, bow, 0.8), up, k ? -0.35 * off : 0.4 * off));
      at = add(at, way, step);
    }
    // (under paper glued on over it a hair was pressed flat with it, and is not seen)
    if (flat) { for (const q of [b.p, b.n]) q.length = 3 * first; for (const q of [b.t, b.s]) q.length = 2 * first; b.i.length = faces; }
  };
  // (a wisp, turned so far about itself)
  const wisp = (i: number, from: V3, way0: V3, up: V3, long: number, turn: number, wide: number, tuft = false): void => {
    const lit = unit(add(up, [0, 0, 1])), first = b.p.length / 3, seed = rnd(), bow: V3 = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], step = long / kind.parts;
    let at = from, way = way0, flat = false;
    const put: [V3, V3][] = [];
    for (let k = 0; k <= kind.parts; k++) {
      const u = unit(cross(way, up)), w = cross(u, way);
      put.push([at, add(mul(u, Math.cos(turn)), w, Math.sin(turn))]);
      if (o.strand.under?.(at[0], at[1])) flat = true;
      way = unit(add(way, bow, 1.1)); at = add(at, way, step);
    }
    if (flat) return;
    put.forEach(([c, side], k) => {
      for (const e of [-1, 1]) {
        const x = c[0] + e * wide * side[0], y = c[1] + e * wide * side[1];
        b.p.push(x, -y, Math.max(c[2] + e * wide * side[2], o.ground(x, y) + 0.02)); b.n.push(lit[0], -lit[1], lit[2]); b.t.push(0.5 + 0.5 * e, k / kind.parts); b.s.push(0.8 + 0.3 * seed, Math.round(250 * seed) / 250 + (tuft ? 2 : 0));
      }
      if (k) { const q = first + 2 * k; b.i.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); }
    });
  };
  const long = (): number => kind.long[0] + (kind.long[1] - kind.long[0]) * rnd() ** 2;
  for (let k = 0; k < many; k++) {
    if (k % 60 === 59) yield;
    const i = Math.min(n - 1, Math.floor(rnd() * n)), a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a)));
    if (cord) { hair(i, pressedAt(ax, i, add(ax.at[i], up, 0.88 * ax.r[i])), unit(add(add(mul(ax.long[i], rnd() < 0.5 ? -1 : 1), up, 0.4 * rnd()), cross(ax.long[i], up), rnd() - 0.5)), up, long(), 0.4 + 0.8 * rnd()); continue; }
    // (of wool: on a ply, most of them along it)
    const q = Math.floor(rnd() * mids.length), mid = mids[q], along = unit(add(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)], -1)), away = unit(add(mid[i], ax.at[i], -1)), aside = cross(along, away), b2 = 1.9 * (rnd() - 0.5), out = unit(add(mul(away, Math.cos(b2)), aside, Math.sin(b2)));
    wisp(i, pressedAt(ax, i, add(mid[i], out, 0.97 * thick(q, i))), unit(add(add(mul(along, rnd() < 0.5 ? -1 : 1), out, full ? 0.12 + 0.6 * rnd() ** 2 : 0.3 + 0.9 * rnd()), cross(along, out), (full ? 0.9 : 1.2) * (rnd() - 0.5))), out, long(), Math.PI * rnd(), kind.wide * (0.8 + 0.5 * rnd()));
  }
  for (const [i, back] of [[0, -1], [n - 1, 1]] as const) if (!t.shut?.[i ? 1 : 0]) for (const mid of mids) for (let k = 0; k < brush; k++) {
    const a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a))), size = o.strand.look.sizeMm, per = (n - 1) / Math.max(0.1, t.long), back_ = Math.floor(full ? 0.5 * size * rnd() ** 2 * per : (cord ? 1.2 : 0.55 * size) * rnd() * per), j = Math.min(n - 1, Math.max(0, i - back * back_));
    if (cord) hair(j, add(mid[j], up, 0.7 * Y.ply * ax.r[i] * Math.sqrt(rnd())), unit(add(mul(ax.long[i], back), up, 0.55 * rnd())), up, 0.4 * size * (0.9 + 1.4 * rnd()), 0.3 * rnd());
    else if (!full) wisp(j, add(mid[j], up, 0.9 * thick(mids.indexOf(mid), j) * Math.sqrt(rnd())), unit(add(mul(ax.long[i], back), up, 0.7 * rnd())), up, size * (0.28 + 0.34 * rnd()), Math.PI * rnd(), 1.3 * kind.wide);
    // (wool fans out a little: its tuft is as broad as the strand was, full to the middle, and runs to nothing)
    else {
      const heart = k % 4 === 0, from = heart ? add(ax.at[j], up, 0.5 * ax.r[i] * Math.sqrt(rnd())) : add(mid[j], up, 0.9 * thick(mids.indexOf(mid), j) * Math.sqrt(rnd()));
      wisp(j, from, unit(add(mul(ax.long[i], back), up, (heart ? 0.3 : 0.85) * rnd())), up, size * (0.22 + 0.34 * rnd()), Math.PI * rnd(), 1.3 * kind.wide, true);
    }
  }
  yield;
}
