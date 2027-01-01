/**
 * A trace of dust on a card in a photo (RND-223): tiny bits of the card's own papers left from cutting, lint fibres and
 * small fluff, lying where such things come to lie. Small bodies of their own, so that they catch the light.
 * Photos only, and only on a card with the mark `dustedAs`; how much follows the card's "Handling marks". Every piece has
 * its own dust, from its id and its own outline, so that it takes it along when it is moved. A mark is there when its own
 * number is under the strength, so less dust is always a part of more dust: the same marks in the same places.
 * Counted on 16 photos of real handmade cards: half show none or one mark, the dirtiest fifth about five.
 */
import type { Scene3D, Sheet3D } from '../../three/scene3d/types';
import type { Project } from '../../model/types';
import { hashSeed, mulberry32 } from '../../util/random';
import { finish } from '../../util/steps';
import { hair } from '../shape/edges';
import { Soup } from '../shape/soup';
import type { RtMaterial, RtMesh } from '../scene';

/** The handling a new card starts with (the default style's 0.25) gives the trace (1); well-loved cards twice that at most; none, none. */
export function dustStrength(p: Pick<Project, 'dustedAs' | 'finish'>): number {
  return p.dustedAs ? Math.min(2, Math.max(0, p.finish.handling ?? 0) / 0.25) : 0;
}

/**
 * The number the dust of one sheet of the card goes by (`where`: its page, or a sheet that stands on it). The front of every card and all of a
 * card from before the mark was 2 go by the card's own number alone.
 */
export const dustSeed = (p: Pick<Project, 'dustedAs'>, seed: number, where: string): number => (p.dustedAs === 2 && where !== 'front' ? hashSeed(seed, 'dust', where) : seed);

/** How many marks there are at strength 1, before the card's own luck. */
const PER_MM_OF_EDGE = 0.0009, LOW_CORNER = 0.12, HIGH_CORNER = 0.05, OPEN_PAPER = 0.1;
/** Millimetres of a piece's edge that one possible mark stands for. */
const STRETCH = 40;

type V3 = [number, number, number];
interface Spot { x: number; y: number; z: number; sheet: number }
/** A stretch of a piece's cut edge and which way is out of the piece. */
interface Edge { a: V3; b: V3; out: [number, number]; long: number }

const CELL = 6; // mm

/** The edges of each piece, in an order that goes by the piece itself (its own picture), not by where it lies. (A card and a film: none.) */
function* rims(sc: Scene3D): Generator<void, Edge[][]> {
  const edges: Edge[][] = [];
  for (const s of sc.sheets) {
    const own: Edge[] = [];
    edges.push(own);
    if (s.kind === 'film' || s.kind === 'card') continue;
    yield;
    const g = s.mesh.groups[0], ix = s.mesh.index, p = s.mesh.position, uv = s.mesh.uv, rim = openSides(ix, g.start, g.start + g.count, p.length / 3);
    if (!rim.length) continue;
    yield;
    const at = (i: number): V3 => [p[3 * i], -p[3 * i + 1], p[3 * i + 2]];
    const mid = (k: number, c: number): number => (uv ? uv[2 * rim[k] + c] + uv[2 * rim[k + 1] + c] : p[3 * rim[k] + c] + p[3 * rim[k + 1] + c]) / 2;
    let cu = 0, cv = 0;
    for (let k = 0; k < rim.length; k += 3) (cu += mid(k, 0)), (cv += mid(k, 1));
    cu /= rim.length / 3;
    cv /= rim.length / 3;
    const turned = Array.from({ length: rim.length / 3 }, (_, e) => ({ k: 3 * e, turn: Math.atan2(mid(3 * e, 1) - cv, mid(3 * e, 0) - cu) })).sort((a, b) => a.turn - b.turn);
    for (const { k } of turned) {
      const a = at(rim[k]), b = at(rim[k + 1]), c = at(rim[k + 2]), long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 1e-6) continue;
      let nx = -(b[1] - a[1]) / long, ny = (b[0] - a[0]) / long;
      if ((c[0] - a[0]) * nx + (c[1] - a[1]) * ny > 0) { nx = -nx; ny = -ny; }
      own.push({ a, b, out: [nx, ny], long });
    }
  }
  return edges;
}

/** The sides that only one of these triangles has: its two ends and the third corner, three numbers each, in the order they are met. */
function openSides(ix: ArrayLike<number>, from: number, to: number, points: number): number[] {
  // (of every side: its higher end, the corner it was met at, how often; the sides of one lower end hang together in a chain)
  const first = new Int32Array(points).fill(-1), other = new Int32Array(to - from), met = new Int32Array(to - from), next = new Int32Array(to - from), often = new Uint32Array(to - from);
  let sides = 0;
  for (let t = from; t < to; t += 3) for (let e = 0; e < 3; e++) {
    const i = ix[t + e], j = ix[t + ((e + 1) % 3)], low = i < j ? i : j, high = i < j ? j : i;
    let q = first[low];
    while (q >= 0 && other[q] !== high) q = next[q];
    if (q >= 0) { often[q]++; continue; }
    other[sides] = high;
    met[sides] = t + e;
    often[sides] = 1;
    next[sides] = first[low];
    first[low] = sides++;
  }
  const out: number[] = [];
  for (let q = 0; q < sides; q++) if (often[q] === 1) {
    const e = (met[q] - from) % 3, t = met[q] - e;
    out.push(ix[t + e], ix[t + ((e + 1) % 3)], ix[t + ((e + 2) % 3)]);
  }
  return out;
}

/** The highest face over a point, or null beside the card. (Films are left out.) */
function* ground(sc: Scene3D): Generator<void, (x: number, y: number) => Spot | null> {
  // a grid of cells over all faces that look up, each with the triangles that touch it, in their order: a list of numbers, for there are millions
  const sheets = sc.sheets.map((s, n) => ({ n, g: s.mesh.groups[0], ix: s.mesh.index, p: s.mesh.position, film: s.kind === 'film' })).filter((s) => !s.film);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { g, ix, p } of sheets) for (let t = g.start; t < g.start + g.count; t++) {
    const x = p[3 * ix[t]], y = -p[3 * ix[t] + 1];
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  if (!(x1 >= x0)) return () => null;
  yield;
  const I = Math.floor(x0 / CELL), J = Math.floor(y0 / CELL), W = Math.floor(x1 / CELL) - I + 1, H = Math.floor(y1 / CELL) - J + 1, from = new Uint32Array(W * H + 1);
  /** Calls `f` with every cell a triangle of the sheet touches. */
  const each = ({ g, ix, p }: (typeof sheets)[number], f: (cell: number, t: number) => void): void => {
    for (let t = g.start; t < g.start + g.count; t += 3) {
      const a = 3 * ix[t], b = 3 * ix[t + 1], c = 3 * ix[t + 2];
      const i1 = Math.floor(Math.max(p[a], p[b], p[c]) / CELL) - I, j0 = Math.floor(Math.min(-p[a + 1], -p[b + 1], -p[c + 1]) / CELL) - J, j1 = Math.floor(Math.max(-p[a + 1], -p[b + 1], -p[c + 1]) / CELL) - J;
      for (let i = Math.floor(Math.min(p[a], p[b], p[c]) / CELL) - I; i <= i1; i++) for (let j = j0; j <= j1; j++) f(j * W + i, t);
    }
  };
  for (const s of sheets) { each(s, (cell) => { from[cell + 1]++; }); yield; }
  for (let k = 0; k < W * H; k++) from[k + 1] += from[k];
  const at = from.slice(), of = new Uint32Array(from[W * H]), tri = new Uint32Array(from[W * H]);
  for (let q = 0; q < sheets.length; q++) { each(sheets[q], (cell, t) => { of[at[cell]] = q; tri[at[cell]++] = t; }); yield; }
  return (x, y) => {
    const i = Math.floor(x / CELL) - I, j = Math.floor(y / CELL) - J;
    if (!(i >= 0 && j >= 0 && i < W && j < H)) return null;
    let best: Spot | null = null;
    for (let k = from[j * W + i]; k < from[j * W + i + 1]; k++) {
      const { ix, p, n } = sheets[of[k]], a = 3 * ix[tri[k]], b = 3 * ix[tri[k] + 1], c = 3 * ix[tri[k] + 2];
      const ax = p[a], ay = -p[a + 1], bx = p[b], by = -p[b + 1], cx = p[c], cy = -p[c + 1], d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = u * p[a + 2] + v * p[b + 2] + (1 - u - v) * p[c + 2];
      if (!best || z > best.z) best = { x, y, z, sheet: n };
    }
    return best;
  };
}

/** A tiny bit of paper lying flat: a ragged outline, every corner at its own distance. */
function bit(s: Soup, at: Spot, r: number, rnd: () => number): void {
  const n = 5 + Math.floor(5 * rnd()), turn = rnd() * 6.3, long = 0.8 + 0.8 * rnd(), c = Math.cos(turn), q = Math.sin(turn);
  const mid = s.vert(at.x, at.y, at.z + 0.02, 0, 0, 1);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.7 * (rnd() - 0.5)) / n) * 2 * Math.PI, k = r * (0.35 + 1.1 * rnd()), u = Math.cos(a) * k * long, v = (Math.sin(a) * k) / long;
    s.vert(at.x + u * c - v * q, at.y + u * q + v * c, at.z + 0.012 + 0.016 * rnd(), 0.5 * (rnd() - 0.5), 0.5 * (rnd() - 0.5), 1);
  }
  for (let i = 0; i < n; i++) s.tri(mid, mid + 1 + i, mid + 1 + ((i + 1) % n));
}

const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** One mark at a spot: a bit of one of the card's papers, a fibre, or a little fluff. All dull. */
function mark(at: Spot, under: readonly number[], papers: readonly (readonly number[])[], rnd: () => number): Mark {
  const soup = new Soup(), kind = rnd(), dark = lum(under) < 0.2, k = 0.75 + 0.5 * rnd();
  const grey: V3 = dark ? [0.5 * k, 0.48 * k, 0.44 * k] : [0.11 * k, 0.095 * k, 0.08 * k];
  let color = grey;
  if (kind < 0.55) {
    const paper = papers[Math.floor(rnd() * papers.length)];
    // (a paper too like the one it lies on cannot be told from it: then a bit that has picked up some grey)
    color = Math.abs(lum(paper) - lum(under)) > 0.15 ? [paper[0], paper[1], paper[2]] : [(paper[0] + 3 * grey[0]) / 4, (paper[1] + 3 * grey[1]) / 4, (paper[2] + 3 * grey[2]) / 4];
    bit(soup, at, 0.11 + 0.14 * rnd() * rnd(), rnd);
  } else if (kind < 0.87) {
    const a = rnd() * 6.3, long = 1.2 + 2.4 * rnd() * rnd(), r = 0.03 + 0.02 * rnd(), dye = rnd();
    // (lint of clothes: mostly pale or grey, now and then a muted blue or red)
    color = dye < 0.1 ? [0.05, 0.08, 0.2] : dye < 0.17 ? [0.22, 0.05, 0.05] : dark ? [0.62 * k, 0.6 * k, 0.57 * k] : grey;
    // (two halves from the middle, so that it crosses the spot it is caught at; z a hair over the paper)
    for (const way of [0, Math.PI]) hair(soup, at.x, at.y, at.z + r + 0.02, Math.cos(a + way), Math.sin(a + way), long / 2, r, rnd, 0.04);
  } else {
    for (let n = 3 + Math.floor(4 * rnd()); n > 0; n--) {
      const a = rnd() * 6.3, r = 0.022 + 0.012 * rnd();
      hair(soup, at.x + 0.15 * (rnd() - 0.5), at.y + 0.15 * (rnd() - 0.5), at.z + r + 0.015, Math.cos(a), Math.sin(a), 0.15 + 0.3 * rnd(), r, rnd, 0.15);
    }
  }
  return { mesh: soup.mesh(), material: { color, transmit: 0.15, thicknessMm: 0.012, roughness: 1, f0: 0, tooth: 0 } };
}

type Mark = { mesh: RtMesh; material: RtMaterial };
/** The dust of one face of a card, as bodies with their colours. */
export const dustOn = (sc: Scene3D, strength: number, seed: number): Mark[] => finish(dustSteps(sc, strength, seed));

/** dustOn() in small parts. */
export function* dustSteps(sc: Scene3D, strength: number, seed: number): Generator<void, Mark[]> {
  if (!(strength > 0) || !sc.sheets.some((s) => s.kind === 'card' && s.mesh.groups[0].count)) return [];
  const edges = yield* rims(sc), at = yield* ground(sc), papers = sc.sheets.filter((s) => s.kind !== 'film' && s.kind !== 'tape').flatMap((s) => [s.material.faceColor, s.material.coreColor]);
  // (like real cards: close to half have next to nothing, the others vary)
  const own = mulberry32(hashSeed(seed, 'dust')), luck = own() < 0.45 ? 0.1 : 0.6 + 1.8 * own();
  const out: Mark[] = [];
  const put = (p: Spot | null, rnd: () => number): void => { if (p) out.push(mark(p, sc.sheets[p.sheet].material.faceColor, papers, rnd)); };

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { kind, mesh: { groups: [g], index: ix, position: p } } of sc.sheets) if (kind === 'card') for (let t = g.start; t < g.start + g.count; t++) {
    const x = p[3 * ix[t]], y = -p[3 * ix[t] + 1];
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  // the card itself: its corners, the lower ones most, and hardly anything on open paper
  for (let i = 0; i < 5; i++) {
    const rnd = mulberry32(hashSeed(seed, 'dust', 'card', i)), u = rnd(), p = i < 2 ? LOW_CORNER : i < 4 ? HIGH_CORNER : OPEN_PAPER;
    if (u >= p * luck * strength) continue;
    const dx = 1.5 + 11 * rnd() * rnd(), dy = 1.5 + 11 * rnd() * rnd();
    put(i < 4 ? at(i % 2 ? x1 - dx : x0 + dx, i < 2 ? y1 - dy : y0 + dy) : at(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)), rnd);
  }
  // each piece and tape its own share, by the length of its edge
  edges.forEach((rim, n) => {
    const all = rim.reduce((v, e) => v + e.long, 0), stretches = Math.ceil(all / STRETCH);
    for (let i = 0; i < stretches; i++) {
      const rnd = mulberry32(hashSeed(seed, 'dust', sc.sheets[n].id, i)), u = rnd(), p = (PER_MM_OF_EDGE * all) / stretches;
      // (no need to look further when even the best place would not have it)
      if (u >= 3.2 * p * luck * strength) continue;
      let left = ((i + rnd()) / stretches) * all, j = 0;
      while (j < rim.length - 1 && left > rim[j].long) left -= rim[j++].long;
      const { a, b, out: [nx, ny], long } = rim[j], t = Math.min(1, left / long);
      const ex = a[0] + t * (b[0] - a[0]), ey = a[1] + t * (b[1] - a[1]), ez = a[2] + t * (b[2] - a[2]);
      // caught on the piece's own edge, or lying at its foot
      const onIt = rnd() < 0.35, off = onIt ? -0.15 - 0.4 * rnd() : 0.2 + 0.9 * rnd() * rnd();
      const spot = at(ex + nx * off, ey + ny * off);
      if (!spot || (onIt && spot.sheet !== n)) continue;
      // (more where two pieces meet, and beside an edge that stands high)
      const foot = at(ex + 0.3 * nx, ey + 0.3 * ny);
      const meet = foot && foot.sheet !== n && sc.sheets[foot.sheet].kind !== 'card' ? 2 : 1, high = foot && ez - foot.z > 0.3 ? 1.6 : 1;
      if (u < p * meet * high * luck * strength) put(spot, rnd);
    }
  });
  return out;
}
