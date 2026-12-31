import { describe, expect, it } from 'vitest';
import { bounds, pointInRing, signedArea, type Ring } from '../../geometry/polygon';
import { rasterizeCoverage } from '../../geometry/raster';
import { drawnShape } from '../../model/cardShapes';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { cutSizeMm, defaultOptions, describePlan, planExport } from '../choices';
import { cutRings, fillOut, nearestSeed, roomIn, runOn, type Pixels } from '../outline';
import { makePdfDoc } from '../pdf';

/** A red disc with a blue right half, see-through beside it, and a round hole. */
function disc(size = 200, r = 70, hole = 15): Pixels {
  const data = new Uint8ClampedArray(4 * size * size), c = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x + 0.5 - c, y + 0.5 - c), i = 4 * (y * size + x);
    if (d > r || d < hole) continue;
    data.set(x < c ? [200, 0, 0, 255] : [0, 0, 200, 255], i);
  }
  return { data, width: size, height: size };
}
const at = (p: Pixels, x: number, y: number) => [...p.data.slice(4 * (y * p.width + x), 4 * (y * p.width + x) + 4)];

describe('where to cut', () => {
  it('goes round the card and round the hole in it, where they are', () => {
    const rings = cutRings(disc(), 10);
    expect(rings).toHaveLength(2);
    const [outer, inner] = rings.map((r) => ({ b: bounds([r]), a: signedArea(r) })).sort((a, b) => Math.abs(b.a) - Math.abs(a.a));
    expect(outer.b.maxX - outer.b.minX).toBeCloseTo(140, -0.5);
    expect(Math.abs(outer.a)).toBeGreaterThan(0.98 * Math.PI * 70 ** 2);
    expect(Math.abs(inner.a)).toBeLessThan(1.05 * Math.PI * 15 ** 2);
    expect(Math.sign(inner.a)).toBe(-Math.sign(outer.a));
  });

  it('leaves out crumbs nobody would cut', () => {
    const p = disc();
    for (let y = 5; y < 10; y++) for (let x = 5; x < 10; x++) p.data.set([0, 0, 0, 255], 4 * (y * 200 + x));
    expect(cutRings(p, 10)).toHaveLength(2);
  });
});

describe('a piece that sticks out over the edge', () => {
  const K = 4, RED = [180, 30, 40], BLUE = [40, 110, 180];
  /** A red card of 50 x 70 mm with a blue star lying at (x, y) mm, as the render gives it, and what of it is card and what is star. */
  function page(kind: 'circle' | 'heart' | null, x: number, y: number): { p: Pixels; card: Uint8Array; star: Uint8Array } {
    const room = 20, w = (50 + 2 * room) * K, h = (70 + 2 * room) * K, on = (r: Ring[]): Uint8Array => Uint8Array.from(rasterizeCoverage(r.map((q) => q.map(([a, b]) => [a + room * K, b + room * K])), w, h), (v) => (v > 0.5 ? 1 : 0));
    const card = on(kind ? drawnShape({ v: 1, kind }, 50 * K, 70 * K, K).rings : [[[0, 0], [50 * K, 0], [50 * K, 70 * K], [0, 70 * K]]]);
    const star = on([Array.from({ length: 10 }, (_, i) => { const a = (Math.PI * (i - 2.5)) / 5, r = (i % 2 ? 6 : 13) * K; return [x * K + r * Math.cos(a), y * K + r * Math.sin(a)]; })]);
    const data = new Uint8ClampedArray(4 * w * h);
    for (let i = 0; i < w * h; i++) if (card[i] || star[i]) data.set([...(star[i] ? BLUE : RED), 255], 4 * i);
    return { p: { data, width: w, height: h }, card, star };
  }

  for (const [name, kind, x, y] of [['the side of a straight card', null, 50, 35], ['a corner', null, 50, 0], ['a round card', 'circle', 47, 28], ['a heart', 'heart', 47, 25]] as const)
    it(`${name}: one line round both, and 3 mm of colour, the card's beside the card and the piece's beside the piece`, () => {
      const { p, card, star } = page(kind, x, y), rings = cutRings(p, K), both = card.reduce((n, v, i) => n + (v || star[i] ? 1 : 0), 0);
      expect(rings).toHaveLength(1);
      expect(Math.abs(signedArea(rings[0])) / both).toBeCloseTo(1, 2);
      const pad = 3 * K, g = runOn(p, pad, 3, K), seeds = [card, star].map((m) => nearestSeed(m, p.width, p.height));
      for (let j = 0; j < p.height; j++) for (let i = 0; i < p.width; i++) {
        const n = j * p.width + i;
        if (card[n] || star[n]) continue;
        const [toCard, toStar] = seeds.map((s) => Math.hypot((s[n] % p.width) - i, Math.floor(s[n] / p.width) - j) / K), c = at(g, i + pad, j + pad).slice(0, 3);
        const want = Math.min(toCard, toStar) > 3.3 ? [255, 255, 255] : Math.min(toCard, toStar) > 2.7 || Math.abs(toCard - toStar) < 1.5 ? null : toCard < toStar ? RED : BLUE;
        if (want && c.join() !== want.join()) expect.fail(`${c.join()} at ${i / K - 20}, ${j / K - 20} mm: ${toCard} mm from the card, ${toStar} from the piece`);
      }
    });
});

describe('colour that runs on past the cut', () => {
  const p = disc(), grown = runOn(p, 20, 2, 10);

  it('is the colour of the nearest edge, as far as asked, and white after that', () => {
    expect([grown.width, grown.height]).toEqual([240, 240]);
    // 1 mm beside the left and the right edge
    expect(at(grown, 120 - 80, 120)).toEqual([200, 0, 0, 255]);
    expect(at(grown, 120 + 80, 120)).toEqual([0, 0, 200, 255]);
    // 2.5 mm beside it: paper
    expect(at(grown, 120 + 96, 120)).toEqual([255, 255, 255, 255]);
    // the hole is cut out too: it is filled from its own rim
    expect(at(grown, 120 - 5, 120)).toEqual([200, 0, 0, 255]);
  });

  it('does not touch the card itself', () => {
    for (let y = 0; y < 200; y += 7) for (let x = 0; x < 200; x += 7) if (p.data[4 * (y * 200 + x) + 3] === 255) expect(at(grown, x + 20, y + 20)).toEqual(at(p, x, y));
  });

  it('finds the nearest seed to a hair, also over a long way', () => {
    const w = 90, h = 70, seed = new Uint8Array(w * h), list: [number, number][] = [[3, 4], [80, 10], [40, 66], [41, 30]];
    for (const [x, y] of list) seed[y * w + x] = 1;
    const got = nearestSeed(seed, w, h);
    for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
      const s = got[y * w + x], d = Math.hypot((s % w) - x, Math.floor(s / w) - y);
      expect(d).toBeLessThan(Math.min(...list.map(([a, b]) => Math.hypot(a - x, b - y))) + 0.5);
    }
    expect(nearestSeed(new Uint8Array(6), 3, 2)).toEqual(new Int32Array(6).fill(-1));
  });

  it('a light goes on beside the card, and a picture with nothing in it stays as it is', () => {
    const q = disc();
    fillOut(q);
    expect(at(q, 2, 100)).toEqual([200, 0, 0, 255]);
    const none: Pixels = { data: new Uint8ClampedArray(16), width: 2, height: 2 };
    fillOut(none);
    expect([...none.data]).toEqual(new Array(16).fill(0));
  });
});

describe('the plan of a card with a shape', () => {
  const card = (over: Partial<Project['background']> = {}): Project => {
    const p = createProject();
    return { ...p, background: { ...p.background, ...over } };
  };
  const heart = card({ shape: { v: 1, kind: 'heart' } });

  it('a plain rectangle is planned as it always was', () => {
    for (const choice of ['home', 'shop'] as const) expect(planExport(card(), choice, defaultOptions(choice, card())).outline).toBeNull();
  });

  it('at home it is printed in its shape, with a line, and says how large that is', () => {
    const plan = planExport(heart, 'home', defaultOptions('home', heart)), [w, h] = cutSizeMm(heart);
    expect(plan.project.background.shape?.kind).toBe('heart');
    expect(plan.outline).toMatchObject({ line: true, runMm: 3 });
    expect(h).toBeLessThan(150);
    expect(plan.widthMm).toBeCloseTo(w + 6, 5);
    expect(describePlan(heart, plan)).toContain(`${Math.round(w)} × ${Math.round(h)} mm`);
    expect(describePlan(heart, plan)).toContain('Then cut along the thin line');
  });

  it('a print shop gets the line as a line, or none', () => {
    const o = defaultOptions('shop', heart);
    expect(planExport(heart, 'shop', o)).toMatchObject({ paper: null, outline: { line: true, runMm: 3 } });
    expect(planExport(heart, 'shop', { ...o, bleed: false, marks: false }).outline).toMatchObject({ line: false, runMm: 0 });
    // (a picture has no line in it, so nothing is said of a pink one)
    expect(describePlan(heart, planExport(heart, 'shop', { ...o, format: 'png' }))).not.toContain('pink');
  });

  it('folded it is one outline over both halves, held together at the fold: a line to cut along at home, a path for a machine', () => {
    const plan = (choice: 'home' | 'shop', more = {}) => planExport(heart, choice, { ...defaultOptions(choice, heart), make: 'folded', format: 'pdf', ...more });
    const home = plan('home', { message: 'With love' }), { shape, layout, front, message, lines } = home.paper!;
    expect(home.project.background.shape!.leaf).toEqual({ fold: 'side', page: 'front' });
    expect(shape).toMatchObject({ runMm: 3, line: true });
    expect(shape!.cuts).toHaveLength(1);
    // as far to the left of the fold as to the right of it
    const b = bounds(shape!.cuts), fold = layout!.flat.x + layout!.flat.w / 2;
    expect(fold).toBeCloseTo(front.x);
    expect(b.maxX - fold).toBeCloseTo(fold - b.minX);
    // no marks to cut a rectangle by, only those of the fold
    expect(lines.every((l) => l.dashed)).toBe(true);
    // the words stand inside the heart, not across its notch
    const r = message!.room!, own = shape!.cuts[0];
    for (const x of [r.x + 1, r.x + r.w - 1]) for (const y of [r.y + 1, r.y + r.h - 1]) expect(pointInRing(front.x + x, front.y + y, own)).toBe(true);
    expect(describePlan(heart, home)).toMatch(/in its shape.*Fold at the dashed marks first.*not along the fold/s);
    const shop = plan('shop');
    expect(shop.paper!.shape).toMatchObject({ runMm: 3, line: false });
    expect(describePlan(heart, shop)).toContain('CutContour');
    expect(plan('shop', { marks: false, bleed: false }).paper!.shape).toEqual({ cuts: [], runMm: 0, line: false });
    // a coloured card: the empty pages are the same paper seen from their side
    const red = { ...heart, background: { ...heart.background, color: '#b3202c' } }, faces = planExport(red, 'home', { ...defaultOptions('home', red), make: 'folded', format: 'pdf' }).faces!;
    expect(faces.back!.background.shape!.leaf!.page).toBe('back');
    expect(faces.insideLeft!.background.shape!.leaf!.page).toBe('inside-left');
  });
  it('finds room for words in an outline', () => {
    expect(roomIn([[[0, 0], [90, 0], [90, 60], [0, 60]]])).toMatchObject({ x: 0, y: 0, w: 90, h: 60 });
    expect(roomIn([])).toBeNull();
  });
  it('a photo print is a picture of the shape', () => {
    const photo = planExport(heart, 'photo', defaultOptions('photo', heart));
    expect(photo.project.background.shape?.kind).toBe('heart');
    expect(photo.outline).toBeNull();
  });
});

describe('the cutting line in a PDF', () => {
  const page = { widthMm: 50, heightMm: 40, pictures: [] };
  const text = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

  it('is a closed path in a colour of its own named CutContour', () => {
    const pdf = text(makePdfDoc([{ ...page, cuts: [[[10, 10], [40, 10], [25, 30]]] }]));
    expect(pdf).toContain('/Separation /CutContour /DeviceCMYK');
    // 10 mm from the left and 10 mm from the top of a page 40 mm high
    expect(pdf).toMatch(/28\.346 85\.039 m\n113\.386 85\.039 l\n70\.866 28\.346 l\nh\nS/);
    // the table at the end still points at every object
    const from = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    const rows = pdf.slice(from).match(/^\d{10} 00000 n /gm)!;
    rows.forEach((row, i) => expect(pdf.slice(parseInt(row, 10)).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it('a page without one is written as it always was', () => {
    expect(text(makePdfDoc([page]))).not.toMatch(/CutContour|ColorSpace <<|ExtGState/);
    expect(makePdfDoc([{ ...page, cuts: [] }])).toEqual(makePdfDoc([page]));
  });
});
