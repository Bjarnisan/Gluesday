/**
 * The app's glue maps (glue/glueMap.ts, strokes.ts, overlay.ts) as smooth height fields in millimetres, the input of glueMesh.ts, and
 * the hot-glue strings as centre lines. Heights are the app's own (GLUE_HEIGHT_MM); nothing is invented here.
 *
 * The maps are 8 bit: a step of the hot-glue height is 0.01 mm, which a glossy surface shows as ripples. The fields are therefore means
 * over several texels, smoothed a little: what surface tension does to the real thing.
 */
import type { BuiltPiece } from '../../build/types';
import type { FineStamp, GlueField as PaintField } from '../../glue/field';
import { glueHeightMm } from '../../glue/glueMap';
import { hotStrings } from '../../glue/hotGlue';
import { hotDecodeD } from '../../glue/hotGlueCodec';
import { hotStringPaths, type HotStringPath } from '../../glue/hotStringMap';
import { buildOverlayMap } from '../../glue/overlay';
import { buildHotLayerMap, buildStrokeMap } from '../../glue/strokes';
import type { GlueLayer, GlueStroke, GlueTypeId } from '../../model/types';
import { Rng, hashSeed } from '../../util/random';

/** Node (i, j) sits at layer unit (x0 + i step, y0 + j step). */
export interface HeightField {
  w: number;
  h: number;
  x0: number;
  y0: number;
  step: number;
  /** Signed distance (mm, about) to the outline of the glue, + inside. */
  d: Float32Array;
  /** Height mm; below zero outside, falling away, so that a slope across the outline is the slope of the edge. */
  z: Float32Array;
  /** White haze (PVA) or density of flakes (glitter glue), 0..1. */
  extra: Float32Array;
}

/** Wanted distance of the nodes, mm. */
const NODE_MM = 0.22;
/** How fast the height field falls outside the outline (tangent of the contact angle there). */
const EDGE_SLOPE = 1.1;
/** Below this height (mm) glue is a film, not a body. */
export const BODY_MM = 0.08;
/** Thickness (mm) of a full film (gluePass.ts GLUE_FILM_MM: 0.05 for the two gels). */
const FILM_MM = 0.05;

export interface RawMap {
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** Layer units per texel, and the corner of the first texel. */
  cell: number;
  x0: number;
  y0: number;
}

/** 1-2-1 both ways, `n` times. */
function smooth(a: Float32Array, w: number, h: number, n: number): void {
  const t = new Float32Array(a.length);
  for (let p = 0; p < n; p++) {
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) t[k] = 0.25 * (a[i ? k - 1 : k] + a[i < w - 1 ? k + 1 : k]) + 0.5 * a[k];
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) a[k] = 0.25 * (t[j ? k - w : k] + t[j < h - 1 ? k + w : k]) + 0.5 * t[k];
  }
}

/** Means of f x f texels of one channel, 0..1. */
function shrink(m: RawMap, ch: number, f: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let s = 0, n = 0;
      for (let y = j * f; y < Math.min(m.h, (j + 1) * f); y++) for (let x = i * f, k = 4 * (y * m.w + x) + ch; x < Math.min(m.w, (i + 1) * f); x++, k += 4, n++) s += m.data[k];
      out[j * w + i] = n ? s / (255 * n) : 0;
    }
  return out;
}

/** `mm`: millimetres per layer unit. null when there is no glue with a height in the map. */
export function heightField(m: RawMap, type: GlueTypeId, mm: number): HeightField | null {
  const f = Math.max(1, Math.round(NODE_MM / (m.cell * mm)));
  const w = Math.ceil(m.w / f), h = Math.ceil(m.h / f);
  const step = m.cell * f, stepMm = step * mm;
  const top = glueHeightMm(type);
  const g = shrink(m, 1, f, w, h), z = shrink(m, 2, f, w, h);
  const extra = type === 'hot-glue' ? new Float32Array(w * h) : shrink(m, 3, f, w, h);
  const d = new Float32Array(w * h);
  let any = false;
  if (type === 'hot-glue') {
    // (a texel the painters never touched is 0 = the far end of the code)
    for (let k = 0; k < d.length; k++) d[k] = hotDecodeD(g[k]);
    smooth(d, w, h, 1);
  } else {
    // where the glue is thicker than a smear or a fingerprint (dry, those are nothing to see); a blurred mask has a smooth outline,
    // whatever the cells of the map were
    for (let k = 0; k < d.length; k++) d[k] = Math.min(1, Math.max(0, (z[k] * top + FILM_MM * g[k] - 0.035) / 0.03));
    const n = Math.max(1, Math.round(2 * (0.2 / stepMm) ** 2));
    smooth(d, w, h, n);
    // a step blurred by sigma has the slope 1 / (sigma sqrt(2 pi)); n passes: sigma = sqrt(n / 2) nodes
    const k0 = stepMm * Math.sqrt(n / 2) * 2.5;
    for (let k = 0; k < d.length; k++) d[k] = (d[k] - 0.5) * k0;
  }
  // how high the glue is near a point: the edge of a smear is not steep
  const high = new Float32Array(w * h), here = new Float32Array(w * h);
  for (let k = 0; k < z.length; k++) {
    z[k] = z[k] * top + (type === 'hot-glue' ? 0 : FILM_MM * g[k]);
    if (d[k] <= 0) continue;
    if (z[k] > BODY_MM) any = true;
    high[k] = z[k];
    here[k] = 1;
  }
  smooth(high, w, h, 6);
  smooth(here, w, h, 6);
  for (let k = 0; k < z.length; k++) if (d[k] <= 0) z[k] += EDGE_SLOPE * d[k] * Math.min(1, high[k] / (here[k] + 1e-3) / 0.25);
  if (!any) return null;
  smooth(z, w, h, 2);
  return { w, h, x0: m.x0 + 0.5 * step, y0: m.y0 + 0.5 * step, step, d, z, extra };
}

/** One channel of a field at a layer point: bilinear; `beyond` outside the map. */
export function fieldAt(f: HeightField, a: Float32Array, x: number, y: number, beyond: number): number {
  const u = (x - f.x0) / f.step, v = (y - f.y0) / f.step;
  if (u < 0 || v < 0 || u >= f.w - 1 || v >= f.h - 1) return beyond;
  const i = Math.floor(u), j = Math.floor(v), k = j * f.w + i;
  const s = u - i, t = v - j;
  return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + f.w] * (1 - s) + a[k + f.w + 1] * s) * t;
}

/** The glue under a piece's edge ('under') or over it ('over'), in texels of the piece. */
export function pieceField(piece: BuiltPiece, what: 'under' | 'over', pxPerMm: number): HeightField | null {
  const type = piece.look.glue.type;
  if (what === 'under') return piece.glue ? heightField({ data: piece.glue, w: piece.width, h: piece.height, cell: 1, x0: 0, y0: 0 }, type, 1 / pxPerMm) : null;
  const o = buildOverlayMap(piece, pxPerMm);
  return o ? heightField({ ...o, x0: 0, y0: 0 }, type, 1 / pxPerMm) : null;
}

/** Fields of single strokes: one more line does not make the others again. */
const strokeFields = new WeakMap<GlueStroke, { key: string; field: HeightField | null }>();

/** The strokes of a glue layer: hot glue melts into one body, the gels keep one each (as gluePass.ts draws them). */
export function layerFields(layer: GlueLayer, pxPerMm: number): HeightField[] {
  if (layer.glue === 'hot-glue') {
    const m = buildHotLayerMap(layer.strokes, pxPerMm, layer.seed);
    const f = m && heightField(m, layer.glue, 1 / pxPerMm);
    return f ? [f] : [];
  }
  return layer.strokes.flatMap((s, i) => {
    const seed = hashSeed(layer.seed, i), key = `${layer.glue}|${pxPerMm}|${seed}`;
    let hit = strokeFields.get(s);
    if (hit?.key !== key) {
      // (mess changes only the glue stick, cement and spray strokes)
      const m = buildStrokeMap(layer.glue, s, pxPerMm, seed);
      hit = { key, field: m && heightField(m, layer.glue, 1 / pxPerMm) };
      strokeFields.set(s, hit);
    }
    return hit.field ? [hit.field] : [];
  });
}

const inUnits = (p: HotStringPath[], k: number, x0: number, y0: number): HotStringPath[] =>
  p.map((s) => ({ widthMm: s.widthMm, pts: s.pts.map(([x, y]) => [(x + x0) * k, (y + y0) * k] as [number, number]) }));

/** The threads of a piece's hot glue, in texels of the piece (hotStringMap.ts buildStringMap paints the same). */
export function pieceStrings(piece: BuiltPiece, pxPerMm: number): HotStringPath[] {
  const rings = piece.rings.map((r) => r.map(([x, y]) => [(x - piece.x) / pxPerMm, (y - piece.y) / pxPerMm] as [number, number]));
  let area2 = 0;
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
  const { skill } = piece.look.cut; // a LADDER value, passed on
  return inUnits(hotStringPaths({ seed: piece.seed, skill, mess: piece.look.glue.mess, rings, areaMm2: Math.abs(area2) / 2 }), pxPerMm, 0, 0);
}

/** The hairs trailing from the ends of drawn hot glue: strokes.ts buildHotLayerMap draws them from the same numbers. */
export function layerStrings(strokes: readonly GlueStroke[], pxPerMm: number, layerSeed: number): HotStringPath[] {
  const items = strokes.filter((s) => s.points.length);
  if (!items.length) return [];
  const mm = items.map((s) => {
    const p = s.points.map(([x, y]) => [x / pxPerMm, y / pxPerMm] as [number, number]);
    return p.length === 1 ? [p[0], [p[0][0] + 0.01, p[0][1]] as [number, number]] : p;
  });
  const margin = Math.max(...items.map((s) => Math.max(0.3, s.widthMm / 2))) + 20;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of mm)
    for (const [x, y] of p) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  x0 -= margin; y0 -= margin; x1 += margin; y1 += margin;
  const stamps: FineStamp[] = [];
  // (all that hotStrings reads of a field is its size)
  const room = { widthMm: Math.ceil((x1 - x0) * pxPerMm) / pxPerMm, heightMm: Math.ceil((y1 - y0) * pxPerMm) / pxPerMm, stamps } as unknown as PaintField;
  mm.forEach((p, i) => {
    const rng = new Rng(hashSeed(hashSeed(layerSeed, i), 'glue-stroke', 'hot-glue'));
    rng.int(0, 1 << 30);
    const n = rng.int(0, 2);
    const [ex, ey] = p[p.length - 1];
    const starts: [number, number, number][] = [];
    for (let k = 0; k < n; k++) starts.push([ex - x0, ey - y0, rng.range(0, Math.PI * 2)]);
    hotStrings(room, rng, { count: n, starts, lenScale: 0.6, margin: 1 });
  });
  return inUnits(stamps.flatMap((s) => (s.kind === 'hotstring' ? [{ pts: s.pts, widthMm: s.widthMm }] : [])), pxPerMm, x0, y0);
}
