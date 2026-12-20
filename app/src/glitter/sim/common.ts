/**
 * Shared pieces of the pour and the blow: the job interface, the statistics, and slot bookkeeping (adding one loose
 * flake to a slot with the drift overflow rule).
 */
import { COUNT_MASK, COUNT_SHIFT, MAX_LOOSE, type Deposit, type Lattice } from '../deposit/format';

export interface SimStats {
  /** Flakes that fell or blew off the card during this action, and through which edge. */
  offCard: number;
  exits: { top: number; left: number; right: number; bottom: number };
  /** Flakes that found no room (slot and its neighbours full) and were not placed. */
  dropped: number;
  /** Flakes poured (pour). */
  poured: number;
  /** Flakes that stuck in glue during this action. */
  stuck: number;
  /** Flakes moved by the breaths (hops), and the sum of their displacement in mm (blow). */
  moves: number;
  sumDx: number;
  sumDy: number;
  /** Flakes caught by the windward and the lee rule during this action. */
  windward: number;
  lee: number;
  /** Loose flakes that were on the card when the blow started. */
  looseAtStart: number;
  /** Caught flakes this blow shook loose, and glued flakes a hard breath tore off (blow). */
  loosened: number;
  stripped: number;
}

export function newStats(): SimStats {
  return {
    offCard: 0,
    exits: { top: 0, left: 0, right: 0, bottom: 0 },
    dropped: 0,
    poured: 0,
    stuck: 0,
    moves: 0,
    sumDx: 0,
    sumDy: 0,
    windward: 0,
    lee: 0,
    looseAtStart: 0,
    loosened: 0,
    stripped: 0,
  };
}

/**
 * A sliced simulation. `step` does at most `maxUnits` units of work and stops early once `deadline` (a `now()` value in
 * ms) has passed; the units and their order are fixed by the input alone, so the slicing can never change the result.
 */
export interface SimJob {
  readonly kind: 'pour' | 'blow';
  /** Returns true when the job is finished. */
  step(maxUnits: number, deadline?: number): boolean;
  readonly done: boolean;
  /** 0..1 */
  progress(): number;
  /** The working deposit: final once `done`. */
  readonly deposit: Deposit;
  readonly stats: SimStats;
}

// 8 neighbours at distance 1, then 16 at distance 2: where a flake goes when its slot is full (a deep drift spreads)
const RING: [number, number][] = [];
for (const r of [1, 2]) {
  for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (Math.max(Math.abs(di), Math.abs(dj)) === r) RING.push([di, dj]);
}

/**
 * Adds one loose flake at slot (i, j) of `lat`. A slot holds at most 7; a full slot sends the flake to the first
 * neighbour (in a rotation chosen by `h`) with room. Returns the slot index it went to, or -1 when nothing nearby had
 * room (the flake is dropped and counted by the caller). `rowLoose` (the blow's per-row counts) is kept up to date.
 */
export function addLoose(lat: Lattice, rowLoose: Int32Array | null, i: number, j: number, h: number): number {
  const d = lat.data;
  const w = lat.w;
  const v = d[j * w + i];
  if (((v & COUNT_MASK) >> COUNT_SHIFT) < MAX_LOOSE) {
    d[j * w + i] = v + (1 << COUNT_SHIFT);
    if (rowLoose) rowLoose[j]++;
    return j * w + i;
  }
  const n = RING.length;
  const start = h % n;
  for (let t = 0; t < n; t++) {
    const o = RING[(start + t) % n];
    const ii = i + o[0];
    const jj = j + o[1];
    if (ii < 0 || jj < 0 || ii >= w || jj >= lat.h) continue;
    const u = d[jj * w + ii];
    if (((u & COUNT_MASK) >> COUNT_SHIFT) < MAX_LOOSE) {
      d[jj * w + ii] = u + (1 << COUNT_SHIFT);
      if (rowLoose) rowLoose[jj]++;
      return jj * w + ii;
    }
  }
  return -1;
}

/** The lattice of a key (undefined when the deposit has none). */
export function latticeOf(d: Deposit, key: string): Lattice | undefined {
  for (const l of d.lattices) if (l.key === key) return l;
  return undefined;
}
