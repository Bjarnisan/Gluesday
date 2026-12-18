/**
 * Hole-punch dot lettering through the real cut: dots share pieces (far apart only), and every dot of
 * a multi-dot piece survives the cut tools as its own island (critic F10: the cut fix that keeps
 * small islands of exact outlines never reached the app while the font emitted one piece per dot).
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '../cut';
import { pointInRing } from '../geometry/polygon';
import { letteringSources } from './lettering';
import { punchGroupMinMm } from './punch';
import type { PieceSource, SourceContext } from '../build/types';
import type { CutToolId, Project, TextLayer, Vec2 } from '../model/types';
import { captureFinish, captureFor } from '../model/capture';

function ctxFor(tool: CutToolId, skill: number): SourceContext {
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
    // the layer's effective look (the build merges layer overrides into ctx.look)
    look: {
      cut: { tool, skill, marginMm: 0, marginFill: 'paper', fillHoles: false, roughness: 0.2, seed: 42 },
      paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
    },
  };
}

function layer(text: string, sizeMm: number, tool: CutToolId, skill: number): TextLayer {
  return {
    id: 'l1',
    kind: 'text',
    name: 't',
    visible: true,
    locked: false,
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: { cut: { tool, skill } },
    seed: 1234,
    text,
    fontId: 'punch-dots',
    sizeMm,
    letterSpacing: 0.08,
    lineSpacing: 1.35,
    align: 'center',
    colorMode: 'single',
    palette: ['#d62828'],
    letterColors: [],
    jitter: 0.1,
    backing: 'none',
    backingColor: null,
  } as TextLayer;
}

const centre = (r: Vec2[]): Vec2 => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

/** Dots per piece, dots whose centre is not inside the cut, and dots sharing a cut island. */
function cutDots(srcs: PieceSource[], pxPerMm: number) {
  let dots = 0, lost = 0, merged = 0;
  for (const s of srcs) {
    const cs = s.outline!.map(centre);
    dots += cs.length;
    const rings = cutPiece(s, pxPerMm).rings;
    const seen = new Set<number>();
    for (const c of cs) {
      const hits = rings.map((r, i) => (pointInRing(c[0], c[1], r) ? i : -1)).filter((i) => i >= 0);
      if (hits.length % 2 === 0) {
        lost++;
        continue;
      }
      if (seen.has(hits[0])) merged++;
      seen.add(hits[0]);
    }
  }
  return { pieces: srcs.length, dots, lost, merged };
}

describe('punch dots share pieces and keep every dot through the cut', () => {
  it('dots of 0.7 mm and up share pieces; every dot survives the precise tools, none welded', async () => {
    // 5 mm caps: 0.74 mm dots; 6.5 mm: 0.97 mm; 12 mm: 1.8 mm. "MERRY" has 64 dots.
    for (const sizeMm of [5, 6.5, 12]) {
      for (const [tool, skill] of [['laser', 1], ['scissors', 0.2], ['scissors', 0.8], ['knife', 0.8], ['folded', 0.5]] as [CutToolId, number][]) {
        const ctx = ctxFor(tool, skill);
        const srcs = await letteringSources(layer('MERRY', sizeMm, tool, skill), ctx);
        const r = cutDots(srcs, ctx.pxPerMm);
        expect(r.dots, `${sizeMm} mm`).toBe(64);
        expect(r.pieces, `${sizeMm} mm ${tool}`).toBeLessThanOrEqual(20);
        expect(r.lost, `${sizeMm} mm ${tool} ${skill}: dots lost`).toBe(0);
        expect(r.merged, `${sizeMm} mm ${tool} ${skill}: dots welded`).toBe(0);
      }
    }
  }, 120000);

  it('smaller dots, and torn / burned dots below 2.5 mm, stay one piece per dot', async () => {
    expect(punchGroupMinMm('laser')).toBeLessThanOrEqual(0.7);
    expect(punchGroupMinMm('torn')).toBeGreaterThanOrEqual(2.5);
    expect(punchGroupMinMm('burned')).toBeGreaterThanOrEqual(2.5);
    const tiny = await letteringSources(layer('MERRY', 4, 'laser', 1), ctxFor('laser', 1));
    expect(tiny.length).toBe(64);
    for (const tool of ['torn', 'burned'] as CutToolId[]) {
      const ctx = ctxFor(tool, 0.5);
      const srcs = await letteringSources(layer('MERRY', 12, tool, 0.5), ctx);
      expect(srcs.length, tool).toBe(64);
      for (const s of srcs) expect(s.outline!.length).toBe(1);
    }
    // big torn dots (3 mm) share pieces again
    const big = await letteringSources(layer('MERRY', 20, 'torn', 0.5), ctxFor('torn', 0.5));
    expect(big.length).toBeLessThan(64);
  });
});
