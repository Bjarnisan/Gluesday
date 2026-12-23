/** Letters drawn from strokes: uneven like a drawing up to Master paper artist, exactly the typeface's own shape at God-like. */
import { describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getStyle } from '../../model/styles';
import { letteringSources } from '../lettering';

const PPM = 300 / 25.4;
const letters = async (text: string, skill: number, fontId = 'snip-block') => {
  const p = createProject({ styleId: 'cutglue' });
  p.pieceDefaults = { skill };
  const l = createTextLayer(p, text);
  l.seed = 77;
  l.fontId = fontId;
  l.sizeMm = 12;
  l.jitter = 0;
  return letteringSources(l, { project: p, style: getStyle('cutglue'), pxPerMm: PPM, buildScale: 1, look: resolveLook(p, l) });
};
type Piece = Awaited<ReturnType<typeof letters>>[number];
/** Share of the ink two letters do not have in common, laid on each other by their corners. */
const differ = (a: Piece, b: Piece): number => {
  let ink = 0, off = 0;
  for (let y = 0; y < Math.min(a.mask.height, b.mask.height); y++)
    for (let x = 0; x < Math.min(a.mask.width, b.mask.width); x++) {
      const u = a.mask.data[y * a.mask.width + x], v = b.mask.data[y * b.mask.width + x];
      ink += u;
      off += Math.abs(u - v);
    }
  return off / ink;
};
/** Leftmost and rightmost ink (layer px). */
const span = (p: Piece): [number, number] => {
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < p.mask.data.length; i++) if (p.mask.data[i] > 127) { x0 = Math.min(x0, i % p.mask.width); x1 = Math.max(x1, i % p.mask.width); }
  return [x0 + p.originX, x1 + p.originX];
};

describe('a letter drawn by hand before it is cut', () => {
  it('no two are alike up to Master paper artist, all are at God-like', async () => {
    for (const ch of ['P', 'D', 'Y']) {
      const at = async (s: number) => { const [a, b] = await letters(ch + ch, s); return differ(a, b); };
      // (what is left at God-like is where the letter falls between the pixels)
      const exact = await at(1);
      expect(exact, `${ch} God-like`).toBeLessThan(0.03);
      for (const s of [0.5, 0.75]) expect(await at(s), `${ch} ${s}`).toBeGreaterThan(2 * exact);
    }
  });

  it('is the same drawing from Daycare to Master paper artist, but for the curves: straight cuts for a child, round from Weekend crafter up', async () => {
    const at = async (s: number) => (await letters('R', s))[0];
    const [day, kinder, week, master] = [await at(0), await at(0.25), await at(0.5), await at(0.75)];
    expect(day.mask.data).toEqual(kinder.mask.data);
    expect(week.mask.data).toEqual(master.mask.data);
    expect(differ(kinder, week)).toBeGreaterThan(0);
    expect(differ(kinder, week)).toBeLessThan(0.12);
  });

  it('is even at God-like: a Y is the same on both sides and its arms end flat on the cap line', async () => {
    const [y] = await letters('Y', 1);
    const { width: w, height: h, data } = y.mask;
    const [x0, x1] = span(y).map((x) => x - y.originX);
    let off = 0, ink = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i <= x1 - x0; i++) { ink += data[j * w + x0 + i]; off += Math.abs(data[j * w + x0 + i] - data[j * w + x1 - i]); }
    expect(off / ink).toBeLessThan(0.05);
    const row = (j: number) => { let n = 0; for (let i = 0; i < w; i++) if (data[j * w + i] > 127) n++; return n; };
    let top = 0;
    while (!row(top)) top++;
    expect(row(top + 1)).toBeGreaterThan(0.9 * row(top + 6));
  });

  it('flat feet do not run into the next letter', async () => {
    const line = await letters('KXKAVRAYX', 1);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      let hit = 0;
      for (let j = 0; j < a.mask.height; j++) for (let k = 0; k < a.mask.width; k++) {
        if (a.mask.data[j * a.mask.width + k] < 128) continue;
        const x = Math.round(k + a.originX - b.originX), y = Math.round(j + a.originY - b.originY);
        if (x >= 0 && y >= 0 && x < b.mask.width && y < b.mask.height && b.mask.data[y * b.mask.width + x] > 127) hit++;
      }
      expect(hit, `pair ${i}`).toBe(0);
    }
  });
});
