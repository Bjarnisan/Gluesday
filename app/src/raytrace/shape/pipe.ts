/**
 * A pipe cleaner in a final picture: two twisted wires and the fine hairs caught between them, standing out square to them and
 * trimmed to one length, in bundles (craftbox/pipe.ts tufted). No core. `body`: the hairs' deep-coloured lower parts; `hairs`:
 * their pale outer parts. In the other views it is a picture on a relief (craftbox/pipe.ts); from there come its line, kinks and all.
 */
import { finish } from '../../util/steps';
import { PITCH, PITCH_CRISP, squashed, tufted, wireStub } from '../../craftbox/pipe';
import type { YarnLine } from '../../craftbox/sprites';
import { mulberry32 } from '../../util/random';
import type { V3 } from '../../ui/pages/card3d/book';
import type { RtMesh } from '../scene';

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * How thick the hairs of a white or pale pipe cleaner are, mm: by this the shader knows them (matter/body.ts). Its noise filter goes by which way things face, and each of these hairs
 * faces its own way, so it took the grain in white fur for the fur and left it in, as dark specks. Hairs of a deep colour are really that uneven.
 */
export const PALE_FUR = 0.0123;
/** ... and how pale that is: its darkest channel, linear. */
export const isPale = (c: V3): boolean => Math.min(...c) > 0.35;

export interface Buf { p: number[]; n: number[]; i: number[] }

/**
 * A piece of a hair as a flat strip of two triangles, `w` wide at `a`, turned any way about itself (`twist`): a hair is so thin that
 * nobody sees it is not round, and a tube of so many is slow to trace.
 */
function strip(b: Buf, a: V3, z: V3, w: number, w1: number, twist: number): void {
  const way = unit(add(z, a, -1)), u = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(u, way), c = Math.cos(twist), s = Math.sin(twist);
  const across: V3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s], n = cross(across, way), up = n[2] < 0 ? -1 : 1, first = b.p.length / 3;
  for (const [at, wide] of [[a, w], [z, w1]] as const) for (const side of [-0.5, 0.5]) { b.p.push(...add(at, across, side * wide)); b.n.push(n[0] * up, n[1] * up, n[2] * up); }
  b.i.push(first, first + 1, first + 3, first, first + 3, first + 2);
}
const buf = (): Buf => ({ p: [], n: [], i: [] });

/** A round thing along a line of points; `r` at each of them. */
export function tube(b: Buf, line: readonly V3[], r: (k: number) => number, sides: number): void {
  const first = b.p.length / 3;
  line.forEach((at, k) => {
    const way = unit(add(line[Math.min(line.length - 1, k + 1)], line[Math.max(0, k - 1)], -1));
    const a = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), c = cross(a, way);
    for (let s = 0; s < sides; s++) {
      const q = (s * 2 * Math.PI) / sides, d = add([a[0] * Math.cos(q), a[1] * Math.cos(q), a[2] * Math.cos(q)], c, Math.sin(q));
      b.p.push(...add(at, d, r(k)));
      b.n.push(...d);
      if (k) { const v = first + sides * k, j = (s + 1) % sides; b.i.push(v - sides + s, v - sides + j, v + j, v - sides + s, v + j, v + s); }
    }
  });
}

/**
 * A pipe cleaner laid on another does not rest on the tips of its hairs: they give way and pass between one another, and it lies almost on the wire.
 * So much of the lower one's height holds the upper one up. Held up by the tips, short bits twisted round a long one hung in the air and threw
 * their shadows on bare paper.
 */
const HAIRS_HOLD = 0.45;
/** A pipe cleaner's hairs as what lies on them finds them. */
export const givenWay = (m: RtMesh): RtMesh => ({ ...m, positions: m.positions.map((v, i) => (i % 3 === 2 ? v * HAIRS_HOLD : v)) });

/**
 * The hairs of a pipe cleaner that another is pressed onto lie flat under it: without this they poke up through the upper one, which
 * then looks like a smear at the crossing. `lines`: the upper one's; `ground`: what it lies on; `R`: half its width.
 */
export function pressUnder(m: RtMesh, lines: readonly YarnLine[], ground: (x: number, y: number) => number, R: number): void {
  const p = m.positions, reach = 0.9 * R;
  for (const { pts } of lines) for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], dx = pts[k][0] - ax, dy = pts[k][1] - ay, len = dx * dx + dy * dy || 1;
    const x0 = Math.min(ax, ax + dx) - reach, x1 = Math.max(ax, ax + dx) + reach, y0 = Math.min(ay, ay + dy) - reach, y1 = Math.max(ay, ay + dy) + reach;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < reach) p[i + 2] = Math.min(p[i + 2], ground(x, y) + 0.8 * R);
    }
  }
}

/** Hairs for a mm of wire, and how many stand in one small tuft. */
const HAIRS = 520, TUFT = 8;
/** Each hair of a dense one, times as broad: with hairs as thin as before the outer half of a handle let through much of what was behind. Halfway from
 *  those to a fur that is velvet from edge to edge, as the owner chose: what shows of the table through the outer half lies midway between the two. */
const DENSE = 1.52;

/** A wire that hairs stand on: where it is `d` mm along, and where the point of a hair comes to be (given way to what is there). */
export interface FurWire {
  total: number;
  place: (d: number) => { from: V3; along: V3; side: V3; up: V3 };
  settle: (p: V3, from: V3, d: number) => V3;
  /** It stands free (a handle) and is seen from all sides: its hairs lie less in one plane, so that one does not look down on its wire between them; the
   *  fuzz has to give way too. Which of its ends are cut off: trimmed round there. */
  free?: readonly [boolean, boolean];
}
/** How long the hairs are by a cut end, share of the full length. */
export const trimmed = (cut: readonly [boolean, boolean], d: number, total: number, R: number): number => {
  const q = Math.min(1, (cut[0] ? d : Infinity) / (0.7 * R), (cut[1] ? total - d : Infinity) / (0.7 * R));
  return 0.45 + 0.55 * Math.sqrt(q * (2 - q));
};
export interface FurParts { body: Buf; fur: Buf; wire: Buf }
export const furParts = (): FurParts => ({ body: buf(), fur: buf(), wire: buf() });

/** The fur of one wire, and what is seen of the wire in it. `share`: of the hairs of a flat one, each so much wider. */
export const furOn = (...a: Parameters<typeof furOnSteps>): void => finish(furOnSteps(...a));
export function* furOnSteps(w: FurWire, look: { sizeMm: number; seed: number; crisp?: true; dense?: true }, slop: number, rnd: () => number, { body, fur, wire }: FurParts, share = 1): Generator<void, void> {
  const { total, place, settle } = w, R = look.sizeMm / 2, wide = (share === 1 ? 1 : 1 / Math.sqrt(share)) * (look.dense ? DENSE : 1);
  const crisp = !!look.crisp, pitch = (crisp ? PITCH_CRISP : PITCH) * look.sizeMm;
  // very fine hairs, a little wavy, leaning together in small tufts: so many and so thin that at a card's distance none shows by itself
  let tuft = { d: 0, turn: 0, lean: 0 };
  for (let n = 0, all = Math.round(total * HAIRS * share); n < all; n++) {
    if (n % 1200 === 1199) yield;
    if (n % TUFT === 0) tuft = { d: total * rnd(), turn: rnd() * 2 * Math.PI, lean: (rnd() - 0.5) * (0.3 + 0.3 * slop) };
    const twist = rnd() * Math.PI, turn0 = tuft.turn + (rnd() - 0.5) * 0.7, q = tufted(tuft.d + (rnd() - 0.5) * (crisp ? 0.14 : 0.45), turn0, pitch, look.seed, crisp), d = Math.min(total, Math.max(0, q.d)), turn = q.turn;
    const stray = rnd() < 0.004, full = R * (stray ? 1.04 + 0.08 * rnd() : 0.96 + 0.05 * rnd()), off = rnd() - 0.5, ruffle: V3 = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], calm = w.free ? 0.5 : crisp ? 0.4 : 1, lie = w.free ? 0.32 : 0.24;
    const lean = tuft.lean + off * lie, long = w.free ? full * trimmed(w.free, d, total, R) : full;
    const { from, along, side, up } = place(d), flat = 1 - squashed(d, look.seed, slop), out = add([side[0] * Math.cos(turn), side[1] * Math.cos(turn), side[2] * Math.cos(turn)], up, Math.sin(turn) * flat);
    // (at the very ends they fan out over the end)
    const end = Math.max(0, 1 - Math.min(d, total - d) / 0.9);
    const way = add(add(out, along, lean + (d < total / 2 ? -0.4 : 0.4) * end * end), ruffle, 0.2 * calm);
    const wave: V3 = [(rnd() - 0.5) * 0.22 * calm, (rnd() - 0.5) * 0.22 * calm, (rnd() - 0.5) * 0.22 * calm];
    const line = [0.06, 0.5, 1].map((u): V3 => settle(add(add(from, way, long * u), wave, u === 0.5 ? 1 : u === 1 ? -0.3 : 0), from, d));
    strip(body, line[0], line[1], (crisp ? 0.055 : 0.038) * wide, (crisp ? 0.048 : 0.032) * wide, twist);
    strip(fur, line[1], line[2], (crisp ? 0.048 : 0.032) * wide, (crisp ? 0.026 : 0.018) * wide, twist);
  }
  // short fuzz all round the wire, every way: seen from above the hairs that point up or down are end on, and without it the paper
  // showed through the middle as a pale stripe
  // (a dense one has more of it and longer: a dark line showed down the middle)
  for (let n = 0, all = Math.round(total * 130 * share * (look.dense ? 1.65 : 1)); n < all; n++) {
    if (n % 1200 === 1199) yield;
    const d = total * rnd(), { from, along, side, up } = place(d), turn = rnd() * 2 * Math.PI, lean = (rnd() - 0.5) * 2.2, long = R * (look.dense ? 0.35 + 0.29 * rnd() : 0.2 + 0.24 * rnd()), twist = rnd() * Math.PI;
    const way = unit(add(add([side[0] * Math.cos(turn), side[1] * Math.cos(turn), side[2] * Math.cos(turn)], up, Math.sin(turn)), along, lean)), tip = add(from, way, long);
    strip(body, add(from, way, 0.05), w.free ? settle(tip, from, d) : tip, 0.065 * wide, 0.045 * wide, twist);
  }
  // down in the parting, what shows of the twisted wires: a short glint for each half turn (the rest is buried, and left out)
  for (let d = pitch * 0.6, k = 0; d < total - 0.6; d += pitch, k++) {
    const one = mulberry32(look.seed + 977 * k), long = 0.2 + 0.3 * one(), off = (one() - 0.5) * 0.3, high = R * (0.18 + 0.2 * one()), tilt = 0.12 + 0.2 * one();
    if (one() < 0.72) continue;
    tube(wire, [-0.5, 0, 0.5].map((u): V3 => { const { from, side, up } = place(d + u * long); return add(add(from, side, off + tilt * u), up, high); }), (j) => (j === 1 ? 0.1 : 0.06), 5);
  }
}

/** Two strands of bare wire that stick out of a cut end, `long` mm of them, straight on. */
export function bareEnd(b: Buf, at: V3, along: V3, side: V3, up: V3, long: number): void {
  for (const phase of [0, Math.PI]) tube(b, Array.from({ length: 13 }, (_, i): V3 => { const d = (long * i) / 12, w = 5 * d + phase; return add(add(add(at, along, d), side, 0.17 * Math.sin(w)), up, 0.17 * Math.cos(w)); }), () => 0.15, 6);
}

/** `lines` in mm on the card, `slop`: 1 - skill. The same every time for a seed. */
export const pipeMeshes = (...a: Parameters<typeof pipeMeshesSteps>): { body: RtMesh; hairs: RtMesh; wire: RtMesh } => finish(pipeMeshesSteps(...a));
/** pipeMeshes() in small parts. */
export function* pipeMeshesSteps(lines: readonly YarnLine[], look: { sizeMm: number; seed: number; crisp?: true; dense?: true }, slop: number, ground: (x: number, y: number) => number, material: number): Generator<void, { body: RtMesh; hairs: RtMesh; wire: RtMesh }> {
  const R = look.sizeMm / 2, rnd = mulberry32(look.seed), body = buf(), fur = buf(), wire = buf();
  for (const l of lines) {
    if (l.pts.length < 2) continue;
    const at: V3[] = l.pts.map(([x, y], i) => [x, y, ground(x, y) + l.lift[i] + R]);
    // (a wire does not follow a step of what lies under it)
    for (let i = 1; i < at.length; i++) at[i][2] = Math.max(at[i][2], at[i - 1][2] - 0.18);
    for (let i = at.length - 2; i >= 0; i--) at[i][2] = Math.max(at[i][2], at[i + 1][2] - 0.18);
    const s = [0];
    for (let i = 1; i < at.length; i++) s.push(s[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]));
    const total = s[s.length - 1];
    /** The way the wire runs at each point, so that the hairs turn smoothly round a bend. */
    const ways = at.map((_, k) => unit(add(at[Math.min(at.length - 1, k + 1)], at[Math.max(0, k - 1)], -1)));
    const place = (d: number): { from: V3; along: V3; side: V3; up: V3 } => {
      let lo = 1, hi = at.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < d) lo = m + 1; else hi = m; }
      const t = Math.min(1, Math.max(0, (d - s[lo - 1]) / (s[lo] - s[lo - 1] || 1))), along = unit(add(ways[lo - 1], add(ways[lo], ways[lo - 1], -1), t)), side = unit(cross([0, 0, 1], along));
      return { from: add(at[lo - 1], add(at[lo], at[lo - 1], -1), t), along, side, up: cross(along, side) };
    };
    yield* furOnSteps({ total, place, settle: (p) => { p[2] = Math.max(p[2], ground(p[0], p[1]) + 0.05); return p; } }, look, slop, rnd, { body, fur, wire });
    for (const [end, before, k] of [[0, Math.min(at.length - 1, 8), 0], [at.length - 1, Math.max(0, at.length - 9), 1]] as const) {
      const stub = wireStub([at[end][0], at[end][1]], [at[before][0], at[before][1]], look.seed + k, slop);
      for (const phase of [0, Math.PI]) {
        let run = 0;
        const strand: V3[] = [];
        for (let j = 0; j < stub.length - 1; j++) for (let q = 0; q < 5; q++) {
          const [ax, ay] = stub[j], [bx, by] = stub[j + 1], d = Math.hypot(bx - ax, by - ay), u = q / 5, w = (run + d * u) * 5 + phase;
          strand.push([ax + (bx - ax) * u - ((by - ay) / (d || 1)) * 0.17 * Math.sin(w), ay + (by - ay) * u + ((bx - ax) / (d || 1)) * 0.17 * Math.sin(w), at[end][2] + 0.17 * Math.cos(w)]);
          if (q === 4) run += d;
        }
        tube(wire, strand, () => 0.15, 6);
      }
    }
  }
  const mesh = (b: Buf, m: number): RtMesh => ({ positions: Float32Array.from(b.p), normals: Float32Array.from(b.n), uvs: new Float32Array((b.p.length / 3) * 2), indices: Uint32Array.from(b.i), material: m });
  return { body: mesh(body, material), hairs: mesh(fur, material + 1), wire: mesh(wire, material + 2) };
}
