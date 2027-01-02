/** Gift wrap that was round something else (build/usedSheet.ts): each piece is cut from somewhere on a larger sheet, and the back shines through. */
import { beforeAll, describe, expect, it } from 'vitest';
import { engine } from '../../engine/Engine';
import { paintUsedSheet } from '../usedSheet';
import { createProject, createShapeLayer, NEW_PIECE_MARKS } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { USED_PRINTS, type UsedPrint } from '../../model/usedPrint';
import type { Layer, Project, ShapeLayer } from '../../model/types';
import { toNewestLook, olderLook } from '../../project/newestLook';
import { normalizeProject } from '../../project/zip';

const RED = [178, 44, 46];
/** A sheet of so many mm, at `mm` pixels to a mm, its first pixel at x, y mm. */
function painted(kind: UsedPrint, seed: number, o: { wide?: number; mm?: number; x?: number; y?: number; ground?: number[]; through?: number; roll?: number } = {}): { w: number; d: Uint8ClampedArray } {
  const { wide = 60, mm = 4, x = 0, y = 0, ground = RED, through = 0.02, roll = 1 } = o, w = Math.round(wide * mm), d = new Uint8ClampedArray(4 * w * w);
  for (let k = 0; k < d.length; k += 4) d.set([...ground, 255], k);
  paintUsedSheet(d, w, w, Math.round(x * mm), Math.round(y * mm), mm, { kind, seed, roll, through });
  return { w, d };
}
/** Shares of the sheet: full ink, the ground as it was, and what shines through: paler, but far from ink. */
function shares({ d }: { d: Uint8ClampedArray }): { ink: number; bare: number; ghost: number } {
  const n = d.length / 4, c = { ink: 0, bare: 0, ghost: 0 };
  for (let k = 0; k < d.length; k += 4) { const g = d[k + 1]; if (g > 185) c.ink++; else if (g <= RED[1] + 1) c.bare++; else if (g > RED[1] + 12 && g < RED[1] + 60) c.ghost++; }
  return { ink: c.ink / n, bare: c.bare / n, ghost: c.ghost / n };
}

describe('the sheet', () => {
  it.each(USED_PRINTS.filter((k) => k !== 'plain'))('%s: ink, ground, and the back shining through, a little paler than the ground', (kind) => {
    const all = { ink: 0, bare: 0, ghost: 0 }, N = 12;
    for (let seed = 1; seed <= N; seed++) { const s = shares(painted(kind, seed)); all.ink += s.ink / N; all.bare += s.bare / N; all.ghost += s.ghost / N; }
    expect(all.ink).toBeGreaterThan(0.06);
    expect(all.ink).toBeLessThan(0.55);
    expect(all.ghost).toBeGreaterThan(0.04);
    expect(all.bare).toBeGreaterThan(0.25);
  });

  it('two pieces are cut from two places, the same piece always from the same', () => {
    for (const kind of ['words', 'stars'] as const) {
      const [a, b] = [painted(kind, 1).d, painted(kind, 2).d];
      expect(painted(kind, 1).d).toEqual(a);
      let other = 0;
      for (let k = 1; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) > 60) other++;
      expect(other / (a.length / 4)).toBeGreaterThan(0.1);
    }
  });

  it('a print of a card shows what its preview shows: the same place at any size, and in a picture that begins elsewhere', () => {
    const small = painted('words', 7, { mm: 4 }), large = painted('words', 7, { mm: 12 }), part = painted('words', 7, { mm: 4, wide: 30, x: 20, y: 10 });
    let off = 0, n = 0;
    for (let y = 2; y < small.w; y += 3) for (let x = 2; x < small.w; x += 3, n++) {
      let sum = 0;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum += large.d[4 * ((3 * y + j) * large.w + 3 * x + i) + 1] / 9;
      if (Math.abs(small.d[4 * (y * small.w + x) + 1] - sum) > 30) off++;
    }
    expect(off / n).toBeLessThan(0.01);
    off = 0;
    for (let y = 0; y < part.w; y++) for (let x = 0; x < part.w; x++) if (Math.abs(part.d[4 * (y * part.w + x) + 1] - small.d[4 * ((y + 40) * small.w + x + 80) + 1]) > 3) off++;
    expect(off).toBeLessThan(20);
  });

  it('on white paper the print has a colour; thicker paper lets less through; nothing is nothing', () => {
    const white = [246, 243, 235], pale = painted('words', 4, { ground: white }).d;
    let dark = 0;
    for (let k = 0; k < pale.length; k += 4) if (pale[k + 1] < 140) dark++;
    expect(dark / (pale.length / 4)).toBeGreaterThan(0.05);
    const ghost = (through: number): number => { const { d } = painted('words', 4, { through }); let sum = 0; for (let k = 1; k < d.length; k += 4) if (d[k] < 120) sum += d[k] - RED[1]; return sum; };
    expect(ghost(0.2)).toBeGreaterThan(1.5 * ghost(0));
    const plain = painted('plain', 4).d;
    expect(plain.every((v, k) => v === [...RED, 255][k % 4])).toBe(true);
  });
});

describe('the roll', () => {
  /** How many separate things of ink there are on 60 x 60 mm, and how broad they are: twice their area over their edge, mm. */
  const things = (roll: number, seed: number, kind: UsedPrint = 'words'): { many: number; broad: number } => {
    const mm = 4, { w, d } = painted(kind, seed, { roll, mm }), on = Uint8Array.from({ length: w * w }, (_, k) => +(d[4 * k + 1] > 120));
    let many = 0, area = 0, edge = 0;
    for (let k = 0; k < on.length; k++) if (on[k]) { area++; for (const q of [k - 1, k + 1, k - w, k + w]) if (q >= 0 && q < on.length && !on[q]) edge++; }
    for (let k = 0; k < on.length; k++) if (on[k]) {
      many++;
      const todo = [k];
      on[k] = 0;
      while (todo.length) { const q = todo.pop()!; for (const n of [q - 1, q + 1, q - w, q + w]) if (n >= 0 && n < on.length && on[n]) { on[n] = 0; todo.push(n); } }
    }
    return { many, broad: (2 * area) / edge / mm };
  };

  it('repeats small things: many on one piece, and only now and then a roll with few large ones', () => {
    const rolls = Array.from({ length: 60 }, (_, r) => things(r, 5).many), few = rolls.filter((n) => n < 10).length;
    expect(rolls.filter((n) => n >= 12).length).toBeGreaterThan(45);
    expect(few).toBeGreaterThan(1);
    expect(few).toBeLessThan(15);
  }, 60000);

  it('two strips from one roll have letters of one size, two rolls do not', () => {
    const broad = Array.from({ length: 12 }, (_, r) => [1, 2, 3].map((seed) => things(r, seed).broad));
    for (const of of broad) expect(Math.max(...of) / Math.min(...of)).toBeLessThan(1.2);
    const mean = broad.map((of) => (of[0] + of[1] + of[2]) / 3);
    expect(Math.max(...mean) / Math.min(...mean)).toBeGreaterThan(1.25);
  }, 60000);

  it('what is pale on coloured wrap is duller than a white card, and has a little of its colour', () => {
    const light = (c: number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (const ground of [RED, [47, 125, 67], [47, 95, 160]]) {
      const { d } = painted('stripes', 2, { ground });
      let ink = ground;
      for (let k = 0; k < d.length; k += 4) if (light([d[k], d[k + 1], d[k + 2]]) > light(ink)) ink = [d[k], d[k + 1], d[k + 2]];
      // (white card stock is about 244)
      expect(light(ink)).toBeLessThan(222);
      expect(light(ink)).toBeGreaterThan(185);
      const most = ground.indexOf(Math.max(...ground)), least = ground.indexOf(Math.min(...ground)), plain = [229, 223, 207];
      expect(ink[most] - ink[least]).toBeGreaterThan(plain[most] - plain[least] + 8);
    }
  });
});

describe('a piece of gift wrap on a card', () => {
  beforeAll(() => { (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame ??= () => 0; engine.builder.setWorkers(false); });
  const p = createProject({ dpi: 150 }), of = (more: Partial<ShapeLayer>, paper: object = { type: 'wrapping' }): ShapeLayer => ({ ...createShapeLayer(p, 'heart', '#b22c2e'), id: 'a', seed: 5, look: { paper }, ...more }) as ShapeLayer;
  // (what is rubbed off at the corners has shades of its own: edgeWear.test.ts. Here the print is counted)
  const colours = async (l: Layer): Promise<number> => {
    const q = { ...p, layers: [l], rubbedAs: undefined } as Project;
    await engine.builder.ensure(q, l);
    const { data } = engine.renderInput(q).layers[0].built!.pieces[0].albedo, seen = new Set<number>();
    for (let k = 0; k < data.length; k += 4) if (data[k + 3] > 250) seen.add((data[k] >> 4) * 256 + (data[k + 1] >> 4) * 16 + (data[k + 2] >> 4));
    return seen.size;
  };

  it('a new shape has words on it, one from before is plain', async () => {
    expect(await colours(of({}))).toBeGreaterThan(4);
    expect(await colours(of({ usedV: undefined, id: 'b' }))).toBeLessThan(3);
    expect(await colours(of({ id: 'c' }, { type: 'wrapping', used: 'plain' }))).toBeLessThan(3);
    // (chosen on a piece from before, it is drawn)
    expect(await colours(of({ usedV: undefined, id: 'd' }, { type: 'wrapping', used: 'stars' }))).toBeGreaterThan(4);
  }, 60000);

  it('all of a card of one colour and print is from one roll; another colour, print or card is another', () => {
    const roll = (l: ShapeLayer, q: Project = p): number | undefined => resolveLook(q, l).paper.usedRoll, a = roll(of({}));
    expect(a).toBeDefined();
    expect(roll(of({ id: 'z', seed: 99, shape: 'star' }))).toBe(a);
    expect(roll(of({ fill: { kind: 'color', color: '#2f5fa0' } }))).not.toBe(a);
    expect(roll(of({}, { type: 'wrapping', used: 'stars' }))).not.toBe(a);
    expect(roll(of({}), { ...p, id: 'another' })).not.toBe(a);
    expect(roll(of({}, { type: 'construction' }))).toBeUndefined();
  });

  it('the trunk of a tree and its star are of another paper: nothing on them', async () => {
    const q = { ...p, layers: [of({ shape: 'tree', id: 'tree' })] } as Project;
    await engine.builder.ensure(q, q.layers[0]);
    const printed = engine.renderInput(q).layers[0].built!.pieces.map((b) => [b.key, b.look.paper.used]);
    expect(printed.filter(([, used]) => used).length).toBeGreaterThan(2);
    for (const [key, used] of printed) if (/trunk|star|top/.test(key!)) expect(used, key).toBeUndefined();
    expect(printed.some(([, used]) => !used)).toBe(true);
  }, 60000);

  it('it was crumpled a little when it came off, unless somebody says how much; other papers are left alone', () => {
    expect(resolveLook(p, of({})).paper).toMatchObject({ used: 'words', wrinkle: 0.16 });
    expect(resolveLook(p, of({}, { type: 'wrapping', wrinkle: 0 })).paper.wrinkle).toBe(0);
    const was = resolveLook(p, of({ usedV: undefined })).paper;
    expect(was.used).toBeUndefined();
    expect(was.wrinkle).toBeLessThan(0.1);
    for (const type of ['construction', 'newspaper', 'foil']) expect(resolveLook(p, of({}, { type })).paper).toEqual(resolveLook(p, of({ usedV: undefined }, { type })).paper);
  });

  it('is saved and opened; an odd value is dropped; an old piece brought up to date stays plain', () => {
    expect(NEW_PIECE_MARKS.usedV).toBe(1);
    const again = (l: object): ShapeLayer => normalizeProject({ ...p, layers: [l as Layer] }).layers[0] as ShapeLayer;
    expect(again(of({})).usedV).toBe(1);
    for (const used of USED_PRINTS) expect(again(of({}, { type: 'wrapping', used })).look.paper?.used).toBe(used);
    expect(again(of({}, { type: 'wrapping', used: 'dots' })).look.paper?.used).toBeUndefined();
    expect('usedV' in again({ ...of({}), usedV: 2 })).toBe(false);
    const old = { ...p, layers: [of({ usedV: undefined })] }, now = toNewestLook(old).layers[0] as ShapeLayer;
    expect(olderLook(old).items).toEqual([]);
    expect([now.usedV, now.look.paper?.used]).toEqual([1, 'plain']);
    expect(resolveLook(p, now).paper.wrinkle).toBe(resolveLook(p, old.layers[0]).paper.wrinkle);
  });
});
