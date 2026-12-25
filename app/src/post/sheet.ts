/**
 * The creases of a trip, as a sheet of the kind a crumpled card has (crumple/format.ts): bent corners, soft creases, a slight
 * wave, and corners worn round. Every view draws it already. Pure.
 */
import type { CreaseSheet } from '../crumple/format';
import { makeSheet, onFold, type Fold } from '../crumple/sim';
import { wave } from '../craftbox/goldTear';
import { cornerAt, roll, type Bent, type Trip } from './trip';

/** Mesh: fine enough for a corner 6 mm long. */
const STEP_MM = 1.7;
/** The tip of a dog ear stands up this much more than the plan's number says (a straight-down lamp shows little). */
const LIFT = 1.5;

/** The fold of a dog ear and which side of it is the ear (card mm, y down): d > 0 = towards the corner. */
export function earOf(t: Trip, b: Bent): { x: number; y: number; nx: number; ny: number } {
  const [cx, cy] = cornerAt(t.w, t.h, b.corner);
  const sx = cx ? -1 : 1, sy = cy ? -1 : 1;
  // through (corner + a along x) and (corner + b along y); the normal points back to the corner
  const x = cx + sx * b.a, y = cy, l = Math.hypot(b.a, b.b);
  return { x, y, nx: (-sx * b.b) / l, ny: (-sy * b.a) / l };
}

export function tripSheet(t: Trip, core: number): CreaseSheet {
  const { w, h } = t;
  // (the mesh's own frame: the middle of the card, y up)
  const mm = (x: number, y: number): [number, number] => [x - w / 2, h / 2 - y];
  const ears = t.bent.map((b) => {
    const e = earOf(t, b), l = Math.hypot(b.a, b.b), [x, y] = mm(e.x, e.y);
    const [ex] = cornerAt(w, h, b.corner);
    // along the fold line, from the point on the top or bottom edge to the one on the side
    const dx = (ex ? b.a : -b.a) / l, dy = (b.corner >= 2 ? b.b : -b.b) / l;
    return { ...e, fold: { x, y, dx, dy, bow: 0, from: -1, to: l + 1 } as Fold, sharp: b.sharp, lift: b.lift, len: l };
  });
  const soft = t.creases.map((c) => {
    const [x, y] = mm(c.x, c.y);
    return { ...c, fold: { x, y, dx: c.dx, dy: -c.dy, bow: 0, from: c.from, to: c.to } as Fold };
  });
  const s = makeSheet(w, h, STEP_MM, t.seed | 0, [...ears.map((e) => e.fold), ...soft.map((c) => c.fold)]);
  const n = s.mat.length / 2;
  const z = new Float32Array(n), off = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) {
    const X = s.mat[2 * i] + w / 2, Y = h / 2 - s.mat[2 * i + 1];
    // a slight wave all over: it has been damp and dry again
    let up = (0.12 + 0.55 * t.rough) * (1 + wave(t.seed, 'wx', X / 47) * wave(t.seed, 'wy', Y / 53) + 0.5 * wave(t.seed, 'w2', (X + Y) / 31));
    for (const e of ears) {
      const d = (X - e.x) * e.nx + (Y - e.y) * e.ny;
      if (d > 0) up += d * Math.sin(Math.min(0.6, e.lift * LIFT));
      else up += Math.max(0, 2 + d) * 0.02 * e.sharp;
    }
    for (const c of soft) {
      const s0 = (X - c.x) * c.dx + (Y - c.y) * c.dy, d = Math.abs((Y - c.y) * c.dx - (X - c.x) * c.dy);
      const end = Math.min(1, Math.max(0, Math.min(s0 - c.from, c.to - s0) / 6));
      up += c.up * end * c.sharp * 0.085 * Math.max(0, 9 - d) * (d < 2 ? 1 - (2 - d) / 6 : 1);
    }
    z[i] = up;
    // worn corners: what stood out of a round corner is gone, and the edge is nibbled
    for (let k = 0; k < 4; k++) {
      const r = t.blunt[k], [cx, cy] = cornerAt(w, h, k), u = Math.abs(X - cx), v = Math.abs(Y - cy);
      if (u >= r || v >= r) continue;
      const du = r - u, dv = r - v, far = Math.hypot(du, dv);
      if (far <= r) continue;
      const k2 = (far - r) / far;
      // (inwards: away from the corner)
      off[2 * i] += (cx ? -1 : 1) * du * k2;
      off[2 * i + 1] -= (cy ? -1 : 1) * dv * k2;
    }
    const edge = Math.min(X, w - X, Y, h - Y);
    if (edge < 0.05) {
      const nib = t.rough * Math.max(0, wave(t.seed, 'nib', (X - Y) / 3.1) - 0.35) * 1.1;
      if (X < 0.05) off[2 * i] += nib;
      else if (X > w - 0.05) off[2 * i] -= nib;
      if (Y < 0.05) off[2 * i + 1] -= nib;
      else if (Y > h - 0.05) off[2 * i + 1] += nib;
    }
  }
  const hinges = s.bend.length / 4;
  const peak = new Float32Array(hinges), rest = new Float32Array(hinges);
  const marked = [...ears.map((e) => ({ fold: e.fold, sharp: e.sharp })), ...soft.map((c) => ({ fold: c.fold, sharp: c.sharp * c.up }))];
  for (let k = 0; k < hinges; k++) {
    const a = s.bend[4 * k + 2], b = s.bend[4 * k + 3];
    for (const m of marked) {
      if (!onFold(m.fold, s.mat[2 * a], s.mat[2 * a + 1]) || !onFold(m.fold, s.mat[2 * b], s.mat[2 * b + 1])) continue;
      const v = m.sharp * (0.8 + 0.4 * roll(t.seed, `h${k}`));
      peak[k] = v;
      rest[k] = 0.32 * v;
    }
  }
  return { w, h, mat: s.mat, tris: s.tris, bend: s.bend, z, off, peak, rest, core: { w: 1, h: 1, data: Uint8Array.of(core) }, ruled: true };
}
