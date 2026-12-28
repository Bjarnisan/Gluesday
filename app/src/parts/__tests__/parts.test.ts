/** "Make a card from a photo" (docs/AUTO_CARD.md): which parts are cut out, in which order they are glued, and where they lie. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import { pictureRect, framingOf } from '../../model/cardFraming';
import { CUT_TOOLS } from '../../model/cutTools';
import type { AssetMeta } from '../../model/types';
import { plainName } from '../find';
import { LOOKING, LOOKING_NO_CARD } from '../find';
import { asideOf, lastMade, placedAsInPhoto, rememberMade, START_LOOSE, START_TOOL } from '../makeCard';
import { backToFront } from '../order';
import { APART, apartStep, stepClock, TOGETHER, within } from '../progress';
import { rankParts, startCount, type PhotoPart, type Pick } from '../score';

const W = 160, H = 120;
type Box = [x0: number, y0: number, x1: number, y1: number];
const maskOf = (...boxes: Box[]): Uint8Array => {
  const m = new Uint8Array(W * H);
  for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y < y1; y++) m.fill(255, y * W + x0, y * W + x1);
  return m;
};
/** A photo with these things in it, each in a colour of its own with something to see on it. */
const photoOf = (...boxes: Box[]) => {
  const rgb = new Uint8Array(W * H * 3).fill(200);
  boxes.forEach(([x0, y0, x1, y1], k) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) rgb.set([(40 + 90 * k) % 256, ((x + y) % 8 < 4 ? 30 : 110) + 10 * k, (220 - 70 * k + 256) % 256], (y * W + x) * 3);
  });
  return { width: W, height: H, rgb, subject: null, longMm: 178 };
};
const part = (box: Box, name: string, named = 0.6): PhotoPart => ({ mask: maskOf(box), name, named, iou: 0.95 });

describe('which parts are cut out', () => {
  const child: Box = [20, 20, 55, 100], dog: Box = [80, 50, 115, 100], gift: Box = [125, 75, 150, 100], blob: Box = [0, 0, 160, 14];
  const photo = photoOf(child, dog, gift);

  it('people and animals first, then things; a wall or the sky never', () => {
    const r = rankParts(photo, [part(blob, ''), part(gift, 'gift box'), part(dog, 'dog'), part(child, 'child')]);
    const names = r.order.map((p) => r.parts[p.i].name);
    expect(names).toHaveLength(3);
    expect(names[2]).toBe('gift box');
    expect(names).not.toContain('');
    expect(r.start).toBeGreaterThanOrEqual(1);
    expect(r.start).toBeLessThanOrEqual(3);
  });

  it('a face or an ear is not cut out of somebody who is', () => {
    const r = rankParts(photo, [part(child, 'child'), part([30, 28, 45, 45], ''), part([22, 22, 27, 28], '')]);
    expect(r.order.map((p) => p.i)).toEqual([0]);
  });

  it('a hat lies on the child it is on, and is only taken after it', () => {
    const hat: Box = [22, 20, 53, 40];
    const r = rankParts(photoOf(child, hat), [part(hat, 'hat'), part(child, 'child')]);
    expect(r.order.map((p) => r.parts[p.i].name)).toEqual(['child', 'hat']);
  });

  it('what stands before or behind another thing goes before what stands by itself', () => {
    // (two of the same presents, one of them before the tree)
    const tree: Box = [10, 10, 70, 100], at: Box = [60, 70, 85, 105], alone: Box = [120, 70, 145, 105];
    const r = rankParts(photoOf(tree, at, alone), [part(alone, 'gift box'), part(at, 'gift box'), { ...part(tree, 'tree'), mask: maskOf([10, 10, 60, 100], [60, 10, 70, 70]) }]);
    const names = r.order.map((p) => p.i);
    expect(names).toHaveLength(3);
    expect(names.indexOf(1)).toBeLessThan(names.indexOf(0));
    expect(names.indexOf(2)).toBeLessThan(names.indexOf(0));
    expect(r.order.find((p) => p.i === 1)!.why.overlap).toBeGreaterThan(0.5);
    expect(r.order.find((p) => p.i === 0)!.why.overlap).toBe(0);
    // (and the slider still only ever adds one)
    expect(new Set(names).size).toBe(3);
  });

  it('the main subject is there even when there was no word for it', () => {
    const r = rankParts({ ...photo, subject: maskOf(child) }, []);
    expect(r.order).toHaveLength(1);
    expect(r.parts[r.order[0].i].name).toBe('subject');
  });

  it('nothing found: nothing to start with', () => {
    expect(rankParts(photo, [])).toMatchObject({ order: [], start: 0 });
  });

  it('starts with what is clearly worth it, at most eight, at least one', () => {
    const of = (...s: number[]) => startCount(s.map((score, i): Pick => ({ i, score, area: 0.1, why: { interest: 1, size: 1, whole: 1, cuttable: 1, edge: 1, overlap: 0 } })));
    expect(of(0.9, 0.8, 0.1)).toBe(2);
    expect(of(0.13)).toBe(1);
    expect(of(0.5, 0.22, 0.21, 0.2)).toBe(3);
    expect(of(...Array.from({ length: 12 }, () => 0.9))).toBe(8);
  });

  it('has a plain name for each', () => {
    expect(['child baby', 'gift box', 'subject', ''].map(plainName)).toEqual(['Child', 'Gift box', 'Main one', 'Cut-out']);
  });
});

describe('the order they are glued in', () => {
  const order = (masks: Uint8Array[], depth: Uint8Array | null = null) => backToFront({ width: W, height: H, masks, depth });

  it('what lies within another is on top of it', () => {
    const big = maskOf([20, 20, 120, 100]), small = maskOf([50, 40, 80, 70]);
    expect(order([small, big])).toEqual([1, 0]);
    expect(order([big, small])).toEqual([0, 1]);
  });

  it('what covers a corner of another is in front of it', () => {
    // (a sofa with a dog before its lower corner)
    const dog = maskOf([70, 60, 110, 110]), sofa = maskOf([20, 30, 70, 90], [70, 30, 110, 60]);
    expect(order([dog, sofa])).toEqual([1, 0]);
    expect(order([sofa, dog])).toEqual([0, 1]);
  });

  it('what lies across another and leaves it in two pieces is in front of it, also when it stands higher', () => {
    const across = maskOf([60, 20, 90, 75]), behind = maskOf([20, 40, 60, 100], [90, 40, 130, 100]);
    expect(order([across, behind])).toEqual([1, 0]);
    expect(order([behind, across])).toEqual([0, 1]);
  });

  it('what is known of the depth goes before any guess', () => {
    const left = maskOf([20, 30, 80, 90]), right = maskOf([80, 30, 140, 100]);
    const near = (which: Uint8Array) => Uint8Array.from(which, (v) => (v ? 200 : 60));
    expect(order([left, right], near(left))).toEqual([1, 0]);
    expect(order([left, right], near(right))).toEqual([0, 1]);
  });

  it('every part once, whatever they do', () => {
    const all = [maskOf([0, 0, 60, 60]), maskOf([50, 50, 120, 110]), maskOf([40, 20, 90, 70]), maskOf([130, 5, 150, 20]), new Uint8Array(W * H)];
    expect([...order(all)].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(order([])).toEqual([]);
  });
});

describe('the progress bar', () => {
  it('the steps of looking follow on each other, and none runs past its end', () => {
    const s = Object.values(LOOKING);
    expect(s[0].from).toBe(0);
    s.slice(1).forEach((x, i) => expect(x.from).toBe(s[i].to));
    for (const x of s) {
      expect(within(x, 0)).toBeCloseTo(x.from, 9);
      expect(within(x, x.seconds)).toBeGreaterThan(within(x, x.seconds / 2));
      expect(within(x, 600)).toBeLessThanOrEqual(x.to);
    }
    expect(s[s.length - 1].to).toBeLessThan(1);
  });
  describe('goes by the computer it is on', () => {
    afterEach(() => vi.unstubAllGlobals());
    /** One card from a photo where the steps take so long. -> how far the bar is just before each ends */
    const run = (took: Record<keyof typeof LOOKING, number>) => {
      let t = 0;
      const clock = stepClock(LOOKING, 'subject', () => t);
      const seen = (Object.keys(LOOKING) as (keyof typeof LOOKING)[]).map((k) => {
        const s = clock.next(k);
        t += took[k];
        return (within(s, took[k]) - s.from) / (s.to - s.from);
      });
      clock.done();
      return seen;
    };
    const slow = { photo: 0.4, subject: 12.5, close: 0.5, parts: 43 }; // (the owner's Snapdragon, 27 Dec)
    it('a slow computer: the long step moves to its end, also the first time', () => {
      let kept: string | null = null;
      vi.stubGlobal('localStorage', { getItem: () => kept, setItem: (_: string, x: string) => void (kept = x) });
      const first = run(slow)[3], next = run(slow);
      expect(first).toBeGreaterThan(0.75);
      expect(first).toBeLessThan(0.97);
      for (const s of next) expect(s).toBeCloseTo(0.85, 1);
    });
    it('no graphics card: the first card ever moves to its end without standing still', () => {
      vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
      let t = 0;
      const clock = stepClock(LOOKING, 'subject', () => t, (k) => LOOKING_NO_CARD[k]);
      const took = { photo: 0.1, subject: 5, close: 0.8, parts: 25 }; // (measured there, 28 Dec)
      for (const k of ['photo', 'subject', 'close'] as const) { clock.next(k); t += took[k]; }
      const s = clock.next('parts');
      // (it crept from 91 to 98 % for 38 s, when that step took 52)
      for (let at = 5; at <= 25; at += 5) expect(within(s, at) - within(s, at - 5)).toBeGreaterThan(0.02);
    });
    it('without a storage, or with nonsense in it, it goes by the usual times', () => {
      for (const getItem of [() => { throw new Error('blocked'); }, () => 'null', () => '{"parts":"7","subject":-3}', () => '{']) {
        vi.stubGlobal('localStorage', { getItem, setItem: () => { throw new Error('blocked'); } });
        const usual = Object.fromEntries(Object.entries(LOOKING).map(([k, s]) => [k, s.seconds])) as typeof slow;
        for (const s of run(usual)) expect(s).toBeCloseTo(0.85, 6);
      }
    });
  });
  it('says which layer it is at, and leaves room for putting the card together', () => {
    expect(apartStep({ share: 0.5, what: 'layer', layer: 2, of: 4 })).toEqual({ share: APART / 2, text: 'Drawing what is behind the pieces: layer 2 of 4' });
    expect(apartStep({ share: 0.1, what: 'loading', layer: 0, of: 4 }).text).toBe('Starting the picture generator');
    expect(apartStep({ share: 1, what: 'layer', layer: 4, of: 4 }).share).toBe(TOGETHER.from);
  });
});

describe('the next card starts as the last one was made', () => {
  afterEach(() => vi.unstubAllGlobals());
  const store = (kept: string | null) => {
    let v = kept;
    vi.stubGlobal('localStorage', { getItem: () => v, setItem: (_: string, x: string) => void (v = x) });
  };
  it('border, place and way of cutting', () => {
    store(null);
    expect(lastMade()).toEqual({ tool: START_TOOL, loose: START_LOOSE });
    rememberMade('scissors', { marginMm: 0, asideMm: 2.4 });
    expect(lastMade()).toEqual({ tool: 'scissors', loose: { marginMm: 0, asideMm: 2.4 } });
  });
  it('nonsense, or a storage that is blocked, gives the usual start', () => {
    for (const bad of ['{', 'null', '7', '{"tool":"spoon","marginMm":-1,"asideMm":"2"}', '{"marginMm":99}']) {
      store(bad);
      expect(lastMade(), bad).toEqual({ tool: START_TOOL, loose: START_LOOSE });
    }
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    rememberMade('scissors', START_LOOSE);
    expect(lastMade()).toEqual({ tool: START_TOOL, loose: START_LOOSE });
  });
});

describe('where a piece lies', () => {
  it('is ripped right along the outline, and no background where the rip strays', () => {
    const project = createProject(), photo = { id: 'p', width: 1000, height: 1400 } as AssetMeta;
    const cut = placedAsInPhoto(project, photo, 'mask', { x0: 400, y0: 300, x1: 700, y1: 800 }, 'Dog').look.cut!;
    expect(cut.tool).toBe('torn');
    expect(cut.marginMm).toBeLessThanOrEqual(0);
    expect(cut.marginFill).toBe('subject');
  });
  it('every other tool can be picked; scissors and knives stay inside the outline', () => {
    const project = createProject(), photo = { id: 'p', width: 1000, height: 1400 } as AssetMeta;
    for (const t of CUT_TOOLS) {
      const cut = placedAsInPhoto(project, photo, 'mask', { x0: 400, y0: 300, x1: 700, y1: 800 }, 'Dog', t.id).look.cut!;
      expect(cut).toMatchObject({ tool: t.id, marginFill: 'subject' });
      // (only the fire, which eats that much of it again, starts far out)
      expect(cut.marginMm).toBeLessThan(t.id === 'burned' ? 5 : 1.5);
      if (['scissors', 'knife', 'laser'].includes(t.id)) expect(cut.marginMm).toBeLessThan(0);
    }
  });
  it('a border is white paper round the outline, whatever it is cut with, and the print holds all of it', () => {
    const project = createProject(), photo = { id: 'p', width: 1000, height: 1400 } as AssetMeta, box = { x0: 400, y0: 300, x1: 700, y1: 800 };
    for (const t of CUT_TOOLS) {
      const none = placedAsInPhoto(project, photo, 'mask', box, 'Dog', t.id), wide = placedAsInPhoto(project, photo, 'mask', box, 'Dog', t.id, 4);
      expect(wide.look.cut).toMatchObject({ tool: t.id, marginFill: 'white' });
      expect(wide.look.cut!.marginMm).toBeCloseTo(none.look.cut!.marginMm! + 4, 9);
      const room = ((box.x0 - wide.crop!.x) * wide.sourceScale) / (project.canvas.dpi / 25.4);
      expect(room).toBeGreaterThan(4);
      // (still over the place it was cut from)
      expect(wide.transform.x - none.transform.x).toBeCloseTo((wide.crop!.x + wide.crop!.w / 2 - none.crop!.x - none.crop!.w / 2) * none.sourceScale, 4);
    }
  });
  it('each lands a little aside, every one another way, and never further than asked', () => {
    expect(START_LOOSE.marginMm).toBeGreaterThan(0);
    const all = Array.from({ length: 40 }, (_, i) => asideOf(i, 1.5)), far = all.map((a) => Math.hypot(a.x, a.y));
    expect(Math.min(...far)).toBeGreaterThan(0.8);
    expect(Math.max(...far)).toBeLessThanOrEqual(1.5);
    // all round, not all to one side
    for (const q of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) expect(all.some((a) => a.x * q[0] > 0 && a.y * q[1] > 0)).toBe(true);
    expect(asideOf(3, 1.5)).toEqual(asideOf(3, 1.5));
    expect(Math.hypot(asideOf(3, 0).x, asideOf(3, 0).y)).toBe(0);
  });
  it('covers the very place in the photo it was cut from', () => {
    const project = createProject();
    project.background.imageAssetId = 'photo';
    const photo = { id: 'photo', kind: 'image', width: 1600, height: 1000 } as unknown as AssetMeta;
    const l = placedAsInPhoto(project, photo, 'mask', { x0: 400, y0: 300, x1: 700, y1: 800 }, 'Dog');
    const r = pictureRect(1600, 1000, project.canvas.widthPx, project.canvas.heightPx, framingOf(project.background)), k = r.w / 1600;
    const crop = l.crop!;
    expect(l.sourceScale).toBeCloseTo(k, 6);
    expect(crop.x).toBeLessThanOrEqual(400);
    expect(crop.x + crop.w).toBeGreaterThanOrEqual(700);
    // the middle of what was cut out, on the card and in the photo printed on it
    expect(l.transform.x).toBeCloseTo(r.x + (crop.x + crop.w / 2) * k, 4);
    expect(l.transform.y).toBeCloseTo(r.y + (crop.y + crop.h / 2) * k, 4);
    expect(l.transform.rotation).toBe(0);
    // from the same printer as the card
    expect(l.look?.paper).toMatchObject({ type: 'matte-photo', printMode: 'photo', printFaults: 0 });
  });
});
