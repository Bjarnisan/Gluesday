/** One crease or pucker (sheet/pinch.ts, model/pinches.ts, CUT-227): its shape, how the hand's skill shows, and that a card keeps it. */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { PAPER } from '../../model/paperColours';
import { boxRound, edgeToEdge, normalizePinches, type Pinch } from '../../model/pinches';
import { switchPage } from '../../model/pages';
import { packProject, unpackProject } from '../../project/zip';
import { cardSheet } from '../card';
import { fibreColour, pinchShape } from '../pinch';

const mm = (x: number, y: number) => [x, y] as const;
const crease = (skill: number, much = 0.5): Pinch => ({ kind: 'crease', x: 20, y: 50, x2: 80, y2: 50, much, skill, n: 7 });
const pucker = (much = 0.5): Pinch => ({ kind: 'pucker', x: 40, y: 40, much, skill: 1, n: 7 });

/** Where across the crease the sheet stands highest, along its middle stretch. */
const ridgeAt = (p: Pinch): number[] => {
  const s = pinchShape([p], mm)!;
  return [30, 40, 50, 60, 70].map((x) => {
    let best = 0, at = 0;
    for (let y = 42; y <= 58; y += 0.05) if (s.z(x, y) > best) (best = s.z(x, y)), (at = y);
    return at - 50;
  });
};

describe('a crease', () => {
  it('lies exactly as drawn from a perfect hand, and wanders from a clumsy one', () => {
    for (const off of ridgeAt(crease(1))) expect(Math.abs(off)).toBeLessThan(0.06);
    expect(Math.max(...ridgeAt(crease(0)).map(Math.abs))).toBeGreaterThan(0.6);
  });

  it('is a ridge with a bent face on both sides, gone 25 mm away, and higher the stronger it is', () => {
    const s = pinchShape([crease(1)], mm)!;
    expect(s.z(50, 50)).toBeGreaterThan(s.z(50, 54));
    expect(s.z(50, 54)).toBeGreaterThan(0.1);
    expect(s.z(50, 46)).toBeGreaterThan(0.1);
    expect(s.z(50, 75) + s.z(50, 25) + s.z(120, 50)).toBe(0);
    expect(pinchShape([crease(1, 1)], mm)!.z(50, 50)).toBeGreaterThan(2 * pinchShape([crease(1, 0.1)], mm)!.z(50, 50));
  });

  it('has fibres broken in stretches along the ridge only, never one unbroken line', () => {
    const s = pinchShape([crease(1)], mm)!;
    const along = Array.from({ length: 200 }, (_, i) => s.line(28 + (i * 44) / 200, 50));
    const open = along.filter((v) => v > 0.5).length;
    expect(open).toBeGreaterThan(30);
    expect(open).toBeLessThan(190);
    expect(s.line(50, 51)).toBe(0);
  });

  it('is never a white line: on colour paler of the same hue, on white a trace darker', () => {
    const [r, g, b] = fibreColour(190, 30, 40);
    expect(r).toBeGreaterThan(190);
    expect(g).toBeLessThan(140);
    expect(r - g).toBeGreaterThan(90);
    expect(b).toBeLessThan(150);
    for (const v of fibreColour(244, 242, 236)) expect(v).toBeLessThan(244);
  });
});

describe('a line drawn on a sheet', () => {
  const box = [0, 0, 100, 60] as const;
  it('runs on in its own direction to both edges, and a little past them', () => {
    expect(edgeToEdge([40, 30], [60, 30], box)).toEqual([[0, 30], [100, 30]]);
    expect(edgeToEdge([60, 30], [40, 30], box, 12)).toEqual([[112, 30], [-12, 30]]);
    // (across a corner: from one side to the other)
    const [a, b] = edgeToEdge([10, 20], [20, 10], box);
    expect([...a, ...b].map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 30, 30, 0]);
    expect(edgeToEdge([0, 80], [100, 80], box)).toEqual([[0, 80], [100, 80]]);
    expect(boxRound([[[3, 4], [9, 1]], [[5, 8], [4, 4]]])).toEqual([3, 1, 9, 8]);
  });

  it('has no step in it anywhere, also where a clumsy hand made a second fold', () => {
    for (let n = 1; n <= 12; n++) {
      const s = pinchShape([{ ...crease(0, 1), x: 50, y: -12, x2: 60, y2: 222, n }], mm)!;
      let step = 0;
      for (let y = 0; y <= 210; y += 3) for (let x = 0; x < 148; x += 0.25) step = Math.max(step, Math.abs(s.z(x + 0.25, y) - s.z(x, y)));
      expect(step).toBeLessThan(0.15);
    }
  });

  it('is as strong at the edge as in the middle', () => {
    const [a, b] = edgeToEdge([40, 30], [60, 30], box, 12);
    const s = pinchShape([{ ...crease(1), x: a[0], y: a[1], x2: b[0], y2: b[1] }], mm)!;
    for (const x of [0.2, 5, 95, 99.8]) expect(s.z(x, 30)).toBeGreaterThan(0.97 * s.z(50, 30));
  });
});

describe('a pucker', () => {
  it('is a low bump where it was clicked and nowhere else', () => {
    const s = pinchShape([pucker()], mm)!;
    expect(s.z(40, 40)).toBeGreaterThan(0.5);
    expect(s.z(40, 40)).toBeLessThan(1.5);
    expect(s.z(70, 40)).toBe(0);
    expect(pinchShape([pucker(1)], mm)!.z(40, 40)).toBeGreaterThan(s.z(40, 40));
  });
});

describe('on a card', () => {
  const card = () => {
    const p = createProject({ styleId: 'cutglue' });
    p.finish.handling = 0;
    return p;
  };

  it('the card sheet stands up there, also for a card that otherwise lies dead flat; without them it is as ever', () => {
    const p = card();
    expect(cardSheet(p)).toBeNull();
    p.pinches = { v: 1, list: [{ kind: 'crease', x: 100, y: 500, x2: 900, y2: 500, much: 0.5, skill: 1, n: 3 }] };
    const s = cardSheet(p)!, at = 25.4 / p.canvas.dpi;
    expect(s.sheet.height(500 * at, 500 * at)).toBeGreaterThan(0.5);
    expect(s.sheet.slope(500 * at, 500 * at + 2)[1]).toBeLessThan(-0.03);
    expect(s.map().width).toBeGreaterThan(300);
    expect(cardSheet(p, false, false)).toBeNull();
    expect(cardSheet({ ...p, finish: { ...p.finish, pressed: true } })).toBeNull();
  });

  it('is saved and opened again, on the card, on a piece and on a parked page; a card without them gets no key', () => {
    let p = card();
    expect(unpackProject(packProject(p, [])).project).not.toHaveProperty('pinches');
    const layer = createShapeLayer(p, 'circle', PAPER.red);
    layer.pinches = { v: 1, list: [pucker()] };
    p.layers = [layer];
    p.pinches = { v: 1, list: [crease(0.5)] };
    p.opening = { v: 1, fold: 'side', open: 'front', parked: {} };
    p = switchPage(p, 'inside-right');
    expect(p.pinches).toBeUndefined();
    p.pinches = { v: 1, list: [pucker(0.8)] };
    const back = unpackProject(packProject(p, [])).project;
    expect(back.pinches).toEqual(p.pinches);
    const front = switchPage(back, 'front');
    expect(front.pinches).toEqual({ v: 1, list: [crease(0.5)] });
    expect(front.layers[0].pinches).toEqual(layer.pinches);
  });

  it('leaves out what is no crease', () => {
    expect(normalizePinches({ v: 1, list: [{ kind: 'crease', x: 1, y: 1, x2: 1, y2: 1, much: 1, skill: 1, n: 1 }, null, { kind: 'fold' }] })).toBeUndefined();
    expect(normalizePinches({ v: 2, list: [pucker()] })).toBeUndefined();
    expect(normalizePinches({ v: 1, list: [{ ...pucker(), much: 7 }] })!.list[0].much).toBe(1);
  });
});
