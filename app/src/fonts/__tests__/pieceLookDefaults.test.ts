/**
 * The builder's side of the piece-defaults precedence (docs/PIECE_DEFAULTS.md section 2, item 2): fonts/common.ts
 * pieceLook must read the project's piece defaults from the build context, so a font's suggestion never beats the
 * owner's card-wide choice. (model/__tests__/pieceDefaults.test.ts covers withDefaults itself; this covers the wiring
 * from SourceContext.project, which no font exercises today because none suggests a skill or a glue type.)
 */
import { describe, expect, it } from 'vitest';
import { pieceLook, type LetterEnv } from '../common';
import { resolveLook } from '../../model/look';
import type { LookOverrides, PieceDefaults, TextLayer } from '../../model/types';

const SEED = 7;

function env(pd: PieceDefaults | undefined, fontLook: LookOverrides, layerLook: LookOverrides = {}): LetterEnv {
  const project = { styleId: 'cutglue', pieceDefaults: pd };
  const layer = { kind: 'text', look: layerLook, seed: SEED } as unknown as TextLayer;
  // ctx.look is what the builder resolves first: style, per-kind look, project defaults, the piece's own overrides
  const look = resolveLook(project, layer);
  return { layer, ctx: { project, look } as unknown as LetterEnv['ctx'], capPx: 10, pxPerMm: 1, fontLook, lightDir: [0, -1] };
}

describe('pieceLook reads the project piece defaults from the build context', () => {
  const fontLook: LookOverrides = { cut: { tool: 'knife', skill: 0.2 }, glue: { type: 'pva' } };

  it('without project defaults the font suggestion applies', () => {
    const l = pieceLook(env(undefined, fontLook));
    expect(l.cut.skill).toBe(0.2);
    expect(l.glue.type).toBe('pva');
    expect(l.cut.tool).toBe('knife');
  });

  it('a project default beats the font for that field only, in the base look and in an extra suggestion', () => {
    const l = pieceLook(env({ skill: 0.8 }, fontLook));
    expect(l.cut.skill).toBe(0.8);
    expect(l.cut.tool).toBe('knife');
    expect(l.glue.type).toBe('pva');
    const both = pieceLook(env({ skill: 0.8, glueType: 'none' }, fontLook), { cut: { skill: 0.1 }, glue: { type: 'hot-glue' } });
    expect(both.cut.skill).toBe(0.8);
    expect(both.glue.type).toBe('none');
  });

  it("the piece's own value still wins over everything", () => {
    const l = pieceLook(env({ skill: 0.8 }, fontLook, { cut: { skill: 0.9 } }));
    expect(l.cut.skill).toBe(0.9);
  });
});
