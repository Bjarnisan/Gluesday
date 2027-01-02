/**
 * A pipe cleaner or tinsel stem that lies on the card, in 3D paper, as a round body (CraftLayer.stemV): its fur, or its strips of film round two twisted wires, made as
 * those of one that stands (handle.ts) and looked at in the same way (render/pomLook.ts). Its line, kinks and all, is that of its picture and of a photo
 * (raytrace/shape/pipe.ts, tinsel.ts). One that was burnt stays its picture: what the fire left of it, its wires, is only there. In the world: mm, y up.
 */
import { aside } from '../../craftbox/aside';
import { wireStub } from '../../craftbox/pipe';
import { add, cross, unit, type V3 } from '../../craftbox/pompom';
import type { YarnLine } from '../../craftbox/sprites';
import { REST, TWIST_MM, WIRE_OFF, WIRE_R } from '../../craftbox/tinsel';
import { bareEnd, tube, type Buf, type FurWire } from '../../raytrace/shape/pipe';
import { empty, liveOnSteps, liveParts, part } from './handle';
import type { StrandSite } from './strand';
import type { Solid3D } from './types';

/** One with more blades or strips than belong to so many mm has as many, and each broader. */
const WHOLE_MM = 260;
/** The two wires of tinsel, which are seen between its strips: a ring every so many mm. */
const WIRE_MM = 0.55;
/** A wire does not follow a step of what lies under it: no steeper than this from one point of its line to the next, mm. */
const STEEP = 0.18;

/** A line as it lies, `high` over the ground (y down), as a wire that fur stands on. */
function laid({ pts, lift }: YarnLine, to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, high: number, round = false): FurWire & { at: V3[] } {
  const at = pts.map(([a, b], i): V3 => { const [x, y] = to(a, b); return [x, y, ground(x, y) + lift[i] + high]; }), n = at.length, s = [0];
  for (let i = 1; i < n; i++) at[i][2] = Math.max(at[i][2], at[i - 1][2] - STEEP);
  for (let i = n - 2; i >= 0; i--) at[i][2] = Math.max(at[i][2], at[i + 1][2] - STEEP);
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]));
  const ways = at.map((_, k) => unit(add(at[Math.min(n - 1, k + 1)], at[Math.max(0, k - 1)], -1)));
  return {
    at, total: s[n - 1],
    place: (d) => {
      let lo = 1, hi = n - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < d) lo = m + 1; else hi = m; }
      const t = Math.min(1, Math.max(0, (d - s[lo - 1]) / (s[lo] - s[lo - 1] || 1))), along = unit(add(ways[lo - 1], add(ways[lo], ways[lo - 1], -1), t)), side = unit(cross([0, 0, 1], along));
      return { from: add(at[lo - 1], add(at[lo], at[lo - 1], -1), t), along, side, up: cross(along, side) };
    },
    settle: round ? (p, from, d) => aside(p, from, d, ground, 0.03) : (p) => { p[2] = Math.max(p[2], ground(p[0], p[1]) + 0.03); return p; },
  };
}

export function* stemSolids(o: StrandSite): Generator<void, Solid3D[]> {
  const { look, to } = o.strand, tinsel = !!look.tinsel, slop = look.pipe ?? 0, R = look.sizeMm / 2, b = liveParts(), wire = empty(), wires = o.strand.lines().filter((l) => l.pts.length > 1).map((l) => laid(l, to, o.ground, tinsel ? R * REST : R, look.round));
  yield;
  const whole = wires.reduce((a, w) => a + w.total, 0), share = Math.min(1, WHOLE_MM / Math.max(1, whole));
  for (const [i, w] of wires.entries()) {
    yield* liveOnSteps(w, { sizeMm: look.sizeMm, seed: (look.seed + 7919 * i) >>> 0, slop, tinsel, cut: [false, false], share, flat: true }, b);
    yield;
    if (tinsel) for (const phase of [0, Math.PI]) {
      const many = Math.ceil((w.total * share) / WIRE_MM);
      tube(wire, Array.from({ length: many + 1 }, (_, k): V3 => { const d = (w.total * k) / many, { from, side, up } = w.place(d), a = (2 * Math.PI * d) / TWIST_MM + phase; return add(add(from, side, WIRE_OFF * Math.cos(a)), up, WIRE_OFF * Math.sin(a)); }), () => WIRE_R, 4);
      yield;
    }
    // (the bare wire that sticks out of its ends)
    for (const [end, before, k] of [[0, 8, 0], [w.at.length - 1, w.at.length - 9, 1]] as const) {
      const at = w.at[end], from = w.at[Math.min(w.at.length - 1, Math.max(0, before))], stub = wireStub([at[0], at[1]], [from[0], from[1]], look.seed + k, slop), tip = stub[stub.length - 1], along = unit([tip[0] - at[0], tip[1] - at[1], 0]), side = unit(cross([0, 0, 1], along));
      bareEnd(wire, at, along, side, [0, 0, 1], Math.hypot(tip[0] - at[0], tip[1] - at[1]));
    }
  }
  // (y up again, which turns every face round; and as the card under it is bent)
  const up = (q: Buf, shade?: number[]): { mesh: Solid3D['mesh']; shade: Float32Array } => {
    const { shade: light, ...mesh } = part(q, shade), { position: p, normal: n, index: t } = mesh;
    for (let k = 0; k < p.length; k += 3) { p[k + 2] += o.lies(p[k], p[k + 1]); p[k + 1] = -p[k + 1]; n[k + 1] = -n[k + 1]; }
    for (let k = 0; k < t.length; k += 3) [t[k + 1], t[k + 2]] = [t[k + 2], t[k + 1]];
    return { mesh, shade: light };
  };
  const solid = (name: string, mesh: Solid3D['mesh'], more: Partial<Solid3D>): Solid3D => ({ id: `${o.id}#body${name}`, layerId: o.layerId, kind: 'craft', mesh, meshVersion: o.version, color: o.color, roughness: 0.95, opacity: o.opacity, ior: 1.5, ...more });
  const soft = (name: string, which: 'inside' | 'fur' | 'film', q: Buf, light: number[], uv?: number[]): Solid3D => { const m = up(q, light); if (uv) m.mesh.uv = Float32Array.from(uv); return solid(name, m.mesh, { stem: { part: 'body', tinsel, flat: true }, pom: { part: which, shade: m.shade, tinsel }, ...(which === 'film' ? { roughness: 0.3 } : {}) }); };
  yield;
  return [
    ...(tinsel ? [soft('', 'film', b.film, b.shine)] : [soft('', 'inside', b.inside, b.deep), soft('-fur', 'fur', b.fur, b.tones, b.blade)]),
    solid('-wire', up(wire).mesh, { color: tinsel ? [0.6, 0.6, 0.62] : [0.36, 0.36, 0.38], roughness: 0.35, stem: { part: 'wire', tinsel, flat: true } }),
  ];
}
