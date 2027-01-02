/**
 * The bumps of a sheet as Standard draws them (render/shaders/paper.ts paperSurf), on the CPU: the same texture, at the same place on the
 * sheet, slid by the same slow wander and weighed by the same four numbers. So writing (bite.ts) catches on the very bumps one sees.
 * A photo has bumps of its own; there the shader asks them itself (raytrace/matter/grip.ts).
 */
import { getPaperSurface, getPaperType } from '../../model/papers';
import type { PaperTypeId } from '../../model/types';
import { paperTile, standardTile, standardTileScale } from '../../three/material/paperTiles';
import { paperData } from './tooth';

export interface SheetSpot {
  paper: PaperTypeId;
  /** Where on its sheet the piece lies, mm (render/paperGrainAngle.ts paperSpot; the card has its own). */
  spot: readonly [number, number];
  /** Unit vector along the grain. */
  grain: readonly [number, number];
}

const RES = 1024, WARP = 16;
const owns = new Map<PaperTypeId, Uint8Array>();
/** Mean and spread of the heights of a paper: the same on every sheet of it. */
const spreads = new Map<PaperTypeId, [number, number]>();

/** One mix of the four channels, bilinear, repeating. */
function tap(d: Uint8Array, n: number, u: number, v: number, w: readonly number[]): number {
  const x = u * n - 0.5, y = v * n - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const i0 = x0 & (n - 1), i1 = (x0 + 1) & (n - 1), j0 = (y0 & (n - 1)) * n, j1 = ((y0 + 1) & (n - 1)) * n;
  let h = 0;
  for (let c = 0; c < 4; c++) {
    if (!w[c]) continue;
    const a = d[(j0 + i0) * 4 + c], b = d[(j0 + i1) * 4 + c], e = d[(j1 + i0) * 4 + c], f = d[(j1 + i1) * 4 + c];
    h += w[c] * ((a + (b - a) * fx) * (1 - fy) + (e + (f - e) * fx) * fy);
  }
  return h;
}

/** How high the sheet stands at a point (mm on the piece): 0 the deepest pit, 1 the highest bump, every share of the sheet alike. */
export function reliefOf({ paper: id, spot, grain }: SheetSpot): (x: number, y: number) => number {
  const { tile: shared, warp } = paperData(), surf = getPaperSurface(id), paper = getPaperType(id), t = paperTile(id);
  let d = shared;
  if (t) {
    d = owns.get(id) ?? standardTile(t);
    owns.set(id, d);
  }
  const fs = paper.fiberScaleMm, tile = standardTileScale(id) * 48, two = t?.single ? 0 : 1;
  // (Renderer.ts setPaper: hT, hF, hK, hC, without the strength of the Texture slider, which is the same for all four)
  const hT = surf.bump[0] * fs * (0.5 + paper.roughness), down = surf.matted ? 0.12 * hT : 0;
  const w = [hT, surf.bump[1] * fs * (0.2 + 0.5 * paper.fiberStrength) * (surf.matted ? 0 : 1) - down, surf.bump[2] * fs - down, surf.bump[3] * fs];
  const wander = surf.formMm * 57;
  const height = (px: number, py: number): number => {
    const qx = px * grain[0] + py * grain[1], qy = py * grain[0] - px * grain[1];
    let u1: number, v1: number, u2: number, v2: number;
    if (t) {
      const ox = two ? qx + 5 * Math.sin(qy * 0.061 + 1) + 2 * Math.sin(qy * 0.147 + 2.6) : qx, oy = two ? qy + 0.8 * Math.sin(qx * 0.058 + 4) : qy;
      (u1 = ox / tile), (v1 = oy / tile);
      (u2 = (0.9945 * ox - 0.1045 * oy) / (tile * 0.77) + 0.31), (v2 = (0.1045 * ox + 0.9945 * oy) / (tile * 0.77) + 0.57);
    } else {
      const a = qx / wander + 0.31, b = qy / wander + 0.77;
      const wx = tap(warp, WARP, a, b, [1, 0, 0, 0]) / 255 - 0.5, wy = tap(warp, WARP, a, b, [0, 1, 0, 0]) / 255 - 0.5;
      (u1 = qx / tile + wx * 0.3), (v1 = qy / tile + wy * 0.3);
      (u2 = (0.9945 * qx - 0.1045 * qy) / (tile * 0.77) + 0.31 - wy * 0.3), (v2 = (0.1045 * qx + 0.9945 * qy) / (tile * 0.77) + 0.57 - wx * 0.3);
    }
    return tap(d, RES, u1, v1, w) + (two ? 0.8 * tap(d, RES, u2, v2, w) : 0);
  };
  let s = spreads.get(id);
  if (!s) {
    let mean = 0, sq = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const h = height((i * 7.31) % 211, (i * 3.77) % 197);
      mean += h;
      sq += h * h;
    }
    mean /= n;
    spreads.set(id, (s = [mean, Math.sqrt(Math.max(1e-12, sq / n - mean * mean))]));
  }
  const [mean, sd] = s, [sx, sy] = spot;
  return (x, y) => 1 / (1 + Math.exp((-1.7 * (height(x + sx, y + sy) - mean)) / sd));
}
