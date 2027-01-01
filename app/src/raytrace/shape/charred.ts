/**
 * Paper beside a burnt hole, in a final picture. Fire leaves no white: at the very rim the sheet is char, right through, and going away from it brown.
 * The marks (their picture is painted elsewhere) and the hole are cut from one map, but on lattices of their own, and near a fold the paper is drawn
 * along: a hair of difference was a white line round the hole. So here one thing is asked of every spot, how far the fire was from it, and that decides.
 */
import { CHAR_RGB, blackMm, rimScorch, scorchTint, EDGE_BLACK as BLACK, EDGE_BROWN as BROWN, EDGE_BROWNED as BROWNED, EDGE_BROWN_RGB as BROWN_RGB, EDGE_RAGGED as RAGGED } from '../../burn/look';
import { applyCrust, browned, chromaOf, crustAt, type Crust } from '../../burn/crust';
import { ragAt, ragTileSteps } from '../../burn/rag';
import { fbm2D, fbmAt } from '../../geometry/noise';
import { FILM_CELLS, paintedTriangles } from '../filmCells';
import type { RtFilm } from '../films';
import type { RtMesh, RtTexture, V3 } from '../scene';
import type { Mesh3D, Scene3D, Sheet3D } from '../../three/scene3d/types';
import { PEELS_ID } from '../../three/scene3d/ids';
import { RIM_LIFT, boxOf, curlSteps, edgeLift, gluedOn, marksOver, RIM_SHARE, leftAt, thinned, thinSteps, THINS_MM, type Curl, type Fire } from '../../three/scene3d/burntSheet';
import { toSrgb } from '../../three/render/srgb';
import { finish } from '../../util/steps';

export { leftAt, RIM_SHARE, thinned, THINS_MM, type Fire };

/** All char as far as this from the hole, mm, none after that; the same for the brown; how ragged both are; and how far a loose fibre is singed off. */
export const SINGED = 1.2;
/** The cut side this near to what the fire took was made by it, mm: the outline follows the map only so closely. */
export const WALL_MM = 0.3;
/** The paper itself is char this near to it, mm, under its marks (which are all black there: BLACK): no more, or a thread of black would be a band. */
export const FACE_MM = 0.25;

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What byFire() says of these triangles, worked out before by a worker: kept by the list of triangles it is of. */
export type Parted = Map<Uint32Array, [Uint32Array, Uint32Array]>;
/** The triangles of a body that the fire was not near, and those it was (y down). */
export function byFire(m: RtMesh, fire: Fire, mm: number, known?: Parted): [RtMesh, RtMesh] {
  const was = known?.get(m.indices as Uint32Array);
  if (was) return [{ ...m, indices: was[0] }, { ...m, indices: was[1] }];
  const { positions: P, indices: I } = m, far = new Uint32Array(I.length), near = new Uint32Array(I.length);
  let f = 0, n = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], x = 0 + P[3 * a] / 3 + P[3 * b] / 3 + P[3 * c] / 3, y = 0 + P[3 * a + 1] / 3 + P[3 * b + 1] / 3 + P[3 * c + 1] / 3;
    if (fire(x, -y) < mm) { near[n++] = a; near[n++] = b; near[n++] = c; } else { far[f++] = a; far[f++] = b; far[f++] = c; }
  }
  return [{ ...m, indices: far.slice(0, f) }, { ...m, indices: near.slice(0, n) }];
}
/** Loose fibres without those that the fire singed off. */
export const singed = (m: RtMesh, fire: Fire, known?: Parted): RtMesh => byFire(m, fire, SINGED, known)[0];

/** Light in a colour byte. A film holds the light it gives, encoded, and next to it the share it covers: what is seen is worked out in light, never in the bytes. */
const LIN = Float32Array.from({ length: 256 }, (_, v) => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const lin = (v: number): number => LIN[Math.min(255, Math.max(0, Math.round(255 * v)))];
/** Paper that fire has eaten into: the same char as the marks have. */
export const CHAR = CHAR_RGB.map(lin) as V3;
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
/** As far as this from what the fire took, mm, the back of the sheet is browned like its face. */
export const THROUGH_MM = 7.5;
/** The marks go on over the cut side (y down): scorched paper is brown there too, in the tone of the face beside it. The same for the back of a sheet. */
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

/** As far from the fire as this, mm, what is all but covered is no darker than char. */
const CHARRED_MM = 4;
/**
 * Char gives back some 3 % of the light (real rims: 1.7 to 5.5 % of what the paper beside them does). The painted marks went far below that, by their
 * grain and their shade: a film that covers nearly all there is brought up to char.
 */
function noDarkerThanChar(data: Uint8Array, o: number): void {
  const a = data[o + 3] / 255;
  if (a < 0.9) return;
  for (let c = 0; c < 3; c++) if (LIN[data[o + c]] < CHAR[c] * a) data[o + c] = Math.round(255 * toSrgb(CHAR[c] * a));
}

/** Further than this from the fire, mm, nothing is charred or browned. */
const BROWNS_MM = BROWN[1] + 1.5 * RAGGED;
/** Chars one texel of a film (`o` in `data`), at `u`, `v` of its uv and x, y mm (y down), so far (`d`) from the fire. `mix`: for its own use. */
function charAt(data: Uint8Array, o: number, cells: Uint8Array, u: number, v: number, x: number, y: number, d: number, mix: number[]): void {
  if (d > BROWNS_MM) { if (d <= CHARRED_MM) noDarkerThanChar(data, o); return; }
  const e = d - RAGGED * Math.max(0, fbm2D(x, y, 23, 0.45, 3) + 0.5 * fbm2D(x, y, 29, 2.2, 2)), black = 1 - smooth(BLACK[0], BLACK[1], e), brown = BROWNED * (1 - smooth(BROWN[0], BROWN[1], e));
  if (brown <= 0) return noDarkerThanChar(data, o);
  // (it only darkens: what the fire has painted blacker stays so, or the char would be a pale line round the hole)
  const a0 = data[o + 3] / 255, a1 = black + (1 - black) * (brown + (1 - brown) * a0);
  for (let c = 0; c < 3; c++) {
    const had = LIN[data[o + c]], laid = CHAR[c] * black + (1 - black) * (lin(BROWN_RGB[c]) * brown + (1 - brown) * had);
    mix[c] = Math.min(laid, Math.max(0, had + a1 - a0));
  }
  // (the painter's own hole is not quite this one, and has its table in it: nothing burnt is green or blue)
  for (let c = 1; c < 3; c++) mix[c] -= brown * Math.max(0, mix[c] - 0.75 * mix[c - 1]);
  for (let c = 0; c < 3; c++) data[o + c] = Math.round(255 * toSrgb(mix[c]));
  data[o + 3] = Math.round(255 * a1);
  noDarkerThanChar(data, o);
  const N = FILM_CELLS, a = Math.floor(u * N), b = Math.floor(v * N);
  for (let q = Math.max(0, b - 1); q <= Math.min(N - 1, b + 1); q++) for (let p = Math.max(0, a - 1); p <= Math.min(N - 1, a + 1); p++) cells[q * N + p] = 1;
}

/** The marks with the rim of every hole charred. `rect`: where on the page (mm, y down) the whole uv of the film lies. */
export function charredFilm(film: RtFilm, rect: readonly [number, number, number, number], fire: Fire): RtFilm {
  const [x0, y0, x1, y1] = rect, w = x1 - x0, h = y1 - y0;
  const px = film.tex.width / film.crop[2], py = film.tex.height / film.crop[3];
  // what the picture covers now, in its texels; it grows where a hole's rim is not in it
  const had = { x: Math.round(film.crop[0] * px), y: Math.round(film.crop[1] * py), w: film.tex.width, h: film.tex.height }, box = [had.x, had.y, had.x + had.w, had.y + had.h];
  if (!film.skin) for (let y = 0; y <= h; y += 0.4) for (let x = 0; x <= w; x += 0.4) {
    if (fire(x0 + x, -(y0 + y)) > BROWNS_MM) continue;
    const i = (x / w) * px, j = (y / h) * py;
    box[0] = Math.min(box[0], Math.max(0, Math.floor(i) - 2)); box[2] = Math.max(box[2], Math.min(Math.round(px), Math.ceil(i) + 2));
    box[1] = Math.min(box[1], Math.max(0, Math.floor(j) - 2)); box[3] = Math.max(box[3], Math.min(Math.round(py), Math.ceil(j) + 2));
  }
  const W = box[2] - box[0], H = box[3] - box[1], data = new Uint8Array(4 * W * H), cells = film.cells.slice(), mix = [0, 0, 0];
  for (let j = 0; j < had.h; j++) data.set(film.tex.data.subarray(4 * j * had.w, 4 * (j + 1) * had.w), 4 * ((j + had.y - box[1]) * W + had.x - box[0]));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (box[0] + i + 0.5) / px, v = (box[1] + j + 0.5) / py, x = x0 + u * w, y = y0 + v * h;
    charAt(data, 4 * (j * W + i), cells, u, v, x, y, fire(x, -y), mix);
  }
  return { ...film, tex: { width: W, height: H, data }, crop: [box[0] / px, box[1] / py, W / px, H / py], cells };
}

/** The picture of a burnt edge has so many texels to a mm, and no more than this in all; it lies so far over the paper (under all other marks). */
const EDGE_PX = 10, EDGE_MOST = 4e6, OVER_MM = 0.012;
/** The colour of a face at a spot (mm, y down), sRGB 0..1: of its picture, or `plain` (linear). Its uv is a straight map of where it lies. */
export function colourOn(face: RtMesh, picture: RtTexture | null, plain: V3): (x: number, y: number, into?: V3) => V3 {
  const even = plain.map(toSrgb) as V3, { positions: P, uvs: U, indices: I } = face;
  if (!picture || !U || !I.length) return () => even;
  const at = (i: number): [number, number] => [P[3 * i], P[3 * i + 1]], a = I[0], [ax, ay] = at(a);
  let b = a, c = a, far = 0, wide = 0;
  for (const i of I) { const [x, y] = at(i), d = Math.hypot(x - ax, y - ay); if (d > far) [far, b] = [d, i]; }
  const [bx, by] = at(b), cross = (i: number): number => (bx - ax) * (at(i)[1] - ay) - (by - ay) * (at(i)[0] - ax);
  for (const i of I) if (Math.abs(cross(i)) > Math.abs(wide)) [wide, c] = [cross(i), i];
  if (!wide) return () => even;
  const [cx, cy] = at(c), { width: w, height: h, data: D } = picture;
  return (x, y, into = [0, 0, 0]) => {
    const s = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / wide, t = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / wide;
    const u = U[2 * a] + s * (U[2 * b] - U[2 * a]) + t * (U[2 * c] - U[2 * a]), v = U[2 * a + 1] + s * (U[2 * b + 1] - U[2 * a + 1]) + t * (U[2 * c + 1] - U[2 * a + 1]);
    const o = 4 * (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w))));
    into[0] = D[o] / 255; into[1] = D[o + 1] / 255; into[2] = D[o + 2] / 255;
    return into;
  };
}

/** Scorch reaches so far in from an edge, mm, from here to there (as Standard draws it, render/shaders/paper.ts); and how brown it is at the char (burn/look.ts). */
const SCORCH_MM = [2, 7] as const, SCORCH = 0.8;
/**
 * The marks along an edge that was cut with fire: nobody painted them. The brown of every burn in the program (burn/look.ts), and at the rim the same char
 * as round a hole. `face` y down, `under`: its colour.
 */
export const edgeMarks = (...a: Parameters<typeof edgeMarksSteps>): { mesh: RtMesh; film: RtFilm } | null => finish(edgeMarksSteps(...a));
/** edgeMarks() in small parts. */
export function* edgeMarksSteps(face: RtMesh, fire: Fire, under: ReturnType<typeof colourOn>, fresh = false): Generator<void, { mesh: RtMesh; film: RtFilm } | null> {
  const { positions: P, indices: I } = face, box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const i of I) for (let c = 0; c < 2; c++) { box[c] = Math.min(box[c], P[3 * i + c] - 0.2); box[c + 2] = Math.max(box[c + 2], P[3 * i + c] + 0.2); }
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
  if (!(w > 0) || !(h > 0)) return null;
  const px = Math.min(EDGE_PX, Math.sqrt(EDGE_MOST / (w * h))), W = Math.max(1, Math.ceil(w * px)), H = Math.max(1, Math.ceil(h * px));
  const data = new Uint8Array(4 * W * H), cells = new Uint8Array(FILM_CELLS ** 2), tint: V3 = [1, 1, 1], rag = [0, 0, 0, 0], mix = [0, 0, 0], crust: Crust = { ash: 0, crack: 0, flake: 0 };
  const seen: V3 = [0.5, 0.5, 0.5], looks = [0.5, 0.5, 0.5], was = [0.5, 0.5, 0.5];
  const half = (v: number): number => Math.min(1, Math.max(0, 0.5 + 0.65 * v)), slow = fbmAt(17, 6.5, 2), quick = fbmAt(19, 1.4, 2), patch = fbmAt(7, 1.6, 2);
  yield;
  yield* ragTileSteps(); // (made for the first fire: ragAt)
  const some = Math.max(2, Math.round(8000 / W));
  // (what the fire did to a texel, all of it at once: how far it was is asked once)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!i && j % some === some - 1) yield;
    const u = (i + 0.5) / W, v = (j + 0.5) / H, x = x0 + u * w, y = y0 + v * h, d = fire(x, -y), o = 4 * (j * W + i);
    if (d > SCORCH_MM[1]) continue;
    const wide = SCORCH_MM[0] + (SCORCH_MM[1] - SCORCH_MM[0]) * (0.7 * half(slow(x, y)) + 0.3 * half(quick(x, y))), spots = half(patch(x, y));
    ragAt(x, y, rag);
    const sc = rimScorch(SCORCH * Math.max(0, 1 - d / wide), d, rag[2], spots);
    scorchTint(sc, tint);
    const own = under(x, y, seen), chroma = fresh ? chromaOf(255 * own[0], 255 * own[1], 255 * own[2]) : 0;
    for (let c = 0; c < 3; c++) { const q = own[c]; looks[c] = lin(chroma ? browned(255 * q * tint[c], 255 * q, c, sc, chroma) / 255 : q * tint[c]); was[c] = lin(q); }
    if (filmFor(looks, was, data, o))
      cells[Math.floor((j / H) * FILM_CELLS) * FILM_CELLS + Math.floor((i / W) * FILM_CELLS)] = 1;
    charAt(data, o, cells, u, v, x, y, d, mix);
    // (ash, cracks and flakes on the char: burn/crust.ts)
    const near = Math.max(0, d);
    if (fresh && data[o + 3] && near <= 3) applyCrust(data, o, crustAt(x, y, near, blackMm(rag[2], spots), crust));
  }
  yield;
  const film: RtFilm = { tex: { width: W, height: H, data }, crop: [0, 0, 1, 1], cells };
  const uvs = Float32Array.from({ length: (P.length / 3) * 2 }, (_, k) => (k & 1 ? (P[3 * (k >> 1) + 1] - y0) / h : (P[3 * (k >> 1)] - x0) / w)), indices = paintedTriangles(film, uvs, I, 0, I.length);
  return indices.length ? { mesh: { ...face, positions: P.map((v, k) => (k % 3 === 2 ? v + OVER_MM : v)), uvs, indices }, film } : null;
}

/** What the lift of a sheet's burnt edge is known by. */
export const liftKey = (s: Pick<Sheet3D, 'id' | 'meshVersion'>): string => `edge ${s.id} ${s.meshVersion}`;

/** The bend of a card that lies flat on something (a folded card knows its own: standing.ts). */
const lyingCurl = (sc: Scene3D, card: Sheet3D, fire: Fire): Generator<void, Curl | null> => curlSteps(fire, sc.widthMm, sc.heightMm, gluedOn(sc), true, `lies ${sc.version}`);

/**
 * The scene with its card, and the films on it, thin and bent at the rim of every burnt hole; and every sheet that was cut with fire thin at its edge.
 */
export const thinBurnt = (sc: Scene3D): Scene3D => finish(thinBurntSteps(sc));

/** thinBurnt() in small parts: a large card with a burnt hole is cut up for seconds. */
/** `made`: a sheet that was cut out with fire as a worker made it, thinned already; null: it is not one of those. */
export function* thinBurntSteps(sc: Scene3D, made?: (s: Sheet3D) => Generator<void, Mesh3D | null>): Generator<void, Scene3D> {
  const card = sc.sheets.find((s) => s.kind === 'card'), fire = card?.material.charred;
  if (!sc.sheets.some((s) => s.material.charred)) return sc;
  const bent = card && fire ? (card.material.curl !== undefined ? card.material.curl : yield* lyingCurl(sc, card, fire)) : null;
  // (the card's own burnt edge lifts from the table besides)
  const own_ = card?.material.freshEdge && card.material.burntEdge && card.material.curl === undefined ? edgeLift(card.material.burntEdge, boxOf(card.mesh), RIM_LIFT.card, `edge ${sc.version}`, gluedOn(sc)) : null;
  const curl: Curl | null = own_ ? { key: `${bent?.key}|${own_.key}`, at: (x, y) => Math.max(bent?.at(x, y) ?? 0, own_.at(x, y)) } : bent;
  /** A piece cut out with fire: its edge lifts past its glue. */
  const lifted = (s: Sheet3D): Curl | null => (s.material.freshEdge && s.material.burntEdge ? edgeLift(s.material.burntEdge, boxOf(s.mesh), RIM_LIFT.piece, liftKey(s)) : null);
  // (the marks of a folded card lie on its panel already: standing.ts marksOn)
  const thick = card?.material.thicknessMm ?? 0, paper = card && fire && (yield* thinSteps(card.mesh, fire, thick, curl)), own = (s: Sheet3D): boolean => s.id === PEELS_ID && !s.material.drawnAt && !!s.material.decal;
  // (the marks are asked for by the page as it was drawn, but they lie on the paper as it is now: by its fire both go down alike)
  const sheets: Sheet3D[] = [];
  for (const s of sc.sheets) {
    if (s.kind === 'paper') sheets.push(s.material.charred ? { ...s, mesh: (made && (yield* made(s))) ?? (yield* thinSteps(s.mesh, s.material.charred, s.material.thicknessMm, lifted(s))) } : s);
    else if (s === card && paper) sheets.push({ ...s, mesh: paper });
    else if (paper && s.kind === 'film' && s.mesh.index.length) sheets.push({ ...s, mesh: curl && own(s) ? marksOver(paper, s.material.decal!.rect) : yield* thinSteps(s.mesh, fire!, thick, curl) });
    else sheets.push(s);
  }
  return { ...sc, sheets };
}
