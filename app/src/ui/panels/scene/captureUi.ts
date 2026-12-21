/**
 * The Camera section of the Render tab as DATA (pure: no React, no DOM, no store), so the control budget, tooltips,
 * undo labels and the shipped-feature filter are unit-tested (ui/panels/__tests__/captureUi.test.ts).
 * CaptureGallery.tsx and CaptureControls.tsx only draw what cameraLayout() returns.
 *
 * Design: capture_design.md §10 and [RV14] (control budget), §1 (per-mode controls), §3 (white balance hint),
 * §4 (stamp row). Every chip, tile and control whose CaptureFeature is not in the renderer's shipped set
 * (CAPTURE_CAPS.shipped, read by captureCaps.ts) is hidden; a file that asks for more shows what the renderer draws
 * (renderableCapture) with a note, and is never rewritten by merely looking at it.
 * UI names are generic (no brand or product names): checked by the test.
 */
import type { CaptureMode, CaptureSettings, CaptureStamp, Finish } from '../../../model/types';
import {
  ANTIQUE_PRESETS,
  CAMERA_BODY_PRESETS,
  FILM_STOCK_PRESETS,
  RENDER_VARIANT_PRESETS,
  RETRO_PALETTES,
  RETRO_VARIANT_PRESETS,
  captureFeatures,
  captureLighting,
  renderableCapture,
  stampLines,
  type CaptureFeature,
  type DeepPartial,
  type WhiteBalanceChoice,
} from '../../../model/capture';
import { captureShowsTable } from '../../../model/captureLayout';
import type { ThumbFxKey } from '../../kit/thumbFx';

export type CapturePatch = DeepPartial<CaptureSettings>;

// ------------------------------------------------------------------------------------------ modes, gallery

export interface ModeMeta {
  name: string;
  /** Tooltip of the gallery tile. */
  description: string;
  group: 'cameras' | 'screens' | 'copies';
  /** Has seeded grain, noise, dust, marks or leaks: offers "New variation". */
  seeded: boolean;
}

export const MODE_META: Record<CaptureMode, ModeMeta> = {
  camera: { name: 'Digital camera', group: 'cameras', seeded: true, description: 'A photo with a digital camera: a modern camera, sharp all over with natural colour, or an early-2000s pocket camera with flash and blocky pictures' },
  phone: { name: 'Phone camera', group: 'cameras', seeded: true, description: 'A phone photo: smoothed paper, crisp outlines with halos, a slightly cool colour, optional flash' },
  film: { name: 'Film', group: 'cameras', seeded: true, description: 'A film photo: real film grain, a glow around lights, colour, tungsten, black-and-white, flash snapshots and instant prints' },
  antique: { name: 'Old photo', group: 'cameras', seeded: true, description: 'An old photograph: sepia print, cyanotype or tintype, with the marks of age' },
  vhs: { name: 'VHS tape', group: 'screens', seeded: true, description: 'A frame of home video: colour bleed, tape noise, a tracking band and the camcorder date' },
  crt: { name: 'CRT screen', group: 'screens', seeded: false, description: 'A photo of the card on an old tube screen: scan lines, glowing phosphor dots, curved glass and room reflections' },
  retro: { name: '90s computer art', group: 'screens', seeded: false, description: 'The card redrawn as 1990s computer graphics: big pixels, few colours, dithering' },
  scanner: { name: 'Scanner', group: 'copies', seeded: true, description: 'A flatbed scan (even light, crisp, a little dust) or a photocopy (harsh toner, specks and streaks)' },
  render: { name: 'Digital render', group: 'copies', seeded: false, description: 'A clean computer render: studio light, soft shadows, a seamless backdrop; or grey clay, or a 90s ray-trace' },
  clean: { name: 'Clean', group: 'copies', seeded: true, description: 'The card exactly as designed, with your lights and no camera look' },
};

export const MODE_GROUPS: { id: ModeMeta['group']; name: string; modes: CaptureMode[] }[] = [
  { id: 'cameras', name: 'Cameras', modes: ['camera', 'phone', 'film', 'antique'] },
  { id: 'screens', name: 'Screens and tape', modes: ['vhs', 'crt', 'retro'] },
  { id: 'copies', name: 'Copies and renders', modes: ['scanner', 'render', 'clean'] },
];

/** Tiles per row in the expanded gallery, and the tile picture size (css px). [RV14] */
export const GALLERY_COLUMNS = 3;
export const THUMB_W = 96;
export const THUMB_H = 64;

/**
 * Static gallery thumbnails: app/public/capture-thumbs/<file> (produced by the render team's
 * scripts/capture-thumbs.mjs). One per mode; any size with a 3:2 aspect (192 x 128 = 2x is ideal). A missing file
 * shows the hand-drawn paper swatch instead (CaptureGallery.tsx).
 */
export const THUMB_FILES: Record<CaptureMode, string> = {
  camera: 'camera.webp',
  phone: 'phone.webp',
  film: 'film.webp',
  antique: 'antique.webp',
  vhs: 'vhs.webp',
  crt: 'crt.webp',
  retro: 'retro.webp',
  scanner: 'scanner.webp',
  render: 'render.webp',
  clean: 'clean.webp',
};

/** The gallery's groups with their shipped tiles; a heading only shows when it has tiles. */
export function galleryGroups(shipped: ReadonlySet<CaptureFeature>): { id: string; name: string; modes: CaptureMode[] }[] {
  return MODE_GROUPS.map((g) => ({ ...g, modes: g.modes.filter((m) => shipped.has(m)) })).filter((g) => g.modes.length > 0);
}

/**
 * The capture a gallery pick writes: the mode, keeping every block as it is; when the mode's stored sub-type is not
 * shipped, the first shipped one (renderableCapture's in-mode fallback), so a pick never writes a look that
 * cannot be drawn.
 */
export function pickMode(cur: CaptureSettings, mode: CaptureMode, shipped: ReadonlySet<CaptureFeature>): CaptureSettings {
  const next: CaptureSettings = { ...cur, mode };
  const r = renderableCapture(next, shipped);
  return r.mode === mode ? r : next;
}

/** Deterministic "New variation" seed sequence (1..65535, never 0 = "derived from the project id"). */
export function nextSeed(seed: number): number {
  let x = (Math.floor(seed) + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  const s = (x % 65535) + 1;
  return s === seed ? (s % 65535) + 1 : s;
}

// ------------------------------------------------------------------------------------------ controls

interface CtlBase {
  /** Stable id, `<block>.<field>`; also the slider's coalesce key (`scene:capture:<id>`). */
  id: string;
  label: string;
  /** Tooltip. Every control has one (tested). */
  hint: string;
  /** Short name for the undo label ("Film: <undo>"); default the label. */
  undo?: string;
  /** Shown only when the renderer ships this feature. */
  feature?: CaptureFeature;
  /** Why the control cannot be used right now ("Make Depth of field shallower first"); CaptureControls greys it out and shows this as its tooltip. */
  disabled?: string;
}
export interface SliderCtl extends CtlBase {
  kind: 'slider';
  /** What the knob shows (a key of THUMB_FX): set by slider() from CAPTURE_FX, so a capture look never draws a knob of its own. */
  fx: ThumbFxKey;
  value: number;
  min: number;
  max: number;
  step: number;
  ends?: [string, string];
  format: (v: number) => string;
  patch: (v: number) => CapturePatch;
}
export interface ChipOption {
  value: string;
  label: string;
  hint: string;
  feature?: CaptureFeature;
}
export interface ChipsCtl extends CtlBase {
  kind: 'chips';
  value: string;
  options: ChipOption[];
  columns: number;
  /** Wrap into at most this many rows (more columns, narrower chips, when more options ship). */
  maxRows?: number;
  patch: (v: string) => CapturePatch;
}
export interface ToggleCtl extends CtlBase {
  kind: 'toggle';
  value: boolean;
  patch: (v: boolean) => CapturePatch;
}
export interface SelectCtl extends CtlBase {
  kind: 'select';
  value: string;
  options: ChipOption[];
  patch: (v: string) => CapturePatch;
}
export interface ColourCtl extends CtlBase {
  kind: 'colour';
  value: string;
  patch: (v: string) => CapturePatch;
}
/** The date stamp row: on/off, a YYYY-MM-DD date (isStampDate) and, for video, a HH:MM time. Counts as ONE row. */
export interface StampCtl extends CtlBase {
  kind: 'stamp';
  block: 'film' | 'vhs';
  stamp: CaptureStamp;
  withTime: boolean;
  /** What the picture shows, e.g. "'98 12 24". */
  preview: string;
  patch: (s: Partial<CaptureStamp>) => CapturePatch;
}
export type CapControl = SliderCtl | ChipsCtl | ToggleCtl | SelectCtl | ColourCtl | StampCtl;

const pct = (v: number) => `${Math.round(v * 100)}%`;
const P = (o: object) => o as CapturePatch;

type BlockKey = Exclude<keyof CaptureSettings, 'mode' | 'seed' | 'whiteBalance'>;

/**
 * What the knob of every capture slider shows, by control id (`<block>.<field>`): a key of THUMB_FX (kit/thumbFx.ts). Several
 * fields share a meaning (Vignette, Noise, Glow, Reflections look the same in every look). The right end of every slider is MORE
 * of what its title says; the four mirrored sliders (see below) have their own keys. captureUi.test.ts walks every layout and
 * fails a slider with no entry here, so a new capture slider cannot ship without its knob.
 */
export const CAPTURE_FX = {
  'clean.vignette': 'vignette',
  'clean.grain': 'noise',
  'camera.vignette': 'vignette',
  'camera.noise': 'noise',
  'camera.lens': 'lens',
  'camera.jpeg': 'jpeg',
  'camera.depthOfField': 'depthOfField',
  'camera.glow': 'glow',
  'phone.vignette': 'vignette',
  'phone.lowLight': 'lowLight',
  'phone.processing': 'processing',
  'film.grain': 'noise',
  'film.halation': 'halation',
  'film.fade': 'fade',
  'film.vignette': 'vignette',
  'film.lightLeak': 'lightLeak',
  'film.crossProcess': 'crossProcess',
  'scanner.sharpening': 'sharpening',
  'scanner.noise': 'noise',
  'scanner.dust': 'noise',
  'scanner.depthBlur': 'depth',
  'scanner.toner': 'darkness',
  'scanner.grit': 'noise',
  'vhs.wear': 'noise',
  'vhs.colourBleed': 'colourBleed',
  'vhs.tracking': 'tracking',
  'vhs.sharpening': 'sharpening',
  'vhs.stampScale': 'sharpening',
  'crt.scanlines': 'scanLines',
  'crt.mask': 'dots',
  'crt.curvature': 'curvature',
  'crt.reflections': 'reflections',
  'crt.glow': 'glow',
  'retro.ditherAmount': 'dots',
  'render.shininess': 'shininess',
  'render.cleanliness': 'cleanliness',
  'render.depthOfField': 'depthOfField',
  'antique.toning': 'toning',
  'antique.age': 'age',
  'antique.marks': 'handling',
  'antique.vignette': 'vignette',
  'antique.sensitivity': 'sensitivity',
} as const satisfies Record<string, ThumbFxKey>;

function slider(c: CaptureSettings, block: BlockKey, field: string, label: string, hint: string, o: { ends?: [string, string]; format?: (v: number) => string; undo?: string } = {}): SliderCtl {
  const value = (c[block] as unknown as Record<string, number>)[field];
  const id = `${block}.${field}`;
  // a field missing from CAPTURE_FX draws the plain chip (never a crash) and fails the layout test
  return { kind: 'slider', id, fx: (CAPTURE_FX as Record<string, ThumbFxKey>)[id], label, hint, value, min: 0, max: 1, step: 0.01, format: o.format ?? pct, ends: o.ends, undo: o.undo, patch: (v) => P({ [block]: { [field]: v } }) };
}
function toggle(c: CaptureSettings, block: BlockKey, field: string, label: string, hint: string, o: { feature?: CaptureFeature; undo?: string } = {}): ToggleCtl {
  const value = (c[block] as unknown as Record<string, boolean>)[field];
  return { kind: 'toggle', id: `${block}.${field}`, label, hint, value, feature: o.feature, undo: o.undo, patch: (v) => P({ [block]: { [field]: v } }) };
}
function chips(c: CaptureSettings, block: BlockKey, field: string, label: string, hint: string, options: ChipOption[], o: { columns?: number; maxRows?: number; num?: boolean; undo?: string; patch?: (v: string) => CapturePatch } = {}): ChipsCtl {
  const raw = (c[block] as unknown as Record<string, string | number>)[field];
  return {
    kind: 'chips',
    id: `${block}.${field}`,
    label,
    hint,
    undo: o.undo,
    value: String(raw),
    options,
    maxRows: o.maxRows,
    columns: o.columns ?? Math.min(4, options.length),
    patch: o.patch ?? ((v) => P({ [block]: { [field]: o.num ? Number(v) : v } })),
  };
}
function select(c: CaptureSettings, block: BlockKey, field: string, label: string, hint: string, options: ChipOption[]): SelectCtl {
  const value = (c[block] as unknown as Record<string, string>)[field];
  return { kind: 'select', id: `${block}.${field}`, label, hint, value, options, patch: (v) => P({ [block]: { [field]: v } }) };
}
function stampCtl(c: CaptureSettings, block: 'film' | 'vhs'): StampCtl {
  const s = c[block].stamp;
  const device = block === 'film' ? 'film' : c.vhs.system === 'pal' ? 'vhs-pal' : 'vhs-ntsc';
  return {
    kind: 'stamp',
    id: `${block}.stamp`,
    label: 'Date stamp',
    hint: block === 'film' ? 'The orange date a film camera printed in the corner of the picture' : "The camcorder's date (and time) shown in the picture",
    block,
    stamp: s,
    withTime: block === 'vhs',
    preview: stampLines(s, device).join('  '),
    patch: (p) => P({ [block]: { stamp: p } }),
  };
}

const VIGNETTE_HINT = 'Darker corners, as from a real lens';
/** The Vignette slider of every look that has one: None … Dark corners. */
const vignette = (c: CaptureSettings, block: BlockKey) => slider(c, block, 'vignette', 'Vignette', VIGNETTE_HINT, { ends: ['None', 'Dark corners'] });

const jpegWord = (blockiness: number) => (blockiness < 0.15 ? 'best' : blockiness < 0.45 ? 'good' : blockiness < 0.75 ? 'low' : 'blocky');
/**
 * JPEG quality: the title names the good end, so the slider runs Blocky … Best (right = more quality). The model stores
 * the blockiness (`jpeg`), so the slider shows 1 - it and writes it back the same way.
 */
function jpegQuality(c: CaptureSettings): SliderCtl {
  const s = slider(c, 'camera', 'jpeg', 'JPEG quality', 'Picture compression: low quality shows 8 x 8 blocks and ringing around edges', { ends: ['Blocky', 'Best'], format: (quality) => jpegWord(1 - quality) });
  return { ...s, value: Math.round((1 - c.camera.jpeg) * 100) / 100, patch: (quality) => P({ camera: { jpeg: Math.round((1 - quality) * 100) / 100 } }) };
}

const round2 = (v: number) => Math.round(v * 100) / 100;
/**
 * Depth of field: the title names the good end, so the slider runs Shallow … All sharp (right = more depth of field, more of the
 * picture in focus). The model stores the blur (`depthOfField`, 0 = all sharp), so the slider shows 1 - it and writes it back
 * the same way. One of the four mirrored sliders (UI-96, docs/SLIDERS.md).
 */
function depthOfField(c: CaptureSettings, block: 'camera' | 'render', hint: string): SliderCtl {
  const s = slider(c, block, 'depthOfField', 'Depth of field', hint, { ends: ['Shallow', 'All sharp'] });
  return { ...s, value: round2(1 - c[block].depthOfField), patch: (depth) => P({ [block]: { depthOfField: round2(1 - depth) } }) };
}

/**
 * Colour sensitivity (tintype): right = more sensitive = every colour registers; left = authentic, only blue light does (reds and
 * yellows turn black). The model stores the authenticity (`sensitivity`, 1 = blue only), so the slider shows 1 - it and writes it
 * back the same way. One of the four mirrored sliders.
 */
function colourSensitivity(c: CaptureSettings): SliderCtl {
  const s = slider(c, 'antique', 'sensitivity', 'Colour sensitivity', 'How many colours the plate sees. To the left it is authentic: only blue light registers, so reds and yellows turn black', { ends: ['Blue only', 'Full colour'] });
  return { ...s, value: round2(1 - c.antique.sensitivity), patch: (sensitivity) => P({ antique: { sensitivity: round2(1 - sensitivity) } }) };
}

/** The type (sub-type) chip row of a mode, before the shipped filter. */
function typeRowFor(c: CaptureSettings): ChipsCtl | null {
  switch (c.mode) {
    case 'camera':
      return chips(c, 'camera', 'body', 'Type', 'Which digital camera takes the picture', [
        { value: 'dslr', label: 'Modern camera', hint: 'A modern camera: sharp all over, natural colour, a little noise', feature: 'camera.dslr' },
        { value: 'compact', label: '2000s digicam', hint: 'An early-2000s pocket camera: built-in flash, few pixels, blocky compression, clipped highlights', feature: 'camera.compact' },
      ], { columns: 2, undo: 'Type', patch: (v) => P({ camera: { ...CAMERA_BODY_PRESETS[v as 'dslr' | 'compact'], body: v } }) });
    case 'film':
      return chips(c, 'film', 'stock', 'Film', 'Which film is in the camera. Picking one sets its grain, glow and vignette; every slider stays yours to change', [
        { value: 'colour', label: 'Colour', hint: 'Everyday colour film: gentle grain and warm colours', feature: 'film.colour' },
        { value: 'tungsten', label: 'Tungsten', hint: 'Film made for lamp light: lamps look neutral, daylight looks blue', feature: 'film.tungsten' },
        { value: 'bw', label: 'Black & white', hint: 'Black-and-white film. Raise Grain for a gritty look', feature: 'film.bw' },
        { value: 'highspeed', label: 'Lots of grain', hint: 'Fast colour film (ISO 1600), pushed: a lot of grain. For grainy black and white, pick Black & white and raise Grain', feature: 'film.highspeed' },
        { value: 'disposable', label: 'Flash snapshot', hint: "A single-use camera: hard flash, dark corners and an orange date ('98 12 24)", feature: 'film.disposable' },
        { value: 'instant', label: 'Instant photo', hint: 'An instant print in its white frame: soft, faded colours', feature: 'film.instant' },
        { value: 'toy', label: 'Toy camera', hint: 'A plastic-lens camera: very dark corners, light leaks and strange colours', feature: 'film.toy' },
      ], { columns: 3, maxRows: 2, undo: 'Film', patch: (v) => P({ film: { ...FILM_STOCK_PRESETS[v as keyof typeof FILM_STOCK_PRESETS], stock: v } }) });
    case 'scanner':
      return chips(c, 'scanner', 'kind', 'Type', 'A flatbed colour scan or a toner photocopy', [
        { value: 'colour', label: 'Colour scan', hint: 'A flatbed scanner: flat even light, crisp, a little dust', feature: 'scanner.colour' },
        { value: 'photocopy', label: 'Photocopy', hint: 'A toner photocopy: harsh black and white or loud colour, specks and streaks', feature: 'scanner.photocopy' },
      ], { columns: 2, undo: 'Type' });
    case 'crt':
      return chips(c, 'crt', 'screen', 'Screen', 'Which kind of tube screen shows the card', [
        { value: 'tv', label: 'TV', hint: 'A home TV: round-cornered curved glass, slot mask' },
        { value: 'flat', label: 'Flat tube', hint: 'A flat-faced tube: curved sideways only, fine stripes' },
        { value: 'monitor', label: 'Computer monitor', hint: 'A computer monitor: finer dots, sharper lines' },
      ], { columns: 3, undo: 'Screen' });
    case 'retro':
      return chips(c, 'retro', 'variant', 'Type', 'Which kind of 1990s computer graphics', [
        { value: 'colours256', label: '256 colours', hint: 'A 256-colour picture: smooth but banded', feature: 'retro.colours256' },
        { value: 'colours16', label: '16 colours', hint: 'Sixteen fixed colours with patterned dithering', feature: 'retro.colours16' },
        { value: 'paint', label: 'Paint program', hint: 'Drawn in an old paint program: flat colours from a small box, black outlines', feature: 'retro.paint' },
        { value: 'onebit', label: '1-bit', hint: 'Only black and white, with dot patterns for the greys', feature: 'retro.onebit' },
        { value: 'pixel', label: 'Pixel art', hint: 'Chunky game-console pixel art with outlines', feature: 'retro.pixel' },
      ], { columns: 3, undo: 'Type', patch: (v) => P({ retro: { ...RETRO_VARIANT_PRESETS[v as keyof typeof RETRO_VARIANT_PRESETS], variant: v } }) });
    case 'render':
      return chips(c, 'render', 'variant', 'Type', 'Which kind of computer render', [
        { value: 'studio', label: 'Studio', hint: 'A clean studio render: soft light, soft shadows, a seamless backdrop', feature: 'render.studio' },
        { value: 'clay', label: 'Clay', hint: 'Every piece in grey clay: only the shapes and shadows', feature: 'render.clay' },
        { value: 'early3d', label: 'Early 3D', hint: 'A 1990s ray-trace: hard light, shiny highlights, a chequered floor', feature: 'render.early3d' },
      ], { columns: 3, undo: 'Type', patch: (v) => P({ render: { ...RENDER_VARIANT_PRESETS[v as keyof typeof RENDER_VARIANT_PRESETS], variant: v } }) });
    case 'antique':
      return chips(c, 'antique', 'process', 'Process', 'Which old photographic process', [
        { value: 'sepia', label: 'Sepia print', hint: 'A brown-toned paper print', feature: 'antique.sepia' },
        { value: 'cyanotype', label: 'Cyanotype', hint: 'A blue print on watercolour paper', feature: 'antique.cyanotype' },
        { value: 'tintype', label: 'Tintype', hint: 'A dark metal plate: reds and yellows turn black', feature: 'antique.tintype' },
      ], { columns: 3, undo: 'Process', patch: (v) => P({ antique: { ...ANTIQUE_PRESETS[v as keyof typeof ANTIQUE_PRESETS], process: v } }) });
    default:
      return null;
  }
}

function framingRowFor(c: CaptureSettings): ChipsCtl | null {
  if (c.mode !== 'vhs' && c.mode !== 'crt' && c.mode !== 'retro') return null;
  return chips(c, c.mode, 'framing', 'Framing', 'Keep the card shape, or show the whole 4:3 picture with the card in the middle', [
    { value: 'card', label: 'Card shape', hint: "The picture keeps the card's shape" },
    { value: 'frame', label: 'Whole frame', hint: 'The whole 4:3 picture, with the table (or black) beside the card', feature: 'framing.frame' },
  ], { columns: 2, undo: 'Framing' });
}

const FILM_GRAIN_HINT = "Film grain. Half-way is the film's own grain; the right end is three times as much";
const grainSize = (c: CaptureSettings) =>
  chips(c, 'film', 'format', 'Grain size', 'Size of the grain clumps: Fine (large film), Standard (35 mm), Coarse (small pocket film)', [
    { value: '120', label: 'Fine', hint: 'Fine grain, as from large roll film' },
    { value: '35mm', label: 'Standard', hint: 'Standard 35 mm grain' },
    { value: '110', label: 'Coarse', hint: 'Coarse grain, as from small pocket-camera film' },
  ], { columns: 3 });

/** Primary (≤ 4) and More controls of the (renderable) capture, before the shipped filter. */
function controlsFor(c: CaptureSettings): { primary: CapControl[]; more: CapControl[] } {
  switch (c.mode) {
    case 'clean':
      return {
        primary: [vignette(c, 'clean'), slider(c, 'clean', 'grain', 'Grain', 'A fine, even grain over the picture')],
        more: [],
      };
    case 'camera': {
      const lens = slider(c, 'camera', 'lens', 'Lens character', 'Colour fringes and softer corners, as from a real lens', { ends: ['Perfect', 'Character'] });
      const noise = slider(c, 'camera', 'noise', 'Noise', c.camera.body === 'compact' ? 'Small-sensor noise: blue speckles in the shadows without the flash' : 'Sensor noise, as in a photo taken in dim light', { ends: ['Clean', 'Noisy'] });
      const vig = vignette(c, 'camera');
      if (c.camera.body === 'compact') {
        return {
          primary: [
            chips(c, 'camera', 'megapixels', 'Resolution', "Pixels of the camera's sensor: fewer pixels give a softer, blockier picture", [
              { value: '0.3', label: 'Webcam', hint: 'A webcam: 0.3 megapixels (640 x 480)' },
              { value: '1', label: '1 MP', hint: '1 megapixel (1152 x 864)' },
              { value: '2', label: '2 MP', hint: '2 megapixels (1600 x 1200)' },
              { value: '5', label: '5 MP', hint: '5 megapixels (2592 x 1944)' },
            ], { columns: 4, num: true }),
            jpegQuality(c),
            toggle(c, 'camera', 'flash', 'Flash', 'The built-in flash: a bright centre, dark corners and a hard shadow just below each piece'),
            vig,
          ],
          more: [noise, lens],
        };
      }
      // Focus has nothing to act on while everything is sharp (the stored blur is 0, the slider at All sharp): it stays in More (the primary budget is 4), switched off
      const focus: ChipsCtl = {
        ...chips(c, 'camera', 'focus', 'Focus', 'Where the lens is focused', [
          { value: 'front', label: 'Front', hint: 'On the nearest, highest pieces' },
          { value: 'middle', label: 'Middle', hint: 'Half-way: the top and the card both a little soft' },
          { value: 'card', label: 'Whole card', hint: 'On the card itself (with a shallow depth of field, raised pieces go soft)' },
        ], { columns: 3 }),
        disabled: c.camera.depthOfField <= 0 ? 'Make Depth of field shallower first' : undefined,
      };
      return {
        primary: [
          vig,
          noise,
          depthOfField(c, 'camera', 'How much of the picture is in focus. To the left, raised pieces and the far edges go soft, like a lens focused close up'),
          slider(c, 'camera', 'glow', 'Glow', 'A soft haze around bright areas, foil and glitter (lens glare)', { ends: ['None', 'Hazy'] }),
        ],
        more: [focus, lens],
      };
    }
    case 'phone':
      return {
        primary: [
          vignette(c, 'phone'),
          slider(c, 'phone', 'lowLight', 'Low light', 'A dim room: noise and smearing in the shadows', { ends: ['Bright room', 'Dim room'] }),
          slider(c, 'phone', 'processing', 'Processing', "The phone's own processing: smoothed paper, crisp outlines with halos, bright shadows", { ends: ['Natural', 'Heavily processed'] }),
          toggle(c, 'phone', 'flash', 'Flash', "The phone's small flash: a bright centre and a hard shadow just below each piece"),
        ],
        more: [],
      };
    case 'film': {
      const grain = slider(c, 'film', 'grain', 'Grain amount', FILM_GRAIN_HINT, { undo: 'Grain', ends: ['None', 'A lot'] });
      const grainShort = { ...grain, label: 'Grain' };
      const halation = slider(c, 'film', 'halation', 'Glow around lights', 'The red-orange glow film gives around bright lights and white edges', { undo: 'Glow' });
      const fade = slider(c, 'film', 'fade', 'Fade', 'Faded colours and lifted, milky blacks of an old print');
      const vig = vignette(c, 'film');
      const flash = toggle(c, 'film', 'flash', 'Flash', 'On-camera flash: a bright centre falling off to dark corners, hard shadows below the pieces');
      const push = chips(c, 'film', 'push', 'Push', 'Pushed development: more contrast and grain, greenish blacks', [
        { value: '0', label: 'None', hint: 'Normal development' },
        { value: '1', label: '+1', hint: 'Pushed one stop' },
        { value: '2', label: '+2', hint: 'Pushed two stops: harsh and grainy' },
      ], { columns: 3, num: true });
      const leak = slider(c, 'film', 'lightLeak', 'Light leak', 'Orange-red streaks where light leaked into the camera');
      const cross = slider(c, 'film', 'crossProcess', 'Cross-process', 'Developed in the wrong chemicals: blue shadows, yellow highlights, loud colours');
      const stamp = stampCtl(c, 'film');
      const size = grainSize(c);
      if (c.film.stock === 'disposable') return { primary: [grainShort, flash, vig, stamp], more: [size, halation, fade, push, leak, cross] };
      if (c.film.stock === 'instant') {
        const frame = chips(c, 'film', 'instant', 'Frame', "Shape of the instant print. Auto picks by the card's shape", [
          { value: 'auto', label: 'Auto', hint: "Picked by the card's shape" },
          { value: 'square', label: 'Square', hint: 'A square print' },
          { value: 'tall', label: 'Tall', hint: 'A tall, narrow print' },
          { value: 'wide', label: 'Wide', hint: 'A wide print' },
        ], { columns: 4 });
        return { primary: [frame, fade, vig, flash], more: [grain, size, halation, push, leak, cross, stamp] };
      }
      if (c.film.stock === 'toy') return { primary: [vig, leak, cross, grainShort], more: [size, halation, fade, push, flash, stamp] };
      return { primary: [fade, vig, push, grain], more: [cross, leak, size, flash, halation, stamp] };
    }
    case 'scanner': {
      const bed = toggle(c, 'scanner', 'showBed', 'Show scanner bed', 'Show the scanner around the card: its white lid, or darkness with the lid open');
      // the lid only shows with the bed: switched off (with the reason) while the bed is hidden
      const lid: ChipsCtl = {
        ...chips(c, 'scanner', 'lid', 'Lid', 'The scanner lid around the card (with Show scanner bed)', [
          { value: 'closed', label: 'Closed', hint: 'The white lid around the card' },
          { value: 'open', label: 'Open', hint: 'Lid open: near-black around the card' },
        ], { columns: 2 }),
        disabled: c.scanner.showBed ? undefined : 'Show the scanner bed first',
      };
      if (c.scanner.kind === 'photocopy') {
        return {
          primary: [
            slider(c, 'scanner', 'toner', 'Darkness', 'How dark the copy prints: light copies lose pale colours, dark ones fill in', { ends: ['Light', 'Dark'] }),
            chips(c, 'scanner', 'copier', 'Copier', 'A black-and-white or a colour copier', [
              { value: 'bw', label: 'Black and white', hint: 'Black toner only: every colour becomes black or white' },
              { value: 'colour', label: 'Colour', hint: 'A colour copier: loud, saturated colours' },
            ], { columns: 2 }),
            chips(c, 'scanner', 'generations', 'Generations', 'A copy of a copy: each generation is harsher, softer and dirtier', [
              { value: '1', label: '1', hint: 'A first copy' },
              { value: '2', label: '2', hint: 'A copy of a copy' },
              { value: '3', label: '3', hint: 'Third generation' },
              { value: '4', label: '4', hint: 'Fourth generation: very rough' },
            ], { columns: 4, num: true }),
            slider(c, 'scanner', 'grit', 'Specks and streaks', 'Toner specks, drum streaks and patchy solid areas', { ends: ['Clean', 'Dirty'] }),
          ],
          more: [bed, lid],
        };
      }
      return {
        primary: [bed, lid, slider(c, 'scanner', 'sharpening', 'Sharpening', 'Edge sharpening of the scanner software'), slider(c, 'scanner', 'noise', 'Noise', 'Scanner noise')],
        more: [slider(c, 'scanner', 'dust', 'Dust', 'Dust and hairs on the scanner glass'), slider(c, 'scanner', 'depthBlur', 'Depth blur', 'Raised pieces go soft: the higher above the glass, the softer', { ends: ['Sharp', 'Soft'] })],
      };
    }
    case 'vhs':
      return {
        primary: [
          slider(c, 'vhs', 'wear', 'Wear', 'A worn tape: noise, dropouts and a softer picture', { ends: ['New tape', 'Worn out'] }),
          slider(c, 'vhs', 'colourBleed', 'Colour bleed', 'Colours smear sideways past the edges'),
          slider(c, 'vhs', 'tracking', 'Tracking', 'A band of distortion across the picture'),
          stampCtl(c, 'vhs'),
        ],
        more: [
          slider(c, 'vhs', 'sharpening', 'Sharpening', 'Edge enhancement of the camcorder: bright outlines'),
          chips(c, 'vhs', 'tape', 'Tape speed', 'Slower tape speeds record longer but softer and noisier', [
            { value: 'SP', label: 'SP', hint: 'Standard play: the best picture' },
            { value: 'LP', label: 'LP', hint: 'Long play: softer' },
            { value: 'EP', label: 'EP', hint: 'Extended play: soft and noisy' },
          ], { columns: 3 }),
          chips(c, 'vhs', 'system', 'System', 'The TV system: number of lines and the date format', [
            { value: 'ntsc', label: 'NTSC', hint: '480 lines, date as DEC 24 1994' },
            { value: 'pal', label: 'PAL', hint: '576 lines, date as 24.12.1994' },
          ], { columns: 2 }),
          chips(c, 'vhs', 'stampCorner', 'Stamp corner', 'Which corner the date stamp sits in: move it off lettering. A top-left stamp sits below the PLAY marker', [
            { value: 'bottom-right', label: 'Bottom right', hint: 'The camcorder default' },
            { value: 'bottom-left', label: 'Bottom left', hint: 'Bottom-left corner' },
            { value: 'top-right', label: 'Top right', hint: 'Top-right corner' },
            { value: 'top-left', label: 'Top left', hint: 'Top-left corner, below the PLAY marker' },
          ], { columns: 2 }),
          {
            ...slider(c, 'vhs', 'stampScale', 'Stamp size', 'How big the date stamp is: smaller covers less of the picture', { ends: ['Small', 'Big'], format: (v) => `${Math.round(v * 100)}%` }),
            min: 0.5, max: 2, step: 0.05,
          },
          toggle(c, 'vhs', 'playOsd', 'PLAY marker', 'Show the PLAY marker in the top-left corner'),
          toggle(c, 'vhs', 'recOsd', 'REC marker', 'Show the red recording dot and REC in the top-left corner, in place of PLAY'),
          toggle(c, 'vhs', 'animate', 'Animate', 'Let the tracking band drift and the picture jitter while you look at it. The saved and exported picture stays still'),
        ],
      };
    case 'crt': {
      const more: CapControl[] = [
        slider(c, 'crt', 'glow', 'Glow', 'The glow of bright phosphor on the glass'),
        chips(c, 'crt', 'signal', 'Signal', 'What feeds the screen', [
          { value: 'rgb', label: 'RGB', hint: 'A clean computer signal: crisp, visible scan lines' },
          { value: 'composite', label: 'Composite', hint: 'A TV cable signal: softer, colour fringes' },
          { value: 'vhs', label: 'VHS tape', hint: 'A tape playing: all the tape effects on the screen' },
        ], { columns: 3 }),
        chips(c, 'vhs', 'system', 'System', 'The TV system: number of lines', [
          { value: 'ntsc', label: 'NTSC', hint: '480 lines' },
          { value: 'pal', label: 'PAL', hint: '576 lines' },
        ], { columns: 2 }),
        toggle(c, 'crt', 'refreshBand', 'Refresh band', 'A fast shutter catches the screen mid-refresh: a bright band and darker lines'),
        { ...toggle(c, 'crt', 'content', 'Show 90s computer art', 'The screen shows the card as 1990s computer graphics', { feature: 'crt.content.retro' }), value: c.crt.content === 'retro', patch: (v: boolean) => P({ crt: { content: v ? 'retro' : 'card' } }) },
      ];
      if (c.crt.signal === 'vhs') {
        more.push(
          slider(c, 'vhs', 'wear', 'Tape wear', 'A worn tape: noise, dropouts and a softer picture', { undo: 'Wear' }),
          slider(c, 'vhs', 'colourBleed', 'Colour bleed', 'Colours smear sideways past the edges'),
          slider(c, 'vhs', 'tracking', 'Tracking', 'A band of distortion across the picture'),
        );
      }
      return {
        primary: [
          slider(c, 'crt', 'scanlines', 'Scan lines', 'The dark gaps between the lines of the picture'),
          slider(c, 'crt', 'mask', 'Phosphor mask', 'The pattern of red, green and blue dots on the glass'),
          slider(c, 'crt', 'curvature', 'Screen curve', 'How much the glass bulges'),
          slider(c, 'crt', 'reflections', 'Reflections', 'The room reflected in the glass'),
        ],
        more,
      };
    }
    case 'retro': {
      const outlines = c.retro.variant === 'paint' || c.retro.variant === 'pixel';
      const pal = RETRO_PALETTES[c.retro.variant];
      const PAL_NAMES: Record<string, [string, string]> = {
        adaptive: ['Smooth 256', 'An even spread of about 256 colours'],
        system256: ['Standard 256', 'A fixed standard 256-colour palette'],
        web216: ['Web safe', 'The 216 colours of early web pages'],
        desktop16: ['Desktop 16', 'The 16 colours of an early desktop'],
        classic16: ['Classic 16', 'The 16 colours of early home computers'],
        paintbox28: ['Paint box', 'The 28 colours of an old paint program'],
        mono: ['Black and white', 'Only black and white'],
        paper: ['Printout', 'Black on grey paper, like an old printout'],
        console: ['16-bit console', 'Colours of a 1990s game console'],
        shades4: ['4 shades of green', 'The four greens of a handheld game screen'],
      };
      const primary: CapControl[] = [
        chips(c, 'retro', 'resolution', 'Resolution', 'How many pixels across', [
          { value: 'low', label: 'Low', hint: 'Big chunky pixels' },
          { value: 'medium', label: 'Medium', hint: 'Medium pixels' },
          { value: 'high', label: 'High', hint: 'Small pixels' },
        ], { columns: 3 }),
        select(c, 'retro', 'palette', 'Palette', 'The colours the picture may use', pal.map((p) => ({ value: p, label: PAL_NAMES[p][0], hint: PAL_NAMES[p][1] }))),
        chips(c, 'retro', 'dither', 'Dither', 'How in-between colours are made from the few available', [
          { value: 'diffusion', label: 'Diffusion', hint: 'Scattered dots' },
          { value: 'ordered', label: 'Ordered', hint: 'A regular cross-hatch pattern' },
          { value: 'none', label: 'None', hint: 'Flat bands of colour' },
        ], { columns: 3 }),
      ];
      if (outlines) primary.push(toggle(c, 'retro', 'outlines', 'Outlines', 'Black one-pixel outlines around the pieces'));
      return {
        primary,
        more: [
          slider(c, 'retro', 'ditherAmount', 'Dither amount', 'How strongly the dots mix the colours'),
          chips(c, 'retro', 'pixelShape', 'Pixel shape', 'The pixel shape of old screens', [
            { value: 'tall', label: 'Classic tall', hint: 'Slightly tall pixels, as on old screens at low resolution' },
            { value: 'square', label: 'Square', hint: 'Square pixels' },
          ], { columns: 2 }),
          chips(c, 'retro', 'surround', 'Surround', 'What fills the screen around the card (Whole frame)', [
            { value: 'black', label: 'Black', hint: 'Black around the card' },
            { value: 'teal', label: 'Desktop teal', hint: 'The teal of an old desktop' },
          ], { columns: 2 }),
          chips(c, 'retro', 'light', 'Lights', 'Flat even light like a drawing, or your own lights', [
            { value: 'flat', label: 'Flat', hint: 'Even, flat light: reads like a drawing' },
            { value: 'mine', label: 'My lights', hint: 'Your lights and shadows from the Lights section' },
          ], { columns: 2 }),
        ],
      };
    }
    case 'render': {
      if (c.render.variant === 'early3d') {
        return {
          primary: [
            chips(c, 'render', 'backdrop', 'Backdrop', 'What the card stands on', [
              { value: 'checker', label: 'Checker', hint: 'A red and white chequered floor' },
              { value: 'sky', label: 'Sky', hint: 'A blue gradient sky' },
              { value: 'black', label: 'Black', hint: 'Plain black' },
            ], { columns: 3 }),
            slider(c, 'render', 'shininess', 'Shininess', 'Plastic-like highlights on every piece'),
            chips(c, 'render', 'colourDepth', 'Colour depth', 'How many colours the old renderer could show', [
              { value: 'thousands', label: 'Thousands', hint: 'Thousands of colours with a fine dither' },
              { value: '256', label: '256 colours', hint: '256 colours with visible stippling' },
            ], { columns: 2 }),
          ],
          more: [],
        };
      }
      const backdrop: CapControl[] = [];
      if (c.render.backdrop === 'colour') backdrop.push({ kind: 'colour', id: 'render.backdropColour', label: 'Backdrop colour', hint: 'The colour of the backdrop', value: c.render.backdropColour, patch: (v) => P({ render: { backdropColour: v } }) });
      return {
        primary: [
          select(c, 'render', 'light', 'Light', 'The studio light, or your own lights', [
            { value: 'softbox', label: 'Softbox', hint: 'One large soft light from the side' },
            { value: 'three-point', label: 'Three-point', hint: 'A key, a fill and a rim light' },
            { value: 'overhead', label: 'Overhead', hint: 'Soft light from straight above' },
            { value: 'mine', label: 'My lights', hint: 'Your lights from the Lights section' },
          ]),
          select(c, 'render', 'backdrop', 'Backdrop', 'What is behind and under the card', [
            { value: 'cove', label: 'Studio cove', hint: 'A seamless light-grey studio backdrop' },
            { value: 'colour', label: 'Colour', hint: 'A seamless backdrop in a colour you pick' },
            { value: 'table', label: 'Table', hint: 'Your table from below' },
          ]),
          slider(c, 'render', 'cleanliness', 'Cleanliness', 'From real paper to computer-clean surfaces', { ends: ['Real paper', 'Computer-clean'] }),
        ],
        more: [
          depthOfField(c, 'render', 'How much is in focus. To the left, raised pieces go soft'),
          chips(c, 'render', 'focus', 'Focus', 'Where the virtual lens is focused', [
            { value: 'front', label: 'Front', hint: 'On the nearest pieces' },
            { value: 'card', label: 'Whole card', hint: 'On the card itself' },
          ], { columns: 2 }),
          ...backdrop,
        ],
      };
    }
    case 'antique': {
      const more: CapControl[] = [vignette(c, 'antique')];
      if (c.antique.process === 'tintype') more.push(colourSensitivity(c));
      return {
        primary: [
          slider(c, 'antique', 'toning', 'Toning', c.antique.process === 'cyanotype' ? 'Classic blue, tea-toned or tannin-toned' : 'How strong the colour of the print is'),
          slider(c, 'antique', 'age', 'Age', 'Fading, yellowing and lost contrast'),
          slider(c, 'antique', 'marks', 'Marks', 'Spots, creases and scratches'),
          toggle(c, 'antique', 'border', 'Border', 'A white deckle border (a brass mat for the tintype)', { feature: 'antique.border' }),
        ],
        more,
      };
    }
    default:
      return { primary: [], more: [] };
  }
}

// ------------------------------------------------------------------------------------------ shipped filter

function shippedCtl(ctl: CapControl, shipped: ReadonlySet<CaptureFeature>): CapControl | null {
  if (ctl.feature && !shipped.has(ctl.feature)) return null;
  if (ctl.kind === 'chips' || ctl.kind === 'select') {
    const options = ctl.options.filter((o) => !o.feature || shipped.has(o.feature));
    if (options.length < 2) return null; // a single choice is no choice
    if (ctl.kind === 'chips') {
      const cols = Math.max(ctl.columns, ctl.maxRows ? Math.ceil(options.length / ctl.maxRows) : 0);
      return { ...ctl, options, columns: Math.min(cols, options.length) };
    }
    return { ...ctl, options };
  }
  return ctl;
}
const shippedAll = (list: CapControl[], shipped: ReadonlySet<CaptureFeature>) => list.map((x) => shippedCtl(x, shipped)).filter((x): x is CapControl => x !== null);

// ------------------------------------------------------------------------------------------ the section

export interface CameraNote {
  kind: 'lighting' | 'wb' | 'unshipped';
  text: string;
  /** "Use my lights" (Digital render, 90s art) / "change in Mood" (white balance). */
  action?: { label: string; hint: string; patch?: CapturePatch; scrollToMood?: boolean };
}

export interface CameraLayout {
  /** The stored capture (resolveCapture). Edits are patches onto it. */
  stored: CaptureSettings;
  /** What the renderer draws (renderableCapture against the shipped set); controls are built from it. */
  view: CaptureSettings;
  /** The stored mode is shipped (else only the summary, the note and the table show). */
  modeShipped: boolean;
  /** Name of the mode and its type for the collapsed gallery ("Film", "Colour"). */
  modeName: string;
  typeName: string | null;
  typeRow: ChipsCtl | null;
  framingRow: ChipsCtl | null;
  primary: CapControl[];
  more: CapControl[];
  /** Small lines on the collapsed gallery card: the lighting note, the white-balance hint, an unshipped note. */
  notes: CameraNote[];
  /** Table toggle + "Lying on" (one row), shown in the main rows or under More (90s art). */
  table: { show: boolean; on: boolean; inMore: boolean };
  /** A photographer can be in the picture (camera-like modes; its toggle is in the Room section, UI-M1). */
  photographer: boolean;
  seeded: boolean;
}

const WB_NAME: Record<WhiteBalanceChoice, string> = { mood: 'Keep my mood', device: 'Like the real device', manual: 'Set by hand' };

/**
 * The Camera section for a capture, as rows. `wb` is whiteBalanceChoice(capture, rig) (the Mood's control).
 * Budget [RV14]: ≤ 4 primary controls; with the gallery collapsed and More closed ≤ 8 rows (visibleRows).
 * `drawn`: the control ids the renderer can draw when that is narrower than the shipped features (today's finish
 * pass before the capture stage lands: captureCaps.LEGACY_CONTROLS; 'seed' = New variation); null = all of them.
 */
export function cameraLayout(stored: CaptureSettings, finish: Finish, shipped: ReadonlySet<CaptureFeature>, wb: WhiteBalanceChoice, drawn: ReadonlySet<string> | null = null): CameraLayout {
  const view = renderableCapture(stored, shipped);
  const modeShipped = view.mode === stored.mode;
  const notes: CameraNote[] = [];
  const type0 = typeRowFor(view);
  const typeName = type0?.options.find((o) => o.value === type0.value)?.label ?? null;
  if (!modeShipped) {
    notes.push({ kind: 'unshipped', text: `${MODE_META[stored.mode].name} is not available in this version yet: the picture is shown as ${MODE_META[view.mode].name}. Pick a look to change it.` });
  } else {
    const storedType = typeRowFor(stored);
    const missing = captureFeatures(stored).filter((x) => !shipped.has(x));
    if (missing.length) {
      const was = storedType?.options.find((o) => o.value === storedType.value)?.label;
      notes.push({ kind: 'unshipped', text: was && was !== typeName ? `${was} is not available in this version yet: shown as ${typeName}.` : 'Part of this look is not available in this version yet: shown without it.' });
    }
  }
  const L = captureLighting(view);
  if (modeShipped && L.note) {
    const mine = view.mode === 'render' ? P({ render: { light: 'mine' } }) : view.mode === 'retro' ? P({ retro: { light: 'mine' } }) : undefined;
    notes.push({ kind: 'lighting', text: L.note, action: mine && !(view.mode === 'render' && view.render.variant === 'early3d') ? { label: 'Use my lights', hint: 'Light the card with your own lights from the Lights section', patch: mine } : undefined });
  }
  if (wb !== 'mood') notes.push({ kind: 'wb', text: `White balance: ${WB_NAME[wb]}`, action: { label: 'change in Mood', hint: 'The white balance is set in the Mood section', scrollToMood: true } });

  const ctl = modeShipped ? controlsFor(view) : { primary: [], more: [] };
  const typeRow = modeShipped && type0 ? (shippedCtl(type0, shipped) as ChipsCtl | null) : null;
  const fr = modeShipped ? framingRowFor(view) : null;
  const framingRow = fr ? (shippedCtl(fr, shipped) as ChipsCtl | null) : null;
  const tableOn = captureShowsTable(finish);
  // the scanner draws its bed, not the table: the toggle only stays while a LEGACY table is on, to switch it off
  // [RV2]; Digital render shows it only for the Table backdrop; 90s art keeps it under More (its rows are full)
  const tableShow = !modeShipped || (view.mode === 'scanner' ? tableOn : view.mode === 'render' ? view.render.backdrop === 'table' : true);
  const isDrawn = (c: CapControl) => !drawn || drawn.has(c.id);
  return {
    stored,
    view,
    modeShipped,
    modeName: MODE_META[stored.mode].name,
    typeName: modeShipped ? typeName : null,
    typeRow,
    framingRow,
    primary: shippedAll(ctl.primary, shipped).filter(isDrawn),
    more: shippedAll(ctl.more, shipped).filter(isDrawn),
    notes,
    table: { show: tableShow, on: tableOn, inMore: modeShipped && view.mode === 'retro' },
    photographer: modeShipped && (view.mode === 'camera' || view.mode === 'phone' || view.mode === 'film'),
    seeded: modeShipped && MODE_META[view.mode].seeded && hasSeededStrength(view) && (!drawn || drawn.has('seed')),
  };
}

/** (UI-L9) "New variation" only changes something when a seeded strength of the mode is above 0. */
export function hasSeededStrength(c: CaptureSettings): boolean {
  switch (c.mode) {
    case 'clean': return c.clean.grain > 0;
    case 'camera': return c.camera.noise > 0;
    case 'film': return c.film.grain > 0 || c.film.lightLeak > 0;
    case 'scanner': return c.scanner.kind === 'photocopy' || c.scanner.noise > 0 || c.scanner.dust > 0;
    default: return true;
  }
}

/** Rows a control takes: a chip row wraps at `columns`. */
export function controlRows(c: CapControl): number {
  return c.kind === 'chips' ? Math.ceil(c.options.length / Math.max(1, c.columns)) : 1;
}

/**
 * Rows visible with the gallery collapsed and More closed [RV14]: the gallery card (with its note lines), the type
 * and framing chip rows, the primary controls (the stamp row is one) and the Table row. The "More..." button is not
 * a row (it is the disclosure).
 */
export function visibleRows(L: CameraLayout): number {
  let n = 1;
  if (L.typeRow) n += controlRows(L.typeRow);
  if (L.framingRow) n += controlRows(L.framingRow);
  for (const c of L.primary) n += controlRows(c);
  if (L.table.show && !L.table.inMore) n += 1;
  return n;
}

/** Undo label of a control edit: "Film: Grain", "Digital camera: 2000s digicam", "Film: Flash on". */
export function undoLabel(L: CameraLayout, c: CapControl, value?: unknown): string {
  const mode = MODE_META[L.view.mode].name;
  if (c.kind === 'chips' && (c === L.typeRow || c.id === L.typeRow?.id)) return `${mode}: ${c.options.find((o) => o.value === value)?.label ?? String(value)}`;
  if (c.kind === 'toggle') return `${mode}: ${c.undo ?? c.label} ${value ? 'on' : 'off'}`;
  return `${mode}: ${c.undo ?? c.label}`;
}

/** Coalesce key of a control (a slider drag, typing a date: one undo step). */
export const coalesceKey = (c: CapControl): string => `scene:capture:${c.id}`;

/** Every user-visible string of a layout (labels, tooltips, chip names, notes): the brand-name check reads it. */
export function layoutStrings(L: CameraLayout): string[] {
  const out: string[] = [L.modeName, ...(L.typeName ? [L.typeName] : [])];
  const ctl = (c: CapControl) => {
    out.push(c.label, c.hint);
    if (c.kind === 'chips' || c.kind === 'select') for (const o of c.options) out.push(o.label, o.hint);
    if (c.kind === 'slider' && c.ends) out.push(...c.ends);
  };
  for (const c of [L.typeRow, L.framingRow, ...L.primary, ...L.more]) if (c) ctl(c);
  for (const n of L.notes) out.push(n.text, ...(n.action ? [n.action.label, n.action.hint] : []));
  return out;
}
