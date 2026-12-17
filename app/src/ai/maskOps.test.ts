import { describe, expect, it } from 'vitest';
import {
  combine,
  countOn,
  createMask,
  fillHoles,
  fillPolygon,
  growMask,
  invertMask,
  magicWand,
  maskBBox,
  paintLine,
  pickCandidate,
  removeSpecks,
  resampleMask,
  smoothMask,
  subjectFromPlainBackground,
  traceContours,
} from './maskOps';

function disc(W: number, H: number, cx: number, cy: number, r: number) {
  const m = createMask(W, H);
  paintLine(m, cx, cy, cx, cy, r, true);
  return m;
}

describe('maskOps', () => {
  it('pickCandidate prefers the whole subject under the click over a high-scoring part', () => {
    const W = 120, H = 100;
    const whole = disc(W, H, 60, 50, 30); // the snowman
    const part = disc(W, H, 60, 62, 10); // its belly button area
    const other = disc(W, H, 15, 15, 8); // something else in the matte
    const prior = createMask(W, H);
    combine(prior.data, whole.data, other.data, 'add');
    // SAM likes the part best
    expect(pickCandidate([part.data, whole.data], [0.97, 0.02], prior.data, W, H, 60, 62)).toBe(1);
    // no prior / click outside the subject: keep SAM's favourite
    expect(pickCandidate([part.data, whole.data], [0.97, 0.02], null, W, H, 60, 62)).toBe(0);
    expect(pickCandidate([part.data, whole.data], [0.97, 0.02], prior.data, W, H, 110, 90)).toBe(0);
    // SAM's favourite already matches the subject: keep it
    expect(pickCandidate([whole.data, part.data], [0.9, 0.5], prior.data, W, H, 60, 62)).toBe(0);
    // the matte covers everything: no opinion
    expect(pickCandidate([part.data, whole.data], [0.97, 0.02], createMask(W, H, 255).data, W, H, 60, 62)).toBe(0);
  });

  it('bbox of a painted disc', () => {
    const m = disc(100, 80, 50, 40, 10);
    const b = maskBBox(m)!;
    expect(b.x0).toBeGreaterThanOrEqual(39);
    expect(b.x1).toBeLessThanOrEqual(61);
    expect(b.y0).toBeGreaterThanOrEqual(29);
    expect(b.y1).toBeLessThanOrEqual(51);
    expect(maskBBox(createMask(10, 10))).toBeNull();
  });

  it('disc area is about pi r^2', () => {
    const m = disc(200, 200, 100, 100, 30);
    const a = countOn(m);
    expect(Math.abs(a - Math.PI * 900) / (Math.PI * 900)).toBeLessThan(0.03);
  });

  it('erase removes', () => {
    const m = disc(100, 100, 50, 50, 20);
    paintLine(m, 0, 50, 100, 50, 5, false);
    expect(m.data[50 * 100 + 50]).toBe(0);
    expect(m.data[40 * 100 + 50]).toBe(255);
  });

  it('polygon fill area', () => {
    const m = createMask(100, 100);
    fillPolygon(m, [[10, 10], [60, 10], [60, 50], [10, 50]], 'add');
    expect(Math.abs(countOn(m) - 50 * 40)).toBeLessThan(60);
    fillPolygon(m, [[20, 20], [40, 20], [40, 40], [20, 40]], 'subtract');
    expect(Math.abs(countOn(m) - (50 * 40 - 400))).toBeLessThan(80);
  });

  it('grow and shrink change the radius', () => {
    const m = disc(200, 200, 100, 100, 30);
    growMask(m, 10);
    const a1 = countOn(m);
    expect(Math.abs(a1 - Math.PI * 40 * 40) / (Math.PI * 1600)).toBeLessThan(0.04);
    growMask(m, -20);
    const a2 = countOn(m);
    expect(Math.abs(a2 - Math.PI * 20 * 20) / (Math.PI * 400)).toBeLessThan(0.06);
  });

  it('fill holes fills a ring', () => {
    const m = disc(100, 100, 50, 50, 30);
    paintLine(m, 50, 50, 50, 50, 10, false);
    expect(m.data[50 * 100 + 50]).toBe(0);
    fillHoles(m);
    expect(m.data[50 * 100 + 50]).toBe(255);
  });

  it('remove specks drops tiny islands and fills tiny holes', () => {
    const m = disc(100, 100, 50, 50, 25);
    m.data[5 * 100 + 5] = 255; // speck
    m.data[50 * 100 + 50] = 0; // pinhole
    removeSpecks(m, 10);
    expect(m.data[5 * 100 + 5]).toBe(0);
    expect(m.data[50 * 100 + 50]).toBe(255);
  });

  it('invert + combine', () => {
    const a = disc(50, 50, 25, 25, 10);
    const b = createMask(50, 50);
    b.data.set(a.data);
    invertMask(b);
    const out = new Uint8Array(2500);
    combine(out, a.data, b.data, 'add');
    // anti-aliased edge pixels end up at >= half coverage
    expect(out.every((v) => v >= 127)).toBe(true);
    expect(out.filter((v) => v < 250).length).toBeLessThan(200);
    combine(out, a.data, a.data, 'subtract');
    expect(out.every((v) => v <= 128)).toBe(true);
    expect(out.filter((v) => v > 5).length).toBeLessThan(200);
  });

  it('contours of a disc form one closed ring of the right length', () => {
    const m = disc(120, 120, 60, 60, 40);
    const rings = traceContours(m, 0);
    expect(rings.length).toBe(1);
    let per = 0;
    const r = rings[0];
    for (let i = 0; i < r.length; i++) {
      const [ax, ay] = r[i];
      const [bx, by] = r[(i + 1) % r.length];
      per += Math.hypot(bx - ax, by - ay);
    }
    expect(Math.abs(per - 2 * Math.PI * 40) / (2 * Math.PI * 40)).toBeLessThan(0.05);
    // ring with a hole -> 2 rings
    paintLine(m, 60, 60, 60, 60, 10, false);
    expect(traceContours(m).length).toBe(2);
  });

  it('contours handle masks touching the border', () => {
    const m = createMask(20, 20, 255);
    const rings = traceContours(m);
    expect(rings.length).toBe(1);
  });

  it('magic wand floods similar colours only', () => {
    const W = 40, H = 20;
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const left = x < 20;
        rgba[i] = left ? 200 : 20;
        rgba[i + 1] = left ? 30 : 160;
        rgba[i + 2] = 30;
        rgba[i + 3] = 255;
      }
    const sel = magicWand(rgba, W, H, 5, 5, 20);
    expect(countOn(sel)).toBe(20 * 20);
  });

  it('plain background subject extraction', () => {
    const W = 80, H = 80;
    const rgba = new Uint8ClampedArray(W * H * 4).fill(250);
    for (let y = 20; y < 60; y++)
      for (let x = 25; x < 55; x++) {
        const i = (y * W + x) * 4;
        rgba[i] = 180;
        rgba[i + 1] = 20;
        rgba[i + 2] = 20;
      }
    const m = subjectFromPlainBackground(rgba, W, H, 15)!;
    expect(m).not.toBeNull();
    const b = maskBBox(m)!;
    expect(b.x0).toBeGreaterThanOrEqual(23);
    expect(b.x1).toBeLessThanOrEqual(57);
    expect(Math.abs(countOn(m) - 1200)).toBeLessThan(150);
  });

  it('smooth keeps area roughly and resample works', () => {
    const m = disc(100, 100, 50, 50, 30);
    const a0 = countOn(m);
    smoothMask(m, 3);
    expect(Math.abs(countOn(m) - a0) / a0).toBeLessThan(0.05);
    const r = resampleMask(m, 50, 50);
    expect(Math.abs(countOn(r) - a0 / 4) / (a0 / 4)).toBeLessThan(0.06);
    const u = resampleMask(r, 200, 200);
    expect(Math.abs(countOn(u) - a0 * 4) / (a0 * 4)).toBeLessThan(0.06);
  });
});
