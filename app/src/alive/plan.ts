/**
 * What coming alive does to the card itself (pure): which pieces come loose, how far from their places they are stuck down
 * again, and the card with that change. The show (show.ts) only acts it out; this is the one thing that is kept.
 *
 * A piece comes loose by its real glue (LOOSENESS) and by the hand that stuck it (skill): a careless hand's pieces wander
 * far, a God-like hand's not at all. Held fast (never moved): locked, taped, hot glue, and on a For keeps card every glued piece.
 */
import { resolveLook } from '../model/look';
import { groupIndex } from '../model/groups';
import { capPeels, pieceFootprint } from '../model/peelMarks';
import { peelsOfEdit } from '../state/peel';
import { storedMode } from '../state/mode';
import type { GlueTypeId, ID, Layer, Project } from '../model/types';
import { hashSeed, mulberry32 } from '../util/random';

export const LOOSENESS: Record<GlueTypeId, number> = {
  none: 1,
  spray: 0.8,
  'glue-stick': 0.65,
  'rubber-cement': 0.6,
  pva: 0.55,
  'glitter-glue': 0.45,
  'foam-pads': 0.4,
  'hot-glue': 0, // it can only strain
  'tape-corners': 0, // it can only flap
};

export interface PieceInfo {
  layer: Layer;
  skill: number;
  glue: GlueTypeId;
  /** 0 = cannot leave its place .. 1 = lies there loose. */
  loose: number;
  taped: boolean;
}

export const isPiece = (l: Layer): boolean => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape';

/** Pieces a strip of tape lies on (by upright boxes of the pieces, along the strip's middle line). */
function tapedIds(p: Project): Set<ID> {
  const out = new Set<ID>();
  const mm = 25.4 / p.canvas.dpi;
  const gi = groupIndex(p);
  p.layers.forEach((t, i) => {
    if (t.kind !== 'tape' || !gi.visible(t)) return;
    const c = Math.cos(t.transform.rotation), s = Math.sin(t.transform.rotation);
    for (let f = -0.5; f <= 0.5; f += 0.05) {
      const x = t.transform.x * mm + c * f * t.lengthMm * t.transform.scale;
      const y = t.transform.y * mm + s * f * t.lengthMm * t.transform.scale;
      for (let j = i - 1; j >= 0; j--) {
        const l = p.layers[j];
        const fp = isPiece(l) ? pieceFootprint(l, p.canvas.dpi) : null;
        if (!fp) continue;
        const dx = x - fp.x, dy = y - fp.y, k = Math.cos(fp.rotation), m = Math.sin(fp.rotation);
        if (Math.abs(dx * k + dy * m) <= fp.w / 2 && Math.abs(dy * k - dx * m) <= fp.h / 2) out.add(l.id);
      }
    }
  });
  return out;
}

/** The pieces on the card that are on screen, bottom first. */
export function piecesOf(p: Project): PieceInfo[] {
  const gi = groupIndex(p);
  const taped = tapedIds(p);
  const keeps = storedMode(p) === 'keeps';
  return p.layers
    .filter((l) => isPiece(l) && gi.visible(l) && l.opacity > 0)
    .map((layer) => {
      const look = resolveLook(p, layer);
      const glue = look.glue.type;
      const t = taped.has(layer.id) || glue === 'tape-corners';
      const held = t || gi.locked(layer) || (keeps && glue !== 'none');
      return { layer, skill: look.cut.skill, glue, loose: held ? 0 : LOOSENESS[glue], taped: t };
    });
}

export interface Shift {
  /** Card mm and radians. */
  dx: number;
  dy: number;
  rot: number;
}

/** How far from its place a piece is stuck down again; null = exactly where it was. */
export function shiftOf(i: PieceInfo, seed: number): Shift | null {
  const clumsy = 1 - Math.min(1, Math.max(0, i.skill));
  if (i.loose <= 0 || clumsy <= 0.001) return null; // held, or God-like: no mistakes
  const r = mulberry32(hashSeed(seed, i.layer.id, 'alive'));
  const far = i.loose * (0.8 + 10 * Math.pow(clumsy, 1.6)) * (0.65 + 0.6 * r());
  const way = r() * Math.PI * 2;
  const rot = (r() < 0.5 ? -1 : 1) * i.loose * (0.035 + 0.32 * Math.pow(clumsy, 1.3)) * (0.6 + 0.8 * r());
  return { dx: far * Math.cos(way), dy: far * Math.sin(way), rot };
}

export interface Change {
  /** Layer id -> where it goes (only the pieces that move). */
  to: Map<ID, { x: number; y: number; rotation: number; shift: Shift }>;
}

export function planChange(p: Project, seed: number): Change {
  const to: Change['to'] = new Map();
  const px = p.canvas.dpi / 25.4;
  const { widthPx: W, heightPx: H } = p.canvas;
  const inset = 8 * px;
  // (a piece is never pushed over the edge of the card; one that already hangs over it stays as far out as it was)
  const keep = (v: number, was: number, size: number): number => Math.min(Math.max(v, Math.min(was, inset)), Math.max(was, size - inset));
  for (const i of piecesOf(p)) {
    const s = shiftOf(i, seed);
    if (!s) continue;
    const t = i.layer.transform;
    const x = keep(t.x + s.dx * px, t.x, W), y = keep(t.y + s.dy * px, t.y, H);
    to.set(i.layer.id, { x, y, rotation: t.rotation + s.rot, shift: { dx: (x - t.x) / px, dy: (y - t.y) / px, rot: s.rot } });
  }
  return { to };
}

/** Moves the pieces (inside one updateProject: the peel marks join it by themselves, state/peel.ts). */
export function applyChange(d: { layers: Layer[] }, c: Change): void {
  for (const l of d.layers) {
    const to = c.to.get(l.id);
    if (to) Object.assign(l.transform, { x: to.x, y: to.y, rotation: to.rotation });
  }
}

/** The card's peel marks as they will be after the change (for the bare card seen while the pieces are away). */
export function peelsAfter(p: Project, c: Change): Project['peels'] {
  const layers = p.layers.map((l) => {
    const to = c.to.get(l.id);
    return to ? ({ ...l, transform: { ...l.transform, x: to.x, y: to.y, rotation: to.rotation } } as Layer) : l;
  });
  const add = peelsOfEdit(p, { ...p, layers });
  return add.length ? capPeels([...(p.peels ?? []), ...add]) : p.peels;
}
