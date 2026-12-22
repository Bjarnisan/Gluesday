/**
 * Things on the table in a photo (the switch in the photo window, off unless asked for): a used pencil, the curls from sharpening it,
 * offcuts of this card's own papers, an end of thread. All of it made here, in code; nothing has a name or a word on it. Which things
 * and where follows from the card, so the same card always gets the same. Loaded only when the switch is on.
 */
import { hash01 } from '../../../render/util';
import { matSdf, type WorkMat } from '../../../render/workSurface';
import type { Project } from '../../../model/types';
import { mulberry32 } from '../../../util/random';
import type { RtCamera, RtMaterial, RtScene, V3 } from '../../scene';
import { ANGLES, aim } from '../camera';
import { crumbs, scrap, shaving, thread } from './bits';
import { linear, stuff, type Body } from './mesh';
import { FLAT, pencil, woodTexture } from './pencil';
import { place, type Footprint, type Ground, type Pose } from './place';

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
}

/** The colours of the card's own pieces, the most used first; its ground when there is nothing on it. */
export function cardColours(p: Project): string[] {
  const count = new Map<string, number>();
  for (const l of p.layers) {
    const c = l.kind === 'shape' && l.fill.kind === 'color' ? l.fill.color : l.kind === 'text' ? (l.palette[0] ?? null) : null;
    if (c && l.visible !== false) count.set(c.toLowerCase(), (count.get(c.toLowerCase()) ?? 0) + 1);
  }
  const out = [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  return out.length ? out : [p.background.color];
}

/** Where a point of the table shows in the first ready picture: the things are placed for that one and stay there for the others. */
export function seenFrom(camera: RtCamera, z: number): (x: number, y: number) => [number, number] {
  const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (x, y) => {
    const d = [x - camera.eye[0], y - camera.eye[1], z - camera.eye[2]], deep = Math.max(1e-6, dot(d, camera.forward));
    return [dot(d, camera.right) / dot(camera.right, camera.right) / deep, dot(d, camera.down) / dot(camera.down, camera.down) / deep];
  };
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
  const ground: Ground = {
    w, h,
    shadow: [-lamp[0] / up, -lamp[1] / up],
    seen: seenFrom(aim(ANGLES[0], w, h, at.top, w > h ? 4 / 3 : 3 / 4, lamp[0]), TABLE),
    under: (x, y, r) => {
      if (!mat) return -1;
      const d = matSdf({ mat }, { x, y });
      return d < -r - 1 ? 1 : d > r + 1 ? -1 : 0;
    },
  };
  const out: Pose[] = [];
  const lay = (things: Thing[]): (Pose | null)[] => {
    const poses = place(rnd, things.map((t) => ({ ...t.foot, cover: [...t.foot.cover] })), {
      ...ground,
      // (what lies there already is in the way)
      under: (x, y, r) => (out.some((o) => o.cover.some((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + r + 1)) ? 0 : ground.under(x, y, r)),
    });
    poses.forEach((p, i) => {
      if (!p) return;
      out.push(p);
      rt.meshes.push(...things[i].body.put(rt.materials, p.x, p.y, TABLE - (mat && !p.mat ? mat.thick : 0), p.turn));
    });
    return poses;
  };

  // the pencil first: it is the longest and needs the most room
  const tool = pencil(rnd, wood), level = rnd() < 0.7 ? 0 : Math.PI / 2;
  const along = Math.ceil(tool.length / 8);
  const [first] = lay([{
    body: tool.body,
    foot: {
      cover: Array.from({ length: along + 1 }, (_, i): [number, number, number] => [(tool.length * i) / along, 0, FLAT + 1]),
      high: 2 * FLAT, face: [tool.length - 4, 0], show: [0.3, 0.7, 0.92], turn: level + (rnd() < 0.5 ? Math.PI : 0), give: 0.45,
    },
  }]);
  // offcuts of the papers this card is made of: their grain and thickness, in its colours
  const paper = rt.materials.find((m) => m.paper && !m.film && !m.flakeMm && !m.coat && !(m.metal && m.metal > 0));
  const like = (colour: string): RtMaterial => {
    const color = linear(colour);
    return paper ? { ...paper, color, texture: undefined, skin: undefined, behind: undefined, print: undefined } : stuff(color, 0.5, 0.04, { thicknessMm: 0.25 });
  };
  const colours = cardColours(project), many = 2 + (rnd() < 0.6 ? 1 : 0);
  lay(Array.from({ length: many }, (_, i): Thing => {
    const bit = scrap(rnd, like(colours[i % colours.length]));
    return { body: bit.body, foot: { cover: bit.cover, high: bit.high, show: [0.6, 1, 1], turn: 0, give: Math.PI } };
  }));
  // a curl or two beside the point of the pencil
  if (first) {
    const tip: [number, number] = [first.x + Math.cos(first.turn) * tool.length, first.y + Math.sin(first.turn) * tool.length];
    lay(Array.from({ length: 3 + (rnd() < 0.5 ? 1 : 0) }, (_, i): Thing => {
      const bit = i ? shaving(rnd, wood, tool.paint) : crumbs(rnd, wood);
      return { body: bit.body, foot: { cover: bit.cover, high: bit.high, show: [0.5, 1, 1], turn: 0, give: Math.PI, by: tip } };
    }));
  }
  if (rnd() < 0.55) {
    const bit = thread(rnd, linear(colours[Math.floor(rnd() * colours.length)]));
    lay([{ body: bit.body, foot: { cover: bit.cover, high: bit.high, show: [0.45, 0.85, 1], turn: 0, give: Math.PI } }]);
  }
  return out;
}
