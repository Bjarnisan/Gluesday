/**
 * The advent calendar as somebody made it with a knife, for a photo: the card with its numbers glued on, a sheet of brown paper with the
 * surprises behind it, and doors cut through the card. A quarter of them stand open, the first days of the countdown: which ones and how
 * far never depends on today, so the same card gives the same photo. Doors, numbers and surprises are those of the calendar that is sent
 * (make.ts).
 */
import type { Engine } from '../engine/Engine';
import { adventOf, isChristmas, targetDay, todayDay } from '../model/advent';
import { asRectangle } from '../model/cardShapes';
import { createShapeLayer, createTextLayer } from '../model/factory';
import type { Layer, Project } from '../model/types';
import { rng, type DoorPlan } from './layout';
import { cutOutsOf, inside, numberLayers } from './make';
import { keepClear, planDoors, skillOf } from './plan';
import { wrapLines } from './slips';

export type P2 = [number, number];

/** One piece that swings: a door, or half of a double one. */
export interface CalendarLeaf {
  day: number;
  /** Its corners, mm. */
  poly: P2[];
  /** Its hinge runs from this corner to the next. */
  hinge: number;
  /** How far it stands open, radians. */
  open: number;
}

export interface Calendar {
  /** The card with the numbers on. */
  card: Project;
  /** What is glued behind it. */
  back: Project;
  leaves: CalendarLeaf[];
}

/** So many of the doors stand open. */
export const openDoorsOf = (doors: number): number => Math.max(1, Math.round(doors / 4));

const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** The pieces of a door. */
export function leavesOf(d: Pick<DoorPlan, 'day' | 'hinge' | 'poly'>): Omit<CalendarLeaf, 'open'>[] {
  const [a, b, c, e] = d.poly, day = d.day;
  if (d.hinge === 'double') {
    const top = mid(a, b), foot = mid(e, c);
    return [{ day, poly: [a, top, foot, e], hinge: 3 }, { day, poly: [top, b, c, foot], hinge: 1 }];
  }
  return [{ day, poly: [a, b, c, e], hinge: { top: 0, right: 1, bottom: 2, left: 3 }[d.hinge] }];
}

type Box = [number, number, number, number];
const boxOf = (p: readonly P2[]): Box => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
const meet = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Where a door lies when it is turned right over: beyond its hinge. */
function beyond(l: Omit<CalendarLeaf, 'open'>): Box {
  const [x0, y0, x1, y1] = boxOf(l.poly), w = x1 - x0, h = y1 - y0;
  return ([[x0, y0 - h, x1, y0], [x1, y0, x1 + w, y1], [x0, y1, x1, y1 + h], [x0 - w, y0, x0, y1]] as Box[])[l.hinge];
}

/** Doors stand where somebody's finger left them. Two that would swing into each other both stay up; none hides what is behind another. */
export function leftOpen(doors: readonly DoorPlan[], seed: number, skill: number): CalendarLeaf[] {
  const all = doors.flatMap(leavesOf), open = all.filter((l) => l.day <= openDoorsOf(doors.length));
  return all.map((l, i) => {
    const r = rng(seed + l.day * 409 + i * 31);
    // (a shut door never lies quite flat again after the knife: most stand off a little, a few clearly. Under a perfect hand they lie flat)
    if (!open.includes(l)) return { ...l, open: (0.02 + 0.11 * r() ** 1.5) * Math.max(0, 1 - skill) };
    const mine = beyond(l), others = open.filter((o) => o.day !== l.day);
    const most = others.some((o) => meet(mine, beyond(o))) ? 1.35 : others.some((o) => meet(mine, boxOf(o.poly))) ? 1.6 : 2.55;
    return { ...l, open: Math.min(most, 1.75 + 0.8 * r()) - 0.12 * r() };
  });
}

/** A slip of paper with a few words in felt-tip, inside a box (canvas px). */
function slip(p: Project, words: string, cx: number, cy: number, w: number, h: number, seed: number): Layer[] {
  const k = p.canvas.dpi / 25.4, r = rng(seed), turn = (r() - 0.5) * 0.09, paper = createShapeLayer(p, 'rect', '#f7f0dd'), text = createTextLayer(p, words, { balance: false });
  paper.id = `advent_slip_${seed}`;
  paper.seed = seed >>> 0;
  paper.width = Math.round(w);
  paper.height = Math.round(h);
  paper.transform = { ...paper.transform, x: cx, y: cy, rotation: turn, scale: 1 };
  // (a written letter takes about 0.8 of the height of a capital: fonts/handwriting)
  const [wide, tall] = [(w / k) * 0.86, (h / k) * 0.84];
  let size = Math.min(wide / 4, tall * 0.5), lines = [words];
  for (; size > 1.2; size *= 0.94) {
    lines = wrapLines(words, wide, (s) => s.length * 0.8 * size);
    if (lines.length * 1.6 * size <= tall) break;
  }
  Object.assign(text, { id: `advent_words_${seed}`, seed: (seed + 5) >>> 0, text: lines.join('\n'), written: { v: 1, tool: 'felt' }, sizeMm: size, lineSpacing: 1.6, colorMode: 'single', palette: ['#2a2630'], letterColors: [], backing: 'none' });
  delete text.wrap;
  text.transform = { ...text.transform, x: cx, y: cy, rotation: turn, scale: 1 };
  return [paper, text];
}

/** `e`: an engine of its own that has `project`, all its pieces cut. */
export async function calendarOf(project: Project, e: Engine): Promise<Calendar> {
  const s = adventOf(project), p: Project = { ...asRectangle(project), candle: undefined, opening: undefined }, k = p.canvas.dpi / 25.4, skill = skillOf(p);
  const doors = planDoors(p, s, await keepClear(p, e)), leaves = leftOpen(doors, s.seed, skill), n = openDoorsOf(doors.length);
  // (what the day is only decides whether it is Christmas)
  const made = inside(e, p, doors, k, s, isChristmas(targetDay(s, todayDay())), await cutOutsOf(p));
  // only what one can see: behind a shut door nothing is glued, or it would lie under it as a lump
  const seen = doors.slice(0, n), shown = (l: Layer): boolean => seen.some((d) => l.transform.x / k > d.box[0] && l.transform.x / k < d.box[2] && l.transform.y / k > d.box[1] && l.transform.y / k < d.box[3]);
  const words = seen.flatMap((d) => {
    const says = made.doors[d.day - 1].words, [x0, y0, x1, y1] = d.box.map((v) => v * k);
    return says === undefined ? [] : slip(p, says, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 0.86, (y1 - y0) * 0.82, s.seed + d.day);
  });
  const back: Project = { ...made.day, layers: [...made.day.layers, ...made.lit.layers].filter(shown).concat(words), background: { ...made.day.background, edge: 'clean' } };
  return { card: { ...p, layers: [...p.layers, ...numberLayers(p, doors, k, s.seed).flatMap((x) => [x.disc, x.text])] }, back, leaves };
}
