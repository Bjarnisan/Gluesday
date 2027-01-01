/** Whether a bite leaves a wisp is counted row by row (fx/torn.ts soundBites); it says what laying the disc on every spot said. */
import { expect, it } from 'vitest';
import { rasterizeCoverage } from '../../geometry';
import { seeded } from '../../project/__tests__/workedCard';
import { ringBounds } from '../rip';
import { soundBites, THIN_MM } from '../torn';
import type { Pt } from '../types';

const WISP_MM2 = 0.8;
/** As it was written first. */
function byDisc(rings: readonly (readonly Pt[])[]): (path: readonly Pt[]) => boolean {
  const whole = ringBounds(rings);
  return (path) => {
    // only near the bite can anything have become thinner
    const q = ringBounds([path]);
    const x0 = Math.max(whole.x0, q.x0) - 5, y0 = Math.max(whole.y0, q.y0) - 5;
    const wMm = Math.min(whole.x1, q.x1) + 5 - x0, hMm = Math.min(whole.y1, q.y1) + 5 - y0;
    if (wMm <= 0 || hMm <= 0) return true;
    const cell = Math.max(0.2, Math.max(wMm, hMm) / 220);
    const w = Math.ceil(wMm / cell), h = Math.ceil(hMm / cell);
    const local = (r: readonly Pt[]): Pt[] => r.map(([x, y]) => [(x - x0) / cell, (y - y0) / cell]);
    const r = Math.max(1, Math.round(THIN_MM / 2 / cell));
    const disc: number[] = [];
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 0.5 * r) disc.push(y * w + x);
    /** 1 where the paper is narrower than the disc. */
    const thin = (on: Uint8Array): Uint8Array => {
      const reached = new Uint8Array(on.length);
      for (let y = r; y < h - r; y++)
        for (let i = y * w + r; i < y * w + w - r; i++) if (on[i] && disc.every((d) => on[i + d])) for (const d of disc) reached[i + d] = 1;
      return on.map((v, i) => (v && !reached[i] ? 1 : 0));
    };
    const paper = rasterizeCoverage(rings.map(local), w, h);
    const bite = rasterizeCoverage([local(path)], w, h);
    const before = thin(Uint8Array.from(paper, (v) => (v > 0.5 ? 1 : 0)));
    // the edge of the window is not an edge of the paper
    const m = Math.round(2.5 / cell);
    const inner = (i: number): boolean => i % w >= m && i % w < w - m && i >= m * w && i < (h - m) * w;
    for (const side of [0, 1]) {
      const left = thin(Uint8Array.from(paper, (v, i) => (v > 0.5 && (bite[i] > 0.5) === !!side ? 1 : 0)));
      const fresh = (i: number): boolean => !!left[i] && !before[i] && inner(i);
      // the largest patch of new thinness (the ragged edge itself makes only specks)
      const seen = new Uint8Array(left.length);
      for (let i = 0; i < left.length; i++) {
        if (seen[i] || !fresh(i)) continue;
        const stack = [i];
        seen[i] = 1;
        let n = 0;
        while (stack.length) {
          const j = stack.pop()!;
          n++;
          for (const k of [j - 1, j + 1, j - w, j + w, j - w - 1, j - w + 1, j + w - 1, j + w + 1])
            if (!seen[k] && fresh(k)) (seen[k] = 1), stack.push(k);
        }
        if (n * cell * cell > WISP_MM2) return false;
      }
    }
    return true;
  };
}

it('the same answer as with the disc, for sound bites and for wisps, on small and large pieces', () => {
  const rnd = seeded(21), said = [0, 0];
  const blob = (cx: number, cy: number, r: number, rough: number, n: number): Pt[] => { const k = 2 + Math.floor(4 * rnd()), at = 6 * rnd(); return Array.from({ length: n }, (_, i) => { const t = (i / n) * 2 * Math.PI, q = r * (1 + rough * Math.sin(k * t + at) + 0.03 * (rnd() - 0.5)); return [cx + 1.4 * q * Math.cos(t), cy + q * Math.sin(t)]; }); };
  for (let i = 0; i < 90; i++) {
    const size = 4 + 50 * rnd(), rings = [blob(0, 0, size, 0.5 * rnd(), 90), ...(i % 3 ? [] : [blob(0.2 * size, 0, 0.25 * size, 0.2, 40)])], a = 6.28 * rnd(), path = blob(1.2 * size * Math.cos(a), 0.9 * size * Math.sin(a), 0.4 * size * (0.4 + rnd()), 0.3, 40);
    const was = byDisc(rings)(path);
    expect(soundBites(rings)(path), `piece ${i}`).toBe(was);
    said[+was]++;
  }
  expect(Math.min(...said)).toBeGreaterThan(8);
}, 60_000);
