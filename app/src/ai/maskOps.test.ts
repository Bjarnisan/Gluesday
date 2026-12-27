import { describe, expect, it } from 'vitest';
import {
  colourDistance,
  combine,
  countOn,
  createMask,
  fillHoles,
  fillPolygon,
  growMask,
  invertMask,
  looseBitAt,
  magicWand,
  maskBBox,
  paintLine,
  partToRemove,
  pickBesideKept,
  pickCandidate,
  removeSpecks,
  resampleMask,
  smoothMask,
  subjectFromPlainBackground,
  toleranceToDistance,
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

  it('pickBesideKept: a click inside a kept item gives something else than that item again', () => {
    const W = 120, H = 100;
    const tree = disc(W, H, 60, 50, 30), nearly = disc(W, H, 60, 50, 28), bauble = disc(W, H, 60, 62, 6);
    const cands = [nearly.data, bauble.data], scores = [0.9, 0.4];
    // the subject hint says "the tree" too: with nothing kept that is right
    expect(pickBesideKept(cands, scores, tree.data, [], W, H, 60, 62)).toBe(0);
    expect(pickBesideKept(cands, scores, tree.data, [tree.data], W, H, 60, 62)).toBe(1);
    // a kept item somewhere else changes nothing
    expect(pickBesideKept(cands, scores, tree.data, [disc(W, H, 10, 10, 6).data], W, H, 60, 62)).toBe(0);
    // only the kept thing was found: better that than nothing
    expect(pickBesideKept([nearly.data], [0.9], null, [tree.data], W, H, 60, 62)).toBe(0);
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

  it('maskBBox word-at-a-time path matches a plain scan', () => {
    let seed = 3;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let t = 0; t < 20; t++) {
      const W = 64 + 4 * Math.floor(rnd() * 40), H = 64 + Math.floor(rnd() * 90);
      const m = createMask(W, H);
      const n = t % 5 === 0 ? 0 : 1 + Math.floor(rnd() * 6);
      for (let k = 0; k < n; k++) {
        const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H);
        m.data[y * W + x] = 128 + Math.floor(rnd() * 128);
        if (k % 2) m.data[Math.floor(rnd() * W * H)] = 127; // below the threshold: ignored
      }
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (m.data[y * W + x] >= 128) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      expect(maskBBox(m)).toEqual(x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 });
    }
  });

  it('magic wand scanline fill matches a plain 4-neighbour flood fill (mazes, holes, edges)', () => {
    // reference: the straightforward (old) algorithm
    const reference = (rgba: Uint8ClampedArray, W: number, H: number, sx: number, sy: number, tol: number) => {
      const avg = [0, 0, 0];
      let n = 0;
      for (let y = Math.max(0, sy - 1); y <= Math.min(H - 1, sy + 1); y++)
        for (let x = Math.max(0, sx - 1); x <= Math.min(W - 1, sx + 1); x++) {
          const i = (y * W + x) * 4;
          avg[0] += rgba[i];
          avg[1] += rgba[i + 1];
          avg[2] += rgba[i + 2];
          n++;
        }
      const [cr, cg, cb] = avg.map((v) => v / n);
      const thr = toleranceToDistance(tol);
      const near = (i: number) => colourDistance(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], cr, cg, cb) <= thr;
      const d = new Uint8Array(W * H);
      const st = [sy * W + sx];
      d[st[0]] = 255;
      while (st.length) {
        const i = st.pop()!;
        const x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j < 0 || j >= W * H || d[j] || !near(j)) continue;
          d[j] = 255;
          st.push(j);
        }
      }
      return d;
    };
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let t = 0; t < 12; t++) {
      const W = 23 + t * 7, H = 17 + t * 5;
      const rgba = new Uint8ClampedArray(W * H * 4);
      // random blobs of two colours (a maze-like pattern with holes and diagonal-only contacts)
      for (let i = 0; i < W * H; i++) {
        const on = rnd() < 0.42 + (t % 3) * 0.08;
        rgba[i * 4] = on ? 30 + rnd() * 20 : 220;
        rgba[i * 4 + 1] = on ? 120 : 200 + rnd() * 30;
        rgba[i * 4 + 2] = on ? 40 : 190;
        rgba[i * 4 + 3] = 255;
      }
      const sx = Math.floor(rnd() * W), sy = Math.floor(rnd() * H);
      for (const tol of [5, 25, 60]) {
        const got = magicWand(rgba, W, H, sx, sy, tol).data;
        const want = reference(rgba, W, H, sx, sy, tol);
        expect(Array.from(got)).toEqual(Array.from(want));
      }
    }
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

  it('looseBitAt: a click on a separate smaller piece returns that piece, the main piece and empty spots give null', () => {
    const m = disc(100, 100, 30, 50, 20);
    paintLine(m, 85, 50, 85, 50, 5, true); // a loose bit
    const bit = looseBitAt(m, 85, 50)!;
    expect(bit).not.toBeNull();
    expect(bit[50 * 100 + 85]).toBe(255);
    expect(bit[50 * 100 + 30]).toBe(0); // the main piece stays
    expect(looseBitAt(m, 30, 50)).toBeNull(); // on the main piece
    expect(looseBitAt(m, 60, 10)).toBeNull(); // not selected
    expect(looseBitAt(disc(100, 100, 50, 50, 20), 50, 50)).toBeNull(); // only one piece
    expect(looseBitAt(m, -1, 200)).toBeNull();
  });

  it('partToRemove: the smallest sure outline under the click, cut to the selection, never more than 80 %; else nothing', () => {
    const sel = disc(100, 100, 50, 50, 30); // area ~2830
    const whole = disc(100, 100, 50, 50, 32).data; // the AI's "whole thing"
    const arm = disc(100, 100, 75, 50, 10).data; // a part reaching out past the selection
    const r = partToRemove(sel, [whole, arm], [0.9, 0.8], 75, 50);
    expect(r?.[50 * 100 + 75]).toBe(255);
    expect(r?.[50 * 100 + 50]).toBe(0); // the middle stays
    expect(r?.[50 * 100 + 84]).toBe(0); // outside the selection: never in it
    // an unsure small outline is passed over, and so is one that does not contain the click; only the whole thing is left
    expect(partToRemove(sel, [whole, arm], [0.9, 0.3], 75, 50)).toBeNull();
    expect(partToRemove(sel, [whole, arm], [0.9, 0.8], 30, 50)).toBeNull();
    // a big part (a shirt is two thirds of a person) is still a part; the whole thing never is
    const shirt = new Uint8Array(sel.data.length);
    for (let i = 0; i < shirt.length; i++) if (i % 100 >= 40) shirt[i] = 255; // ~70 % of the disc
    const big = partToRemove(sel, [whole, shirt], [0.7, 0.9], 75, 50);
    expect(big?.[50 * 100 + 75]).toBe(255);
    expect(big?.[50 * 100 + 30]).toBe(0);
  });
});
