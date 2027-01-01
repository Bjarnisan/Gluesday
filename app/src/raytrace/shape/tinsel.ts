/**
 * A tinsel pipe cleaner in a final picture: the strips of craftbox/tinsel.ts as flat shapes, each a little mirror in its own
 * colour, and the two twisted wires. `body`: the deep strips. `hairs`: those that flash, nearly white. `burnt`: what fire left of either, black.
 */
import { aside } from '../../craftbox/aside';
import { wireStub } from '../../craftbox/pipe';
import { REST, singedStrip, TWIST_MM, WIRE_OFF, WIRE_R, tinselStrips, type Local } from '../../craftbox/tinsel';
import { rng } from '../../craftbox/canvas';
import type { YarnLine } from '../../craftbox/sprites';
import type { V3 } from '../../ui/pages/card3d/book';
import type { RtMesh } from '../scene';
import type { Buf, FurWire } from './pipe';

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const buf = (): Buf => ({ p: [], n: [], i: [] });

/** A round wire along a line of points. */
function tube(b: Buf, line: readonly V3[], r: number, sides: number): void {
  const first = b.p.length / 3;
  line.forEach((at, k) => {
    const way = unit(add(line[Math.min(line.length - 1, k + 1)], line[Math.max(0, k - 1)], -1));
    const a = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), c = cross(a, way);
    for (let s = 0; s < sides; s++) {
      const q = (s * 2 * Math.PI) / sides, d = add([a[0] * Math.cos(q), a[1] * Math.cos(q), a[2] * Math.cos(q)], c, Math.sin(q));
      b.p.push(...add(at, d, r));
      b.n.push(...d);
      if (k) { const v = first + sides * k, j = (s + 1) % sides; b.i.push(v - sides + s, v - sides + j, v + j, v - sides + s, v + j, v + s); }
    }
  });
}

/** The strips of film on one wire, and its two twisted wires. `film`: the deep strips, and those that flash. */
export function filmOn({ total, place, settle }: { total: number; place: FurWire['place']; settle: (p: V3, from: V3, d: number, least?: number) => V3 }, look: { sizeMm: number; seed: number }, slop: number, film: Buf[], wire: Buf, fire?: { char(d: number): number; to: Buf }): void {
  const luck = rng(look.seed + 103);
  for (const whole of tinselStrips(total, look.sizeMm, look.seed, slop)) {
    const left = fire && singedStrip(whole, fire.char(whole.d), [luck(), luck(), luck()]);
    if (left === null) continue;
    const q = left ? { ...whole, line: left.line, wide: left.wide } : whole;
    const f = place(q.d), world = (v: Local): V3 => add(add([f.along[0] * v[0], f.along[1] * v[0], f.along[2] * v[0]], f.side, v[1]), f.up, v[2]);
    const line = q.line.map((v) => settle(add(f.from, world([v[0] - q.d, v[1], v[2]])), f.from, q.d));
    const b = left && left.black > 0.4 ? fire.to : film[q.lot === 2 ? 1 : 0];
    for (let part = 0; part < 3; part++) {
      const a = world(q.across[part]), first = b.p.length / 3, run = unit(add(line[part + 1], line[part], -1));
      let n = unit(cross(run, a));
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      for (const [end, at] of [line[part], line[part + 1]].entries()) for (const side of [-0.5, 0.5]) {
        const v = add(add(at, a, side * q.wide), run, end && part === 2 ? side * q.wide * q.slant * 0.5 : 0);
        // (a strip turned on its edge where it reaches the card stops at it)
        b.p.push(...settle(v, f.from, q.d, 0.02));
        b.n.push(...n);
      }
      b.i.push(first, first + 1, first + 3, first, first + 3, first + 2);
    }
  }
  for (let phase = 0; phase < 2; phase++) {
    let strand: V3[] = [], black = !!fire && fire.char(0) > 0.4;
    for (let d = 0; d <= total; d += 0.2) {
      const { from, side, up } = place(d), w = (2 * Math.PI * d) / TWIST_MM + phase * Math.PI;
      strand.push(add(add(from, side, WIRE_OFF * Math.cos(w)), up, WIRE_OFF * Math.sin(w)));
      // (sooty from here on, or bright again)
      if (fire && strand.length > 1 && fire.char(d) > 0.4 !== black) { tube(black ? fire.to : wire, strand, WIRE_R, 7); strand = [strand[strand.length - 1]]; black = !black; }
    }
    tube(fire && black ? fire.to : wire, strand, WIRE_R, 7);
  }
}

/** `lines` in mm on the card, `slop`: 1 - skill. The same every time for a seed. */
export function tinselMeshes(lines: readonly YarnLine[], look: { sizeMm: number; seed: number; round?: true }, slop: number, ground: (x: number, y: number) => number, material: number): { body: RtMesh; hairs: RtMesh; wire: RtMesh; burnt?: RtMesh } {
  const R = look.sizeMm / 2, film = [buf(), buf()], wire = buf(), black = buf();
  for (const l of lines) {
    if (l.pts.length < 2) continue;
    const at: V3[] = l.pts.map(([x, y], i) => [x, y, ground(x, y) + l.lift[i] + (l.burnt ? l.burnt.rest[i] : R * REST)]);
    // (a wire does not follow a step of what lies under it)
    for (let i = 1; i < at.length; i++) at[i][2] = Math.max(at[i][2], at[i - 1][2] - 0.18);
    for (let i = at.length - 2; i >= 0; i--) at[i][2] = Math.max(at[i][2], at[i + 1][2] - 0.18);
    const s = l.burnt?.was ?? [0], char = l.burnt?.char;
    if (!l.burnt) for (let i = 1; i < at.length; i++) s.push(s[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]));
    const total = s[s.length - 1];
    const ways = at.map((_, k) => unit(add(at[Math.min(at.length - 1, k + 1)], at[Math.max(0, k - 1)], -1)));
    const place = (d: number): { from: V3; along: V3; side: V3; up: V3 } => {
      let lo = 1, hi = at.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < d) lo = m + 1; else hi = m; }
      const t = Math.min(1, Math.max(0, (d - s[lo - 1]) / (s[lo] - s[lo - 1] || 1))), along = unit(add(ways[lo - 1], add(ways[lo], ways[lo - 1], -1), t)), side = unit(cross([0, 0, 1], along));
      return { from: add(at[lo - 1], add(at[lo], at[lo - 1], -1), t), along, side, up: cross(along, side) };
    };
    filmOn({ total, place, settle: look.round ? (p, from, d, least = 0.05) => aside(p, from, d, ground, least) : (p, _from, _d, least = 0.05) => { p[2] = Math.max(p[2], ground(p[0], p[1]) + least); return p; } }, look, slop, film, wire, char && { char: (d) => { let i = 1; while (i < at.length - 1 && s[i] < d) i++; return char[s[i] - d < d - s[i - 1] ? i : i - 1]; }, to: black });
    for (const [end, before, k] of [[0, Math.min(at.length - 1, 8), 0], [at.length - 1, Math.max(0, at.length - 9), 1]] as const) {
      const stub = wireStub([at[end][0], at[end][1]], [at[before][0], at[before][1]], look.seed + k, slop);
      for (const phase of [0, Math.PI]) {
        let run = 0;
        const strand: V3[] = [];
        for (let j = 0; j < stub.length - 1; j++) for (let q = 0; q < 5; q++) {
          const [ax, ay] = stub[j], [bx, by] = stub[j + 1], d = Math.hypot(bx - ax, by - ay), u = q / 5, w = ((run + d * u) * 2 * Math.PI) / TWIST_MM + phase;
          strand.push([ax + (bx - ax) * u - ((by - ay) / (d || 1)) * WIRE_OFF * Math.cos(w), ay + (by - ay) * u + ((bx - ax) / (d || 1)) * WIRE_OFF * Math.cos(w), at[end][2] + WIRE_OFF * Math.sin(w)]);
          if (q === 4) run += d;
        }
        tube(char && char[end] > 0.4 ? black : wire, strand, WIRE_R, 7);
      }
    }
  }
  const mesh = (b: Buf, m: number): RtMesh => ({ positions: Float32Array.from(b.p), normals: Float32Array.from(b.n), uvs: new Float32Array((b.p.length / 3) * 2), indices: Uint32Array.from(b.i), material: m });
  return { body: mesh(film[0], material), hairs: mesh(film[1], material + 1), wire: mesh(wire, material + 2), ...(black.i.length ? { burnt: mesh(black, material + 3) } : {}) };
}
