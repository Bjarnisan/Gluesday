/**
 * What stands on an open pop-up card in a final picture. The card is a folded one (standing.ts), opened so far; each piece and each strip of paper
 * that holds it is made as a flat card of its own (popup/photo.ts says which) and put where it goes: a piece side by side with the back wall,
 * a strip round its folds. Neither is a board: where its foot and its strip hold it a piece stands as it should, above that it curls and turns
 * by a few degrees, and a strip bows a little on its way.
 */
import type { Beside } from '../../three/scene3d/photo';
import type { Riser, Way } from '../../popup/photo';
import type { LightInfo, RenderInput } from '../../render/contracts';
import { styleDefaultOf } from '../../model/pieceDefaults';
import { SceneBuilder, type Scene3D } from '../../three/scene3d';
import { hashSeed } from '../../util/random';
import type { Map3, V3 } from '../../ui/pages/card3d/book';
import type { RtScene } from '../scene';
import { only, sliced } from './doors';
import { LIFE } from './life';
import { bendBy, leafAt, type Pages } from './standing';

export interface RiserScene {
  riser: Riser;
  input: RenderInput;
  scene: Scene3D;
}

/** What each riser is made from. */
export const riserInputs = (risers: readonly Riser[], inputs: readonly RenderInput[]): RenderInput[] => risers.map((riser, i) => {
  const ids = new Set(riser.ids), all = only(inputs[i], (id) => ids.has(id), false);
  // (nothing is under a strip: it is one of many in its card, all in one place)
  return riser.kind === 'piece' ? all : { ...all, layers: all.layers.map((l) => ({ ...l, baseHeightMm: 0 })) };
});

/** The risers as flat scenes. `inputs[i]`: what riser i is cut from. */
export function* riserScenes(risers: readonly Riser[], inputs: readonly RenderInput[], light: LightInfo, beside?: Beside): Generator<void, RiserScene[]> {
  const out: RiserScene[] = [];
  const made = riserInputs(risers, inputs);
  for (const [i, riser] of risers.entries()) {
    const ids = new Set(riser.ids), input = made[i];
    const flat = yield* new SceneBuilder().buildSteps(input, { light, photo: LIFE, flat: true, beside });
    out.push({ riser, input, scene: { ...flat, sheets: flat.sheets.map((s) => (s.layerId && ids.has(s.layerId) ? s : { ...s, kind: 'film', material: { ...s.material, decal: null } })) } });
    yield;
  }
  return out;
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** The wall and the floor as one stands before them: along the fold, up the wall, over the floor to the viewer. World axes (y down). */
export interface Corner {
  across: V3;
  up: V3;
  front: V3;
  /** A spot on the floor: from the card's left side, from the fold. */
  floor(x: number, a: number): V3;
  /** A spot on the wall: from the card's left side, over the fold. */
  wall(x: number, up: number): V3;
}

/** `W`, `H`: a page, mm; `t`: its board. */
export function cornerOf(place: Pages<Map3>, W: number, H: number, t: number): Corner {
  const at = (page: 'inside-left' | 'inside-right', x: number, y: number): V3 => { const p: V3 = [0, 0, 0]; place[page](x, y, t, 0, 0, 1, p, [0, 0, 0]); return p; };
  const across = unit(add(at('inside-right', 0.9 * W, 0.5 * H), at('inside-right', 0.1 * W, 0.5 * H), -1));
  const square = (v: V3): V3 => unit(add(v, across, -dot(v, across)));
  return { across, up: square(add(at('inside-left', W / 2, 0.15 * H), at('inside-left', W / 2, 0.85 * H), -1)), front: square(add(at('inside-right', W / 2, 0.85 * H), at('inside-right', W / 2, 0.15 * H), -1)), floor: (x, a) => at('inside-right', x, a), wall: (x, up) => at('inside-left', x, H - up) };
}

/** Paper does not lie closer to paper, mm; inside radius of a fold in a strip. */
const NEAR = 0.04, INSIDE_MM = 0.15;
const ANGLE: Record<Way, (open: number) => number> = { up: (o) => o, front: () => 0, down: (o) => o - Math.PI, back: () => -Math.PI };

export interface RiserPlace {
  place: Map3;
  /** Where its mesh needs edges, along x of its own scene, mm. */
  cuts: number[];
  /** And along y. */
  rows?: number[];
  /** Spots of it that must be in the picture. */
  points: V3[];
  /** The middle of it, in its own scene. */
  mid: [number, number];
}

/** How far the top of a piece curls over from where it is held, and how far its sides turn, degrees: by the best hands, and as much more by the clumsiest. */
const CURL = [1.2, 5.5], TURN = [0.6, 3.5];
/** How high a strip bows up or down on its way, against its length. */
const BOW = [0.006, 0.022];

/** The bend of a piece, mm towards the viewer, `x` mm from its middle and `up` mm over its foot; and its two slopes. `held`: how high a strip holds it. */
export type Bend = (x: number, up: number) => [number, number, number];
export function bendOf(id: string, w: number, h: number, held: number, skill: number): Bend {
  const dice = (k: string): number => hashSeed(id, 'stands', k) / 4294967296, by = ([least, more]: readonly number[], k: string): number => ((least + more * (1 - skill)) * (0.5 + dice(k)) * Math.PI) / 180;
  const free = Math.max(1, h - held), curl = (by(CURL, 'curl') * (dice('way') < 0.7 ? 1 : -1)) / free, turn = (by(TURN, 'turn') * (dice('side') < 0.5 ? 1 : -1)) / free ** 2, sides = (by(TURN, 'sides') * (dice('over') < 0.5 ? 1 : -1)) / Math.max(1, w / 2) / Math.max(1, h);
  return (x, up) => {
    // (its foot is glued down flat; a strip holds its middle)
    const v = Math.max(0, up - held), u = Math.max(0, up);
    return [(curl * v * v) / 2 + turn * x * v * v + (sides * x * x * u) / 2, turn * v * v + sides * x * u, curl * v + 2 * turn * x * v + (up > 0 ? (sides * x * x) / 2 : 0)];
  };
}
const skillOf = (r: RiserScene['input']['project']): number => Math.min(1, Math.max(0, r.pieceDefaults?.skill ?? styleDefaultOf(r.styleId, 'skill')));

/** `among`: all that stands there: which strips hold a piece. Without `project` it is stiff. */
export function placeRiser(r: Riser, c: Corner, scene: Pick<Scene3D, 'cardThicknessMm' | 'sheets'>, among: readonly Riser[] = [], project?: RiserScene['input']['project']): RiserPlace {
  const t = scene.cardThicknessMm;
  if (r.kind === 'piece') {
    const o = c.floor(r.x, r.a), n = cross(c.up, c.across), [fx, fy] = r.foot;
    // (a strip from behind is glued to it up to where it turns, a post all the way up)
    const held = Math.max(0, ...among.map((q) => (q.kind !== 'strip' || q.to === 'floor' || Math.abs((q.to ?? q.from).a - r.a) > 0.01 || Math.abs(q.x - r.x) > r.w / 2 ? 0 : q.from.up + (q.to ? q.runs[0] : 0))));
    // (a card that is nearly shut presses it flat)
    const free = project ? bendOf(`${project.id} ${r.ids[0]}`, r.w, r.h, Math.min(held, 0.8 * r.h), skillOf(project)) : null, much = Math.min(1, Math.acos(Math.min(1, Math.max(-1, dot(c.up, c.front)))) / 1.2);
    const bend: Bend = (x, up) => { const b = free?.(x, up) ?? [0, 0, 0]; return [b[0] * much, b[1] * much, b[2] * much]; };
    // (n looks at the viewer)
    const spot = (x: number, y: number, z: number): V3 => add(add(add(o, c.across, x - fx), c.up, fy - y), n, z - t + bend(x - fx, fy - y)[0]);
    const place: Map3 = (x, y, z, nx, ny, nz, p, q) => {
      const [d, dx, du] = bend(x - fx, fy - y), h = z - t, l = 1 / Math.hypot(1, dx, du), a = nx - dx * nz, b = -ny - du * nz, k = nz + dx * nx - du * ny, m = 1 / (Math.hypot(a, b, k) || 1);
      for (let i = 0; i < 3; i++) {
        // (what lies on it leans with it)
        p[i] = o[i] + c.across[i] * (x - fx - dx * h * l) + c.up[i] * (fy - y - du * h * l) + n[i] * (d + h * l);
        q[i] = (c.across[i] * a + c.up[i] * b + n[i] * k) * m;
      }
    };
    // (enough edges to bend by)
    return { place, cuts: project ? Array.from({ length: 15 }, (_, i) => fx + r.w * ((i + 1) / 16 - 0.5)) : [], rows: project ? Array.from({ length: 23 }, (_, i) => fy - r.h * (1 - (i + 1) / 24)) : [], points: [spot(fx - r.w / 2, fy - r.h, t), spot(fx + r.w / 2, fy - r.h, t)], mid: [fx, fy - r.h / 2] };
  }
  // the plane it runs in: forward, and square to that on the side of the wall
  const e1 = c.front, e2 = unit(add(c.up, e1, -dot(c.up, e1))), open = Math.atan2(dot(c.up, e2), dot(c.up, e1));
  let high = 0;
  for (const s of scene.sheets) if (s.kind === 'paper') for (let i = 2; i < s.mesh.position.length; i += 3) high = Math.max(high, s.mesh.position[i] - t);
  const angle = r.ways.map((w) => ANGLE[w](open)), round = Math.min(1.4, high + INSIDE_MM), dir = (a: number): [number, number] => [Math.cos(a), Math.sin(a)];
  // (2D from here: e1, e2 from the fold; the coloured side of the strip looks to the left of the way it goes)
  // (the floor bends up to its fold: measured from where it is flat)
  const far = Math.max(12, r.to && r.to !== 'floor' ? r.to.a : r.from.a), o = add(c.floor(r.x, far), e1, -far), along = dir(open), w0 = add(c.wall(r.x, r.from.up), o, -1);
  const on0: [number, number] = r.from.a ? [r.from.a + along[0] * r.from.up, along[1] * r.from.up] : [dot(w0, e1), dot(w0, e2)];
  const start: [number, number] = [on0[0] + Math.sin(angle[0]) * NEAR, on0[1] - Math.cos(angle[0]) * NEAR];
  const runs = [...r.runs];
  const walk = (): { s: number; a: number; bend: number }[] => {
    // bend: the arc to the next run, its length
    let s = 0;
    return angle.map((a, i) => { const was = s, bend = i + 1 < angle.length ? round * Math.abs(angle[i + 1] - a) : 0; s += runs[i] + bend; return { s: was, a, bend }; });
  };
  const end = (): [number, number] => {
    let [x, y] = start;
    angle.forEach((a, i) => {
      x += runs[i] * Math.cos(a); y += runs[i] * Math.sin(a);
      if (i + 1 === angle.length) return;
      // (it always turns to the right: the middle of the arc lies there)
      const b = angle[i + 1];
      x += round * (Math.sin(a) - Math.sin(b)); y += round * (Math.cos(b) - Math.cos(a));
    });
    return [x, y];
  };
  if (r.gives !== undefined && r.to) {
    const last = angle[angle.length - 1], n = [-Math.sin(last), Math.cos(last)], [x, y] = end(), goal: [number, number] = r.to === 'floor' ? [0, 0] : [r.to.a, 0], g = angle[r.gives], per = Math.cos(g) * n[0] + Math.sin(g) * n[1];
    if (Math.abs(per) > 0.2) runs[r.gives] = Math.max(0.1, runs[r.gives] + ((goal[0] - x) * n[0] + (goal[1] - y) * n[1] - NEAR) / per);
  }
  const legs = walk(), across = c.across, bow = project ? (BOW[0] + BOW[1] * (1 - skillOf(project))) * (2 * (hashSeed(project.id, r.ids[0], 'bow') / 4294967296) - 1) : 0;
  const on = (s: number): { x: number; y: number; a: number } => {
    let [x, y] = start;
    for (const [i, l] of legs.entries()) {
      const run = i + 1 === legs.length ? Infinity : runs[i], u = Math.min(s - l.s, run);
      x += u * Math.cos(l.a); y += u * Math.sin(l.a);
      if (s - l.s <= run) {
        // (flat at both ends, where it is glued)
        const k = r.ways[i] === 'front' && u > 0 && run < Infinity ? u / run : 0, up = k ? bow * run * Math.sin(Math.PI * k) ** 2 : 0;
        return { x: x - Math.sin(l.a) * up, y: y + Math.cos(l.a) * up, a: l.a + (k ? Math.atan(bow * Math.PI * Math.sin(2 * Math.PI * k)) : 0) };
      }
      const w = Math.min(s - l.s - run, l.bend), b = l.a - w / round;
      x += round * (Math.sin(l.a) - Math.sin(b)); y += round * (Math.cos(b) - Math.cos(l.a));
      if (w < l.bend) return { x, y, a: b };
    }
    return { x, y, a: legs[legs.length - 1].a };
  };
  const [mx, my] = r.mid, left = mx - r.long / 2, turn = dot(cross(e1, e2), across) > 0 ? 1 : -1;
  const place: Map3 = (x, y, z, nx, ny, nz, p, q) => {
    const w = on(x - left), h = z - t - high, cs = Math.cos(w.a), sn = Math.sin(w.a), u = w.x - sn * h, v = w.y + cs * h, side = turn * (my - y), a = cs * nx - sn * nz, b = sn * nx + cs * nz;
    for (let i = 0; i < 3; i++) {
      p[i] = o[i] + e1[i] * u + e2[i] * v + across[i] * side;
      q[i] = e1[i] * a + e2[i] * b - across[i] * turn * ny;
    }
  };
  const cuts = legs.flatMap((l, i) => [...(l.bend ? Array.from({ length: 11 }, (_, k) => left + l.s + runs[i] + (l.bend * k) / 10) : []), ...(bow && r.ways[i] === 'front' ? Array.from({ length: 11 }, (_, k) => left + l.s + (runs[i] * (k + 1)) / 12) : [])]);
  return { place, cuts, points: [], mid: [mx, my] };
}

/** The bodies of a riser (fromScene3d, flat; the ground is left out) where it stands. */
export function* raise(rt: RtScene, r: RiserScene, at: RiserPlace): Generator<void, void> {
  const { place, cuts, rows = [], mid } = at, top = r.scene.cardThicknessMm;
  if (cuts.length) for (const [i, m] of rt.meshes.entries()) if (i && rt.materials[m.material].matter !== 'wool') {
    const by = sliced(m, (x) => x, cuts);
    rt.meshes[i] = rows.length ? sliced(by, (_, y) => y, rows) : by;
    yield;
  }
  yield* bendBy(rt, place, leafAt(place, mid[0], mid[1], top), (x, y) => leafAt(place, x, y, top));
}
