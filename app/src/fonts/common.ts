/**
 * Shared types and helpers of the lettering engine (fonts/*). Internal to the fonts area.
 *
 * GLYPH SPACE ("cap units"): origin at the pen position on the baseline, x right, y DOWN,
 * cap top at y = -1. A placed glyph maps glyph space -> layer build px with `mat`.
 */
import type { FillSpec, PieceSource, Raster, Ring, SourceContext } from '../build/types';
import type { LookOverrides, PieceDefaults, PieceLook, RGB, TextLayer, Vec2 } from '../model/types';
import { retypePaper } from '../model/materials';
import { withoutDefaultedFields } from '../model/pieceDefaults';
import { getPaperType } from '../model/papers';
import { beyondHumanScale } from '../model/skill';
import { hashSeed, Rng } from '../util/random';
import { applyMat, boundsOf, noise2, normalizeEvenOdd, rasterizeRings, traceMask, translateRings, type Mat, type Rect } from './geom';

/** Ink profile used for optical kerning: per horizontal band min/max ink x (glyph space). */
export interface InkProfile {
  y0: number;
  y1: number;
  L: Float32Array;
  R: Float32Array;
}

export interface GlyphBox {
  /** Advance in cap units (includes side bearings). */
  advance: number;
  /** Ink bounds in glyph space (cap units), for chips/backings/hit boxes. */
  ink: Rect;
  /** Font-specific payload. */
  data: unknown;
  /** Optional ink profile for optical kerning. */
  profile?: InkProfile;
}

export interface PlacedGlyph {
  /** Code-point index of the character in layer.text, i.e. into `[...text]` (key for letterColors). */
  index: number;
  ch: string;
  /** n-th occurrence of this character in the text (stable jitter seed). */
  occurrence: number;
  line: number;
  word: number;
  /** Visible letter counter (spaces/newlines excluded). */
  letter: number;
  box: GlyphBox;
  /** Glyph space -> layer build px. */
  mat: Mat;
  /** Pen position (layer px) and cap height in px including size jitter. */
  pen: Vec2;
  capPx: number;
  rotation: number;
  color: RGB;
  /** Layout/placement seed (layer.seed based: stays when the cut is redone). */
  seed: number;
  /** Cut seed (look.cut.seed based: changes on "re-cut"). */
  cutSeed: number;
  /** This copy's own small differences (copyShape of `seed`, as much as the hand has: ownCopy). */
  own: CopyShape;
}

export interface LetterEnv {
  layer: TextLayer;
  ctx: SourceContext;
  /** Cap height in build px (before per-letter size jitter). */
  capPx: number;
  /** Build px per mm (canvas px per mm x build scale). */
  pxPerMm: number;
  /** Font look defaults (applied where the layer doesn't override). */
  fontLook: LookOverrides;
  /** Unit vector pointing TOWARDS the light, screen space (y down). */
  lightDir: Vec2;
}

/**
 * Applies `defaults` to `base` only for fields the layer itself does not override, and never for a field the project's
 * piece defaults set (`projectDefaults`: the owner's explicit choice beats a font's suggestion; model/pieceDefaults.ts).
 * The builder and the panels (ui/panels/layerOps.ts, state/pieceDefaults.ts) both lay a font's look on with this.
 */
export function withDefaults(base: PieceLook, defaults: LookOverrides | undefined, layerLook: LookOverrides, projectDefaults?: PieceDefaults): PieceLook {
  defaults = withoutDefaultedFields(defaults, projectDefaults);
  if (!defaults) return base;
  const type = layerLook.paper?.type === undefined ? defaults.paper?.type : undefined;
  const paper = type && type !== base.paper.type ? retypePaper(base.paper, type, layerLook.paper) : { ...base.paper };
  const out: PieceLook = { ...base, cut: { ...base.cut }, paper, glue: { ...base.glue } };
  for (const sec of ['cut', 'paper', 'glue'] as const) {
    const d = defaults[sec] as Record<string, unknown> | undefined;
    if (!d) continue;
    const lo = (layerLook[sec] ?? {}) as Record<string, unknown>;
    const o = out[sec] as unknown as Record<string, unknown>;
    for (const k of Object.keys(d)) if (lo[k] === undefined && d[k] !== undefined) o[k] = d[k];
  }
  return out;
}

/** Effective look of one piece: ctx.look + font defaults + piece-specific defaults (never over layer overrides). */
export function pieceLook(env: LetterEnv, extra?: LookOverrides): PieceLook {
  const pd = env.ctx.project?.pieceDefaults;
  let l = withDefaults(env.ctx.look, env.fontLook, env.layer.look, pd);
  if (extra) l = withDefaults(l, extra, env.layer.look, pd);
  return l;
}

/**
 * How much of the hand is left in a letter that was drawn on the paper before it was cut: uneven stems and holes, a foot trimmed
 * askew. 1 up to Master paper artist, 0 at God-like, where the typeface comes out exactly as it was designed. (A font that is
 * only asked which letters it has gets no card with the question.)
 */
export const drawnByHand = (env: LetterEnv): number => ((env.ctx as SourceContext | undefined) ? beyondHumanScale(pieceLook(env).cut.skill) : 1);

/** How unlike each other two copies of one letter come out, at Daycare, Kindergarten, Weekend crafter, Master paper artist and God-like. */
const OWN_COPY = [1, 0.75, 0.55, 0.35, 0];

/** 0..1: how much each copy of a letter is cut its own way by this hand (0 at God-like: exact copies; 0 for a font only asked which letters it has). */
export function ownCopy(env: LetterEnv): number {
  const skill = (env.ctx as SourceContext | undefined)?.look?.cut.skill;
  if (!Number.isFinite(skill)) return 0;
  const x = Math.max(0, Math.min(1, skill!)) * 4, i = Math.min(3, Math.floor(x));
  return OWN_COPY[i] + (OWN_COPY[i + 1] - OWN_COPY[i]) * (x - i);
}

/** One copy's own small differences, as shares of the letter: never enough to make it another letter. */
export interface CopyShape {
  width: number;
  height: number;
  /** Shear, x per y. */
  lean: number;
  /** Amplitude of a smooth wobble, letter heights. */
  wobble: number;
  /** Stroke weight factor. */
  stroke: number;
  seed: number;
}

/**
 * The own differences of the copy with layout seed `seed` (PlacedGlyph.seed: the layer's seed, the character and its occurrence).
 * From Kindergarten up a copy only comes out wider, taller or lighter, never squeezed or fatter: that would shut the narrow mouth of a
 * G or run a dot into its letter. A small child's goes either way (Daycare letters are to stay hard to read).
 */
export function copyShape(seed: number, amount: number): CopyShape {
  const r = new Rng(hashSeed(seed, 'own copy'));
  // 1 at Daycare, 0 from Kindergarten up
  const child = Math.max(0, (amount - OWN_COPY[1]) / (OWN_COPY[0] - OWN_COPY[1]));
  const more = () => r.float() * (1 + child) - child;
  return { width: 1 + 0.08 * amount * more(), height: 1 + 0.05 * amount * more(), lean: 0.06 * amount * r.range(-1, 1), wobble: 0.025 * amount, stroke: 1 - 0.16 * amount * more(), seed: r.int(0, 2 ** 30) };
}

/** Moves a point of the letter (units of the letter's height, y down, `c` its middle) to where this copy has it. */
export function copyWarp(s: CopyShape, c: Vec2): (p: Vec2) => Vec2 {
  if (!(s.wobble > 0)) return (p) => p;
  return ([x, y]) => {
    const dx = x - c[0], dy = y - c[1];
    return [c[0] + dx * s.width + dy * s.lean + s.wobble * noise2(x * 1.6, y * 1.6, s.seed), c[1] + dy * s.height + s.wobble * noise2(x * 1.6 + 31.7, y * 1.6 - 9.2, s.seed + 57)];
  };
}

/**
 * The layer's paper is cut as a plain silhouette (print mode 'silhouette': nothing printed, the
 * piece is plain paper cut to the subject's outline). Fonts that print letters on chips or tiles
 * then cut the letter shape itself, from plain paper of the letter colour, instead - on the
 * style's black silhouette paper a printed chip is a black rectangle hiding its letter. Checks
 * the style / layer look (a font's own print-mode default must not switch it off), and a
 * near-black paper tint (the Silhouette style gives lettering black paper with print mode 'none').
 */
export function silhouettePrint(env: LetterEnv): boolean {
  if (!env.ctx?.look) return false;
  const base = env.ctx.look.paper;
  if ((base.printMode as string) === 'silhouette' || (pieceLook(env).paper.printMode as string) === 'silhouette') return true;
  const tint = env.layer.look.paper?.tint ?? base.tint;
  return !!tint && luminance(tint) < 0.12;
}

/**
 * Look of a letter cut from plain paper of its own colour in silhouette print (silhouettePrint).
 * The colour IS the paper: print mode 'none' (a printed mode would print the colour onto the
 * style's near-black paper and every red / gold letter came out black; an explicit 'silhouette'
 * print mode is kept: the piece is then plain paper of the paper's own colour). The margin shows
 * that paper, and counters are cut out like the rest of a papercut (except by fire and tearing,
 * which can't follow them). A font's scissors / fire default (made for snipping chips from print,
 * burning parchment tiles) gives way to the style's precise knife / laser: they close the counters
 * and gaps of 10 mm letter shapes (a scissor-cut 'e' came out as a block, a burned 'm' as a
 * charred bar). Fields the layer overrides are never changed.
 */
export function silhouetteLook(env: LetterEnv, look: PieceLook): PieceLook {
  const lo = env.layer.look;
  const pm = look.paper.printMode as string;
  const keepPrint = lo.paper?.printMode !== undefined || pm === 'silhouette';
  const styleTool = env.ctx.look.cut.tool;
  const loose = look.cut.tool === 'scissors' || look.cut.tool === 'burned';
  const tool = lo.cut?.tool === undefined && loose && (styleTool === 'knife' || styleTool === 'laser') ? styleTool : look.cut.tool;
  const keepHoles = lo.cut?.fillHoles !== undefined || tool === 'burned' || tool === 'torn';
  return {
    ...look,
    cut: { ...look.cut, tool, marginFill: 'source', fillHoles: keepHoles ? look.cut.fillHoles : false },
    paper: { ...look.paper, printMode: keepPrint ? look.paper.printMode : 'none' },
  };
}

/**
 * Margin of a letter cut from plain paper in silhouette print: on the outline (a margin fills
 * the narrow notches of heavy 7-10 mm letters: 0.3 mm turned a Bowlby 'E' into a block), except
 * for fire and tearing, which need a little paper to eat into.
 */
export function silhouetteMarginMm(look: PieceLook): number {
  return look.cut.tool === 'burned' || look.cut.tool === 'torn' ? 0.3 : 0;
}

export function paperThicknessMm(look: PieceLook): number {
  return look.paper.thicknessMm ?? getPaperType(look.paper.type).thicknessMm;
}

/** Px of empty border kept around every mask. */
export const MASK_PAD = 3;

/**
 * Glue for the small pieces of letters built from many narrow strips, folded segments or punched
 * dots. Foam pads only work under pieces wide enough to hide them: these pieces are glued to each
 * other and the layer still floats (its elevation comes from the layer's glue type), so pieces
 * narrower than ~6 mm get a thin, invisible glue-stick bond instead of pads sticking out all round.
 * Other glues are dabbed on sparingly (a crafter doesn't squeeze a blob of PVA under every 3 mm
 * dot), so the per-piece crumbs and squeeze-out don't multiply into a halo of specks.
 */
export function smallPieceGlue(look: PieceLook, widthMm: number): PieceLook {
  if (widthMm >= 6) return look;
  const g = look.glue;
  if (g.type === 'foam-pads') return { ...look, glue: { ...g, type: 'glue-stick', amount: 0.2, mess: 0 } };
  if (g.type === 'none' || g.type === 'tape-corners') return look;
  return { ...look, glue: { ...g, amount: Math.min(g.amount, 0.25), mess: g.mess * 0.15 } };
}

/**
 * Plain coloured paper (and the sheets lettering prints on: `printed` fills, whose paperColor IS
 * the paper) continues past the subject: the margin and the anti-aliased rim must show that
 * paper, never the project paper's default colour (which put red fringes round origami letters
 * on construction paper) nor a white border.
 */
export function lookForFill(look: PieceLook, fill: FillSpec): PieceLook {
  if (fill.kind === 'image' || look.cut.marginFill === 'source') return look;
  return { ...look, cut: { ...look.cut, marginFill: 'source' } };
}

/**
 * Builds a PieceSource from exact rings in layer build px (even-odd set; rings must not overlap
 * each other except as holes).
 */
export function pieceFromRings(
  key: string,
  rings: Ring[],
  fill: FillSpec,
  look: PieceLook,
  opts: { elevationMm?: number; marginMm?: number; seed: number },
): PieceSource | null {
  const good = rings.filter((r) => r.length >= 3);
  if (!good.length) return null;
  const b = boundsOf(good);
  if (!isFinite(b.x0)) return null;
  const ox = Math.floor(b.x0) - MASK_PAD;
  const oy = Math.floor(b.y0) - MASK_PAD;
  const w = Math.ceil(b.x1) - ox + MASK_PAD;
  const h = Math.ceil(b.y1) - oy + MASK_PAD;
  const local = normalizeEvenOdd(translateRings(good, -ox, -oy));
  const mask = rasterizeRings(local, w, h);
  return {
    key,
    mask,
    outline: local,
    originX: ox,
    originY: oy,
    fill,
    look: lookForFill(look, fill),
    elevationMm: opts.elevationMm ?? 0,
    marginMm: opts.marginMm,
    seed: opts.seed >>> 0,
  };
}

/**
 * Builds a PieceSource from overlapping polygons (union, nonzero): rasterizes all of them and
 * traces the outline. Polygons must all be clockwise (orientCW) except intended holes.
 */
export function pieceFromUnion(
  key: string,
  polys: Ring[],
  fill: FillSpec,
  look: PieceLook,
  opts: { elevationMm?: number; marginMm?: number; seed: number },
): PieceSource | null {
  const u = unionMask(polys);
  if (!u) return null;
  const outline = traceMask(u.mask, 127.5, 0.3);
  if (!outline.length) return null;
  return {
    key,
    mask: u.mask,
    outline,
    originX: u.ox,
    originY: u.oy,
    fill,
    look: lookForFill(look, fill),
    elevationMm: opts.elevationMm ?? 0,
    marginMm: opts.marginMm,
    seed: opts.seed >>> 0,
  };
}

/** Rasterizes polygons (layer px) into a padded mask. */
export function unionMask(polys: Ring[], extraPad = 0): { mask: Raster; ox: number; oy: number } | null {
  const good = polys.filter((r) => r.length >= 3);
  if (!good.length) return null;
  const b = boundsOf(good);
  if (!isFinite(b.x0)) return null;
  const pad = MASK_PAD + Math.ceil(extraPad);
  const ox = Math.floor(b.x0) - pad;
  const oy = Math.floor(b.y0) - pad;
  const w = Math.ceil(b.x1) - ox + pad;
  const h = Math.ceil(b.y1) - oy + pad;
  return { mask: rasterizeRings(good, w, h, ox, oy), ox, oy };
}

/** Builds a PieceSource from a mask already in layer px (origin ox, oy). Traces the outline. */
export function pieceFromMask(
  key: string,
  mask: Raster,
  ox: number,
  oy: number,
  fill: FillSpec,
  look: PieceLook,
  opts: { elevationMm?: number; marginMm?: number; seed: number },
): PieceSource | null {
  const outline = traceMask(mask, 127.5, 0.3);
  if (!outline.length) return null;
  return { key, mask, outline, originX: ox, originY: oy, fill, look: lookForFill(look, fill), elevationMm: opts.elevationMm ?? 0, marginMm: opts.marginMm, seed: opts.seed >>> 0 };
}

export function mapPts(m: Mat, pts: Vec2[]): Vec2[] {
  return pts.map((p) => applyMat(m, p));
}

// ---------------------------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------------------------

export function parseHex(c: string): [number, number, number] {
  let s = c.trim().replace('#', '');
  if (s.length === 3) s = s.split('').map((x) => x + x).join('');
  const n = parseInt(s.slice(0, 6), 16);
  if (!isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex([r, g, b]: [number, number, number]): RGB {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Relative luminance 0..1 (sRGB, approximate). */
export function luminance(c: RGB): number {
  const [r, g, b] = parseHex(c).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  const A = parseHex(a);
  const B = parseHex(b);
  return toHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/** Multiplies brightness (k < 1 darker, k > 1 lighter towards white). */
export function shade(c: RGB, k: number): RGB {
  if (k >= 1) return mix(c, '#ffffff', Math.min(1, k - 1));
  const [r, g, b] = parseHex(c);
  return toHex([r * k, g * k, b * k]);
}

export function colorDistance(a: RGB, b: RGB): number {
  const A = parseHex(a);
  const B = parseHex(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) / 441.7;
}
