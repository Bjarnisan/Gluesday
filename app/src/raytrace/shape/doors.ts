/**
 * An open door in a final picture. As with a folded card (standing.ts) nothing has to learn to stand: the door and all that is glued on it is
 * made as a card of its own, lying flat and shut, and only then its bodies are bent up along its crease. The card keeps what lies behind the
 * door. How far it is open and how the paper bows is what the moving card on screen says (mech/left.ts).
 */
import type { Beside } from '../../three/scene3d/photo';
import type { OpenDoor } from '../../mech/left';
import { getPaperType } from '../../model/papers';
import type { LightInfo, RenderInput } from '../../render/contracts';
import { SceneBuilder, type Scene3D } from '../../three/scene3d';
import type { Map3, V3 } from '../../ui/pages/card3d/book';
import type { RtMesh, RtScene } from '../scene';
import { LIFE } from './life';
import { bendBy, leafAt } from './standing';

/** A scored fold in card is no knife edge: this radius on its inside, mm, whatever its thickness (else it would go through itself there). */
const INSIDE_MM = 0.12, MOST_MM = 1.6;

/** The card without the open doors, for everything but the doors themselves. */
export function without(input: RenderInput, doors: readonly OpenDoor[]): RenderInput {
  return doors.length ? only(input, (id) => !doors.some((d) => d.ids.has(id)), true) : input;
}

/** The card with only these layers on it. `card`: also what lies behind it. */
export function only(input: RenderInput, keep: (id: string) => boolean, card: boolean): RenderInput {
  const { candle } = input;
  return {
    ...input,
    layers: input.layers.filter((l) => keep(l.layer.id)),
    // (a window goes through so many layers from below: through so many of those that are left)
    ...(candle && { candle: { ...candle, behind: card ? candle.behind : [], windows: candle.windows.map((w) => ({ ...w, at: input.layers.slice(0, w.at).filter((l) => keep(l.layer.id)).length })) } }),
  };
}

export interface DoorScene {
  door: OpenDoor;
  input: RenderInput;
  scene: Scene3D;
  /** A spot of the shut door (canvas axes, y down) to where it is now. */
  place: Map3;
  /** Radius of the crease on its outside, mm. */
  round: number;
}

/** What each open door is made from. */
export const doorInputs = (input: RenderInput, doors: readonly OpenDoor[]): RenderInput[] => doors.map((door) => only(input, (id) => door.ids.has(id), false));

/** The open doors, each as a flat scene of its own. `card`: the scene of the card without them. `flat`: it is a page of a folding card, which is bent afterwards. */
export function* doorScenes(input: RenderInput, doors: readonly OpenDoor[], card: Scene3D, light: LightInfo, flat = false, beside?: Beside): Generator<void, DoorScene[]> {
  const out: DoorScene[] = [];
  if (!doors.length) return out;
  const { project } = input, paper = project.background.paper, thick = paper.thicknessMm ?? getPaperType(paper.type).thicknessMm;
  const bow = LIFE.bow(project, card.widthMm, card.heightMm), folds = yield* LIFE.folds(project);
  const ground = (x: number, y: number): number => thick + (flat ? 0 : bow.z(x, -y)) + (folds?.at(x, y) ?? 0);
  const inputs = doorInputs(input, doors);
  for (const [i, door] of doors.entries()) {
    const own = inputs[i];
    const made = yield* new SceneBuilder().buildSteps(own, { light, photo: LIFE, flat, beside });
    // (sheets are known by their number: what is not of the door stays in the list, as a film that is not painted)
    const scene: Scene3D = { ...made, sheets: made.sheets.map((s) => (s.layerId && door.ids.has(s.layerId) ? s : { ...s, kind: 'film', material: { ...s.material, decal: null } })) };
    const round = Math.min(MOST_MM, INSIDE_MM + highest(scene, door, ground, -6, 6));
    out.push({ door, input: own, scene, round, place: placeOf(door, ground, round, highest(card, door, ground, -5, 0.5)) });
    yield;
  }
  return out;
}

/** Where a door is, for the frame of a picture: its free edge and the middle of its sides. */
export function outlineOf({ door, place, scene }: DoorScene, then?: Map3): V3[] {
  const { at: [ox, oy], way: [wx, wy], len, wid } = door, o: V3 = [0, 0, 0];
  return [[len + 4, 0], [len, 0.5], [len, -0.5], [0.5 * len, 0.5], [0.5 * len, -0.5]].map(([s, v]): V3 => {
    const p: V3 = [0, 0, 0];
    place(ox + s * wx - v * wid * wy, oy + s * wy + v * wid * wx, scene.cardThicknessMm, 0, 0, 1, p, o);
    then?.(p[0], p[1], p[2], 0, 0, 1, p, o);
    return p;
  });
}

/** How high the pieces of a scene come above the card from `from` to `to` mm beyond the crease of a door. */
export function highest(scene: Scene3D, door: OpenDoor, ground: (x: number, y: number) => number, from: number, to: number): number {
  let up = 0;
  for (const s of scene.sheets.slice(1)) {
    if (s.kind === 'film' || s.id.startsWith('behind/')) continue;
    const p = s.mesh.position;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] - door.at[0], y = -p[i + 1] - door.at[1], a = x * door.way[0] + y * door.way[1];
      if (a > to || a < from || Math.abs(y * door.way[0] - x * door.way[1]) > door.wid / 2) continue;
      up = Math.max(up, p[i + 2] - ground(p[i], -p[i + 1]));
    }
  }
  return up;
}

/** Bends the shut door along its crease. */
export function placeOf(door: OpenDoor, ground: (x: number, y: number) => number, round: number, lift = 0): Map3 {
  const { at: [ox, oy], way: [wx, wy], len } = door, STEP = 0.05, n = Math.ceil((len + 1) / STEP), arc = arcOf(door, round);
  const seg = len / 24, first = door.slope(1e-3);
  // (the player bends it in 24 stiff strips: here the slope goes evenly from the middle of one to the next, and round the crease)
  const slope = (s: number): number => {
    if (s < arc) return (first * Math.max(0, s)) / arc;
    const f = Math.min(23, Math.max(0, s / seg - 0.5)), i = Math.floor(f), a = door.slope((i + 0.5) * seg), b = door.slope((Math.min(23, i + 1) + 0.5) * seg);
    return a + (b - a) * (f - i);
  };
  const S = new Float64Array(n + 1), X = new Float64Array(n + 1), Z = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    S[i] = slope(i * STEP);
    if (!i) continue;
    const m = 0.5 * (S[i] + S[i - 1]);
    X[i] = X[i - 1] + STEP * Math.cos(m);
    Z[i] = Z[i - 1] + STEP * Math.sin(m);
  }
  return (x, y, z, nx, ny, nz, p, o) => {
    const rx = x - ox, ry = y - oy, s = rx * wx + ry * wy;
    if (s <= 0) {
      p[0] = x; p[1] = y; p[2] = z + lift; o[0] = nx; o[1] = ny; o[2] = nz;
      return;
    }
    // (cx, cy: the spot on the crease this one hangs from; over: how high the shut door has it above the card there)
    const cx = x - s * wx, cy = y - s * wy, base = ground(cx, cy), over = z - base;
    const f = Math.min(n, s / STEP), i = Math.min(n - 1, Math.floor(f)), t = f - i, rest = Math.max(0, s - n * STEP);
    const a = S[i] + (S[i + 1] - S[i]) * t, c = Math.cos(a), q = Math.sin(a), out = X[i] + (X[i + 1] - X[i]) * t + rest * c - over * q;
    p[0] = cx + out * wx; p[1] = cy + out * wy; p[2] = base + lift + Z[i] + (Z[i + 1] - Z[i]) * t + rest * q + over * c;
    const na = nx * wx + ny * wy, turned = na * c - nz * q - na;
    o[0] = nx + turned * wx; o[1] = ny + turned * wy; o[2] = na * q + nz * c;
  };
}

/** Length of paper that goes round the crease, mm. */
const arcOf = (d: OpenDoor, round: number): number => Math.max(0.05, round * d.slope(1e-3));

/** Where the mesh of a door needs an edge, mm from the crease: close together round the fold, then every 2 mm or so for the bow. */
export function cuts(d: OpenDoor, round: number): number[] {
  const arc = arcOf(d, round), out: number[] = [], most = d.len + 8;
  for (let i = 0; i <= 10; i++) out.push((arc * i) / 10);
  for (let s = arc, step = arc / 10; s < most; ) {
    step = Math.min(2, step * 1.5);
    out.push((s += step));
  }
  return out;
}

/** The same surface with every triangle cut where it crosses one of the lines `at` (ascending) of `along`. */
export function sliced(m: RtMesh, along: (x: number, y: number) => number, at: readonly number[]): RtMesh {
  const { positions: P, normals: N, uvs: U } = m, count = P.length / 3, s: number[] = new Array(count), EPS = 1e-4;
  for (let i = 0; i < count; i++) s[i] = along(P[3 * i], P[3 * i + 1]);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [], split = new Map<string, number>();
  const get = (a: Float32Array, more: number[], i: number): number => (i < a.length ? a[i] : more[i - a.length]);
  const mid = (a: number, b: number, line: number): number => {
    if (a > b) [a, b] = [b, a];
    const id = `${a},${b},${line}`, old = split.get(id);
    if (old !== undefined) return old;
    const t = (at[line] - s[a]) / (s[b] - s[a]), v = count + pos.length / 3;
    for (let k = 0; k < 3; k++) pos.push(get(P, pos, 3 * a + k) * (1 - t) + get(P, pos, 3 * b + k) * t);
    const n = [0, 1, 2].map((k) => get(N, nor, 3 * a + k) * (1 - t) + get(N, nor, 3 * b + k) * t), l = Math.hypot(n[0], n[1], n[2]) || 1;
    nor.push(n[0] / l, n[1] / l, n[2] / l);
    if (U) for (let k = 0; k < 2; k++) uv.push(get(U, uv, 2 * a + k) * (1 - t) + get(U, uv, 2 * b + k) * t);
    s.push(at[line]);
    split.set(id, v);
    return v;
  };
  const lineIn = (lo: number, hi: number): number => {
    let a = 0, b = at.length;
    while (a < b) { const c = (a + b) >> 1; if (at[c] > lo + EPS) b = c; else a = c + 1; }
    return a < at.length && at[a] < hi - EPS ? a : -1;
  };
  const todo: number[] = [];
  for (let i = 0; i < m.indices.length; i += 3) {
    todo.push(m.indices[i], m.indices[i + 1], m.indices[i + 2]);
    while (todo.length) {
      let c = todo.pop()!, b = todo.pop()!, a = todo.pop()!;
      const line = lineIn(Math.min(s[a], s[b], s[c]), Math.max(s[a], s[b], s[c]));
      if (line < 0) { index.push(a, b, c); continue; }
      const side = (v: number): number => (Math.abs(s[v] - at[line]) <= EPS ? 0 : s[v] > at[line] ? 1 : -1);
      if (side(a) === 0 || side(b) === 0 || side(c) === 0) {
        while (side(a) !== 0) [a, b, c] = [b, c, a];
        const q = mid(b, c, line);
        todo.push(a, b, q, a, q, c);
        continue;
      }
      // (a: alone on its side of the line)
      while (side(b) !== side(c)) [a, b, c] = [b, c, a];
      const p = mid(a, b, line), q = mid(a, c, line);
      todo.push(a, p, q, p, b, c, p, c, q);
    }
  }
  if (!pos.length) return m;
  const join = (a: Float32Array, b: number[]): Float32Array => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  return { ...m, positions: join(P, pos), normals: join(N, nor), ...(U ? { uvs: join(U, uv) } : {}), indices: Uint32Array.from(index) };
}

/** The bodies of a door (fromScene3d, shut and flat; the ground, its first, is left out) where the door is now. `then`: where its page is. */
export function* swing(rt: RtScene, d: DoorScene, then?: Map3): Generator<void, void> {
  const { door, scene } = d, { at: [ox, oy], way: [wx, wy], len } = door, lines = cuts(door, d.round), a: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  const place: Map3 = then ? (x, y, z, nx, ny, nz, p, o) => { d.place(x, y, z, nx, ny, nz, a, n); then(a[0], a[1], a[2], n[0], n[1], n[2], p, o); } : d.place;
  for (const [i, m] of rt.meshes.entries()) {
    // (a cloud of wool is known by its box: it stands stiff where it was glued)
    if (i && rt.materials[m.material].matter !== 'wool') rt.meshes[i] = sliced(m, (x, y) => (x - ox) * wx + (y - oy) * wy, lines);
    if (i % 4 === 3) yield;
  }
  const top = scene.cardThicknessMm;
  yield* bendBy(rt, place, leafAt(place, ox + 0.5 * len * wx, oy + 0.5 * len * wy, top), (x, y) => leafAt(place, x, y, top));
}
