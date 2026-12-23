/**
 * What of a picture piece may be printed again behind a door: only what is seen of it on the card.
 *
 * A piece that is cut out along a subject has a photo behind it that is larger than the piece. A little print made
 * from that photo must not show what was cut away. So a print is either a rectangle that lies wholly inside the cut-out
 * (when one of a fair size exists: a face, a body), or the cut-out itself.
 */
import type { CropRect } from '../model/types';

export interface CutOut {
  width: number;
  height: number;
  /** One byte per pixel of the photo, 255 = part of the piece. */
  data: Uint8Array;
}

export interface Shown {
  /** The largest rectangle of the asked shape inside the cut-out, photo px. Null: none worth printing. */
  rect: CropRect | null;
  /** The box around the cut-out, photo px. */
  box: CropRect;
}

/** A pixel counts as inside from this value: well inside the soft edge of a cut-out. */
const INSIDE = 200;
/** ...and as part of the piece at all from this one. */
const ANY = 8;
/** The rectangle must hold at least this share of the cut-out, else the cut-out itself is the better print. */
export const FAIR_SHARE = 0.5;

/**
 * `aspect` = width / height of the print. `at` = where in the cut-out the print is best taken from when several places
 * are as good (fractions of its box; faces are near the top). The search runs on a grid of about `cells` along the long side;
 * a cell counts only when every pixel of it is inside, so the answer never reaches past the cut-out.
 */
export function shownPart(mask: CutOut, crop: CropRect, aspect: number, at: [number, number] = [0.5, 0.3], cells = 96): Shown | null {
  const x0 = Math.max(0, Math.floor(crop.x));
  const y0 = Math.max(0, Math.floor(crop.y));
  const x1 = Math.min(mask.width, Math.ceil(crop.x + crop.w));
  const y1 = Math.min(mask.height, Math.ceil(crop.y + crop.h));
  if (x1 - x0 < 2 || y1 - y0 < 2 || !(aspect > 0)) return null;
  const g = Math.max(1, Math.ceil(Math.max(x1 - x0, y1 - y0) / cells));
  const gw = Math.floor((x1 - x0) / g);
  const gh = Math.floor((y1 - y0) / g);
  if (gw < 1 || gh < 1) return null;

  // per cell: is all of it inside; and the box and the size of the cut-out
  const all = new Uint8Array(gw * gh);
  let bx0 = x1, by0 = y1, bx1 = x0, by1 = y0, area = 0;
  for (let y = y0; y < y1; y++) {
    const row = y * mask.width;
    for (let x = x0; x < x1; x++) {
      if (mask.data[row + x] < ANY) continue;
      area++;
      if (x < bx0) bx0 = x;
      if (x + 1 > bx1) bx1 = x + 1;
      if (y < by0) by0 = y;
      if (y + 1 > by1) by1 = y + 1;
    }
  }
  if (!area) return null;
  const box: CropRect = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
  for (let cy = 0; cy < gh; cy++)
    for (let cx = 0; cx < gw; cx++) {
      let ok = 1;
      for (let y = y0 + cy * g; ok && y < y0 + (cy + 1) * g; y++) {
        const row = y * mask.width;
        for (let x = x0 + cx * g; x < x0 + (cx + 1) * g; x++)
          if (mask.data[row + x] < INSIDE) {
            ok = 0;
            break;
          }
      }
      all[cy * gw + cx] = ok;
    }
  // summed table: how many inside cells lie above and left of a corner
  const sum = new Int32Array((gw + 1) * (gh + 1));
  for (let cy = 0; cy < gh; cy++)
    for (let cx = 0; cx < gw; cx++) sum[(cy + 1) * (gw + 1) + cx + 1] = all[cy * gw + cx] + sum[cy * (gw + 1) + cx + 1] + sum[(cy + 1) * (gw + 1) + cx] - sum[cy * (gw + 1) + cx];
  const full = (cx: number, cy: number, w: number, h: number): boolean => sum[(cy + h) * (gw + 1) + cx + w] - sum[cy * (gw + 1) + cx + w] - sum[(cy + h) * (gw + 1) + cx] + sum[cy * (gw + 1) + cx] === w * h;

  const wantX = (box.x + box.w * at[0] - x0) / g;
  const wantY = (box.y + box.h * at[1] - y0) / g;
  for (let h = gh; h >= 2; h--) {
    const w = Math.round(h * aspect);
    if (w < 2 || w > gw) continue;
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let cy = 0; cy + h <= gh; cy++)
      for (let cx = 0; cx + w <= gw; cx++) {
        if (!full(cx, cy, w, h)) continue;
        const d = (cx + w / 2 - wantX) ** 2 + (cy + h / 2 - wantY) ** 2;
        if (d < bestD) [best, bestD] = [[cx, cy], d];
      }
    if (!best) continue;
    const rect: CropRect = { x: x0 + best[0] * g, y: y0 + best[1] * g, w: w * g, h: h * g };
    return { rect: rect.w * rect.h >= FAIR_SHARE * area ? rect : null, box };
  }
  return { rect: null, box };
}
