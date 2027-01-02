import { BENT_FELT, BENT_RIMS, CLUMSY_CUTS, CUT_PAGE, HAND_MARKS, HELD_PAPER, LIES_DOWN, PRINTED_CORE, RUBBED_CORNERS, STRONG_COLOURS, TAPE_CHARS, USED_PRINT, WORN_PRINT } from './newMarks';
import type {
  Background,
  Finish,
  GlueLayer,
  ImageLayer,
  LayerBase,
  Lighting,
  Project,
  ShapeLayer,
  ShapeKind,
  TapeLayer,
  TextLayer,
} from './types';
import { TAPE_EDGE, TAPE_FLAKES } from './newMarks';
import { canvasFromPreset, canvasFromSize } from './units';
import { getStyle, letteringPalette } from './styles';
import { LEGACY_STYLE_LIGHTING } from './sceneData';
import { restyleScene, type SceneState } from './scene';
import { finishFor } from './capture';
import { styleCaptureFor } from './captureStyles';
import { defaultsSkill } from './defaultsSkill';
import { DEFAULT_STYLE_ID } from './styleIds';
import { newId, randomSeed } from '../util/random';
import { PAPER } from './paperColours';

/** Classic single lamp, deliberately WITHOUT a rig (a style's lighting may bring one). */
export const DEFAULT_LIGHTING: Lighting = { azimuthDeg: 120, elevationDeg: 50, intensity: 1, ambient: 0.4, warmth: 0.1, softness: 0.6 };
/**
 * paperTexture 1 = calibrated on real paper; handling 0.35 = light handling marks (old files load with 0, see project/zip.ts).
 * LEGACY fields only (no capture block): new cards get their style's capture in createProject / styleScene.
 */
export const DEFAULT_FINISH: Finish = { mode: 'photo', vignette: 0.25, grain: 0.15, showSurface: false, paperTexture: 1, handling: 0.35 };

/**
 * A style's finish for a NEW card / the style's scene: the style's table flag and paper look, its capture at ladder
 * skill `skill` (styleCaptureFor; default: the defaults seam, model/defaultsSkill.ts; a fresh copy: projects never
 * share it) and that capture's legacy mirror.
 */
function styleFinishFor(styleId: string, skill: number = defaultsSkill({ styleId })): Finish {
  const s = getStyle(styleId);
  return { ...DEFAULT_FINISH, ...s.finish, ...finishFor(structuredClone(styleCaptureFor(s.id, skill))) };
}

/** The marks of a new card: how what is on it is drawn (model/types.ts says each). project/newestLook.ts gives them to an old card. */
export const NEW_CARD_MARKS = { burnedAs: 3, edgeSeen: 1, foldedAs: 2, easedAs: 1, printedAs: 1, softFold: 1, finishedAs: 1, dustedAs: 2, curledAs: 1, rimmedAs: 2, mirroredAs: 3, fibredAs: 1, tracedAs: 1, foiledAs: 2, leggedAs: 2, creasedAs: 1, crossedAs: 1, liesAs: LIES_DOWN, snippedAs: 1, pokedAs: BENT_RIMS, measuredAs: STRONG_COLOURS, woodAs: 2, backedAs: 1, sheenAs: 1, markedAs: HAND_MARKS, crackedAs: WORN_PRINT, rubbedAs: RUBBED_CORNERS } as const;
/** The marks of a new piece: `handV` and `bentV` of every kind made here, `drawV` of photos, lettering and shapes, `clipV` of lettering, `charV` of tape, `usedV` and `pageV` of shapes, `coreV` of photos, lettering and shapes. */
export const NEW_PIECE_MARKS = { handV: HELD_PAPER, bentV: BENT_FELT, drawV: CLUMSY_CUTS, clipV: 2, charV: TAPE_CHARS, usedV: USED_PRINT, pageV: CUT_PAGE, coreV: PRINTED_CORE } as const;

/** project.json `format` id written by Gluesday (files from before the rename say 'xmascard'; both are read). */
export const PROJECT_FORMAT = 'gluesday' as const;
/** Name of a new card until the user names it. */
export const DEFAULT_PROJECT_NAME = 'My card';

export function createProject(opts: { name?: string; styleId?: string; presetId?: string; dpi?: number; /** A card of any size in mm (the photo card); wins over presetId. */ sizeMm?: { w: number; h: number } } = {}): Project {
  const style = getStyle(opts.styleId ?? DEFAULT_STYLE_ID);
  const now = Date.now();
  const background: Background = {
    paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 },
    color: '#f4efe2',
    imageAssetId: null,
    edge: 'clean',
    surface: 'wood',
    ...style.background,
  };
  return {
    format: PROJECT_FORMAT,
    version: 1,
    ...NEW_CARD_MARKS,
    id: newId('p_'),
    name: opts.name ?? DEFAULT_PROJECT_NAME,
    createdAt: now,
    updatedAt: now,
    styleId: style.id,
    canvas: opts.sizeMm ? canvasFromSize(opts.sizeMm.w, opts.sizeMm.h, opts.dpi ?? 300) : canvasFromPreset(opts.presetId ?? '5x7-portrait', opts.dpi ?? 300),
    background,
    // deep copy: the style's rig must never be shared (immer would freeze the STYLES data)
    lighting: structuredClone({ ...DEFAULT_LIGHTING, ...style.lighting }),
    // the skill seam (one of its three read sites): the camera made for the new card's skill
    finish: styleFinishFor(style.id, defaultsSkill({ styleId: style.id })),
    layers: [],
    assets: {},
    referenceAssetIds: [],
  };
}

/**
 * A card that starts as a dry fit: new pieces are laid down Loose (glue 'none') and stay movable until you press "Fix in
 * place". It is the card's starting state (`dryStart`), not a choice of the owner's: a fixed piece takes the glue of the
 * style (and follows a style change), and the Style tab still says where that glue comes from.
 * Only the New card flow and the first blank card use it; harness scenes and the demo card keep the style's glue.
 */
export function startLoose(project: Project): Project {
  project.pieceDefaults = { ...project.pieceDefaults, dryStart: true };
  return project;
}

/**
 * A new card's pieces stick out over its edge, as glued paper does (the person can have them trimmed). Not for a card that one
 * photo fills: it and what is cut out of it would hang over. A saved card without the field trims, as it always has.
 */
export function startStickingOut<P extends Pick<Project, 'background'>>(project: P): P {
  project.background = { ...project.background, overEdge: 'out' };
  return project;
}

/** Dyed-through papers nobody would run through a printer for a full-bleed picture. */
const UNPRINTABLE_CARD = new Set(['construction', 'tissue', 'crepe', 'wrapping', 'glitter', 'foil']);

function hexLightness(hex: string): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return 1;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Card paper a picture can be printed on: a picture printed on dark or dyed card comes out nearly
 * black (ink multiplies with the paper), so such card becomes plain white card (as in
 * ui/ai/assetActions.ts setCardBackground).
 */
export function printableCardPaper(paper: Background['paper']): Background['paper'] {
  const swapType = UNPRINTABLE_CARD.has(paper.type);
  const dark = !!paper.tint && hexLightness(paper.tint) < 0.72;
  if (!swapType && !dark) return paper;
  return { ...paper, tint: null, type: swapType ? 'cardstock' : paper.type };
}

/**
 * The card of style `styleId` for a project whose card is `current`: the style's paper / colour /
 * edge / surface, keeping the printed picture (on printable card, see printableCardPaper).
 * ui/ai/assetActions.ts remembers in `paperBeforePicture` which card a picture replaced; that
 * memory belongs to the OLD card, so it is dropped here. setCardBackground(null) then falls back
 * to the (new) style's own card paper (paperSwapOf), so clearing the picture after a style switch
 * gives the new style's card instead of the old style's (or keeping white card).
 */
export function styleBackground(current: Background, styleId: string): Background {
  const style = getStyle(styleId);
  const background: Background & { paperBeforePicture?: unknown } = { ...current, ...style.background, imageAssetId: current.imageAssetId };
  delete background.paperBeforePicture;
  // (a card with a shape was cut out by hand: a style whose card is trimmed by machine does not take that away)
  if (current.shape && background.edge === 'clean') background.edge = current.edge;
  if (background.imageAssetId) background.paper = printableCardPaper(background.paper);
  return background;
}

/**
 * A style's own render environment (the Render tab): its lighting with rig, its camera (the style's capture at
 * ladder skill `skill`, default: the defaults seam) / paper finish and its table. Fresh deep copies. Compare a camera
 * with the style's through isCameraFromStyle (model/captureStyles.ts), never through this scene: an untouched OLD
 * card has the style's legacy camera, not this one. "Camera to style" / "Scene to style" (resetScene) call it with
 * the default skill.
 */
export function styleScene(styleId: string, skill: number = defaultsSkill({ styleId })): SceneState {
  const s = getStyle(styleId);
  return {
    lighting: structuredClone({ ...DEFAULT_LIGHTING, ...s.lighting }),
    finish: styleFinishFor(s.id, skill),
    surface: s.background.surface ?? 'wood',
  };
}

/** The scene of project `p` (what the Render tab edits). */
export function projectScene(p: Pick<Project, 'lighting' | 'finish' | 'background'>): SceneState {
  return { lighting: p.lighting, finish: p.finish, surface: p.background.surface };
}

/**
 * Applies a project style: swaps styleId and adopts the style's card. The render environment
 * follows section by section (model/scene restyleScene): lights / room / mood / camera / paper that
 * still equal the old style's follow the new style, sections set by hand (or by a preset) are kept.
 * Layer overrides are kept; everything else follows the new style automatically.
 */
export function applyStyle(p: Project, styleId: string): Project {
  const style = getStyle(styleId);
  const background = styleBackground(p.background, style.id);
  // the skill seam: the old style's scene at the project's skill, the new style's at the skill the switch gives
  // (a camera follows only while it is the old style's at the project's skill: restyleScene -> isCameraFromStyle)
  const fromSkill = defaultsSkill(p);
  const toSkill = defaultsSkill({ ...p, styleId: style.id });
  const scene = restyleScene(projectScene(p), styleScene(p.styleId, fromSkill), styleScene(style.id, toSkill), LEGACY_STYLE_LIGHTING[p.styleId], p.styleId, fromSkill);
  return {
    ...p,
    styleId: style.id,
    background: { ...background, surface: scene.surface },
    lighting: scene.lighting,
    finish: scene.finish,
    updatedAt: Date.now(),
  };
}

function base(p: Project, kind: LayerBase['kind'], name: string, x?: number, y?: number): LayerBase {
  const style = getStyle(p.styleId);
  const seed = randomSeed();
  const jitter = style.placementJitter;
  // deterministic-ish crooked placement from the seed
  const rot = jitter ? (((seed % 1000) / 1000) * 2 - 1) * jitter : 0;
  return {
    id: newId('l_'),
    kind,
    name,
    visible: true,
    locked: false,
    transform: { x: x ?? p.canvas.widthPx / 2, y: y ?? p.canvas.heightPx / 2, rotation: rot, scale: 1, flipX: false },
    elevationMm: style.defaultElevationMm,
    opacity: 1,
    look: {},
    seed,
    handV: NEW_PIECE_MARKS.handV,
    bentV: NEW_PIECE_MARKS.bentV,
  };
}

export function createImageLayer(
  p: Project,
  args: { sourceAssetId: string; maskAssetId: string | null; crop: ImageLayer['crop']; name?: string; fitFraction?: number },
): ImageLayer {
  const frac = args.fitFraction ?? 0.6;
  const sourceScale = Math.min((p.canvas.widthPx * frac) / args.crop.w, (p.canvas.heightPx * frac) / args.crop.h);
  return {
    ...base(p, 'image', args.name ?? 'Cut-out'),
    kind: 'image',
    drawV: NEW_PIECE_MARKS.drawV,
    coreV: NEW_PIECE_MARKS.coreV,
    sourceAssetId: args.sourceAssetId,
    maskAssetId: args.maskAssetId,
    crop: args.crop,
    sourceScale,
  };
}

/** Text of new lettering when the caller gives none: two short lines read well on a small card. */
export const DEFAULT_LETTERING = 'Just for\nyou';

/** The share of the card's width that new lettering takes at most. */
export const LETTERING_SHARE = 0.86;

/**
 * A cap height (mm) at which `text` comfortably fits across the card. Cut-out fonts are wide
 * (about 1 em per capital including tracking and chips), so a long line at a fixed size would run
 * off a small card. The ceiling scales with the card: ~12 mm on a 5x7" card (10-12 mm caps read
 * well at arm's length), ~20 mm on A4. Several lines also have to fit in half the card's height.
 */
export function fitLetteringSize(p: Pick<Project, 'canvas'>, text: string, letterSpacing = 0.08, maxMm?: number, frac = LETTERING_SHARE, lineSpacing = 1.35): number {
  const cardW = (p.canvas.widthPx / p.canvas.dpi) * 25.4;
  const cardH = (p.canvas.heightPx / p.canvas.dpi) * 25.4;
  const cap = maxMm ?? Math.max(8, Math.min(40, Math.min(cardW, cardH) * 0.094));
  const lines = text.split('\n');
  const longest = Math.max(1, ...lines.map((l) => [...l.trim()].length));
  const perLetterEm = 1.0 + letterSpacing; // measured: the demo fonts average ≈1 em per capital incl. backing
  let fit = (cardW * frac) / (longest * perLetterEm);
  // the block (lines × line advance) must not take more than half the card's height
  const blockCaps = 1 + (lines.length - 1) * Math.max(0.8, lineSpacing);
  fit = Math.min(fit, (cardH * 0.5) / blockCaps);
  // (rounded to half millimetres after clamping, so short words get a tidy 12 mm, not 11.94)
  return Math.round(Math.max(4, Math.min(cap, fit)) * 2) / 2;
}

/**
 * Breaks a long single-line title into two balanced lines (at the space nearest the middle) when
 * one line would have to be set much smaller than two. Text that already has line breaks, or a
 * single word, is returned unchanged.
 */
export function balanceTitle(p: Pick<Project, 'canvas'>, text: string, letterSpacing = 0.08): string {
  if (text.includes('\n')) return text;
  const t = text.trim();
  const chars = [...t];
  if (chars.length < 11 || !/\s/.test(t)) return text;
  const one = fitLetteringSize(p, t, letterSpacing);
  let best = -1;
  let bestD = Infinity;
  chars.forEach((c, i) => {
    if (!/\s/.test(c)) return;
    const d = Math.abs(i - chars.length / 2);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  if (best < 0) return text;
  const two = `${chars.slice(0, best).join('').trimEnd()}\n${chars.slice(best + 1).join('').trimStart()}`;
  return fitLetteringSize(p, two, letterSpacing) >= one * 1.25 ? two : text;
}

/** Layer-list name of lettering: its lines joined with spaces, shortened. */
export function letteringName(text: string): string {
  const s = text.split('\n').map((l) => l.trim()).filter(Boolean).join(' ');
  return (s.length > 24 ? `${s.slice(0, 23).trimEnd()}…` : s) || 'Lettering';
}

/**
 * New cut-out lettering in the project style's font and colours, sized to fit the card
 * (fitLetteringSize). Without `text` it gets DEFAULT_LETTERING; `opts.balance` (default: only for
 * the default text) splits a long one-line title into two lines.
 */
export function createTextLayer(p: Project, text?: string, opts: { balance?: boolean } = {}): TextLayer {
  const style = getStyle(p.styleId);
  const letterSpacing = 0.08;
  const lineSpacing = 1.35;
  let t = text ?? DEFAULT_LETTERING;
  if (opts.balance ?? text === undefined) t = balanceTitle(p, t, letterSpacing);
  return {
    ...base(p, 'text', letteringName(t)),
    kind: 'text',
    drawV: NEW_PIECE_MARKS.drawV,
    coreV: NEW_PIECE_MARKS.coreV,
    clipV: NEW_PIECE_MARKS.clipV,
    text: t,
    fontId: style.fontId,
    sizeMm: t.trim() ? fitLetteringSize(p, t, letterSpacing, undefined, LETTERING_SHARE, lineSpacing) : 12,
    letterSpacing,
    lineSpacing,
    align: 'center',
    colorMode: 'alternate',
    // colours that read on the style's card (letteringPalette), not simply the first three
    palette: letteringPalette(style),
    letterColors: [],
    backing: 'font',
    backingColor: null,
  };
}

export function createShapeLayer(p: Project, shape: ShapeKind, color = PAPER.red): ShapeLayer {
  const size = Math.round(p.canvas.widthPx * 0.3);
  return {
    ...base(p, 'shape', shape[0].toUpperCase() + shape.slice(1)),
    kind: 'shape',
    drawV: NEW_PIECE_MARKS.drawV,
    coreV: NEW_PIECE_MARKS.coreV,
    usedV: NEW_PIECE_MARKS.usedV,
    pageV: NEW_PIECE_MARKS.pageV,
    shape,
    width: size,
    height: size,
    fill: { kind: 'color', color },
  };
}

export function createTapeLayer(p: Project, x: number, y: number, rotation = 0): TapeLayer {
  const l = base(p, 'tape', 'Tape', x, y);
  return {
    ...l,
    kind: 'tape',
    charV: NEW_PIECE_MARKS.charV,
    transform: { ...l.transform, rotation },
    elevationMm: 0,
    tape: 'clear',
    lengthMm: 40,
    widthMm: 19,
    color: '#f2ead0',
    pattern: 0,
    flakeV: TAPE_FLAKES,
    edgeV: TAPE_EDGE,
  };
}

export function createGlueLayer(p: Project): GlueLayer {
  const l = base(p, 'glue', 'Glue smear', p.canvas.widthPx / 2, p.canvas.heightPx / 2);
  return {
    ...l,
    kind: 'glue',
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    glue: 'glue-stick',
    strokes: [],
  };
}
