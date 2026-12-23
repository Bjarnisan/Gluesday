/**
 * Two copies of one letter on a card are not one shape twice: each copy has its own small differences, more at Daycare, a
 * little at Master paper artist, none at God-like; seeded by the copy, so the same card always comes out the same.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getStyle } from '../../model/styles';
import type { Ring } from '../../build/types';
import { letteringLayout, letteringSources } from '../lettering';
import { rasterizeRings, traceMask, type Mat } from '../geom';
import { setFontBytesLoader } from '../fontFiles';

// the font files from node_modules (node:fs without @types/node: the app tsconfig is browser-only)
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string): Uint8Array; readdirSync(p: string): string[] };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/') + '/node_modules/@fontsource';
  setFontBytesLoader(async (url) => {
    const name = decodeURIComponent(url.split('?')[0].split('/').pop()!);
    for (const fam of fs.readdirSync(root))
      try {
        const b = fs.readFileSync(`${root}/${fam}/files/${name}`);
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
      } catch {
        /* the next family */
      }
    throw new Error('font file not found: ' + url);
  });
});

const PPM = 300 / 25.4, CAP_MM = 20;
const card = (text: string, skill: number, fontId: string) => {
  const p = createProject({ styleId: 'cutglue' });
  p.pieceDefaults = { skill };
  const l = createTextLayer(p, text);
  l.seed = 77;
  l.fontId = fontId;
  l.sizeMm = CAP_MM;
  l.backing = 'none';
  return { l, ctx: { project: p, style: getStyle('cutglue'), pxPerMm: PPM, buildScale: 1, look: resolveLook(p, l) } };
};

/** Every copy of `ch` as a mask in its own glyph space (cap height 1, the copy's turn and size taken off again). */
async function copies(text: string, skill: number, fontId: string, ch: string): Promise<Uint8Array[]> {
  const { l, ctx } = card(text, skill, fontId);
  const { glyphs } = await letteringLayout(l, ctx);
  const pieces = (await letteringSources(l, ctx)).filter((p) => p.key.startsWith('g'));
  return glyphs.filter((g) => g.ch === ch).map((g) => {
    const rings: Ring[] = pieces.filter((p) => p.key.split('.')[0] === `g${g.index}`).flatMap((p) => (p.outline?.length ? p.outline : traceMask(p.mask)).map((r) => r.map(([x, y]) => [x + p.originX, y + p.originY] as [number, number])));
    const [a, b, c, d, e, f] = g.mat as Mat, det = a * d - b * c;
    const back = ([x, y]: [number, number]): [number, number] => [(d * (x - e) - c * (y - f)) / det, (-b * (x - e) + a * (y - f)) / det];
    return rasterizeRings(rings.map((r) => r.map((p) => { const q = back(p); return [q[0] * S + 60, q[1] * S + 220] as [number, number]; })), W, H).data;
  });
}
const S = 120, W = 360, H = 300;
/** How far apart two outlines are on average, mm: the area between them over the outline's length. */
function shiftMm(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let off = 0, edge = 0;
  for (let k = W; k < a.length - W; k++) {
    const p = a[k] > 127;
    if (p !== b[k] > 127) off++;
    if (p && (a[k - 1] <= 127 || a[k + 1] <= 127 || a[k - W] <= 127 || a[k + W] <= 127)) edge++;
  }
  return (off / edge) * (CAP_MM / S);
}
/** Mean shift between the two copies of R, A and N in MERRY ANNA. */
async function apart(skill: number, fontId: string): Promise<number> {
  let sum = 0;
  for (const ch of ['R', 'A', 'N']) {
    const [a, b] = await copies('MERRY ANNA', skill, fontId, ch);
    sum += shiftMm(a, b);
  }
  return sum / 3;
}

// fonts whose letters are drawn the same for every copy by design (torn, kinder, pinked and ransom differ at every level anyway; headline
// and burnt serif are printed type, the same print for every copy, cut out each its own way)
const FONTS = ['snip-block', 'stencil-cut', 'folded-ribbon', 'origami-facet', 'puffy-layered'];

describe('each copy of a letter its own', () => {
  it.each(FONTS)('%s: more at Daycare, a little at Master, none at God-like', async (font) => {
    const [day, week, master, god] = [await apart(0, font), await apart(0.5, font), await apart(0.75, font), await apart(1, font)];
    const at = `Daycare ${day.toFixed(3)}, Weekend ${week.toFixed(3)}, Master ${master.toFixed(3)}, God-like ${god.toFixed(3)} mm`;
    // (what is left at God-like is where the letters fall between the pixels)
    expect(god, at).toBeLessThan(0.04);
    expect(master, at).toBeGreaterThan(0.1);
    expect(week, at).toBeGreaterThan(1.2 * master);
    expect(day, at).toBeGreaterThan(1.5 * master);
  });

  it('two Rs in one word differ at Daycare and are one shape at God-like', async () => {
    const [a, b] = await copies('ERR', 0, 'snip-block', 'R');
    expect(shiftMm(a, b)).toBeGreaterThan(0.3);
    const [c, d] = await copies('ERR', 1, 'snip-block', 'R');
    expect(shiftMm(c, d)).toBeLessThan(0.04);
  });

  it('stays a small change: every copy keeps most of the letter where the typeface has it', async () => {
    for (const font of FONTS)
      for (const ch of ['R', 'A', 'N']) {
        const [exact] = await copies('MERRY ANNA', 1, font, ch);
        for (const own of await copies('MERRY ANNA', 0.5, font, ch)) expect(shiftMm(own, exact), `${font} ${ch}`).toBeLessThan(0.9);
      }
  });

  it('the same card made twice is the same, and a copy keeps its shape when other letters change', async () => {
    const [a] = await copies('MERRY ANNA', 0.5, 'snip-block', 'R');
    const [b] = await copies('MERRY ANNA', 0.5, 'snip-block', 'R');
    expect(Array.from(a)).toEqual(Array.from(b));
    const [c] = await copies('MERRY', 0.5, 'snip-block', 'R');
    expect(shiftMm(a, c)).toBeLessThan(0.04);
  });
});
