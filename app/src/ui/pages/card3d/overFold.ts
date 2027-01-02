/**
 * What lies over the fold of a card (Project.crossedAs): past the crease it goes on over the other leaf, and near it it bends round, as far off as it is stiff.
 * One way for 3D paper (book.ts poseBook) and photos (raytrace/shape/standing.ts): both have a map of each page to where it is now, and this puts two of them
 * together. How it behaves as the card opens and closes: docs/research/OVER_FOLD.md. Pure; page mm, y up.
 */
import { resolveLook } from '../../../model/look';
import { SHEET, type PageId } from '../../../model/pages';
import { getPaperType } from '../../../model/papers';
import type { Layer, Project } from '../../../model/types';
import type { Mesh3D, Scene3D } from '../../../three/scene3d';
import { alongFold, bookSize, ease, onPage, type Book, type Map3, type V3 } from './book';

/** The leaf on the other side of the fold, on the same face of the card. */
export const ACROSS: Record<PageId, PageId> = { 'inside-left': 'inside-right', 'inside-right': 'inside-left', front: 'back', back: 'front' };
/** The widest bend, and on the outside, where the fold is a ridge that all lies tight round, mm to either side. */
const MOST_MM = 8, OUTSIDE_MM = 0.6;

/** How far from the fold a piece leaves the page, mm: by how stiff and how thick it is. By eye. */
export function bridgeMm(project: Project, l: Layer): number {
  if (l.kind === 'tape') return 0.9;
  if (l.kind !== 'craft') {
    const look = resolveLook(project, l).paper, paper = getPaperType(look.type);
    return Math.min(MOST_MM, 0.8 + 5 * paper.stiffness ** 1.5 + 1.5 * (look.thicknessMm ?? paper.thicknessMm));
  }
  const size = l.sizeMm * Math.abs(l.transform.scale);
  if (l.craft === 'yarn') return Math.min(MOST_MM, l.yarn === 'pipe' || l.yarn === 'tinsel' ? 6 : l.yarn === 'cord' ? 1.2 * size : size);
  // (soft things give way, hard ones do not)
  return Math.min(MOST_MM, Math.max(1, l.craft === 'pompom' || l.craft === 'cotton' ? 0.35 * size : l.craft === 'thread' ? 0.8 : 0.5 * size));
}

/** ... of each piece on a page, by its id. */
export function bridgesOf(page: Project): (layerId: string | null | undefined) => number {
  const by = new Map(page.layers.map((l) => [l.id, l] as const)), known = new Map<string, number>();
  return (id) => {
    const l = id ? by.get(id) : undefined;
    if (!l) return 0;
    let mm = known.get(l.id);
    if (mm === undefined) known.set(l.id, (mm = bridgeMm(page, l)));
    return mm;
  };
}

/** From a page to the book frame: across from the spine of the open sheet (0 to 2 Wc), and along the fold. */
function toSheet(b: Book, page: PageId, x: number, y: number): [number, number] {
  const { Wc } = bookSize(b), turned = SHEET[b.fold].turned.includes(page), px = turned ? b.W - x : x, py = turned ? -b.H - y : y, across = b.fold === 'top' ? -py : px;
  return [page === 'inside-right' ? Wc + across : page === 'inside-left' ? across : page === 'front' ? Wc - across : 2 * Wc - across, alongFold(b, page, x, y)];
}
/** ... and back, on either page of that face. */
function fromSheet(b: Book, page: PageId, X: number, along: number): [number, number] {
  const { Wc } = bookSize(b);
  return onPage(b, page)(page === 'inside-right' ? X - Wc : page === 'inside-left' ? X : page === 'front' ? Wc - X : 2 * Wc - X, along);
}
/** How far a spot of a page is from the crease on its own side of it, mm; less than nothing: past it. */
export function beforeCrease(b: Book, page: PageId, x: number, y: number): number {
  const [X, along] = toSheet(b, page, x, y), a = X - creaseAt(b, along);
  return page === 'inside-right' || page === 'back' ? a : -a;
}
const creaseAt = (b: Book, along: number): number => { const { Wc, Hc } = bookSize(b); return Wc + b.crease.off + Math.tan(b.crease.skew) * (along + Hc / 2); };

/** A piece that reaches no further past the crease than this lies on its own page alone, mm. */
const TOUCHES_MM = 0.2;
/** How far past the crease each piece of a page reaches, mm, by its id. Once for a page. */
const pasts = new WeakMap<Scene3D, { key: string; by: Map<string, number> }>();
/**
 * How far before the crease a piece leaves its page, mm: as far as it is stiff (Book.bridges), but no more than it reaches past it, or what is over there could not
 * hold it. All that belongs to it bends alike: the sheet, the glue under it, the hairs of a strand. 0: it does not lie over the fold.
 */
export function bendsAt(b: Book, page: PageId, layerId: string | null | undefined): number {
  const mm = b.bridges?.[page](layerId) ?? 0, scene = b.pages[page];
  if (!mm || !layerId) return 0;
  const key = `${b.fold}|${page}|${b.crease.off}|${b.crease.skew}`;
  let had = pasts.get(scene);
  if (!had || had.key !== key) {
    const by = new Map<string, number>();
    for (const { layerId: id, mesh: { position: P } } of [...scene.sheets, ...scene.solids]) {
      if (!id) continue;
      let past = by.get(id) ?? -Infinity;
      for (let i = 0; i < P.length; i += 3) past = Math.max(past, -beforeCrease(b, page, P[i], P[i + 1]));
      by.set(id, past);
    }
    pasts.set(scene, (had = { key, by }));
  }
  const past = had.by.get(layerId) ?? 0;
  return past > TOUCHES_MM ? Math.min(mm, past) : 0;
}

const splits = new WeakMap<Float32Array, { mine: Mesh3D; over: Mesh3D } | null>();
/**
 * A sheet that lies over the fold as two with the same points: what is on its own leaf, and what is past the crease. Shade, light and what shines through a sheet
 * are worked out leaf by leaf (three/render/lighting.ts). Null: all of it is on the one. Once for a mesh.
 */
export function parted(b: Book, page: PageId, mesh: Mesh3D): { mine: Mesh3D; over: Mesh3D } | null {
  const had = splits.get(mesh.position);
  if (had !== undefined) return had;
  const P = mesh.position, I = mesh.index, two: { index: number[]; groups: Mesh3D['groups'] }[] = [{ index: [], groups: [] }, { index: [], groups: [] }];
  for (const g of mesh.groups) {
    for (const t of two) t.groups.push({ part: g.part, start: t.index.length, count: 0 });
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const [u, v, w] = [I[i], I[i + 1], I[i + 2]], to = two[beforeCrease(b, page, (P[3 * u] + P[3 * v] + P[3 * w]) / 3, (P[3 * u + 1] + P[3 * v + 1] + P[3 * w + 1]) / 3) < 0 ? 1 : 0];
      to.index.push(u, v, w);
      to.groups[to.groups.length - 1].count += 3;
    }
  }
  const [mine, over] = two.map((t) => ({ ...mesh, index: Uint32Array.from(t.index), groups: t.groups })), out = mine.index.length && over.index.length ? { mine, over } : null;
  splits.set(mesh.position, out);
  return out;
}
/** Where a spot past the fold is on the page across it. */
export const acrossAt = (b: Book, page: PageId, x: number, y: number): [number, number] => fromSheet(b, ACROSS[page], ...toSheet(b, page, x, y));

const dot = (a: V3, c: V3): number => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * `own` and `other`: where this page and the one across the fold are now, whole maps of a page (heights from the table of the flat card, `face`: that of the page's face).
 * Gives that of a piece on this page that lies over the fold, and leaves it `bridge` mm before the crease.
 */
export function overFold(b: Book, page: PageId, bridge: number, own: Map3, other: Map3, face: number): Map3 {
  const far = ACROSS[page], inner = page.startsWith('inside'), B = inner ? bridge : Math.min(OUTSIDE_MM, bridge), rises = page === 'inside-right' || page === 'back' ? 1 : -1;
  const under = reliefOf(b.pages[far], b.t), here = SHEET[b.fold].turned.includes(page), there = SHEET[b.fold].turned.includes(far), flips = here !== there ? -1 : 1;
  /** The sheet as if it were one page: whichever leaf a spot is on holds it. */
  const on = (X: number, along: number, mine: boolean, z: number, nx: number, ny: number, nz: number, p: V3, n: V3): void => {
    if (mine) { const [x, y] = fromSheet(b, page, X, along); own(x, y, z, nx, ny, nz, p, n); return; }
    const [x, y] = fromSheet(b, far, X, along);
    // (on top of what is glued there, which begins gently)
    other(x, y, z + under(x, y) * ease((Math.abs(X - creaseAt(b, along)) - 1) / 4), flips * nx, flips * ny, nz, p, n);
  };
  // (which way a page's own x and y run on the sheet)
  const [ox, oy] = toSheet(b, page, 0, 0), [ax, ay] = toSheet(b, page, 1, 0), [bx, by] = toSheet(b, page, 0, 1), M = [ax - ox, ay - oy, bx - ox, by - oy];
  const P0: V3 = [0, 0, 0], P3: V3 = [0, 0, 0], n0: V3 = [0, 0, 0], n3: V3 = [0, 0, 0], t0: V3 = [0, 0, 0], t3: V3 = [0, 0, 0], q: V3 = [0, 0, 0];
  return (x, y, z, nx, ny, nz, p, n) => {
    const [X, along] = toSheet(b, page, x, y), c = creaseAt(b, along), a = (X - c) * rises;
    if (a >= B) return own(x, y, z, nx, ny, nz, p, n);
    if (a <= -B) return on(X, along, false, z, nx, ny, nz, p, n);
    // near the fold: a curve that leaves the one page (t 0) and meets the other (t 1) along them
    const t = (B - a) / (2 * B), s = 1 - t;
    // (across the sheet, in the page's own axes)
    const ex = M[0], ey = M[2];
    on(c + rises * B, along, true, face, 0, 0, 1, P0, n0); on(c + rises * B, along, true, face, -rises * ex, -rises * ey, 0, q, t0);
    on(c - rises * B, along, false, face, 0, 0, 1, P3, n3); on(c - rises * B, along, false, face, -rises * ex, -rises * ey, 0, q, t3);
    const turn = Math.acos(Math.min(1, Math.max(-1, dot(t0, t3) / (Math.hypot(...t0) * Math.hypot(...t3) || 1)))), half = Math.tan(Math.min(1.5, turn / 2)), R = half > 1e-4 ? B / half : Infinity;
    const k = Math.max(0.25 * B, turn > 1e-3 ? ((4 / 3) * Math.tan(turn / 4) * B) / half : (2 / 3) * B);
    const w0 = s * s * s, w1 = 3 * s * s * t, w2 = 3 * s * t * t, w3 = t * t * t, D: V3 = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const A = P0[i], E = P0[i] + k * t0[i], F = P3[i] - k * t3[i], G = P3[i];
      p[i] = w0 * A + w1 * E + w2 * F + w3 * G;
      D[i] = s * s * (E - A) + 2 * s * t * (F - E) + t * t * (G - F);
    }
    // (its upper side: square to the way it runs)
    const up = unit([0, 1, 2].map((i) => s * n0[i] + t * n3[i]) as V3), run = Math.hypot(...D) > 1e-6 ? unit(D) : unit(t0);
    const off = dot(up, run), top = unit([0, 1, 2].map((i) => up[i] - off * run[i]) as V3);
    // (in the corner there is no more room over it than its round is wide)
    const over = z - face, mid = 4 * s * t, high = inner && over > 0 ? over * (1 - mid) + Math.min(over, 0.9 * R) * mid : over;
    for (let i = 0; i < 3; i++) p[i] += high * top[i];
    // the normal: its part across the sheet goes with the curve, that along the fold stays
    const across = (nx * M[0] + ny * M[2]) * -rises, down = nx * M[1] + ny * M[3];
    // (which way along the fold is down the sheet: read off the page itself)
    on(c + rises * B, along, true, face, M[1], M[3], 0, q, n3);
    for (let i = 0; i < 3; i++) n[i] = across * run[i] + down * n3[i] + nz * top[i];
    const l = 1 / (Math.hypot(n[0], n[1], n[2]) || 1);
    for (let i = 0; i < 3; i++) n[i] *= l;
  };
}

/** What lies under an open card is pressed flat on the table, which is at `table` (Book.pressed), and does not go down into it with the fold. */
export function onTable(b: Book, page: PageId, lies: boolean, table: number, f: Map3): Map3 {
  if (!b.pressed || !lies || page.startsWith('inside')) return f;
  return (x, y, z, nx, ny, nz, p, n) => { f(x, y, z, nx, ny, nz, p, n); p[2] = Math.max(p[2], table + 0.02); };
}

/** How high what is glued on a page stands over its face, mm, softly: what comes over the fold from the other page lies on that. Once for a page. */
const reliefs = new WeakMap<Scene3D, (x: number, y: number) => number>();
const CELL = 1;
function reliefOf(s: Scene3D, t: number): (x: number, y: number) => number {
  const had = reliefs.get(s);
  if (had) return had;
  const w = Math.ceil(s.widthMm / CELL) + 1, h = Math.ceil(s.heightMm / CELL) + 1;
  let z = new Float32Array(w * h), any = false;
  for (const { mesh } of [...s.sheets.filter((q) => q.kind !== 'card' && !q.material.decal), ...s.solids.filter((q) => q.strand?.part !== 'hairs')]) {
    const { position: P } = mesh;
    for (let i = 0; i < P.length; i += 3) {
      const a = Math.round(P[i] / CELL), c = Math.round(-P[i + 1] / CELL), up = P[i + 2] - t;
      if (a < 0 || c < 0 || a >= w || c >= h || !(up > 0.02)) continue;
      any = true;
      if (up > z[c * w + a]) z[c * w + a] = up;
    }
  }
  let f = (_x: number, _y: number): number => 0;
  if (any) {
    // (a mm wider than it is, then soft)
    for (const most of [true, true, false, false]) {
      const o = new Float32Array(w * h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        let m = 0, sum = 0, n = 0;
        for (let e = Math.max(0, j - 1); e <= Math.min(h - 1, j + 1); e++) for (let d = Math.max(0, i - 1); d <= Math.min(w - 1, i + 1); d++) { const v = z[e * w + d]; m = Math.max(m, v); sum += v; n++; }
        o[j * w + i] = most ? m : sum / n;
      }
      z = o;
    }
    const grid = z;
    f = (x, y) => {
      const fx = Math.min(w - 1.001, Math.max(0, x / CELL)), fy = Math.min(h - 1.001, Math.max(0, -y / CELL)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * w + i;
      return (grid[k] * (1 - u) + grid[k + 1] * u) * (1 - v) + (grid[k + w] * (1 - u) + grid[k + w + 1] * u) * v;
    };
  }
  reliefs.set(s, f);
  return f;
}
