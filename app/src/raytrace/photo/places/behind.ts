/**
 * What one sees behind a card that stands: the studio paper it stands on, which goes up in a wide curve without an edge, or a painted wall the table
 * is pushed against. A real surface in the scene, so the card's shadow falls on it and it throws light back onto the card. No lamp stands behind it or
 * in it: what would is moved round the card, in front of it, and gives the card as much as before. Canvas mm, y down, z up. Pure.
 */
import type { RtMaterial, RtMesh, RtScene, RtTexture, V3 } from '../../scene';
import { turned, type Placed } from '../light';
import { linear, unit } from '../things/mesh';
import type { Dice } from './second';
import { add, cross, dot, mul } from './shapes';

export type Behind = 'paper' | 'wall';
/** How far a lamp stays in front of it, mm. */
const LAMP_CLEAR = 120;
/** Half as wide as a roll of studio paper; and as the wall. */
const HALF = 680, WALL = 1500;
/** Points across a strip less one; strips in the curve. */
const COLS = 8, CURVE = 24;

/** Which way is behind the card, for somebody who stands `yaw` degrees round it. */
export const backOf = (yaw: number): V3 => [-Math.sin((yaw * Math.PI) / 180), -Math.cos((yaw * Math.PI) / 180), 0];

export interface Room {
  /** From the middle of the card, along the table, to where it begins to rise; and how wide its curve is (a wall: 0). */
  from: number;
  round: number;
}

/** How far behind the card a lamp reaches, mm (all of it in front: 0 or less). */
const reach = (l: Placed['lamps'][number], mid: V3, back: V3): number => Math.max(...[-1, 1].flatMap((a) => [-1, 1].map((b) => dot(add(add(add(l.center, mid, -1), l.u, a), l.v, b), back))));

/**
 * Makes room for it, and says how much there is. The main light is where the user has it: if that shines from behind, there is nothing behind the
 * card (null). Every other lamp goes round the card until it is clear, in place.
 */
export function roomFor(p: Placed, mid: V3, back: V3, tall: number, kind: Behind, r: Dice): Room | null {
  if (p.suns.some((s) => s.direction[0] * back[0] + s.direction[1] * back[1] > 0.1)) return null;
  const size = Math.min(1.6, Math.max(0.8, tall / 178)), main = p.lamps.find((l) => !l.flash);
  // (a table against a wall: a card stands a hand or two before it, and its shadow falls on it)
  const from = (kind === 'wall' ? 165 + 130 * r('from') ** 1.4 : 210 + 130 * r('from')) * size, round = kind === 'wall' ? 0 : (190 + 150 * r('round')) * size;
  const room = { from, round }, most = from - LAMP_CLEAR;
  if (main && reach(main, mid, back) > most) return null;
  for (const l of p.lamps) {
    if (l === main || l.flash) continue;
    // (the shorter way round, in steps of 3 degrees)
    const go = (by: number): Placed['lamps'][number] => turned({ lamps: [{ ...l }], suns: [] } as unknown as Placed, mid, by).lamps[0];
    for (let i = 0; i <= 60; i++) {
      const to = [1, -1].map((s) => go((s * i * 3 * Math.PI) / 180)).find((x) => reach(x, mid, back) <= most);
      if (to) { if (i) Object.assign(l, to); break; }
    }
  }
  return room;
}

interface Step { out: number; z: number; n: V3; gone: number; /** So much further out for each mm across. */ lean?: number }
/** A surface that is the same all the way across: `steps` from the bottom to the top, 2 x half mm wide. */
function strip(mid: V3, back: V3, steps: readonly Step[], half: number, uv: (across: number, s: Step) => [number, number], material: number): RtMesh {
  const across: V3 = [-back[1], back[0], 0], p: number[] = [], n: number[] = [], t: number[] = [], indices: number[] = [], cols = COLS;
  steps.forEach((s, j) => {
    for (let i = 0; i <= cols; i++) {
      const x = half * ((2 * i) / cols - 1), at = add(add([mid[0], mid[1], 0], back, s.out + (s.lean ?? 0) * x), across, x);
      p.push(at[0], at[1], s.z);
      n.push(...s.n);
      t.push(...uv(x, s));
      if (i < cols && j) { const b = j * (cols + 1) + i, a = b - cols - 1; indices.push(a, b + 1, a + 1, a, b, b + 1); }
    }
  });
  return { positions: Float32Array.from(p), normals: Float32Array.from(n), uvs: Float32Array.from(t), indices: Uint32Array.from(indices), material };
}

/**
 * The axes of something flat that does not lie: across it, and the way it looks (RtMaterial.leaf, as the pages of a card that stands have them). The
 * noise filter tells an edge by a step in height: without them it smooths each row of the picture by itself, and a wall looks like brushed metal.
 */
const ownAxes = (across: V3, n: V3, at: V3): number[] => [across, cross(n, across), n].flatMap((a) => [...a, -dot(a, at)]);

/** The curve and the straight part above it, `high` mm in all. floor: height of the table's top; rect: what of the table its picture shows, x, y, width, height. */
export function sweep(mid: V3, back: V3, { from, round }: Room, high: number, floor: number, rect: readonly number[], material: number): RtMesh {
  const steps: Step[] = [], up = Math.max(60, high - round), across: V3 = [-back[1], back[0], 0];
  // (a hair above the table where it begins, so that no ray has to choose between the two)
  for (let i = 0; i <= CURVE; i++) {
    const a = ((i / CURVE) * Math.PI) / 2;
    steps.push({ out: from + round * Math.sin(a), z: floor + 0.03 + round * (1 - Math.cos(a)), n: [-back[0] * Math.sin(a), -back[1] * Math.sin(a), Math.cos(a)], gone: from + round * a });
  }
  const last = steps[CURVE], turned = (t: number): number => { const m = ((t % 2) + 2) % 2; return m > 1 ? 2 - m : m; };
  for (let i = 1; i <= 6; i++) steps.push({ ...last, z: last.z + (up * i) / 6, gone: last.gone + (up * i) / 6 });
  return strip(mid, back, steps, HALF, (x, s) => { const q = add(add([mid[0], mid[1], 0], back, s.gone), across, x); return [turned((q[0] - rect[0]) / rect[2]), turned((q[1] - rect[1]) / rect[3])]; }, material);
}

/** Lets the table (its first mesh is all of it, table.ts layTable) go up behind the card. */
export function riseBehind(rt: RtScene, mid: V3, back: V3, room: Room, high: number, rect: readonly number[]): void {
  // (the tilt of the paper is drawn for a table; upright and out of focus only its colour counts)
  const { skin: _, ...look } = rt.materials[0], all = sweep(mid, back, room, high, rt.meshes[0].positions[2] + 0.02, rect, 0), { positions: p, normals: n, indices } = all;
  // (each strip of the curve is nearly flat, and has axes of its own; what is straight above it shares them)
  const row = 6 * COLS, at = (a: Float32Array, i: number): V3 => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
  for (let j = 0; j <= CURVE; j++) {
    const a = j * (COLS + 1), b = a + COLS + 1, up = j < CURVE ? unit(add(at(n, a), at(n, b))) : at(n, a);
    const leaf = ownAxes(unit(add(at(p, a + COLS), at(p, a), -1)), up, at(p, a));
    rt.meshes.push({ ...all, indices: indices.slice(j * row, j < CURVE ? (j + 1) * row : undefined), material: rt.materials.push({ ...look, roughness: 0.66, f0: 0.024, leaf }) - 1 });
  }
}

/** What people paint a wall with: mostly some white, else a dull colour. (More of the light ones: a colourful wall is what one looks at.) */
const PAINT = ['#ddd6c9', '#d6cfc2', '#dad7d0', '#cbc2b2', '#c0b4a1', '#b3b8ad', '#a9b4ba', '#b99f8b', '#6f7a72'];

/** Paint from a roller, seen from a metre: grain a few mm wide, broad patches where it went over twice, a few marks. 2 x WALL mm wide, `high` mm. */
export function painted(high: number, r: Dice): RtTexture {
  const MM = 1.5, width = Math.round((2 * WALL) / MM), height = Math.max(8, Math.round(high / MM)), data = new Uint8Array(width * height * 4);
  const c = linear(PAINT[Math.floor(r('paint') * PAINT.length)]), seed = Math.floor(1e6 * r('grain'));
  const h = (x: number, y: number): number => { let v = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const soft = (x: number, y: number): number => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  const marks = Array.from({ length: 7 }, (_, i) => ({ x: r(`mx${i}`) * width, y: r(`my${i}`) * height, s: 6 + 32 * r(`ms${i}`) ** 2, wide: 0.4 + 1.2 * r(`mw${i}`), k: -0.05 * r(`mk${i}`) }));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let k = 1 + 0.016 * (h(x, y) - 0.5) + 0.045 * (soft(x / 1.7, y / 2.2) - 0.5) + 0.022 * (soft(x / 66 + 9, y / 190) - 0.5) + 0.05 * (soft(x / 380 + 3, y / 310 + 5) - 0.5);
    for (const m of marks) { const d = ((x - m.x) / (m.s * m.wide)) ** 2 + ((y - m.y) / m.s) ** 2; if (d < 6) k += m.k * Math.exp(-d); }
    const o = 4 * (y * width + x);
    for (let n = 0; n < 3; n++) { const v = Math.min(1, c[n] * k); data[o + n] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); }
    data[o + 3] = 255;
  }
  return { width, height, data };
}

/** In this share of the pictures with a wall a strip of wood runs along its foot. */
const STRIPS = 0.45;
/** What it is painted with: some white, more often glossier than the wall. */
const TRIM = ['#e4e0d8', '#dedbd4', '#d5cfc3', '#8d7358'];

/** That strip: its front, its top, and between them an edge that was broken with sandpaper and catches the light. */
function edging(mid: V3, back: V3, out: number, deep: number, floor: number, high: number, add_: (m: RtMaterial) => number, r: Dice): RtMesh[] {
  const color = linear(TRIM[Math.floor(r('trim') * TRIM.length)]), across: V3 = [-back[1], back[0], 0], n: V3 = [-back[0], -back[1], 0], R = 1.6;
  const at = (o: number, z: number): V3 => [mid[0] + back[0] * o, mid[1] + back[1] * o, z], face = (a: readonly [number, number], b: readonly [number, number], na: V3, nb: V3): RtMesh => {
    const up = unit(add(na, nb)), look: RtMaterial = { color, transmit: 0, thicknessMm: 1, roughness: 0.42, f0: 0.035, tooth: 0, leaf: ownAxes(across, up, at(...a)) };
    return strip(mid, back, [{ out: a[0], z: a[1], n: na, gone: 0 }, { out: b[0], z: b[1], n: nb, gone: 1 }], WALL, () => [0.5, 0.5], add_(look));
  };
  // (front, a quarter round in three steps, top)
  const ring = [0, 1, 2, 3].map((k) => { const a = (k * Math.PI) / 6; return { p: [out + R * (1 - Math.cos(a)), floor + high - R + R * Math.sin(a)] as const, n: add(mul(n, Math.cos(a)), [0, 0, 1], Math.sin(a)) }; });
  return [face([out, floor], ring[0].p, n, n), ...[0, 1, 2].map((k) => face(ring[k].p, ring[k + 1].p, ring[k].n, ring[k + 1].n)), face(ring[3].p, [out + deep, floor + high], [0, 0, 1], [0, 0, 1])];
}

/** Puts a wall behind the card, `high` mm. The table does not quite touch it, nor stand quite straight before it: a dark gap, a mm or two at the card and wider to one side. */
export function wallBehind(rt: RtScene, mid: V3, back: V3, { from }: Room, high: number, r: Dice): void {
  const floor = rt.meshes[0].positions[2], n: V3 = [-back[0], -back[1], 0], look: RtMaterial = { color: [1, 1, 1], texture: rt.textures.push(painted(high, r)) - 1, transmit: 0, thicknessMm: 1, roughness: 0.62, f0: 0.02, tooth: 0 };
  look.leaf = ownAxes([-back[1], back[0], 0], n, [mid[0] + back[0] * from, mid[1] + back[1] * from, floor]);
  const steps = [0, 0.25, 0.5, 0.75, 1].map((k): Step => ({ out: from, z: floor + (high - floor) * k, n, gone: k }));
  rt.meshes.push(strip(mid, back, steps, WALL, (x, s) => [(x / WALL + 1) / 2, 1 - s.gone], rt.materials.push(look) - 1));
  // (now and then a painted strip of wood runs along its foot, as behind a worktop)
  const deep = r('strip') < STRIPS ? 12 + 8 * r('strip deep') : 0;
  if (deep) rt.meshes.push(...edging(mid, back, from - deep, deep, floor, 34 + 36 * r('strip high') ** 1.5, (m) => rt.materials.push(m) - 1, r));
  const wide = 1.2 + 2.4 * r('gap') ** 2, lean = (r('lean') - 0.5) * 0.009;
  const gap: Step[] = [{ out: from - deep - wide, z: floor + 0.06, n: [0, 0, 1], gone: 0, lean }, { out: from - deep + 1, z: floor + 0.06, n: [0, 0, 1], gone: 1 }];
  rt.meshes.push(strip(mid, back, gap, WALL, () => [0.5, 0.5], rt.materials.push({ color: [0.012, 0.011, 0.01], transmit: 0, thicknessMm: 1, roughness: 0.9, f0: 0.01, tooth: 0 }) - 1));
}
