/** The furthest a leaning side runs out, mm. */
const LEAN_MOST = 0.6;

/**
 * The cut edge of a sheet as a body (final picture only). The scene gives a smooth slanted wall; here it gets what a blade or a tear
 * leaves: a side that bulges and is uneven, a burr along the rim, and loose fibres as real hairs with a shadow of their own.
 *
 * WATERTIGHT: the new side starts and ends exactly on the rims of the two faces, and only ever stands OUTWARDS from the old one.
 */
import { fbmAt, hash2 } from '../../geometry/noise';
import { mulberry32 } from '../../util/random';
import { finish } from '../../util/steps';
import type { RtMesh } from '../scene';
import type { Fringe } from '../../three/scene3d/fringe';
import { Soup } from './soup';
import { wedge } from './tear';

export interface EdgeLook {
  /** mm: how far the side bulges in the middle, how uneven it is, how high the burr stands over the face. */
  bulge: number;
  rough: number;
  burr: number;
  /** The side leans: how far out its foot runs for each mm of its height, and how far from facing up it takes the light at a spot, radians
   *  (shape/rims.ts). Absent = it stands as the wall does. */
  lean?: { run: number; tilt(x: number, y: number): number };
  /** Loose fibres per mm of edge, their mean and greatest length, half their width, mm. */
  hairs: number;
  hairMm: number;
  hairMax: number;
  hairR: number;
  /** A paper of long fibres (washi): these stand out as well (three/scene3d/fringe.ts, which 3D paper draws). */
  long?: Fringe;
  /** Fibres also grow this far in from the edge (a torn band), mm. */
  band: number;
  /** ... or as wide as the band is at this uv (a tear with two lines), on its slope of a sheet `thick` mm. */
  tear?: { gap: (u: number, v: number) => number; thick: number };
  seed: number;
  /** What the tool did to the side of a thick sheet (look.ts). Absent: a thin sheet, or a clean cut. */
  broke?: EdgeBreak;
  /** How far the fibres rise and fall as they run (1 = as of a blade), and shreds per square mm of torn band. */
  lie?: number;
  shreds?: number;
  /** Pulled fibres that stand out at the very edge of a tear, besides `hairs` (most of those grow on the band and never reach past the outline): per mm in a common stretch, mean and greatest length, half their width, mm. */
  fur?: { perMm: number; mm: number; most: number; r: number };
  /** Another edge along a part of the outline (a ripped run of a cut piece): its look, and how much of it there is at a uv, 0..1. */
  part?: { look: EdgeLook; share: (u: number, v: number) => number };
}

/**
 * The side of a thick sheet as a tool leaves it. From the face the blade first presses the fibres over into a round shoulder, down to `at` of
 * the thickness; below that the card gives way and breaks, in the thin layers it was made in. Everything stands outwards only.
 */
export interface EdgeBreak {
  at: number;
  /** How far the broken part stands out, and the scores a blade drags down the side, mm. */
  out: number;
  streak: number;
  /** 0..1: how round the pressed shoulder is. */
  shoulder: number;
  /** Fibres that stick out of the break, per mm of edge, and their mean length, mm. */
  hairs: number;
  hairMm: number;
  /** How far apart along the edge the shreds that hang on are, mm. */
  apartMm: number;
  thick: number;
}

/** Along the edge and through the sheet. */
const STEP_MM = 0.07;
const ROWS = [0, 0.12, 0.35, 0.62, 0.86, 1];
// (with a break: 0..1 is the shoulder, 1..2 the broken part below it)
const BROKE_STEP = 0.045;
const BROKE_ROWS = [0, 0.14, 0.36, 0.66, 1, 1.13, 1.27, 1.41, 1.55, 1.7, 1.85, 2];

/** One bent fibre, three-sided, pointed at its end (a very short one is straight: nobody sees it bend). */
export function hair(s: Soup, x: number, y: number, z: number, dx: number, dy: number, long: number, r: number, rnd: () => number, lie = 1): void {
  const parts = Math.max(long < 0.1 ? 1 : 2, Math.min(7, Math.ceil(long / 0.12))), step = long / parts, bend = ((rnd() - 0.5) * 1.5) / parts;
  // (lie below 0: a long one, that hangs down on what lies below)
  let rise = lie < 0 ? -0.04 / long : (rnd() - 0.45) * 0.35 * lie, wob = 0, last = -1;
  for (let i = 0; i <= parts; i++) {
    const w = r * (i === parts ? 0.35 : 1), first = s.points;
    for (let k = 0; k < 3; k++) {
      const a = (k * 2 * Math.PI) / 3 + 0.5, side = Math.cos(a), up = Math.sin(a);
      s.vert(x - dy * side * w, y + dx * side * w, z + up * w, -dy * side, dx * side, up);
    }
    if (last >= 0) for (let k = 0; k < 3; k++) {
      const n = (k + 1) % 3;
      s.tri(last + k, last + n, first + n);
      s.tri(last + k, first + n, first + k);
    }
    last = first;
    wob = 0.6 * wob + (rnd() - 0.5) * 0.7;
    const t = bend + wob * 0.6, c = Math.cos(t), q = Math.sin(t), ex = dx * c - dy * q;
    dy = dx * q + dy * c;
    dx = ex;
    x += dx * step;
    y += dy * step;
    z += rise * step;
    rise *= 0.8;
  }
}

export interface EdgeBody {
  side: RtMesh;
  hairs: RtMesh | null;
  /** The fibres that lie on a torn band. */
  felt: RtMesh | null;
  /** The loose fibres of `part`, which have the colour of torn ones. */
  ripped: RtMesh | null;
  /** Those that stick out of the break of a thick side, a little paler than the face. */
  broken: RtMesh | null;
}
/** What a place along an edge is like, however deep (edgeSteps column). */
interface Column { f: number; x: number; y: number; nx: number; ny: number; k: number; w: number; big: number; bulge: number; rough: number; burr: number; lean: number }
const newColumn = (): Column => ({ f: 0.5, x: 0.5, y: 0.5, nx: 0.5, ny: 0.5, k: 0.5, w: 0.5, big: 0.5, bulge: 0.5, rough: 0.5, burr: 0.5, lean: 0.5 });
/** Columns between two stops of edgeSteps(). */
const STOP = 500;

/** `frays`: how much edges facing this way have fibres, 0..1 (fewer and shorter). `wall`: 4 vertices per outline edge (three/scene3d/build.ts sheetMesh): top a, bottom a, bottom b, top b, normals outward. */
export const edgeBody = (wall: RtMesh, o: EdgeLook, frays?: (nx: number, ny: number) => number): EdgeBody => finish(edgeSteps(wall, o, frays));

/** edgeBody() in small parts. */
export function* edgeSteps(wall: RtMesh, o: EdgeLook, frays: (nx: number, ny: number) => number = () => 1): Generator<void, EdgeBody> {
  const { positions: P, normals: N, uvs: T, indices } = wall;
  const side = new Soup(), hairs = new Soup(), felt = new Soup(), ripped = new Soup(), broken = new Soup(), br = o.broke, stuck = mulberry32(o.seed ^ 0x5c3), rnd = mulberry32(o.seed), far = mulberry32(o.seed ^ 0x77), near = mulberry32(o.seed ^ 0x9d1);
  const firsts: number[] = [];
  for (let k = 0; k < indices.length; k += 6) firsts.push(Math.min(indices[k], indices[k + 1], indices[k + 2]));
  // where two edges meet at an angle nothing may stand out, or the corner would gape
  // (the ends of all edges by where they are: a table with the last one put in each place of it, and of each end the one before)
  const count = 2 * firsts.length, corner = (e: number): number => firsts[e >> 1] + (e & 1 ? 3 : 0), size = 1 << (32 - Math.clz32(2 * count + 7)), head = new Int32Array(size).fill(-1), prior = new Int32Array(count);
  const spot = new Float32Array(3), bits = new Int32Array(spot.buffer);
  const place = (v: number): number => {
    for (let c = 0; c < 3; c++) spot[c] = P[3 * v + c] + 0; // (never -0: it is the same place as 0)
    const k = Math.imul(bits[0], 0x9e3779b1) ^ Math.imul(bits[1], 0x85ebca6b) ^ Math.imul(bits[2], 0xc2b2ae35);
    return (k ^ (k >>> 15)) & (size - 1);
  };
  for (let e = 0; e < count; e++) { const k = place(corner(e)); prior[e] = head[k]; head[k] = e; }
  const sharp = (v: number): boolean => {
    // (unless just two end here and look the same way)
    let a = -1, b = -1, n = 0;
    for (let e = head[place(v)]; e >= 0; e = prior[e]) { const q = corner(e); if (P[3 * q] === P[3 * v] && P[3 * q + 1] === P[3 * v + 1] && P[3 * q + 2] === P[3 * v + 2]) (b = a), (a = q), n++; }
    return n !== 2 || N[3 * a] * N[3 * b] + N[3 * a + 1] * N[3 * b + 1] + N[3 * a + 2] * N[3 * b + 2] < 0.995;
  };
  const deepAt = fbmAt(o.seed ^ 0x6b1, 1.6, 2), ledgeAt = fbmAt(o.seed ^ 0x2a7, 0.06, 1), grainAt = fbmAt(o.seed ^ 0x38d, 0.11, 2), scoreAt = fbmAt(o.seed ^ 0x517, 0.08, 1);
  const bigAt = fbmAt(o.seed, 1.1, 2), smallAt = fbmAt(o.seed ^ 0x51, 0.24, 2), farAt = fbmAt(o.seed ^ 0x2f3, 11, 1), tuftAt = fbmAt(o.seed ^ 0x4c5, 1.3, 2);
  const levels = br ? BROKE_ROWS : ROWS, rows = levels.length;
  const here = newColumn(), before = newColumn(), after = newColumn();
  let snapped = stuck();
  let owed = rnd(), awaited = far(), pulled = near(), strewn = 0, done = 0, grown = 0;
  for (const q of firsts) {
    const a = 3 * q, b = 3 * (q + 1), c = 3 * (q + 2), d = 3 * (q + 3);
    const len = Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1]);
    if (!(len > 1e-6)) continue;
    const s0 = sharp(q), s1 = sharp(q + 3);
    const mix = (i: number, j: number, k: number, f: number): number => P[i + k] + (P[j + k] - P[i + k]) * f;
    const part = T ? o.part : undefined;
    const uvAt = (f: number): [number, number] => [T![2 * q] + (T![2 * q + 6] - T![2 * q]) * f, T![2 * q + 1] + (T![2 * q + 7] - T![2 * q + 1]) * f];
    let atF = NaN, atShare = 0;
    const shareAt = (f: number): number => {
      if (!part) return 0;
      if (f !== atF) atShare = part.share(...uvAt((atF = f)));
      return atShare;
    };
    const blend = (key: 'bulge' | 'rough' | 'burr', w: number): number => (w ? o[key] + (part!.look[key] - o[key]) * w : o[key]);
    const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    /** How deep the blade got at a place, as a share of the thickness, before the card broke. */
    const depth = (f: number): number => (br ? Math.min(0.85, Math.max(0.15, br.at + 0.3 * deepAt(mix(b, c, 0, f), mix(b, c, 1, f)))) : 0);
    /** A row of the mesh at a place: how far through the sheet it lies. */
    const through = (f: number, v: number): number => (br ? (v <= 1 ? v * depth(f) : depth(f) + (v - 1) * (1 - depth(f))) : v);
    /** What the tool did to the side there, mm outwards: nothing at either rim. */
    const tool = (f: number, s: number, x: number, y: number, nx: number, ny: number): number => {
      const q = y * nx - x * ny, z = s * br!.thick, at = depth(f);
      // (the old wall leans from the rim of the face out to the outline: rounded, the shoulder stands out from that slope)
      const lean = Math.max(0, (x - mix(a, d, 0, f)) * nx + (y - mix(a, d, 1, f)) * ny);
      const round = br!.shoulder * lean * Math.max(0, Math.sin((Math.PI / 2) * Math.min(1, s / at)) - s);
      const low = smooth(at - 0.06, at + 0.08, s) * (1 - smooth(0.9, 1, s));
      // layers: ledges that run along the side for a millimetre or so, and the grain of the break
      const ledge = ledgeAt(q * 0.07, z), grain = grainAt(q, z * 0.35);
      // here and there a shred hangs on
      const u = q / br!.apartMm, k = Math.floor(u), flap = 1 + 2 * Math.max(0, 1 - (Math.abs(u - k - 0.15 - 0.7 * hash2(k, 0, o.seed ^ 0x49f)) * br!.apartMm) / 0.6);
      const score = br!.streak * Math.max(0, 0.3 + scoreAt(q, z * 0.04)) * Math.sin(Math.PI * Math.min(1, Math.max(0, s)));
      return round + score + br!.out * low * flap * Math.max(0, 0.4 + 0.7 * ledge + 0.9 * grain);
    };
    /** All of a place f along that is the same however deep it lies: where it is, which way is out, and how it is worn there. */
    const column = (f: number, C: Column): void => {
      const x = mix(b, c, 0, f), y = mix(b, c, 1, f);
      let nx = N[a] + (N[d] - N[a]) * f, ny = N[a + 1] + (N[d + 1] - N[a + 1]) * f;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      let k = 1;
      if (s0) k = Math.min(k, (f * len) / 0.12);
      if (s1) k = Math.min(k, ((1 - f) * len) / 0.12);
      const w = shareAt(f);
      C.f = f; C.x = x; C.y = y; C.nx = nx; C.ny = ny; C.k = Math.max(0, k); C.w = w;
      C.big = bigAt(x, y);
      C.bulge = blend('bulge', w); C.rough = blend('rough', w); C.burr = blend('burr', w);
      C.lean = o.lean ? Math.min(LEAN_MOST, o.lean.run * Math.max(0, mix(a, d, 2, f) - mix(b, c, 2, f))) : 0;
    };
    /** Place s through at a column; out: position, direction outwards. */
    const at = (C: Column, s: number, out: number[]): void => {
      const { f, x, y, nx, ny, k, w, big } = C;
      const round = Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, s)))));
      const small = smallAt(x + 0.31 * s, y - 0.23 * s);
      const e = k * (round * Math.max(0, C.bulge + C.rough * (0.7 * big + 0.75 * small + 0.25)) + (br && w < 1 ? (1 - w) * tool(f, s, x, y, nx, ny) : 0));
      const up = k * C.burr * Math.max(0, 0.35 + big + 0.4 * small) * Math.max(0, 1 - Math.abs(s - 0.12) / 0.14) * (s > 0 ? 1 : 0);
      const run = o.lean ? k * s * C.lean : 0;
      out[0] = mix(a, d, 0, f) * (1 - s) + x * s + nx * (e + run);
      out[1] = mix(a, d, 1, f) * (1 - s) + y * s + ny * (e + run);
      out[2] = mix(a, d, 2, f) * (1 - s) + mix(b, c, 2, f) * s + up;
      out[3] = nx;
      out[4] = ny;
    };
    const where = (f: number, s: number, out: number[]): void => { column(f, here); at(here, s, out); };
    const cols = Math.max(1, Math.ceil(len / (br ? BROKE_STEP : STEP_MM))), dv = br ? 0.04 : 0.06;
    // (a side that broke takes three times as long)
    if ((done += br ? 3 * cols : cols) > STOP || hairs.points + felt.points + ripped.points - grown > STOP * 20) {
      done = 0;
      grown = hairs.points + felt.points + ripped.points;
      yield;
    }
    const first = side.points, h = 0.02 / len;
    const turned = (P[d + 1] - P[a + 1]) * (P[b + 2] - P[a + 2]) * N[a] - (P[d] - P[a]) * (P[b + 2] - P[a + 2]) * N[a + 1] < 0;
    const m = [0, 0, 0, 0, 0], l0 = m.slice(), l1 = m.slice(), u0 = m.slice(), u1 = m.slice();
    for (let i = 0; i <= cols; i++) for (let r = 0; r < rows; r++) {
      // (a straight cut is one long wall)
      if (!r && i % 400 === 399) yield;
      const f = i / cols, s = through(f, levels[r]);
      if (!r) column(f, here), column(f - h, before), column(f + h, after);
      at(here, s, m);
      at(before, s, l0);
      at(after, s, l1);
      at(here, Math.max(0, s - dv), u0);
      at(here, Math.min(1, s + dv), u1);
      const tx = l1[0] - l0[0], ty = l1[1] - l0[1], tz = l1[2] - l0[2], vx = u1[0] - u0[0], vy = u1[1] - u0[1], vz = u1[2] - u0[2];
      let nx = ty * vz - tz * vy, ny = tz * vx - tx * vz, nz = tx * vy - ty * vx;
      // (one turn for the whole edge: the inner flank of a burr looks back over the face)
      if (turned) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      if (o.lean) {
        const t = Math.tan(o.lean.tilt(m[0], m[1]));
        nx = m[3] * t;
        ny = m[4] * t;
        nz = 1;
      }
      side.vert(m[0], m[1], m[2], nx, ny, nz, T ? T[2 * q] : 0, T ? T[2 * q + 1] : 0);
    }
    for (let i = 0; i < cols; i++) for (let r = 0; r < rows - 1; r++) {
      const v = first + i * rows + r;
      side.tri(v, v + 1, v + rows + 1);
      side.tri(v, v + rows + 1, v + rows);
    }
    // the fibres
    const fray = frays(N[a], N[a + 1]);
    if (!fray) continue;
    const gap = o.tear && T ? o.tear.gap((T[2 * q] + T[2 * q + 6]) / 2, (T[2 * q + 1] + T[2 * q + 7]) / 2) : 0;
    // (with a part, the wall is walked in short lengths: a straight cut is one long wall)
    const lengths = part ? Math.max(1, Math.ceil(len / 0.3)) : 1, long1 = len / lengths;
    for (let j = 0; j < lengths; j++) {
      const w = shareAt((j + 0.5) / lengths);
      const rate = w ? o.hairs + (part!.look.hairs - o.hairs) * w : o.hairs;
      const rip = w ? part!.look.tear : undefined;
      const ripGap = rip ? rip.gap(...uvAt((j + 0.5) / lengths)) * w : 0;
      for (owed += long1 * rate * fray; owed >= 1; owed--) {
        // each fibre is wholly of one kind or the other
        const torn = w > 0 && rnd() * rate < w * part!.look.hairs;
        const L = torn ? part!.look : o, across = torn ? ripGap : gap;
        where((j + rnd()) / lengths, 0.1 + 0.7 * rnd(), m);
        const back = L.tear ? across * Math.max(0, 1.6 * rnd() - 0.6) : L.band * rnd() ** 2, long = Math.min(L.hairMax, -Math.log(1 - 0.999 * rnd()) * L.hairMm) * fray, turn = (rnd() - 0.5) * 2.6;
        const ca = Math.cos(turn), sa = Math.sin(turn);
        hair(torn ? ripped : hairs, m[0] - m[3] * back, m[1] - m[4] * back, (L.tear && back > 0 ? mix(a, d, 2, 0.5) + L.tear.thick * (wedge(across, back) - wedge(across, 0)) + 0.004 : m[2] + (back > 0 ? 0.006 : 0)), m[3] * ca - m[4] * sa, m[3] * sa + m[4] * ca, long, L.hairR * (0.7 + 0.6 * rnd()), rnd, L.lie);
      }
      // (their own random numbers, as below)
      if (br) for (snapped += long1 * br.hairs * fray; snapped >= 1; snapped--) {
        const f = (j + stuck()) / lengths, at = depth(f);
        where(f, at + (0.93 - at) * stuck(), m);
        const turn = (stuck() + stuck() - 1) * 1.5, ca = Math.cos(turn), sa = Math.sin(turn);
        hair(broken, m[0], m[1], m[2], m[3] * ca - m[4] * sa, m[3] * sa + m[4] * ca, Math.min(0.4, 0.025 - Math.log(1 - 0.999 * stuck()) * br.hairMm), 0.005 + 0.004 * stuck(), stuck, 0.6);
      }
      // (its own random numbers: the other fibres stay where they were)
      const fur = rip ? part!.look.fur : o.fur;
      if (fur) {
        // here a tuft, there a bare place; some lengths of a tear are furry and others nearly clean
        const f = (j + 0.5) / lengths, x = mix(b, c, 0, f), y = mix(b, c, 1, f);
        const stretch = Math.max(0.08, 1 + 2.2 * farAt(x, y)) * Math.max(0.1, 1 + 1.5 * tuftAt(x, y));
        for (pulled += long1 * fur.perMm * stretch * fray * (rip ? w : 1); pulled >= 1; pulled--) {
          where((j + near()) / lengths, 0.1 + 0.6 * near(), m);
          const L = Math.min(fur.most, 0.03 - Math.log(1 - 0.999 * near()) * fur.mm * (near() < 0.08 ? 2.4 : 1)) * fray, turn = (near() + near() - 1) * 1.4, ca = Math.cos(turn), sa = Math.sin(turn);
          hair(rip ? ripped : hairs, m[0], m[1], m[2], m[3] * ca - m[4] * sa, m[3] * sa + m[4] * ca, L, fur.r * (0.7 + 0.6 * near()), near, 0.5);
        }
      }
      const lf = rip ? part!.look.long : o.long;
      if (lf) for (awaited += long1 * lf.perMm * fray * (rip ? w : 1); awaited >= 1; awaited--) {
        where((j + far()) / lengths, 0.6, m);
        const L = Math.min(lf.mostMm, lf.midMm * Math.exp(0.85 * Math.sqrt(-2 * Math.log(1 - far())) * Math.cos(6.283185307 * far()))), turn = (far() + far() + far() - 1.5) * 1.2, ca = Math.cos(turn), sa = Math.sin(turn);
        hair(rip ? ripped : hairs, m[0] - 0.1 * m[3], m[1] - 0.1 * m[4], m[2], m[3] * ca - m[4] * sa, m[3] * sa + m[4] * ca, L, lf.widthMm * (0.3 + 0.4 * far()) * 0.6, far, -1);
      }
      // shreds that lie on the band the way it was pulled, some of them standing up where the skin ends (reference 03 rainbow-dyed-through)
      const tear = rip ?? o.tear, wide = rip ? ripGap : gap, torn = rip ? part!.look : o;
      for (strewn += tear ? long1 * wide * (torn.shreds ?? 0) : 0; strewn >= 1; strewn--) {
        where((j + rnd()) / lengths, 0.5, m);
        const lip = rnd() < 0.3, back = lip ? wide + 0.5 * (rnd() - 0.65) : wide * rnd(), long = Math.min(0.6, 0.06 - 0.1 * Math.log(1 - 0.999 * rnd())), turn = (rnd() + rnd() + rnd() - 1.5) * 2.2;
        const ca = Math.cos(turn), sa = Math.sin(turn);
        hair(felt, m[0] - m[3] * back, m[1] - m[4] * back, mix(a, d, 2, 0.5) + tear!.thick * (wedge(wide, back) - wedge(wide, 0) + 0.02) + (lip ? 0.008 : 0.001 + 0.004 * rnd()), m[3] * ca - m[4] * sa, m[3] * sa + m[4] * ca, long, 0.003 + 0.003 * rnd() ** 2, rnd, torn.lie);
      }
    }
  }
  yield;
  const body = side.mesh();
  yield;
  const loose = hairs.corners ? hairs.mesh() : null;
  yield;
  return { side: body, hairs: loose, felt: felt.corners ? felt.mesh() : null, ripped: ripped.corners ? ripped.mesh() : null, broken: broken.corners ? broken.mesh() : null };
}
