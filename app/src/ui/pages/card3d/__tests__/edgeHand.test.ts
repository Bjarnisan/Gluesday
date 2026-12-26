/** The hand on the front's edge (CardViewControl.tsx EdgeHand): it keeps hold all the way round, and a button's swing takes a person's time. */
import { describe, expect, it } from 'vitest';
import type { PageId } from '../../../../model/pages';
import type { Scene3D } from '../../../../three/scene3d';
import { edgeIn, type Book, type Pose } from '../book';
import { carried, carryStep, wrist, type Swing } from '../motion';

const page = { version: 'p', sheets: [{ id: 'card', material: { thicknessMm: 0.3 }, materialVersion: 'm' }], solids: [], lights: [], camera: { position: [0, 0, 500], target: [0, 0, 0] } } as unknown as Scene3D;
const pages = { front: page, 'inside-left': page, 'inside-right': page, back: page } as Record<PageId, Scene3D>;
const book = (fold: 'side' | 'top'): Book => ({ fold, W: 100, H: 140, t: 0.3, pages, crease: { off: 0, skew: 0 } });

describe('the hand on the edge of a folded card', () => {
  it('has its finger tips the same little way in from the edge at every angle, lying and standing', () => {
    for (const fold of ['side', 'top'] as const)
      for (const stand of [0, 1])
        for (let i = 0; i <= 12; i++) {
          const pose: Pose = { theta: (Math.PI * i) / 12, lag: 0, stand, flip: 0 }, turn = { angle: 0.4, pivot: [100, -70] as [number, number] };
          const edge = edgeIn(book(fold), pose, turn), on = edgeIn(book(fold), pose, turn, 17);
          expect(on).toHaveLength(edge.length);
          edge.forEach((p, k) => {
            const d = Math.hypot(p[0] - on[k][0], p[1] - on[k][1], p[2] - on[k][2]);
            expect(d, `${fold} ${stand} ${i} ${k}`).toBeGreaterThan(14);
            expect(d).toBeLessThan(20);
          });
        }
  });

  it('turns its wrist with the edge, never in a jump, and the left hand as the right one mirrored', () => {
    let was = wrist(0, 1, false);
    for (let i = 1; i <= 90; i++) {
      const now = wrist((Math.PI * i) / 90, 1, false);
      expect(Math.abs(now - was)).toBeLessThan(0.06);
      expect(wrist((Math.PI * i) / 90, -1, false)).toBeCloseTo(-now, 9);
      was = now;
    }
    // shut: from its own side, across the edge onto the front; open: from below, into the paper
    expect(wrist(0, 1, false)).toBeGreaterThan(0.8);
    expect(wrist(Math.PI, 1, false)).toBeLessThan(0);
  });

  it('opens and shuts in one to one and a half seconds, gently at both ends, and arrives', () => {
    for (const [from, to] of [[0, Math.PI], [Math.PI, 0]]) {
      const s: Swing = { theta: from, speed: 0 }, c = carried(from, to), steps: number[] = [];
      let was = from, t = 0;
      for (let going = true; going; t += 1 / 60) {
        going = carryStep(s, c, 1 / 60);
        steps.push(Math.abs(s.theta - was));
        was = s.theta;
      }
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(1.5);
      expect(s.theta).toBeCloseTo(to, 9);
      expect(s.speed).toBe(0);
      expect(steps[0]).toBeLessThan(0.01);
      expect(Math.max(...steps)).toBeLessThan(0.07);
    }
    // a small way takes less, but is still seen
    expect(carried(1, 1.3).long).toBeGreaterThanOrEqual(0.45);
    expect(carried(1, 1.3).long).toBeLessThan(0.8);
  });
});
