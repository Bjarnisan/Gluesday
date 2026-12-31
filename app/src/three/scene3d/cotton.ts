/**
 * Cotton wool (craftbox/cotton.ts) as a body in the scene of 3D paper and photos: its dense wad, and the fine fibres on it. It is told apart
 * from a pom-pom, which is made and pressed down the same way (pom.ts), by `pom.wool`. Wool is soft: it lies on what is under it, and sinks
 * a little beside the edge of a paper instead of standing on it like a button.
 */
import { COTTON_FINE, cottonMeshSteps, type cottonMesh, type CottonLook } from '../../craftbox/cotton';
import type { PomPart } from '../../craftbox/pompom';
import type { CraftSite } from './craft';
import { inWorld, linear } from './pom';
import type { Solid3D } from './types';

/** Made once for a look; the last few are kept (a sheep has a dozen; dragging one moves it, and moves it only). */
const made = new Map<string, ReturnType<typeof cottonMesh>>();
const KEEP = 24;

function* shapes(look: CottonLook, photo: boolean): Generator<void, ReturnType<typeof cottonMesh>> {
  // (those for a photo are large and made for one scene: not kept)
  if (photo) return yield* cottonMeshSteps(look, COTTON_FINE.photo);
  const key = JSON.stringify(look);
  let m = made.get(key);
  if (!m) {
    m = yield* cottonMeshSteps(look, COTTON_FINE.live);
    if (made.size >= KEEP) made.delete(made.keys().next().value!);
  } else made.delete(key);
  made.set(key, m);
  return m;
}

/** How finely it is known what the wool lies on, mm; how steeply it goes down beside a step; air under it. */
const CELL = 1.5, STEEP = 0.6, AIR_MM = 0.012, AROUND = [-0.7, -0.35, 0, 0.35, 0.7];
/** What is glued on wool is pushed into it: it comes to lie at this share of its height, and the wool under it is pressed flat (pom.ts pressPoms). */
export const PRESSED = 0.45;

/** How high wool lies over a place in this box of the card, mm. */
export function cottonGround(site: Pick<CraftSite, 'ground'>, x0: number, y0: number, x1: number, y1: number): (x: number, y: number) => number {
  const w = Math.ceil((x1 - x0) / CELL) + 2, h = Math.ceil((y1 - y0) / CELL) + 2, z = new Float32Array(w * h);
  // (the highest round it: a thin strip under it is not missed, and no edge comes up through it)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let top = -Infinity; for (const u of AROUND) for (const v of AROUND) top = Math.max(top, site.ground(x0 + (i + u) * CELL, y0 + (j + v) * CELL)); z[j * w + i] = top; }
  const d = STEEP * CELL, e = d * Math.SQRT2, from = (o: number, i: number, back: number): void => {
    const side = i > 0 ? o - 1 : -1, other = i < w - 1 ? o + 1 : -1, row = o + back * w, on = row >= 0 && row < w * h;
    if (back < 0 ? side >= 0 : other >= 0) z[o] = Math.max(z[o], z[back < 0 ? side : other] - d);
    if (!on) return;
    z[o] = Math.max(z[o], z[row] - d, side >= 0 ? z[row - 1] - e : -Infinity, other >= 0 ? z[row + 1] - e : -Infinity);
  };
  for (let o = 0; o < w * h; o++) from(o, o % w, -1);
  for (let o = w * h - 1; o >= 0; o--) from(o, o % w, 1);
  return (x, y) => {
    const u = Math.min(w - 1.001, Math.max(0, (x - x0) / CELL)), v = Math.min(h - 1.001, Math.max(0, (y - y0) / CELL)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * w + i;
    return (z[o] * (1 - s) + z[o + 1] * s) * (1 - t) + (z[o + w] * (1 - s) + z[o + w + 1] * s) * t;
  };
}

/** `size`: how much larger than made. */
export function* cottonSolids(site: CraftSite, look: CottonLook, size: number, version: string): Generator<void, Solid3D[]> {
  const { layer } = site, color = linear(layer.color), all = yield* shapes(look, !!site.photo), place = inWorld(site, AIR_MM, size);
  const parts = ([['inside', all.inside], ['fur', all.fur]] as [('inside' | 'fur'), PomPart][]).map(([part, m]) => ({ part, m, mesh: place(m) }));
  yield;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { mesh: { position: p } } of parts) for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const lies = cottonGround(site, x0, y0, x1, y1);
  return parts.map(({ part, m, mesh }): Solid3D => {
    const p = mesh.position;
    for (let i = 0; i < p.length; i += 3) p[i + 2] += lies(p[i], p[i + 1]);
    return { id: `${layer.id}#body${part === 'inside' ? '' : '-' + part}`, layerId: layer.id, kind: 'craft', mesh, meshVersion: version, color, roughness: 0.95, opacity: 1, ior: 1.5, pom: { part, shade: m.shade, tinsel: false, wool: true } };
  });
}
