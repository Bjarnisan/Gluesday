/**
 * The careless laced holes of thread and wool in a photo (craftbox/lacedPoke.ts), as places for poked.ts: put into the sheet that lies
 * uppermost there, and into each one under it.
 */
import { lacedPokes } from '../../craftbox/lacedPoke';
import { getPaperType } from '../../model/papers';
import type { Project } from '../../model/types';
import { cardGrain } from '../../holes/drawn';
import type { PlacedHole, PlacedHoles } from '../../holes/whole';
import type { AdapterOptions } from '../fromScene3d';
import type { RtScene } from '../scene';

/** Is there paper of `layer` over (x, y)? */
function under(rt: RtScene, x: number, y: number, not: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const m of rt.meshes) {
    const id = m.layerId, mat = rt.materials[m.material];
    if (id === undefined || out.includes(id) || not.has(id) || mat.film || m.part === 'side' || mat.matter?.startsWith('glue')) continue;
    const P = m.positions, I = m.indices;
    for (let i = 0; i < I.length; i += 3) {
      const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2];
      if (m.normals[a + 2] < 0.5) continue;
      const bx = P[b] - P[a], by = P[b + 1] - P[a + 1], cx = P[c] - P[a], cy = P[c + 1] - P[a + 1], det = bx * cy - cx * by;
      if (Math.abs(det) < 1e-12) continue;
      const v = ((x - P[a]) * cy - cx * (y - P[a + 1])) / det, w = (bx * (y - P[a + 1]) - (x - P[a]) * by) / det;
      if (v >= -1e-5 && w >= -1e-5 && v + w <= 1.00001) { out.push(id); break; }
    }
  }
  return out;
}

/** The holes of the Holes tool (`had`) with those of the sewing and lacing; null: none at all. */
export function withLaced(rt: RtScene, had: PlacedHoles | null, yarn: AdapterOptions['yarn'], project: Project): PlacedHoles | null {
  const sewn = [...(yarn ?? [])].filter(([, y]) => y.holes && (y.look.poor ?? 0) > 0);
  if (!sewn.length) return had;
  const out = new Map<string, PlacedHole[]>([...(had ?? [])].map(([k, v]) => [k, [...v]]));
  const paper = getPaperType(project.background.paper.type), grain = cardGrain(project);
  let any = false;
  // (the thread and yarn themselves are no paper)
  const things = new Set(yarn!.keys());
  for (const [, y] of sewn)
    for (const { poke, m } of lacedPokes(y.holes!(), y.look.poor!, y.look.seed)) {
      const [px, py] = y.to(poke.x, poke.y), [ax, ay] = y.to(poke.x + 1, poke.y), [bx, by] = y.to(poke.x, poke.y + 1);
      const A = ax - px, B = bx - px, C = ay - py, D = by - py, big = Math.sqrt(Math.abs(A * D - B * C)) || 1;
      // (where the needle stands on the card, and the layer's own turn and size)
      const turn: PlacedHole['m'] = [(A * m[0] + B * m[2]) / big, (A * m[1] + B * m[3]) / big, (C * m[0] + D * m[2]) / big, (C * m[1] + D * m[3]) / big];
      under(rt, px, py, things).forEach((id, o) => {
        let list = out.get(id);
        if (!list) out.set(id, (list = []));
        list.push({ poke: { ...poke, x: px, y: py, d: poke.d * big, ...(o ? { o } : {}) }, x: px, y: py, m: turn, grain, fibreMm: paper.tearFiberMm, fuzz: Math.max(0.4, paper.edgeFuzz), film: false });
        any = true;
      });
    }
  return any ? out : had;
}
