/**
 * Viewport geometry: layer frames (oriented boxes) in canvas px, hit testing that also covers
 * glue-brush layers, outlines for tape / glue layers, polyline simplification.
 * OWNER: panels/viewport agent.
 */
import { engine, layerMatrix } from '../../engine/Engine';
import { creaseEdge } from '../../crumple/edge';
import { tapeLocalBox } from '../../engine/layerGeometry';
import { tapeOutline, tapePose } from '../../glue/tapePose';
import { isPieceLayer } from '../../build/builder';
import { craftLocalBox, craftSelectionRings } from '../../craftbox/model';
import { mat3Apply, mat3Invert, type Mat3 } from '../../render/glkit';
import type { BuiltLayer } from '../../build/types';
import { groupIndex } from '../../model/groups';
import type { GlueLayer, GlueStroke, ID, Layer, Project, TapeLayer, Vec2 } from '../../model/types';
import { pxPerMm } from '../../model/units';

export interface Frame {
  id: ID;
  /** World (canvas px) corners of the oriented box: TL, TR, BR, BL in layer orientation. */
  corners: Vec2[];
  /** World centre of the box. */
  center: Vec2;
  /** Transform origin (rotation / scale pivot) in world px. */
  origin: Vec2;
  rotation: number;
  canRotate: boolean;
  canScale: boolean;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const apply = (m: Mat3, p: Vec2): Vec2 => mat3Apply(m, p[0], p[1]);

function tapeLocal(p: Project, l: TapeLayer): { box: Box; m: Mat3 } {
  // layerMatrix already applies transform.scale: the local box is the tape's unscaled size,
  // the same as Engine.hitTest/layerBounds and the renderer (engine/layerGeometry.ts)
  return { box: tapeLocalBox(l, pxPerMm(p.canvas.dpi)), m: layerMatrix(l, null) };
}

function glueLocal(p: Project, l: GlueLayer): { box: Box; m: Mat3 } | null {
  const k = pxPerMm(p.canvas.dpi);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of l.strokes) {
    const r = (s.widthMm * k) / 2;
    for (const [x, y] of s.points) {
      x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r);
      x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
    }
  }
  if (!isFinite(x0)) return null;
  return { box: { x0, y0, x1, y1 }, m: layerMatrix(l, null) };
}

/** Local box of a build (computed once per build: big photo outlines have thousands of points). */
const builtBoxCache = new WeakMap<BuiltLayer, Box | null>();
function builtBox(built: BuiltLayer): Box | null {
  if (builtBoxCache.has(built)) return builtBoxCache.get(built)!;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pc of built.pieces) {
    if (pc.rings.length) {
      for (const r of pc.rings)
        for (const [x, y] of r) {
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
          if (x > x1) x1 = x;
          if (y > y1) y1 = y;
        }
    } else {
      x0 = Math.min(x0, pc.x + pc.pad); y0 = Math.min(y0, pc.y + pc.pad);
      x1 = Math.max(x1, pc.x + pc.width - pc.pad); y1 = Math.max(y1, pc.y + pc.height - pc.pad);
    }
  }
  const box = isFinite(x0) ? { x0, y0, x1, y1 } : null;
  builtBoxCache.set(built, box);
  return box;
}

/** Layer-local box + local->world matrix, or null if the layer has nothing to show yet. */
export function layerLocal(p: Project, l: Layer): { box: Box; m: Mat3 } | null {
  if (l.kind === 'tape') return tapeLocal(p, l);
  if (l.kind === 'glue') return glueLocal(p, l);
  if (l.kind === 'glitter') return null; // no handles, outline or box: picked from the Layers panel only
  if (l.kind === 'craft') return { box: craftLocalBox(p, l, pxPerMm(p.canvas.dpi)), m: layerMatrix(l, null) };
  const built = engine.builder.latest(l.id);
  if (!built) {
    const is = engine.planned?.(p, l) ?? null;
    return is && { box: cornersBox(is.flat(2)), m: layerMatrix(l, null) };
  }
  if (!built.pieces.length) return null;
  const box = builtBox(built);
  if (!box) return null;
  return { box, m: layerMatrix(l, built) };
}

export function layerFrame(p: Project, l: Layer): Frame | null {
  const loc = layerLocal(p, l);
  if (!loc) return null;
  const { box, m } = loc;
  const corners: Vec2[] = [
    apply(m, [box.x0, box.y0]),
    apply(m, [box.x1, box.y0]),
    apply(m, [box.x1, box.y1]),
    apply(m, [box.x0, box.y1]),
  ];
  const center = apply(m, [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2]);
  const glue = l.kind === 'glue';
  return {
    id: l.id,
    corners,
    center,
    origin: glue ? center : [l.transform.x, l.transform.y],
    rotation: glue ? 0 : l.transform.rotation,
    canRotate: !glue,
    canScale: !glue,
  };
}

/**
 * Axis-aligned world box of what is visible of a layer (for snapping). Unrotated layers: the
 * frame's box. Rotated pieces: the box of their cut outlines turned into world space (the box of
 * the rotated frame would stick out past the paper by millimetres; long outlines are sampled).
 */
export function layerWorldBox(p: Project, l: Layer): Box | null {
  const f = layerFrame(p, l);
  if (!f) return null;
  const turned = Math.abs(Math.sin(l.transform.rotation * 2)) > 1e-3; // 90° steps keep the box exact
  if (!turned || !isPieceLayer(l)) return cornersBox(f.corners);
  const built = engine.builder.latest(l.id);
  if (!built) return cornersBox(f.corners);
  const m = layerMatrix(l, built);
  const pts: Vec2[] = [];
  for (const pc of built.pieces) {
    if (!pc.rings.length) {
      const a = pc.pad;
      pts.push(apply(m, [pc.x + a, pc.y + a]), apply(m, [pc.x + pc.width - a, pc.y + a]), apply(m, [pc.x + pc.width - a, pc.y + pc.height - a]), apply(m, [pc.x + a, pc.y + pc.height - a]));
      continue;
    }
    for (const r of pc.rings) {
      const step = Math.max(1, Math.floor(r.length / 600));
      for (let i = 0; i < r.length; i += step) pts.push(apply(m, r[i] as Vec2));
    }
  }
  return pts.length ? cornersBox(pts) : cornersBox(f.corners);
}

export function cornersBox(pts: Vec2[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

export function pointInPoly(poly: Vec2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToSeg(px: number, py: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = a[0] + t * dx - px, qy = a[1] + t * dy - py;
  return Math.sqrt(qx * qx + qy * qy);
}

/** Is the world point on one of the glue layer's painted strokes? */
export function hitGlue(p: Project, l: GlueLayer, x: number, y: number, tolPx = 0): boolean {
  const inv = mat3Invert(layerMatrix(l, null));
  const [lx, ly] = mat3Apply(inv, x, y);
  const k = pxPerMm(p.canvas.dpi);
  for (const s of l.strokes) {
    const r = (s.widthMm * k) / 2 + tolPx;
    const pts = s.points;
    if (pts.length === 1 && Math.hypot(pts[0][0] - lx, pts[0][1] - ly) <= r) return true;
    for (let i = 1; i < pts.length; i++) if (distToSeg(lx, ly, pts[i - 1], pts[i]) <= r) return true;
  }
  return false;
}

/** Top-most visible (and unlocked unless includeLocked) layer at the canvas point, including glue layers. */
export function hitTestAll(p: Project, x: number, y: number, opts: { includeLocked?: boolean; tolPx?: number } = {}): ID | null {
  const hit = engine.hitTest(x, y, { includeLocked: opts.includeLocked });
  const hitIdx = hit ? p.layers.findIndex((l) => l.id === hit) : -1;
  // (a glue smear in a hidden group is not there, one in a locked group is locked: the engine's hit test reads the same index)
  const gi = groupIndex(p);
  for (let i = p.layers.length - 1; i > hitIdx; i--) {
    const l = p.layers[i];
    if (l.kind !== 'glue' || !gi.visible(l) || (gi.locked(l) && !opts.includeLocked)) continue;
    if (hitGlue(p, l, x, y, opts.tolPx ?? 0)) return l.id;
  }
  return hit;
}

export interface LocalOutline {
  /** SVG path data in layer-local coordinates. */
  d: string;
  /** Layer-local -> canvas px. */
  m: Mat3;
  /** Glue strokes are open centre lines. */
  open: boolean;
  /** The local rings / polylines (for picking spots on the outline). */
  rings: Vec2[][];
}

const outlineCache = new WeakMap<object, { d: string; rings: Vec2[][] }>();

function cachedOutline(key: object, make: () => Vec2[][], closed: boolean): { d: string; rings: Vec2[][] } {
  let c = outlineCache.get(key);
  if (!c) {
    const rings = make();
    c = { d: ringsToPath(rings, closed), rings };
    outlineCache.set(key, c);
  }
  return c;
}

/**
 * Outline of a layer in its own coordinates + the matrix to place it. The path string is built
 * once per build (or per glue-stroke list), so overlays only have to change an SVG transform
 * while a piece is dragged / the view zooms.
 */
export function layerOutlineLocal(p: Project, l: Layer): LocalOutline | null {
  if (isPieceLayer(l)) {
    const built = engine.builder.latest(l.id);
    if (!built) {
      // (just laid down: the line it is going to be cut along)
      const is = engine.planned?.(p, l) ?? null;
      return is && { ...cachedOutline(is, () => is.flat(), true), m: layerMatrix(l, null), open: false };
    }
    if (!built.pieces.length) return null;
    // (a drawing is framed, not traced: the outline of a scribble is only clutter)
    const framed = l.kind === 'text' && !!l.written?.strokes;
    const c = cachedOutline(built, () => {
      const b = framed ? builtBox(built) : null;
      if (framed) return b ? [[[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] as Vec2[]] : [];
      return built.pieces.flatMap((pc) => pc.rings as Vec2[][]);
    }, true);
    if (!c.rings.length) return null;
    return { ...c, m: layerMatrix(l, built), open: false };
  }
  if (l.kind === 'tape') {
    const { m } = tapeLocal(p, l);
    // (the strip as it lies: turned and pinched by the hand, not the plain length x width box)
    const k = pxPerMm(p.canvas.dpi);
    const ring: Vec2[] = tapeOutline(tapePose(l), l.lengthMm, l.widthMm).map(([x, y]): Vec2 => [x * k, y * k]);
    return { d: ringsToPath([ring], true), rings: [ring], m, open: false };
  }
  if (l.kind === 'craft') {
    const rings = craftSelectionRings(p, l, pxPerMm(p.canvas.dpi));
    return { d: ringsToPath(rings, true), rings, m: layerMatrix(l, null), open: false };
  }
  if (l.kind === 'glue') {
    if (!l.strokes.length) return null;
    const strokes: GlueStroke[] = l.strokes;
    const c = cachedOutline(strokes, () => strokes.map((s) => s.points), false);
    return { ...c, m: layerMatrix(l, null), open: true };
  }
  return null;
}

const bentCache = new WeakMap<Vec2[][], { key: string; out: LocalOutline }>();
/** Near the edge of a crumpled card a piece lies where the paper has gone to: its outline follows. Any other outline as it is. */
export function followEdge(p: Project, o: LocalOutline): LocalOutline {
  const edge = p.crease ? creaseEdge(p) : null;
  if (!edge) return o;
  const key = `${edge.key}|${p.canvas.dpi}|${Array.from(o.m).join()}`;
  const had = bentCache.get(o.rings);
  if (had?.key === key) return had.out;
  const k = pxPerMm(p.canvas.dpi);
  const rings = o.rings.map((r) => r.map((q): Vec2 => {
    const [x, y] = apply(o.m, q);
    const [dx, dy] = edge.shift(x / k, y / k);
    return [x + dx * k, y + dy * k];
  }));
  const out: LocalOutline = { d: ringsToPath(rings, !o.open), rings, m: Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1), open: o.open };
  bentCache.set(o.rings, { key, out });
  return out;
}

/** SVG `matrix(...)` for local -> screen (view zoom + pan applied after the layer matrix). */
export function svgMatrix(m: Mat3, zoom: number, panX: number, panY: number): string {
  const f = (v: number) => (Math.abs(v) < 1e-9 ? '0' : v.toPrecision(7));
  return `matrix(${f(m[0] * zoom)} ${f(m[1] * zoom)} ${f(m[3] * zoom)} ${f(m[4] * zoom)} ${f(m[6] * zoom + panX)} ${f(m[7] * zoom + panY)})`;
}

/** World outline rings of a layer (cut outlines for pieces, rectangles for tape, centre lines for glue). */
export function layerOutlines(p: Project, l: Layer): { rings: Vec2[][]; open?: boolean } {
  if (isPieceLayer(l) || l.kind === 'craft') return { rings: engine.outlines(l.id) as Vec2[][] };
  if (l.kind === 'tape') return { rings: engine.outlines(l.id) as Vec2[][] };
  if (l.kind === 'glue') {
    const m = layerMatrix(l, null);
    return { rings: l.strokes.map((s) => s.points.map((q) => apply(m, q))), open: true };
  }
  return { rings: [] };
}

/** Ramer-Douglas-Peucker simplification of a polyline. */
export function simplify(points: Vec2[], tol: number): Vec2[] {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1, bestD = tol;
    for (let i = a + 1; i < b; i++) {
      const d = distToSeg(points[i][0], points[i][1], points[a], points[b]);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Simplify a closed loop (RDP on the open path, anchored at the point farthest from the start). */
export function simplifyClosed(points: Vec2[], tol: number): Vec2[] {
  if (points.length < 4) return points.slice();
  let far = 0, fd = -1;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  const a = simplify(points.slice(0, far + 1), tol);
  const b = simplify([...points.slice(far), points[0]], tol);
  return [...a, ...b.slice(1, -1)];
}

export function polygonArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a / 2);
}

export function ringsToPath(rings: Vec2[][], closed = true, toScreen?: (p: Vec2) => Vec2): string {
  let d = '';
  for (const r of rings) {
    if (!r.length) continue;
    for (let i = 0; i < r.length; i++) {
      const [x, y] = toScreen ? toScreen(r[i]) : r[i];
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    if (closed) d += 'Z';
  }
  return d;
}

export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;

/** Wraps an angle in radians to (-PI, PI]. */
export function wrapAngle(a: number): number {
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}
