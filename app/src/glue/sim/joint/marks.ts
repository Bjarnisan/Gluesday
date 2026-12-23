/**
 * What a hand that is not God-like leaves on set hot glue, more of it with less skill: a dent where the nozzle left, a thin
 * skirt in places along the foot, a bubble or two. Shared by the slow solver (good.ts) and the quick one (quick.ts), so that
 * both carry the same marks for the same seed. PURE: a fixed row of numbers from the seed, no randomness.
 */

/** A fixed row of numbers in 0..1 from the seed (not random). */
export function seeded(seed: number): (k: number) => number {
  return (k) => {
    let h = Math.imul(seed + 977 * k, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
}

/**
 * Works the marks into `height` (nx by ny cells of `cell` mm) and returns the bubbles (x, y, height of the middle, radius).
 * `dents` are the places (mm) where the nozzle left. The volume is kept: a dent lies as a ring around itself, and what the
 * skirt holds is taken from the glue it crept out of.
 */
export function handMarks(height: Float32Array, nx: number, ny: number, cell: number, skill: number, rnd: (k: number) => number, dents: number[][]): number[][] {
  const rough = 1 - skill, bubbles: number[][] = [];
  const at = (x: number, y: number): number => Math.min(ny - 1, Math.max(0, Math.floor(y / cell))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(x / cell)));
  // a dent where the nozzle left glue that had begun to set (what it takes away lies as a low ring around it)
  for (const [dx, dy] of dents) {
    if (dx < 0 || dy < 0 || dx >= nx * cell || dy >= ny * cell) continue;
    const deep = 0.3 * rough * Math.min(1, height[at(dx, dy)] / 1.5), R = 0.8;
    if (deep < 0.02) continue;
    const r0 = Math.ceil((2.6 * R) / cell), ci = Math.floor(dx / cell), cj = Math.floor(dy / cell);
    let out = 0, ringSum = 0;
    const ring = (d: number): number => Math.exp(-(((d - 1.5 * R) / (0.45 * R)) ** 2));
    for (let pass = 0; pass < 2; pass++)
      for (let j = Math.max(1, cj - r0); j <= Math.min(ny - 2, cj + r0); j++)
        for (let i = Math.max(1, ci - r0); i <= Math.min(nx - 2, ci + r0); i++) {
          const k = j * nx + i, d = Math.hypot((i + 0.5) * cell - dx, (j + 0.5) * cell - dy);
          if (height[k] < 0.3) continue;
          if (pass === 0) { const take = Math.min(height[k] * 0.5, deep * Math.exp(-((d / R) ** 2))); height[k] -= take; out += take; ringSum += ring(d); }
          else if (ringSum > 0) height[k] += (out * ring(d)) / ringSum;
        }
  }
  // a thin skirt in places: glue that crept out under the foot while it was hot
  const lattice = (x: number, y: number): number => {
    const gx = x / 3, gy = y / 3, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    const v = (p: number, q: number): number => rnd(7000 + p * 131 + q * 7919);
    return (v(ix, iy) * (1 - fx) + v(ix + 1, iy) * fx) * (1 - fy) + (v(ix, iy + 1) * (1 - fx) + v(ix + 1, iy + 1) * fx) * fy;
  };
  const reach = Math.max(1, Math.round(0.5 / cell)), wet = Float32Array.from(height);
  let crept = 0, body = 0;
  for (let k = 0; k < wet.length; k++) if (wet[k] > 0.2) body += wet[k];
  for (let j = reach + 1; j < ny - reach - 1; j++)
    for (let i = reach + 1; i < nx - reach - 1; i++) {
      const k = j * nx + i;
      if (wet[k] > 1e-4) continue;
      let near = false;
      for (let q = -reach; q <= reach && !near; q++) for (let p = -reach; p <= reach; p++) if (wet[k + q * nx + p] > 0.2) { near = true; break; }
      const n = lattice((i + 0.5) * cell, (j + 0.5) * cell);
      if (near && n > 0.72 - 0.22 * rough) { height[k] = 0.03 + 0.04 * (n - 0.5); crept += height[k]; }
    }
  // (what the skirt holds came out of the glue beside it: that glue stands lower by as much, about 1 %)
  if (crept > 0 && body > crept) { const f = 1 - crept / body; for (let k = 0; k < wet.length; k++) if (wet[k] > 0.2) height[k] *= f; }
  // a bubble or two in the thickest glue (air drawn in with the stick)
  const want = Math.round(rough * 4 * rnd(9001) + rough);
  for (let b = 0, tries = 0; b < want && tries < 400; tries++) {
    const x = rnd(9100 + tries) * nx * cell, y = rnd(9600 + tries) * ny * cell, hh = height[at(x, y)];
    if (hh < 1.4) continue;
    bubbles.push([x, y, hh * (0.45 + 0.3 * rnd(9950 + tries)), 0.12 + 0.2 * rnd(9900 + tries)]);
    b++;
  }
  return bubbles;
}
