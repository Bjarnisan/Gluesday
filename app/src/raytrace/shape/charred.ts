/**
 * Paper beside a burnt hole, in a final picture. Fire leaves no white: at the very rim the sheet is char, right through, and going away from it brown.
 * The marks (their picture is painted elsewhere) and the hole are cut from one map, but on lattices of their own, and near a fold the paper is drawn
 * along: a hair of difference was a white line round the hole. So here one thing is asked of every spot, how far the fire was from it, and that decides.
 */
import { rimScorch, scorchTint } from '../../burn/look';
import { fbm2D } from '../../geometry/noise';
import { FILM_CELLS, paintedTriangles, type RtFilm } from '../films';
import type { RtMesh, RtTexture, V3 } from '../scene';
import type { Mesh3D, Scene3D } from '../../three/scene3d';
import { toSrgb } from '../../three/render/mixing';

/** How far a spot is from what the fire took, mm (page, y up); below 0 it is gone (three/scene3d/build.ts fireAt). */
export type Fire = (x: number, y: number) => number;

/** Paper that fire has eaten into. */
export const CHAR: V3 = [0.012, 0.01, 0.009];
/** All char as far as this from the hole, mm, none after that; the same for the brown; how ragged both are; and how far a loose fibre is singed off. */
const BLACK = [0.5, 0.85] as const, BROWN = [0.5, 2.2] as const, RAGGED = 1.1, SINGED = 1.2;
/** sRGB, 0..1; how much of the paper the brown covers. */
const BLACK_RGB = [0.1, 0.085, 0.075] as const, BROWN_RGB = [0.27, 0.16, 0.09] as const, BROWNED = 0.8;
/** The cut side this near to what the fire took was made by it, mm: the outline follows the map only so closely (0.8 mm lattice). */
export const WALL_MM = 0.5;
/** The paper itself is char this near to it, mm, under its marks (which are all black there: BLACK). As far as the side: at 0.3 a triangle here and there at the rim stayed white. */
export const FACE_MM = 0.5;

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The triangles of a body that the fire was not near, and those it was (y down). */
export function byFire(m: RtMesh, fire: Fire, mm: number): [RtMesh, RtMesh] {
  const parts: [number[], number[]] = [[], []], { positions: P, indices: I } = m;
  for (let t = 0; t < I.length; t += 3) {
    let x = 0, y = 0;
    for (let c = 0; c < 3; c++) { x += P[3 * I[t + c]] / 3; y += P[3 * I[t + c] + 1] / 3; }
    parts[fire(x, -y) < mm ? 1 : 0].push(I[t], I[t + 1], I[t + 2]);
  }
  return parts.map((p) => ({ ...m, indices: Uint32Array.from(p) })) as [RtMesh, RtMesh];
}
/** Loose fibres without those that the fire singed off. */
export const singed = (m: RtMesh, fire: Fire): RtMesh => byFire(m, fire, SINGED)[0];

/** Light in a colour byte. A film holds the light it gives, encoded, and next to it the share it covers: what is seen is worked out in light, never in the bytes. */
const LIN = Float32Array.from({ length: 256 }, (_, v) => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const lin = (v: number): number => LIN[Math.min(255, Math.max(0, Math.round(255 * v)))];
/** The film that makes a paper of light `K` look like light `E`, into `out` at `o`: it covers no more than it has to. */
function filmFor(E: readonly number[], K: readonly number[], out: Uint8Array, o: number): boolean {
  const a = 1 - Math.min(1, E[0] / Math.max(1e-4, K[0]), E[1] / Math.max(1e-4, K[1]), E[2] / Math.max(1e-4, K[2]));
  if (a < 0.012) return false;
  for (let c = 0; c < 3; c++) out[o + c] = Math.round(255 * toSrgb(Math.min(1, Math.max(0, E[c] - (1 - a) * K[c]))));
  out[o + 3] = Math.round(255 * a);
  return true;
}
/** Lightest a channel of the card's colour may be for its marks to come out see-through: above it the painter (three/render/flat.ts) covers it. */
const COVERED = 249;
const bared = new WeakMap<RtTexture, RtFilm>();
/**
 * The marks on a card so light that they were painted opaque: paper with nothing on it is a coat of plain colour there, and hides the real one with
 * its fibres and its white. Here the card's colour is taken out of the picture again, and only what is darker stays.
 */
export function offWhite(film: RtFilm): RtFilm {
  const had = bared.get(film.tex);
  if (had) return had;
  const { data: D, width, height } = film.tex, seen = new Map<number, number>();
  let asked = 0, base = -1, most = 0;
  for (let o = 0; o < D.length; o += 4 * 13) {
    asked++;
    if (D[o + 3] < 255) continue;
    const c = (D[o] << 16) | (D[o + 1] << 8) | D[o + 2], n = (seen.get(c) ?? 0) + 1;
    seen.set(c, n);
    if (n > most) [most, base] = [n, c];
  }
  const K = [base >> 16, (base >> 8) & 255, base & 255];
  let made = film;
  if (base >= 0 && most > 0.05 * asked && Math.max(...K) >= COVERED && Math.min(...K) > 0) {
    const data = new Uint8Array(D.length), own = K.map((v) => LIN[v]), E = [0, 0, 0];
    for (let o = 0; o < D.length; o += 4) {
      // (what is seen of it over the card, and how much of the card's own colour that still has)
      for (let c = 0; c < 3; c++) E[c] = LIN[D[o + c]] + (1 - D[o + 3] / 255) * own[c];
      filmFor(E, own, data, o);
    }
    made = { ...film, tex: { width, height, data } };
  }
  bared.set(film.tex, made);
  return made;
}

/** The painter's card is not quite as large as its sheet: along the sides the marks end this far short of the edge, in spots, mm. */
const SHORT_MM = 0.7;
/** Marks that come near the edge of the card carried on to it, whether their picture is of the whole card or cut close round them. `mm`: the card's width and height. */
export function toEdges(film: RtFilm, mm: readonly [number, number]): RtFilm {
  if (film.skin) return film;
  const { data: D, width: w, height: h } = film.tex, [cx, cy, cw, ch] = film.crop, W = Math.round(w / cw), H = Math.round(h / ch), X = Math.round(cx * W), Y = Math.round(cy * H);
  const bx = Math.ceil((SHORT_MM * W) / mm[0]), by = Math.ceil((SHORT_MM * H) / mm[1]);
  // (a side of the picture that is near an edge of the card goes to it)
  const x0 = X <= bx ? 0 : X, y0 = Y <= by ? 0 : Y, x1 = X + w >= W - bx ? W : X + w, y1 = Y + h >= H - by ? H : Y + h;
  if (x0 && y0 && x1 < W && y1 < H) return film;
  const inX = (i: number): number => Math.min(W - 1 - bx, Math.max(bx, i)), inY = (j: number): number => Math.min(H - 1 - by, Math.max(by, j));
  const data = new Uint32Array((x1 - x0) * (y1 - y0)), from = new Uint32Array(D.buffer, D.byteOffset, w * h);
  for (let j = y0; j < y1; j++) {
    const J = inY(j) - Y;
    for (let i = x0; i < x1; i++) data[(j - y0) * (x1 - x0) + i - x0] = from[J * w + inX(i) - X];
  }
  const cells = film.cells.slice(), N = FILM_CELLS, at = (k: number, size: number, within: (v: number) => number): number => Math.floor(((within(Math.floor(((k + 0.5) * size) / N)) + 0.5) * N) / size);
  for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) if (film.cells[at(b, H, inY) * N + at(a, W, inX)]) cells[b * N + a] = 1;
  return { ...film, tex: { width: x1 - x0, height: y1 - y0, data: new Uint8Array(data.buffer) }, crop: [x0 / W, y0 / H, (x1 - x0) / W, (y1 - y0) / H], cells };
}

/** Where a spot of the sheet (mm, y up) is in the whole picture of its marks. */
export type InMarks = (x: number, y: number) => [number, number];
/** The marks on a side lie so far off it, mm; and how much of a mark (0..255) leaves no pale fibre. */
const OFF_MM = 0.004, NO_FIBRE = 75;
const coverAt = (f: RtFilm, u: number, v: number): number => {
  const i = Math.floor(((u - f.crop[0]) / f.crop[2]) * f.tex.width), j = Math.floor(((v - f.crop[1]) / f.crop[3]) * f.tex.height);
  return i < 0 || j < 0 || i >= f.tex.width || j >= f.tex.height ? 0 : f.tex.data[4 * (j * f.tex.width + i) + 3];
};
/** The marks go on over the cut side (y down): scorched paper is brown there too, in the tone of the face beside it. */
export function overSide(side: RtMesh, film: RtFilm, at: InMarks): RtMesh | null {
  const { positions: P, normals: N } = side, n = P.length / 3, uvs = new Float32Array(2 * n), positions = P.slice(), in01 = (v: number): number => Math.min(0.99999, Math.max(0, v));
  for (let i = 0; i < n; i++) {
    const [u, v] = at(P[3 * i], -P[3 * i + 1]);
    uvs[2 * i] = in01(u); uvs[2 * i + 1] = in01(v);
    for (let c = 0; c < 3; c++) positions[3 * i + c] += OFF_MM * N[3 * i + c];
  }
  const indices = paintedTriangles(film, uvs, side.indices, 0, side.indices.length);
  return indices.length ? { ...side, positions, uvs, indices } : null;
}
/** Loose fibres (y down) without those where the paper is marked. */
export function unmarked(m: RtMesh, film: RtFilm, at: InMarks): RtMesh {
  const { positions: P, indices: I } = m, kept: number[] = [];
  for (let t = 0; t < I.length; t += 3) if (coverAt(film, ...at(P[3 * I[t]], -P[3 * I[t] + 1])) < NO_FIBRE) kept.push(I[t], I[t + 1], I[t + 2]);
  return { ...m, indices: Uint32Array.from(kept) };
}

/** The marks with the rim of every hole charred. `rect`: where on the page (mm, y down) the whole uv of the film lies. */
export function charredFilm(film: RtFilm, rect: readonly [number, number, number, number], fire: Fire): RtFilm {
  const [x0, y0, x1, y1] = rect, w = x1 - x0, h = y1 - y0, far = BROWN[1] + 1.5 * RAGGED, N = FILM_CELLS;
  const px = film.tex.width / film.crop[2], py = film.tex.height / film.crop[3];
  // what the picture covers now, in its texels; it grows where a hole's rim is not in it
  const had = { x: Math.round(film.crop[0] * px), y: Math.round(film.crop[1] * py), w: film.tex.width, h: film.tex.height }, box = [had.x, had.y, had.x + had.w, had.y + had.h];
  if (!film.skin) for (let y = 0; y <= h; y += 0.4) for (let x = 0; x <= w; x += 0.4) {
    if (fire(x0 + x, -(y0 + y)) > far) continue;
    const i = (x / w) * px, j = (y / h) * py;
    box[0] = Math.min(box[0], Math.max(0, Math.floor(i) - 2)); box[2] = Math.max(box[2], Math.min(Math.round(px), Math.ceil(i) + 2));
    box[1] = Math.min(box[1], Math.max(0, Math.floor(j) - 2)); box[3] = Math.max(box[3], Math.min(Math.round(py), Math.ceil(j) + 2));
  }
  const W = box[2] - box[0], H = box[3] - box[1], data = new Uint8Array(4 * W * H), cells = film.cells.slice(), mix = [0, 0, 0];
  for (let j = 0; j < had.h; j++) data.set(film.tex.data.subarray(4 * j * had.w, 4 * (j + 1) * had.w), 4 * ((j + had.y - box[1]) * W + had.x - box[0]));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (box[0] + i + 0.5) / px, v = (box[1] + j + 0.5) / py, x = x0 + u * w, y = y0 + v * h, d = fire(x, -y);
    if (d > far) continue;
    const e = d - RAGGED * Math.max(0, fbm2D(x, y, 23, 0.45, 3) + 0.5 * fbm2D(x, y, 29, 2.2, 2)), black = 1 - smooth(BLACK[0], BLACK[1], e), brown = BROWNED * (1 - smooth(BROWN[0], BROWN[1], e)), o = 4 * (j * W + i);
    if (brown <= 0) continue;
    // (it only darkens: what the fire has painted blacker stays so, or the char would be a pale line round the hole)
    const a0 = data[o + 3] / 255, a1 = black + (1 - black) * (brown + (1 - brown) * a0);
    for (let c = 0; c < 3; c++) {
      const had = LIN[data[o + c]], laid = lin(BLACK_RGB[c]) * black + (1 - black) * (lin(BROWN_RGB[c]) * brown + (1 - brown) * had);
      mix[c] = Math.min(laid, Math.max(0, had + a1 - a0));
    }
    // (the painter's own hole is not quite this one, and has its table in it: nothing burnt is green or blue)
    for (let c = 1; c < 3; c++) mix[c] -= brown * Math.max(0, mix[c] - 0.75 * mix[c - 1]);
    for (let c = 0; c < 3; c++) data[o + c] = Math.round(255 * toSrgb(mix[c]));
    data[o + 3] = Math.round(255 * a1);
    const a = Math.floor(u * N), b = Math.floor(v * N);
    for (let q = Math.max(0, b - 1); q <= Math.min(N - 1, b + 1); q++) for (let p = Math.max(0, a - 1); p <= Math.min(N - 1, a + 1); p++) cells[q * N + p] = 1;
  }
  return { ...film, tex: { width: W, height: H, data }, crop: [box[0] / px, box[1] / py, W / px, H / py], cells };
}

/** The picture of a burnt edge has so many texels to a mm, and no more than this in all; it lies so far over the paper (under all other marks). */
const EDGE_PX = 10, EDGE_MOST = 4e6, OVER_MM = 0.012;
/** The colour of a face at a spot (mm, y down), sRGB 0..1: of its picture, or `plain` (linear). Its uv is a straight map of where it lies. */
export function colourOn(face: RtMesh, picture: RtTexture | null, plain: V3): (x: number, y: number) => V3 {
  const even = plain.map(toSrgb) as V3, { positions: P, uvs: U, indices: I } = face;
  if (!picture || !U || !I.length) return () => even;
  const at = (i: number): [number, number] => [P[3 * i], P[3 * i + 1]], a = I[0], [ax, ay] = at(a);
  let b = a, c = a, far = 0, wide = 0;
  for (const i of I) { const [x, y] = at(i), d = Math.hypot(x - ax, y - ay); if (d > far) [far, b] = [d, i]; }
  const [bx, by] = at(b), cross = (i: number): number => (bx - ax) * (at(i)[1] - ay) - (by - ay) * (at(i)[0] - ax);
  for (const i of I) if (Math.abs(cross(i)) > Math.abs(wide)) [wide, c] = [cross(i), i];
  if (!wide) return () => even;
  const [cx, cy] = at(c), { width: w, height: h, data: D } = picture;
  return (x, y) => {
    const s = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / wide, t = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / wide;
    const u = U[2 * a] + s * (U[2 * b] - U[2 * a]) + t * (U[2 * c] - U[2 * a]), v = U[2 * a + 1] + s * (U[2 * b + 1] - U[2 * a + 1]) + t * (U[2 * c + 1] - U[2 * a + 1]);
    const o = 4 * (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w))));
    return [D[o] / 255, D[o + 1] / 255, D[o + 2] / 255];
  };
}

/** Scorch reaches so far in from an edge, mm, from here to there (as Standard draws it, render/shaders/paper.ts); and how brown it is at the char (burn/look.ts). */
const SCORCH_MM = [2, 7] as const, SCORCH = 0.8;
/**
 * The marks along an edge that was cut with fire: nobody painted them. The brown of every burn in the program (burn/look.ts), and at the rim the same char
 * as round a hole. `face` y down, `under`: its colour.
 */
export function edgeMarks(face: RtMesh, fire: Fire, under: (x: number, y: number) => V3): { mesh: RtMesh; film: RtFilm } | null {
  const { positions: P, indices: I } = face, box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const i of I) for (let c = 0; c < 2; c++) { box[c] = Math.min(box[c], P[3 * i + c] - 0.2); box[c + 2] = Math.max(box[c + 2], P[3 * i + c] + 0.2); }
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
  if (!(w > 0) || !(h > 0)) return null;
  const px = Math.min(EDGE_PX, Math.sqrt(EDGE_MOST / (w * h))), W = Math.max(1, Math.ceil(w * px)), H = Math.max(1, Math.ceil(h * px));
  const data = new Uint8Array(4 * W * H), cells = new Uint8Array(FILM_CELLS ** 2), tint: V3 = [1, 1, 1], noise = (x: number, y: number, seed: number, mm: number): number => Math.min(1, Math.max(0, 0.5 + 0.65 * fbm2D(x, y, seed, mm, 2)));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + ((i + 0.5) / W) * w, y = y0 + ((j + 0.5) / H) * h, d = fire(x, -y);
    if (d > SCORCH_MM[1]) continue;
    const wide = SCORCH_MM[0] + (SCORCH_MM[1] - SCORCH_MM[0]) * (0.7 * noise(x, y, 17, 6.5) + 0.3 * noise(x, y, 19, 1.4));
    scorchTint(rimScorch(SCORCH * Math.max(0, 1 - d / wide), d, noise(x, y, 7, 1.6), noise(x, y, 9, 5)), tint);
    const own = under(x, y);
    if (!filmFor(own.map((v, c) => lin(v * tint[c])), own.map(lin), data, 4 * (j * W + i))) continue;
    cells[Math.floor((j / H) * FILM_CELLS) * FILM_CELLS + Math.floor((i / W) * FILM_CELLS)] = 1;
  }
  const film = charredFilm({ tex: { width: W, height: H, data }, crop: [0, 0, 1, 1], cells }, [x0, y0, x1, y1], fire);
  const uvs = Float32Array.from({ length: (P.length / 3) * 2 }, (_, k) => (k & 1 ? (P[3 * (k >> 1) + 1] - y0) / h : (P[3 * (k >> 1)] - x0) / w)), indices = paintedTriangles(film, uvs, I, 0, I.length);
  return indices.length ? { mesh: { ...face, positions: P.map((v, k) => (k % 3 === 2 ? v + OVER_MM : v)), uvs, indices }, film } : null;
}

/** Paper burns away in its thickness too: at the very rim this share of it is left, and as far in as this, mm, it is whole again (smoothstep between). */
export const RIM_SHARE = 0.25, THINS_MM = 1;
/** Triangles there are cut up until their sides are no longer than this, mm: a slope needs corners. */
const FINE_MM = 0.25;
/** How thick the paper is at `d` mm from what the fire took, as a share of the sheet. */
export const leftAt = (d: number): number => RIM_SHARE + (1 - RIM_SHARE) * smooth(0, THINS_MM, d);

const PARTS = ['position', 'normal', 'uv', 'paperMm', 'edgeMm', 'inkXY', 'onLeaf'] as const, SIZE = { position: 3, normal: 3, uv: 2, paperMm: 2, edgeMm: 1, inkXY: 2, onLeaf: 4 } as const;
const thin = new WeakMap<Mesh3D, Mesh3D>();
/**
 * A sheet of `thick` mm, thinner towards what the fire took of it: both faces come in by the same, its cut side is lower, and a film on its front goes
 * down with it. Its own cut edge stays as thick as it is wherever no fire was. Nothing gapes: an edge that two faces share is cut up alike in both.
 */
export function thinned(m: Mesh3D, fire: Fire, thick: number): Mesh3D {
  const kept = thin.get(m);
  if (kept) return kept;
  const src = PARTS.filter((k) => m[k]), a = Object.fromEntries(src.map((k) => [k, Array.from(m[k]!)])) as Record<(typeof PARTS)[number], number[]>, P = a.position;
  let n = P.length / 3;
  /** A point a part of the way from i to j. */
  const between = (i: number, j: number, t: number): number => {
    for (const k of src) for (let c = 0, w = SIZE[k]; c < w; c++) a[k].push(a[k][w * i + c] * (1 - t) + a[k][w * j + c] * t);
    return n++;
  };
  const wide = (i: number, j: number): number => Math.hypot(P[3 * j] - P[3 * i], P[3 * j + 1] - P[3 * i + 1]);
  const MANY = 2 ** 26, side = (i: number, j: number): number => Math.min(i, j) * MANY + Math.max(i, j), asked = new Map<number, boolean>();
  const long = (i: number, j: number): boolean => {
    const k = side(i, j);
    let v = asked.get(k);
    if (v === undefined) { const l = wide(i, j); asked.set(k, (v = l > FINE_MM && fire((P[3 * i] + P[3 * j]) / 2, (P[3 * i + 1] + P[3 * j + 1]) / 2) < THINS_MM + l / 2)); }
    return v;
  };
  /** Sides of the faces that were halved, by where they lie: the cut side below them is halved alike. */
  const halved = new Set<string>(), spot = (i: number): string => `${Math.round(P[3 * i] * 2e3)} ${Math.round(P[3 * i + 1] * 2e3)}`, both = (i: number, j: number): string => { const x = spot(i), y = spot(j); return x < y ? `${x} ${y}` : `${y} ${x}`; };
  /** Triangles cut up in rounds, the longest side of each always with the others: no slivers, no corner on a neighbour's side. */
  const refined = (t: number[]): number[] => {
    for (let round = 0; round < 16; round++) {
      const cut = new Map<number, number>();
      for (let k = 0; k < t.length; k += 3) for (let c = 0; c < 3; c++) { const i = t[k + c], j = t[k + ((c + 1) % 3)]; if (long(i, j)) cut.set(side(i, j), -1); }
      if (!cut.size) break;
      // (each triangle begins at its longest side)
      for (let k = 0; k < t.length; k += 3) {
        const [x, y, z] = [t[k], t[k + 1], t[k + 2]], xy = wide(x, y), yz = wide(y, z), zx = wide(z, x);
        if (yz > xy && yz >= zx) { t[k] = y; t[k + 1] = z; t[k + 2] = x; } else if (zx > xy && zx > yz) { t[k] = z; t[k + 1] = x; t[k + 2] = y; }
      }
      for (let more = true; more; ) {
        more = false;
        for (let k = 0; k < t.length; k += 3) {
          const first = side(t[k], t[k + 1]);
          if (!cut.has(first) && (cut.has(side(t[k + 1], t[k + 2])) || cut.has(side(t[k + 2], t[k])))) { cut.set(first, -1); more = true; }
        }
      }
      const mid = (i: number, j: number): number => {
        const k = side(i, j), v = cut.get(k);
        if (v === undefined || v >= 0) return v ?? -1;
        halved.add(both(i, j));
        const at = between(Math.min(i, j), Math.max(i, j), 0.5);
        cut.set(k, at);
        return at;
      };
      const next: number[] = [];
      for (let k = 0; k < t.length; k += 3) {
        const x = t[k], y = t[k + 1], z = t[k + 2], m1 = mid(x, y);
        if (m1 < 0) { next.push(x, y, z); continue; }
        const m2 = mid(y, z), m3 = mid(z, x);
        if (m2 < 0) next.push(m1, y, z); else next.push(m1, y, m2, m1, m2, z);
        if (m3 < 0) next.push(x, m1, z); else next.push(x, m1, m3, m3, m1, z);
      }
      t = next;
    }
    return t;
  };
  const index: number[] = [], groups: Mesh3D['groups'] = [], moves = new Map<number, number>();
  for (const g of m.groups) {
    const start = index.length;
    if (g.part === 'wall') for (let k = g.start; k < g.start + g.count; k += 6) {
      // (four corners: top a, bottom a, bottom b, top b)
      const q = Math.min(m.index[k], m.index[k + 1], m.index[k + 2]), turn = [0, 1, 2, 3, 4, 5].map((c) => m.index[k + c] - q);
      const cut = (ta: number, ba: number, bb: number, tb: number): void => {
        if (halved.has(both(ta, tb))) {
          const top = between(ta, tb, 0.5), low = between(ba, bb, 0.5);
          cut(ta, ba, low, top);
          cut(top, low, bb, tb);
          return;
        }
        // (the edge builder asks for the four in a row)
        const at = n;
        for (const v of [ta, ba, bb, tb]) between(v, v, 0);
        for (const c of turn) index.push(at + c);
        moves.set(at, -1).set(at + 1, 1).set(at + 2, 1).set(at + 3, -1);
      };
      cut(q, q + 1, q + 2, q + 3);
    } else for (const v of refined([...m.index.subarray(g.start, g.start + g.count)])) {
      index.push(v);
      moves.set(v, g.part === 'front' ? -1 : 1);
    }
    groups.push({ part: g.part, start, count: index.length - start });
  }
  const E = 0.05, N = a.normal, slope = (x: number, y: number, dx: number, dy: number): number => (thick * (leftAt(fire(x + dx, y + dy)) - leftAt(fire(x - dx, y - dy)))) / (4 * E);
  for (const [v, way] of moves) {
    const x = P[3 * v], y = P[3 * v + 1], d = fire(x, y), up = N[3 * v + 2];
    if (d >= THINS_MM) continue;
    P[3 * v + 2] += (way * thick * (1 - leftAt(d))) / 2;
    if (Math.abs(up) < 0.5) continue; // (a cut side)
    const nx = N[3 * v] - slope(x, y, E, 0), ny = N[3 * v + 1] - slope(x, y, 0, E), l = Math.hypot(nx, ny, up);
    N[3 * v] = nx / l;
    N[3 * v + 1] = ny / l;
    N[3 * v + 2] = up / l;
  }
  const made: Mesh3D = { ...m, ...Object.fromEntries(src.map((k) => [k, Float32Array.from(a[k])])), index: Uint32Array.from(index), groups };
  thin.set(m, made);
  return made;
}
/** The scene with its card, and the marks on it, thin at the rim of every burnt hole; and every sheet that was cut with fire thin at its edge. */
export function thinBurnt(sc: Scene3D): Scene3D {
  const card = sc.sheets.find((s) => s.kind === 'card'), fire = card?.material.charred;
  if (!sc.sheets.some((s) => s.material.charred)) return sc;
  // (the marks are asked for by the page as it was drawn, but they lie on the paper as it is now: by its fire both go down alike)
  return { ...sc, sheets: sc.sheets.map((s) => (!s.material.charred ? s
    : s.kind === 'paper' ? { ...s, mesh: thinned(s.mesh, s.material.charred, s.material.thicknessMm) }
      : card && fire ? { ...s, mesh: thinned(s.mesh, fire, card.material.thicknessMm) } : s)) };
}
