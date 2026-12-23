/** Block letters with curves: round from Weekend crafter up; a child cuts them in straight lines. */
import { describe, expect, it } from 'vitest';
import type { Ring } from '../../geometry/polygon';
import { letteringPieces, MM, runCut } from '../../cut/__tests__/gateFixtures';

const longest = (rings: readonly Ring[]): Ring => rings.reduce((a, b) => (b.length > a.length ? b : a));

/** The sharp bends of an outline: how far it turns within 1 mm, at the places where that is more than `deg`. */
function bends(r: Ring, deg: number): number[] {
  const cum = [0];
  for (let i = 0; i < r.length; i++) cum.push(cum[i] + Math.hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]));
  const L = cum[r.length];
  const at = (s: number) => {
    const u = ((s % L) + L) % L;
    let i = 0;
    while (cum[i + 1] < u) i++;
    const t = (u - cum[i]) / (cum[i + 1] - cum[i] || 1), a = r[i], b = r[(i + 1) % r.length];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const turn = Array.from({ length: Math.round((L / MM) * 2) }, (_, k) => {
    const s = (k * MM) / 2, [a, b, c, d] = [-2.5, -0.5, 0.5, 2.5].map((o) => at(s + o * MM));
    const t = Math.atan2(d[1] - c[1], d[0] - c[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    return Math.abs((Math.atan2(Math.sin(t), Math.cos(t)) * 180) / Math.PI);
  });
  return turn.filter((v, k) => v > deg && v >= turn[(k + 1) % turn.length] && v > turn[(k + turn.length - 1) % turn.length]);
}

const cutOs = async (level: number): Promise<number[]> => {
  const out: number[] = [];
  for (const seed of [1234, 77, 5, 901]) for (const p of await letteringPieces('O', 30, 'snip-block', 'scissors', level, seed)) out.push(bends(longest(runCut(p, MM, false).cut.rings), 30).length);
  return out;
};

describe('snip-block letters with curves', () => {
  it('an O is round from Weekend crafter up and stays in straight cuts at Daycare and Kindergarten', async () => {
    const mean = async (level: number) => { const v = await cutOs(level); return v.reduce((a, b) => a + b, 0) / v.length; };
    const sharp = { daycare: await mean(0), kindergarten: await mean(0.25), weekend: await mean(0.5), master: await mean(0.75), god: await mean(1) };
    console.info(JSON.stringify(sharp));
    expect(sharp.daycare).toBeGreaterThan(5);
    expect(sharp.kindergarten).toBeGreaterThan(5);
    expect(sharp.weekend).toBeLessThan(3); // (as an octagon: 6 to 10)
    expect(sharp.master).toBeLessThan(3);
    expect(sharp.god).toBe(0);
  });
});
