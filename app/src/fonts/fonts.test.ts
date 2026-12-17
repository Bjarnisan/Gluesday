/** Unit tests for the lettering engine (node environment, no canvas). */
import { describe, expect, it, beforeAll } from 'vitest';
import { setFontBytesLoader, loadFace } from './fontFiles';
import { flattenGlyph } from './ttf';
import { rasterizeRings, traceMask, signedArea, offsetMask, padMask, rectRing, circleRing } from './geom';
import { letteringLayout, letteringSources } from './lettering';
import { resolveLetterColors } from './layout';
import { FONTS } from './registry';
import { SKELETON_CHARS, getSkeleton } from './skeleton';
import type { SourceContext } from '../build/types';
import type { Project, TextLayer } from '../model/types';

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
    format: 'xmascard',
    version: 1,
    id: 'p',
    name: 't',
    createdAt: 0,
    updatedAt: 0,
    styleId: 'cartoon',
    canvas: { widthPx: 1500, heightPx: 2100, dpi: 300, presetId: '5x7-portrait' },
    background: {} as Project['background'],
    lighting: { azimuthDeg: 120, elevationDeg: 50, intensity: 1, ambient: 0.4, warmth: 0, softness: 0.5 },
    finish: { mode: 'clean', vignette: 0, grain: 0, showSurface: false },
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
