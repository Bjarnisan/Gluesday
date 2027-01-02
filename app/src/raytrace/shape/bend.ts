/**
 * The bend of its own that a glued piece has from how it was cut, carried and stuck down, and the bulges of a big sheet. Paper cannot make a dome, so a
 * bend here is never a round hill. It is one of these:
 *   ridge  the piece stands along one soft fold right across it and touches on both sides of it
 *   flap   one side lies down, the other goes up from a line as a flat face
 *   roll   one end goes up in one even bend, as paper comes off a roll or out of a warm hand
 *   hem    a big sheet only: a strip along an edge, or a corner, goes up from a line
 *   bulge  a big sheet only: a wedge that starts at a point inside and opens towards an edge, two flat faces with a fold between them
 * The faces are planes, so each has ONE light; what one sees is the line where two of them meet. Every bend is 0 somewhere in the piece: there it touches.
 *
 * SEEN in five real collages (references 06 school-collage and cut-torn-collage, 08 kids-cutout-collage-flowers, 12 snowman-card, 06 ransom-letters):
 * about half of all pieces are lit evenly; of the others most have one straight border between a light and a dark face and some are lighter towards
 * one end; the snowman of thick card is even all over. The angles are ESTIMATED from the light, nobody measured them.
 */
import { fbmAt } from '../../geometry/noise';
import { hashSeed, mulberry32 } from '../../util/random';

type Height = (u: number, v: number) => number;
/** mm of the flat sheet, u right, v up (0 at its top); never below 0. `near`: on a fold, where the mesh has to be finer. */
export interface Bend { z: Height; near(u: number, v: number): boolean; high: number }

export interface Bent {
  seed: number;
  W: number;
  H: number;
  thicknessMm: number;
  /** 0 = lies flat, 1 = as a Weekend crafter leaves it. */
  much: number;
  /** The way of the fibres (radians, v up): along it paper bends most easily. */
  grain: number;
  /** 0..1 at a place: is there paper; how well the glue holds it there. */
  on(u: number, v: number): number;
  bond(u: number, v: number): number;
  /** From the outline to the middle of its broadest part, mm. */
  deep: number;
  /** Pieces that hands have kinked (grips.ts): 0..1, how much sharper its one bend is than that of a sheet nobody held, which rolls and never creases. Absent: 0. */
  crisp?: number;
  /** It was folded and opened again: one straight sharp line across its middle, two flat faces like a roof. */
  roof?: boolean;
}

/** A piece narrower than this folds as a whole; a wider one bulges at its edges. */
const BIG_MM = 85;
/** One of so many tries is taken: the one the glue holds back least. */
const TRIES = 7;
/** No glued sheet stands higher than this, mm. */
const MOST_MM = 2.7;
/** A folded piece stands higher: it was never pressed flat again. */
const ROOF_MM = 3.5;
const DEG = Math.PI / 180;

/** The larger (or, with k below 0, the smaller) of two heights, round where they are within |k| of each other. */
function meet(a: number, b: number, k: number): number {
  const s = Math.abs(k), h = Math.max(s - Math.abs(a - b), 0);
  return k > 0 ? Math.max(a, b) + (h * h) / (4 * s) : Math.min(a, b) - (h * h) / (4 * s || 1);
}

/** Thick card hardly bends in a hand, thin paper does by itself. 1 for construction paper, half as much for card of 0.3 mm (the snowman of reference 12 is even all over). */
export const givesWay = (thicknessMm: number): number => Math.min(1.4, Math.max(0.1, (0.22 / Math.max(0.05, thicknessMm)) ** 2));

export function bendOf(o: Bent): Bend | null {
  // (by its depth, not its size: a letter is large and narrow, all of it is close to its glue)
  const { W, H, seed } = o, much = o.much * givesWay(o.thicknessMm) * Math.min(1, Math.max(0, (o.deep - 1.5) / 4)), rnd = mulberry32(hashSeed(seed, 'bend'));
  // (a hand is not a ruler: the line wanders a little)
  const lines = new Map<number, Height>(), wander = (u: number, v: number, n: number): number => { let f = lines.get(n); if (!f) lines.set(n, (f = fbmAt(seed ^ (0x3a1 + n), 17, 2))); return 0.7 * f(u, v); };
  // (a fold is made with fingers, not by how the sheet was stuck down: whatever `much` is, but never in a narrow piece)
  if (o.roof && Math.min(W, H) >= 14 && Math.min(W, H) < BIG_MM && o.deep > 3) {
    const roof = whole(o, mulberry32(hashSeed(seed, 'roof')), 1, (u, v) => 0.25 * wander(u, v, 11));
    return roof && { z: roof.z, near: roof.near, high: roof.high };
  }
  if (!(much > 0.04) || Math.min(W, H) < 9) return null;
  const parts: Bend[] = [], big = Math.min(W, H) >= BIG_MM && o.deep > 0.3 * BIG_MM;
  if (big) {
    const n = Math.min(4, Math.floor(1.6 * much * (0.6 + 0.8 * rnd()) + rnd()));
    for (let i = 0; i < n; i++) parts.push((rnd() < 0.7 ? hem : bulge)(o, rnd, much, (u, v) => wander(u, v, i)));
  } else if (rnd() < Math.min(0.9, 0.3 + 0.32 * much) * Math.sqrt(Math.min(1, givesWay(o.thicknessMm)))) {
    const one = whole(o, rnd, much, (u, v) => wander(u, v, 9));
    if (one) parts.push(one);
  }
  if (!parts.length) return null;
  return {
    high: Math.max(...parts.map((p) => p.high)),
    z: (u, v) => { let z = 0; for (const p of parts) z = Math.max(z, p.z(u, v)); return z; },
    near: (u, v) => parts.some((p) => p.near(u, v)),
  };
}

/** Points of the piece, about 200 of them. */
function points(o: Bent): [number, number, number][] {
  const step = Math.max(0.8, Math.sqrt((o.W * o.H) / 260)), out: [number, number, number][] = [];
  for (let v = -step / 2; v > -o.H; v -= step) for (let u = step / 2; u < o.W; u += step) if (o.on(u, v) > 0.5) out.push([u, v, o.bond(u, v)]);
  return out;
}

function whole(o: Bent, rnd: () => number, much: number, wander: Height): Bend | null {
  const at = points(o);
  if (at.length < 12) return null;
  // the long way of the piece: a strip bends across it, a round piece where it likes, and both more easily along the fibres
  let mu = 0, mv = 0, uu = 0, vv = 0, uv = 0;
  for (const [u, v] of at) { mu += u; mv += v; }
  mu /= at.length; mv /= at.length;
  for (const [u, v] of at) { uu += (u - mu) ** 2; vv += (v - mv) ** 2; uv += (u - mu) * (v - mv); }
  const axis = 0.5 * Math.atan2(2 * uv, uu - vv), s = Math.hypot(uu - vv, 2 * uv) / (uu + vv + 1e-9), fibres = o.grain;
  const kind = rnd(), what = o.roof || kind < 0.52 ? 'ridge' : kind < 0.82 || (o.crisp ?? 0) > 0.3 ? 'flap' : 'roll';
  // the angle between the faces. A real fold is one that is SEEN, the light of its two sides 15 to 25 % apart: a neater hand makes fewer of them, not many faint ones
  // (a roof: the folded triangles of reference 08 kids-cutout-collage-flowers, a line one can see and two clearly different faces; angles by eye)
  const turn = o.roof ? (20 + 8 * rnd()) * DEG * Math.sqrt(Math.min(1, givesWay(o.thicknessMm))) : (9 + 11 * rnd() ** 1.2) * DEG * Math.min(1.2, 0.5 + 0.7 * much) * Math.sqrt(Math.min(1, givesWay(o.thicknessMm)));
  const soft = o.roof ? 0.3 + 0.3 * rnd() : (1.1 + 3 * rnd() ** 2) * (1 - 0.85 * (o.crisp ?? 0)), shift = rnd();
  let best: { z: Height; near: Bend['near']; high: number; held: number } | null = null;
  for (let i = 0; i < TRIES; i++) {
    // the direction of the fold line
    const r = rnd(), spread = (o.roof ? 0.5 : 0.9) * (rnd() - 0.5), line = r < s ? axis + Math.PI / 2 + spread : r < s + 0.6 * (1 - s) ? fibres + spread : Math.PI * rnd(), back = rnd() < 0.5 ? -1 : 1;
    const c = -Math.sin(line) * back, d = Math.cos(line) * back;
    let lo = 1e9, hi = -1e9;
    for (const [u, v] of at) { const x = u * c + v * d; lo = Math.min(lo, x); hi = Math.max(hi, x); }
    const long = hi - lo;
    if (long < 9) continue;
    // (a flap is the smaller part of the piece: with half of a large leaf up, its shadow was 3 mm wide, where real ones have 1 mm nearly everywhere)
    const place = (shift + 0.61803 * i) % 1, mid = lo + long * (what === 'flap' ? 0.62 + 0.2 * place : o.roof ? 0.4 + 0.2 * place : 0.3 + 0.4 * place), x =(u: number, v: number): number => u * c + v * d + wander(u, v);
    let z: Height, near: Bend['near'] = () => false, w = Math.min(soft, 0.3 * long);
    if (what === 'ridge') {
      // (both faces come down at the far ends: with a foot inside the piece there were two borders and a bright band between them)
      const a = (Math.tan(turn) * (hi - mid)) / long, b = (Math.tan(turn) * (mid - lo)) / long, h = 0.98 * a * (mid - lo), k = w * (a + b);
      z = (u, v) => { const t = x(u, v) - mid; return meet(0, meet(h + a * t, h - b * t, -k), 0.4 * h); };
      near = (u, v) => Math.abs(x(u, v) - mid) < w;
    } else if (what === 'flap') {
      const a = Math.tan(turn);
      z = (u, v) => meet(0, a * (x(u, v) - mid), w * a);
      near = (u, v) => Math.abs(x(u, v) - mid) < w;
    } else {
      const from = lo + 0.25 * (mid - lo), bent = Math.tan(turn) / (hi - from);
      z = (u, v) => 0.5 * bent * Math.max(0, x(u, v) - from) ** 2;
      w = 0;
    }
    let sum = 0, held = 0, high = 0, low = 1e9;
    for (const [u, v] of at) low = Math.min(low, z(u, v));
    for (const [u, v, g] of at) { const q = z(u, v) - low; sum += q; held += q * g; high = Math.max(high, q); }
    if (!(sum > 0)) continue;
    held /= sum;
    if (!best || held < best.held) best = { z: (u, v) => z(u, v) - low, near, high, held };
  }
  if (!best) return null;
  // (what stands on glue was pressed down again and stands less; none is as high as a tent)
  const { z, near, high, held } = best, most = Math.min(o.roof ? ROOF_MM : what === 'ridge' ? 2 : 1.4, (o.roof ? 0.16 : 0.09) * Math.min(o.W, o.H)), by = Math.min(o.roof ? 1 : 1.1 - 0.4 * held, most / high);
  return { z: (u, v) => Math.max(0, by * z(u, v)), near, high: by * high };
}

/** A strip along an edge, or a corner, that stands up from one line: where the glue ended and a hand held the sheet. */
function hem(o: Bent, rnd: () => number, much: number, wander: Height): Bend {
  const { W, H } = o, side = Math.floor(4 * rnd()), along = rnd(), wide = 14 + 34 * rnd(), slant = 0.9 * (rnd() - 0.5), ca = Math.cos(slant), sa = Math.sin(slant);
  const ou = side === 0 ? -1 : side === 1 ? 1 : 0, ov = side === 2 ? 1 : side === 3 ? -1 : 0, c = ou * ca - ov * sa, d = ou * sa + ov * ca;
  // (a point on the line, wide in from the edge)
  const u0 = (side === 0 ? 0 : side === 1 ? W : along * W) - ou * wide, v0 = (side === 2 ? 0 : side === 3 ? -H : -along * H) - ov * wide, x = (u: number, v: number): number => (u - u0) * c + (v - v0) * d + wander(u, v);
  const far = Math.max(x(0, 0), x(W, 0), x(0, -H), x(W, -H)), a = Math.min(Math.tan((3 + 6 * rnd()) * DEG * Math.min(1.4, much)), MOST_MM / far), w = 1.5 + 5 * rnd() ** 1.5;
  return { z: (u, v) => { const t = x(u, v); return t < -w ? 0 : meet(0, a * t, w * a); }, near: (u, v) => Math.abs(x(u, v)) < w, high: a * far };
}

/** From an apex inside the sheet two planes go up to a fold that ends at the edge: under the edge there is a low arch of air. */
function bulge(o: Bent, rnd: () => number, much: number, wander: Height): Bend {
  const { W, H } = o, side = Math.floor(4 * rnd()), along = 0.12 + 0.76 * rnd(), least = Math.min(W, H);
  const eu = side === 0 ? 0 : side === 1 ? W : along * W, ev = side === 2 ? 0 : side === 3 ? -H : -along * H, slant = 1.1 * (rnd() - 0.5);
  const iu = side === 0 ? 1 : side === 1 ? -1 : 0, iv = side === 2 ? -1 : side === 3 ? 1 : 0, ca = Math.cos(slant), sa = Math.sin(slant), du = iu * ca - iv * sa, dv = iu * sa + iv * ca;
  const long = Math.min(110, least * (0.22 + 0.4 * rnd() ** 1.3)), au = eu + du * long, av = ev + dv * long, w1 = 0.16 + 0.42 * rnd(), w2 = 0.16 + 0.42 * rnd();
  // (as an angle between the faces: 3 to 12 degrees, and never higher than a sheet that lies on a table stands)
  const want = (3 + 9 * rnd() ** 1.3) * DEG * Math.min(1.4, much), top = Math.min(MOST_MM, (want * long) / (1 / Math.tan(w1) + 1 / Math.tan(w2))), up = top / long;
  const w = 2.5 + 6 * rnd(), k = w * up * (1 / Math.tan(w1) + 1 / Math.tan(w2));
  // p: along the fold, away from the apex; q: across it
  const pq = (u: number, v: number): [number, number] => { const x = u - au, y = v - av; return [-(x * du + y * dv), x * -dv + y * du + wander(u, v)]; };
  const z: Height = (u, v) => {
    const [p, q] = pq(u, v);
    if (p < -w) return 0;
    const a = up * (p + q / Math.tan(w1)), b = up * (p - q / Math.tan(w2));
    // (the faces are full height on the fold line, where q = 0, and come down to 0 where the wedge ends)
    return Math.max(0, meet(0, meet(a, b, -k), 0.45 * top)) * Math.min(1, Math.max(0, (p + w) / (3 * w)));
  };
  return { z, near: (u, v) => { const [p, q] = pq(u, v); return p > 0 && p < long + 5 && Math.abs(q) < 0.6 * w; }, high: top };
}
