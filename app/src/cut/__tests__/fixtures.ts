/** Test fixtures: procedural subject masks + piece sources (no canvas needed). */
import type { PieceSource, Raster } from '../../build/types';
import type { CutToolId, PieceLook, Vec2 } from '../../model/types';
import { rasterizeCoverage } from '../../geometry/raster';
import { getStyle } from '../../model/styles';
import { getCutTool } from '../../model/cutTools';

export const MM = 300 / 25.4;

/** The last masks painted, by their outline and size: most tests cut one subject many times. */
const painted = new Map<string, Uint8Array>(), KEPT = 12;

/** The outline painted as a mask. Every caller gets a copy of its own. */
export function maskFromRings(rings: Vec2[][], w: number, h: number): Raster {
  const key = `${w} ${h} ${JSON.stringify(rings)}`, data = painted.get(key) ?? paint(rings, w, h);
  painted.delete(key);
  painted.set(key, data);
  if (painted.size > KEPT) painted.delete(painted.keys().next().value!);
  return { width: w, height: h, data: data.slice() };
}

function paint(rings: Vec2[][], w: number, h: number): Uint8Array {
  const cov = rasterizeCoverage(rings, w, h);
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(cov[i] * 255);
  return data;
}

/** The tree silhouette used by the harness (tiers with concave notches). size = box px. */
export function treeRing(size: number, ox = 0, oy = 0): Vec2[] {
  const pts: Vec2[] = [];
  const tiers = 4, top = size * 0.08, bottom = size * 0.8;
  pts.push([ox + size / 2, oy + top]);
  for (let i = 1; i <= tiers; i++) {
    const y = top + ((bottom - top) * i) / tiers, half = size * (0.1 + 0.09 * i);
    pts.push([ox + size / 2 + half, oy + y]);
    if (i < tiers) pts.push([ox + size / 2 + half * 0.45, oy + y]);
  }
  // trunk
  pts.push([ox + size / 2 + size * 0.05, oy + bottom]);
  pts.push([ox + size / 2 + size * 0.05, oy + bottom + size * 0.12]);
  pts.push([ox + size / 2 - size * 0.05, oy + bottom + size * 0.12]);
  pts.push([ox + size / 2 - size * 0.05, oy + bottom]);
  for (let i = tiers; i >= 1; i--) {
    const y = top + ((bottom - top) * i) / tiers, half = size * (0.1 + 0.09 * i);
    if (i < tiers) pts.push([ox + size / 2 - half * 0.45, oy + y]);
    pts.push([ox + size / 2 - half, oy + y]);
  }
  return pts;
}

export function circleRing(cx: number, cy: number, r: number, n = 360): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

export function starRing(cx: number, cy: number, R: number, r: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r : R;
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return out;
}

export function lookFor(tool: CutToolId, skill: number, extra: Partial<PieceLook['cut']> = {}): PieceLook {
  const look: PieceLook = JSON.parse(JSON.stringify(getStyle('cartoon').look));
  look.cut = { ...look.cut, tool, skill, marginMm: getCutTool(tool).defaultMarginMm, roughness: 0.2, seed: 7, fillHoles: 'auto', marginFill: 'source', ...extra };
  look.paper.type = 'printer';
  return look;
}

export function source(mask: Raster, look: PieceLook, opts: Partial<PieceSource> = {}): PieceSource {
  return { key: 'main', mask, originX: -mask.width / 2, originY: -mask.height / 2, fill: { kind: 'color', color: '#2f8f46' }, look, elevationMm: 0, seed: 1234, ...opts };
}

/** Tree subject of `sizeMm` (box) on a mask with 25 % border. */
export function treeSource(sizeMm: number, look: PieceLook): PieceSource {
  const S = Math.round(sizeMm * MM);
  const pad = Math.round(S * 0.25);
  const W = S + 2 * pad;
  return source(maskFromRings([treeRing(S, pad, pad)], W, W), look);
}

export const TOOLS: CutToolId[] = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];
