/** Unit tests for the lettering engine (node environment, no canvas). */
import { describe, expect, it, beforeAll } from 'vitest';
import { setFontBytesLoader, loadFace } from './fontFiles';
import { flattenGlyph } from './ttf';
import { rasterizeRings, traceMask, signedArea, offsetMask, padMask, rectRing, circleRing } from './geom';
import { getFontImpl, letteringLayout, letteringSources, makeLetterEnv, resolveLayerLetterColors } from './lettering';
import { layoutText, resolveLetterColors } from './layout';
import { sourceSign } from '../build/sourceSign';
import { colorDistance } from './common';
import { FONTS } from './registry';
import { SKELETON_CHARS, getSkeleton } from './skeleton';
import type { SourceContext } from '../build/types';
import type { Project, TextLayer } from '../model/types';
import { captureFinish, captureFor } from '../model/capture';

// node:fs without @types/node (the app tsconfig is browser-only)
interface NodeFs {
  readFileSync(p: string): Uint8Array;
  readdirSync(p: string): string[];
}
let fs: NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const FS_ROOT = cwd + '/node_modules/@fontsource';

function findFontFile(url: string): string {
  const name = decodeURIComponent(url.split('?')[0].split('/').pop()!);
  for (const fam of fs.readdirSync(FS_ROOT)) {
    const p = `${FS_ROOT}/${fam}/files/${name}`;
    try {
      fs.readFileSync(p);
      return p;
    } catch {
      /* next */
    }
  }
  throw new Error('font file not found: ' + url);
}

beforeAll(async () => {
  fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
  setFontBytesLoader(async (url) => {
    const b = fs.readFileSync(findFontFile(url));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  });
});

function fakeCtx(): SourceContext {
  const project = {
    format: 'gluesday',
    version: 1,
    id: 'p',
    name: 't',
    createdAt: 0,
    updatedAt: 0,
    styleId: 'cartoon',
    canvas: { widthPx: 1500, heightPx: 2100, dpi: 300, presetId: '5x7-portrait' },
    background: {} as Project['background'],
    lighting: { azimuthDeg: 120, elevationDeg: 50, intensity: 1, ambient: 0.4, warmth: 0, softness: 0.5 },
    finish: captureFinish(captureFor('clean'), false),
    layers: [],
    assets: {},
    referenceAssetIds: [],
  } as unknown as Project;
  return {
    project,
    style: {} as SourceContext['style'],
    pxPerMm: 300 / 25.4,
    buildScale: 1,
    look: {
      cut: { tool: 'scissors', skill: 0.6, marginMm: 0.6, marginFill: 'paper', fillHoles: true, roughness: 0.2, seed: 42 },
      paper: { type: 'construction', tint: null, printMode: 'posterize', halftoneLpi: 85, wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
    },
  };
}

function textLayer(text: string, fontId: string, extra: Partial<TextLayer> = {}): TextLayer {
  return {
    id: 'l1',
    kind: 'text',
    name: 't',
    visible: true,
    locked: false,
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: {},
    seed: 1234,
    text,
    fontId,
    sizeMm: 14,
    letterSpacing: 0.08,
    lineSpacing: 1.35,
    align: 'center',
    colorMode: 'alternate',
    palette: ['#d62828', '#2a9d3c', '#f4d35e'],
    letterColors: [],
    jitter: 0.4,
    backing: 'font',
    backingColor: null,
    ...extra,
  };
}

describe('puffy letters on foam', () => {
  it('a letter too thin for a foam pad is stuck flat on the layer below, a big one stands on pads', async () => {
    const of = async (sizeMm: number) => (await letteringSources(textLayer('ER', 'puffy-layered', { sizeMm }), fakeCtx())).filter((p) => p.key.startsWith('g'));
    for (const p of await of(5)) {
      expect(p.look.glue.type).toBe('glue-stick');
      expect(p.elevationMm).toBeLessThan(0.5);
    }
    for (const p of await of(24)) {
      expect(p.look.glue.type).toBe('foam-pads');
      expect(p.elevationMm).toBeGreaterThan(1);
    }
  });
});

describe('ttf parser', () => {
  it('parses Anton and flattens glyphs', async () => {
    const f = await loadFace('anton');
    expect(f.unitsPerEm).toBeGreaterThan(0);
    expect(f.capHeight).toBeGreaterThan(0);
    const o = f.glyph(f.glyphIndex('O'.codePointAt(0)!));
    const rings = flattenGlyph(o, 1 / f.capHeight, 0.002);
    expect(rings.length).toBe(2);
    const H = f.glyph(f.glyphIndex('H'.codePointAt(0)!));
    expect(H.advance).toBeGreaterThan(0);
    // y down: the top of H is at -capHeight
    const hr = flattenGlyph(H, 1 / f.capHeight, 0.002);
    const minY = Math.min(...hr.flat().map((p) => p[1]));
    expect(minY).toBeCloseTo(-1, 1);
  });
  it('reads GPOS kerning', async () => {
    const f = await loadFace('playfair-900');
    const A = f.glyphIndex('A'.codePointAt(0)!);
    const V = f.glyphIndex('V'.codePointAt(0)!);
    expect(f.kerning(A, V)).toBeLessThan(0);
  });
});

describe('geometry', () => {
  it('rasterizes with exact area and traces back', () => {
    const sq = rectRing(3.25, 4.5, 23.25, 14.5);
    const m = rasterizeRings([sq], 30, 20);
    let sum = 0;
    for (const v of m.data) sum += v / 255;
    expect(sum).toBeCloseTo(200, 0);
    const t = traceMask(m);
    expect(t.length).toBe(1);
    expect(Math.abs(signedArea(t[0]))).toBeCloseTo(200, -0.5);
  });
  it('union of overlapping polygons has no holes', () => {
    const m = rasterizeRings([circleRing(20, 20, 10), circleRing(30, 20, 10)], 50, 40);
    expect(traceMask(m).length).toBe(1);
  });
  it('dilates by the requested radius', () => {
    const m = padMask(rasterizeRings([rectRing(2, 2, 12, 12)], 14, 14), 10);
    const g = offsetMask(m, 4);
    const t = traceMask(g);
    const xs = t[0].map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(18, 0);
  });
});

describe('skeleton alphabet', () => {
  it('covers the required characters', () => {
    for (const ch of [...SKELETON_CHARS, 'a', 'z', 'å', 'é', 'æ', 'ø']) expect(getSkeleton(ch, 0.25), ch).not.toBeNull();
  });
});

describe('lettering layout', () => {
  it('is deterministic', async () => {
    const ctx = fakeCtx();
    for (const f of FONTS) {
      const a = await letteringLayout(textLayer('MERRY XMAS 2026!', f.id), ctx);
      const b = await letteringLayout(textLayer('MERRY XMAS 2026!', f.id), ctx);
      expect(a.glyphs.map((g) => g.mat)).toEqual(b.glyphs.map((g) => g.mat));
      expect(a.glyphs.length).toBe(14);
    }
  });
  it('keeps letter jitter when other letters change', async () => {
    const ctx = fakeCtx();
    const a = await letteringLayout(textLayer('HO HO HO', 'snip-block'), ctx);
    const b = await letteringLayout(textLayer('HO HA HO', 'snip-block'), ctx);
    expect(a.glyphs[0].rotation).toBe(b.glyphs[0].rotation);
    expect(a.glyphs[1].rotation).toBe(b.glyphs[1].rotation);
    expect(a.glyphs[4].rotation).toBe(b.glyphs[4].rotation); // 3rd 'H'
  });
  it('centres multi-line text and respects cap height', async () => {
    const ctx = fakeCtx();
    const L = await letteringLayout(textLayer('HO\nHO', 'snip-block', { jitter: 0 }), ctx);
    const capPx = 14 * (300 / 25.4);
    expect(L.height).toBeCloseTo(capPx * (1 + 1.35), 3);
    const ys = L.glyphs.map((g) => g.pen[1]);
    expect(ys[0]).toBeCloseTo(-ys[2] + capPx, 3);
  });
  it('uses per-letter custom colours', async () => {
    const ctx = fakeCtx();
    const L = await letteringLayout(textLayer('AB C', 'snip-block', { colorMode: 'custom', letterColors: ['#000001', null, null, '#000003'] }), ctx);
    expect(L.glyphs.map((g) => g.color)).toEqual(['#000001', '#2a9d3c', '#000003']);
  });
  it('indexes letters by code point, like [...text]', async () => {
    const ctx = fakeCtx();
    const text = '🎄 A\r\nB';
    const L = await letteringLayout(textLayer(text, 'snip-block', { colorMode: 'custom', letterColors: [null, null, '#00000a', null, null, '#00000b'] }), ctx);
    const chars = [...text];
    for (const g of L.glyphs) expect(chars[g.index]).toBe(g.ch);
    expect(L.glyphs.find((g) => g.ch === 'A')?.color).toBe('#00000a');
    expect(L.glyphs.find((g) => g.ch === 'B')?.color).toBe('#00000b');
  });
  it('resolveLetterColors matches the rendered colours in every mode', async () => {
    const ctx = fakeCtx();
    const modes: Partial<TextLayer>[] = [
      { colorMode: 'single' },
      { colorMode: 'alternate' },
      { colorMode: 'palette-random' },
      { colorMode: 'custom', letterColors: [null, '#000001', null, null, '#000002'] },
    ];
    for (const m of modes) {
      const layer = textLayer('NOEL  2026\nHO!', 'snip-block', m);
      const L = await letteringLayout(layer, ctx);
      const res = resolveLetterColors(layer);
      expect(res.length).toBe([...layer.text].length);
      for (const g of L.glyphs) expect(res[g.index], `${m.colorMode} ${g.ch}`).toBe(g.color);
      expect(res[4]).toBeNull();
      // materialising them into 'custom' changes nothing on the card
      const custom = await letteringLayout({ ...layer, colorMode: 'custom', letterColors: res }, ctx);
      expect(custom.glyphs.map((g) => g.color)).toEqual(L.glyphs.map((g) => g.color));
    }
  });
});

describe('letter colours', () => {
  it('skips characters the font cannot draw (emoji) without shifting the colours after them', async () => {
    const ctx = fakeCtx();
    const text = 'A🎄B❤️C';
    for (const id of ['snip-block', 'headline', 'ransom']) {
      const layer = textLayer(text, id, { palette: ['#000001', '#000002'] });
      const L = await letteringLayout(layer, ctx);
      expect(L.glyphs.map((g) => g.ch), id).toEqual(['A', 'B', '❤', 'C']);
      expect(L.glyphs.map((g) => g.color), id).toEqual(['#000001', '#000002', '#000001', '#000002']);
      for (const res of [resolveLetterColors(layer), resolveLayerLetterColors(layer)]) {
        for (const g of L.glyphs) expect(res[g.index], `${id} ${g.ch}`).toBe(g.color);
        const chars = [...text];
        chars.forEach((ch, i) => {
          if (ch === '🎄' || ch === '️') expect(res[i]).toBeNull();
        });
      }
    }
  });
  it('resolveLetterColors asks the font by default (symbols a dot font cannot punch)', async () => {
    const ctx = fakeCtx();
    // '@' is an ordinary character (likelyDrawable) but Hole-Punch Dots has no pattern for it
    const layer = textLayer('A@B', 'punch-dots', { palette: ['#000001', '#000002'] });
    const L = await letteringLayout(layer, ctx);
    expect(L.glyphs.map((g) => g.ch)).toEqual(['A', 'B']);
    const res = resolveLetterColors(layer);
    expect(res).toEqual(['#000001', null, '#000002']);
  });
  it('every font honours single, alternate, random and per-letter colours', async () => {
    const ctx = fakeCtx();
    const custom = ['#1d6fb8', '#f2c14e', '#d62828', '#2a9d3c'];
    for (const f of FONTS) {
      for (const m of [
        { colorMode: 'single' as const, palette: ['#123456'] },
        { colorMode: 'alternate' as const, palette: ['#123456', '#a51c30'] },
        { colorMode: 'custom' as const, letterColors: custom },
      ]) {
        const layer = textLayer('NOEL', f.id, { ...m, jitter: 0 });
        const L = await letteringLayout(layer, ctx);
        const pieces = await letteringSources(layer, ctx);
        for (const g of L.glyphs) {
          const mine = pieces.filter((p) => p.key === `g${g.index}` || p.key.startsWith(`g${g.index}.`));
          expect(mine.length, `${f.id} ${m.colorMode} ${g.ch}`).toBeGreaterThan(0);
          const used = new Set<string>();
          for (const p of mine) {
            if (p.fill.kind === 'color') used.add(p.fill.color.toLowerCase());
            else if (p.fill.kind === 'printed') {
              used.add(p.fill.paperColor.toLowerCase());
              for (const c of recordFills(p.fill.draw, p.mask.width, p.mask.height)) used.add(c.toLowerCase());
            }
          }
          // printed ink may be a shade deeper (letterpress) or facet-shaded (origami)
          const near = [...used].some((c) => /^#[0-9a-f]{6}$/.test(c) && colorDistance(c, g.color) < 0.12);
          expect(near, `${f.id} ${m.colorMode} ${g.ch} ${g.color} in ${[...used].join(',')}`).toBe(true);
        }
      }
    }
  });
});

/** Runs a printed fill against a recording 2D context; returns the colours used by fill(). */
function recordFills(draw: (c: OffscreenCanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number): string[] {
  const used: string[] = [];
  const state = { fillStyle: '#000000' as unknown };
  const noop = () => {};
  const grad = { addColorStop: noop };
  const c = new Proxy(state as Record<string, unknown>, {
    get(t, k) {
      if (k === 'fill' || k === 'fillRect') return () => typeof t.fillStyle === 'string' && used.push(t.fillStyle);
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      if (k in t) return t[k as string];
      return noop;
    },
    set(t, k, v) {
      t[k as string] = v;
      return true;
    },
  }) as unknown as OffscreenCanvasRenderingContext2D;
  draw(c, w, h);
  return used;
}

describe('paper fonts', () => {
  it('torn strips and folded ribbon are deterministic and cover every stroke', async () => {
    const ctx = fakeCtx();
    for (const id of ['torn-strip', 'folded-ribbon']) {
      const a = await letteringSources(textLayer('SOGB', id), ctx);
      const b = await letteringSources(textLayer('SOGB', id), ctx);
      expect(a.map((p) => p.key)).toEqual(b.map((p) => p.key));
      expect(a.map((p) => p.mask.data.length)).toEqual(b.map((p) => p.mask.data.length));
      // every letter has several strips/segments
      for (const g of ['g0', 'g1', 'g2', 'g3']) expect(a.filter((p) => p.key.startsWith(`${g}.`)).length, `${id} ${g}`).toBeGreaterThanOrEqual(2);
    }
  });
  it('small torn strips are torn by the font (knife follows), large ones by the torn tool', async () => {
    const ctx = fakeCtx();
    const small = await letteringSources(textLayer('SOGB', 'torn-strip', { sizeMm: 7 }), ctx);
    expect(small.length).toBeGreaterThanOrEqual(8);
    for (const p of small) {
      expect(p.look.cut.tool).toBe('knife');
      expect(p.fill.kind).toBe('printed');
    }
    const big = await letteringSources(textLayer('SOGB', 'torn-strip', { sizeMm: 30 }), ctx);
    for (const p of big) expect(p.look.cut.tool).toBe('torn');
  });
  it('stencil letters are split by knife bridges and have no holes', async () => {
    const ctx = fakeCtx();
    const pieces = await letteringSources(textLayer('OI', 'stencil-cut', { jitter: 0 }), ctx);
    const o = pieces.find((p) => p.key === 'g0')!;
    const i = pieces.find((p) => p.key === 'g1')!;
    // the O falls apart into two halves held by the bridges: two outer rings, no counter hole
    expect(o.outline!.length).toBe(2);
    expect(new Set(o.outline!.map((r) => Math.sign(signedArea(r)))).size).toBe(1);
    expect(i.outline!.length).toBe(1);
    expect(o.look.cut.tool).toBe('knife');
  });
  it('punch dots: one piece per dot when tiny, far-apart dots share pieces from ~0.7 mm dots', async () => {
    const ctx = fakeCtx();
    const px = ctx.pxPerMm;
    const centre = (r: number[][]) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
    // M on the 5 x 5 grid has 13 dots; 4 mm caps: 0.6 mm dots
    const small = await letteringSources(textLayer('M', 'punch-dots', { sizeMm: 4, colorMode: 'single' }), ctx);
    expect(small.length).toBe(13);
    for (const p of small) expect(p.outline!.length).toBe(1);
    for (const sizeMm of [6.5, 20]) {
      const big = await letteringSources(textLayer('M', 'punch-dots', { sizeMm, colorMode: 'single' }), ctx);
      expect(big.length).toBeLessThan(13);
      expect(big.reduce((s, p) => s + p.outline!.length, 0)).toBe(13);
      for (const p of big) {
        const cs = p.outline!.map((r) => centre(r));
        const rad = Math.max(...p.outline![0].map((q) => Math.hypot(q[0] - cs[0][0], q[1] - cs[0][1])));
        for (let a = 0; a < cs.length; a++)
          for (let b = a + 1; b < cs.length; b++) {
            // dots in one piece keep >= 0.8 mm of air (cut tools bridge narrower gaps)
            expect(Math.hypot(cs[a][0] - cs[b][0], cs[a][1] - cs[b][1]) - 2 * rad).toBeGreaterThan(0.79 * px);
          }
      }
    }
  });
  it('no font throws on tiny letters in a quick low-res build', async () => {
    const ctx = { ...fakeCtx(), pxPerMm: 1.5, buildScale: 0.13 };
    for (const f of FONTS) {
      for (const sizeMm of [1.5, 3]) {
        const pieces = await letteringSources(textLayer('Hi. B,8!', f.id, { sizeMm }), ctx);
        expect(Array.isArray(pieces), `${f.id} ${sizeMm}`).toBe(true);
      }
    }
  });
  it('punch dots: ß uses its own pattern (not an S with a dot over it)', async () => {
    const ctx = fakeCtx();
    // the ß pattern has 12 dots (S = 13, + 1 "accent" before the fix)
    const pieces = await letteringSources(textLayer('ß', 'punch-dots', { sizeMm: 6.5, colorMode: 'single' }), ctx);
    expect(pieces.reduce((s, p) => s + p.outline!.length, 0)).toBe(12);
  });
  it('folded ribbon folds only at sharp turns: S is one strip with two folds', async () => {
    const ctx = fakeCtx();
    const pieces = await letteringSources(textLayer('S', 'folded-ribbon', { jitter: 0 }), ctx);
    expect(pieces.length).toBe(3);
  });
  it('small pinked letters keep their counters open', async () => {
    const ctx = fakeCtx();
    for (const sizeMm of [6.5, 12]) {
      const pieces = await letteringSources(textLayer('RA', 'pinked-block', { sizeMm, jitter: 0 }), ctx);
      for (const p of pieces) expect(p.outline!.length, `${sizeMm} ${p.key}`).toBeGreaterThanOrEqual(2);
    }
  });
  it('stencil: lower case (small caps) picks the stroke weight by its own drawn height', async () => {
    // 'p' at 10 mm is drawn 7.6 mm tall, so it must use the lighter small-letter strokes (the
    // heavy ones closed its bowl under the knife in zine / kindergarten / rustic)
    const ctx = fakeCtx();
    // ink area relative to the letter size: the stroke weight
    const weight = async (sizeMm: number) => {
      const [p] = await letteringSources(textLayer('p', 'stencil-cut', { sizeMm, jitter: 0 }), ctx);
      return Math.abs(p.outline!.reduce((s, r) => s + signedArea(r), 0)) / sizeMm ** 2;
    };
    const small = await weight(7);
    const big = await weight(14);
    const at10 = await weight(10);
    expect(big / small, `${small} ${at10} ${big}`).toBeGreaterThan(1.05);
    expect(Math.abs(at10 - small), `${small} ${at10} ${big}`).toBeLessThan(Math.abs(at10 - big));
  });
  it('silhouette print: chip fonts cut the letters themselves from plain coloured paper', async () => {
    const ctx = fakeCtx();
    ctx.look = { ...ctx.look, paper: { ...ctx.look.paper, tint: '#141312', printMode: 'none' } };
    for (const id of ['ransom', 'burnt-serif', 'headline']) {
      const pieces = await letteringSources(textLayer('NOEL', id), ctx);
      expect(pieces.length, id).toBe(4);
      for (const p of pieces) expect(p.fill.kind, `${id} ${p.key}`).toBe('color');
    }
  });
  it('silhouette print: every font shows the letter colour, not the black paper', async () => {
    // the renderer prints any print mode but 'none' ONTO the paper tint (black): the letter
    // colour must be the paper itself
    const ctx = fakeCtx();
    ctx.look = { ...ctx.look, paper: { ...ctx.look.paper, tint: '#141312', printMode: 'none' } };
    for (const f of FONTS) {
      const layer = textLayer('NOEL', f.id, { colorMode: 'single', palette: ['#c9a227'], jitter: 0 });
      const pieces = await letteringSources(layer, ctx);
      expect(pieces.length, f.id).toBeGreaterThan(0);
      for (const p of pieces) {
        if (!p.key.startsWith('g')) continue; // backings
        expect(p.look.paper.printMode, `${f.id} ${p.key}`).toBe('none');
      }
    }
    // an explicit layer print mode is the user's choice (ctx.look is resolved with the layer's
    // overrides by the builder)
    const ctx2 = { ...ctx, look: { ...ctx.look, paper: { ...ctx.look.paper, printMode: 'photocopy' as const } } };
    const own = await letteringSources(textLayer('NOEL', 'ransom', { look: { paper: { printMode: 'photocopy' } } }), ctx2);
    for (const p of own) expect(p.look.paper.printMode).toBe('photocopy');
  });
});

describe('lettering pieces', () => {
  it('builds valid pieces for every font', async () => {
    const ctx = fakeCtx();
    for (const f of FONTS) {
      const pieces = await letteringSources(textLayer('Ho ♥ 2026!', f.id), ctx);
      expect(pieces.length, f.id).toBeGreaterThanOrEqual(7);
      const keys = new Set<string>();
      for (const p of pieces) {
        expect(keys.has(p.key), `${f.id} ${p.key}`).toBe(false);
        keys.add(p.key);
        expect(p.mask.data.length).toBe(p.mask.width * p.mask.height);
        expect(p.outline && p.outline.length, `${f.id} ${p.key}`).toBeTruthy();
        let cov = 0;
        for (const v of p.mask.data) cov += v;
        expect(cov, `${f.id} ${p.key}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('letters made one by one (FontImpl.apart)', () => {
  it.each(FONTS.map((f) => f.id))('%s: says so only if it gives the same pieces in the same order', async (id) => {
    const i = getFontImpl(id);
    let same = true;
    for (const [text, extra, skill] of [['Merry Christmas, 2026!', {}, 0.6], ['OOH\nab', { colorMode: 'palette-random' }, 0.1], ['A very merry Christmas and a happy new year to all of you', { clipV: 2 }, 0.3], ['NOEL', { sizeMm: 6, backing: 'outline' }, 0.95], ['Aa Bb', { backing: 'chip', clipV: 2, colorMode: 'single' }, 0.4]] as [string, Partial<TextLayer>, number][]) {
      const layer = textLayer(text, id, extra), ctx = fakeCtx();
      ctx.look.cut.skill = skill as typeof ctx.look.cut.skill;
      const env = makeLetterEnv(layer, ctx);
      await i.prepare?.(env);
      const { glyphs } = layoutText(layer, i, env), signs = (l: ReturnType<typeof i.build>) => l.map((s) => sourceSign(s, '') ?? 'one of a kind');
      const all = signs(i.build(glyphs, env)), each = signs(glyphs.flatMap((g) => i.build([g], env)));
      expect(all.length).toBeGreaterThan(0);
      if (JSON.stringify(all) !== JSON.stringify(each) || all.includes('one of a kind')) same = false;
    }
    expect(i.apart ?? false).toBe(same);
  });
});
