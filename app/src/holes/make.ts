/**
 * A push of the pin, awl, pencil or punch, or a row of them: where the holes really land (by the skill of the hand), and which sheets each goes
 * through. Pure; the interface part is ui/viewport/holeTool.ts. What it makes is saved as it is (model/pokes.ts).
 */
import { HOLE_FORM, HOLE_ON_TAPE } from '../model/newMarks';
import { produce } from 'immer';
import { pointInRings, resample, smoothRing } from '../geometry/polygon';
import { mirrorPokes, pokeIn, withPoke, type Poke, type PokeTool, type Pokes } from '../model/pokes';
import { openPage, OTHER_FACE, otherFaceAxis, pageContent } from '../model/pages';
import type { ID, Project, Vec2 } from '../model/types';
import { pxPerMm } from '../model/units';
import { Rng } from '../util/random';
import { cardGrain } from './drawn';
import { holeRing } from './shape';
import { shapeIn } from './sheetOf';

export interface HoleToolDef { id: PokeTool; name: string; hint: string; min: number; max: number; size: number }
/** Sizes: how wide the hole is that a sure hand makes with it, mm. */
export const HOLE_TOOLS: readonly HoleToolDef[] = [
  { id: 'pin', name: 'Pin', hint: 'A tiny hole, for pricked lines and thread', min: 0.5, max: 1.6, size: 0.9 },
  { id: 'awl', name: 'Awl', hint: 'A sharp point on a handle: pushes the paper apart', min: 1.2, max: 4, size: 2.2 },
  { id: 'pencil', name: 'Pencil', hint: 'Pushed right through: a wide hole with a grey rim', min: 2.5, max: 7, size: 4.5 },
  { id: 'punch', name: 'Hole punch', hint: 'Cuts a clean, round hole', min: 2, max: 8, size: 6 },
];
export const holeTool = (id: PokeTool): HoleToolDef => HOLE_TOOLS.find((t) => t.id === id) ?? HOLE_TOOLS[0];
/** Paper left between two holes of a row, mm. */
export const GAP_MM = { min: 0.5, max: 12, start: 2.5 };
/** Most holes of one drag. */
export const MOST_IN_ROW = 400;

const len = (p: readonly Vec2[]): number => p.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

/** The line a hand meant: a nearly straight drag is straight, a shaky one is smoothed. mm in, evenly spaced mm out. */
export function rowPoints(path: readonly Vec2[], step: number): Vec2[] {
  const total = len(path);
  if (total < 0.6 * step) return [path[0]];
  const a = path[0], b = path[path.length - 1], chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const off = chord > 0 ? Math.max(...path.map((q) => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / chord)) : Infinity;
  const line = off < 0.8 + 0.02 * chord && total < 1.15 * chord ? [a, b] : smoothRing(resample(path, 0.4, false), Math.min(1.5, total / 24), 0.4, false);
  // (the last hole lies at the end of the line: the space is what gives)
  const n = Math.min(MOST_IN_ROW, Math.max(1, Math.round(len(line) / step)));
  const even = resample(line, len(line) / n, false);
  return even.length > n + 1 ? even.slice(0, n + 1) : even;
}

/** How far off the spot a hole lands, mm, at the most. */
export const missMm = (skill: number): number => 1.2 * (1 - skill) ** 2.05;

/** Holes at the points of `path` (canvas px): one for a click, a row for a drag. */
export function makeHoles(path: readonly Vec2[], o: { tool: PokeTool; mm: number; gapMm: number; skill: number; seed: number; dpi: number }): Poke[] {
  const k = pxPerMm(o.dpi), step = o.mm + o.gapMm, c = 1 - o.skill, r = new Rng(o.seed);
  const row = rowPoints(path.map(([x, y]): Vec2 => [x / k, y / k]), step);
  const out: Poke[] = [];
  const put = (x: number, y: number): void => void out.push({ x: Math.round(100 * x * k) / 100, y: Math.round(100 * y * k) / 100, d: o.mm, t: o.tool, s: o.skill, n: Math.floor(r.float() * 4294967296) >>> 0, f: HOLE_FORM });
  // (along a row the hand drifts slowly off the line; single holes miss each by itself)
  let drift = 0;
  for (const [i, [x, y]] of row.entries()) {
    const a = r.float() * 2 * Math.PI, far = missMm(o.skill) * Math.sqrt(r.float()) * (row.length > 1 ? 0.6 : 1);
    const next = row[Math.min(row.length - 1, i + 1)], before = row[Math.max(0, i - 1)], l = Math.hypot(next[0] - before[0], next[1] - before[1]) || 1;
    const tx = (next[0] - before[0]) / l, ty = (next[1] - before[1]) / l;
    drift = 0.75 * drift + (r.float() - 0.5) * 1.1 * missMm(o.skill);
    const slip = i && i < row.length - 1 ? (r.float() - 0.5) * 0.7 * c * c * step : 0 * r.float();
    const px = x + far * Math.cos(a) + tx * slip - ty * (row.length > 1 ? drift : 0), py = y + far * Math.sin(a) + ty * slip + tx * (row.length > 1 ? drift : 0);
    put(px, py);
    // the first push was not where it should be: one more, half over it or right beside it
    const again = r.float(), b = r.float() * 2 * Math.PI, by = 0.55 + 0.6 * r.float();
    if (c > 0.3 && again < 0.32 * c ** 2.4) put(px + o.mm * by * Math.cos(b), py + o.mm * by * Math.sin(b));
  }
  return out;
}

/** A piece that lies on the card: its outline there, and the way from the card into its own coordinates. */
export interface Sheet {
  id: ID;
  rings: readonly Vec2[][];
  at: (x: number, y: number) => readonly [number, number];
}

/** Does this hole go through any paper of `rings`? (canvas px) */
export function goesThrough(q: Poke, ring: readonly Vec2[], rings: readonly (readonly Vec2[])[]): boolean {
  if (pointInRings(q.x, q.y, rings) || ring.some(([x, y], i) => i % 6 === 0 && pointInRings(x, y, rings))) return true;
  return rings.some((r) => r.some(([x, y]) => pointInRings(x, y, [ring])));
}

/** The card with these holes in it, and in what lies there. `card`: the outline of the card itself. Holes beside everything are left out. */
export function pokeThrough(p: Project, holes: readonly Poke[], sheets: readonly Sheet[], card: readonly Vec2[][]): { project: Project; made: number; pieces: number } {
  const k = pxPerMm(p.canvas.dpi), grain = cardGrain(p);
  const own = new Map<ID, Poke[]>(), inCard: Poke[] = [];
  let made = 0;
  for (const q of holes) {
    const ring = holeRing(q, shapeIn(q, grain), k);
    // (from the top down: each sheet knows how many the tool had gone through before it)
    const hit = sheets.filter((s) => goesThrough(q, ring, s.rings)), at = (o: number): Poke => (o && q.f === 2 ? { ...q, o } : q);
    for (const [i, s] of hit.entries()) own.set(s.id, [...(own.get(s.id) ?? []), pokeIn(at(hit.length - 1 - i), s.at)]);
    const through = goesThrough(q, ring, card);
    if (through) inCard.push(at(hit.length));
    if (through || hit.length) made++;
  }
  if (!made) return { project: p, made: 0, pieces: 0 };
  const project = produce(p, (d) => {
    for (const l of d.layers) {
      const more = own.get(l.id);
      if (more) l.pokes = withPoke(l.pokes, l.kind === 'tape' ? more.map((q) => (q.f === 2 ? { ...q, onTape: HOLE_ON_TAPE } : q)) : more);
    }
    if (inCard.length) onCard(d, (had) => withPoke(had, inCard), (had) => withPoke(had, mirrored(p, inCard)));
  });
  return { project, made, pieces: own.size };
}

/** (the other face of the same leaf has the same holes, seen from behind) */
const mirrored = (p: Project, list: readonly Poke[]): Poke[] => {
  const axis = otherFaceAxis(p.opening!.fold, openPage(p));
  return mirrorPokes(list, axis === 'x' ? p.canvas.widthPx : p.canvas.heightPx, axis);
};

function onCard(d: Project, here: (had: Pokes | undefined) => Pokes | undefined, there: (had: Pokes | undefined) => Pokes | undefined): void {
  const next = here(d.pokes);
  if (next) d.pokes = next;
  else delete d.pokes;
  if (!d.opening) return;
  const page = OTHER_FACE[openPage(d)], content = { ...pageContent(d, page) }, other = there(content.pokes);
  if (other) content.pokes = other;
  else delete content.pokes;
  d.opening.parked[page] = content;
}

/** The card without the holes that lie under `path` (canvas px, within `reachPx`), in every sheet there. Paper made whole again. */
export function mendHoles(p: Project, path: readonly Vec2[], reachPx: number, sheets: readonly { id: ID; toCard: (x: number, y: number) => readonly [number, number] }[]): { project: Project; gone: number } {
  const k = pxPerMm(p.canvas.dpi), spots = new Set<number>();
  const line = path.length > 1 ? resample(path, Math.max(1, reachPx / 2), false) : path;
  const under = (x: number, y: number, q: Poke): boolean => line.some(([a, b]) => Math.hypot(a - x, b - y) <= reachPx + 0.5 * q.d * k);
  const rest = (list: readonly Poke[], at: (q: Poke) => readonly [number, number]): Poke[] | null => {
    const left = list.filter((q) => {
      const [x, y] = at(q);
      if (!under(x, y, q)) return true;
      spots.add(q.n);
      return false;
    });
    return left.length === list.length ? null : left;
  };
  const project = produce(p, (d) => {
    for (const s of sheets) {
      const l = d.layers.find((v) => v.id === s.id);
      const left = l?.pokes && rest(l.pokes.list, (q) => s.toCard(q.x, q.y));
      if (!l || !left) continue;
      if (left.length) l.pokes = { v: 1, list: left };
      else delete l.pokes;
    }
    const left = d.pokes && rest(d.pokes.list, (q) => [q.x, q.y]);
    if (left) {
      const kept = new Set(left.map((q) => q.n)), all = new Set(d.pokes!.list.map((q) => q.n));
      onCard(
        d,
        () => (left.length ? { v: 1, list: left } : undefined),
        (had) => {
          const list = had?.list.filter((q) => !all.has(q.n) || kept.has(q.n)) ?? [];
          return list.length ? { v: 1, list } : undefined;
        },
      );
    }
  });
  return { project, gone: spots.size };
}
