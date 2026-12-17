/**
 * Text layer -> paper pieces. OWNER: fonts agent.
 *
 * Every visible character becomes one or more paper pieces (a letter, its strips/dots/folds),
 * plus optional backings (chip / outline). Piece keys: `g<index>` (letter at text index),
 * `g<index>.<k>` (sub-pieces), `b<index>` (backings). Array order = stacking order (bottom first).
 * All randomness is seeded: placement from layer.seed + character + occurrence (letters keep
 * their place/colour when other letters change), cut details from look.cut.seed ("re-cut").
 */
import type { PieceSource, SourceContext } from '../build/types';
import type { TextLayer, Vec2 } from '../model/types';
import { genericBackings, raiseOverBacking } from './backings';
import type { LetterEnv } from './common';
import { layoutText, type FontImpl, type LayoutResult } from './layout';
import { PAPER_FONTS } from './paperFonts';
import { PRINT_FONTS } from './printFonts';
import { makeRansom } from './ransom';
import { getFont } from './registry';

const IMPLS = new Map<string, FontImpl>();
for (const f of [makeRansom(), ...PAPER_FONTS, ...PRINT_FONTS]) IMPLS.set(f.id, f);

export function getFontImpl(id: string): FontImpl {
  return IMPLS.get(id) ?? IMPLS.get(getFont(id).id) ?? IMPLS.get('snip-block')!;
}

export function makeLetterEnv(layer: TextLayer, ctx: SourceContext): LetterEnv {
  const pxPerMm = ctx.pxPerMm * ctx.buildScale;
  // printed facet shading (origami) follows the lamp; quantised so tiny light tweaks don't matter
  const azDeg = Math.round((ctx.project.lighting?.azimuthDeg ?? 120) / 15) * 15;
  const az = (azDeg * Math.PI) / 180;
  const lightDir: Vec2 = [Math.cos(az), -Math.sin(az)];
  return {
    layer,
    ctx,
    capPx: Math.max(2, layer.sizeMm * pxPerMm),
    pxPerMm,
    fontLook: getFont(layer.fontId).look ?? {},
    lightDir,
  };
}

/** Layout only (no pieces) - for hit boxes, UI and tests. */
export async function letteringLayout(layer: TextLayer, ctx: SourceContext): Promise<LayoutResult> {
  const impl = getFontImpl(layer.fontId);
  const env = makeLetterEnv(layer, ctx);
  await impl.prepare?.(env);
  return layoutText(layer, impl, env);
}

export async function letteringSources(layer: TextLayer, ctx: SourceContext): Promise<PieceSource[]> {
  const impl = getFontImpl(layer.fontId);
  const env = makeLetterEnv(layer, ctx);
  await impl.prepare?.(env);
  const { glyphs } = layoutText(layer, impl, env);
  if (!glyphs.length) return [];
  const letters = impl.build(glyphs, env);
  const mode = layer.backing === 'font' ? impl.defaultBacking : layer.backing;
  if ((mode === 'chip' || mode === 'outline') && !impl.ownBacking?.includes(mode)) {
    const backs = genericBackings(glyphs, impl, env, mode);
    raiseOverBacking(letters, env);
    return [...backs, ...letters];
  }
  return letters;
}
