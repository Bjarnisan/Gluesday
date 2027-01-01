/**
 * An advent calendar in a final picture: a card, a second sheet glued behind it, and doors cut through the first one with a knife. The card is
 * made whole and flat as any card, then cut (leaves.ts), and its doors are bent up like the doors that are glued on a card (doors.ts). The
 * sheets are held together round the rim, and by what is glued between them they stand a little apart in the middle.
 */
import type { Beside } from '../../three/scene3d/photo';
import type { CalendarLeaf } from '../../advent/photo';
import type { OpenDoor } from '../../mech/left';
import type { LightInfo, RenderInput } from '../../render/contracts';
import { SceneBuilder, type Scene3D } from '../../three/scene3d';
import type { Map3, V3 } from '../../ui/pages/card3d/book';
import type { RtScene } from '../scene';
import { highest, outlineOf, placeOf, swing, type DoorScene } from './doors';
import { cutOut, sidesOf } from './leaves';
import { LIFE } from './life';
import { bendBy, leafAt } from './standing';

/** Paper glued to paper, mm; what lies between the sheets lifts the card at most so far; and over so much from the rim. */
const GLUED_MM = 0.05, MOST_MM = 1.1, RIM_MM = 14;
/** Inside radius of a fold in card. */
const INSIDE_MM = 0.12;

/** What is photographed: the doors, and the sheet that is glued behind the card. */
export interface CalendarShot { leaves: readonly CalendarLeaf[]; back: RenderInput }

export interface CalendarScene {
  leaves: readonly CalendarLeaf[];
  /** The sheet behind the card, lying flat. */
  back: { input: RenderInput; scene: Scene3D };
  /** The card and the sheet behind it, from where they were made to where they lie. */
  front: Map3;
  under: Map3;
  /** How high the middle of the card is lifted. */
  lift: number;
  doors: DoorScene[];
  points: V3[];
}

/** One leaf as a door: where its hinge is, which way it goes, how it bows. */
export function doorOf(l: CalendarLeaf): OpenDoor {
  const a = l.poly[l.hinge], b = l.poly[(l.hinge + 1) % l.poly.length], wid = Math.hypot(b[0] - a[0], b[1] - a[1]), side = sidesOf(l.poly)[l.hinge], at: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let way: [number, number] = [-(b[1] - a[1]) / wid, (b[0] - a[0]) / wid];
  if (side.at(at[0] + way[0], at[1] + way[1]) < 0) way = [-way[0], -way[1]];
  const len = Math.max(...l.poly.map((p) => side.at(p[0], p[1])));
  // (held at its hinge, it bends back a little towards where it was cut from: as the calendar on screen has it, advent/player)
  return { id: `leaf ${l.day}`, ids: new Set(), at, way, len, wid, slope: (s) => l.open - 0.4 * Math.min(1, l.open) * Math.min(1, Math.max(0, s / len)) ** 2 };
}

const smooth = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** `card`: the scene of the card, whole. */
export function* calendarScene(input: RenderInput, card: Scene3D, backInput: RenderInput, leaves: readonly CalendarLeaf[], light: LightInfo, beside?: Beside): Generator<void, CalendarScene> {
  const { project } = input, { widthMm: w, heightMm: h, cardThicknessMm: thick } = card, bow = LIFE.bow(project, w, h), folds = yield* LIFE.folds(project);
  const scene = yield* new SceneBuilder().buildSteps(backInput, { light, photo: LIFE, flat: true, beside }), sheet = scene.cardThicknessMm;
  // what is glued between the two sheets, where the card lies on it
  const holes = leaves.map((l) => sidesOf(l.poly));
  let between = 0;
  for (const s of scene.sheets.slice(1)) {
    if (s.kind === 'film' || s.id.startsWith('behind/') || s.id.endsWith('#tissue')) continue;
    const p = s.mesh.position;
    for (let i = 0; i < p.length; i += 3) if (!holes.some((q) => q.every((e) => e.at(p[i], -p[i + 1]) > 0))) between = Math.max(between, p[i + 2] - sheet);
    yield;
  }
  between = Math.min(MOST_MM, between);
  const lift = sheet + GLUED_MM + between, over = (x: number, y: number): number => lift - between * (1 - smooth(Math.min(x, y, w - x, h - y) / RIM_MM));
  const by = (up: (x: number, y: number) => number): Map3 => (x, y, z, nx, ny, nz, p, n) => { p[0] = x; p[1] = y; p[2] = z + up(x, y); n[0] = nx; n[1] = ny; n[2] = nz; };
  const front = by(over), under = by((x, y) => bow.z(x, -y));
  const ground = (x: number, y: number): number => bow.z(x, -y) + (folds?.at(x, y) ?? 0);
  const doors = leaves.map((l): DoorScene => {
    // (the card itself is in the fold: measured from its back)
    const door = doorOf(l), round = INSIDE_MM + Math.max(thick, Math.min(1.6, highest(card, door, ground, -6, 6)));
    return { door, input, scene: card, round, place: placeOf(door, ground, round) };
  });
  return { leaves, back: { input: backInput, scene }, front, under, lift, doors, points: doors.flatMap((d, i) => (leaves[i].open > 0.5 ? outlineOf(d, front) : [])) };
}

/** Cuts the finished card (fromScene3d, flat) and puts everything where it is. Gives the card and its doors; `back` is moved in place. */
export function* openUp(rt: RtScene, back: RtScene, c: CalendarScene): Generator<void, RtScene[]> {
  const cut = yield* cutOut(rt, c.leaves), { front, under } = c, { widthMm: w, heightMm: h, cardThicknessMm: t } = c.back.scene;
  for (const [i, leaf] of cut.entries()) yield* swing(leaf, c.doors[i], front);
  yield* bendBy(rt, front, leafAt(front, w / 2, h / 2, t), (x, y) => leafAt(front, x, y, t));
  yield* bendBy(back, under, leafAt(under, w / 2, h / 2, t), (x, y) => leafAt(under, x, y, t));
  return [rt, ...cut];
}
