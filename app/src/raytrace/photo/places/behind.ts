/**
 * What one sees behind a card that stands: the studio paper it stands on, which goes up in a wide curve without an edge. A real surface in the scene,
 * so the card's shadow falls on it and it throws light back onto the card. It never stands between a lamp and the card. Canvas mm, y down, z up. Pure.
 */
import type { RtMesh, RtScene, V3 } from '../../scene';
import type { Placed } from '../light';
import type { Dice } from './second';
import { add, dot } from './shapes';

/** The nearest it may come to the middle of the card (mm), and how far a lamp stays in front of it. */
const NEAREST = 170, LAMP_CLEAR = 120;
/** Half as wide as a roll of studio paper. */
const HALF = 680;

/** Which way is behind the card, for somebody who stands `yaw` degrees round it. */
export const backOf = (yaw: number): V3 => [-Math.sin((yaw * Math.PI) / 180), -Math.cos((yaw * Math.PI) / 180), 0];

export interface Room {
  /** From the middle of the card, along the table, to where it begins to rise; and how wide its curve is. */
  from: number;
  round: number;
}
/** How much room there is before the nearest lamp behind the card; null: too little, somebody lights it from the back. */
export function roomFor(p: Placed, mid: V3, back: V3, tall: number, r: Dice): Room | null {
  const size = Math.min(1.6, Math.max(0.8, tall / 178)), lamps = p.lamps.filter((l) => !l.flash);
  const ends = lamps.flatMap((l) => [-1, 1].flatMap((a) => [-1, 1].map((b) => dot(add(add(add(l.center, mid, -1), l.u, a), l.v, b), back))));
  const free = Math.min(Infinity, ...ends.filter((d) => d > 0)) - LAMP_CLEAR;
  if (p.suns.some((s) => s.direction[0] * back[0] + s.direction[1] * back[1] > 0.1)) return null;
  const from = (210 + 130 * r('from')) * size, round = (190 + 150 * r('round')) * size, k = Math.min(1, free / (from + round));
  return k * from < NEAREST ? null : { from: k * from, round: k * round };
}

/** The curve and the straight part above it, `high` mm in all. floor: height of the table's top; rect: what of the table its picture shows, x, y, width, height. */
export function sweep(mid: V3, back: V3, { from, round }: Room, high: number, floor: number, rect: readonly number[], material: number): RtMesh {
  const across: V3 = [-back[1], back[0], 0], steps: { out: number; z: number; n: V3; gone: number }[] = [];
  // (a hair above the table where it begins, so that no ray has to choose between the two)
  for (let i = 0; i <= 24; i++) {
    const a = ((i / 24) * Math.PI) / 2;
    steps.push({ out: from + round * Math.sin(a), z: floor + 0.03 + round * (1 - Math.cos(a)), n: [-back[0] * Math.sin(a), -back[1] * Math.sin(a), Math.cos(a)], gone: from + round * a });
  }
  const last = steps[24];
  for (let i = 1; i <= 6; i++) steps.push({ ...last, z: last.z + (Math.max(60, high - round) * i) / 6, gone: last.gone + (Math.max(60, high - round) * i) / 6 });
  const p: number[] = [], n: number[] = [], uv: number[] = [], indices: number[] = [], cols = 8, turned = (t: number): number => { const m = ((t % 2) + 2) % 2; return m > 1 ? 2 - m : m; };
  steps.forEach((s, j) => {
    for (let i = 0; i <= cols; i++) {
      const x = HALF * ((2 * i) / cols - 1), at = add(add([mid[0], mid[1], 0], back, s.out), across, x), flat = add(add([mid[0], mid[1], 0], back, s.gone), across, x);
      p.push(at[0], at[1], s.z);
      n.push(...s.n);
      uv.push(turned((flat[0] - rect[0]) / rect[2]), turned((flat[1] - rect[1]) / rect[3]));
      if (i < cols && j) { const b = j * (cols + 1) + i, a = b - cols - 1; indices.push(a, b + 1, a + 1, a, b, b + 1); }
    }
  });
  return { positions: Float32Array.from(p), normals: Float32Array.from(n), uvs: Float32Array.from(uv), indices: Uint32Array.from(indices), material };
}

/** Lets the table (its first mesh is all of it, table.ts layTable) go up behind the card. */
export function riseBehind(rt: RtScene, mid: V3, back: V3, room: Room, high: number, rect: readonly number[]): void {
  // (the tilt of the paper is drawn for a table; upright and out of focus only its colour counts)
  const { skin: _, ...look } = rt.materials[0];
  rt.meshes.push(sweep(mid, back, room, high, rt.meshes[0].positions[2] + 0.02, rect, rt.materials.push({ ...look, roughness: 0.66, f0: 0.024 }) - 1));
}
