/**
 * White glue that came out beside yarn when it was pressed down, for a final picture: one long bead on one side, thickest somewhere in its
 * middle, out from under the yarn (references 11 kid-letter-k: beads of about 5 to 16 mm, up to 3 mm wide, beside yarn of 3.4 mm). Where it came
 * out is not decided here (craftbox/sprites.ts: the same places as in every other view). It becomes a body of glue like any other
 * (three/scene3d/glueMesh.ts) and is rounded, pressed flat under the yarn and coloured like all wet white glue (matter/bead.ts, onGlue.ts).
 */
import type { YarnLine } from '../../craftbox/sprites';
import { HIDDEN, seepReach, type Seep } from '../../craftbox/seep';
import { fbm2D } from '../../geometry/noise';
import type { Bulge } from '../matter/bead';
import type { HeightField } from '../../three/scene3d/glueField';
import { groundUnder, meshGlue, planGlue, type GlueMesh } from '../../three/scene3d/glueMesh';
import { hashSeed, mulberry32 } from '../../util/random';
import type { RtMesh } from '../scene';

const STEP_MM = 0.2, SPACING_MM = 0.2, MAX_CELLS = 24000;
/** How high it is before it is rounded, mm, and how steeply it gets there from its outline; and how far it goes under the yarn, in half widths of it. */
const BODY = 0.13, FOOT = 0.18, UNDER = 0.5;
/**
 * It runs out low on the paper: with its foot it meets the card at some 20 to 25 degrees. Wet white glue on paper meets it at some 15 to 25 (an estimate, no
 * photo in the references shows it from the side); a bead laid from the bottle (matter/bead.ts WET) is steeper.
 */
export const SQUEEZED: Bulge = { rim: 0.22, highest: 0.7, keep: 1, thin: 1, lumps: 0 };

/** Its outermost foot goes so far down into the card, mm, over so much of its width. */
const SEAT = 0.05, SEAT_MM = 0.5;

/**
 * It wets the paper. Glue is made to hang a hair above what it lies on (glueMesh.ts LIFT_MM, and the highest point near by): from close that gap was a black
 * line round the bead. `bead`: its uv is thickness and distance to the outline, mm.
 */
export function seated(bead: RtMesh): RtMesh {
  const positions = bead.positions.slice(), uv = bead.uvs!;
  for (let i = 0; i < positions.length / 3; i++) positions[3 * i + 2] -= SEAT * Math.max(0, 1 - Math.max(0, uv[2 * i + 1]) / SEAT_MM) ** 2;
  return { ...bead, positions };
}

/** One bead as a field over the card (mm, y down). `R`: half of the yarn's width. */
export function squeezedField(line: YarnLine, spot: { at: number; way: number; much: number }, R: number, seed: number, to: (x: number, y: number) => [number, number]): HeightField | null {
  const rnd = mulberry32(hashSeed(seed, 'squeezed', spot.at)), n = line.pts.length;
  const long = R * (3.6 + 6.6 * rnd() ** 1.2) * (0.8 + 0.25 * spot.much), wide = R * (0.45 + 1.15 * rnd()) * (0.75 + 0.35 * spot.much), lean = 0.6 + rnd();
  const P = line.pts.map(([x, y]) => to(x, y)), S = [0];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const i0 = Math.min(n - 1, Math.max(0, spot.at)), from = Math.max(0, S[i0] - long * (0.3 + 0.4 * rnd())), end = Math.min(S[n - 1], from + long);
  if (end - from < R) return null;
  // (the side it came out on: `way` is a direction in the yarn's own frame)
  const [px, py] = line.pts[i0], out = to(px + Math.cos(spot.way), py + Math.sin(spot.way)), a = P[Math.max(0, i0 - 1)], b = P[Math.min(n - 1, i0 + 1)];
  const side = (out[0] - P[i0][0]) * -(b[1] - a[1]) + (out[1] - P[i0][1]) * (b[0] - a[0]) >= 0 ? 1 : -1;
  /** How far it reaches from the middle of the yarn, at `s` mm along it. */
  const reach = (s: number): number => {
    const t = (s - from) / (end - from);
    if (t <= 0 || t >= 1) return 0;
    const full = Math.sin(Math.PI * t ** lean) ** 0.65;
    return 0.95 * R * Math.min(1, 2.2 * full) + wide * full * (1 + 0.45 * fbm2D(s, 3.7, seed ^ spot.at, 3.2, 2));
  };
  const near = P.map((p, i) => ({ p, i })).filter(({ i }) => S[i] > from - 2 * R && S[i] < end + 2 * R), pad = R + 1.6 * wide + 1;
  const xs = near.map(({ p }) => p[0]), ys = near.map(({ p }) => p[1]);
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, x1 = Math.max(...xs) + pad, y1 = Math.max(...ys) + pad;
  const w = Math.ceil((x1 - x0) / STEP_MM) + 1, h = Math.ceil((y1 - y0) / STEP_MM) + 1, d = new Float32Array(w * h), z = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const x = x0 + i * STEP_MM, y = y0 + j * STEP_MM;
    let best = Infinity, s = 0, q = 0;
    for (const { p, i: m } of near) {
      if (m + 1 >= n) continue;
      const cx = P[m + 1][0] - p[0], cy = P[m + 1][1] - p[1], l2 = cx * cx + cy * cy;
      if (!l2) continue;
      const t = Math.min(1, Math.max(0, ((x - p[0]) * cx + (y - p[1]) * cy) / l2)), ex = x - p[0] - t * cx, ey = y - p[1] - t * cy, far = ex * ex + ey * ey;
      if (far < best) { best = far; s = S[m] + t * Math.sqrt(l2); q = Math.sqrt(far) * ((-cy * ex + cx * ey) * side >= 0 ? 1 : -1); }
    }
    const r = reach(s), slope = (reach(s + 0.2) - reach(s - 0.2)) / 0.4;
    d[k] = r > 0 ? Math.min((r - q) / Math.hypot(1, slope), q + UNDER * R) : -Math.max(0.1, from - s, s - end);
    z[k] = d[k] > 0 ? BODY * (1 - Math.exp((-FOOT * d[k]) / BODY)) : 2 * d[k];
  }
  return { w, h, x0, y0, step: STEP_MM, d, z, extra: new Float32Array(w * h) };
}

/** New white glue (craftbox/seep.ts): a spot of the thin line under the yarn that came out at one side. It dried clear (matter/bead.ts DRIED). */
export function seepField(line: YarnLine, spot: Seep, R: number, seed: number): HeightField | null {
  const n = line.pts.length, P = line.pts, S = [0];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const long = spot.long * R, from = S[Math.min(n - 1, spot.at)] - long / 2, end = from + long;
  const reach = (s: number): number => R * seepReach(spot, (s - from) / long) * (1 + 0.16 * fbm2D(s, 3.7, seed ^ spot.at, 0.9, 2));
  const near = P.map((p, i) => ({ p, i })).filter(({ i }) => S[i] > from - R && S[i] < end + R);
  if (near.length < 2) return null;
  const pad = R * (1.3 + spot.much) + 0.4;
  const xs = near.map(({ p }) => p[0]), ys = near.map(({ p }) => p[1]);
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, x1 = Math.max(...xs) + pad, y1 = Math.max(...ys) + pad;
  const w = Math.ceil((x1 - x0) / STEP_MM) + 1, h = Math.ceil((y1 - y0) / STEP_MM) + 1, d = new Float32Array(w * h), z = new Float32Array(w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const x = x0 + i * STEP_MM, y = y0 + j * STEP_MM;
    let best = Infinity, s = 0, side = 1;
    for (const { p, i: m } of near) {
      if (m + 1 >= n) continue;
      const cx = P[m + 1][0] - p[0], cy = P[m + 1][1] - p[1], l2 = cx * cx + cy * cy;
      if (!l2) continue;
      const t = Math.min(1, Math.max(0, ((x - p[0]) * cx + (y - p[1]) * cy) / l2)), ex = x - p[0] - t * cx, ey = y - p[1] - t * cy, far = ex * ex + ey * ey;
      if (far < best) { best = far; s = S[m] + t * Math.sqrt(l2); side = -cy * (x - p[0]) + cx * (y - p[1]) >= 0 ? 1 : -1; }
    }
    const whole = reach(s), r = side === spot.way ? whole : Math.min(whole, HIDDEN * R);
    d[k] = r > 0 ? r - Math.sqrt(best) : -Math.max(0.1, from - s, s - end);
    z[k] = d[k] > 0 ? BODY * (1 - Math.exp((-FOOT * d[k]) / BODY)) : 2 * d[k];
  }
  return { w, h, x0, y0, step: STEP_MM, d, z, extra: new Float32Array(w * h) };
}

/** White glue that dried clear (three/scene3d/glue.ts, look pva); in a photo it is matter/table.ts glue-seep. */
export const DRY_WHITE = { color: [0.72, 0.72, 0.67] as [number, number, number], roughness: 0.2, opacity: 0.08 };

/** It keeps its height (matter/bead.ts DRIED lets most of it sink into the paper, and so little as this lies under the paper's tooth). */
export const SEEPED: Bulge = { rim: 0.4, highest: 0.45, keep: 0.45, thin: 1, lumps: 0.2 };

/** All of it beside one yarn, as bodies of glue in the scene (mm, y up). `ground`: how high the card is (y down). */
export function squeezedGlue(lines: readonly YarnLine[], sizeMm: number, seed: number, to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, W: number, H: number): GlueMesh[] {
  return lines.flatMap((l) => (l.glue ?? []).flatMap((spot) => {
    // (lines of new pieces come already where they lie)
    const f = l.dried ? seepField(l, spot as Seep, (sizeMm / 2) * l.thin, seed) : squeezedField(l, spot, (sizeMm / 2) * l.thin, seed, to), plan = f && planGlue(f, { at: [1, 0, 0, -1, 0, 0], W, H, spacingMm: SPACING_MM, maxCells: MAX_CELLS, fine: true });
    const mesh = plan && meshGlue(plan, groundUnder(plan, (x, y) => ground(x, -y)), { look: l.dried ? 'pva' : 'milk', opacity: 1, seed: hashSeed(seed, 'glue3d') % 1000, origin: [0, 0] });
    return mesh ? [mesh] : [];
  }));
}
