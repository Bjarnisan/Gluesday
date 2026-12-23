/**
 * A crowd of real shapes to cut: everything in the shape kit, the parts of the cat, the helping hands, letters of every font, holes, a strip,
 * a sliver; from 5 mm to 40 cm, every level, a calm hand to the roughest. For checks that must hold for every cut, not for how it looks.
 */
import type { PieceSource, SourceContext } from '../../build/types';
import { shapeSources } from '../../build/shapes';
import { catParts } from '../../cat/shapes';
import { FONTS } from '../../fonts/registry';
import { marchingSquares, rdp } from '../../geometry';
import { distanceTo, POSES, type PoseId } from '../../hands/shape';
import type { CutToolId, ShapeLayer, Vec2 } from '../../model/types';
import { handRings, type HandPose } from '../../sibling/handShape';
import { SHAPE_TOOL_KINDS } from '../../ui/panels/shapeIcons';
import { hashSeed, Rng } from '../../util/random';
import { cutPiece, lastCutDebug, setCutDebug } from '../index';
import { NearestOn } from '../net';
import { findCrossings } from '../scissors';
import { circleRing, lookFor, MM, starRing, TOOLS } from './fixtures';
import { letteringPieces } from './gateFixtures';

type Rings = Vec2[][];
/** Rings of size 1 (the longest side), or a letter that comes as a finished piece. */
export interface Shape { id: string; rings?: Rings; piece?: PieceSource }

const unit = (rings: Rings): Rings => {
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys), k = 1 / Math.max(Math.max(...xs) - x, Math.max(...ys) - y);
  return rings.map((r) => r.map((p): Vec2 => [(p[0] - x) * k, (p[1] - y) * k]));
};
const traced = (pose: PoseId): Rings[] => POSES[pose].map((c) => {
  const cell = 0.5, w = 272, h = 372, f = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) f[j * w + i] = -distanceTo(c.limbs, i * cell - 68, 90 - j * cell);
  return marchingSquares(f, w, h, 0, { ox: 0, oy: 0, cell }).map((r) => rdp(r, 0.05));
});

export async function crowd(chars = 'AEGQRS8&'): Promise<Shape[]> {
  const out: Shape[] = [];
  const add = (id: string, rings: Rings): void => void out.push({ id, rings: unit(rings) });
  const ctx = { project: {}, style: {}, pxPerMm: MM, buildScale: 1, look: lookFor('scissors', 0.5) } as unknown as SourceContext;
  for (const shape of [...SHAPE_TOOL_KINDS, 'snowflake', 'polygon'] as ShapeLayer['shape'][]) {
    const l = { id: 's', kind: 'shape', name: shape, transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, look: {}, seed: 7, shape, width: 600, height: 600, fill: { kind: 'color', color: '#c1121f' }, points: [[-200, -150], [220, -100], [120, 210], [-180, 160]] } as unknown as ShapeLayer;
    for (const p of await shapeSources(l, ctx)) if (p.outline?.length) add(`${shape} ${p.key}`, p.outline);
  }
  for (const s of [0, 0.5, 1]) for (const p of catParts(s)) add(`cat ${p.id} ${s}`, [p.pts]);
  for (const pose of Object.keys(POSES) as PoseId[]) traced(pose).forEach((r, i) => add(`hand ${pose} ${i}`, r));
  for (const pose of ['open', 'pinch', 'point'] as HandPose[]) add(`paper hand ${pose}`, [handRings(pose)]);
  for (const f of FONTS) for (const p of await letteringPieces(chars, 20, f.id, 'scissors', 0.5)) out.push(p.outline?.length ? { id: `letter ${f.id} ${p.key}`, rings: unit(p.outline) } : { id: `letter ${f.id} ${p.key}`, piece: p });
  add('disc with a hole', [circleRing(50, 50, 40), circleRing(50, 50, 15).reverse()]);
  add('star', [starRing(50, 50, 40, 16)]);
  add('strip', [[[0, 0], [100, 0], [100, 8], [0, 8]]]);
  add('sliver', [[[0, 0], [100, 1], [0, 3]]]);
  add('fan', [Array.from({ length: 80 }, (_, i): Vec2 => { const a = (i / 80) * 2 * Math.PI, r = i % 2 ? 24 : 40; return [r * Math.cos(a), r * Math.sin(a)]; })]);
  return out;
}

export interface Cut { id: string; tool: CutToolId; skill: number; rough: number; sizeMm: number; seed: number; marginMm: number }
/** What a cut came out as: how far (mm) it gets from the wanted line, the same outside that line only, and if it is sound. */
export interface Found { finite: boolean; offMm: number; outMm: number; crossings: number; rings: number }

const SIZES = [5, 10, 16, 25, 25, 40, 40, 60, 90], ROUGH = [0, 0.2, 0.2, 0.5, 1], MARGIN = [0, 0, 1.5, 1.5, 4, 10];
/** Cut number `n` of the crowd: always the same one. */
export function pick(shapes: readonly Shape[], n: number, tools: readonly CutToolId[] = TOOLS): { shape: Shape; cut: Cut } {
  const r = new Rng(hashSeed(n, 'crowd')), one = <T>(v: readonly T[]): T => v[Math.min(v.length - 1, Math.floor(r.float() * v.length))];
  const shape = one(shapes);
  return { shape, cut: { id: shape.id, tool: one(tools), skill: one([0, 0.25, 0.5, 0.75, 1]), rough: one(ROUGH), sizeMm: r.float() < 0.03 ? 400 : one(SIZES), seed: 1 + Math.floor(r.float() * 1e6), marginMm: one(MARGIN) } };
}

export function cutOne(shape: Shape, c: Cut): Found {
  const look = lookFor(c.tool, c.skill, { roughness: c.rough, seed: c.seed, marginMm: c.marginMm });
  const src: PieceSource = shape.piece
    ? { ...shape.piece, look, seed: c.seed * 7 }
    : { key: 'k', mask: { width: 0, height: 0, data: new Uint8Array(0) }, originX: 0, originY: 0, outline: shape.rings!.map((r) => r.map(([x, y]): Vec2 => [(x * c.sizeMm + 20) * MM, (y * c.sizeMm + 20) * MM])), fill: { kind: 'color', color: '#c33' }, look, elevationMm: 0, seed: c.seed * 7 };
  setCutDebug(true);
  const cut = cutPiece(src, MM), wanted = lastCutDebug.region ?? [];
  setCutDebug(false);
  const f: Found = { finite: true, offMm: 0, outMm: 0, crossings: 0, rings: cut.rings.length };
  for (const p of [...cut.rings.flat(), ...cut.slits.flatMap((s) => s.points)]) if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) f.finite = false;
  if (!f.finite || !wanted.length) return f;
  const near = new NearestOn(wanted, 3 * MM);
  for (const r of cut.rings) for (const [x, y] of r) {
    const mm = near.at(x, y)[2] / MM;
    f.offMm = Math.max(f.offMm, mm);
    if (mm > f.outMm && !near.inside(x, y)) f.outMm = mm;
  }
  f.crossings = findCrossings(cut.rings, cut.rings.map((r) => new Float64Array(r.length)), 1.5 * MM).length;
  return f;
}
