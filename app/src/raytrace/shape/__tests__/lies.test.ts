import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { cardSheet } from '../../../sheet/card';
import { LIFE, lies, liesHigh } from '../life';

const W = 127, H = 177.8, card = (id: string, handling = 0.25): Project => { const p = createProject({ sizeMm: { w: W, h: H } }); p.id = id; p.background.paper.type = 'cardstock'; p.finish.handling = handling; return p; };
const at = (a: number[], share: number): number => [...a].sort((x, y) => x - y)[Math.floor(share * (a.length - 1))];
type Z = (x: number, y: number) => number;
const rim = (z: Z): number[] => { const o: number[] = []; for (let x = 0; x < W; x += 2) o.push(z(x, 0)); for (let y = 0; y < H; y += 2) o.push(z(W, y)); for (let x = W; x > 0; x -= 2) o.push(z(x, H)); for (let y = H; y > 0; y -= 2) o.push(z(0, y)); return o; };
const front = (z: Z): number => { const o: number[] = []; for (let x = 0; x <= W; x += 2) o.push(z(x, H)); return at(o, 0.5); };
/** What is left of its slopes without the long bends: the soft waves that the light shows. */
const waves = (z: Z): number => { const o: number[] = [], d = (x: number, y: number): number => (z(x, y + 3) - z(x, y - 3)) / 6; for (let x = 24; x < W - 24; x += 8) for (let y = 26; y < H - 26; y += 8) o.push(d(x, y) - (d(x, y - 20) + d(x, y + 20)) / 2); return at(o, 0.95) - at(o, 0.05); };

describe('how a card lies in a photo', () => {
  const ids = Array.from({ length: 180 }, (_, n) => `card-${n}`), all = ids.map((id) => ({ id, z: lies(card(id))!.z, old: ((s) => (x: number, y: number) => s.height(x, y))(cardSheet(card(id))!.sheet) }));
  const low = all.filter((c) => !liesHigh(c.id)), high = all.filter((c) => liesHigh(c.id));
  it('rests on the table in a few places, near it along its front edge, and never in it', () => {
    expect(at(low.map((c) => front(c.z)), 0.5)).toBeLessThan(0.75);
    expect(at(low.map((c) => front(c.z)), 0.9)).toBeLessThan(1.7);
    for (const c of all) expect(Math.min(...rim(c.z))).toBeGreaterThanOrEqual(0);
    expect(low.filter((c) => rim(c.z).some((v) => v < 0.15)).length / low.length).toBeGreaterThan(0.95);
    expect(at(low.map((c) => ((r) => r.filter((v) => v < 0.3).length / r.length)(rim(c.z))), 0.5)).toBeGreaterThan(0.25);
  });
  it('is not dead flat: something of it stands up, and the paper keeps its soft waves', () => {
    expect(at(low.map((c) => Math.max(...rim(c.z))), 0.1)).toBeGreaterThan(0.8);
    expect(at(low.map((c) => waves(c.z) / waves(c.old)), 0.5)).toBeGreaterThan(0.7);
  });
  it('lies as high as in the other modes now and then', () => {
    expect(high.length / all.length).toBeGreaterThan(0.09);
    expect(high.length / all.length).toBeLessThan(0.25);
    const usual = at(all.map((c) => front(c.old)), 0.5), mine = at(high.map((c) => front(c.z)), 0.5);
    expect(mine).toBeGreaterThan(0.7 * usual);
    expect(mine).toBeLessThan(1.4 * usual);
  });
  it('stays above the table with the waves and dimples of its paper on it', () => {
    for (const [n, handling] of [[0, 0.1], [1, 0.25], [3, 0.25], [5, 0.25], [12, 0.6], [14, 1]]) {
      const p = card(`over-${n}`, handling), run = LIFE.kept(p, W, H), z = LIFE.bow(p, W, H).z;
      let r = run.next(); while (!r.done) r = run.next();
      const k = r.value!; let least = 9;
      for (let x = 0; x <= W; x += 1.5) for (let y = 0; y <= H; y += 1.5) least = Math.min(least, z(x, -y) + k.z(x, -y) + (k.slow?.(x, -y) ?? 0));
      expect(least).toBeGreaterThan(-0.005);
      expect(least).toBeLessThan(0.15);
    }
  });
  it('is the same sheet each time, and flat when it was never handled', () => {
    const a = lies(card('again'))!.z(40, 170); lies(card('another')); expect(lies(card('again'))!.z(40, 170)).toBe(a);
    expect(lies(card('again', 0))).toBeNull();
  });
});
