/** A piece that tears on its way off lies on the desk as it came off: bitten, or in two halves beside each other. */
import { describe, expect, it } from 'vitest';
import { packStroke } from '../../build/drawing';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { grainAngleFor } from '../../model/grain';
import type { Layer, Project } from '../../model/types';
import { chooseOutcome } from '../../fx/outcome';
import { planPiece } from '../../fx/plan';
import { tearOf } from '../../fx/tear';
import type { Pt } from '../../fx/types';
import { paperArea, unpackOutline } from '../geometry';
import { normalizeDesk } from '../log';
import { halfExtent } from '../place';
import { describePiece } from '../piece';
import { recordDesk } from '../record';
import { deskScene } from '../scene';
import type { DiscardEvent } from '../types';

/** A card whose one shape tears this way when deleted. */
function tearing(kind: 'small' | 'half', flipX = false): { p: Project; event: DiscardEvent; next: Project } {
  for (let i = 0; i < 400; i++) {
    const p = createProject();
    const l = createShapeLayer(p, 'rect');
    l.id = `piece${i}`;
    l.transform = { ...l.transform, rotation: 0.3, flipX };
    p.layers = [l];
    if (tearOf(p, l, p.updatedAt)?.kind !== kind) continue;
    const next = recordDesk(p, { ...p, layers: [] }).project;
    const event = next.desk?.events.find((e): e is DiscardEvent => e.k === 'discard');
    if (event?.torn) return { p, event, next };
  }
  throw new Error(`no ${kind} rip in 400 cards`);
}

const areaOf = (out: DiscardEvent['out']): number => unpackOutline(out).reduce((s, r) => s + paperArea(r), 0);
const area = (e: DiscardEvent): number => areaOf(e.out);

/** The same delete as the animation plans it, from the outline on the card. */
function planned(p: Project, kind: 'small' | 'half'): ReturnType<typeof planPiece> {
  const l = p.layers[0];
  const tear = tearOf(p, l, p.updatedAt)!;
  const d = describePiece(p, l as never)!;
  const c = Math.cos(l.transform.rotation), s = Math.sin(l.transform.rotation), m = l.transform.flipX ? -1 : 1;
  const rings = unpackOutline(d.out)[0].map((r) => r.map(([x, y]): Pt => [200 + x * m * c - y * s, 150 + x * m * s + y * c]));
  const outcome = { ...chooseOutcome({ kind: 'paper', mode: 'stuck', glued: true, glue: 'glue-stick', paper: d.paper.t, wMm: 40, hMm: 40, skill: 0.5, pace: 0, frustration: 0, cut: false, seed: 7, tear: kind, tearShare: tear.share, markCorner: tear.corner }), disposal: 'aside' as const };
  return planPiece({ id: 'a', layerId: l.id, kind: 'paper', outcome, paper: d.paper.t, rings, rotation: l.transform.rotation, grainAngle: l.transform.rotation + grainAngleFor(l), card: { wMm: 400, hMm: 300 }, tearSeed: l.seed, flipX: l.transform.flipX });
}

const ringArea = (rings: Pt[][]): number => paperArea(rings);

describe('a torn piece on the desk', () => {
  for (const flipX of [false, true]) {
    it(`after a small rip the bite is missing, with a torn edge, as the animation ends (${flipX ? 'mirrored' : 'as cut'})`, () => {
      const { p, event, next } = tearing('small', flipX);
      const whole = describePiece(p, p.layers[0] as never)!;
      const full = unpackOutline(whole.out).reduce((s, r) => s + paperArea(r), 0);
      expect(1 - area(event) / full).toBeGreaterThan(0.03);
      expect(1 - area(event) / full).toBeLessThan(0.09);
      expect(area(event)).toBeCloseTo(ringArea(planned(p, 'small').parts[0].outline), -2);
      const [scrap] = deskScene(next).scraps.filter((s) => s.kind === 'piece');
      expect(scrap.rip?.length).toBeGreaterThan(0);
      expect(normalizeDesk(next.desk, undefined, (l) => l as Layer)?.events).toContainEqual(event);
    });
  }

  it('a deleted piece lands the side, the size and the way round it left with, and keeps what was drawn on it', () => {
    for (let i = 0; i < 40; i++) {
      const p = createProject();
      const l = createShapeLayer(p, 'rect');
      l.id = `drawn${i}`;
      l.transform = { ...l.transform, flipX: true };
      l.cutScale = l.transform.scale / 2; // (made bigger since it was cut: the piece is its present size)
      const pen = createTextLayer(p, ' ');
      pen.written = { v: 1, tool: 'felt', strokes: [{ ...packStroke('felt', '#112233', 1, [[0, 0], [5, 0]], 0.5, 1), on: [{ id: l.id, m: [1, 0, 0, 0, 1, 0, 0, 0, 1], r: [] }] }] };
      p.layers = [l, pen];
      const next = recordDesk(p, { ...p, layers: [pen] }).project;
      const event = next.desk!.events.find((e): e is DiscardEvent => e.k === 'discard')!;
      expect(event.flip).toBe(true);
      expect(event.ink).toHaveLength(1);
      expect(area(event) / areaOf(describePiece(p, { ...l, cutScale: undefined } as never)!.out)).toBeGreaterThan(0.9); // (at most a bite short)
      expect(normalizeDesk(next.desk, undefined, (l) => l as Layer)?.events).toContainEqual(event);
      for (const s of deskScene(next).scraps) {
        expect(s.faceDown).toBe(false);
        if (s.kind === 'piece' || s.kind === 'half') expect(s.ink).toEqual(event.ink);
      }
    }
  });

  it('two halves lie beside each other, each turned its own way', () => {
    const { p, next } = tearing('half');
    const [a, b] = deskScene(next).scraps.filter((s) => s.kind === 'half');
    expect(a.rip?.length).toBeGreaterThan(0);
    expect(a.rot * b.rot).toBeLessThan(0);
    const ea = halfExtent(a.rings, a.rot), eb = halfExtent(b.rings, b.rot);
    const over = [0, 1].map((k) => ea[k] + eb[k] - Math.abs([a.x - b.x, a.y - b.y][k]));
    expect(Math.min(...over)).toBeLessThanOrEqual(1.01);
    const sizes = planned(p, 'half').parts.map((q) => ringArea(q.outline)).sort();
    [a.area, b.area].sort().forEach((v, i) => expect(v / sizes[i]).toBeCloseTo(1, 1));
  });
});
