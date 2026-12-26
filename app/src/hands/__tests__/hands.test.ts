/** UI-123: the switch, the shape of the hands, how they fold and close, and the way they come and go. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Vec2 } from '../../model/types';
import { handsMenuItems } from '../../ui/menus/handsItems';
import type { CutHand } from '../cut';
import { closeRound, corners, Feel, heightsOf, layFlat, pinchAt, placed } from '../fold';
import { armTo, awayAt, gripOf } from '../path';
import { HAND_CARDS, HANDS_CARD_KEY, HANDS_KEY, handsWanted, setHandCard, setShowHands, useHands } from '../settings';
import { distanceTo, JOINT, JOINT2, KNUCKLES, POSES, TOUCH, WRIST } from '../shape';
import { snipAt } from '../snip';
import { TOOLS } from '../tools';

const less = vi.hoisted(() => ({ motion: false }));
vi.mock('../../ui/kit/useExit', async (real) => ({ ...(await real<object>()), prefersReducedMotion: () => less.motion }));

afterEach(() => {
  less.motion = false;
  useHands.setState({ on: false, card: 'orange' });
  vi.unstubAllGlobals();
});

describe('Show hands', () => {
  it('is off at first, is kept in the browser and is switched from the View menu', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect(useHands.getInitialState()).toEqual({ on: false, card: 'orange' });
    const [show, ...more] = handsMenuItems(useHands.getState());
    expect([show.label, show.checked, more.length]).toEqual(['Show hands', false, 0]);
    show.action!();
    const cards = handsMenuItems(useHands.getState())[1].submenu!;
    expect(cards.map((c) => c.label)).toEqual(Object.values(HAND_CARDS).map((c) => c.name));
    expect(cards.filter((c) => c.checked).map((c) => c.label)).toEqual(['Orange card']);
    cards[1].action!();
    expect(useHands.getState()).toEqual({ on: true, card: 'blue' });
    expect([kept.get(HANDS_KEY), kept.get(HANDS_CARD_KEY)]).toEqual(['1', 'blue']);
  });

  it('a browser that refuses to store still switches', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    setShowHands(true);
    setHandCard('green');
    expect(useHands.getState()).toEqual({ on: true, card: 'green' });
  });

  it('nobody who asked for less motion gets hands', () => {
    setShowHands(true);
    expect(handsWanted()).toBe(true);
    less.motion = true;
    expect(handsWanted()).toBe(false);
  });
});

describe('the cut-outs', () => {
  it('every pose touches with a point of its own', () => {
    for (const [pose, cutouts] of Object.entries(POSES)) {
      const [x, y] = TOUCH[pose as keyof typeof TOUCH];
      expect(Math.min(...cutouts.map((c) => distanceTo(c.limbs, x, y)))).toBeLessThan(6);
    }
  });
});

describe('what lies over what is held, and what under it', () => {
  // in the order they are drawn: what is held comes between those under it and those over it
  const lies = Object.fromEntries(Object.entries(POSES).map(([pose, cutouts]) => [pose, cutouts.map((c) => `${c.arm ? 'hand' : 'thumb'} ${c.over ? 'over' : 'under'}`)]));

  it('the back of the hand and the fingers are on top, a thumb of its own is under', () => {
    const parted = ['thumb under', 'hand over'];
    expect(lies).toEqual({ open: ['hand over'], flat: ['hand over'], pinch: parted, tips: parted, point: parted, grip: parted, snip: parted });
  });

  it('a thumb is seen beside the palm', () => {
    for (const pose of ['pinch', 'tips', 'grip', 'point', 'snip'] as const) {
      const [thumb, hand] = POSES[pose];
      // (somewhere along it there is thumb well clear of the rest of the hand)
      expect(thumb.limbs.some(([ax, ay, , , r]) => distanceTo(hand.limbs, ax - r * 0.8, ay) > 3), pose).toBe(true);
    }
  });

  it('a tool lies over the thumb, and only part of the hand over the tool', () => {
    for (const t of Object.values(TOOLS)) expect(POSES[t.pose][0].arm, t.pose).toBe(false);
    // (a pen: the end of the forefinger alone; the palm is under it)
    expect(distanceTo([TOOLS.felt.front], 0, -20)).toBeGreaterThan(0);
  });
});

describe('scissors in a hand', () => {
  it('stay in finger and thumb as they open and shut, whichever hand it is', () => {
    for (const left of [false, true])
      for (const turn of [-0.6, 0, 0.9])
        for (const open of [0.05, 0.16, 0.3]) {
          const m = left ? -1 : 1, k = 3, q = snipAt({ tip: [400, 300], turn, open }, k, left), ring = q.of(1, [-17, -34]);
          // a point of the thumb as it is drawn: 46 mm from its root, in the middle of its ring
          const c = Math.cos(q.thumb), s = Math.sin(q.thumb), [x, y] = [-5 * m * k, -46 * k], end = [q.root[0] + x * c + y * s, q.root[1] - x * s + y * c];
          expect(Math.hypot(end[0] - ring[0], end[1] - ring[1]) / k).toBeLessThan(3);
          expect(Math.abs(q.thumb - turn)).toBeLessThan(0.25);
          // the thumb's ring is on the thumb's side, and further from the finger's the further they are open
          const d = [ring[0] - q.hand[0], ring[1] - q.hand[1]], across = -m * (d[0] * Math.cos(turn) - d[1] * Math.sin(turn)) / k;
          expect(across).toBeGreaterThan(34);
          expect(across).toBeCloseTo(2 * (17 * Math.cos(open) + 34 * Math.sin(open)), 5);
          // what is cut lies straight ahead of the screw
          expect([q.screw[0] - 400, q.screw[1] - 300].map((v) => v / k / 24)).toEqual([expect.closeTo(Math.sin(turn), 5), expect.closeTo(Math.cos(turn), 5)]);
        }
  });
});

// (an outline is enough: no picture is drawn here)
const ring: Vec2[] = [[-60, -320], [60, -320], [60, 86], [-60, 86]];
const cut = (over = 0, pose: 'open' | 'flat' | 'pinch' = 'open'): CutHand => ({ picture: null as never, below: over ? 40 : 330, rings: [{ ring, from: -330, to: 90 }], over: !!over, shape: POSES[pose][over] });
/** A ball of `r` mm at (0, 0), as points. */
const ball = (r: number): Float32Array => {
  const p: number[] = [];
  for (let a = 0; a < 40; a++) for (let b = 0; b <= 20; b++) p.push(r * Math.sin((b / 20) * Math.PI) * Math.cos((a / 20) * Math.PI), r * Math.sin((b / 20) * Math.PI) * Math.sin((a / 20) * Math.PI), r + r * Math.cos((b / 20) * Math.PI));
  return new Float32Array(p);
};
const tipOf = (bones: ReturnType<typeof closeRound>) => placed(bones[2 + 3 + 2], -10.5, 80);

describe('folding', () => {
  const high = heightsOf(ball(26));
  const hold = { turn: 0, high, left: false };

  it('the parts stay one sheet: both sides of every fold are in the same place', () => {
    const b = closeRound(cut(), { ...hold, feel: new Feel(), tip: [0, 6], curl: 1 });
    const same = (i: number, j: number, x: number, y: number): void => placed(b[i], x, y).forEach((v, e) => expect(v).toBeCloseTo(placed(b[j], x, y)[e], 6));
    same(0, 1, 7, WRIST);
    for (let f = 0; f < 4; f++) (same(1, 2 + f * 3, 5, KNUCKLES), same(2 + f * 3, 3 + f * 3, 5, JOINT), same(3 + f * 3, 4 + f * 3, 5, JOINT2));
  });

  it('closed, the finger tips are down beside the ball and none is in the desk; open, they lie over it', () => {
    const shut = tipOf(closeRound(cut(), { ...hold, feel: new Feel(), tip: [0, 6], curl: 1 }));
    const open = tipOf(closeRound(cut(), { ...hold, feel: new Feel(), tip: [0, 6], curl: 0 }));
    expect(shut[2]).toBeLessThan(open[2]);
    expect(shut[2]).toBeGreaterThan(0);
  });

  it('a flat hand lies on the paper and lifts off it', () => {
    const flat = heightsOf(new Float32Array([-60, -60, 1, 60, -60, 1, 60, 60, 1, -60, 60, 1]));
    const at = (down: number) => placed(layFlat(cut(0, 'flat'), { ...hold, high: flat, feel: new Feel(), at: [0, 0], down })[1], 0, 0)[2];
    expect(at(1)).toBeLessThan(4);
    expect(at(0)).toBeGreaterThan(50);
  });

  it('a pinch has its fingers over the paper and its thumb under it', () => {
    const [thumb, fingers] = pinchAt(cut(1, 'pinch'), { ...hold, high: () => 12, feel: new Feel(), tip: [0, 0] });
    expect(placed(thumb[1], ...(TOUCH.pinch as Vec2))[2]).toBeLessThan(12);
    expect(placed(fingers[1], ...(TOUCH.pinch as Vec2))[2]).toBeGreaterThan(12);
  });

  it('the left hand is the right one mirrored, with its printed side up as well', () => {
    const side = (left: boolean): number[] => {
      const h = cut(), c = corners(h, closeRound(h, { turn: 0, left, high: () => 0, feel: new Feel(), tip: [0, 0], curl: 0 }));
      let area = 0, x = 0;
      for (let i = 0; i < 9 * 8; i += 24) area += (c[i + 8] - c[i]) * (c[i + 17] - c[i + 1]) - (c[i + 16] - c[i]) * (c[i + 9] - c[i + 1]);
      for (let i = 0; i < c.length; i += 8) x += c[i];
      return [Math.sign(area), x];
    };
    expect(side(true)[0]).toBe(side(false)[0]);
    expect(side(true)[1]).toBeCloseTo(-side(false)[1], 0);
  });
});

describe('the way of a hand', () => {
  const view = { w: 1200, h: 800 };

  it('comes from below, from its own side, and is quite out of view at the start and at the end', () => {
    for (const left of [false, true]) for (const p of [[600, 400], [100, 100], [1150, 700], [600, 790]] as Vec2[]) {
      const a = armTo(p, view, left, 150);
      expect(a.back[1]).toBeGreaterThan(0);
      expect(Math.hypot(...a.back)).toBeCloseTo(1, 6);
      const x = p[0] + a.back[0] * a.gone, y = p[1] + a.back[1] * a.gone;
      expect(x < 0 || x > view.w || y > view.h).toBe(true);
    }
    expect(armTo([600, 300], view, false, 150).back[0]).toBeGreaterThan(0);
    expect(armTo([600, 300], view, true, 150).back[0]).toBeLessThan(0);
  });

  it('over a small card it comes in over the nearer edge; a card with room for a hand changes nothing', () => {
    const card = { x: 450, y: 200, w: 300, h: 420, hand: 260 };
    const across = armTo([720, 260], view, false, 100, card), up = armTo([600, 590], view, false, 100, card);
    expect(across.back[0]).toBeGreaterThan(0.85);
    expect(up.back[1]).toBeGreaterThan(0.85);
    expect(armTo([480, 260], view, true, 100, card).back[0]).toBeLessThan(-0.85);
    expect(armTo([720, 260], view, false, 100, { ...card, hand: 140 })).toEqual(armTo([720, 260], view, false, 100));
  });

  it('is there while it works', () => {
    expect([awayAt(0, 300, 900, 200), awayAt(300, 300, 900, 200), awayAt(900, 300, 900, 200), awayAt(1100, 300, 900, 200)]).toEqual([1, 0, 0, 1]);
    expect(awayAt(150, 300, 900, 200)).toBeGreaterThan(0);
  });

  it('takes hold just inside the rim on its own side', () => {
    const square: Vec2[] = [[100, 100], [300, 100], [300, 300], [100, 300]];
    expect(gripOf([square], [1, 0], 10)).toEqual([290, 200]);
    expect(gripOf([square], [0, 1], 10)).toEqual([200, 290]);
    expect(gripOf([], [0, 1], 10)).toBeNull();
    // (a tiny piece: not beyond its middle)
    expect(gripOf([[[0, 0], [4, 0], [4, 4], [0, 4]]], [1, 0], 10)![0]).toBeGreaterThan(2);
  });
});
