/**
 * The cuts of pieces and cards saved before 26 Dec 2026, to a hundredth of a px: their looks carry no new mark, so their lines
 * stay. The numbers were written down with the program as it was before the hand-cut changes. They are never written anew to fit.
 */
import { describe, expect, it, vi } from 'vitest';
import { cutPiece } from '..';
import { cardOutline } from '../cardOutline';
import type { Ring } from '../../geometry/polygon';
import { createProject } from '../../model/factory';
import { CARD_SHAPE_VERSION, type CardShapeKind } from '../../model/cardShapes';
import type { CutToolId, PieceLook, Vec2 } from '../../model/types';
import { hashSeed } from '../../util/random';
import { circleRing, lookFor, maskFromRings, MM, source, starRing, TOOLS } from './fixtures';

// One drawn outline is cut many times here, by other hands: how far each spot lies from it is the same for all of them.
vi.mock('../../geometry/edt', async (orig) => {
  const real = await orig<typeof import('../../geometry/edt')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
  return { ...real, sdfFromCoverage: keptAnswers(real.sdfFromCoverage, 6) };
});

const num = (rings: readonly Ring[]) => rings.map((r) => r.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')).join('|');

const rect = (w: number, h: number, pad: number): Vec2[] => [[pad, pad], [pad + w, pad], [pad + w, pad + h], [pad, pad + h]];
const W = Math.round(90 * MM), C = W / 2;
const SUBJECTS: Record<string, Vec2[][]> = {
  rect: [rect(70 * MM, 70 * MM, 10 * MM)],
  ringed: [circleRing(C, C, 30 * MM), circleRing(C, C, 9 * MM).reverse()],
  star: [starRing(C, C, 34 * MM, 15 * MM)],
};

/** One number for the cuts of a tool: three subjects, five levels, the usual and the widest roughness, both older marks. */
function ofTool(tool: CutToolId): number {
  const all: string[] = [];
  for (const rings of Object.values(SUBJECTS))
    for (const skill of [0, 0.25, 0.5, 0.75, 1])
      for (const roughness of [0.2, 1])
        for (const mark of [{}, { v: 2 as const, tagsFall: true as const }]) {
          const look: PieceLook = lookFor(tool, skill, { roughness, ...mark });
          const src = source(maskFromRings(rings, W, W), look, { outline: rings.map((r) => r.map(([x, y]) => [x - C, y - C] as Vec2)) });
          const c = cutPiece(src, MM);
          all.push(num(c.rings), num(c.slits.map((s) => s.points)), num(c.front ?? []));
        }
  return hashSeed(all.join('#'));
}

function ofCard(kind: CardShapeKind | null, skill: number, edge: CutToolId | 'clean'): number {
  const p = createProject({ styleId: 'cutglue' });
  p.id = 'the-old-card';
  p.background.edge = edge;
  p.pieceDefaults = { skill };
  if (kind) p.background.shape = { v: CARD_SHAPE_VERSION, kind };
  else p.burnedAs = 3;
  return hashSeed(num(cardOutline(p)!.rings));
}

describe('cuts saved before keep their lines to the dot', () => {
  it('pieces, every tool', () => {
    expect(Object.fromEntries(TOOLS.map((t) => [t, ofTool(t)]))).toMatchInlineSnapshot(`
      {
        "burned": 4151090537,
        "deckle": 228589659,
        "folded": 591365557,
        "knife": 2194564693,
        "laser": 3933167679,
        "pinking": 2714595475,
        "scissors": 1953518779,
        "torn": 1069822015,
      }
    `);
  }, 600000);

  it('card outlines: shapes, the stamp edge, a burnt edge', () => {
    const got: number[] = [];
    for (const skill of [0, 0.5, 1])
      got.push(ofCard('stamp', skill, 'scissors'), ofCard('heart', skill, 'scissors'), ofCard('house', skill, 'knife'), ofCard('rounded', skill, 'burned'), ofCard(null, skill, 'burned'));
    expect(got).toMatchInlineSnapshot(`
      [
        2137411451,
        3655363917,
        377056541,
        3997580336,
        1491232015,
        3689728216,
        169048337,
        4268745700,
        2774851624,
        2216282542,
        2300356300,
        1119405521,
        719168595,
        237144698,
        1846770077,
      ]
    `);
  }, 120000);
});
