/**
 * Cord and wool under a piece of paper that was glued on top (CraftLayer.underV), in 3D paper and photos: the hand that pressed the paper down pressed the
 * strand flat as well. Its twisted fibres close up and it spreads: lower and broader there, and the paper lies over it as a soft ridge, not as over a wire.
 * It is stiff, so it comes up to its own height again over some mm at the paper's edge. Standard, where the paper is a picture over it, has nothing of this. Pure.
 */
import type { BuiltPiece } from '../build/types';
import type { CraftLayer } from '../model/types';
import type { RenderLayer } from '../render/contracts';
import { hashSeed } from '../util/random';
import type { YarnLine } from './sprites';

/** What is left of its height well under the paper, and how much broader it is there. By eye: soft wool gives more than hard twisted cord. */
export const PRESSED = { cord: { low: 0.55, wide: 1.25 }, wool: { low: 0.42, wide: 1.35 } } as const;
/** From so far outside the paper's edge to so far in under it, mm, it goes down: too stiff to do it in less, it starts well before the paper. */
const FROM_MM = -4, TO_MM = 2.5;
/** A hair that comes this near to the paper's edge is under it, mm. */
const COVERS_MM = 0.05;
/** Paper that stands this much higher is on pads: it presses on nothing, mm (three/scene3d/build.ts RAISED_MM). */
const ON_PADS_MM = 1;

/** How strongly the paper over it presses on a spot of the card, 0..1 (mm, y up). `key`: new when any of it changes. `pieces`: the paper that does lie over it. */
export interface PaperOver {
  key: string;
  at(X: number, Y: number): number;
  /** Does a spot lie under any of that paper: no hair of the strand stands up there. */
  covers(X: number, Y: number): boolean;
  pieces: BuiltPiece[];
}
/** Tightest bend (mm radius) 3D paper makes where it was pressed down over a strand, by its stiffness: it comes down to the card right beside it (three/scene3d/heightfield.ts bendRadiusMm for all else). */
export const bendOver = (stiffness: number): number => 3 * 8 ** Math.min(1, Math.max(0, stiffness));
/** In a photo, where paper gives way by its thickness (raytrace/shape/plate.ts): so many times harder it was rubbed down beside the strand. It comes down within some 5 mm of it; pressed as usual it spanned more than a centimetre. */
export const RUBBED = 25;
/** ... and so much is left of the bend such a sheet has of its own, as a whole (raytrace/shape/life.ts bend): rubbed down it cannot dome up over the strand. */
export const RUBBED_BEND = 0.4;
/** The plies of a photo stand higher in places than the relief the paper is laid on (craftbox/sprites.ts), those of wool, which swells and thins, by more than a third; under paper they are that much lower, from its very edge, or they came through it. */
export const SNUG = { cord: 0.18, wool: 0.42 } as const;
/** So far in under the paper a part of the strand has to be for it to lie over it, mm; looked at every so many px of its picture. */
const WELL_IN_MM = 1, EVERY_PX = 4;

/** (on foam, held by bits of tape or not glued at all it lies there loosely) */
const LOOSE: ReadonlySet<string> = new Set(['foam-pads', 'tape-corners', 'none']);
const isPaper = (rl: RenderLayer, p: BuiltPiece): boolean => !p.ink && !LOOSE.has(p.look.glue.type) && rl.elevationMm + p.elevationMm < ON_PADS_MM;

/** Signed distance to the piece's edge at a texel of it, px, + inside. */
function edgeAt(p: BuiltPiece, x: number, y: number): number {
  const w = p.width, fx = x - 0.5, fy = y - 0.5;
  if (fx < 0 || fy < 0 || fx > w - 1 || fy > p.height - 1) return -p.pad;
  const i = Math.min(w - 2, Math.floor(fx)), j = Math.min(p.height - 2, Math.floor(fy)), u = fx - i, v = fy - j, k = 4 * (j * w + i), r = 4 * w, d = p.fields;
  return (d[k] * (1 - u) + d[k + 4] * u) * (1 - v) + (d[k + r] * (1 - u) + d[k + r + 4] * u) * v;
}

/** The paper glued on over a strand, that layer of the list; null: none near it, or one that is as it was before. `pxMm`: canvas px to a mm. */
export function paperOver(layers: readonly RenderLayer[], strand: RenderLayer, pxMm: number): PaperOver | null {
  const l = strand.layer, n = layers.indexOf(strand);
  if (l.kind !== 'craft' || l.craft !== 'yarn' || l.underV !== 1 || l.burn || l.handle || n < 0) return null;
  const s = strand.built?.craft, box = s && boxOf(strand.layerMatrix, s.x0, s.y0, s.x0 + s.w, s.y0 + s.h);
  const over = layers.slice(n + 1).flatMap((rl) => ((rl.layer.opacity ?? 1) <= 0.001 || rl.layer.kind === 'craft' ? [] : (rl.built?.pieces ?? []).flatMap((p) => {
    if (!isPaper(rl, p)) return [];
    const [a, b, , c, d, , e, f] = rl.layerMatrix, det = a * d - b * c, room = -FROM_MM * pxMm, line = p.rings.flat(), xs = line.map((v) => v[0]), ys = line.map((v) => v[1]);
    if (!line.length) return [];
    // (by its outline: its picture has an empty rim of some mm, and a piece that far off would have the strand made again for nothing)
    const q = boxOf(rl.layerMatrix, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    if (!det || (box && (q[0] > box[2] + room || q[2] < box[0] - room || q[1] > box[3] + room || q[3] < box[1] - room))) return [];
    const mm = Math.sqrt(Math.abs(det)) / pxMm;
    return [{ piece: p, key: `${p.version}|${rl.layerMatrix.join()}`, in: (x: number, y: number): number => { const X = x - e, Y = y - f; return mm * edgeAt(p, (d * X - c * Y) / det - p.x, (a * Y - b * X) / det - p.y); } }];
  })));
  if (!over.length) return null;
  const pieces = new Set<BuiltPiece>(), [a, b, , c, d, , e, f] = strand.layerMatrix;
  if (s) for (let y = 0; y < s.h; y += EVERY_PX) for (let x = 0; x < s.w; x += EVERY_PX) {
    if (s.alb[4 * (y * s.w + x) + 3] < 128) continue;
    const X = a * (x + s.x0) + c * (y + s.y0) + e, Y = b * (x + s.x0) + d * (y + s.y0) + f;
    for (const o of over) if (!pieces.has(o.piece) && o.in(X, Y) > WELL_IN_MM) pieces.add(o.piece);
  }
  return {
    pieces: [...pieces],
    key: `under ${hashSeed(...over.map((o) => o.key))}`,
    covers: (X, Y) => over.some((o) => o.in(X * pxMm, -Y * pxMm) > -COVERS_MM),
    at: (X, Y) => { let most = 0; for (const o of over) { const t = Math.min(1, Math.max(0, (o.in(X * pxMm, -Y * pxMm) - FROM_MM) / (TO_MM - FROM_MM))); most = Math.max(most, t * t * (3 - 2 * t)); } return most; },
  };
}

function boxOf([a, b, , c, d, , e, f]: RenderLayer['layerMatrix'], x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
  const xs = [x0, x1].flatMap((x) => [y0, y1].map((y) => a * x + c * y + e)), ys = [x0, x1].flatMap((x) => [y0, y1].map((y) => b * x + d * y + f));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const nameOf = (l: Pick<CraftLayer, 'yarn'>): 'cord' | 'wool' => (l.yarn === 'cord' ? 'cord' : 'wool');
const kindOf = (l: Pick<CraftLayer, 'yarn'>) => PRESSED[nameOf(l)];
/** What is left of its height where the paper presses `much`. */
export const lowUnder = (l: Pick<CraftLayer, 'yarn'>, much: number): number => 1 - (1 - kindOf(l).low) * much;

/** Its lines for a photo (raytrace/shape/yarn.ts), pressed. `to`: a point of the line on the card, mm, y up. */
export function pressedLines(lines: YarnLine[], l: Pick<CraftLayer, 'yarn'>, over: PaperOver, to: (x: number, y: number) => readonly [number, number]): YarnLine[] {
  return lines.map((q) => {
    const much = q.pts.map(([x, y]) => over.at(...(to(x, y) as [number, number]))), { wide } = kindOf(l), low = (i: number): number => lowUnder(l, much[i]) * (1 - SNUG[nameOf(l)] * Math.min(1, 5 * much[i]));
    if (!much.some((v) => v > 0)) return q;
    // (a bow tied at its end is a line of its own, and round: craftbox/sprites.ts)
    const rest = q.rest ?? { wide: q.pts.map(() => 1), low: q.pts.map(() => 1) };
    return { ...q, lift: q.lift.map((v, i) => v * low(i)), rest: { wide: rest.wide.map((v, i) => v * (1 + (wide - 1) * much[i])), low: rest.low.map((v, i) => v * low(i)) } };
  });
}
