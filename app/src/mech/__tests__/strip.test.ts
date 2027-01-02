/**
 * The strip along the edge of the card stays free: no part of a new mechanism reaches into it, cut as the builder cuts it, at rest, on its
 * way and while it is played, at every level. The pieces: every kind at nine places on a card and in the middle of six cards (240 pieces).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shapeSources } from '../../build/shapes';
import { cutPiece } from '../../cut/index';
import { createProject } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { SKILL_LADDER } from '../../model/skill';
import { getStyle } from '../../model/styles';
import type { Layer, MechKind, Project, ShapeLayer, Vec2 } from '../../model/types';
import { setSeededRandom } from '../../util/random';
import { apply, inv, layerToCard, mul, scaling, type Mat } from '../frames';
import { makeMechanism } from '../make';
import { Player, type PlayerConfig } from '../player';
import { EDGE_MM, sweptBox } from '../room';
import { MECH_KINDS } from '../tag';
import { geoFor, put, read } from './helpers';

// (and so is the outline of what was drawn)
vi.mock('../../fonts/geom', async (orig) => {
  const real = await orig<typeof import('../../fonts/geom')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
  return { ...real, traceMask: keptAnswers(real.traceMask) };
});

// The mechanisms are cut at five levels of skill; what is drawn on their pieces is the same at each.
vi.mock('../../fonts/snowflake', async (orig) => {
  const real = await orig<typeof import('../../fonts/snowflake')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
  return { ...real, designFlake: keptAnswers(real.designFlake) };
});

const sized = (w: number, h: number, skill: number): Project => ({ ...createProject({ sizeMm: { w, h } }), layers: [], groups: undefined, pieceDefaults: { skill } }) as Project;

/** Every kind at nine places on a card, and in the middle of six cards. */
const PLACES: { w: number; h: number; at?: Vec2 }[] = [
  ...[0.01, 0.5, 0.99].flatMap((x) => [0.01, 0.5, 0.99].map((y) => ({ w: 127, h: 178, at: [x, y] as Vec2 }))),
  ...[[105, 148], [148, 105], [210, 99], [60, 60], [50, 90], [297, 210]].map(([w, h]) => ({ w, h })),
];

/** The edge of a piece as the builder cuts it, card px; a piece that is not cut (tape, a pin, the string) as it is drawn. */
async function cutEdge(p: Project, l: Layer): Promise<Vec2[]> {
  if (l.kind !== 'shape') return (geoFor(p).rings(l.id) ?? []).flat(2) as Vec2[];
  const k = p.canvas.dpi / 25.4;
  const m = layerToCard(l);
  const look = resolveLook(p, l);
  const out: Vec2[] = [];
  for (const s of await shapeSources(l as ShapeLayer, { project: p, style: getStyle(p.styleId), pxPerMm: k, buildScale: 1, look }))
    for (const r of cutPiece(s, k).rings) for (const [x, y] of r) out.push(apply(m, [x + s.originX, y + s.originY]));
  return out;
}

/** The least room each piece leaves to the edge of the card, mm, while the player works it to the end and back a few times. */
function played(p: Project, skill: number, edges: ReadonlyMap<string, Vec2[]>): Map<string, number> {
  const r = read(p);
  const m = r.mechs[0];
  const k = p.canvas.dpi / 25.4;
  const W = p.canvas.widthPx / k;
  const H = p.canvas.heightPx / k;
  const mm = (f: Mat): Mat => mul(scaling(1 / k), f);
  const parts = [...m.parts].map(([part, f]) => ({ mech: 0, part, m: mm(f), box: [0, 0, 1, 1], pic: 0 }));
  const config = { v: 1, w: W, h: H, skill, light: [0, 0, 1], order: [], parts, mechs: [{ ...m, frame: mm(m.frame), wid: m.wid }] } as unknown as PlayerConfig;
  const pl = new Player(config, [], () => ({ width: 1, height: 1 }) as OffscreenCanvas);
  const least = new Map<string, number>();
  const add = (id: string, [x, y]: Vec2) => least.set(id, Math.min(least.get(id) ?? Infinity, x, y, W - x, H - y));
  const riding: { id: string; part: string; pts: Vec2[] }[] = [];
  for (const l of p.layers) {
    const pts = edges.get(l.id) ?? [];
    for (const [x, y] of pts) add(l.id, [x / k, y / k]);
    const part = r.carrier.get(l.id)?.part;
    const f = part && m.parts.get(part);
    if (f) riding.push({ id: l.id, part, pts: pts.map((q) => apply(inv(f), q)) });
  }
  const sheet = (part: string) => (pl as unknown as { sheet(i: number, part: string): { m: Mat; axis: 'x' | 'y'; profile(u: number): { at: number } } }).sheet(0, part);
  // (at Daycare the first pull jams and the second takes it to the end)
  for (let click = 0; click < (m.kind === 'wheel' ? 8 : 4); click++) {
    pl.tap(0);
    for (let i = 0; i < 100; i++) {
      pl.step(1 / 60);
      for (const { id, part, pts } of riding) {
        const s = sheet(part);
        // (as add(), with the least kept in one place meanwhile: these are millions of points)
        let room = least.get(id) ?? Infinity;
        for (const [x, y] of pts) {
          const q = apply(s.m, s.axis === 'x' ? [s.profile(x).at, y] : [x, s.profile(y).at]), u = q[0], v = q[1];
          if (u < room) room = u;
          if (v < room) room = v;
          if (W - u < room) room = W - u;
          if (H - v < room) room = H - v;
        }
        least.set(id, room);
      }
    }
  }
  return least;
}

/** The pieces of one kind of mechanism, at some of the places, that reach into the strip, and how many cut pieces there are. */
async function inStrip(kind: MechKind, skill: number, from: number, to: number): Promise<{ cut: number; pieces: number; found: string[] }> {
  const found: string[] = [];
  let cut = 0;
  let pieces = 0;
  for (const [n, { w, h, at }] of PLACES.entries()) {
    if (n < from || n >= to) continue;
    setSeededRandom(4000 + 17 * n + MECH_KINDS.indexOf(kind));
    const c = sized(w, h, skill);
    const p = put(c, kind, { skill, ...(at ? { at: [at[0] * c.canvas.widthPx, at[1] * c.canvas.heightPx] as Vec2 } : {}) });
    const k = p.canvas.dpi / 25.4;
    const edges = new Map<string, Vec2[]>();
    for (const l of p.layers) edges.set(l.id, await cutEdge(p, l));
    const play = played(p, skill, edges);
    const id = p.layers.find((l) => l.moves && !l.moves.on)!.moves!.id;
    for (const l of p.layers) {
      pieces++;
      if (l.kind === 'shape') cut++;
      const b = sweptBox(p.layers, id, k, (q) => (q.id === l.id ? edges.get(l.id)! : []), skill);
      const swept = Math.min(b.x0, b.y0, p.canvas.widthPx - b.x1, p.canvas.heightPx - b.y1) / k;
      const room = Math.min(swept, play.get(l.id) ?? Infinity);
      if (room < EDGE_MM) found.push(`${kind} ${l.moves?.part ?? l.name} on ${w} x ${h}${at ? ` at ${at}` : ''}: ${room.toFixed(2)} mm from the edge`);
    }
  }
  return { cut, pieces, found };
}

/** How many pieces of each kind are cut. */
const CUT: Record<MechKind, number> = { flap: 1, pullup: 3, jack: 5, wheel: 7 };
/** The places in four lots (each kind at each level and lot is a test with a time limit of its own). */
const LOTS = [['at the left', 0, 3], ['halfway across', 3, 6], ['at the right', 6, 9], ['in the middle of six cards', 9, PLACES.length]] as const;

describe('the strip along the edge of the card', () => {
  afterEach(() => setSeededRandom(null));

  it('are 240 cut pieces at every level', () => expect(MECH_KINDS.reduce((a, kind) => a + CUT[kind] * PLACES.length, 0)).toBe(240));
  it.each(SKILL_LADDER.flatMap((s) => MECH_KINDS.flatMap((kind) => LOTS.map(([lot, from, to]) => [s.name, kind, lot, s.value, from, to] as const))))('%s: no piece of a mechanism reaches into it: %s, %s', async (_, kind, _lot, skill, from, to) => {
    const { cut, found } = await inStrip(kind, skill, from, to);
    expect(cut).toBe(CUT[kind] * (to - from));
    expect(found).toEqual([]);
  });

  it.each(SKILL_LADDER.map((s) => [s.name, s.value] as const))('%s: with room on the card it is laid full size, as before', (_, skill) => {
    for (const kind of MECH_KINDS) {
      const made = makeMechanism(sized(127, 178, skill), { kind, pick: [], boxOf: () => null, color: () => '#888888', skill });
      if (!made.ok) throw new Error(made.reason);
      expect(made.layers.map((l) => l.transform.scale), kind).toEqual(made.layers.map(() => 1));
      expect(made.note, kind).toBeUndefined();
    }
  });
});
