/** Letters clipped out of print (TextLayer.clipV 2), and that lettering saved before draws as it did. */
import { beforeAll, describe, expect, it } from 'vitest';
import { setFontBytesLoader } from '../fontFiles';
import { letteringSources } from '../lettering';
import type { SourceContext } from '../../build/types';
import type { Project, TextLayer } from '../../model/types';
import { captureFinish, captureFor } from '../../model/capture';
import { createTextLayer } from '../../model/factory';

interface NodeFs {
  readFileSync(p: string): Uint8Array;
  readdirSync(p: string): string[];
}
let fs: NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const FS_ROOT = cwd + '/node_modules/@fontsource';

beforeAll(async () => {
  fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
  setFontBytesLoader(async (url) => {
    const name = decodeURIComponent(url.split('?')[0].split('/').pop()!);
    const fam = fs.readdirSync(FS_ROOT).find((f) => {
      try {
        fs.readFileSync(`${FS_ROOT}/${f}/files/${name}`);
        return true;
      } catch {
        return false;
      }
    })!;
    const b = fs.readFileSync(`${FS_ROOT}/${fam}/files/${name}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  });
});

function ctx(): SourceContext {
  const project = {
    id: 'p',
    styleId: 'cartoon',
    canvas: { widthPx: 1748, heightPx: 1240, dpi: 300, presetId: 'a6-landscape' },
    background: {} as Project['background'],
    finish: captureFinish(captureFor('clean'), false),
    layers: [],
    assets: {},
  } as unknown as Project;
  return {
    project,
    style: {} as SourceContext['style'],
    pxPerMm: 300 / 25.4,
    buildScale: 1,
    look: {
      cut: { tool: 'scissors', skill: 0.5, marginMm: 0.6, marginFill: 'paper', fillHoles: true, roughness: 0.2, seed: 42 },
      paper: { type: 'construction', tint: null, printMode: 'auto', halftoneLpi: 85, wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
    },
  };
}

const text = (fontId: string, extra: Partial<TextLayer> = {}): TextLayer =>
  ({
    id: 'l', kind: 'text', name: 't', visible: true, locked: false, transform: { x: 874, y: 620, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0, opacity: 1, look: {}, seed: 11, text: 'Merry Winter 24', fontId, sizeMm: 16, letterSpacing: 0.08, lineSpacing: 1.35,
    align: 'center', colorMode: 'alternate', palette: ['#1d1b1a', '#c0262d', '#f7f5ef', '#1d4f9a'], letterColors: [], backing: 'font', backingColor: null, ...extra,
  }) as TextLayer;

/** Everything a layer's pieces are: their outlines, papers and every call their print makes on a canvas, as one number. */
async function fingerprint(layer: TextLayer): Promise<number> {
  const log: string[] = [];
  const say = (v: unknown): string => (typeof v === 'number' ? v.toFixed(3) : typeof v === 'string' ? v : 'o');
  const c = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) =>
      k in t ? t[k] : (...a: unknown[]) => (log.push(`${k}(${a.map(say).join()})`), { addColorStop: (...b: unknown[]) => log.push(`stop(${b.map(say).join()})`) }),
    set: (t, k: string, v) => (log.push(`${k}=${say(v)}`), (t[k] = v), true),
  }) as unknown as OffscreenCanvasRenderingContext2D;
  for (const p of await letteringSources(layer, ctx())) {
    log.push(p.key, say(p.originX), say(p.originY), p.look.paper.type, say(p.elevationMm), p.fill.kind, JSON.stringify((p.outline ?? []).map((r) => r.map(([x, y]) => [say(x), say(y)]))));
    if (p.fill.kind === 'printed') (log.push(p.fill.paperColor), p.fill.draw(c, p.mask.width, p.mask.height));
  }
  let h = 2166136261;
  for (const ch of log.join(';')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** Taken from the code before clipped letters were changed. */
const BEFORE = {
  ransom: 2658442982,
  ransomOutline: 3981010213,
  headline: 3654266604,
};

describe('lettering saved before', () => {
  it('draws as it did', async () => {
    expect({
      ransom: await fingerprint(text('ransom')),
      ransomOutline: await fingerprint(text('ransom', { backing: 'outline' })),
      headline: await fingerprint(text('headline')),
    }).toEqual(BEFORE);
  });
});

describe('letters clipped out of print as they are made now', () => {
  it('new lettering carries the mark', () => {
    const p = ctx().project;
    expect(createTextLayer({ ...p, layers: [] } as Project, 'Snow').clipV).toBe(2);
  });
  it('headline letters are scraps with straight cuts, each with its own margin', async () => {
    const pieces = await letteringSources(text('headline', { clipV: 2 }), ctx());
    expect(pieces).toHaveLength(13);
    for (const p of pieces) {
      expect(p.outline![0].length).toBeGreaterThanOrEqual(4);
      expect(p.outline![0].length).toBeLessThanOrEqual(5);
    }
    // a card saved before, and a letter cut close by choice, follow the letter
    for (const extra of [{}, { clipV: 2 as const, backing: 'none' as const }]) {
      const close = await letteringSources(text('headline', extra), ctx());
      expect(Math.max(...close.map((p) => p.outline![0].length))).toBeGreaterThan(8);
    }
  });
  it('leaves newsprint and white paper bare, and prints black with one plate', async () => {
    const { asPrinted } = await import('../scraps');
    expect([asPrinted('#e6dfcc', true), asPrinted('#f7f5ef', false), asPrinted('#e8e1cf', false), asPrinted('#1d1b1a', true), asPrinted('#1d1b1a', false), asPrinted('#c0262d', true)]).toEqual(['#ffffff', '#ffffff', '#e8e1cf', '#222222', '#1d1b1a', '#c0262d']);
    for (const p of await letteringSources(text('headline', { clipV: 2 }), ctx())) expect(['#ffffff', '#222222']).toContain(p.fill.kind === 'printed' && p.fill.paperColor); // (dark under a light letter)
  });
  it('a clipped headline takes a colour of its palette seldom when there is black', async () => {
    const { resolveLetterColors } = await import('../layout');
    const reds = (clipV?: 2) => resolveLetterColors(text('headline', { clipV, text: 'ABCDEFGHIJKLMNOPQRSTUVWXYZABCDEFGHIJ', palette: ['#1d1b1a', '#c0262d'] })).filter((c) => c === '#c0262d').length;
    expect(reds()).toBe(18);
    expect(reds(2)).toBeGreaterThan(0);
    expect(reds(2)).toBeLessThan(11);
  });
});
