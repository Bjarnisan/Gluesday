/**
 * Pieces pressed onto glue that runs over the edges of other pieces (GLU-168): the glue as over.ts has laid it over the
 * steps (its thickness per cell, what it lies on, the height of its underside), and on it the pieces.
 *
 *  - A piece is stiff paper. It lies on the highest places under it and comes down over the lower ones only as far as a
 *    piece does in the program anyway (over.ts groundOf); where the ground is lower than that there is room, and the glue
 *    fills it as far as there is glue. Higher than the glue: air.
 *  - How close it comes is as on level card: the squeeze film of press.ts, of the glue that stands higher than the piece
 *    would lie without it (while the glue is still being laid slowly: a fixed gap, about where that ends). What is higher
 *    than the piece then goes the shortest way out from under it.
 *  - What leaves from under the piece is NOT mixed into the bead beside it, which stays as it was: it lies on it as a
 *    roll with a skin of its own (free.ts), along the piece's side and down into what is lower. A better hand lays less
 *    under a piece, so less comes out (pressed.ts rollSection).
 *
 * PURE (typed arrays; no clock, no chance beyond the seed). The glue is kept: what was there is under the pieces, beside
 * them as it was, in the rolls, or was not laid (`spared`).
 */
import type { PressPiece } from '../hotPress';
import { CARD, settleFree, type GluedPaper } from './free';
import { gluedOn, meetAt, type MeetOn } from './meet';
import { pressPiece } from './press';
import { rollSection, type PressedGroup } from './pressed';

export interface PiecesOn { pieces: PressPiece[]; skill: number; seed: number; /** The squeeze film (seconds of work: the job in the background, and a photo); else the quick stand-in. */ slow?: boolean }

/** Room (mm) round a piece that the press looks at, as pressed.ts. */
const ROOM = 6;
/** The quick plate's gap over the ground it rests on (mm): about where the slow press comes to rest. */
const QUICK_GAP = 0.16;
/** No closer than this do two papers come (mm), as press.ts. */
const PRESS_GAP_MIN = 0.03;
/** A roll thinner than this (mm) draws back into the thicker glue beside it. */
const THIN = 0.04;
/** Foam pads (hotPress.ts: `mm` holds them, `raise` does not). */
const AIR = 0.25;

/** Cells of a box inside the rings (even-odd), by rows. */
function inside(rings: PressPiece['rings'], x0: number, y0: number, w: number, h: number, cell: number): Uint8Array {
  const m = new Uint8Array(w * h), xs: number[] = [];
  for (let j = 0; j < h; j++) {
    const y = y0 + (j + 0.5) * cell;
    xs.length = 0;
    for (const r of rings)
      for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
        const [xa, ya] = r[p], [xb, yb] = r[i];
        if (ya > y !== yb > y) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya));
      }
    xs.sort((a, b) => a - b);
    for (let s = 0; s + 1 < xs.length; s += 2) {
      const i0 = Math.max(0, Math.ceil((xs[s] - x0) / cell - 0.5)), i1 = Math.min(w - 1, Math.floor((xs[s + 1] - x0) / cell - 0.5));
      for (let i = i0; i <= i1; i++) m[j * w + i] = 1;
    }
  }
  return m;
}

/** How much further than on its highest places the piece's underside is from what lies under it, per cell of the box. */
function drape(piece: PressPiece, under: Uint8Array, G: Float32Array, w: number, cell: number): Float32Array {
  const n = G.length, lies = new Float32Array(n), drop = new Float32Array(n);
  const raise = piece.raise ?? 0, thick = piece.thick ?? piece.mm ?? 0.3, fall = (raise > AIR ? 0.02 : 0.09) * cell;
  const pad = Math.max(0, (piece.mm ?? thick) - raise - thick);
  for (let k = 0; k < n; k++) if (under[k]) lies[k] = G[k];
  for (let pass = 0; pass < 2; pass++)
    for (let q = 0; q < n; q++) {
      const k = pass ? n - 1 - q : q;
      if (!under[k]) continue;
      const i = k % w, s = pass ? 1 : -1, row = k + s * w;
      if ((pass ? i < w - 1 : i > 0) && under[k + s]) lies[k] = Math.max(lies[k], lies[k + s] - fall);
      if (row >= 0 && row < n && under[row]) lies[k] = Math.max(lies[k], lies[row] - fall);
    }
  for (let k = 0; k < n; k++) if (under[k]) drop[k] = lies[k] - G[k] + pad;
  return drop;
}

/**
 * The plate at `gap` over what it rests on: what is higher goes toward the nearest side of the piece, filling what room
 * there is on the way (where the ground is lower, there is more). Changes `v`; returns what left, per cell beside it.
 */
function squeeze(v: Float32Array, under: Uint8Array, gap: Float32Array, w: number): Float32Array {
  const n = v.length, out = new Float32Array(n);
  // (how many cells to the side of the piece)
  const far = new Int32Array(n), order: number[] = [];
  const beside = (k: number): number[] => { const i = k % w; return [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w].filter((m) => m >= 0 && m < n); };
  for (let k = 0; k < n; k++) if (under[k] && beside(k).some((m) => !under[m])) { far[k] = 1; order.push(k); }
  for (let q = 0; q < order.length; q++) for (const m of beside(order[q])) if (under[m] && !far[m]) { far[m] = far[order[q]] + 1; order.push(m); }
  for (let q = order.length - 1; q >= 0; q--) {
    const k = order[q], e = v[k] - gap[k];
    if (!(e > 0)) continue;
    const to = beside(k).filter((m) => (under[m] ? far[m] < far[k] : far[k] === 1));
    if (!to.length) continue;
    v[k] -= e;
    for (const m of to) (under[m] ? v : out)[m] += e / to.length;
  }
  return out;
}

/**
 * The extra glue `add` (mm per cell) takes its shape on `solid` (the top of what is there) beside the walls, and no film
 * stays behind. Changes `add`.
 */
function roll(w: number, h: number, cell: number, add: Float32Array, solid: Float32Array, wall: Float32Array, seed: number, on: GluedPaper, side: GluedPaper, rounds: number): void {
  const n = w * h, wet = new Uint8Array(n);
  for (let k = 0; k < n; k++) if (add[k] > 1e-3 && !(wall[k] > 0)) wet[k] = 1;
  settleFree(w, h, cell, add, wet, wall, seed, on, side, solid, rounds);
  for (let pass = 0; pass < 3; pass++)
    for (let j = 1; j < h - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const k = j * w + i, v = add[k];
        if (wall[k] > 0 || !(v > 0) || v >= THIN) continue;
        let to = -1, most = v;
        for (const m of [k - 1, k + 1, k - w, k + w]) if (!(wall[m] > 0) && add[m] > most) { most = add[m]; to = m; }
        if (to >= 0) { add[to] += v; add[k] = 0; }
      }
}

/**
 * `thick`, `base`, `ground`: the group as over.ts laid it (w x h cells of `cell` mm, mm over the bare card), with the corner
 * at ox, oy in the pieces' millimetres. Changes `thick` and, under the pieces, `base`.
 */
export function pressOver(w: number, h: number, cell: number, ox: number, oy: number, thick: Float32Array, base: Float32Array, ground: Float32Array, on: PiecesOn, paper?: MeetOn): Pick<PressedGroup, 'under' | 'rests' | 'onTop' | 'spared'> {
  const slow = !!on.slow, n = w * h, covered = new Uint8Array(n), gap = new Float32Array(n), a = cell * cell;
  let spared = 0;
  const rests = on.pieces.map((piece, at): PressedGroup['rests'][number] => {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const r of piece.rings) for (const [x, y] of r) { bx0 = Math.min(bx0, x - ox); by0 = Math.min(by0, y - oy); bx1 = Math.max(bx1, x - ox); by1 = Math.max(by1, y - oy); }
    const i0 = Math.max(0, Math.floor((bx0 - ROOM) / cell)), j0 = Math.max(0, Math.floor((by0 - ROOM) / cell));
    const i1 = Math.min(w, Math.ceil((bx1 + ROOM) / cell)), j1 = Math.min(h, Math.ceil((by1 + ROOM) / cell));
    const cw = i1 - i0, ch = j1 - j0, m = cw * ch;
    if (cw < 3 || ch < 3) return null;
    const under = inside(piece.rings, ox + i0 * cell, oy + j0 * cell, cw, ch, cell);
    const G = new Float32Array(m), v = new Float32Array(m), was = new Float32Array(m);
    const all = (k: number): number => (j0 + Math.floor(k / cw)) * w + i0 + (k % cw);
    // (a piece that lies partly on one pressed before it is carried by that one, as on level card)
    for (let k = 0; k < m; k++) if (under[k] && covered[all(k)]) return null;
    let any = false;
    for (let k = 0; k < m; k++) {
      G[k] = ground[all(k)];
      v[k] = was[k] = thick[all(k)];
      if (under[k]) { covered[all(k)] = 1; if (v[k] > 0) any = true; }
    }
    if (!any) return null;
    const drop = drape(piece, under, G, cw, cell), paperMm = piece.thick ?? piece.mm ?? 0.3;
    const glued: GluedPaper = paper?.foot ? gluedOn(meetAt(paper, ox + (bx0 + bx1) / 2, oy + (by0 + by1) / 2)) : { ...CARD, thickMm: paperMm };
    const own: GluedPaper = { ...(paper?.foot && piece.meet ? gluedOn(piece.meet) : CARD), thickMm: paperMm };
    // Where the piece comes to rest over what it lies on: by the squeeze film of the glue that stands higher than it would
    // lie (press.ts, as on level card) when the glue was laid slowly, at about where that ends before.
    const standing = new Float32Array(m);
    let top = 0;
    for (let k = 0; k < m; k++) { standing[k] = under[k] ? Math.max(0, v[k] - drop[k]) : v[k]; if (under[k] && standing[k] > top) top = standing[k]; }
    const r = slow ? pressPiece(cw, ch, cell, standing, under, { paperMm, pressing: piece.pressing, skill: on.skill, seed: on.seed + 31 * at }) : null;
    const plate = r?.plate ?? { z: Math.max(PRESS_GAP_MIN, Math.min(QUICK_GAP, top)), ax: 0, ay: 0, cx: 0, cy: 0 };
    // where the piece's underside came to rest over the ground, per cell (the pads of foam hold it up: not counted)
    const pad = Math.max(0, (piece.mm ?? paperMm) - (piece.raise ?? 0) - paperMm), over = new Float32Array(m);
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < m; k++) {
      if (!under[k]) continue;
      over[k] = Math.max(PRESS_GAP_MIN, plate.z + plate.ax * (((k % cw) + 0.5) * cell - plate.cx) + plate.ay * ((Math.floor(k / cw) + 0.5) * cell - plate.cy)) + drop[k];
      lo = Math.min(lo, over[k]); hi = Math.max(hi, over[k]);
    }
    const out = squeeze(v, under, over, cw);
    // what came out: a hand that knows the piece is coming lays less there (pressed.ts rollSection)
    let total = 0, exits = 0;
    for (let k = 0; k < m; k++) if (out[k] > 1e-3) { total += out[k]; exits++; }
    total *= a;
    const want = rollSection(on.skill);
    // (a roll leaves the piece over about twice as many millimetres as the cells it went through)
    let share = Number.isFinite(want) && total > 0 ? Math.min(1, (want * Math.max(1, exits * cell)) / total) : 1;
    const solid = new Float32Array(m), wall = new Float32Array(m), add = new Float32Array(m);
    for (let k = 0; k < m; k++) {
      solid[k] = under[k] ? G[k] : was[k] > 0 ? base[all(k)] + was[k] : G[k];
      if (under[k]) wall[k] = G[k] + over[k] + paperMm;
    }
    // (a corner under a high edge is not filled by the little that comes out: the roll sees it no steeper than 45 degrees,
    // or its one smooth skin would hang a web of glue all along the edge)
    for (let pass = 0; pass < 2; pass++)
      for (let q = 0; q < m; q++) {
        const k = pass ? m - 1 - q : q, i = k % cw, s = pass ? 1 : -1, row = k + s * cw;
        if ((pass ? i < cw - 1 : i > 0) && !under[k + s]) solid[k] = Math.max(solid[k], solid[k + s] - cell);
        if (row >= 0 && row < m && !under[row]) solid[k] = Math.max(solid[k], solid[row] - cell);
      }
    const lay = (): number => {
      for (let k = 0; k < m; k++) add[k] = under[k] ? 0 : out[k] * share;
      // (the quick one stops early: its front has as good as come to rest)
      roll(cw, ch, cell, add, solid, wall, on.seed + 31 * at, glued, own, slow ? 90 : 25);
      let high = 0;
      for (let j = 1; j < ch - 1; j++)
        for (let i = 1; i < cw - 1; i++) {
          const k = j * cw + i;
          if (!under[k] && add[k] > high && (under[k - 1] || under[k + 1] || under[k - cw] || under[k + cw])) high = add[k];
        }
      return high;
    };
    const high = lay(), highWant = Math.sqrt(want / 0.8);
    if (high > 1.3 * highWant) { share *= (highWant / high) ** 2; lay(); }
    spared += total * (1 - share);
    for (let k = 0; k < m; k++) {
      const q = all(k);
      if (under[k]) {
        thick[q] = v[k];
        // (a thread that hung over a step is pressed down onto what is under it)
        base[q] = G[k];
        // (what the views rest the paper on: the glue where it reaches the piece, never over air, where the paper's own drape
        // says how it lies; not 0, or the roll beside the piece would lift it)
        gap[q] = Math.max(0.01, Math.min(v[k], over[k] - pad));
      } else if (add[k] > 0) {
        if (!(was[k] > 0)) base[q] = G[k];
        thick[q] += add[k];
      }
    }
    const squeezed = total * share;
    let volume = 0, left = 0;
    for (let k = 0; k < m; k++) { volume += was[k]; left += thick[all(k)]; }
    return { plate, gapLow: lo - pad, gapHigh: hi - pad, volumeIn: volume * a, volumeOut: left * a, squeezed, onTop: 0, force: r?.force ?? 0, seconds: r?.seconds ?? 0, x0: i0 * cell, y0: j0 * cell };
  });
  return { under: { w, h, cell, mask: covered, gap }, rests, onTop: 0, spared };
}
