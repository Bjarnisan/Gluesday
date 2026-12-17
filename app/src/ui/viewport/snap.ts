/**
 * Snapping while dragging pieces: card edges, 5 mm margins, the card's centre lines and the
 * edges / centres of the other pieces. Pure functions (unit-tested); the viewport collects the
 * targets once per drag and the overlay draws the returned guides. OWNER: UI agent.
 */

export interface SnapBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type SnapKind = 'edge' | 'margin' | 'centre' | 'piece-edge' | 'piece-centre';

export interface SnapTarget {
  axis: 'x' | 'y';
  /** Canvas px of the line. */
  at: number;
  kind: SnapKind;
  /** Extent along the other axis (for drawing the guide); card lines span the card. */
  span: [number, number];
}

export interface SnapGuide {
  axis: 'x' | 'y';
  at: number;
  /** Extent of the guide along the other axis (canvas px). */
  from: number;
  to: number;
  kind: SnapKind;
  label?: string;
  /** Points on the line that line up (moved piece first, then the pieces it lines up with). */
  marks: number[];
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

/** Lines of the card itself: edges, `marginPx` margins and centre lines. */
export function cardTargets(W: number, H: number, marginPx: number): SnapTarget[] {
  const out: SnapTarget[] = [];
  const xs: [number, SnapKind][] = [[0, 'edge'], [marginPx, 'margin'], [W / 2, 'centre'], [W - marginPx, 'margin'], [W, 'edge']];
  const ys: [number, SnapKind][] = [[0, 'edge'], [marginPx, 'margin'], [H / 2, 'centre'], [H - marginPx, 'margin'], [H, 'edge']];
  for (const [at, kind] of xs) out.push({ axis: 'x', at, kind, span: [0, H] });
  for (const [at, kind] of ys) out.push({ axis: 'y', at, kind, span: [0, W] });
  return out;
}

/** Edges and centres of other pieces (their axis-aligned boxes). */
export function pieceTargets(boxes: SnapBox[]): SnapTarget[] {
  const out: SnapTarget[] = [];
  for (const b of boxes) {
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    out.push({ axis: 'x', at: b.x0, kind: 'piece-edge', span: [b.y0, b.y1] });
    out.push({ axis: 'x', at: cx, kind: 'piece-centre', span: [b.y0, b.y1] });
    out.push({ axis: 'x', at: b.x1, kind: 'piece-edge', span: [b.y0, b.y1] });
    out.push({ axis: 'y', at: b.y0, kind: 'piece-edge', span: [b.x0, b.x1] });
    out.push({ axis: 'y', at: cy, kind: 'piece-centre', span: [b.x0, b.x1] });
    out.push({ axis: 'y', at: b.y1, kind: 'piece-edge', span: [b.x0, b.x1] });
  }
  return out;
}

/** Card lines win ties against piece lines (they are what people align to most). */
const PRIORITY: Record<SnapKind, number> = { centre: 0, margin: 1, edge: 2, 'piece-centre': 3, 'piece-edge': 4 };
/** Card lines also pull a little harder: they count as this fraction of their real distance. */
const CARD_PULL = 0.7;
const isCard = (k: SnapKind) => k === 'centre' || k === 'margin' || k === 'edge';

const LABEL: Partial<Record<SnapKind, string>> = { centre: 'centre', margin: 'margin', edge: 'edge' };

function bestSnap(axis: 'x' | 'y', lo: number, hi: number, d: number, targets: SnapTarget[], tol: number): { delta: number; t: SnapTarget } | null {
  const feats = [lo + d, (lo + hi) / 2 + d, hi + d];
  let best: { t: SnapTarget; dist: number; delta: number } | null = null;
  for (const t of targets) {
    if (t.axis !== axis) continue;
    for (const f of feats) {
      const delta = t.at - f;
      if (Math.abs(delta) > tol) continue;
      const dist = Math.abs(delta) * (isCard(t.kind) ? CARD_PULL : 1);
      if (!best || dist < best.dist - 1e-6 || (Math.abs(dist - best.dist) <= 1e-6 && PRIORITY[t.kind] < PRIORITY[best.t.kind])) best = { t, dist, delta };
    }
  }
  return best;
}

function guideFor(axis: 'x' | 'y', t: SnapTarget, moved: SnapBox, targets: SnapTarget[]): SnapGuide {
  const oLo = axis === 'x' ? moved.y0 : moved.x0;
  const oHi = axis === 'x' ? moved.y1 : moved.x1;
  let from = oLo;
  let to = oHi;
  const marks: number[] = [(oLo + oHi) / 2];
  // every target on the same line joins the guide (several pieces lined up, or the card line)
  for (const o of targets) {
    if (o.axis !== axis || Math.abs(o.at - t.at) > 0.5) continue;
    from = Math.min(from, o.span[0]);
    to = Math.max(to, o.span[1]);
    if (o.kind === 'piece-edge' || o.kind === 'piece-centre') marks.push((o.span[0] + o.span[1]) / 2);
  }
  return { axis, at: t.at, from, to, kind: t.kind, label: LABEL[t.kind], marks };
}

/**
 * Snaps a box moved by (dx, dy) to the nearest target line within `tol` canvas px, independently
 * per axis (any of the box's two edges or its centre can snap). `lock` keeps an axis exactly as
 * given (Shift-constrained drags).
 */
export function snapMove(box: SnapBox, dx: number, dy: number, targets: SnapTarget[], tol: number, lock: { x?: boolean; y?: boolean } = {}): SnapResult {
  const bx = lock.x ? null : bestSnap('x', box.x0, box.x1, dx, targets, tol);
  const by = lock.y ? null : bestSnap('y', box.y0, box.y1, dy, targets, tol);
  const ndx = dx + (bx?.delta ?? 0);
  const ndy = dy + (by?.delta ?? 0);
  const moved: SnapBox = { x0: box.x0 + ndx, y0: box.y0 + ndy, x1: box.x1 + ndx, y1: box.y1 + ndy };
  const guides: SnapGuide[] = [];
  if (bx) guides.push(guideFor('x', bx.t, moved, targets));
  if (by) guides.push(guideFor('y', by.t, moved, targets));
  return { dx: ndx, dy: ndy, guides };
}
