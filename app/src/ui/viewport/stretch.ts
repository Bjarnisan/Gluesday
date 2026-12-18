/**
 * Edge handles: the maths of stretching a piece (or a selection) by one side of its frame. Pure (no DOM, no store);
 * tested in __tests__/stretch.test.ts. OWNER: panels/viewport agent.
 *
 * MODEL. A layer's own horizontal factor is `scale * aspect` and its vertical factor `scale` (Transform.aspect,
 * engine/layerMatrix), applied in the layer's own axes before the rotation. The frame (ui/viewport/geometry.ts
 * layerFrame) has the corners TL, TR, BR, BL in layer orientation, so edge i lies between corner i and corner i + 1:
 *   edge 0 = top, 1 = right, 2 = bottom, 3 = left   (edges 1 and 3 change the width, 0 and 2 the height)
 *
 * ONE PIECE. Dragging an edge by `d` canvas px along its outward normal changes only that dimension:
 *   left / right: aspect * f  (scale stays), top / bottom: scale * f and aspect / f (the width stays),
 * with f = (size + d) / size. The opposite edge stays where it is (the transform origin moves by the change along the
 * layer's own axis), Alt keeps the centre instead (the dragged edge moves by d, the opposite one by -d, so f uses 2 d),
 * Shift keeps the proportions: both dimensions scale by f (scale * f, aspect unchanged), anchored at the opposite
 * edge's midpoint (or the centre with Alt). Tapes change lengthMm (left / right) and widthMm (top / bottom) instead.
 *
 * SEVERAL PIECES. The edges of their union box (axis aligned) stretch the whole selection by K = diag(kx, ky) about the
 * anchor: every layer origin maps exactly (O' = A + K (O - A)). A layer's own size follows the same linear map:
 * its linear part R(theta) diag(sx, sy) becomes K R(theta) diag(sx, sy); theta is kept and the new sx, sy are the
 * column norms of that product. That ignores the shear a non-uniform K puts into a rotated layer (a layer turned 45
 * degrees gets the right sizes but stays a rectangle instead of a rhombus): exact for layers turned by multiples of
 * 90 degrees and for uniform (Shift) stretches, a close approximation otherwise. Tapes scale lengthMm / widthMm by the
 * same norms, glue smears only move.
 */
import { ASPECT_MAX, ASPECT_MIN, SCALE_MAX, SCALE_MIN } from '../../engine/layerGeometry';
import type { Vec2 } from '../../model/types';
import { pxToMm } from '../../model/units';

export type EdgeIndex = 0 | 1 | 2 | 3;
export type Axis = 'x' | 'y';

/** An edge handle is hidden when its side is shorter than this on screen (it would sit on the corner handles). */
export const EDGE_MIN_SCREEN_PX = 44;
/** Shortest tape (mm): the same minima the corner handles use. */
export const TAPE_MIN_LENGTH_MM = 3;
export const TAPE_MIN_WIDTH_MM = 2;
/** Stretching several pieces at once: factor limits of the whole selection (each layer is clamped on its own as well). */
export const MULTI_F_MIN = 0.02;
export const MULTI_F_MAX = 50;

/** Which size an edge changes: the left / right edges the width (local x), the top / bottom edges the height. */
export const edgeAxis = (e: number): Axis => (e === 1 || e === 3 ? 'x' : 'y');

/** The stretchable part of a layer transform, with the aspect resolved (absent = 1). */
export interface StretchBase {
  x: number;
  y: number;
  rotation: number;
  scale: number;
  aspect: number;
}

/** Geometry of one edge of a frame (world / canvas px). */
export interface EdgeGeom {
  edge: EdgeIndex;
  axis: Axis;
  /** Outward unit normal of the edge. */
  n: Vec2;
  /** Midpoints of the dragged edge and of the opposite edge, and the centre of the frame. */
  mid: Vec2;
  opp: Vec2;
  center: Vec2;
  /** Size of the frame along its own x axis (width) and y axis (height). */
  w: number;
  h: number;
  /** Size along the dragged axis (w for the left / right edges, h for top / bottom). */
  size: number;
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mid2 = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Geometry of edge `edge` of a frame given by its four corners (TL, TR, BR, BL), or null for a collapsed frame. */
export function edgeGeometry(corners: readonly Vec2[], edge: EdgeIndex): EdgeGeom | null {
  if (corners.length < 4) return null;
  const c = corners;
  const center: Vec2 = [(c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4];
  const mid = mid2(c[edge], c[(edge + 1) % 4]);
  const opp = mid2(c[(edge + 2) % 4], c[(edge + 3) % 4]);
  const nx = mid[0] - center[0];
  const ny = mid[1] - center[1];
  const nl = Math.hypot(nx, ny);
  if (nl < 1e-9) return null;
  const w = dist(c[0], c[1]);
  const h = dist(c[1], c[2]);
  const axis = edgeAxis(edge);
  return { edge, axis, n: [nx / nl, ny / nl], mid, opp, center, w, h, size: axis === 'x' ? w : h };
}

/** Pointer travel along the edge's outward normal (canvas px) from `start` to `p`. */
export function edgeTravel(g: Pick<EdgeGeom, 'n'>, start: Vec2, p: Vec2): number {
  return (p[0] - start[0]) * g.n[0] + (p[1] - start[1]) * g.n[1];
}

export interface StretchOptions {
  /** Keep the proportions (both dimensions scale by the same factor, anchored at the opposite edge midpoint). */
  shift: boolean;
  /** Stretch about the centre (both opposite edges move). */
  alt: boolean;
}

/** New values of one layer after a stretch (see `tidyAspect` for the aspect). */
export interface StretchResult {
  /** New transform origin (canvas px). */
  x: number;
  y: number;
  scale: number;
  /** undefined = no stretch left: remove the field. */
  aspect: number | undefined;
  /** Tapes only. */
  lengthMm?: number;
  widthMm?: number;
  /** Factors of the layer's own width / height (new / old), and its frame size afterwards (canvas px). */
  rx: number;
  ry: number;
  wPx: number;
  hPx: number;
}

/** An aspect equal to 1 is stored as no aspect at all (the project file and every golden stay as they were). */
export function tidyAspect(a: number): number | undefined {
  return Math.abs(a - 1) < 1e-9 ? undefined : a;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Clamp a factor into [lo, hi] without ever forbidding f = 1 (a layer already past a limit may not go further out). */
function clampF(f: number, lo: number, hi: number): number {
  return clamp(f, Math.min(lo, 1), Math.max(hi, 1));
}

/** Move the origin `o` by the linear map R diag(rx, ry) R^T about the anchor `a` (the stretch along the layer's own axes). */
function moveOrigin(o: Vec2, a: Vec2, rotation: number, rx: number, ry: number): Vec2 {
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  const vx = o[0] - a[0];
  const vy = o[1] - a[1];
  const u = vx * c + vy * s; // along the layer's own x axis
  const v = -vx * s + vy * c; // along its own y axis
  const u2 = u * rx;
  const v2 = v * ry;
  return [a[0] + u2 * c - v2 * s, a[1] + u2 * s + v2 * c];
}

/** The factor f of one edge drag: the dragged dimension grows by d (by 2 d with Alt). */
export function dragFactor(g: Pick<EdgeGeom, 'size'>, d: number, alt: boolean): number {
  if (!(g.size > 1e-9)) return 1;
  const f = (g.size + (alt ? 2 * d : d)) / g.size;
  return f < 1e-6 ? 1e-6 : f;
}

/**
 * Stretch one piece (or one tape strip, `tape` = its current length and width) by an edge drag of `d` canvas px
 * along the edge's outward normal. `base` is the transform at the start of the drag, `g` the edge of the frame at the
 * start of the drag.
 */
export function stretchSingle(
  base: StretchBase,
  g: EdgeGeom,
  d: number,
  o: StretchOptions,
  tape?: { lengthMm: number; widthMm: number },
): StretchResult {
  const { scale, aspect } = base;
  const fx = scale * aspect;
  const fy = scale;
  let f = dragFactor(g, d, o.alt);
  let rx = 1;
  let ry = 1;
  if (tape) {
    if (o.shift) {
      f = Math.max(f, TAPE_MIN_LENGTH_MM / tape.lengthMm, TAPE_MIN_WIDTH_MM / tape.widthMm);
      rx = ry = f;
    } else if (g.axis === 'x') {
      f = Math.max(f, TAPE_MIN_LENGTH_MM / tape.lengthMm);
      rx = f;
    } else {
      f = Math.max(f, TAPE_MIN_WIDTH_MM / tape.widthMm);
      ry = f;
    }
  } else if (o.shift) {
    f = clampF(f, SCALE_MIN / Math.min(fx, fy), SCALE_MAX / Math.max(fx, fy));
    rx = ry = f;
  } else if (g.axis === 'x') {
    f = clampF(f, Math.max(SCALE_MIN / fx, ASPECT_MIN / aspect), Math.min(SCALE_MAX / fx, ASPECT_MAX / aspect));
    rx = f;
  } else {
    f = clampF(f, Math.max(SCALE_MIN / fy, aspect / ASPECT_MAX), Math.min(SCALE_MAX / fy, aspect / ASPECT_MIN));
    ry = f;
  }
  const anchor = o.alt ? g.center : g.opp;
  const [x, y] = moveOrigin([base.x, base.y], anchor, base.rotation, rx, ry);
  const out: StretchResult = { x, y, scale, aspect: tidyAspect(aspect), rx, ry, wPx: g.w * rx, hPx: g.h * ry };
  if (tape) {
    out.lengthMm = tape.lengthMm * rx;
    out.widthMm = tape.widthMm * ry;
  } else if (o.shift) {
    out.scale = scale * f;
  } else if (g.axis === 'x') {
    out.aspect = tidyAspect(aspect * f);
  } else {
    out.scale = scale * f;
    out.aspect = tidyAspect(aspect / f);
  }
  return out;
}

/** One layer of a stretched multi-selection. */
export interface MultiLayer {
  id: string;
  kind: 'piece' | 'tape' | 'glue';
  base: StretchBase;
  lengthMm?: number;
  widthMm?: number;
}

export interface MultiResult {
  layers: Map<string, StretchResult>;
  /** Factors of the union box (kx horizontally, ky vertically) and its size afterwards (canvas px). */
  kx: number;
  ky: number;
  wPx: number;
  hPx: number;
}

/**
 * Stretch several layers by an edge of their (axis aligned) union box `g`: `d` is the pointer travel along the edge's
 * outward normal. Every layer origin maps exactly, each layer's own size follows (see the file comment).
 */
export function stretchMulti(layers: readonly MultiLayer[], g: EdgeGeom, d: number, o: StretchOptions): MultiResult {
  const f = clamp(dragFactor(g, d, o.alt), MULTI_F_MIN, MULTI_F_MAX);
  const kx = o.shift || g.axis === 'x' ? f : 1;
  const ky = o.shift || g.axis === 'y' ? f : 1;
  const a = o.alt ? g.center : g.opp;
  const out = new Map<string, StretchResult>();
  for (const l of layers) {
    const b = l.base;
    const x = a[0] + (b.x - a[0]) * kx;
    const y = a[1] + (b.y - a[1]) * ky;
    if (l.kind === 'glue') {
      out.set(l.id, { x, y, scale: b.scale, aspect: tidyAspect(b.aspect), rx: 1, ry: 1, wPx: 0, hPx: 0 });
      continue;
    }
    // the layer's own axes under K: the norms of K * (cos, sin) and K * (-sin, cos)
    const c = Math.cos(b.rotation);
    const s = Math.sin(b.rotation);
    const rx = kx === ky ? kx : Math.hypot(kx * c, ky * s);
    const ry = kx === ky ? ky : Math.hypot(kx * s, ky * c);
    if (l.kind === 'tape') {
      out.set(l.id, {
        x,
        y,
        scale: b.scale,
        aspect: tidyAspect(b.aspect),
        lengthMm: Math.max(TAPE_MIN_LENGTH_MM, (l.lengthMm ?? 0) * rx),
        widthMm: Math.max(TAPE_MIN_WIDTH_MM, (l.widthMm ?? 0) * ry),
        rx,
        ry,
        wPx: 0,
        hPx: 0,
      });
      continue;
    }
    let scale = b.scale * ry;
    let aspect = b.aspect * (rx / ry);
    aspect = clamp(aspect, ASPECT_MIN, ASPECT_MAX);
    scale = clamp(scale, SCALE_MIN, SCALE_MAX);
    if (scale * aspect > SCALE_MAX) scale = SCALE_MAX / aspect;
    else if (scale * aspect < SCALE_MIN) scale = SCALE_MIN / aspect;
    out.set(l.id, { x, y, scale, aspect: tidyAspect(aspect), rx, ry, wPx: 0, hPx: 0 });
  }
  return { layers: out, kx, ky, wPx: g.w * kx, hPx: g.h * ky };
}

/** "62 × 80 mm" (whole millimetres from 10 mm up, one decimal below). */
export function formatSizeMm(wPx: number, hPx: number, dpi: number): string {
  const f = (px: number) => {
    const mm = pxToMm(Math.abs(px), dpi);
    return mm >= 10 ? String(Math.round(mm)) : mm.toFixed(1);
  };
  return `${f(wPx)} × ${f(hPx)} mm`;
}

/** The resize cursor that matches an edge whose outward normal points along `n` on screen (any rotation of the frame). */
export function edgeCursor(n: Vec2): 'ew-resize' | 'nwse-resize' | 'ns-resize' | 'nesw-resize' {
  let a = (Math.atan2(n[1], n[0]) * 180) / Math.PI;
  a = ((a % 180) + 180) % 180;
  const i = Math.round(a / 45) % 4;
  return (['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'] as const)[i];
}

/** One edge handle on screen. */
export interface EdgeHandle {
  edge: EdgeIndex;
  /** Midpoint of the side (screen px). */
  at: Vec2;
  /** Direction of the side in degrees (screen), for the elongated chip. */
  angle: number;
  /** Length of the side (screen px). */
  len: number;
  cursor: ReturnType<typeof edgeCursor>;
}

/**
 * The edge handles to draw for a frame given by its screen corners (TL, TR, BR, BL): one per side that is at least
 * EDGE_MIN_SCREEN_PX long (shorter sides would collide with the corner handles).
 */
export function edgeHandles(corners: readonly Vec2[], minLen = EDGE_MIN_SCREEN_PX): EdgeHandle[] {
  if (corners.length < 4) return [];
  const ctr: Vec2 = [(corners[0][0] + corners[1][0] + corners[2][0] + corners[3][0]) / 4, (corners[0][1] + corners[1][1] + corners[2][1] + corners[3][1]) / 4];
  const out: EdgeHandle[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const len = dist(a, b);
    if (len < minLen) continue;
    const at = mid2(a, b);
    const nx = at[0] - ctr[0];
    const ny = at[1] - ctr[1];
    const nl = Math.hypot(nx, ny) || 1;
    out.push({ edge: i as EdgeIndex, at, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, len, cursor: edgeCursor([nx / nl, ny / nl]) });
  }
  return out;
}
