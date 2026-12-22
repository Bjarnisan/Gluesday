/**
 * The needle tool: pictures made of pin holes. Pure.
 *
 * A hole is made once, where the hand put it (skill decides how even), and stays: a 'pins' craft layer keeps its holes as
 * x, y, radius (layer-local canvas px). The pin goes through everything glued at that place, so a piece under a hole gets
 * the hole as well, in its own coordinates (`punctures`, by the pins layer that made them): the piece takes its holes
 * along when it moves, the ones in the card stay. Card holes lie under every piece; only a pierced piece shows them on top.
 */
import { seamLines, splitAtCorners, wordLines, type P } from './stitches';
import type { CraftLayer, Layer, Project, Vec2 } from '../model/types';
import { groupIndex } from '../model/groups';

/** What can be pricked with: the hole it leaves (mm across). */
export const NEEDLES: readonly { value: number; label: string; hint: string }[] = [
  { value: 0.65, label: 'Pin', hint: 'Tiny holes: fine lines.' },
  { value: 1.05, label: 'Needle', hint: 'A darning needle: good for most pictures.' },
  { value: 1.9, label: 'Awl', hint: 'Big holes that shine far.' },
];
export const NEEDLE_DEFAULT = 1.05;
export const CLOSE_DEFAULT = 0.75;
/** How far outside (or inside) a piece's edge it is pricked round, mm. */
export const AROUND_MM = 1.8;
/** Capital height of a pricked word, mm. */
export const PIN_WORD_CAP_MM = 18;
/** Most holes one layer keeps. */
export const MOST_HOLES = 8000;

/** From one hole to the next, mm: `close` 0..1, right end = closer together. Never so close that the holes run together. */
export const gapMm = (close: number, size: number): number => Math.max(size * 1.35, 6 - 4.4 * Math.min(1, Math.max(0, close)));

export interface PrickSpec {
  /** Lines in mm (a line of one point is one hole). */
  lines: readonly (readonly (readonly [number, number])[])[];
  gap: number;
  /** Hole diameter, mm. */
  size: number;
  skill: number;
  seed: number;
  /** How big the smallest readable thing is, mm (bounds what a careless hand does to it). */
  room?: number;
}

function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lengthOf = (p: readonly P[]): number => p.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
function along(path: readonly P[], s: number): P {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= d || i === path.length - 1) {
      const t = d ? Math.min(1, s / d) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    s -= d;
  }
  return path[0];
}

/** The holes a hand makes along the lines: flat x, y, radius (mm). */
export function prickHoles(spec: PrickSpec): number[] {
  const slop = 1 - spec.skill;
  const wild = Math.min(1, (spec.room ?? 40) / 14);
  const jit = 1.25 * slop * slop * wild;
  const out: number[] = [];
  const near = new Map<string, number[]>();
  const cell = Math.max(spec.size, 0.5);
  const R = spec.size / 2;
  const put = (x: number, y: number, r: number, apart: number): void => {
    if (out.length >= MOST_HOLES * 3) return;
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++)
        for (const k of near.get(`${cx + i},${cy + j}`) ?? []) if (Math.hypot(out[k] - x, out[k + 1] - y) < apart) return;
    const at = `${cx},${cy}`;
    (near.get(at) ?? near.set(at, []).get(at)!).push(out.length);
    out.push(x, y, r);
  };
  spec.lines.forEach((raw, n) => {
    const line = raw.map((p): P => [p[0], p[1]]);
    if (!line.length) return;
    const rand = rng(spec.seed + 131 * n);
    const hole = (p: P): void => {
      const x = p[0] + (rand() - 0.5) * 2 * jit, y = p[1] + (rand() - 0.5) * 2 * jit;
      const r = R * (1 + (rand() - 0.5) * 0.5 * slop);
      put(x, y, r, Math.min(spec.size * 1.2, spec.gap * 0.6));
      if (spec.skill >= 0.15) return;
      // Daycare: a hole that was pushed twice and tore, and one that went in beside the line
      if (rand() < 0.07) put(x + (rand() < 0.5 ? -1 : 1) * R * 1.1, y + (rand() - 0.5) * R * 2, r * 1.15, R * 0.5);
      if (rand() < 0.035 * wild) put(x + (rand() - 0.5) * 9, y + (rand() - 0.5) * 9, r, spec.size);
    };
    if (line.length < 2 || lengthOf(line) < 0.6) {
      hole(line[0]);
      return;
    }
    for (const path of splitAtCorners(line)) {
      const total = lengthOf(path);
      const count = Math.max(1, Math.round(total / spec.gap));
      const w = Array.from({ length: count }, () => 1 + (rand() - 0.5) * 1.5 * slop * slop);
      const sum = w.reduce((a, b) => a + b, 0);
      let s = 0;
      hole(path[0]);
      for (let i = 0; i < count; i++) {
        s += (w[i] / sum) * total;
        hole(along(path, s));
      }
    }
  });
  return out;
}

/** The lines of a pricked word, mm, centred on (0, 0). */
export const pinWordLines = (word: string): P[][] => wordLines(word, PIN_WORD_CAP_MM);

function inside(rings: readonly (readonly (readonly [number, number])[])[], x: number, y: number): boolean {
  let yes = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) yes = !yes;
  return yes;
}

function edgeDist(rings: readonly (readonly (readonly [number, number])[])[], x: number, y: number): number {
  let d = Infinity;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j], [bx, by] = r[i];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-9)));
      d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
  return d;
}

/** Lines round a piece with these outlines (mm): `through` = just inside its edge, else just outside it. */
export function aroundLines(rings: readonly (readonly (readonly [number, number])[])[], through: boolean): P[][] {
  if (through) return seamLines(rings, AROUND_MM);
  const out: P[][] = [];
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const closed: P[] = [...ring, ring[0]].map((p): P => [p[0], p[1]]);
    const total = lengthOf(closed);
    if (total < 6) continue;
    const n = Math.max(12, Math.round(total / 0.7));
    let run: P[] = [];
    const flush = (): void => {
      if (run.length > 2) out.push(run);
      run = [];
    };
    for (let i = 0; i <= n; i++) {
      const s = (total * i) / n;
      const p = along(closed, s), a = along(closed, Math.max(0, s - 0.8)), b = along(closed, Math.min(total, s + 0.8));
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let q: P = [p[0] + ((b[1] - a[1]) / l) * AROUND_MM, p[1] - ((b[0] - a[0]) / l) * AROUND_MM];
      if (inside(rings, q[0], q[1])) q = [2 * p[0] - q[0], 2 * p[1] - q[1]];
      if (!inside(rings, q[0], q[1]) && edgeDist(rings, q[0], q[1]) > AROUND_MM * 0.8) run.push(q);
      else flush();
    }
    flush();
  }
  return out;
}

export const isPins = (l: Layer): l is CraftLayer => l.kind === 'craft' && l.craft === 'pins';

/** A piece as the pin meets it: its outlines on the card, and the way from the card into the piece's own coordinates. */
export interface Pierced {
  id: string;
  rings: readonly (readonly Vec2[])[];
  toLocal: (x: number, y: number) => Vec2;
  /** Card mm per piece mm (the holes stay the size the needle makes them). */
  scale: number;
}

/** Which pieces the pin went through: per piece id the holes (card px x, y, r) in its own coordinates. */
export function pierce(holes: readonly number[], pieces: readonly Pierced[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const pc of pieces) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of pc.rings) for (const [x, y] of r) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
    const own: number[] = [];
    for (let i = 0; i < holes.length; i += 3) {
      const x = holes[i], y = holes[i + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1 || !inside(pc.rings, x, y)) continue;
      const [u, v] = pc.toLocal(x, y);
      own.push(round(u), round(v), round(holes[i + 2] / (pc.scale || 1)));
    }
    if (own.length) out.set(pc.id, own);
  }
  return out;
}

export const round = (v: number): number => Math.round(v * 100) / 100;

export const PUNCT_ID = '~punct';
const made = new WeakMap<Layer, { key: string; out: CraftLayer }>();

/**
 * The holes of pierced pieces, each as a craft layer of its own lying exactly as its piece does: by piece id. They exist
 * nowhere in the project. Holes whose pins layer is gone (deleted, undone) are not there any more.
 */
export function punctureLayers(p: Pick<Project, 'layers' | 'groups'>): Map<string, CraftLayer> {
  const out = new Map<string, CraftLayer>();
  const pins = p.layers.filter(isPins);
  if (!pins.length) return out;
  const gi = groupIndex(p as Project);
  const ids = pins.filter((l) => gi.visible(l)).map((l) => l.id);
  const key = ids.join();
  for (const l of p.layers) {
    if (!l.punctures) continue;
    let m = made.get(l);
    if (m?.key !== key) {
      const holes = ids.flatMap((id) => l.punctures![id] ?? []);
      // (what was burnt or spilt on the piece took its holes along)
      const { id, name, visible, locked, transform, elevationMm, opacity, seed, burn, spill } = l;
      m = { key, out: { id: id + PUNCT_ID, kind: 'craft', v: 1, craft: 'pins', name, visible, locked, transform, elevationMm, opacity, look: {}, seed, sizeMm: NEEDLE_DEFAULT, color: '#3a332c', holes, ...(burn ? { burn } : {}), ...(spill ? { spill } : {}) } };
      made.set(l, m);
    }
    if (m.out.holes!.length) out.set(l.id, m.out);
  }
  return out;
}
