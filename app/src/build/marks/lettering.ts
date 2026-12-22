/**
 * EXPERIMENT: a tiny single-stroke child's printing alphabet, only the letters the demo writes.
 * Units: x-height 10, capitals 15, y down, baseline 0. Strokes separated by '|', points "x,y";
 * a doubled point is a corner.
 */
import type { MarkStroke } from './types';

const G: Record<string, [number, string]> = {
  T: [10, '0,-15 10,-15|5,-15 5,0'],
  G: [11, '10,-13 6,-15 2,-13 0,-8 1,-2 5,0 9,-2 10,-7 10,-7 6,-7'],
  M: [13, '0,0 1,-15 1,-15 6,-6 6,-6 11,-15 11,-15 12,0'],
  o: [8, '5,-10 1,-8 0,-4 2,0 6,-1 8,-5 6,-9 4,-10'],
  r: [6, '0,-10 0,0|0,-6 2,-9 6,-10'],
  a: [8, '7,-9 3,-10 0,-6 1,-1 4,0 7,-4|7,-10 7,-2 8,0'],
  n: [8, '0,-10 0,0|0,-6 3,-10 7,-9 8,-6 8,0'],
  d: [8, '7,-8 3,-10 0,-5 2,0 6,-1 7,-4|7,-15 7,-2 8,0'],
  m: [12, '0,-10 0,0|0,-6 3,-10 6,-8 6,0|6,-6 9,-10 12,-8 12,0'],
  e: [8, '0,-5 7,-5 7,-5 6,-9 3,-10 0,-6 1,-1 4,0 8,-2'],
  y: [8, '0,-10 1,-4 4,-2 7,-6|8,-10 6,0 3,5 0,4'],
  h: [8, '0,-15 0,0|0,-6 3,-10 7,-9 8,-6 8,0'],
  i: [2, '1,-10 1,0|1,-14 1,-13'],
  s: [7, '7,-9 3,-10 1,-8 2,-6 6,-4 7,-2 4,0 0,-1'],
  t: [7, '2,-14 2,-3 4,0 7,-1|0,-10 6,-10'],
  l: [3, '0,-15 0,-3 3,0'],
  v: [8, '0,-10 4,0 4,0 8,-10'],
  f: [6, '6,-14 3,-15 2,-12 2,0|0,-9 5,-9'],
  u: [8, '0,-10 0,-3 3,0 6,-2 7,-5|7,-10 7,-2 8,0'],
  x: [8, '0,-10 8,0|8,-10 0,0'],
  C: [10, '10,-13 6,-15 2,-13 0,-7 2,-1 6,0 10,-2'],
  '!': [2, '1,-15 1,-5|1,-1 1,0'],
  ' ': [6, ''],
};

/** capMm = capital height. Returns strokes with their baseline starting at (x, y). */
export function write(text: string, x: number, y: number, capMm: number, opts: Omit<MarkStroke, 'points'>, tilt = 0): MarkStroke[] {
  const k = capMm / 15;
  const out: MarkStroke[] = [];
  let cx = 0;
  let n = 0;
  for (const ch of text) {
    const [adv, d] = G[ch] ?? G[' '];
    const skill = opts.skill ?? 0.5;
    // children size and seat every letter a little differently
    const j = (a: number) => Math.sin((n + 1) * a) * (1 - skill);
    const s = k * (1 + 0.22 * j(2.7));
    const by = 1.6 * k * j(4.1);
    for (const seg of d.split('|')) {
      if (!seg) continue;
      const points = seg.split(' ').map((p) => {
        const [px, py] = p.split(',').map(Number);
        const lx = cx + px * s - py * s * 0.12 * j(1.9), ly = py * s + by;
        return [x + lx * Math.cos(tilt) - ly * Math.sin(tilt), y + lx * Math.sin(tilt) + ly * Math.cos(tilt)];
      });
      out.push({ ...opts, points, seed: (opts.seed ?? 1) + out.length });
    }
    cx += (adv + 3.6) * k;
    n++;
  }
  return out;
}
