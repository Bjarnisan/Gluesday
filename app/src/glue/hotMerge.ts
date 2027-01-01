/**
 * Hot glue on separate glue layers melts into one mass where the beads touch (GLU-149).
 *
 * Hot glue is one liquid, and a layer's beads are already one map (strokes.buildHotLayerMap). This finds which OTHER
 * layers' beads belong in that map: hot-glue smears that follow one another in the draw order, with NOTHING else visible
 * between them (a paper piece, tape or glitter lying between two smears keeps them apart, wherever it lies), at the same
 * opacity, and connected by beads that touch (directly or through a third smear). The topmost of them draws the one map
 * with every bead in its own local frame; the others draw nothing. Smears that touch nothing are left exactly as they were.
 *
 * Pure (no DOM, no GL).
 */
import { layerScaleXY } from '../engine/layerGeometry';
import { groupIndex } from '../model/groups';
import type { GlueLayer, Project } from '../model/types';
import { mat3Apply, mat3Invert, mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type Mat3 } from '../render/glkit';
import type { HotStroke } from './strokes';

/** Two beads closer than this (mm, edge to edge) melt together: their outlines and the fillet between them reach about that far. */
const TOUCH_MM = 1.5;

export interface HotCluster {
  /** Every bead of the cluster, bottom layer first, in the drawing layer's local px; each keeps its own seed, index and hand. */
  strokes: HotStroke[];
  /** Layer ids, bottom first (the last one draws). */
  ids: string[];
}

type Seg = [number, number, number, number];
interface Bead {
  segs: Seg[];
  r: number;
  box: [number, number, number, number];
}

const matrixOf = (l: GlueLayer): Mat3 => {
  const t = l.transform;
  const [kx, ky] = layerScaleXY(t, 1);
  return mat3Mul(mat3Mul(mat3Translate(t.x, t.y), mat3Rotate(t.rotation)), mat3Scale(t.flipX ? -kx : kx, ky));
};
const widthScale = (l: GlueLayer): number => {
  const [kx, ky] = layerScaleXY(l.transform, 1);
  return Math.sqrt(Math.abs(kx * ky)) || 1;
};

/** The beads of a layer in canvas px (r = half width in px). */
function beadsOf(l: GlueLayer, pxPerMm: number): Bead[] {
  const m = matrixOf(l);
  const k = widthScale(l);
  return l.strokes
    .filter((s) => s.points.length)
    .map((s) => {
      const pts = s.points.map(([x, y]) => mat3Apply(m, x, y));
      const segs: Seg[] = [];
      for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
      if (!segs.length) segs.push([pts[0][0], pts[0][1], pts[0][0], pts[0][1]]);
      const r = (s.widthMm / 2) * k * pxPerMm;
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return { segs, r, box: [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r] };
    });
}

function pointSeg(px: number, py: number, [ax, ay, bx, by]: Seg): number {
  const vx = bx - ax, vy = by - ay;
  const L2 = vx * vx + vy * vy;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / L2)) : 0;
  return Math.hypot(px - ax - vx * t, py - ay - vy * t);
}

function segSeg(a: Seg, b: Seg): number {
  const side = (s: Seg, x: number, y: number) => Math.sign((s[2] - s[0]) * (y - s[1]) - (s[3] - s[1]) * (x - s[0]));
  if (side(a, b[0], b[1]) * side(a, b[2], b[3]) < 0 && side(b, a[0], a[1]) * side(b, a[2], a[3]) < 0) return 0;
  return Math.min(pointSeg(a[0], a[1], b), pointSeg(a[2], a[3], b), pointSeg(b[0], b[1], a), pointSeg(b[2], b[3], a));
}

function beadsTouch(a: Bead[], b: Bead[], slack: number): boolean {
  for (const p of a)
    for (const q of b) {
      if (p.box[0] > q.box[2] + slack || q.box[0] > p.box[2] + slack || p.box[1] > q.box[3] + slack || q.box[1] > p.box[3] + slack) continue;
      const reach = p.r + q.r + slack;
      for (const s of p.segs) for (const t of q.segs) if (segSeg(s, t) <= reach) return true;
    }
  return false;
}

/**
 * The cluster the hot-glue layer `id` draws: null = it draws nothing (a layer above draws its beads). A layer that touches
 * no other one is a cluster of its own.
 *
 * @param skillOf the ladder value of the hand that laid a layer.
 */
export function hotCluster(project: Project, id: string, pxPerMm: number, skillOf: (l: GlueLayer) => number): HotCluster | null {
  const gi = groupIndex(project);
  const visible = project.layers.filter((l) => gi.visible(l));
  const at = visible.findIndex((l) => l.id === id);
  const self = visible[at] as GlueLayer | undefined;
  if (!self) return { strokes: [], ids: [] };
  const joins = (l: (typeof visible)[number] | undefined): l is GlueLayer => !!l && l.kind === 'glue' && l.glue === 'hot-glue' && l.opacity === self.opacity;
  let lo = at, hi = at;
  while (joins(visible[lo - 1])) lo--;
  while (joins(visible[hi + 1])) hi++;
  const run = visible.slice(lo, hi + 1) as GlueLayer[];

  // the connected set of `self` within the run
  const beads = run.map((l) => beadsOf(l, pxPerMm));
  const inSet = run.map((l) => l.id === id);
  const todo = [at - lo];
  while (todo.length) {
    const i = todo.pop()!;
    for (let j = 0; j < run.length; j++)
      if (!inSet[j] && beadsTouch(beads[i], beads[j], TOUCH_MM * pxPerMm)) {
        inSet[j] = true;
        todo.push(j);
      }
  }
  const members = run.filter((_, i) => inSet[i]);
  if (members[members.length - 1].id !== id) return null;

  const toSelf = mat3Invert(matrixOf(self));
  const strokes: HotStroke[] = [];
  for (const l of members) {
    const rel = l === self ? null : mat3Mul(toSelf, matrixOf(l));
    const k = l === self ? 1 : widthScale(l) / widthScale(self);
    const skill = skillOf(l);
    // (the index among the layer's non-empty strokes, as buildHotLayerMap counts them for one layer alone)
    l.strokes
      .filter((s) => s.points.length)
      .forEach((s, index) => {
        strokes.push({ points: rel ? s.points.map(([x, y]) => mat3Apply(rel, x, y)) : s.points, widthMm: s.widthMm * k, layerSeed: l.seed, index, skill, over: l.laid?.over === 1, meet: l.laid?.meet === 1, foot: l.laid?.foot === 1, shade: l.laid?.shade === 1, bridge: l.laid?.bridge === 1, ...(l.laid?.thread === 1 ? { thread: true } : {}) });
      });
  }
  return { strokes, ids: members.map((l) => l.id) };
}
