/**
 * A trace of dust and dirt on a card in a photo: specks of paper dust, lint fibres and now and then a crumb, lying where
 * such things come to lie (at the foot of a raised piece, caught at the edge of tape, in the corners, fibres mostly on
 * dark paper). Small bodies of their own, so that they catch the light and throw their tiny shadow.
 * A trial: strength 0 (the default) adds nothing and the picture is the one it was; there is no switch in the program.
 * Counted on 16 photos of real handmade cards: half show none or one mark, the dirtiest fifth about five (specks of
 * 0.2 to 0.6 mm, a few fibres of 2 to 4 mm), none a finger mark or a rubbed corner that was not meant.
 */
import type { Scene3D, Sheet3D } from '../../three/scene3d/types';
import { hashSeed, mulberry32 } from '../../util/random';
import { hair, Soup } from '../shape/edges';
import type { RtMaterial, RtMesh } from '../scene';

/** 0 none, 1 as the middle real card, 2 as the dirtiest fifth. */
export const DUST = { strength: 0 };

type V3 = [number, number, number];
/** A triangle of a face that looks up, with y as the tracer has it. */
interface Tri { a: V3; b: V3; c: V3; s: number }
interface Spot { x: number; y: number; z: number; sheet: number }

const CELL = 6; // mm

function faces(sc: Scene3D): { tris: Tri[]; edges: [V3, V3, V3][] } {
  const tris: Tri[] = [], edges: [V3, V3, V3][] = [];
  sc.sheets.forEach((s: Sheet3D, n) => {
    if (s.kind === 'film') return;
    const g = s.mesh.groups[0], ix = s.mesh.index, p = s.mesh.position;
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
    for (const e of sides.values()) if (e.n === 1) edges.push([at(e.i), at(e.j), at(e.k)]);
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

/** A flake lying flat: an uneven little polygon, longer one way, raised in the middle if it is a crumb. */
function flake(s: Soup, at: Spot, r: number, high: number, rnd: () => number): void {
  const n = 5 + Math.floor(3 * rnd()), turn = rnd() * 6.3, long = 1 + 0.9 * rnd(), c = Math.cos(turn), q = Math.sin(turn);
  const mid = s.vert(at.x, at.y, at.z + 0.022 + high, 0, 0, 1);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI, k = r * (0.55 + 0.9 * rnd()), u = Math.cos(a) * k * long, v = (Math.sin(a) * k) / long;
    s.vert(at.x + u * c - v * q, at.y + u * q + v * c, at.z + 0.014, high ? Math.cos(a + turn) : 0, high ? Math.sin(a + turn) : 0, 1);
  }
  for (let i = 0; i < n; i++) s.i.push(mid, mid + 1 + i, mid + 1 + ((i + 1) % n));
}

const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The dust of one face of a card, as bodies with their colours. */
export function dustOn(sc: Scene3D, strength: number, seed: number): { mesh: RtMesh; material: RtMaterial }[] {
  if (!(strength > 0)) return [];
  const { tris, edges } = faces(sc), card = tris.filter((t) => sc.sheets[t.s].kind === 'card');
  if (!card.length) return [];
  const rnd = mulberry32(hashSeed(seed, 'dust', sc.sheets.map((s) => s.id).join()));
  const at = ground(tris);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of card) for (const v of [t.a, t.b, t.c]) { x0 = Math.min(x0, v[0]); y0 = Math.min(y0, v[1]); x1 = Math.max(x1, v[0]); y1 = Math.max(y1, v[1]); }
  const colourAt = (p: Spot): readonly number[] => sc.sheets[p.sheet].material.faceColor;

  const anywhere = (): Spot | null => at(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0));
  /** Beside the edge of a piece or a tape: on what it lies on, or (`on`) over the edge itself. */
  const byEdge = (on: boolean): Spot | null => {
    if (!edges.length) return null;
    const long = edges.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1])), all = long.reduce((v, l) => v + l, 0);
    let left = rnd() * all, i = 0;
    while (i < long.length - 1 && left > long[i]) left -= long[i++];
    const [a, b, c] = edges[i], l = long[i] || 1, t = left / l;
    let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    if ((c[0] - a[0]) * nx + (c[1] - a[1]) * ny > 0) { nx = -nx; ny = -ny; }
    const out = on ? -0.3 * rnd() : 0.25 + 1.1 * rnd() * rnd();
    return at(a[0] + t * (b[0] - a[0]) + nx * out, a[1] + t * (b[1] - a[1]) + ny * out);
  };
  const corner = (): Spot | null => {
    const dx = 1.5 + 11 * rnd() * rnd(), dy = 1.5 + 11 * rnd() * rnd();
    return at(rnd() < 0.5 ? x0 + dx : x1 - dx, rnd() < 0.7 ? y1 - dy : y0 + dy); // (mostly the lower two)
  };
  /** Of a few places the darkest paper: lint is seen, and clings, there. */
  const onDark = (): Spot | null => {
    let best: Spot | null = null;
    for (let i = 0; i < 5; i++) {
      const p = anywhere();
      if (p && (!best || lum(colourAt(p)) < lum(colourAt(best)))) best = p;
    }
    return best;
  };
  const first = (...ways: (() => Spot | null)[]): Spot | null => {
    for (const w of ways) { const p = w(); if (p) return p; }
    return null;
  };

  const out: { mesh: RtMesh; material: RtMaterial }[] = [];
  const push = (soup: Soup, color: V3): void => {
    out.push({ mesh: soup.mesh(), material: { color, transmit: 0.15, thicknessMm: 0.012, roughness: 0.8, f0: 0.02, tooth: 0 } });
  };
  /** Dirt is grey-brown on pale paper and pale on dark; it is never of one tone. */
  const tone = (p: Spot, pale: V3, dark: V3): V3 => {
    const c = lum(colourAt(p)) < 0.2 ? pale : dark, k = 0.75 + 0.5 * rnd();
    return [c[0] * k, c[1] * k, c[2] * k];
  };
  const count = (atOne: number, atTwo: number): number => Math.floor((strength <= 1 ? strength * atOne : atOne + (strength - 1) * (atTwo - atOne)) + rnd());

  for (let n = count(1.1, 4.5); n > 0; n--) {
    const way = rnd();
    const p = way < 0.45 ? first(() => byEdge(false), anywhere) : way < 0.7 ? first(corner, anywhere) : first(anywhere, corner);
    if (!p) continue;
    // (a speck of paper cut off another sheet carries that sheet's colour, when that shows on this one)
    const offcut = sc.sheets[Math.floor(rnd() * sc.sheets.length)].material.faceColor;
    const color: V3 = rnd() < 0.3 && Math.abs(lum(offcut) - lum(colourAt(p))) > 0.15 ? [offcut[0], offcut[1], offcut[2]] : tone(p, [0.55, 0.52, 0.46], [0.09, 0.065, 0.045]);
    const soup = new Soup(), r = 0.1 + 0.18 * rnd() * rnd();
    flake(soup, p, r, 0, rnd);
    // (dust comes in twos and threes as often as not)
    if (rnd() < 0.3) { const q = at(p.x + (rnd() - 0.5) * 3, p.y + (rnd() - 0.5) * 3); if (q) flake(soup, q, 0.6 * r, 0, rnd); }
    push(soup, color);
  }

  for (let n = count(0.6, 2.1); n > 0; n--) {
    const way = rnd();
    const p = way < 0.4 ? first(() => byEdge(true), onDark) : way < 0.85 ? first(onDark, anywhere) : first(anywhere, onDark);
    if (!p) continue;
    const soup = new Soup(), a = rnd() * 6.3, long = 1.5 + 2.5 * rnd(), r = 0.028 + 0.022 * rnd();
    // (two halves from the middle, so that it crosses the spot it is caught at; z a hair over the paper)
    for (const way2 of [0, Math.PI]) hair(soup, p.x, p.y, p.z + r + 0.02, Math.cos(a + way2), Math.sin(a + way2), long / 2, r, rnd, 0.04);
    // (lint of clothes: white and grey mostly, now and then blue or red)
    const dye = rnd();
    push(soup, dye < 0.12 ? [0.03, 0.06, 0.25] : dye < 0.2 ? [0.3, 0.02, 0.02] : tone(p, [0.7, 0.68, 0.64], [0.07, 0.065, 0.06]));
  }

  for (let n = count(0.08, 0.45); n > 0; n--) {
    const p = first(() => byEdge(false), corner, anywhere);
    if (!p) continue;
    const soup = new Soup(), r = 0.35 + 0.25 * rnd();
    flake(soup, p, r, 0.4 * r, rnd);
    push(soup, tone(p, [0.5, 0.47, 0.38], [0.36, 0.33, 0.27]));
  }
  return out;
}
