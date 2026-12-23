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
import type { RGB, TextLayer, Vec2 } from '../model/types';
import { hashSeed } from '../util/random';
import { genericBackings, raiseOverBacking } from './backings';
import type { LetterEnv } from './common';
import { isZeroWidth, layoutText, likelyDrawable, resolveLetterColors, setCanDrawProvider, type CanDraw, type FontImpl, type LayoutResult } from './layout';
import { PAPER_FONTS, withOwnStroke } from './paperFonts';
import { PRINT_FONTS } from './printFonts';
import { makeRansom } from './ransom';
import { getFont } from './registry';
import { makeStencilFont } from './stencil';

const IMPLS = new Map<string, FontImpl>();
for (const f of [makeRansom(), ...PAPER_FONTS, ...PRINT_FONTS, withOwnStroke(makeStencilFont())]) IMPLS.set(f.id, f);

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

/**
 * Exactly what `layer`'s font draws (the layout turns anything else into a gap): asks the font
 * for the glyph with the same seed the layout uses. Fonts whose files are not loaded yet fall
 * back to a font-independent guess (emoji and pictographs are not drawn).
 */
export function fontCanDraw(layer: TextLayer): CanDraw {
  const impl = getFontImpl(layer.fontId);
  const env = {
    layer,
    ctx: undefined as unknown as SourceContext,
    capPx: 100,
    pxPerMm: 300 / 25.4,
    fontLook: getFont(layer.fontId).look ?? {},
    lightDir: [0, -1] as Vec2,
  } satisfies LetterEnv;
  return (ch, occurrence) => {
    if (isZeroWidth(ch) || /\s/.test(ch)) return false;
    try {
      return impl.glyph(ch, env, hashSeed(layer.seed, ch, occurrence), { word: 0, line: 0, index: 0 }) !== null;
    } catch {
      return likelyDrawable(ch);
    }
  };
}

/**
 * Per-character colours of a lettering layer exactly as they appear on the card (see
 * layout.ts resolveLetterColors): null for spaces, line breaks and characters the font can't draw.
 */
export function resolveLayerLetterColors(layer: TextLayer): (RGB | null)[] {
  return resolveLetterColors(layer, fontCanDraw(layer));
}

// resolveLetterColors(layer) without a canDraw (the panels' swatches) asks the font exactly
setCanDrawProvider(fontCanDraw);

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
  // (marked so a small child's cut may spoil a letter; pictures and shapes are never spoilt that way)
  const letters = impl.build(glyphs, env).map((p): PieceSource => ({ ...p, lettering: true }));
  const mode = layer.backing === 'font' ? impl.defaultBacking : layer.backing;
  if ((mode === 'chip' || mode === 'outline') && !impl.ownBacking?.includes(mode)) {
    const backs = genericBackings(glyphs, impl, env, mode);
    raiseOverBacking(letters, env);
    return [...backs, ...letters];
  }
  return letters;
}
