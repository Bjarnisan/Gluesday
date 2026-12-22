/**
 * Liquid is drawn into the gap under a paper's edge and along it: where cocoa reaches a piece that lies on a surface, the
 * stain on that surface touches the piece all the way round, a little darker in the line at the edge, and creeps a short
 * way under it. Only further in is the paper clean (it shows when the piece is moved). Pure.
 */
import { CHANNELS, SCALE } from '../model/spill';
import { noise } from './sim';

const BROWN = CHANNELS.indexOf('brown'), TIDE = CHANNELS.indexOf('tide'), WET = CHANNELS.indexOf('wet');

export interface Sheet {
  /** cells across and down, and mm per cell, from the card's top left */
  w: number;
  h: number;
  cell: number;
  /** who lies on top in a cell: -1 = the bare card, else the place in the card's owners (higher = further up) */
  owner: Int32Array;
  /** the same with the pieces that slid where they lie now: what they left bare is wetted like the rest */
  over: Int32Array;
  /** the marks as they came out of the liquid, channel after channel, w * h bytes each */
  marks: Uint8Array;
}

/** Distance in mm (chamfer) from every cell of a box to the nearest cell `from` says yes to. */
function distance(w: number, h: number, cell: number, from: (c: number) => boolean): Float32Array {
  const d = new Float32Array(w * h);
  for (let c = 0; c < d.length; c++) d[c] = from(c) ? 0 : 1e9;
  const look = (c: number, i: number, j: number, step: number): void => {
    if (i >= 0 && j >= 0 && i < w && j < h && d[j * w + i] + step < d[c]) d[c] = d[j * w + i] + step;
  };
  const a = cell, b = cell * 1.41;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = j * w + i;
      look(c, i - 1, j, a), look(c, i, j - 1, a), look(c, i - 1, j - 1, b), look(c, i + 1, j - 1, b);
    }
  for (let j = h - 1; j >= 0; j--)
    for (let i = w - 1; i >= 0; i--) {
      const c = j * w + i;
      look(c, i + 1, j, a), look(c, i, j + 1, a), look(c, i + 1, j + 1, b), look(c, i - 1, j + 1, b);
    }
  return d;
}

/**
 * The marks as they lie on the surface `who` (-1 = the card): its own cells, a little past them, and under what lies on
 * it as far as the liquid creeps. Same layout as `s.marks`.
 */
export function onSurface(s: Sheet, who: number): Uint8Array {
  const { w, h, cell, owner, over } = s;
  const n = w * h;
  const covered = (c: number) => over[c] > who;
  const toCover = distance(w, h, cell, covered);
  const toOpen = distance(w, h, cell, (c) => !covered(c));
  const toSelf = who < 0 ? null : distance(w, h, cell, (c) => owner[c] === who);

  // where this surface is: itself, a fringe round it, and the creep under what covers it
  const here = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (toSelf && toSelf[c] > 2.5) continue;
    if (!covered(c)) here[c] = 1;
    else {
      const x = ((c % w) + 0.5) * cell, y = (((c / w) | 0) + 0.5) * cell;
      // further under here than there
      here[c] = toOpen[c] <= 0.5 + 2.8 * Math.max(0, noise(x / 2.6, y / 2.6, 53) - 0.2) ? 1 : 0;
    }
  }
  const out = new Uint8Array(s.marks.length);
  for (let k = 0; k < CHANNELS.length; k++) for (let c = 0; c < n; c++) if (here[c]) out[k * n + c] = s.marks[k * n + c];

  // the gap: within a few mm of an edge the stain runs right up to it
  const gap = (c: number) => here[c] === 1 && (covered(c) || toCover[c] <= 3.5);
  // ... and right along it, round to the far side, when real liquid got there (not dye or rubbed fibres alone)
  const edge = (c: number) => here[c] === 1 && (covered(c) ? toOpen[c] <= 1 : toCover[c] <= 1.3);
  const spread = (ok: (c: number) => boolean, channels: number[], seed: (c: number) => boolean, decay: number, steps: number): void => {
    let front: number[] = [];
    for (let c = 0; c < n; c++) if (ok(c) && seed(c)) front.push(c);
    for (let step = 0; step < steps && front.length; step++) {
      const next = new Set<number>();
      for (const c of front) {
        const i = c % w;
        for (const m of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) {
          if (m < 0 || m >= n || !ok(m)) continue;
          for (const k of channels) {
            const v = Math.floor(out[k * n + c] * decay);
            if (v > out[k * n + m]) {
              out[k * n + m] = v;
              next.add(m);
            }
          }
        }
      }
      front = [...next];
    }
  };
  const soaked = (c: number) => out[WET * n + c] > 0.45 * SCALE.wet && out[BROWN * n + c] > 0.1 * SCALE.brown;
  const all = [BROWN, WET, CHANNELS.indexOf('pill')];
  for (const name of ['red', 'green', 'blue'] as const) {
    const k = CHANNELS.indexOf(name);
    for (let c = 0; c < n; c++) if (covered(c)) out[k * n + c] *= 0.3;
  }
  spread(gap, all, (c) => out[WET * n + c] > 40 || out[BROWN * n + c] > 6, 1, Math.ceil(3 / cell));
  spread(edge, [BROWN, WET], soaked, 0.994, 4000);

  // the line where it stood against the paper's edge
  for (let c = 0; c < n; c++) {
    if (!here[c] || (who < 0 ? false : owner[c] !== who && !covered(c))) continue;
    const d = covered(c) ? toOpen[c] : toCover[c];
    const brown = out[BROWN * n + c];
    if (d > 0.8 || brown < 8) continue;
    const x = ((c % w) + 0.5) * cell, y = (((c / w) | 0) + 0.5) * cell;
    const line = Math.min(0.45 * SCALE.tide, brown * 1.3) * (0.55 + 0.75 * noise(x / 4, y / 4, 61));
    out[TIDE * n + c] = Math.max(out[TIDE * n + c], Math.min(255, Math.round(line)));
  }
  return out;
}
