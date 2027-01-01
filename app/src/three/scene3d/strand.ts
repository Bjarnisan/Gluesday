/**
 * Cord and wool in 3D paper as what they are: plies twisted round each other, round underneath too, with shade in under their sides (CraftLayer.roundV).
 * A photo makes the same strand with every strand of its plies and thousands of hairs (raytrace/shape/yarn.ts). Here it has the very same line, twist, plies
 * and loose ends (twistOf), but round plies of few faces, a picture of fibres on them (render/strandLook.ts) and a few hairs: it is drawn many times a second.
 * Each ply is closed, by one broad face where it lies against the others. In the world: mm, y up.
 */
import { isPipe } from '../../craftbox/model';
import { strandOf, type StrandOf } from '../../craftbox/strandOf';
import { add, cross, unit, type V3 } from '../../craftbox/pompom';
import { makeOf, pressedAt, twistOf, type Twist } from '../../raytrace/shape/yarn';
import { mulberry32 } from '../../util/random';
import type { RenderInput, RenderLayer } from '../../render/contracts';
import type { Solid3D } from './types';

/**
 * No strand has more faces than this, its hairs included: with three of them a card stays below 20,000. One that is longer than LONG_MM has more by its length, up
 * to twice as many: else its rings were further apart than its plies turn.
 */
export const MOST_FACES = 6500;
const LONG_MM = 110;
export const mostFaces = (mm: number): number => MOST_FACES * Math.min(2, Math.max(1, mm / LONG_MM));
/** Faces round a ply, all of them on its outer side (this far to either side of straight out, radians): inwards it lies against the others; the rings along it are no closer than this and, while there are faces enough, no further apart (share of its thickness). */
const SIDES = 8, FACES = SIDES + 1, ROUND = 2.15, CLOSE_MM = 0.35, APART = 0.3;
/** Hairs on a mm of it and at each end of a ply; into how many parts they bend, and half their width, mm: wider than a real one, or none would be seen. */
const HAIRS = { wool: { mm: 2.2, end: 9, parts: 3, wide: 0.026, long: [0.8, 2.6] }, cord: { mm: 0.4, end: 11, parts: 3, wide: 0.018, long: [0.5, 1.7] } } as const, MOST_HAIRS = 260, MOST_ENDS = 80;
/** So much of a ply the picture of fibres covers, mm (raytrace/shape/yarn.ts FIBRES_MM). */
const FIBRES_MM = 12;

/** The haze of wool: how far out it goes, in half thicknesses of the strand, and its faces: round it, mm along it, and at most. */
const HAZE = { out: 1.34, sides: 11, mm: 1.5, most: 1300 };

const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface StrandPart {
  /** 'haze': the cloud of fine fibres round wool, one see-through skin over all its plies. */
  part: 'body' | 'hairs' | 'haze';
  soft: boolean;
  /** Cotton string: matt, with specks (raytrace/shape/yarn.ts cordFibres). */
  cotton: boolean;
  /** Per point: how much light comes there between the plies and over the card, 0..1, and how far out on the strand it is, 1: its rim. */
  shade: Float32Array;
}
interface Buf { p: number[]; n: number[]; t: number[]; s: number[]; i: number[] }
const empty = (): Buf => ({ p: [], n: [], t: [], s: [], i: [] });

/** `ground`: how high it is under a spot over the card as that is bent, `lies` (y down as in a photo). */
/** What the builder gives a site (craft.ts) for a strand that is round: nothing for any other thing, for one as it was before, and for one whose picture has more on it than a strand (paint, holes). */
export function roundStrand(input: RenderInput, rl: RenderLayer, on: (X: number, Y: number) => boolean, lies: (X: number, Y: number) => number): { strand?: StrandOf & { on: typeof on; lies: typeof lies } } {
  const l = rl.layer;
  if (l.kind !== 'craft' || l.roundV !== 1 || isPipe(l.yarn) || l.spill || l.pokes) return {};
  const strand = strandOf(input, rl);
  return strand ? { strand: { ...strand, on, lies } } : {};
}

export interface StrandSite { strand: StrandOf; id: string; layerId: string; color: [number, number, number]; opacity: number; version: string; ground(x: number, y: number): number; lies(x: number, y: number): number }

export function* strandSolids(o: StrandSite): Generator<void, Solid3D[]> {
  const { look, to } = o.strand, make = makeOf(look), rnd = mulberry32(look.seed), lines = o.strand.lines().filter((l) => l.pts.length > 1), body = empty(), hairs = empty();
  yield;
  const twists: Twist[] = [];
  for (const l of lines) { twists.push(twistOf(l, look, make, to, o.ground, rnd)); yield; }
  const whole = twists.reduce((a, t) => a + t.long, 0), kind = HAIRS[look.soft ? 'wool' : 'cord'], { Y } = make;
  const many = Math.min(MOST_HAIRS, Math.round(whole * kind.mm)), brush = Math.max(1, Math.min(kind.end, Math.round(MOST_ENDS / (2 * twists.length * Y.plies)))), ends = 2 * twists.length * Y.plies * brush, hazeMm = Math.max(HAZE.mm, (2 * HAZE.sides * whole) / HAZE.most), haze = look.soft ? (2 * HAZE.sides * whole) / hazeMm : 0, left = mostFaces(whole) - haze - 2 * kind.parts * (many + ends) - 2 * twists.length * Y.plies * SIDES - 2 * FACES * twists.length * Y.plies;
  const far = Math.max(CLOSE_MM, APART * look.sizeMm * (look.soft ? 0.8 : 0.6), (whole * 2 * FACES * Y.plies) / Math.max(1000, left));
  const own = mulberry32(look.seed ^ 0x51ed);
  for (const t of twists) {
    yield* plies(body, t, o, make, far, own);
    yield* strew(hairs, t, o, make, kind, Math.round((many * t.long) / Math.max(1, whole)), brush, own);
  }
  const cloud = empty();
  if (look.soft) for (const t of twists) hazeOn(cloud, t, o, hazeMm);
  // (all of it was made for a card that lies flat: now it goes along with the card as that is bent, and is the same strand on either)
  for (const b of [body, cloud, hairs]) for (let k = 0; k < b.p.length; k += 3) b.p[k + 2] += o.lies(b.p[k], -b.p[k + 1]);
  yield;
  const solid = (part: StrandPart['part'], b: Buf): Solid3D => ({
    id: `${o.id}#${part}`, layerId: o.layerId, kind: 'craft', meshVersion: o.version, color: o.color, roughness: 0.95, opacity: o.opacity, ior: 1.5,
    mesh: { position: Float32Array.from(b.p), normal: Float32Array.from(b.n), index: Uint32Array.from(b.i), uv: Float32Array.from(b.t) },
    strand: { part, soft: look.soft, cotton: !!look.cotton, shade: Float32Array.from(b.s) },
  });
  return [solid('body', body), ...(look.soft ? [solid('haze', cloud)] : []), solid('hairs', hairs)];
}

/** How much light comes to a spot of it: little in the groove between two plies, and little right over the card. */
const lightAt = (t: Twist, i: number, v: V3, over: number): [number, number] => {
  const d = add(v, t.ax.at[i], -1), across = dot(d, t.ax.side[i]) / (t.ax.wide?.[i] ?? 1), up = dot(d, t.ax.up[i]) / (t.ax.low?.[i] ?? 1), out = Math.min(1.15, Math.hypot(across, up) / t.ax.r[i]);
  const k = Math.min(1, Math.max(0, (out - 0.5) / 0.45)), c = Math.min(1, Math.max(0, over / (0.9 * t.ax.r[i])));
  return [(0.42 + 0.58 * k * k * (3 - 2 * k)) * (0.5 + 0.5 * Math.sqrt(c)), out];
};

function* plies(b: Buf, t: Twist, o: StrandSite, { Y, cord }: ReturnType<typeof makeOf>, far: number, rnd: () => number): Generator<void, void> {
  const { ax, mids, big, coming } = t, n = ax.at.length, step = Math.max(1, (far * (n - 1)) / Math.max(far, t.long)), rings: number[] = [], M = SIDES + 1;
  for (let i = 0; i < n - 1; i += step) rings.push(Math.round(i));
  // (the last ring at its very end, and none right before it)
  if (rings.length > 1 && n - 1 - rings[rings.length - 1] < 0.5 * step) rings.pop();
  rings.push(n - 1);
  for (let q = 0; q < Y.plies; q++) {
    const fat = cord ? 1 + 0.3 * (rnd() - 0.5) : 1, mid = mids[q], first = b.p.length / 3;
    let turned = 0;
    for (const [r, i] of rings.entries()) {
      if (r % 40 === 39) yield;
      const along = unit(add(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)], -1)), away = add(mid[i], ax.at[i], -1), e1 = unit(add(away, along, -dot(away, along))), e2 = cross(along, e1), s = ax.s[i], end = coming(s), half = Math.min(Math.PI, ROUND + (Math.PI - ROUND) * 12 * end);
      const thick = Y.ply * ax.r[i] * fat * big(q, s) * (1 - (cord ? 0.4 : 0.25) * end) * (i === 0 || i === n - 1 ? (cord ? 0.6 : 0.8) : 1);
      // (its fibres turn against the plies: on the outside they run along the strand)
      if (r) turned += (dot(ax.long[i], e2) / Math.max(0.3, dot(ax.long[i], along)) / (Y.ply * ax.r[i])) * Math.hypot(...add(mid[i], mid[rings[r - 1]], -1));
      for (let k = 0; k < M; k++) {
        const a = half * ((2 * k) / SIDES - 1), out = add(mul(e1, Math.cos(a)), e2, Math.sin(a)), v = pressedAt(ax, i, add(mid[i], out, thick)), low = o.ground(v[0], v[1]) + 0.005, z = Math.max(low, v[2]);
        b.p.push(v[0], -v[1], z); b.n.push(out[0], -out[1], out[2]); b.t.push((a - turned) / Math.PI, s / FIBRES_MM + 0.37 * q); b.s.push(...lightAt(t, i, v, z - low));
      }
      if (!r) continue;
      // (k = SIDES: the broad one, back to the first corner)
      for (let k = 0; k < FACES; k++) {
        const c = first + r * M + k, d = first + r * M + ((k + 1) % M), u = c - M, w = d - M;
        b.i.push(u, d, w, u, c, d);
      }
    }
    // where it was cut: round, and a little darker
    for (const [r, back] of [[0, -1], [rings.length - 1, 1]] as const) {
      const i = rings[r], face = mul(ax.long[i], back), c = b.p.length / 3, v = pressedAt(ax, i, add(mid[i], face, 0.25 * ax.r[i]));
      b.p.push(v[0], -v[1], Math.max(o.ground(v[0], v[1]) + 0.005, v[2])); b.n.push(face[0], -face[1], face[2]); b.t.push(0.5, 0.5); b.s.push(0.7, 0.8);
      for (let k = 0; k < SIDES; k++) { const a = first + r * M + k; if (back > 0) b.i.push(c, a + 1, a); else b.i.push(c, a, a + 1); }
    }
    yield;
  }
}

/** One skin round the whole strand; how much is seen of it where: render/strandLook.ts. It has run out at a cut end. */
function hazeOn(b: Buf, t: Twist, o: StrandSite, mm: number): void {
  const { ax } = t, n = ax.at.length, rings = Math.max(2, Math.ceil(t.long / mm) + 1), M = HAZE.sides + 1, first = b.p.length / 3;
  for (let r = 0; r < rings; r++) {
    const i = Math.round((r * (n - 1)) / (rings - 1)), s = ax.s[i], there = Math.min(1, Math.min(s, t.long - s) / o.strand.look.sizeMm), flat = !!o.strand.under?.(ax.at[i][0], ax.at[i][1]);
    for (let k = 0; k < M; k++) {
      const a = (k * 2 * Math.PI) / HAZE.sides, out = add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a)), v = pressedAt(ax, i, add(ax.at[i], out, HAZE.out * ax.r[i]));
      b.p.push(v[0], -v[1], Math.max(o.ground(v[0], v[1]) + 0.004, v[2])); b.n.push(out[0], -out[1], out[2]); b.t.push((k * 2) / HAZE.sides, s / FIBRES_MM); b.s.push(flat ? 0 : there, 1);
      if (r && k) { const c = first + r * M + k, d = c - M; b.i.push(d - 1, c, d, d - 1, c - 1, c); }
    }
  }
}

/** The hairs: thin strips that start in it, come off it and turn back; at its cut ends the brush of what came undone. */
function* strew(b: Buf, t: Twist, o: StrandSite, { Y, cord }: ReturnType<typeof makeOf>, kind: (typeof HAIRS)['wool' | 'cord'], many: number, brush: number, rnd: () => number): Generator<void, void> {
  const { ax, mids } = t, n = ax.at.length;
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
  const long = (): number => kind.long[0] + (kind.long[1] - kind.long[0]) * rnd() ** 2;
  for (let k = 0; k < many; k++) {
    if (k % 60 === 59) yield;
    const i = Math.min(n - 1, Math.floor(rnd() * n)), a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a)));
    hair(i, pressedAt(ax, i, add(ax.at[i], up, 0.88 * ax.r[i])), unit(add(add(mul(ax.long[i], rnd() < 0.5 ? -1 : 1), up, 0.4 * rnd()), cross(ax.long[i], up), rnd() - 0.5)), up, long(), 0.4 + 0.8 * rnd());
  }
  for (const [i, back] of [[0, -1], [n - 1, 1]] as const) for (const mid of mids) for (let k = 0; k < brush; k++) {
    const a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a))), j = Math.min(n - 1, Math.max(0, i - back * Math.floor(rnd() * 4)));
    hair(j, add(mid[j], up, 0.7 * Y.ply * ax.r[i] * Math.sqrt(rnd())), unit(add(mul(ax.long[i], back), up, 0.55 * rnd())), up, 0.4 * (o.strand.look.sizeMm) * (cord ? 0.9 + 1.4 * rnd() : 0.8 + 1.6 * rnd()), 0.3 * rnd());
  }
  yield;
}
