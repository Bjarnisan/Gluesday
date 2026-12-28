/**
 * The desk's picture is painted once and then moved with the view (NFR-191): painting every scrap again for each picture of a
 * pan or a zoom kept the page standing still on a desk with many of them. The canvas is a little larger than the viewport,
 * so there is something to move in from the sides. It is painted anew when the view rests, or when more is needed.
 */
import type { DeskScene, DeskView } from '../types';

/** So many css px of the desk are painted beyond the viewport on every side. */
export const DESK_MARGIN = 120;
/** A picture stretched further than this is painted anew on the way, and one shrunk further. */
const MOST = 1.6, LEAST = 0.5;
/** Shadows and edges reach so far beyond the outline of a scrap, mm. */
const REACH_MM = 12;

/** What the canvas is painted for: the view, with the margin round it. */
export const withMargin = (v: DeskView, m = DESK_MARGIN): DeskView => ({ ...v, x: v.x + m, y: v.y + m, width: v.width + 2 * m, height: v.height + 2 * m });

type Box = readonly [number, number, number, number];
const boxes = new WeakMap<DeskScene, Box>();
/** Where the scraps lie, card mm: x0, y0, x1, y1. */
export function scrapBox(scene: DeskScene): Box {
  const hit = boxes.get(scene);
  if (hit) return hit;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number, r: number): void => {
    x0 = Math.min(x0, x - r), y0 = Math.min(y0, y - r), x1 = Math.max(x1, x + r), y1 = Math.max(y1, y + r);
  };
  for (const s of scene.scraps) {
    if (s.discs) for (const [x, y, r] of s.discs) add(x, y, r);
    let r2 = 0;
    for (const ring of s.rings) for (const [x, y] of ring) r2 = Math.max(r2, x * x + y * y);
    if (s.rings.length) add(s.x, s.y, Math.sqrt(r2) + REACH_MM);
  }
  const out: Box = [x0, y0, x1, y1];
  boxes.set(scene, out);
  return out;
}

const sameLook = (a: DeskView, b: DeskView): boolean =>
  a.dpr === b.dpr && a.width === b.width && a.height === b.height && a.light.dir.join() === b.light.dir.join() && a.light.rgb.join() === b.light.rgb.join() &&
  (a.keepOut === b.keepOut || (!!a.keepOut && !!b.keepOut && a.keepOut.x0 === b.keepOut.x0 && a.keepOut.y0 === b.keepOut.y0 && a.keepOut.x1 === b.keepOut.x1 && a.keepOut.y1 === b.keepOut.y1));

/**
 * How the picture painted for the view `was` (its margin not counted in) is to be moved for the view `now`: css px and scale
 * about the canvas's top left corner, or null when it must be painted anew (another light or size, too far, too large).
 */
export function deskMove(was: DeskView, now: DeskView, box: Box, m = DESK_MARGIN): { x: number; y: number; k: number } | null {
  if (!sameLook(was, now)) return null;
  const k = now.pxPerMm / was.pxPerMm;
  if (!(k <= MOST && k >= LEAST)) return null;
  // a card point at c css px of the canvas (which begins `m` outside the viewport) before is at k * c + move now
  let x = now.x + m - k * (was.x + m), y = now.y + m - k * (was.y + m);
  // is there paint for all that shows a scrap? (viewport px, now)
  const [bx0, by0, bx1, by1] = box, s = now.pxPerMm;
  const see = [Math.max(0, now.x + bx0 * s), Math.max(0, now.y + by0 * s), Math.min(now.width, now.x + bx1 * s), Math.min(now.height, now.y + by1 * s)];
  if (see[0] < see[2] && see[1] < see[3]) {
    const e = 0.75; // (px that may be missing to rounding)
    if (see[0] < x - m - e || see[1] < y - m - e || see[2] > x - m + k * (was.width + 2 * m) + e || see[3] > y - m + k * (was.height + 2 * m) + e) return null;
  }
  // (a plain move goes by whole device px: nothing is resampled)
  if (Math.abs(k - 1) < 1e-9) (x = Math.round(x * now.dpr) / now.dpr), (y = Math.round(y * now.dpr) / now.dpr);
  return { x, y, k };
}
