/**
 * Text layout for cut-out lettering: lines, alignment, tracking, kerning, per-letter jitter and
 * per-letter colours. Font-independent; fonts supply glyph boxes (fonts/common.ts GlyphBox).
 */
import type { PieceSource, Ring } from '../build/types';
import type { RGB, TextLayer, Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import type { GlyphBox, InkProfile, LetterEnv, PlacedGlyph } from './common';
import { colorDistance } from './common';
import { matMul, matRotate, matScale, matTranslate, type Mat } from './geom';

/** One em in cap units (letterSpacing is given in em). */
export const EM = 1.4;

export interface LayoutFont {
  /** Advance of a space in cap units. */
  spaceWidth: number;
  /** Measures a character; null = not drawable (treated like a narrow space). */
  glyph(ch: string, env: LetterEnv, seed: number, info: { word: number; line: number; index: number }): GlyphBox | null;
  /** Pair kerning in cap units (negative = tighter). Default: optical profile kerning. */
  kern?(a: GlyphBox, b: GlyphBox, env: LetterEnv): number;
  /** Multipliers of the layer jitter for this font (natural irregularity). */
  jitter?: { rot?: number; baseline?: number; size?: number; x?: number; min?: number };
  /** Ideal ink gap between letters in cap units, used by optical kerning. */
  opticalGap?: number;
}

/** A cut-out font implementation: layout metrics + piece builder. */
export interface FontImpl extends LayoutFont {
  id: string;
  /** Loads resources (font files) needed before layout. */
  prepare?(env: LetterEnv): Promise<void>;
  /** Turns placed glyphs into paper pieces (letters only; generic backings are added by the caller). */
  build(glyphs: PlacedGlyph[], env: LetterEnv): PieceSource[];
  /** Backing used when the layer says 'font'. */
  defaultBacking: 'none' | 'chip' | 'outline';
  /** The font draws its own backing for these modes (generic backing code skips them). */
  ownBacking?: ('chip' | 'outline')[];
  /** Layer-px polygons of a letter for generic backings (defaults to the built pieces' outlines). */
  letterPolys?(g: PlacedGlyph, env: LetterEnv): Ring[];
}

export interface LayoutResult {
  glyphs: PlacedGlyph[];
  /** Block bounds in layer px (approx, from advances). */
  width: number;
  height: number;
}

export const PROFILE_BANDS = 14;

/** Builds an ink profile from sample points with a radius (cap units). */
export function profileFromPoints(points: Vec2[], radius: number, y0 = -1.35, y1 = 0.35): InkProfile {
  const n = PROFILE_BANDS;
  const L = new Float32Array(n).fill(Infinity);
  const R = new Float32Array(n).fill(-Infinity);
  const bh = (y1 - y0) / n;
  for (const [x, y] of points) {
    const b0 = Math.max(0, Math.floor((y - radius - y0) / bh));
    const b1 = Math.min(n - 1, Math.floor((y + radius - y0) / bh));
    for (let b = b0; b <= b1; b++) {
      if (x - radius < L[b]) L[b] = x - radius;
      if (x + radius > R[b]) R[b] = x + radius;
    }
  }
  return { y0, y1, L, R };
}

export function profileKern(a: GlyphBox, b: GlyphBox, gap: number): number {
  const pa = a.profile;
  const pb = b.profile;
  if (!pa || !pb) return 0;
  let minGap = Infinity;
  const n = PROFILE_BANDS;
  for (let i = 0; i < n; i++) {
    if (!isFinite(pa.R[i])) continue;
    for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) {
      if (!isFinite(pb.L[j])) continue;
      const g = a.advance - pa.R[i] + pb.L[j];
      if (g < minGap) minGap = g;
    }
  }
  if (!isFinite(minGap)) return 0;
  // only tighten (open shapes like AV, LT, TA), never push apart; damped so it stays "hand placed"
  const k = (gap - minGap) * 0.7;
  return Math.max(-0.32, Math.min(0, k));
}

/**
 * The colour each character of `layer.text` is rendered in, by code-point index (the indexing of
 * `[...layer.text]` and of `letterColors`); null for spaces and line breaks. UIs should use this
 * for per-letter swatches so they match the canvas, and to materialise the current colours into
 * `letterColors` when switching to 'custom' (so the other letters don't jump). Characters a font
 * can't draw still get a colour here (the layout treats them as spaces, which only matters for
 * 'alternate' cycling after such a character).
 */
export function resolveLetterColors(layer: TextLayer): (RGB | null)[] {
  const out: (RGB | null)[] = [];
  const occ = new Map<string, number>();
  let letter = 0;
  let prev: RGB | null = null;
  let index = 0;
  for (const ch of layer.text) {
    const i = index++;
    if (ch === '\r' || ch === '\n' || /\s/.test(ch)) {
      out.push(null);
      continue;
    }
    const o = occ.get(ch) ?? 0;
    occ.set(ch, o + 1);
    const c = letterColor(layer, i, letter++, ch, o, prev);
    prev = c;
    out.push(c);
  }
  return out;
}

/** Colour of the letter at code-point index `index` (visible letter counter `letter`). */
export function letterColor(layer: TextLayer, index: number, letter: number, ch: string, occurrence: number, prev: RGB | null): RGB {
  const pal = layer.palette.length ? layer.palette : ['#b3202a'];
  const alt = pal[letter % pal.length];
  switch (layer.colorMode) {
    case 'single':
      return pal[0];
    case 'alternate':
      return alt;
    case 'palette-random': {
      const r = new Rng(hashSeed(layer.seed, 'col', ch, occurrence));
      let c = r.pick(pal);
      for (let t = 0; t < 4 && prev && pal.length > 1 && colorDistance(c, prev) < 0.08; t++) c = r.pick(pal);
      return c;
    }
    case 'custom':
    default:
      return layer.letterColors[index] ?? alt;
  }
}

export function layoutText(layer: TextLayer, font: LayoutFont, env: LetterEnv): LayoutResult {
  // '\r' is skipped but still counted, so indices match `[...layer.text]` (code points)
  const text = layer.text;
  const ls =(layer.letterSpacing || 0) * EM;
  const lineAdv = Math.max(0.2, layer.lineSpacing || 1.3);
  const jit = Math.max(0, Math.min(1, layer.jitter ?? 0));
  const fj = font.jitter ?? {};
  const jitEff = Math.max(jit, fj.min ?? 0);
  const cutSeedBase = env.ctx.look.cut.seed ?? layer.seed;

  interface Item {
    kind: 'glyph' | 'space';
    index: number;
    ch: string;
    occurrence: number;
    word: number;
    letter: number;
    box?: GlyphBox;
    x: number;
  }
  const lines: Item[][] = [[]];
  const occ = new Map<string, number>();
  let word = 0;
  let inWord = false;
  let letter = 0;
  let cpIndex = 0;
  for (const ch of text) {
    const index = cpIndex++;
    if (ch === '\r') continue;
    if (ch === '\n') {
      lines.push([]);
      if (inWord) word++;
      inWord = false;
      continue;
    }
    const line = lines[lines.length - 1];
    if (/\s/.test(ch)) {
      if (inWord) word++;
      inWord = false;
      line.push({ kind: 'space', index, ch, occurrence: 0, word, letter, x: 0 });
      continue;
    }
    const o = occ.get(ch) ?? 0;
    occ.set(ch, o + 1);
    const box = font.glyph(ch, env, hashSeed(layer.seed, ch, o), { word, line: lines.length - 1, index });
    if (!box) {
      line.push({ kind: 'space', index, ch, occurrence: o, word, letter, x: 0 });
      continue;
    }
    inWord = true;
    line.push({ kind: 'glyph', index, ch, occurrence: o, word, letter: letter++, box, x: 0 });
  }

  // horizontal positions per line (cap units)
  const widths: number[] = [];
  for (const line of lines) {
    let x = 0;
    let prev: GlyphBox | null = null;
    let end = 0;
    for (const it of line) {
      if (it.kind === 'space') {
        x += font.spaceWidth + ls;
        prev = null;
        continue;
      }
      const box = it.box!;
      if (prev) x += font.kern ? font.kern(prev, box, env) : profileKern(prev, box, font.opticalGap ?? 0.12);
      it.x = x;
      end = x + box.advance;
      x = end + ls;
      prev = box;
    }
    widths.push(end);
  }
  const blockW = Math.max(0, ...widths);
  const n = lines.length;
  const lastBaseline = (n - 1) * lineAdv;
  const cy = (-1 + lastBaseline) / 2;

  const out: PlacedGlyph[] = [];
  const cap = env.capPx;
  let prevColor: RGB | null = null;
  lines.forEach((line, li) => {
    const lw = widths[li];
    const x0 = layer.align === 'left' ? -blockW / 2 : layer.align === 'right' ? blockW / 2 - lw : -lw / 2;
    const base = li * lineAdv - cy;
    for (const it of line) {
      if (it.kind !== 'glyph') continue;
      const box = it.box!;
      const r = new Rng(hashSeed(layer.seed, 'jit', it.ch, it.occurrence));
      const rot = (r.float() * 2 - 1) * jitEff * ((12 * Math.PI) / 180) * (fj.rot ?? 1);
      const dy = (r.float() * 2 - 1) * jitEff * 0.07 * (fj.baseline ?? 1);
      const dx = (r.float() * 2 - 1) * jitEff * 0.03 * (fj.x ?? 1);
      const size = 1 + (r.float() * 2 - 1) * jitEff * 0.08 * (fj.size ?? 1);
      const penX = (x0 + it.x + dx) * cap;
      const penY = (base + dy) * cap;
      const c: Vec2 = [box.advance / 2, -0.5];
      // glyph space -> layer px: T(pen + c*cap) R(rot) S(cap*size) T(-c)
      const mat: Mat = matMul(
        matTranslate(penX + c[0] * cap, penY + c[1] * cap),
        matMul(matRotate(rot), matMul(matScale(cap * size), matTranslate(-c[0], -c[1]))),
      );
      const color = letterColor(layer, it.index, it.letter, it.ch, it.occurrence, prevColor);
      prevColor = color;
      out.push({
        index: it.index,
        ch: it.ch,
        occurrence: it.occurrence,
        line: li,
        word: it.word,
        letter: it.letter,
        box,
        mat,
        pen: [penX, penY],
        capPx: cap * size,
        rotation: rot,
        color,
        seed: hashSeed(layer.seed, it.ch, it.occurrence),
        cutSeed: hashSeed(cutSeedBase, 'cut', it.ch, it.occurrence),
      });
    }
  });
  return { glyphs: out, width: blockW * cap, height: (lastBaseline + 1) * cap };
}
