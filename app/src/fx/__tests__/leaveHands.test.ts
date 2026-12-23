/** UI-123, step 4: the hands that take pieces off the card and tidy the desk: where they are and when. */
import { describe, expect, it } from 'vitest';
import type { CraftLayer, Project } from '../../model/types';
import { COME_MS, GO_MS } from '../../hands/room';
import type { DeskScene, PlacedScrap } from '../../desk/types';
import { BroomHand, sweepStops, tidyWay } from '../../desk/ui/deskHands';
import { chooseOutcome } from '../outcome';
import { handle, LEAD_MS, LeaveHands, sweep, TAIL_MS, type Leaver } from '../overlay/leaveHands';
import type { CraftPlay } from '../overlay/pickOff';
import { planPiece } from '../plan';
import type { Outcome, Pt } from '../types';

const card = { wMm: 105, hMm: 148 }, view = { k: 4, ox: 300, oy: 60 }, room = { w: 1280, h: 800, mm: 4, dpr: 1 };
const who = { project: {} as Project, skill: 0.5, card: 'orange' as const, left: false };
const rings: Pt[][] = [[[40, 60], [70, 60], [70, 90], [40, 90]]];
const base = chooseOutcome({ kind: 'paper', mode: 'stuck', glued: true, glue: 'glue-stick', paper: 'printer', wMm: 30, hMm: 30, skill: 0.7, pace: 0, frustration: 0, seed: 4 });
const leaver = (o: Partial<Outcome>, startMs = 0): Leaver => {
  const plan = planPiece({ id: 'a', layerId: 'a', kind: 'paper', outcome: { ...base, scrap: 0, parts: 1, ...o }, paper: 'printer', rings, rotation: 0, grainAngle: 0, card });
  // (the bar: from the corner that is pulled, straight through the piece)
  const bar = (which: 'pull' | 'second') => {
    const angle = plan.pull + (which === 'second' ? Math.PI : 0), L = plan.diagMm;
    return { angle, L, W: L, o: [plan.centre[0] - (Math.cos(angle) * L) / 2, plan.centre[1] - (Math.sin(angle) * L) / 2] as Pt };
  };
  return { plan, startMs, bar };
};
const down = (): Pt => [0.3, 0.95];
const near = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const WAYS: Partial<Outcome>[] = [
  { removal: 'lift', disposal: 'aside' }, { removal: 'peel', disposal: 'aside' }, { removal: 'peel', disposal: 'crumple' }, { removal: 'bend', disposal: 'flick' },
  { removal: 'bend', disposal: 'tear-up', parts: 4 }, { removal: 'rip', disposal: 'aside', parts: 2 }, { removal: 'rip', disposal: 'crumple', scrap: 0.07 }, { removal: 'wipe', disposal: 'gone' }, { removal: 'peel', disposal: 'wad' },
];

describe('the hands that take a piece off', () => {
  it('are always somewhere, never jump, and are done when the paper is', () => {
    for (const way of WAYS) {
      const q = leaver(way), { totalMs } = q.plan.time;
      for (const w of handle(q, down)) {
        expect(w.until).toBeLessThanOrEqual(totalMs + 1e-6);
        let last = w.at(w.from).at;
        for (let t = w.from; t <= w.until; t += 4) {
          const { at, z } = w.at(t);
          expect([...at, z].every(Number.isFinite)).toBe(true);
          expect(near(at, last)).toBeLessThan(12);
          last = at;
        }
      }
    }
  });

  it('take two hands to rip a piece in half or to tear it up, and one for the rest', () => {
    expect(WAYS.map((w) => handle(leaver(w), down).length)).toEqual([1, 1, 1, 1, 2, 2, 2, 1, 1]);
  });

  it('carry a piece that is laid aside to where it lies, and close round one that is crumpled', () => {
    const aside = leaver({ removal: 'lift', disposal: 'aside' }), [w] = handle(aside, down);
    expect(near(w.at(w.until).at, aside.plan.parts[0].rest.at)).toBeLessThan(aside.plan.parts[0].radiusMm + 4);
    const ball = leaver({ removal: 'peel', disposal: 'crumple' }), [b] = handle(ball, down), poses = new Set<string>();
    for (let t = 0; t <= b.until; t += 10) poses.add(b.at(t).pose);
    expect([...poses]).toEqual(['tips', 'open', 'grip']);
  });

  it('come before the paper moves and are out of view soon after', () => {
    const q = leaver({ removal: 'lift', disposal: 'aside' }), h = new LeaveHands(who, room, view, [q], []);
    const at = (t: number) => h.poses(t, view, [52, 74], 1);
    expect(at(-LEAD_MS)).toEqual([]);
    expect(at(-LEAD_MS / 2)[0].pose.away).toBeGreaterThan(0);
    expect(at(0)[0].pose.away).toBeCloseTo(0, 5);
    expect(at(h.endMs)).toEqual([]);
    expect(h.endMs).toBeLessThanOrEqual(q.plan.time.totalMs + TAIL_MS);
    expect([LEAD_MS, TAIL_MS]).toEqual([COME_MS, GO_MS]);
  });

  it('take an edge with the hand on whose side it is, so that arms do not cross, whoever is left-handed', () => {
    const q = leaver({ removal: 'rip', disposal: 'aside', parts: 2 });
    for (const left of [false, true]) {
      const [a, b] = new LeaveHands({ ...who, left }, room, view, [q], []).poses(50, view, [52, 74], 1);
      expect(a.left).not.toBe(b.left);
      expect((a.left ? b : a).pose.at[0]).toBeGreaterThan((a.left ? a : b).pose.at[0]);
    }
  });

  it('tear between them: each keeps to the outer edge of its own part, comes from the side, and never crosses the other', () => {
    for (const left of [false, true])
      for (let seed = 1; seed <= 24; seed++) {
        const q = leaver(seed % 3 ? { removal: 'rip', disposal: 'aside', parts: 2, seed } : { removal: 'bend', disposal: 'tear-up', parts: 4, seed }), { plan } = q, tear = plan.tear!;
        const hands = handle(q, down, 1, left), [right, other] = [hands.find((h) => h.other === left)!, hands.find((h) => h.other !== left)!];
        const line = tear.path.filter(([x, y]) => x > 40 && x < 70 && y > 60 && y < 90);
        // before the paper moves the whole tear is still to be seen
        for (const h of plan.outcome.removal === 'rip' ? hands : []) expect(Math.min(...line.map((p) => near(p, h.at(0).at)))).toBeGreaterThan(5);
        for (let t = Math.max(right.from, other.from); t <= Math.min(tear.toMs, right.until, other.until); t += 15) {
          const [r, l] = [right.at(t), other.at(t)];
          expect([r.pose, l.pose, r.turned, l.turned]).toEqual(['tips', 'tips', 1, 1]);
          expect([Math.sign(r.out![0]), Math.sign(l.out![0])]).toEqual([1, -1]);
        }
        for (const t of [Math.max(right.from, other.from), tear.fromMs]) expect(right.at(t).at[0]).toBeGreaterThan(other.at(t).at[0]);
      }
  });

  it('are the leading one where both could take it', () => {
    const q = leaver({ removal: 'lift', disposal: 'aside' }), low = { ...q, bar: () => ({ angle: -Math.PI / 2, L: 30, W: 30, o: [55, 90] as Pt }) };
    for (const left of [false, true]) expect(new LeaveHands({ ...who, left }, room, view, [low], []).poses(50, view, [52, 74], 1).map((p) => p.left)).toEqual([left]);
  });

  it('are one hand that sweeps past when several pieces leave at once', () => {
    const h = new LeaveHands(who, room, view, [leaver({ removal: 'lift', disposal: 'aside' }), leaver({ removal: 'lift', disposal: 'aside' }, 60)], []);
    expect(h.poses(100, view, [52, 74], 1)).toHaveLength(1);
    const s = sweep([{ at: [10, 10], ms: 0 }, { at: [50, 10], ms: 100 }]);
    expect([s.at(0).at, s.at(50).at, s.at(100).at]).toEqual([[10, 10], [30, 10], [50, 10]]);
  });

  it('pick a button off at its edge and yarn at its end', () => {
    const play = (line: CraftPlay['line']) => ({ layer: {} as CraftLayer, holds: 0.3, seed: 1, rings, sprite: null, line, card } as unknown as CraftPlay);
    for (const q of [play(null), play({ points: [[40, 70], [70, 70]], widthMm: 2 })]) {
      const h = new LeaveHands(who, room, view, [], [q]), [p] = h.poses(0, view, [52, 74], 1);
      const mm: Pt = [(p.pose.at[0] - view.ox) / view.k, (p.pose.at[1] - view.oy) / view.k];
      expect(mm[0]).toBeGreaterThan(35);
      expect(mm[0]).toBeLessThan(75);
      expect(p.pose.pose).toBe('tips');
    }
  });
});

describe('the broom on the desk', () => {
  const scrap = (key: string, x: number, y: number): PlacedScrap => ({ key, x, y, rot: 0 }) as PlacedScrap;
  const scene = (scraps: PlacedScrap[], hand: 'left' | 'right' = 'right'): DeskScene => ({ card: { w: 105, h: 148 }, clearMm: 4, hand, scraps });
  const lying = [scrap('a', -40, 120), scrap('b', 20, 170), scrap('c', 130, 60), scrap('d', 180, 130)];

  it('sweeps from the side of the other hand to its own, past what lies there', () => {
    const right = sweepStops(scene(lying)), left = sweepStops(scene(lying, 'left'));
    expect(right[0][0]).toBe(-40);
    expect(right[right.length - 1][0]).toBe(180);
    expect(left[0][0]).toBe(180);
    expect(sweepStops(scene([]))).toEqual([]);
  });

  it('is lifted over the card, and gone soon after', () => {
    const b = new BroomHand(who, scene([scrap('a', -40, 70), scrap('d', 180, 70)]), scene([]), 'clean', 1000, 600);
    expect(b.idle).toBe(false);
    expect(b.at(1000)).toEqual({ at: [-40, 70], lift: 0 });
    let over = false;
    for (let t = 1000; t < 1600; t += 10) {
      const { at, lift } = b.at(t);
      over ||= lift > 0;
      expect(lift > 0).toBe(at[0] > 0 && at[0] < 105);
    }
    expect(over).toBe(true);
    expect(b.over(1000 + 600 + GO_MS)).toBe(true);
  });

  it('goes with what is pushed the furthest, never across the card', () => {
    const to = scene([scrap('a', -45, 122), scrap('b', 20, 172), scrap('c', 150, 130), scrap('d', 150, 131)]);
    expect(tidyWay(scene(lying), to)).toEqual([[130, 60], [150, 130]]);
    expect(tidyWay(scene([scrap('a', -40, 70)]), scene([scrap('a', 150, 70)]))).toBeNull();
    expect(new BroomHand(who, scene(lying), scene(lying), 'tidy', 0, 500).idle).toBe(true);
  });
});
