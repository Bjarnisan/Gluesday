/**
 * A piece that lies across the card's torn edge tears with the card, but as a sheet of its own (CUT-198): two sheets never
 * tear as one. Its line follows the card's tear loosely, off it by a slow wobble of the layer's own seed, inside or outside,
 * more for an unsteady hand, a few tenths of a millimetre at God-like, and it is torn as its own paper (keptPiece.ts: the
 * paper's fibre length, core and colour). Where it ends inside the card's line the card's torn core shows in front of it;
 * where it reaches outside it hangs over the table.
 *
 * Pure, and the same for every view: the engine hands the views the pieces this returns (engine/Engine.ts renderInput).
 * Only a card whose edge was torn; a cut or burnt edge goes through both as before, and a layer that sticks out is whole.
 */
import { cardEdgeAt } from './cardEdgeAt';
import { cardOutline } from '../cut/cardOutline';
import { sticksOut } from '../model/cardShapes';
import { marchingSquares } from '../geometry/contour';
import { fbm2D } from '../geometry/noise';
import { mat3Apply, type Mat3 } from '../render/glkit';
import { hashSeed } from '../util/random';
import { buildScaleFor } from './builder';
import { keptPieces } from './keptPiece';
import type { Layer, Project } from '../model/types';
import type { BuiltLayer } from './types';

/** How far (mm) the piece's line may stray from the card's, by skill (LADDER): Daycare, Weekend crafter, Master, God-like. */
const STRAY: readonly [number, number][] = [
  [0, 2.2],
  [0.5, 1.5],
  [0.75, 0.9],
  [1, 0.3],
];
/** Never further into the piece than this (mm): lettering stays readable. */
export const MOST_IN_MM = 0.6;
/** The wobble is slow: the line follows the tear, it does not make one of its own. */
const WAVE_MM = 14;
/** The sim grid the line is traced on, mm. */
const CELL_MM = 0.25;

export function strayMm(skill: number): number {
  const s = Math.min(1, Math.max(0, skill));
  for (let i = 1; i < STRAY.length; i++) if (s <= STRAY[i][0]) {
    const [a, ya] = STRAY[i - 1], [b, yb] = STRAY[i];
    return ya + ((yb - ya) * (s - a)) / (b - a);
  }
  return STRAY[STRAY.length - 1][1];
}

const KINDS = new Set(['image', 'text', 'shape']);

export interface OwnTear {
  /** The layer's pieces with their own torn line. */
  built: BuiltLayer;
  /** The runs that are torn, flat x, y in the layer's local px at scale 1 (as Layer.fromDesk.torn). */
  runs: number[][];
  /** Changes with everything the line depends on. */
  key: string;
}

/**
 * The layer's pieces torn along their own line where they cross the card's torn edge; null = nothing to do (the card is not
 * torn, the layer sticks out or is not paper, or no piece reaches the edge). `m` = engine layerMatrix (build px to canvas px).
 */
export function ownTear(project: Project, layer: Layer, built: BuiltLayer, m: Mat3): OwnTear | null {
  if (!KINDS.has(layer.kind) || sticksOut(project, layer)) return null;
  const o = cardOutline(project);
  if (!o || !o.torn) return null;
  const pieces = built.pieces.filter((p) => !p.ink);
  if (!pieces.length) return null;
  // build px per mm (keptPiece: a preview is built at half scale) and per layer px
  const bs = built.buildScale, kpmm = (project.canvas.dpi / 25.4) * (bs / buildScaleFor(layer));
  const c = CELL_MM * kpmm, pad = 4 * c;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pieces) (x0 = Math.min(x0, p.x)), (y0 = Math.min(y0, p.y)), (x1 = Math.max(x1, p.x + p.width)), (y1 = Math.max(y1, p.y + p.height));
  x0 -= pad, y0 -= pad, x1 += pad, y1 += pad;
  const w = Math.ceil((x1 - x0) / c) + 1, h = Math.ceil((y1 - y0) / c) + 1;
  // keep where the card is, moved by the wobble: + inside
  const at = cardEdgeAt(o), ppm = o.pxPerMm;
  const skill = pieces[0].look.cut.skill, A = strayMm(skill), seed = hashSeed(layer.seed, 'own tear');
  const f = new Float32Array(w * h);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [X, Y] = mat3Apply(m, x0 + i * c, y0 + j * c);
      const n = Math.max(-1, Math.min(1, 1.6 * fbm2D(X / ppm, Y / ppm, seed, WAVE_MM, 3)));
      const v = at(0, X, Y) / ppm + Math.max(-MOST_IN_MM, A * n);
      f[j * w + i] = v;
      lo = Math.min(lo, v), hi = Math.max(hi, v);
    }
  // (all of it well inside: untouched; all of it off the card: the card's own trim takes it, as before)
  if (lo > 3 || hi < 0) return null;
  const rings = marchingSquares(f, w, h, 0, { ox: x0, oy: y0, cell: c, minVertices: 4 });
  if (!rings.length) return null;
  // the torn runs: the line, not where the grid closes it; the paper's outside lies to the right of a run (y down)
  const rim = 1.5 * c, edge = (q: readonly number[]) => q[0] < x0 + rim || q[1] < y0 + rim || q[0] > x0 + (w - 1) * c - rim || q[1] > y0 + (h - 1) * c - rim;
  const fAt = (x: number, y: number) => f[Math.min(h - 1, Math.max(0, Math.round((y - y0) / c))) * w + Math.min(w - 1, Math.max(0, Math.round((x - x0) / c)))];
  const runs: number[][] = [];
  for (const r of rings) {
    // start where the grid closes the ring, so a run is never split at the ring's seam
    const s = Math.max(0, r.findIndex(edge));
    let run: number[][] = [];
    const flush = () => {
      if (run.length >= 3) {
        const [a, b] = [run[0], run[run.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1];
        // (to the right of a-b, a little off its middle point: is that outside?)
        const mid = run[run.length >> 1], len = Math.hypot(dx, dy) || 1, ox = (-dy / len) * 2 * c, oy = (dx / len) * 2 * c;
        if (fAt(mid[0] + ox, mid[1] + oy) > fAt(mid[0] - ox, mid[1] - oy)) run.reverse();
        runs.push(run.flatMap(([x, y]) => [x / bs, y / bs]));
      }
      run = [];
    };
    for (let k = 0; k <= r.length; k++) {
      const q = r[(s + k) % r.length];
      if (edge(q)) flush();
      else run.push([q[0], q[1]]);
    }
    flush();
  }
  if (!runs.length) return null;
  const keep = rings.map((r) => r.flatMap(([x, y]) => [x / bs, y / bs]));
  const key = `own:${o.key}:${Array.from(m).map((v) => v.toFixed(3)).join(',')}:${A}:${layer.seed}`;
  // (only the pieces whose paper the line goes through, so a letter beside it is not torn: the rest stay the same objects)
  const reaches = (p: (typeof pieces)[0]) => {
    for (let j = Math.max(0, Math.floor((p.y - y0) / c)); j <= Math.min(h - 1, Math.ceil((p.y + p.height - y0) / c)); j++)
      for (let i = Math.max(0, Math.floor((p.x - x0) / c)); i <= Math.min(w - 1, Math.ceil((p.x + p.width - x0) / c)); i++) {
        if (f[j * w + i] > 0) continue;
        const u = Math.floor(x0 + i * c - p.x), v = Math.floor(y0 + j * c - p.y);
        if (u >= 0 && v >= 0 && u < p.width && v < p.height && p.fields[4 * (v * p.width + u)] > 0) return true;
      }
    return false;
  };
  const near = pieces.filter(reaches);
  if (!near.length) return null;
  const torn = keptPieces(near, { map: { v: 1, keep, torn: runs }, buildScale: bs, pxPerMm: kpmm, tag: `o${hashSeed(key)}` });
  const out = built.pieces.flatMap((p) => (near.includes(p) ? torn.filter((t) => t.key === p.key) : [p]));
  return { built: { ...built, pieces: out, version: `${built.version}:o${hashSeed(key)}` }, runs, key };
}
