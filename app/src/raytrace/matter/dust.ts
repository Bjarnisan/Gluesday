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
import { hair, Soup } from '../shape/edges';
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
/** A triangle of a face that looks up, with y as the tracer has it. */
interface Tri { a: V3; b: V3; c: V3; s: number }
interface Spot { x: number; y: number; z: number; sheet: number }
/** A stretch of a piece's cut edge and which way is out of the piece. */
interface Edge { a: V3; b: V3; out: [number, number]; long: number }

const CELL = 6; // mm

/** The faces of the card, and of each piece its edge, in an order that goes by the piece itself (its own picture), not by where it lies. */
function faces(sc: Scene3D): { tris: Tri[]; edges: Edge[][] } {
  const tris: Tri[] = [], edges: Edge[][] = [];
  sc.sheets.forEach((s: Sheet3D, n) => {
    edges.push([]);
    if (s.kind === 'film') return;
    const g = s.mesh.groups[0], ix = s.mesh.index, p = s.mesh.position, uv = s.mesh.uv;
    const at = (i: number): V3 => [p[3 * i], -p[3 * i + 1], p[3 * i + 2]];
    const sides = new Map<string, { i: number; j: number; k: number; n: number }>();
    for (let t = g.start; t < g.start + g.count; t += 3) {
      tris.push({ a: at(ix[t]), b: at(ix[t + 1]), c: at(ix[t + 2]), s: n });
      if (s.kind === 'card') continue;
      for (let e = 0; e < 3; e++) {
        const i = ix[t + e], j = ix[t + ((e + 1) % 3)], key = i < j ? `${i},${j}` : `${j},${i}`, was = sides.get(key);
        if (was) was.n++;
        else sides.set(key, { i, j, k: ix[t + ((e + 2) % 3)], n: 1 });
      }
    }
    const rim = [...sides.values()].filter((e) => e.n === 1);
    if (!rim.length) return;
    const mid = (e: { i: number; j: number }, c: number): number => (uv ? uv[2 * e.i + c] + uv[2 * e.j + c] : p[3 * e.i + c] + p[3 * e.j + c]) / 2;
    const cu = rim.reduce((v, e) => v + mid(e, 0), 0) / rim.length, cv = rim.reduce((v, e) => v + mid(e, 1), 0) / rim.length;
    const turn = (e: { i: number; j: number }): number => Math.atan2(mid(e, 1) - cv, mid(e, 0) - cu);
    rim.sort((a, b) => turn(a) - turn(b));
    for (const e of rim) {
      const a = at(e.i), b = at(e.j), c = at(e.k), long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 1e-6) continue;
      let nx = -(b[1] - a[1]) / long, ny = (b[0] - a[0]) / long;
      if ((c[0] - a[0]) * nx + (c[1] - a[1]) * ny > 0) { nx = -nx; ny = -ny; }
      edges[n].push({ a, b, out: [nx, ny], long });
    }
  });
  return { tris, edges };
}

/** The highest face over a point, or null beside the card. */
function ground(tris: readonly Tri[]): (x: number, y: number) => Spot | null {
  const cells = new Map<string, Tri[]>();
  for (const t of tris) {
    const lo = (c: number): number => Math.floor(Math.min(t.a[c], t.b[c], t.c[c]) / CELL), hi = (c: number): number => Math.floor(Math.max(t.a[c], t.b[c], t.c[c]) / CELL);
    for (let i = lo(0); i <= hi(0); i++) for (let j = lo(1); j <= hi(1); j++) {
      const key = `${i},${j}`, list = cells.get(key);
      if (list) list.push(t);
      else cells.set(key, [t]);
    }
  }
  return (x, y) => {
    let best: Spot | null = null;
    for (const t of cells.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []) {
      const { a, b, c } = t, d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = u * a[2] + v * b[2] + (1 - u - v) * c[2];
      if (!best || z > best.z) best = { x, y, z, sheet: t.s };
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
  for (let i = 0; i < n; i++) s.i.push(mid, mid + 1 + i, mid + 1 + ((i + 1) % n));
}

const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** One mark at a spot: a bit of one of the card's papers, a fibre, or a little fluff. All dull. */
function mark(at: Spot, under: readonly number[], papers: readonly (readonly number[])[], rnd: () => number): { mesh: RtMesh; material: RtMaterial } {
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

/** The dust of one face of a card, as bodies with their colours. */
export function dustOn(sc: Scene3D, strength: number, seed: number): { mesh: RtMesh; material: RtMaterial }[] {
  if (!(strength > 0)) return [];
  const { tris, edges } = faces(sc), card = tris.filter((t) => sc.sheets[t.s].kind === 'card');
  if (!card.length) return [];
  const at = ground(tris), papers = sc.sheets.filter((s) => s.kind !== 'film' && s.kind !== 'tape').flatMap((s) => [s.material.faceColor, s.material.coreColor]);
  // (like real cards: close to half have next to nothing, the others vary)
  const own = mulberry32(hashSeed(seed, 'dust')), luck = own() < 0.45 ? 0.1 : 0.6 + 1.8 * own();
  const out: { mesh: RtMesh; material: RtMaterial }[] = [];
  const put = (p: Spot | null, rnd: () => number): void => { if (p) out.push(mark(p, sc.sheets[p.sheet].material.faceColor, papers, rnd)); };

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of card) for (const v of [t.a, t.b, t.c]) { x0 = Math.min(x0, v[0]); y0 = Math.min(y0, v[1]); x1 = Math.max(x1, v[0]); y1 = Math.max(y1, v[1]); }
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
