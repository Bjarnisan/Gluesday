/**
 * Layer-local geometry of the layers that have no built pieces (tape strips, glue-brush strokes):
 * hit testing, outlines and boxes. Pure functions (tested in engine/__tests__).
 *
 * Tape and glue layers are drawn through the full layer matrix (layerMatrix(layer, null), which
 * includes transform.scale and transform.aspect, see layerScaleXY): a tape strip is lengthMm x widthMm
 * canvas mm at scale 1 and grows with transform.scale, like every other layer (the edge handles change
 * lengthMm / widthMm instead and leave scale and aspect alone).
 */
import type { GlueStroke, TapeLayer, Transform, Vec2 } from '../model/types';

/** Limits of Transform.scale (the vertical factor, and the horizontal one = scale * aspect). */
export const SCALE_MIN = 0.02;
export const SCALE_MAX = 20;
/** Limits of Transform.aspect (width : height stretch). */
export const ASPECT_MIN = 0.05;
export const ASPECT_MAX = 20;

/**
 * Horizontal and vertical factor of a layer's matrix: `scale * aspect` and `scale`, divided by the build scale the
 * pieces were rasterised at (`buildScale`, omitted = 1). Without aspect this is exactly the old uniform factor
 * (x * 1 === x), so every unstretched layer keeps its old matrix bit for bit.
 */
export function layerScaleXY(t: Pick<Transform, 'scale' | 'aspect'>, buildScale = 1): [number, number] {
  const a = t.aspect ?? 1;
  return [(t.scale * a) / buildScale, t.scale / buildScale];
}

export interface LocalBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Tape strip rectangle in layer-local px (centred on the layer origin). */
export function tapeLocalBox(layer: Pick<TapeLayer, 'lengthMm' | 'widthMm'>, pxPerMm: number): LocalBox {
  const hw = (layer.lengthMm * pxPerMm) / 2;
  const hh = (layer.widthMm * pxPerMm) / 2;
  return { x0: -hw, y0: -hh, x1: hw, y1: hh };
}

/** Bounding box of glue strokes (incl. their width) in layer-local px, or null without strokes. */
export function glueLocalBox(strokes: readonly GlueStroke[], pxPerMm: number): LocalBox | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) {
    const r = (s.widthMm * pxPerMm) / 2;
    for (const [x, y] of s.points) {
      if (x - r < x0) x0 = x - r;
      if (y - r < y0) y0 = y - r;
      if (x + r > x1) x1 = x + r;
      if (y + r > y1) y1 = y + r;
    }
  }
  return isFinite(x0) ? { x0, y0, x1, y1 } : null;
}

function distToSeg(px: number, py: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = a[0] + t * dx - px, qy = a[1] + t * dy - py;
  return Math.sqrt(qx * qx + qy * qy);
}

/** Distance (layer-local px) from a point to the nearest stroke centre line, minus that stroke's half width (<= 0: on the glue). */
export function glueStrokeDistance(strokes: readonly GlueStroke[], lx: number, ly: number, pxPerMm: number): number {
  let best = Infinity;
  for (const s of strokes) {
    const r = (s.widthMm * pxPerMm) / 2;
    const pts = s.points;
    if (!pts.length) continue;
    let d = pts.length === 1 ? Math.hypot(pts[0][0] - lx, pts[0][1] - ly) : Infinity;
    for (let i = 1; i < pts.length; i++) {
      const e = distToSeg(lx, ly, pts[i - 1], pts[i]);
      if (e < d) d = e;
    }
    if (d - r < best) best = d - r;
  }
  return best;
}

/** Is the layer-local point on a glue stroke (within half its width + tolMm)? */
export function hitGlueStrokes(strokes: readonly GlueStroke[], lx: number, ly: number, pxPerMm: number, tolMm = 1): boolean {
  return glueStrokeDistance(strokes, lx, ly, pxPerMm) <= tolMm * pxPerMm;
}

/**
 * Closed outline (layer-local px) around a stroke centre line at half width `hw`: both offset
 * sides joined by round caps. A single point gives a circle. (Sharp turns may self-overlap; it is
 * meant for selection overlays, not for geometry.)
 */
export function strokeOutline(points: readonly Vec2[], hw: number, capSegments = 8): Vec2[] {
  const pts = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  if (!pts.length) return [];
  if (pts.length === 1) {
    const out: Vec2[] = [];
    const n = capSegments * 2;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      out.push([pts[0][0] + Math.cos(a) * hw, pts[0][1] + Math.sin(a) * hw]);
    }
    return out;
  }
  const n = pts.length;
  const normals: Vec2[] = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  const left: Vec2[] = pts.map((p, i) => [p[0] + normals[i][0] * hw, p[1] + normals[i][1] * hw]);
  const right: Vec2[] = pts.map((p, i) => [p[0] - normals[i][0] * hw, p[1] - normals[i][1] * hw]);
  const cap = (c: Vec2, nrm: Vec2): Vec2[] => {
    const out: Vec2[] = [];
    const a0 = Math.atan2(nrm[1], nrm[0]);
    for (let k = 1; k < capSegments; k++) {
      const a = a0 - Math.PI * (k / capSegments);
      out.push([c[0] + Math.cos(a) * hw, c[1] + Math.sin(a) * hw]);
    }
    return out;
  };
  return [...left, ...cap(pts[n - 1], normals[n - 1]), ...right.reverse(), ...cap(pts[0], [-normals[0][0], -normals[0][1]])];
}
