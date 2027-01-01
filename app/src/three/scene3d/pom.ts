/**
 * A pom-pom (craftbox/pompom.ts) as a body in the scene of 3D paper and photos: a dull inside, its fur, and in a tinsel one the strips of
 * film. A real ball: it is as round from the side as from above. Glue a careless hand used comes from the relief, as with every craft thing (craft.ts).
 */
import { finish } from '../../util/steps';
import { POM_FINE, pomMeshSteps, type pomMesh, type PomLook, type PomPart } from '../../craftbox/pompom';
import type { CraftSite } from './craft';
import type { Sheet3D, Solid3D } from './types';

/** Made once for a look; the last few are kept (dragging one moves it, and moves it only). */
const made = new Map<string, ReturnType<typeof pomMesh>>();
const KEEP = 6;

function* shapes(look: PomLook, photo: boolean): Generator<void, ReturnType<typeof pomMesh>> {
  const key = [look.sizeMm, look.seed, look.slop, look.tinsel, look.fire?.key ?? '', photo].join('|');
  let m = made.get(key);
  if (!m) {
    m = yield* pomMeshSteps(look, POM_FINE[photo ? 'photo' : 'live']);
    if (made.size >= KEEP) made.delete(made.keys().next().value!);
  } else made.delete(key);
  made.set(key, m);
  return m;
}

export const linear = (hex: string): [number, number, number] => [1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];

/** Takes a mesh of a thing's own frame (mm, y down, z up from what it stands on) to where the thing is on the card. */
export function inWorld(site: CraftSite, rest: number, size: number): (m: Pick<PomPart, 'position' | 'normal' | 'index'>) => Solid3D['mesh'] {
  const { at: [a, b, c, d, e, f] } = site, lx = Math.hypot(a, b), ly = Math.hypot(c, d), sx = size, sy = (size * ly) / lx, ux = a / lx, uy = b / lx, vx = c / ly, vy = d / ly;
  // (turned over or not: which way round its triangles go)
  const swap = ux * vy - uy * vx < 0;
  return (m) => {
    const n = m.position.length, position = new Float32Array(n), normal = new Float32Array(n), index = Uint32Array.from(m.index);
    for (let i = 0; i < n; i += 3) {
      const x = m.position[i] * sx, y = m.position[i + 1] * sy, p = m.normal[i], q = m.normal[i + 1];
      position[i] = e + x * ux + y * vx;
      position[i + 1] = f + x * uy + y * vy;
      position[i + 2] = rest + m.position[i + 2] * size;
      normal[i] = p * ux + q * vx;
      normal[i + 1] = p * uy + q * vy;
      normal[i + 2] = m.normal[i + 2];
    }
    if (swap) for (let i = 0; i < index.length; i += 3) { const v = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = v; }
    return { position, normal, index };
  };
}

/** `rest`: how high what it stands on is; `size`: how much larger than made. */
export function* pomSolids(site: CraftSite, look: PomLook, rest: number, size: number, version: string): Generator<void, Solid3D[]> {
  const { layer } = site, color = linear(layer.color), all = yield* shapes(look, !!site.photo), place = inWorld(site, rest, size);
  const put = (part: 'inside' | 'fur' | 'film', m: PomPart): Solid3D => {
    // (a stiff body, all of it: on a bent card it stands on what is highest under it, as a button does)
    return { id: `${layer.id}#body${part === 'inside' ? '' : '-' + part}`, layerId: layer.id, kind: 'craft', mesh: place(m), meshVersion: version, color, roughness: part === 'film' ? 0.3 : 0.95, opacity: 1, ior: 1.5, pom: { part, shade: m.shade, tinsel: look.tinsel, ...(look.fire ? { burnt: true as const } : {}) } };
  };
  return [put('inside', all.inside), put('fur', all.fur), ...(all.film.index.length ? [put('film', all.film)] : [])];
}

/** How finely it is known where a thing lies on a ball, mm. */
const CELL = 0.4;

/** The underside of a mesh over a box: least height for every cell, Infinity where it is not. */
function underside(meshes: readonly { position: Float32Array; index: Uint32Array }[], x0: number, y0: number, w: number, h: number): Float32Array | null {
  const z = new Float32Array(w * h).fill(Infinity);
  let any = false;
  for (const { position: p, index } of meshes) for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]], ax = p[a], ay = p[a + 1], bx = p[b], by = p[b + 1], cx = p[c], cy = p[c + 1];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CELL)), i1 = Math.min(w - 1, Math.floor((Math.max(ax, bx, cx) - x0) / CELL)), j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / CELL)), j1 = Math.min(h - 1, Math.floor((Math.max(ay, by, cy) - y0) / CELL));
    if (i0 > i1 || j0 > j1) continue;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), small = (i1 - i0 < 2 && j1 - j0 < 2) || Math.abs(det) < 1e-9, low = Math.min(p[a + 2], p[b + 2], p[c + 2]);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let v = low;
      if (!small) {
        const x = x0 + (i + 0.5) * CELL - ax, y = y0 + (j + 0.5) * CELL - ay, u = (x * (cy - ay) - (cx - ax) * y) / det, q = ((bx - ax) * y - x * (by - ay)) / det;
        if (u < -0.01 || q < -0.01 || u + q > 1.01) continue;
        v = p[a + 2] + u * (p[b + 2] - p[a + 2]) + q * (p[c + 2] - p[a + 2]);
      }
      if (v < z[j * w + i]) (z[j * w + i] = v), (any = true);
    }
  }
  return any ? z : null;
}

/** pressPomsSteps() at once. */
export const pressPoms = (...a: Parameters<typeof pressPomsSteps>): void => finish(pressPomsSteps(...a));

/** By the mesh of fur as it was made: what lay on it, and what became of it. */
const pressed = new WeakMap<object, { version: string; over: object[]; to: Pick<Solid3D, 'mesh' | 'meshVersion'> | null }>();

/** What is glued on a ball, or on a pipe cleaner that lies, lies in among its strips and presses them down: none comes up through it. The ones it touches are made anew, in place; in small parts, and kept while the same things lie on them. */
export function* pressPomsSteps(sheets: readonly Sheet3D[], solids: Solid3D[], from: ReadonlyMap<string, number>): Generator<void, void> {
  for (const [n, s] of solids.entries()) {
    if (!s.pom || (s.stem && !s.stem.flat) || (s.pom.part === 'inside' && !s.pom.wool)) continue;
    const p = s.mesh.position, own = from.get(s.layerId ?? '') ?? 0;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const later = (q: { layerId: string | null }): boolean => (from.get(q.layerId ?? '') ?? -1) > own;
    const over = [...sheets.filter((q) => later(q) && q.kind !== 'film'), ...solids.filter((q) => later(q) && (!q.stem || (q.stem.flat && !!q.pom)) && q.strand?.part !== 'hairs' && q.skin?.part !== 'fuzz' && !(q.pom && q.pom.part !== 'inside'))].filter((q) => {
      const v = q.mesh.position;
      for (let i = 0; i < v.length; i += 3) if (v[i] > x0 && v[i] < x1 && v[i + 1] > y0 && v[i + 1] < y1) return true;
      return false;
    });
    if (!over.length) continue;
    const had = pressed.get(s.mesh);
    if (had && had.version === s.meshVersion && had.over.length === over.length && had.over.every((m, k) => m === over[k].mesh)) { if (had.to) solids[n] = { ...s, ...had.to }; continue; }
    yield;
    const w = Math.ceil((x1 - x0) / CELL) + 1, h = Math.ceil((y1 - y0) / CELL) + 1, z = underside(over.map((q) => q.mesh), x0, y0, w, h);
    if (!z) continue;
    yield;
    const under = (x: number, y: number): number => z[Math.min(h - 1, Math.max(0, Math.floor((y - y0) / CELL))) * w + Math.min(w - 1, Math.max(0, Math.floor((x - x0) / CELL)))];
    const position = p.slice(), index = s.mesh.index, AIR = 0.12;
    let touched = false;
    // (wool has nothing stiff in it: all of it goes down)
    if (s.pom.wool) for (let i = 0; i < p.length; i += 3) { const top = under(p[i], p[i + 1]) - AIR; if (p[i + 2] > top) (position[i + 2] = top), (touched = true); }
    // (its outer end goes down until all of the bit is below: what is further in is held by the ball)
    else for (let i = 0; i < index.length; i += 3) for (const [a, b] of [[index[i], index[i + 2]], [index[i + 1], index[i + 2]], [index[i], index[i + 1]]]) {
      if (i % 9000 === 0 && a === index[i] && b === index[i + 1]) yield;
      const [lo, hi] = s.pom!.shade[2 * a + 1] <= s.pom!.shade[2 * b + 1] ? [3 * a, 3 * b] : [3 * b, 3 * a];
      for (let k = 0; k <= 4; k++) {
        const u = k / 4, top = under(position[lo] + u * (position[hi] - position[lo]), position[lo + 1] + u * (position[hi + 1] - position[lo + 1])) - AIR;
        if (!(position[lo + 2] + u * (position[hi + 2] - position[lo + 2]) > top)) continue;
        touched = true;
        if (k < 2) position[lo + 2] = Math.min(position[lo + 2], top);
        position[hi + 2] = Math.min(position[hi + 2], k ? Math.max(top - 2, position[lo + 2] + (top - position[lo + 2]) / u) : top);
      }
    }
    const to = touched ? { mesh: { ...s.mesh, position }, meshVersion: `${s.meshVersion}|under ${over.map((q) => q.meshVersion).join()}` } : null;
    pressed.set(s.mesh, { version: s.meshVersion, over: over.map((q) => q.mesh), to });
    if (to) solids[n] = { ...s, ...to };
  }
}
