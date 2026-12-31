/**
 * Holes poked through a strip of tape (docs/HOLES.md): they are cut out of it the way a torn edge is (ownTear.ts), so every view that shows a strip torn
 * across the edge of a card shows these. The outline is the one of the hole in the paper under it, in the strip's own coordinates.
 * And what fire took of a strip of paper tape (burn/tape.ts), in the same way.
 */
import { cardOutline } from '../cut/cardOutline';
import { marchingSquares } from '../geometry/contour';
import { sdfFromCoverage } from '../geometry/edt';
import type { Ring } from '../geometry/polygon';
import { holeRing } from '../holes/shape';
import { shapeIn } from '../holes/sheetOf';
import { tapeShape } from '../holes/tapeForm';
import { sticksOut } from '../model/cardShapes';
import { decodeBurn, hasHoles, type BurnMap } from '../model/burn';
import { groupIndex } from '../model/groups';
import type { Layer, Project, TapeLayer } from '../model/types';
import { mat3Apply, mat3Invert, type Mat3 } from '../render/glkit';
import { hashSeed } from '../util/random';
import { cardEdgeAt } from './cardEdgeAt';
import { ownEdgeAt, type OwnEdge } from './ownTear';

/** The grid of a strip with holes, mm (a pin's hole is under a millimetre), and at most this many points. */
const CELL_MM = 0.1, MOST = 600_000;
/** The same for a strip with holes of version 2: their torn edge is crisp. */
const CRISP_MM = 0.05, MORE = 1_500_000;
/** Around the strip: its frayed ends and the shadow it throws; and "well inside", mm. */
const PAD_MM = 5, IN_MM = 9;
/** The same where only fire was at it: its marks are no finer. */
const BURNT_MM = 0.2;

/** The strip's line with its holes in it. `torn`: the line it has across a torn edge already. Null: it has no holes. */
export function tapeHoles(project: Project, layer: TapeLayer, m: Mat3, torn: OwnEdge | null): OwnEdge | null {
  const list = layer.pokes?.list ?? [], fire = layer.burn && hasHoles(layer.burn) ? layer.burn : undefined;
  if (!list.length && !fire) return null;
  const ppm = project.canvas.dpi / 25.4;
  const hu = (0.5 * Math.max(1, layer.lengthMm) + PAD_MM) * ppm, hv = (0.5 * Math.max(1, layer.widthMm) + PAD_MM) * ppm;
  const q = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => mat3Apply(m, u, v));
  const x0 = Math.min(...q.map((p) => p[0])), y0 = Math.min(...q.map((p) => p[1])), x1 = Math.max(...q.map((p) => p[0])), y1 = Math.max(...q.map((p) => p[1]));
  const crisp = list.some((q) => q.f === 2), c = Math.max((crisp ? CRISP_MM : list.length ? CELL_MM : BURNT_MM) * ppm, Math.sqrt(((x1 - x0) * (y1 - y0)) / (crisp ? MORE : MOST))), w = Math.ceil((x1 - x0) / c) + 1, h = Math.ceil((y1 - y0) / c) + 1;
  const f = new Float32Array(w * h).fill(IN_MM);
  // the end of the strip itself: its own torn line, or the edge of the card it is cut along with, or none
  const o = cardOutline(project), W = project.canvas.widthPx, H = project.canvas.heightPx, at = o && cardEdgeAt(o);
  if (torn || !sticksOut(project, layer))
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const X = x0 + i * c, Y = y0 + j * c;
        f[j * w + i] = Math.min(IN_MM, torn ? ownEdgeAt(torn, X, Y) : at ? at(0, X, Y) / ppm : Math.min(X, W - X, Y, H - Y) / ppm);
      }
  // (film and paper tape give no grain to a hole: it is as round as the hand made it)
  if (fire) {
    const line = burntLine(fire), inv = mat3Invert(m);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const X = x0 + i * c, Y = y0 + j * c, d = line(inv[0] * X + inv[3] * Y + inv[6], inv[1] * X + inv[4] * Y + inv[7]) / ppm;
        if (d < f[j * w + i]) f[j * w + i] = d;
      }
  }
  for (const poke of list) {
    const ring = holeRing(poke, poke.f === 2 ? tapeShape(project, layer, poke) : shapeIn(poke, { angle: 0, strength: 0 }, { thickMm: 0.07, fibreMm: 0.4, fuzz: 0.6, film: layer.tape !== 'washi' && layer.tape !== 'masking' && layer.tape !== 'glitter' }), ppm).map(([x, y]) => mat3Apply(m, x, y));
    cut(f, w, h, ring.map(([x, y]): [number, number] => [(x - x0) / c, (y - y0) / c]), c / ppm);
  }
  const keep: Ring[] = marchingSquares(f, w, h, 0, { ox: x0, oy: y0, cell: c, minVertices: 4 });
  return { x0, y0, cell: c, w, h, f, keep, key: `holes:${torn?.key ?? o?.key ?? ''}:${Array.from(m).map((v) => v.toFixed(3)).join(',')}:${layer.lengthMm}:${layer.widthMm}:${JSON.stringify(list)}${fire ? `:fire ${hashSeed(fire.data)}` : ''}${crisp ? `:${under(project, layer)}` : ''}` };
}

/**
 * Does this strip end along that line whatever lies round the card? One that only tore with the card's edge has paper or nothing beyond it where there is no
 * table; what was poked or burnt out of a strip is gone everywhere, or its old end stood there as a black band.
 */
export const endsOnItsLine = (rl: { layer: Pick<Layer, 'kind'>; ownEdge?: OwnEdge }): boolean => {
  const l = rl.layer as Layer;
  return l.kind === 'tape' && !!rl.ownEdge && !!(l.pokes || l.burn);
};

const lines = new WeakMap<BurnMap, (x: number, y: number) => number>();
/** How far a spot (own units) lies from what fire took of the strip: below nought in it. The edge is where a burnt piece has it (build/burnPiece.ts). */
function burntLine(map: BurnMap): (x: number, y: number) => number {
  let line = lines.get(map);
  if (line) return line;
  const g = decodeBurn(map), hole = sdfFromCoverage(Float32Array.from(g.gone, (v) => Math.min(1, Math.max(0, (v / 255 - 0.38) * 4))), g.w, g.h, 1);
  const at = (i: number, j: number): number => hole[Math.min(g.h - 1, Math.max(0, j)) * g.w + Math.min(g.w - 1, Math.max(0, i))];
  line = (x, y) => {
    const u = (x - g.x0) / g.cell - 0.5, v = (y - g.y0) / g.cell - 0.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    return -g.cell * ((at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t);
  };
  lines.set(map, line);
  return line;
}

/** (what lies under the strip gives its holes their shape) */
const under = (p: Project, l: TapeLayer): string => JSON.stringify([p.background.paper.type, p.background.paper.thicknessMm ?? '', ...p.layers.slice(0, p.layers.findIndex((v) => v.id === l.id)).filter((v) => v.pokes).map((v) => [v.id, groupIndex(p).visible(v), v.pokes!.list.length])]);

/** Takes the inside of `ring` (grid points) out of the field: below nought in it, `mm` for every grid step from its edge. */
function cut(f: Float32Array, w: number, h: number, ring: readonly (readonly [number, number])[], mm: number): void {
  const reach = 3 / mm > 30 ? 30 : Math.ceil(3 / mm);
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const [x, y] of ring) (a = Math.min(a, x)), (b = Math.min(b, y)), (c = Math.max(c, x)), (d = Math.max(d, y));
  const i0 = Math.max(0, Math.floor(a) - reach), i1 = Math.min(w - 1, Math.ceil(c) + reach), j0 = Math.max(0, Math.floor(b) - reach), j1 = Math.min(h - 1, Math.ceil(d) + reach);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      let near = 1e18, odd = false;
      for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
        const [px, py] = ring[l], [qx, qy] = ring[k], dx = qx - px, dy = qy - py, len = dx * dx + dy * dy;
        const t = len > 0 ? Math.min(1, Math.max(0, ((i - px) * dx + (j - py) * dy) / len)) : 0;
        near = Math.min(near, (px + t * dx - i) ** 2 + (py + t * dy - j) ** 2);
        if (py > j !== qy > j && i < px + ((j - py) / dy) * dx) odd = !odd;
      }
      const away = Math.sqrt(near) * mm;
      f[j * w + i] = Math.min(f[j * w + i], odd ? -away : away);
    }
}
