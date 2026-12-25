/**
 * A pipe cleaner in a final picture: a packed core, short stiff fibres standing out all round it, and the bare wire at its
 * ends. In the other views it is a picture on a relief (craftbox/pipe.ts); from there come its line, kinks and all.
 */
import { squashed, wireStub } from '../../craftbox/pipe';
import type { YarnLine } from '../../craftbox/sprites';
import { mulberry32 } from '../../util/random';
import type { V3 } from '../../ui/pages/card3d/book';
import type { RtMesh } from '../scene';

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

interface Buf { p: number[]; n: number[]; i: number[] }
const buf = (): Buf => ({ p: [], n: [], i: [] });

/** A round thing along a line of points; `r` at each of them. */
function tube(b: Buf, line: readonly V3[], r: (k: number) => number, sides: number): void {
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

/** `lines` in mm on the card, `slop`: 1 - skill. The same every time for a seed. */
export function pipeMeshes(lines: readonly YarnLine[], look: { sizeMm: number; seed: number }, slop: number, ground: (x: number, y: number) => number, material: number): { body: RtMesh; hairs: RtMesh; wire: RtMesh } {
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
    tube(body, at, (k) => R * 0.42 * (1 - 0.4 * squashed(s[k], look.seed, slop)), 10);
    let i = 1;
    for (let n = 0, all = Math.round(total * 150); n < all; n++) {
      const d = (total * (n + rnd())) / all;
      while (i < at.length - 1 && s[i] < d) i++;
      const span = s[i] - s[i - 1] || 1, t = Math.min(1, Math.max(0, (d - s[i - 1]) / span));
      const from: V3 = add(at[i - 1], add(at[i], at[i - 1], -1), t), along = unit(add(at[i], at[i - 1], -1)), side = unit(cross([0, 0, 1], along)), up = cross(along, side);
      const turn = rnd() * 2 * Math.PI, flat = 1 - squashed(d, look.seed, slop), out = add([side[0] * Math.cos(turn), side[1] * Math.cos(turn), side[2] * Math.cos(turn)], up, Math.sin(turn) * flat);
      const way = unit(add(out, along, (rnd() - 0.5) * (0.5 + 1.2 * slop))), long = R * (0.8 + 0.28 * rnd()), curl: V3 = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
      const line = [0.15, 0.55, 1].map((u): V3 => { const p = add(add(from, way, long * u), curl, 0.35 * u * u * R * 0.5); p[2] = Math.max(p[2], ground(p[0], p[1]) + 0.03); return p; });
      tube(fur, line, (k) => [0.03, 0.022, 0.009][k], 3);
    }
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
