import { describe, expect, it } from 'vitest';
import type { CutToolId } from '../../model/types';
import { clearZoneMm } from '../../render/workSurface';
import { compactOutline } from '../geometry';
import { decideDiscard, discardChances, moodFrom } from '../discard';
import { TIDY_SCATTER_MM, placeScrap } from '../place';
import { discardScraps, cutScraps, filmScraps, specksScraps, tapeScraps, type CardBounds } from '../shapes';
import { placedRings } from '../scene';
import type { DiscardManner, PlacedScrap, ScrapShape } from '../types';
import { star } from './fixtures';

const LADDER = [0, 0.25, 0.5, 0.75, 1];
const card = (w = 127, h = 177.8, hand: 'left' | 'right' = 'right'): CardBounds => ({ w, h, clearMm: clearZoneMm(w, h), hand });
const TOOLS: CutToolId[] = ['scissors', 'knife', 'laser', 'torn', 'burned', 'folded'];
function everything(seed: number, s: number): ScrapShape[] {
  const skills = { cutting: s, tidiness: s };
  const paper = { t: 'cardstock' as const };
  const out = compactOutline([star(8 + (seed % 60)), star(2)]);
  const id = (n: number) => ({ id: `s${n}`, sd: seed * 31 + n });
  const hows: DiscardManner[] = ['aside', 'ripped', 'ball', 'scattered', 'wad'];
  return [
    ...TOOLS.flatMap((tool, i) => cutScraps(id(i + 1), { tool, paper, out, sheet: null }, skills)),
    ...hows.flatMap((how, i) => discardScraps({ ...id(20 + i), k: 'discard', of: 'x', how, tool: 'scissors', paper, out, far: 1 })),
    ...tapeScraps({ ...id(30), k: 'tape', of: 't', what: 'end', tape: 'duct', c: '#888888', w: 48, l: 90 }, skills),
  ];
}
const put = (s: ScrapShape, skill: number, c: CardBounds, tidied = false): PlacedScrap => ({ ...s, ...placeScrap(s, skill, c, tidied), z: 0, tidied });

describe('DOC-192 scraps never cover the card', () => {
  it('no point of any paper scrap is on the card or in the clear zone: every kind, skill, hand, card size, tidied or not', () => {
    let n = 0;
    for (const c of [card(), card(177.8, 127), card(60, 60), card(297, 420), card(127, 177.8, 'left')])
      for (const s of LADDER)
        for (let seed = 1; seed <= 12; seed++)
          for (const shape of everything(seed, s))
            for (const tidied of [false, true]) {
              n++;
              const ring = placedRings(put(shape, s, c, tidied))[0];
              // (outside the ring means: the whole outline is on one side of it)
              const z = c.clearMm - 1e-6;
              const clear = ring.every(([x]) => x >= c.w + z) || ring.every(([x]) => x <= -z) || ring.every(([, y]) => y >= c.h + z) || ring.every(([, y]) => y <= -z);
              expect(clear, `${shape.kind} ${shape.key}`).toBe(true);
            }
    expect(n).toBeGreaterThan(5000);
  });
  it('the clear zone of a 5 x 7 is 12.4 mm', () => expect(card().clearMm).toBeCloseTo(12.43, 1));
  it('films and specks may reach the edge of the card, never onto it, whatever a file says', () => {
    const c = card();
    const on = (d: [number, number, number][]) => d.filter(([x, y, r]) => Math.max(-x, x - c.w, -y, y - c.h) < r - 1e-6 && x > -r && x < c.w + r && y > -r && y < c.h + r && !(x < 0 && y < 0) && !(x > c.w && y > c.h) && !(x < 0 && y > c.h) && !(x > c.w && y < 0));
    const wild = Array.from({ length: 300 }, (_, i) => ((i * 7919) % 5200) - 600);
    for (const shape of filmScraps({ id: 's1', sd: 5, k: 'film', glue: 'pva', discs: wild.map((v, i) => (i % 3 === 2 ? Math.abs(v % 90) : v)), drip: true }, { cutting: 0, tidiness: 0 }, c)) {
      expect(shape.discs!.length).toBeGreaterThan(5);
      expect(on(shape.discs!)).toEqual([]);
    }
    for (let dir = 0; dir < 360; dir += 45) {
      const [s] = specksScraps({ id: 's1', sd: dir + 1, k: 'specks', c: '#ffcc00', n: 300, dir }, c);
      expect(s.discs!.length).toBeGreaterThan(250);
      expect(on(s.discs!)).toEqual([]);
    }
  });
});

describe('DOC-193 mess by skill, calibrated', () => {
  /** Root mean square distance of small bits from their own middle. */
  const scatter = (s: number): number => {
    const c = card();
    const pts = Array.from({ length: 900 }, (_, i): [number, number] => {
      const shape: ScrapShape = { ...cutScraps({ id: 's1', sd: i }, { tool: 'scissors', paper: { t: 'printer' }, out: compactOutline([star(5)]), sheet: null }, { cutting: 1, tidiness: s })[0], seed: i * 101 + 3 };
      const p = placeScrap(shape, s, c, false);
      return [p.x, p.y];
    });
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return Math.sqrt(pts.reduce((a, p) => a + (p[0] - mx) ** 2 + (p[1] - my) ** 2, 0) / pts.length);
  };
  it('messy / tidy is 5 +- 1 and average / tidy 2.4 +- 0.5', () => {
    const tidy = scatter(0.75), avg = scatter(0.5), messy = scatter(0);
    expect(messy / tidy).toBeGreaterThan(4);
    expect(messy / tidy).toBeLessThan(6);
    expect(avg / tidy).toBeGreaterThan(1.9);
    expect(avg / tidy).toBeLessThan(2.9);
    expect(tidy).toBeLessThan(TIDY_SCATTER_MM * 2.2);
  });
  it('tidy makers stack their sheets, messy ones leave them face up or down as they fell', () => {
    const c = card();
    const sheets = (s: number) => Array.from({ length: 300 }, (_, i) => placeScrap({ ...cutScraps({ id: 's1', sd: i }, { tool: 'knife', paper: { t: 'printer' }, out: compactOutline([star(12)]), sheet: null }, { cutting: s, tidiness: s })[0], seed: i * 7 }, s, c, false));
    const piled = (s: number) => sheets(s).filter((p) => p.x < 0 && Math.abs(p.rot) < 0.06 && p.y < 60).length / 300;
    const down = (s: number) => sheets(s).filter((p) => p.faceDown).length / 300;
    expect(piled(1)).toBeGreaterThan(0.95);
    expect(piled(0)).toBeLessThan(0.1);
    expect(down(0)).toBeGreaterThan(0.4);
    expect(down(1)).toBeLessThan(0.08);
  });
  it('drips and torn-off tape ends come from messy hands only', () => {
    const c = card();
    const drips = (s: number) => Array.from({ length: 100 }, (_, i) => filmScraps({ id: 's1', sd: i, k: 'film', glue: 'pva', drip: true }, { cutting: s, tidiness: s }, c)).flat().reduce((a, x) => a + x.discs!.length, 0) / 100;
    expect(drips(0)).toBeGreaterThan(3);
    expect(drips(0.5)).toBeGreaterThan(0.2);
    expect(drips(1)).toBe(0);
  });
});

describe('DOC-195 how a deleted piece is got rid of', () => {
  const N = 4000;
  const share = (skill: number, mood: number, how: DiscardManner, more = {}) =>
    Array.from({ length: N }, (_, i) => decideDiscard({ skill, glued: false, thicknessMm: 0.1, mood, parts: 1, seed: (i * 2654435761) >>> 0, ...more })).filter((d) => d.how === how).length / N;
  it('a fed-up Weekend crafter crumples about 20 points more; a fed-up Daycare maker over 60 % of the time', () => {
    const d = share(0.5, 1, 'ball') - share(0.5, 0, 'ball');
    expect(d).toBeGreaterThan(0.16);
    expect(d).toBeLessThan(0.24);
    expect(share(0, 1, 'ball')).toBeGreaterThan(0.6);
    expect(share(1, 1, 'ball')).toBe(0);
  });
  it('thick card is not crumpled as often, a glued piece a little more often, letters are scattered, stickers rolled up', () => {
    expect(discardChances({ skill: 0, glued: false, thicknessMm: 1, mood: 0 }).ball).toBeLessThan(0.2);
    expect(discardChances({ skill: 0.5, glued: true, thicknessMm: 0.1, mood: 0 }).ball).toBeGreaterThan(discardChances({ skill: 0.5, glued: false, thicknessMm: 0.1, mood: 0 }).ball);
    expect(share(0.5, 0, 'scattered', { parts: 6 })).toBeGreaterThan(0.7);
    expect(share(0.5, 0, 'wad', { sticker: true })).toBe(1);
  });
  it('mood: the odd delete is calm, five in a minute are not, an hour ago is forgotten', () => {
    const t = 1e9;
    expect(moodFrom([t], t)).toBe(0);
    expect(moodFrom([t - 9e3, t - 7e3, t - 5e3, t - 1e3, t], t)).toBe(1);
    expect(moodFrom([t - 36e5, t - 36e5 + 1, t], t)).toBe(0);
  });
  it('a fed-up maker throws further', () => {
    const c = card();
    const dist = (far?: number) => Array.from({ length: 300 }, (_, i) => {
      const p = placeScrap({ ...discardScraps({ id: 's1', sd: i, k: 'discard', of: 'x', how: 'ball', tool: 'scissors', paper: { t: 'printer' }, out: compactOutline([star()]) })[0], ...(far ? { far } : {}) }, 0.5, c, false);
      return Math.max(-p.x, p.x - c.w, -p.y, p.y - c.h);
    }).reduce((a, b) => a + b, 0) / 300;
    expect(dist(1)).toBeGreaterThan(dist() * 1.3);
  });
});

describe('DOC-196 the working hand', () => {
  it('bits land on the right by default; the left hand is the exact mirror image', () => {
    const r = card(), l = card(127, 177.8, 'left');
    let right = 0, bits = 0;
    for (const s of LADDER)
      for (let seed = 1; seed < 8; seed++)
        for (const shape of everything(seed, s)) {
          const a = placeScrap(shape, s, r, false), b = placeScrap(shape, s, l, false);
          expect(b.x).toBeCloseTo(r.w - a.x, 9);
          expect(b.y).toBeCloseTo(a.y, 9);
          expect(b.rot).toBeCloseTo(-a.rot, 9);
          if (shape.kind === 'snip') (bits++, (right += a.x > r.w ? 1 : 0));
        }
    expect(right / bits).toBeGreaterThan(0.6);
  });
});
