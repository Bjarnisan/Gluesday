import { markNumbers, recall } from './memo';
/**
 * The shape free hot glue takes before it sets: a liquid with surface tension, at constant volume.
 *
 * A height field S over the wet cells with one pressure everywhere (Laplace: the curvature of S is the same constant in
 * every wet cell), so a roll is round on top and steepest just above the card. At its front it meets the card at the
 * contact angle (`contactTan`, 38 to 55 degrees, varying slowly along the front): where the front stands steeper it
 * runs on over the next dry cell, where it lies flatter it draws back. Against the cut side of a piece of paper the
 * glue leans at its own height while it is lower than the paper's upper edge, and is held at that edge once it reaches
 * it. The constant is chosen so that the volume is the one that came in.
 *
 * ONE rule for how the skin of hot glue meets paper: everyone who needs the angle calls `contactTan`.
 *
 * Pure TypeScript: no DOM, no clock, no Math.random; the same input gives the same bytes.
 */

function unit(ix: number, iy: number, seed: number): number {
  let x = (Math.imul(ix | 0, 0x9e3779b1) ^ Math.imul(iy | 0, 0x85ebca6b) ^ Math.imul(seed | 0, 0xc2b2ae35)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

/**
 * The paper the glue meets: what decides how its skin ends there. Every caller hands in its own paper; nothing is one
 * number for all.
 */
export interface GluedPaper {
  /** Thickness of the sheet (mm): how high its cut side is. */
  thickMm: number;
  /** 0 (glossy, coated) .. 1 (felt, sugar paper): the front is the more ragged the rougher. */
  rough: number;
  /** 0 .. 1, how much it soaks up: glue wets a thirsty paper and its cut side more (1 = plain card). */
  soak: number;
  /** 0 .. 1, how fast it takes the heat out of the glue (thick board 1, thin paper 0.3): the faster, the sooner the front stops, the steeper it stands. */
  cool: number;
  /** The paper's own contact angle over plain card's, as tangents (meet.ts gluedOn). Given: the front is ragged by the paper's fibres too. Absent: glue laid before that. */
  lean?: number;
}
/** Plain card of 0.3 mm. */
export const CARD: GluedPaper = { thickMm: 0.3, rough: 0.5, soak: 1, cool: 0.6 };
/** So far (mm) glue climbs the cut side of a paper that soaks fully. */
const CLIMB = 0.15;

/**
 * Tangent of the angle at which the skin of hot glue meets paper at a place (mm): 40 to 55 degrees on plain card, in
 * waves of about 5 mm (and finer, smaller ones on rough paper); steeper on paper that cools it fast, flatter on paper
 * that soaks little; never outside 32 to 58 degrees.
 */
export function contactTan(xMm: number, yMm: number, seed: number, paper: GluedPaper = CARD): number {
  const wave = (s: number, salt: number): number => {
    const u = xMm / s, v = yMm / s, i = Math.floor(u), j = Math.floor(v);
    let a = u - i, b = v - j;
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    return (unit(i, j, seed + salt) * (1 - a) + unit(i + 1, j, seed + salt) * a) * (1 - b) + (unit(i, j + 1, seed + salt) * (1 - a) + unit(i + 1, j + 1, seed + salt) * a) * b;
  };
  if (paper.lean !== undefined) {
    const d = 48 + 9 * (wave(5, 0) - 0.5) + 26 * paper.rough * (0.7 * wave(2.2, 7) + 0.3 * wave(0.9, 9) - 0.5);
    return Math.tan((Math.max(24, Math.min(62, (Math.atan(paper.lean * Math.tan((d * Math.PI) / 180)) * 180) / Math.PI)) * Math.PI) / 180);
  }
  const deg = 40 + 15 * wave(5, 0) + 8 * paper.rough * (wave(1.3, 7) - 0.5) + 6 * (paper.cool - 0.6) - 5 * (1 - paper.soak);
  return Math.tan((Math.max(32, Math.min(58, deg)) * Math.PI) / 180);
}
/** The front runs on when it stands this much steeper than the contact angle, and draws back when this much flatter. */
export const FRONT_RUNS = 1.08, FRONT_BACK = 0.9;

/**
 * Lets the glue in the cells `wet` (1) find its shape. `v`: thickness per cell (w x h cells of `cell` mm), changed in
 * place. `wall`: per cell the height (mm) of the upper edge of a piece of paper standing there, 0 where there is none;
 * glue never goes onto a wall cell. Cells that are neither wet nor wall keep what they have (dry card, or older glue the
 * roll leans on). `paper`: what it lies on; `side`: the piece whose cut side it leans on. Returns the cells that are wet at the end.
 * `ground`: what lies under the glue is not level (mm per cell); the skin is then one surface over it, and `wall` is the
 * paper's upper edge over the same zero.
 */
export function settleFree(w: number, h: number, cell: number, v: Float32Array, wet: Uint8Array, wall: Float32Array, seed: number, paper: GluedPaper = CARD, side: GluedPaper = paper, ground?: Float32Array, rounds = 90): Uint8Array {
  // (remembered by all that goes in, memo.ts: the same roll beside a piece that has not moved)
  const made = recall(() => `free|${markNumbers(w, h, cell, v, wet, wall, seed, JSON.stringify(paper), JSON.stringify(side), ground, rounds)}`, () => {
    const out = Float32Array.from(v);
    return { v: out, wet: settleFreeAnew(w, h, cell, out, wet, wall, seed, paper, side, ground, rounds) };
  });
  v.set(made.v);
  return Uint8Array.from(made.wet);
}
function settleFreeAnew(w: number, h: number, cell: number, v: Float32Array, wet: Uint8Array, wall: Float32Array, seed: number, paper: GluedPaper, side: GluedPaper, ground: Float32Array | undefined, rounds: number): Uint8Array {
  const n = w * h, W = Uint8Array.from(wet), S = new Float32Array(n), h1 = new Float32Array(n), hb = new Float32Array(n), kept = new Uint8Array(n);
  const G = (k: number): number => (ground ? ground[k] : 0);
  let volume = 0;
  for (let k = 0; k < n; k++) { if (wall[k] > 0) W[k] = 0; if (W[k]) { volume += v[k]; S[k] = v[k] + G(k); hb[k] = v[k] + G(k); } }
  if (!(volume > 0)) return W;
  const tan = new Float32Array(n);
  for (let k = 0; k < n; k++) tan[k] = contactTan(((k % w) + 0.5) * cell, (Math.floor(k / w) + 0.5) * cell, seed, paper);
  const nb = [0, 0, 0, 0];
  const around = (k: number): void => { const i = k % w; nb[0] = i > 0 ? k - 1 : -1; nb[1] = i < w - 1 ? k + 1 : -1; nb[2] = k >= w ? k - w : -1; nb[3] = k < n - w ? k + w : -1; };
  for (let round = 0; round < rounds; round++) {
    // S = hb + c h1: hb takes the edges (dry card 0, older glue its height, the paper's upper edge where the glue reaches it), h1 a unit of curvature
    const list: number[] = [];
    for (let k = 0; k < n; k++) if (W[k]) list.push(k);
    for (let sweep = 0; sweep < (round ? 60 : 200); sweep++)
      for (const k of list) {
        around(k);
        let d = 0, sb = 0, s1 = 0;
        for (let q = 0; q < 4; q++) {
          const m = nb[q];
          if (m >= 0 && W[m]) { d += 1; sb += hb[m]; s1 += h1[m]; continue; }
          if (m >= 0 && wall[m] > 0) {
            // (glue wets the cut side: it climbs it by CLIMB in a small hollow curve, never lower than half way up the side of paper that soaks, and is held at its upper edge)
            // (the edge is no cap: a roll that stands higher than the paper leans on its side and bulges over it)
            if (S[k] >= wall[m]) continue;
            d += 2; sb += 2 * Math.min(wall[m], Math.max(S[k] + CLIMB * side.soak, wall[m] - side.thickMm + Math.max(0.05, 0.5 * side.thickMm * side.soak)));
            continue;
          }
          // (the edge lies half a cell away)
          d += 2; sb += 2 * (m >= 0 ? v[m] + G(m) : G(k));
        }
        if (!(d > 0)) continue;
        hb[k] += 1.6 * (sb / d - hb[k]);
        h1[k] += 1.6 * ((s1 + cell * cell) / d - h1[k]);
      }
    let vb = 0, v1 = 0;
    for (let k = 0; k < n; k++) if (W[k]) { vb += hb[k] - G(k); v1 += h1[k]; }
    const c = v1 > 0 ? Math.max(0, (volume - vb) / v1) : 0;
    for (let k = 0; k < n; k++) if (W[k]) S[k] = hb[k] + c * h1[k];
    // the front: on where it stands too steep, back where it lies too flat
    let changed = 0;
    const add: number[] = [], drop: number[] = [];
    for (let k = 0; k < n; k++) {
      if (!W[k]) continue;
      around(k);
      let front = false;
      for (let q = 0; q < 4; q++) {
        const m = nb[q];
        if (m < 0 || W[m] || wall[m] > 0 || v[m] > 0) continue;
        front = true;
        if ((S[k] - G(k)) / (0.5 * cell) > FRONT_RUNS * tan[k]) add.push(m);
      }
      if (front && !kept[k] && round < 70 && (S[k] - G(k)) / (0.5 * cell) < FRONT_BACK * tan[k]) drop.push(k);
    }
    kept.fill(0);
    for (const m of add) if (!W[m]) { W[m] = 1; hb[m] = G(m); h1[m] = 0; S[m] = G(m); kept[m] = 1; changed++; }
    for (const k of drop) if (W[k] && !kept[k]) { W[k] = 0; v[k] = 0; changed++; }
    if (!changed) break;
  }
  // write it down, to the volume that came in
  let sum = 0;
  for (let k = 0; k < n; k++) if (W[k]) sum += Math.max(0, S[k] - G(k));
  const f = sum > 0 ? volume / sum : 0;
  // (on uneven ground the skin may end below every cell: the glue then stays as it came)
  if (ground && !(sum > 0)) return W;
  for (let k = 0; k < n; k++) {
    if (W[k]) v[k] = Math.max(0, S[k] - G(k)) * f;
    else if (wet[k] && !(wall[k] > 0)) v[k] = 0;
  }
  return W;
}
