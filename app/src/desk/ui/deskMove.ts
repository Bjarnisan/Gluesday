/**
 * The desk's picture is painted once and then moved with the view (NFR-191): painting every scrap again for each picture of a
 * pan or a zoom kept the page standing still on a desk with many of them, and even one painting took 0.45 s on a slow chip.
 * So a move of the view never paints: it moves the picture there is. When that one is not enough (stretched, or more of the
 * desk is seen) a new one is made out of sight once the view rests, a few scraps with each screen frame (DeskPaint2D.steps), and then
 * shown. While the view moves the picture there is goes along, however far it is stretched; where a zoom out shows scraps beyond it, a
 * coarse picture of every scrap, made while the view rested, goes along instead (farView).
 */
import type { DeskScene, DeskView } from '../types';

/** So many css px of the desk are painted beyond the viewport on every side, when it is painted at once. */
export const DESK_MARGIN = 120;
/** A picture stretched further than this, or shrunk further, is made anew when the view rests. */
const MOST = 1.6, LEAST = 0.5;
/** Shadows and edges reach so far beyond the outline of a scrap, mm. */
const REACH_MM = 12;
/** A picture made in steps reaches this far beyond the viewport where scraps lie (parts of its size), but holds no more device px than this. */
const BEYOND = 0.5, MOST_PX = 14_000_000;
/** The coarse picture of every scrap holds no more device px than this (16 MB), and no more than the screen's own. */
const FAR_PX = 4_000_000;

/** What a canvas shows of the view: css px from the viewport's top left corner. */
export interface Region {
  x0: number;
  y0: number;
  w: number;
  h: number;
}
/** A picture of the desk: the view it was painted for, and how much of it. */
export interface Painted {
  scene: DeskScene;
  view: DeskView;
  region: Region;
}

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

/** The viewport with an even margin. */
export const around = (v: DeskView, m = DESK_MARGIN): Region => ({ x0: -m, y0: -m, w: v.width + 2 * m, h: v.height + 2 * m });

/** The viewport with its margin, and further out where scraps lie: a longer pan then finds them painted. */
export function reaching(v: DeskView, box: Box): Region {
  const side = (from: number, to: number, size: number, part: number): [number, number] => {
    const far = Math.max(DESK_MARGIN, size * part);
    const a = Math.min(-DESK_MARGIN, Math.max(-far, from)), b = Math.max(size + DESK_MARGIN, Math.min(size + far, to));
    // (whole device px outward, so a picture lies on the screen's own)
    return [-Math.ceil(-a * v.dpr - 1e-6) / v.dpr, b];
  };
  for (let part = BEYOND; ; part -= 0.1) {
    const [x0, x1] = side(v.x + box[0] * v.pxPerMm, v.x + box[2] * v.pxPerMm, v.width, part), [y0, y1] = side(v.y + box[1] * v.pxPerMm, v.y + box[3] * v.pxPerMm, v.height, part);
    if (part <= 0.05 || (x1 - x0) * (y1 - y0) * v.dpr * v.dpr <= MOST_PX) return { x0, y0, w: x1 - x0, h: y1 - y0 };
  }
}

/**
 * Does a picture made in steps for this view reach further than `p` does? Then the first longer pan would make one (and the first
 * picture made in a page is the dearest one: the graphics process takes in every scrap for it anew), so it is better made while
 * the view rests.
 */
export function reachesFurther(p: Painted, v: DeskView): boolean {
  const want = reaching(v, scrapBox(p.scene)), r = p.region, e = 0.75;
  return want.x0 < r.x0 - e || want.y0 < r.y0 - e || want.x0 + want.w > r.x0 + r.w + e || want.y0 + want.h > r.y0 + r.h + e;
}

/**
 * The coarse picture for a zoom out: every scrap, at no more than FAR_PX. Null when the picture `p` holds them all already (a zoom
 * out then never finds one missing). `dpr`: device px of that picture per css px.
 */
export function farView(p: Painted, v: DeskView): { region: Region; dpr: number } | null {
  const [bx0, by0, bx1, by1] = scrapBox(p.scene), s = v.pxPerMm, r = p.region;
  if (!(bx0 < bx1 && by0 < by1)) return null;
  const x0 = Math.floor(v.x + bx0 * s), y0 = Math.floor(v.y + by0 * s), x1 = Math.ceil(v.x + bx1 * s), y1 = Math.ceil(v.y + by1 * s);
  if (x0 >= r.x0 && y0 >= r.y0 && x1 <= r.x0 + r.w && y1 <= r.y0 + r.h) return null;
  const region = { x0, y0, w: x1 - x0, h: y1 - y0 };
  return { region, dpr: Math.min(v.dpr, Math.sqrt(FAR_PX / (region.w * region.h))) };
}

/** The view as a canvas that shows `r` of it has it. */
export const seenBy = (v: DeskView, r: Region): DeskView => ({ ...v, x: v.x - r.x0, y: v.y - r.y0, width: r.w, height: r.h });

const sameLook = (a: DeskView, b: DeskView): boolean =>
  a.dpr === b.dpr && a.width === b.width && a.height === b.height && a.light.dir.join() === b.light.dir.join() && a.light.rgb.join() === b.light.rgb.join() &&
  (a.keepOut === b.keepOut || (!!a.keepOut && !!b.keepOut && a.keepOut.x0 === b.keepOut.x0 && a.keepOut.y0 === b.keepOut.y0 && a.keepOut.x1 === b.keepOut.x1 && a.keepOut.y1 === b.keepOut.y1));

/**
 * How a picture of the desk is to be moved for the view `now`: css px and scale about its canvas's top left corner. `covers`: no
 * scrap is missing at the sides; `enough`: that, and it is not stretched too far. Null: the light or the size is another, paint it now.
 */
export function deskMove(p: Painted, now: DeskView): { x: number; y: number; k: number; enough: boolean; covers: boolean } | null {
  const { view: was, region: r } = p;
  if (!sameLook(was, now)) return null;
  const k = now.pxPerMm / was.pxPerMm;
  if (!(k > 0 && Number.isFinite(k))) return null;
  // a card point at c css px of the canvas (which begins at the region's corner) before is at k * c + move now
  let x = now.x - r.x0 - k * (was.x - r.x0), y = now.y - r.y0 - k * (was.y - r.y0);
  let covers = true;
  // is there paint for all that shows a scrap? (viewport px, now)
  const [bx0, by0, bx1, by1] = scrapBox(p.scene), s = now.pxPerMm;
  const see = [Math.max(0, now.x + bx0 * s), Math.max(0, now.y + by0 * s), Math.min(now.width, now.x + bx1 * s), Math.min(now.height, now.y + by1 * s)];
  if (see[0] < see[2] && see[1] < see[3]) {
    const e = 0.75, left = r.x0 + x, top = r.y0 + y; // (e: px that may be missing to rounding)
    if (see[0] < left - e || see[1] < top - e || see[2] > left + k * r.w + e || see[3] > top + k * r.h + e) covers = false;
  }
  // (a plain move goes by whole device px: nothing is resampled)
  if (Math.abs(k - 1) < 1e-9) (x = Math.round(x * now.dpr) / now.dpr), (y = Math.round(y * now.dpr) / now.dpr);
  return { x, y, k, enough: covers && k <= MOST && k >= LEAST, covers };
}
