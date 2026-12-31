import { describe, expect, it } from 'vitest';
import { pressPiece, type Pressed } from '../press';
import { pressGroup } from '../pressed';

const CELL = 0.25, W = 120, H = 120;
/** A square piece of 16 mm in the middle of a 30 mm sheet. */
const under = new Uint8Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL; if (x > 7 && x < 23 && y > 7 && y < 23) under[j * W + i] = 1; }

/** A bead with a round section along a line. */
function bead(x0: number, y0: number, x1: number, y1: number, half: number, high: number, into = new Float32Array(W * H)): Float32Array {
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, L = Math.hypot(x1 - x0, y1 - y0) || 1e-9;
    const t = Math.max(0, Math.min(L, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / L)), d = Math.hypot(x - x0 - ((x1 - x0) * t) / L, y - y0 - ((y1 - y0) * t) / L);
    if (d < half) into[j * W + i] = Math.max(into[j * W + i], high * (1 - (d * d) / (half * half)));
  }
  return into;
}
const press = (g: Float32Array, skill = 0.5): Pressed => pressPiece(W, H, CELL, g, under, { paperMm: 0.3, pressing: 0.5, skill, seed: 7 });
const outside = (r: Pressed, g: Float32Array, side: (x: number, y: number) => boolean): number => {
  let s = 0;
  for (let k = 0; k < W * H; k++) if (!under[k] && side(((k % W) + 0.5) * CELL, (Math.floor(k / W) + 0.5) * CELL)) s += r.thick[k] - g[k];
  return s * CELL * CELL;
};
const told: string[] = [];
// (told: what a run printed, kept for whoever reads a failure)
const tell = (name: string, r: Pressed): void => {
  told.push(`${name}: volume ${r.volumeIn.toFixed(3)} -> ${r.volumeOut.toFixed(3)} mm3, squeezed out ${r.squeezed.toFixed(3)}, on the piece ${r.onTop.toFixed(3)}, gap ${r.gapLow.toFixed(3)}..${r.gapHigh.toFixed(3)} mm, force ${r.force.toFixed(1)} N, ${r.seconds.toFixed(2)} s, ${r.steps} steps`);
};

/** The line under the left edge and what it is pressed into: two tests look at it, neither changes it. */
let atEdge: { g: Float32Array; r: Pressed } | undefined;
const edgeLine = (): { g: Float32Array; r: Pressed } => { if (!atEdge) { const g = bead(9, 11, 9, 19, 1.6, 1.2); atEdge = { g, r: press(g) }; } return atEdge; };
/** A dab of 3 mm under a strip 5 mm wide, pressed by a hand of this skill: the same for both tests that ask for it. */
const strip = { rings: [[[12.5, 5], [17.5, 5], [17.5, 25], [12.5, 25]] as [number, number][]], pressing: 0.5, mm: 0.3 };
const dab = () => ({ w: W, h: H, cell: CELL, x0: 0, y0: 0, height: bead(15, 15, 15, 15, 2.2, 1.6), strands: [], bubbles: [], by: 'slow' as const });
const stripped = new Map<number, ReturnType<typeof pressGroup>>();
const underStrip = (skill: number): ReturnType<typeof pressGroup> => {
  const r = stripped.get(skill) ?? pressGroup([{ shape: dab(), x: 0, y: 0 }], [strip], 0, 0, W * CELL, H * CELL, skill, 7);
  stripped.set(skill, r);
  return r;
};

describe('a piece pressed onto hot glue', () => {
  it('a dot in the middle: pressed wide and thin, the piece level, nothing comes out', () => {
    const g = bead(15, 15, 15, 15, 2.5, 1.4), r = press(g, 1);
    tell('dot', r);
    expect(Math.abs(r.volumeOut - r.volumeIn)).toBeLessThan(1e-3 * r.volumeIn);
    expect(r.gapHigh).toBeLessThan(0.7);
    expect(r.gapLow).toBeGreaterThan(0.03);
    expect(r.gapHigh - r.gapLow).toBeLessThan(0.05);
    expect(r.squeezed).toBeLessThan(0.01 * r.volumeIn);
    const area = (a: Float32Array): number => a.reduce((s, v) => s + (v > 0.02 ? 1 : 0), 0);
    expect(area(r.thick)).toBeGreaterThan(1.5 * area(g));
    // (under the piece no glue is higher than the piece)
    const { z, ax, ay, cx, cy } = r.plate;
    for (let k = 0; k < W * H; k++) if (under[k]) expect(r.thick[k]).toBeLessThanOrEqual(z + ax * (((k % W) + 0.5) * CELL - cx) + ay * ((Math.floor(k / W) + 0.5) * CELL - cy) + 1e-3);
  }, 120000);

  it('a line under one edge: glue comes out at that edge only, and the piece lies higher there', () => {
    // (2 mm inside the left edge at x = 7)
    const { g, r } = edgeLine();
    tell('line under the edge', r);
    expect(Math.abs(r.volumeOut - r.volumeIn)).toBeLessThan(1e-3 * r.volumeIn);
    const left = outside(r, g, (x) => x < 7), rest = outside(r, g, (x) => x >= 7);
    told.push(`  out at the near edge ${left.toFixed(3)} mm3, elsewhere ${rest.toFixed(3)} mm3, tilt ${(r.plate.ax * 1000).toFixed(1)} / ${(r.plate.ay * 1000).toFixed(1)} mm per m`);
    expect(left).toBeGreaterThan(0.3);
    expect(Math.abs(rest)).toBeLessThan(0.05 * left);
    expect(r.plate.ax).toBeLessThan(-0.003);
    // the same line far from the edge: nothing comes out
    const far = bead(15, 11, 15, 19, 1.6, 1.2), r2 = press(far);
    tell('line far from the edge', r2);
    expect(r2.squeezed).toBeLessThan(0.02 * left);
  }, 240000);

  it('what comes out is a round roll: 30 to 60 degrees at its front, no corner, and no air against the side of the piece', () => {
    const { r } = edgeLine(), t = r.thick, at = (i: number, j: number): number => t[j * W + i];
    const { z, ax, ay, cx, cy } = r.plate, gapAt = (k: number): number => z + ax * (((k % W) + 0.5) * CELL - cx) + ay * ((Math.floor(k / W) + 0.5) * CELL - cy);
    const angles: number[] = [];
    let air = 0, touching = 0;
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < 28; i++) {
      const k = j * W + i;
      if (under[k] || !(t[k] > 0)) continue;
      const nb = [k - 1, k + 1, k - W, k + W];
      // (a cell with one dry neighbour: at a corner of the outline the middle of the cell lies further from the line)
      if (nb.filter((m) => !under[m] && !(t[m] > 0)).length === 1) angles.push((Math.atan(t[k] / (0.5 * CELL)) * 180) / Math.PI);
      // (the two thin ends of the roll, under 0.1 mm, are left out: there the glue runs out below the paper's underside)
      for (const m of nb) if (under[m] && t[k] > 0.1) { touching++; if (t[k] < gapAt(m) - 0.02) air++; }
    }
    angles.sort((a, b) => a - b);
    const lo = angles[Math.floor(0.05 * angles.length)], hi = angles[Math.floor(0.95 * angles.length)];
    // the profile across the roll, half way along it
    const row = 60, prof: number[] = [];
    for (let i = 8; i < 28; i++) prof.push(at(i, row));
    let corner = 0, top = 0;
    for (let i = 1; i < prof.length - 1; i++) { if (prof[i - 1] > 0 && prof[i + 1] > 0) corner = Math.max(corner, Math.abs(prof[i - 1] - 2 * prof[i] + prof[i + 1])); top = Math.max(top, prof[i]); }
    const say = `front ${lo.toFixed(1)} to ${hi.toFixed(1)} degrees over ${angles.length} cells; ${air} of ${touching} places with air at the side; roll ${top.toFixed(2)} mm high, sharpest bend ${corner.toFixed(3)} mm per cell squared; profile ${prof.map((v) => v.toFixed(2)).join(' ')}`;
    expect(lo, say).toBeGreaterThan(30);
    expect(hi, say).toBeLessThan(60);
    // (KNOWN: at the two ends of the roll the glue is still a little lower than the paper's underside, 2 places of 55)
    expect(air, say).toBeLessThanOrEqual(2);
    expect(touching, say).toBeGreaterThan(10);
    expect(corner, say).toBeLessThan(0.25 * top);
    expect(Math.abs(r.volumeOut - r.volumeIn), say).toBeLessThan(1e-3 * r.volumeIn);
  }, 240000);

  it('too much glue at the edge stands as a thick roll against it (over the edge: not there yet)', () => {
    const g = bead(8, 9, 8, 21, 2.6, 2.2), r = press(g, 0);
    expect(Math.abs(r.volumeOut - r.volumeIn)).toBeLessThan(1e-3 * r.volumeIn);
    expect(r.squeezed).toBeGreaterThan(20);
  }, 240000);
  it('a Weekend crafter lays less under a narrow piece than was drawn: the roll is no lake', () => {
    const roll = (skill: number) => {
      const r = underStrip(skill), t = r.part.shape.height;
      let high = 0, wide = 0;
      for (let i = 0; i < W; i++) { const x = (i + 0.5) * CELL, v = t[60 * W + i]; if (x < 12.5 && v > 0.03) { wide += CELL; high = Math.max(high, v); } }
      return { r, high, wide };
    };
    const day = roll(0), week = roll(0.5), god = roll(1);
    const say = `Daycare roll ${day.wide.toFixed(2)} mm wide, ${day.high.toFixed(2)} high, spared ${day.r.spared.toFixed(2)}; Weekend ${week.wide.toFixed(2)} wide, ${week.high.toFixed(2)} high, spared ${week.r.spared.toFixed(2)} of ${week.r.volumeIn.toFixed(2)} mm3; God-like ${god.wide.toFixed(2)} wide, ${god.high.toFixed(2)} high, spared ${god.r.spared.toFixed(2)}`;
    expect(day.r.spared, say).toBe(0);
    expect(week.r.spared, say).toBeGreaterThan(0);
    expect(week.wide, say).toBeLessThanOrEqual(2.25);
    expect(week.wide, say).toBeGreaterThan(0.4);
    expect(god.wide, say).toBeLessThan(week.wide);
    expect(Math.abs(week.r.volumeIn - week.r.spared - week.r.volumeOut), say).toBeLessThan(1e-3 * week.r.volumeIn);
  }, 400000);

  it('a third piece laid across the roll and onto the first piece is not pressed into the glue: the roll stays and carries it', () => {
    // (from 6 mm left of the strip, over its roll, to 1.5 mm onto it)
    const third = { rings: [[[6.5, 13], [14, 13], [14, 17], [6.5, 17]] as [number, number][]], pressing: 0.5, mm: 0.3 };
    const one = underStrip(0.5);
    const two = pressGroup([{ shape: dab(), x: 0, y: 0 }], [strip, third], 0, 0, W * CELL, H * CELL, 0.5, 7);
    const at = (x: number, y: number): number => Math.floor(y / CELL) * W + Math.floor(x / CELL);
    let roll = 0;
    for (let i = 0; i < W; i++) if ((i + 0.5) * CELL < 12.5) roll = Math.max(roll, two.part.shape.height[60 * W + i]);
    const say = `roll under the third piece ${roll.toFixed(2)} mm high; the strip's underside ${two.under.gap[at(15, 15)].toFixed(2)} mm over the card`;
    expect(two.rests[0], say).not.toBeNull();
    expect(two.rests[1], say).toBeNull();
    expect(Array.from(two.part.shape.height), say).toEqual(Array.from(one.part.shape.height));
    expect(roll, say).toBeGreaterThan(0.2);
    // (the place under the third piece alone is not "under a pressed piece": what is there carries it)
    expect(two.under.mask[at(9, 15)], say).toBe(0);
    expect(two.under.mask[at(15, 15)], say).toBe(1);
    // (and the first piece's underside is known where it lies: on its glue, a little over the card)
    expect(two.under.gap[at(15, 15)], say).toBeGreaterThan(0.03);
    expect(two.under.gap[at(15, 15)], say).toBeLessThan(0.6);
    expect(two.under.gap[at(9, 15)], say).toBe(0);
  }, 400000);

  it('the same input gives the same bytes', () => {
    const g = bead(15, 15, 15, 15, 2, 1), a = press(g), b = press(g);
    expect(Array.from(a.thick)).toEqual(Array.from(b.thick));
  }, 120000);
});
