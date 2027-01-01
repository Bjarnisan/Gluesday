/** A drawn thread of hot glue against what is known of such threads (glue/strings/draw.ts). */
import { describe, expect, it } from 'vitest';
import { drawThread, type Drawn } from '../draw';
import { GAMMA, HOT_C, LAMBDA_HOT, cooling, firm, tearsAt, viscosity } from '../melt';

const volume = (d: Drawn): number => d.long.reduce((s, l, i) => s + l * Math.PI * d.r[i] ** 2, 0);
/** Thickness, mm across, so far along it (0..1). */
const across = (d: Drawn, u: number): number => { let s = 0, k = 0; while (k < d.long.length - 1 && s + d.long[k] < u * d.length) s += d.long[k++]; return 2000 * d.r[k]; };

describe('the melt', () => {
  it('is as thick as its data sheet says when hot, and a solid once it is under its melting point', () => {
    expect(viscosity(HOT_C)).toBeCloseTo(6, 6);
    // (the sheets of its like give 2.7 to 11.2 Pa s at 177 C)
    expect(viscosity(177)).toBeGreaterThan(2.7); expect(viscosity(177)).toBeLessThan(11.2);
    expect(viscosity(60) / viscosity(100)).toBeGreaterThan(1e5);
    expect(tearsAt(40)).toBeCloseTo(23e6, 0);
    expect(firm(HOT_C)).toBeLessThan(0.01); expect(firm(40)).toBe(1);
  });
  it('cools the quicker the thinner it is: a hair in a tenth of a second, a bead in many', () => {
    expect(100 / cooling(150, 30e-6)).toBeLessThan(0.2);
    expect(100 / cooling(150, 1e-3)).toBeGreaterThan(20);
  });
});

describe('a thread pulled out of it', () => {
  it('loses nothing on the way', () => {
    const none = drawThread({ speed: 0.5, most: 0.002001, seed: 3 }), d = drawThread({ speed: 0.5, most: 0.2, seed: 3 });
    expect(volume(d) / volume(none)).toBeCloseTo(1, 3);
    expect(d.length).toBeCloseTo(0.2, 3);
  });
  it('needs the force of the textbook: 3 mu A e where it only flows', () => {
    // (a thread of one thickness: long and slow, no skin, no spring, no cooling)
    const d = drawThread({ speed: 0.01, most: 0.02, seed: 1, only: { warm: true, skin: 0, spring: 0, flows: 1 } });
    const { force, length } = d.told[0], by = d.told[1];
    // F = v / sum(l / (3 mu A)); between the bounds of its thinnest and its thickest place
    const thin = 3 * 6 * Math.PI * 0.0008 ** 2 * (0.01 / length);
    expect(force).toBeGreaterThan(0.9 * thin); expect(force).toBeLessThan(4.5 * thin);
    expect(by.force).toBeLessThan(force);
  });
  it('thins at last as a springy one does, by exp(-t / 3 lambda), when its own skin squeezes it', () => {
    // (nearly all of it springy, always hot, both ends held still: a bridge that breaks by itself; from 0.04 to 0.01 mm across)
    const t = drawThread({ speed: 0, most: 1, seed: 1, neck: 0.0003, only: { warm: true, spring: 0.99, flows: 0.01, seconds: 2 } }).told;
    const i = t.findIndex((q) => q.least < 20e-6), j = t.findIndex((q) => q.least < 5e-6), rate = Math.log(t[i].least / t[j].least) / (t[j].t - t[i].t);
    expect(rate * 3 * LAMBDA_HOT).toBeGreaterThan(0.7); expect(rate * 3 * LAMBDA_HOT).toBeLessThan(1.1);
  });
  it('breaks at once while it is hot, and can be drawn out a metre when it cools on the way: that is what makes angel hair', () => {
    const warm = [0.1, 0.5, 2].map((speed) => drawThread({ speed, most: 9, seed: 3, only: { warm: true } })), cold = drawThread({ speed: 2, most: 9, seed: 3 });
    for (const d of [...warm, cold]) expect(d.off).toBe(false);
    // the hot one: some 0.4 s whatever the speed, so the faster the longer
    for (const d of warm) { expect(d.seconds).toBeGreaterThan(0.25); expect(d.seconds).toBeLessThan(0.6); }
    expect(warm[1].length).toBeGreaterThan(3 * warm[0].length); expect(warm[2].length).toBeGreaterThan(2.5 * warm[1].length);
    expect(cold.length).toBeGreaterThan(0.6); expect(cold.length).toBeLessThan(1.2);
    for (const u of [0.05, 0.25, 0.5]) { expect(across(cold, u)).toBeGreaterThan(0.03); expect(across(cold, u)).toBeLessThan(0.2); }
  });
  it('stands on a thick foot and is a hair a centimetre further on', () => {
    const d = drawThread({ speed: 0.08, most: 0.03, seed: 5, neck: 0.0006 });
    expect(across(d, 0)).toBeGreaterThan(6 * across(d, 0.5));
    // (no step in it)
    for (let i = 1; i < d.long.length - 10; i++) expect(Math.abs(Math.log(d.r[i] / d.r[i - 1]))).toBeLessThan(0.35);
  });
  it('is the same thread for the same seed', () => {
    const a = drawThread({ speed: 0.1, most: 0.02, seed: 9 }), b = drawThread({ speed: 0.1, most: 0.02, seed: 9 });
    expect(a.r).toEqual(b.r); expect(a.long).toEqual(b.long); expect(GAMMA).toBeGreaterThan(0);
  });
});
