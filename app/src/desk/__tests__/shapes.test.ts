import { describe, expect, it } from 'vitest';
import type { CutToolId, Vec2 } from '../../model/types';
import { CUT_TOOLS } from '../../model/cutTools';
import { laserSetupLite } from '../../cut/laser';
import { area, type Ring } from '../../geometry/polygon';
import { boxOf, compactOutline, growBox, paperArea, ripPiece, splitWaste, unpackOutline } from '../geometry';
import { cutScraps, discardScraps, linerScraps, tapeScraps, type CutSource } from '../shapes';
import type { DiscardEvent, ScrapShape } from '../types';
import { lineDist, round, star } from './fixtures';

const src = (tool: CutToolId, more: Partial<CutSource> = {}): CutSource => ({ tool, paper: { t: 'cardstock', c: '#c03030', g: 0.4 }, out: compactOutline([star(), round(4)]), sheet: null, ...more });
const ev = (n = 1, sd = 1234 + n * 7919) => ({ id: `s${n}`, sd });
const at = (s: number) => ({ cutting: s, tidiness: s });
const LADDER = [0, 0.25, 0.5, 0.75, 1];
/** Points of a scrap back in the frame of the piece. */
const inPiece = (s: ScrapShape, ring = 0): Vec2[] => s.rings[ring].map(([x, y]) => [x + s.off[0], y + s.off[1]]);

describe('DOC-188 every cut leaves its real leftovers', () => {
  it('the bits together are the cut band: area within 2 % (in fact exact), for every bit count and seed', () => {
    for (let seed = 1; seed < 60; seed++) {
      const o = star(12 + seed, 60 + seed);
      const sheet = growBox(boxOf([o]), 4 + (seed % 20));
      const band = (sheet.x1 - sheet.x0) * (sheet.y1 - sheet.y0) - area(o);
      const bits = splitWaste(o, sheet, 1 + (seed % 15), seed);
      expect(bits.length).toBeGreaterThan(0);
      expect(Math.abs(bits.reduce((s, b) => s + area(b.ring), 0) / band - 1)).toBeLessThan(0.02);
    }
  });

  it('every tool leaves what that tool really leaves', () => {
    const kinds = (t: CutToolId, s = 0) => new Set(Array.from({ length: 12 }, (_, i) => cutScraps(ev(i + 1), src(t), at(s))).flat().map((x) => x.kind));
    for (const t of CUT_TOOLS) expect(kinds(t.id).size, t.id).toBeGreaterThan(0);
    expect(kinds('scissors')).toContain('snip');
    expect(kinds('scissors')).toContain('hole');
    expect(kinds('torn')).toContain('strip');
    expect(kinds('knife')).toContain('sheet');
    expect(kinds('knife')).toContain('sliver');
    expect(kinds('burned')).toContain('char');
    expect(kinds('burned')).toContain('ash');
    expect(kinds('laser')).toContain('sheet');
    expect(kinds('laser')).not.toContain('snip');
  });

  it('letter counters drop out of lettering, and long lettering stays inside the limit of bits', () => {
    const one = compactOutline([star(5, 40), round(1.2)])[0];
    const s = cutScraps(ev(), src('scissors', { out: Array.from({ length: 40 }, () => one) }), at(1));
    expect(s.filter((x) => x.kind === 'hole')).toHaveLength(40);
    expect(s.filter((x) => x.kind === 'snip').length).toBeLessThanOrEqual(48);
  });

  it('deletes leave the piece, two halves, a ball, letters or a wad; tape leaves ends and wads', () => {
    const base: DiscardEvent = { ...ev(), k: 'discard', of: 'a', how: 'aside', tool: 'scissors', paper: { t: 'printer' }, out: compactOutline([star()]) };
    const total = paperArea(unpackOutline(base.out)[0]);
    expect(discardScraps(base).map((s) => s.kind)).toEqual(['piece']);
    const halves = discardScraps({ ...base, how: 'ripped' });
    expect(halves.map((s) => s.kind)).toEqual(['half', 'half']);
    // (where the tear meets a hollow of the outline a crumb of paper is lost, as it is in life)
    expect(Math.abs((halves[0].area + halves[1].area) / total - 1)).toBeLessThan(0.005);
    const ball = discardScraps({ ...base, how: 'ball' });
    expect(ball.map((s) => s.kind)).toEqual(['ball']);
    expect(ball[0].area).toBeLessThan(total * 0.2);
    expect(discardScraps({ ...base, how: 'scattered', out: [...base.out, ...base.out, ...base.out] }).map((s) => s.kind)).toEqual(['letter', 'letter', 'letter']);
    const tape = { k: 'tape' as const, of: 't', tape: 'washi' as const, c: '#88aa44', w: 15, l: 60 };
    expect(tapeScraps({ ...ev(), ...tape, what: 'wad' }, at(0.5)).map((s) => s.kind)).toEqual(['wad']);
    expect(tapeScraps({ ...ev(), ...tape, what: 'end' }, at(0)).map((s) => s.kind)).toEqual(['tape-end']);
  });

  it('ripped halves fit: both have the same torn line', () => {
    const [a, b] = ripPiece([star()], 5);
    const key = (p: Vec2) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
    const mine = new Set(star().map(key));
    const torn = (h: Ring[]) => h[0].map(key).filter((k) => !mine.has(k));
    expect(torn(a).length).toBeGreaterThan(10);
    expect(new Set(torn(a))).toEqual(new Set(torn(b)));
  });
});

describe('DOC-189 / DOC-190 offcuts match their piece', () => {
  it('the cut edge of the bits is the edge of the piece, point for point, and all of it', () => {
    for (const s of LADDER) {
      const source = src('scissors');
      const outer = unpackOutline(source.out)[0][0];
      const used = new Set<number>();
      for (const b of cutScraps(ev(3), source, at(s)).filter((x) => x.kind === 'snip')) {
        const span = b.edge.span;
        if (typeof span === 'string') throw new Error('a snip knows which part is the cut');
        const pts = inPiece(b, span.ring);
        for (let i = span.from; i <= span.to; i++) {
          // (extra points may lie between the corners of the piece, never beside its line)
          outer.forEach((p, k) => void (Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]) < 1e-6 && used.add(k)));
          expect(lineDist(pts[i], outer)).toBeLessThan(1e-6);
        }
      }
      expect(used.size).toBe(outer.length);
    }
  });

  it('they are the same paper with the same grain, seen from the waste side', () => {
    for (const x of cutScraps(ev(), src('torn'), at(0.5)).filter((s) => s.kind === 'strip')) {
      expect(x.paper).toEqual({ t: 'cardstock', c: '#c03030', g: 0.4 });
      expect(x.edge.side).toBe('waste');
      expect(x.edge.tool).toBe('torn');
    }
  });

  it('the bits of a photo cover the rest of the photo, so they can carry the rest of the print', () => {
    const pic = { a: 'photo', crop: [0, 0, 900, 700] as [number, number, number, number], w: 90, h: 70 };
    const s = cutScraps(ev(), src('scissors', { paper: { t: 'glossy-photo', pic }, sheet: { x0: -45, y0: -35, x1: 45, y1: 35 } }), at(0.5)).filter((x) => x.kind === 'snip');
    const b = boxOf(s.map((x) => inPiece(x)));
    expect(b.x0).toBeLessThanOrEqual(-45);
    expect(b.x1).toBeGreaterThanOrEqual(45);
    expect(b.y1).toBeGreaterThanOrEqual(35);
    expect(s.every((x) => x.paper.pic === pic)).toBe(true);
  });
});

describe('DOC-197 laser waste', () => {
  it('the holes of the skeleton are the piece plus one kerf, all round', () => {
    for (const s of LADDER) {
      const e = ev(4);
      const source = src('laser', { out: compactOutline([round(20)]) });
      const kerf = laserSetupLite(s, 'cardstock', e.sd).kerfMm;
      const sheet = cutScraps(e, source, at(s)).find((x) => x.kind === 'sheet')!;
      const piece = unpackOutline(source.out)[0][0];
      for (const p of inPiece(sheet, 1)) expect(Math.abs(lineDist(p, piece) - kerf)).toBeLessThan(0.02);
      expect(area(sheet.rings[1])).toBeGreaterThan(area(piece));
      expect(kerf).toBeGreaterThan(0.05);
    }
  });
  it('the heat band and the smoke are on the waste side; a knife leaves neither', () => {
    const sheet = cutScraps(ev(), src('laser'), at(0.5)).find((x) => x.kind === 'sheet')!;
    expect(sheet.edge.side).toBe('waste');
    expect(sheet.edge.heatMm).toBeGreaterThan(0);
    expect(sheet.edge.smoke).not.toBeNull();
    const knife = cutScraps(ev(), src('knife'), at(0.5)).find((x) => x.kind === 'sheet')!;
    expect(knife.edge.heatMm).toBe(0);
    expect(knife.edge.smoke).toBeNull();
  });
  it('letters lie side by side in one skeleton: no hole overlaps another', () => {
    const one = compactOutline([star(6, 40)])[0];
    const sheet = cutScraps(ev(), src('laser', { out: Array.from({ length: 9 }, () => one) }), at(0.5)).filter((x) => x.kind === 'sheet');
    expect(sheet).toHaveLength(1);
    const boxes = sheet[0].rings.slice(1).map((r) => boxOf([r]));
    expect(boxes).toHaveLength(9);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true)));
  });
});

describe('DOC-198 sticker backings', () => {
  it('a die-cut liner is the sticker and a margin; a kiss-cut one is a piece of sheet with the gap', () => {
    const out = compactOutline([round(15)]);
    const [die] = linerScraps(ev(), { clear: false, out }, false);
    expect(die.kind).toBe('liner');
    expect(die.rings).toHaveLength(1);
    for (const [x, y] of die.rings[0]) expect(Math.hypot(x, y)).toBeCloseTo(16.5, 0);
    const [kiss] = linerScraps(ev(), { clear: true, out }, true);
    expect(kiss.rings).toHaveLength(2);
    expect(kiss.clear).toBe(true);
    expect(die.clear).toBeUndefined();
  });
});

describe('DOC-186 / DOC-193 amount by skill', () => {
  const many = (s: number) => Array.from({ length: 200 }, (_, i) => cutScraps(ev(i + 1), src('scissors'), at(s))).flat();
  it('low skill: fewer and bigger bits, more spoilt tries; high skill: many small ones', () => {
    const [low, high] = [many(0), many(1)];
    const snips = (l: ScrapShape[]) => l.filter((x) => x.kind === 'snip');
    const mean = (l: ScrapShape[]) => l.reduce((a, x) => a + x.area, 0) / l.length;
    expect(snips(high).length).toBeGreaterThan(snips(low).length * 2.5);
    expect(mean(snips(low))).toBeGreaterThan(mean(snips(high)) * 4);
    expect(low.filter((x) => x.kind === 'ball').length).toBeGreaterThan(50);
    expect(high.filter((x) => x.kind === 'ball')).toHaveLength(0);
  });
  it('the same work leaves clearly more paper on the desk at low skill, step by step', () => {
    const paper = LADDER.map((s) => many(s).reduce((a, x) => a + x.area, 0));
    for (let i = 1; i < paper.length; i++) expect(paper[i]).toBeLessThan(paper[i - 1]);
    expect(paper[0]).toBeGreaterThan(paper[4] * 2);
  });
});
