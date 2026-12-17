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
import { canvasFromPreset } from './units';
import { getStyle } from './styles';
import { newId, randomSeed } from '../util/random';

export const DEFAULT_LIGHTING: Lighting = { azimuthDeg: 120, elevationDeg: 50, intensity: 1, ambient: 0.4, warmth: 0.1, softness: 0.6 };
export const DEFAULT_FINISH: Finish = { mode: 'photo', vignette: 0.25, grain: 0.15, showSurface: false };

export function createProject(opts: { name?: string; styleId?: string; presetId?: string; dpi?: number } = {}): Project {
  const style = getStyle(opts.styleId ?? 'diorama');
  const now = Date.now();
  const background: Background = {
    paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
    color: '#f4efe2',
    imageAssetId: null,
    edge: 'clean',
    surface: 'wood',
    ...style.background,
  };
  return {
    format: 'xmascard',
    version: 1,
    id: newId('p_'),
    name: opts.name ?? 'Christmas card',
    createdAt: now,
    updatedAt: now,
    styleId: style.id,
    canvas: canvasFromPreset(opts.presetId ?? '5x7-portrait', opts.dpi ?? 300),
    background,
    lighting: { ...DEFAULT_LIGHTING, ...style.lighting },
    finish: { ...DEFAULT_FINISH, ...style.finish },
    layers: [],
    assets: {},
    referenceAssetIds: [],
  };
}

/**
 * Applies a project style: swaps styleId and adopts the style's background/lighting/finish.
 * Layer overrides are kept; everything else follows the new style automatically.
 */
export function applyStyle(p: Project, styleId: string): Project {
  const style = getStyle(styleId);
  return {
    ...p,
    styleId: style.id,
    background: { ...p.background, ...style.background, imageAssetId: p.background.imageAssetId },
    lighting: { ...p.lighting, ...style.lighting },
    finish: { ...p.finish, ...style.finish },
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
    sourceAssetId: args.sourceAssetId,
    maskAssetId: args.maskAssetId,
    crop: args.crop,
    sourceScale,
  };
}

export function createTextLayer(p: Project, text = 'Merry Christmas'): TextLayer {
  const style = getStyle(p.styleId);
  return {
    ...base(p, 'text', text.split('\n')[0].slice(0, 24) || 'Lettering'),
    kind: 'text',
    text,
    fontId: style.fontId,
    sizeMm: 14,
    letterSpacing: 0.08,
    lineSpacing: 1.35,
    align: 'center',
    colorMode: 'alternate',
    palette: style.palette.slice(0, 3),
    letterColors: [],
    jitter: 0.4,
    backing: 'font',
    backingColor: null,
  };
}

export function createShapeLayer(p: Project, shape: ShapeKind, color = '#b3202a'): ShapeLayer {
  const size = Math.round(p.canvas.widthPx * 0.3);
  return {
    ...base(p, 'shape', shape[0].toUpperCase() + shape.slice(1)),
    kind: 'shape',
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
    transform: { ...l.transform, rotation },
    elevationMm: 0,
    tape: 'clear',
    lengthMm: 40,
    widthMm: 19,
    color: '#f2ead0',
    pattern: 0,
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
