/**
 * Things on the table in a photo (the switch in the photo window, off unless asked for): a used pencil, the curls from sharpening it,
 * offcuts of this card's own papers, an end of thread, and the tools this card took (tools.ts). All of it made here, in code; nothing has a name or a word on it. Which things
 * and where follows from the card, so the same card always gets the same. Loaded only when the switch is on.
 */
import { hash01 } from '../../../render/util';
import { matSdf, type WorkMat } from '../../../render/workSurface';
import { groupIndex } from '../../../model/groups';
import { resolveLook } from '../../../model/look';
import type { Project } from '../../../model/types';
import { pxPerMm } from '../../../model/units';
import { mulberry32 } from '../../../util/random';
import type { RtCamera, RtMaterial, RtScene, V3 } from '../../scene';
import { ANGLES, aim, STANDING, type Body as CardBody, type PhotoAngle } from '../camera';
import { crumbs, scrap, shaving, thread, type Bit, type CutEdge } from './bits';
import { brushed, crayon, glueBottle, glueStick, needle, scissors } from './tools';
import { linear, stuff, type Body } from './mesh';
import { FLAT, pencil, woodTexture } from './pencil';
import { fromOutline, outline, place, sliver, type Footprint, type Ground, type Pose } from './place';

/** The table's top under the card (table.ts GAP_MM). */
const TABLE = -0.05;

export interface ThingsAt {
  /** The box the card takes on the table, its corner at 0, 0, and the height of its face. */
  w: number;
  h: number;
  top: number;
  /** The way from the card to the main lamp (any length); none = straight above. */
  lamp?: V3;
  mat: WorkMat | null;
  /** Which camera choice this picture is of (ANGLES, or STANDING for a card that stands); none = the first. */
  angle?: string;
  /** A card that is not one sheet lying there (shape/standing.ts): its points, and the first ready picture of it. */
  stands?: { body: CardBody; angle: PhotoAngle; aspect: number };
}

/** What the card is made of and how: its colours and shapes, and which tools it took. */
export interface CardFacts {
  /** The colours of the card's own pieces, the most used first; its ground when there is nothing on it. */
  colours: string[];
  /** For each colour, a shape cut from it (its offcut has that edge). */
  cuts: CutEdge[];
  scissors: boolean;
  glueStick: boolean;
  glueBottle: boolean;
  drawn: boolean;
  sewn: boolean;
  /** The colour of the thread it is sewn with. */
  thread?: string;
}

export function cardFacts(p: Project): CardFacts {
  const count = new Map<string, number>(), cut = new Map<string, CutEdge>();
  const f: CardFacts = { colours: [], cuts: [], scissors: false, glueStick: false, glueBottle: false, drawn: false, sewn: false };
  const groups = groupIndex(p);
  for (const l of p.layers) {
    if (!groups.visible(l)) continue;
    if (l.kind === 'craft') {
      f.sewn ||= l.craft === 'thread' || !!l.sewn;
      continue;
    }
    if (l.kind !== 'shape' && l.kind !== 'text' && l.kind !== 'image') continue;
    const c = l.kind === 'shape' && l.fill.kind === 'color' ? l.fill.color : l.kind === 'text' ? (l.palette[0] ?? null) : null;
    if (c) {
      count.set(c.toLowerCase(), (count.get(c.toLowerCase()) ?? 0) + 1);
      if (l.kind === 'shape') cut.set(c.toLowerCase(), { kind: l.shape, size: l.width / pxPerMm(p.canvas.dpi) });
    }
    const look = resolveLook(p, l);
    f.scissors ||= look.cut.tool === 'scissors';
    f.glueStick ||= look.glue.type === 'glue-stick';
    f.glueBottle ||= look.glue.type === 'pva';
    if (look.glue.type === 'stitched') {
      f.sewn = true;
      f.thread ??= look.glue.thread ?? '#b3202a';
    }
    f.drawn ||= !!look.paper.marks || (l.kind === 'text' && !!l.written);
  }
  f.colours = [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  if (!f.colours.length) f.colours = [p.background.color];
  f.cuts = f.colours.map((c) => cut.get(c) ?? { kind: 'strip', size: 30 });
  return f;
}

/** Where a point of the table shows in the first ready picture: the things are placed for that one and stay there for the others. */
export function seenFrom(camera: RtCamera, z: number): (x: number, y: number, up?: number) => [number, number] {
  const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (x, y, up = 0) => {
    const d = [x - camera.eye[0], y - camera.eye[1], z + up - camera.eye[2]], deep = Math.max(1e-6, dot(d, camera.forward));
    return [dot(d, camera.right) / dot(camera.right, camera.right) / deep, dot(d, camera.down) / dot(camera.down, camera.down) / deep];
  };
}

/** Where a card that stands or lies open is on the table, with what it hides from the camera: a thing there would be under it or not seen. */
export function covered(points: readonly V3[], eye: V3): [number, number][] {
  return outline(points.flatMap((p): [number, number][] => {
    const k = (eye[2] - TABLE) / (eye[2] - p[2]);
    return p[2] < 0.8 * eye[2] ? [[p[0], p[1]], [eye[0] + (p[0] - eye[0]) * k, eye[1] + (p[1] - eye[1]) * k]] : [[p[0], p[1]]];
  }));
}

interface Thing {
  body: Body;
  foot: Footprint;
}

export function addThings(rt: RtScene, project: Project, at: ThingsAt): Pose[] {
  const { w, h, mat } = at;
  const rnd = mulberry32(Math.floor(hash01(project.id, 'things') * 2 ** 31));
  const wood = rt.textures.push(woodTexture(rnd)) - 1;
  const lamp = at.lamp ?? [0, 0, 1], up = Math.max(0.25 * Math.hypot(...lamp), lamp[2]) || 1;
  const { stands } = at;
  // (a card that stands has its own camera choices, aimed with its body; the first is the one they are placed for)
  const angles = stands?.body.yaw === undefined ? ANGLES : STANDING, first0 = stands ? stands.angle : ANGLES[0];
  const eyeOf = (a: PhotoAngle): RtCamera => aim(a, w, h, at.top, stands ? stands.aspect : w > h ? 4 / 3 : 3 / 4, lamp[0], stands?.body);
  const camera = eyeOf(first0), over = stands && covered(stands.body.points, camera.eye);
  // the near side: beyond the card's edge towards the camera. Only small, light things lie there (and a pencil along the edge).
  const foot: readonly (readonly number[])[] = stands?.body.points ?? [[0, 0], [w, 0], [0, h], [w, h]];
  const mid = [0, 1].map((k) => foot.reduce((s, p) => s + p[k], 0) / foot.length);
  const far = Math.hypot(camera.eye[0] - mid[0], camera.eye[1] - mid[1]) || 1, toward = [(camera.eye[0] - mid[0]) / far, (camera.eye[1] - mid[1]) / far];
  const ahead = (x: number, y: number): number => (x - mid[0]) * toward[0] + (y - mid[1]) * toward[1], edge = Math.max(...foot.map((p) => ahead(p[0], p[1])));
  const ground: Ground = {
    front: { is: (x, y) => ahead(x, y) > edge, along: Math.atan2(toward[0], -toward[1]) },
    w, h,
    from: over && ((x, y) => fromOutline(over, x, y)),
    shadow: [-lamp[0] / up, -lamp[1] / up],
    seen: seenFrom(camera, TABLE),
    under: (x, y, r) => {
      if (!mat) return -1;
      const d = matSdf({ mat }, { x, y });
      return d < -r - 1 ? 1 : d > r + 1 ? -1 : 0;
    },
  };
    // They gather beyond the card and down one side of it (the camera sees most of the table there); the rest stays empty. The
  // lengthy ones go elsewhere only when there is no room.
  const left = rnd() < 0.5;
  const favour = (x: number, y: number): boolean => y < 0 || (left ? x < 0 : x > w);
  const facts = cardFacts(project);
  const out: Pose[] = [];
  // (another camera choice: what is in its picture, and not behind a card that stands)
  const other = angles.slice(1).find((a) => a.id === at.angle), own = other && ((a: PhotoAngle) => {
    const its = eyeOf(a), seen = seenFrom(its, TABLE), hidden = stands && covered(stands.body.points, its.eye);
    return (x: number, y: number, up?: number): [number, number] => (hidden && fromOutline(hidden, x, y) === 0 ? [9, 9] : seen(x, y, up));
  })(other);
  /** `on`: what they may lie on top of; `up`: how high above the table they are put. */
  const lay = (things: Thing[], on: readonly Pose[] = [], up = 0): (Pose | null)[] => {
    const poses = place(rnd, things.map((t) => ({ ...t.foot, cover: [...t.foot.cover] })), {
      ...ground,
      favour,
      // (what lies there already is in the way)
      under: (x, y, r) => (out.some((o) => !on.includes(o) && o.cover.some((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + r + 0.5)) ? 0 : ground.under(x, y, r)),
    });
    poses.forEach((p, i) => {
      if (!p) return;
      out.push(p);
      // (the other cameras see other parts of the table: a tool one of them would show only a sliver of is left out of its picture)
      if (own && things[i].foot.tool && sliver(p.cover, things[i].foot.high, own, ground.shadow)) return;
      rt.meshes.push(...things[i].body.put(rt.materials, p.x, p.y, TABLE + up - (mat && !p.mat ? mat.thick : 0), p.turn));
    });
    return poses;
  };
  const one = (bit: Bit, foot: Omit<Footprint, 'cover' | 'high'>, on?: readonly Pose[], up?: number): Pose | null =>
    lay([{ body: bit.body, foot: { ...foot, cover: bit.cover, high: bit.high } }], on, up)[0];
  const free = (show: [number, number, number]): Omit<Footprint, 'cover' | 'high'> => ({ show, turn: 0, give: Math.PI });

  // the long and the large first: they need the most room
  const tool = pencil(rnd, wood);
  const along = Math.ceil(tool.length / 8);
  const [first] = lay([{
    body: tool.body,
    foot: {
      cover: Array.from({ length: along + 1 }, (_, i): [number, number, number] => [(tool.length * i) / along, 0, FLAT + 1]),
      high: 2 * FLAT, tool: true, front: 'along', face: [tool.length - 4, 0], show: [0.45, 0.7, 0.92], turn: 0, give: Math.PI,
    },
  }]);
  if (facts.scissors) one(scissors(rnd, rt.textures.push(brushed(rnd)) - 1), { ...free([0.45, 0.65, 0.85]), tool: true, front: 'never', face: [0, 0] });
  if (facts.glueStick || facts.glueBottle) one(facts.glueStick ? glueStick(rnd) : glueBottle(rnd), { ...free([0.6, 0.65, 1]), tool: true, front: 'never' });
  // offcuts of the papers this card is made of: their grain and thickness, in its colours, in a small heap
  const paper = rt.materials.find((m) => m.paper && !m.film && !m.flakeMm && !m.coat && !(m.metal && m.metal > 0));
  const like = (colour: string): RtMaterial => {
    const color = linear(colour);
    return paper ? { ...paper, color, texture: undefined, skin: undefined, behind: undefined, print: undefined, leaf: undefined } : stuff(color, 0.5, 0.04, { thicknessMm: 0.25 });
  };
  const many = 2 + (rnd() < 0.6 ? 1 : 0), heap: Pose[] = [];
  for (let i = 0; i < many; i++) {
    const k = i % facts.colours.length, sheet = like(facts.colours[k]);
    // (only the top one has a corner up: nothing may pass through it)
    const bit = scrap(rnd, sheet, facts.cuts[k], i === many - 1 ? 1.5 + 2.5 * rnd() : 0);
    const pose = one(bit, { ...free([0.6, 1, 1]), by: heap.length ? [heap[0].x, heap[0].y] : undefined, spread: 24, only: i > 1 }, heap, i * (Math.max(0.08, sheet.thicknessMm) + 0.06));
    if (pose) heap.push(pose);
  }
  // a curl or two by the point of the pencil
  if (first) {
    const tip: [number, number] = [first.x + Math.cos(first.turn) * tool.length, first.y + Math.sin(first.turn) * tool.length];
    lay(Array.from({ length: 3 + (rnd() < 0.5 ? 1 : 0) }, (_, i): Thing => {
      const bit = i ? shaving(rnd, wood, tool.paint) : crumbs(rnd, wood);
      return { body: bit.body, foot: { cover: bit.cover, high: bit.high, ...free([0.5, 1, 1]), by: tip } };
    }));
  }
  if (facts.drawn) one(crayon(rnd, linear(facts.colours[0])), { ...free([0.6, 0.8, 1]), tool: true, front: 'never' });
  const colour = linear(facts.thread ?? facts.colours[Math.floor(rnd() * facts.colours.length)]);
  if (facts.sewn) {
    // (one thing: the thread runs through the eye of the needle)
    const eye = needle(rnd), tail = thread(rnd, colour, [0, 0.55]);
    tail.body.add(eye.body);
    one({ body: tail.body, cover: [...eye.cover, ...tail.cover], high: tail.high }, { ...free([0.5, 0.85, 1]), face: [-20, 0] });
  } else if (rnd() < 0.45) one(thread(rnd, colour), { ...free([0.45, 0.85, 1]), only: true });
  return out;
}
