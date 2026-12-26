/**
 * Capture geometry (CAPTURE CONTRACT PART 3): framing, the scene / frame / image rects, the surround (table,
 * scanner lid, backdrop, black), the stamp and OSD placement, the export size and the native raster grids of the
 * raster modes. Pure: no DOM, no GL. Canvas coordinates are unchanged: the card stays at [0, 0, W, H].
 * OWNER: lead.
 */
import type { CaptureFraming, CaptureProjectView, CaptureSettings, CompactMp, Finish, InstantFormat, Rect, RenderBackdrop, RGB3 } from './types';
import { RETRO_LONG_PX, instantFormatFor, resolveCapture } from './capture';

/** What fills the scene rect around the card. */
export type CaptureSurround = 'table' | 'scanner-lid' | 'scanner-void' | 'backdrop' | 'black' | 'none' | 'cut';

export function framingOf(c: CaptureSettings): CaptureFraming {
  if (c.mode === 'vhs') return c.vhs.framing;
  if (c.mode === 'crt') return c.crt.framing;
  if (c.mode === 'retro') return c.retro.framing;
  return 'card';
}
export function setFraming(c: CaptureSettings, fr: CaptureFraming): CaptureSettings {
  if (c.mode === 'vhs') return { ...c, vhs: { ...c.vhs, framing: fr } };
  if (c.mode === 'crt') return { ...c, crt: { ...c.crt, framing: fr } };
  if (c.mode === 'retro') return { ...c, retro: { ...c.retro, framing: fr } };
  return c;
}

/**
 * [R11] The only reader of finish.showSurface for rendering.
 * [RV2] Scanner without the bed keeps finish.showSurface: today's renderRect shows the table in Scan mode too, so
 * an old scan file with the table on must reopen with the table (the UI shows the Table toggle for the scanner
 * only while it is on, so it can be switched off).
 */
export function captureSurround(f: Finish, c: CaptureSettings): CaptureSurround {
  if (c.mode === 'scanner') return c.scanner.showBed ? (c.scanner.lid === 'closed' ? 'scanner-lid' : 'scanner-void') : f.showSurface ? 'table' : 'none';
  if (c.mode === 'render' && c.render.backdrop !== 'table') return 'backdrop';
  return f.showSurface ? 'table' : 'none';
}

/**
 * [A0] Whether the table is drawn around the card (Renderer renderRect / table pass, the Camera section's
 * "Show the table" toggle) until the renderer reads captureLayout() (step A3). For every phase-A capture it is
 * exactly finish.showSurface.
 */
export function captureShowsTable(f: Finish): boolean {
  return captureSurround(f, resolveCapture(f)) === 'table';
}

/**
 * The stored "Show the table" switch itself, whatever the capture draws right now. For code that sets the switch on a
 * copy of the card (export/choices.ts): a studio picture shows no table while the switch is on, and would show it as
 * soon as the capture changes to a clean one.
 */
export function tableSwitch(f: Finish): boolean {
  return f.showSurface;
}

/** Backdrop the table plane shows instead of a table texture (render-table flat-albedo path). */
export function captureBackdrop(c: CaptureSettings): null | { kind: Exclude<RenderBackdrop, 'table'>; colour: string } {
  if (c.mode !== 'render' || c.render.backdrop === 'table') return null;
  return { kind: c.render.backdrop, colour: c.render.backdropColour };
}

export interface CaptureLayout {
  framing: 'card' | 'frame' | 'instant' | 'deckle';
  /** Canvas px rect the scene is rendered into: card + table margin, 4:3 frame, or instant window. */
  sceneRect: Rect;
  /** Canvas px rect of the delivered picture. Export size = size(frameRect) * k. Equals sceneRect unless bordered. */
  frameRect: Rect;
  /** The picture area inside frameRect (== sceneRect). */
  imageRect: Rect;
  surround: CaptureSurround;
  /** Paper border painted between imageRect and frameRect (sRGB 0..1). Instant #F6F5F3 (ref 21 instant-film). */
  border: null | { kind: 'instant' | 'deckle'; colour: RGB3 };
  /** How present() shows it on the desk: 'card' as today, 'print' = a photo print with a shadow, 'screen' = flat. */
  presentAs: 'card' | 'print' | 'screen';
}

/** Today's renderRect margin (Renderer.ts renderRect): 9 % of the short side. */
export const TABLE_MARGIN = 0.09;
/** Whole-frame breathing room around the card (fraction of the card's limiting side). */
export const FRAME_MARGIN = 0.06;

/** Instant print geometry, mm: image window and borders (nominal; real windows measure 2-3 % smaller). */
export const INSTANT_FORMATS: Record<Exclude<InstantFormat, 'auto'>, { winW: number; winH: number; side: number; top: number; bottom: number }> = {
  square: { winW: 79, winH: 79, side: 4.5, top: 7, bottom: 21 },
  tall: { winW: 46, winH: 62, side: 4, top: 7, bottom: 17 },
  wide: { winW: 99, winH: 62, side: 4.5, top: 7, bottom: 17 },
};
export const INSTANT_BORDER: RGB3 = [0xf6 / 255, 0xf5 / 255, 0xf3 / 255];

/** Smallest rect of aspect a (w/h), centred on r, containing r grown by margin * max side. Integer px. */
export function fitAspect(r: Rect, a: number, margin: number): Rect {
  const cx = (r[0] + r[2]) / 2;
  const cy = (r[1] + r[3]) / 2;
  const g = margin * Math.max(r[2] - r[0], r[3] - r[1]);
  let w = r[2] - r[0] + 2 * g;
  let h = r[3] - r[1] + 2 * g;
  if (w / h > a) h = w / a;
  else w = h * a;
  const x0 = Math.floor(cx - w / 2);
  const y0 = Math.floor(cy - h / 2);
  return [x0, y0, x0 + Math.ceil(w), y0 + Math.ceil(h)];
}

/** Frame aspect of a 'frame' framing: 4:3 except the 4-shade handheld (10:9). */
export function frameAspect(c: CaptureSettings): number {
  return c.mode === 'retro' && c.retro.variant === 'pixel' && c.retro.palette === 'shades4' ? 10 / 9 : 4 / 3;
}

/**
 * A Finish as the export renders it. `exportAspect` (width / height) pads the table around the card to that shape, so a
 * picture for a post keeps the whole card. Only ever set on the throw-away copy of export/choices.ts, never stored.
 */
export type ExportFinish = Finish & { exportAspect?: number };

/**
 * What is around a card that does not fill its rectangle. Where a plain card has nothing around it, there is nothing here either:
 * 'cut', the picture is see-through there and lies on the desk as it was cut. A scan has the lid of the scanner behind it, and a look
 * that needs a full picture (a television, a small old camera) has the dark.
 */
function aroundShape(s: CaptureSurround, c: CaptureSettings): CaptureSurround {
  if (s === 'backdrop') return 'black';
  if (s !== 'none') return s;
  if (c.mode === 'scanner') return 'scanner-lid';
  const full = c.mode === 'vhs' || c.mode === 'crt' || c.mode === 'retro' || c.mode === 'render' || c.mode === 'antique' || (c.mode === 'camera' && c.camera.body === 'compact');
  return full ? 'black' : 'cut';
}

/**
 * [L2][L4] THE geometry function. renderRect(), present(), the export size (ExportDialog), the editor overlay
 * extent and the tiler all read it. Canvas coordinates are unchanged: the card stays at [0,0,W,H].
 */
export function captureLayout(cv: CaptureProjectView['canvas'], f: Finish, c: CaptureSettings, beyond?: { px: number; edge?: boolean }): CaptureLayout {
  const W = cv.widthPx;
  const H = cv.heightPx;
  // (`beyond`, model/cardShapes.ts beyondCard: the card has a shape, or pieces stick out of it this far)
  // (nothing but a torn or fancy edge: where a look needs a full picture the card stays its rectangle, rather than a ragged dark rim)
  const s = captureSurround(f, c), around = beyond ? aroundShape(s, c) : s;
  const surround = beyond?.edge && (s !== 'none' || around === 'black') ? s : around;
  const over = beyond?.edge && surround === 'none' ? 0 : (beyond?.px ?? 0);
  const card: Rect = [-over, -over, W + over, H + over];
  if (framingOf(c) === 'frame') {
    const r = fitAspect(card, frameAspect(c), FRAME_MARGIN);
    return { framing: 'frame', sceneRect: r, frameRect: r, imageRect: r, surround: surround === 'none' || surround === 'cut' ? 'black' : surround, border: null, presentAs: 'screen' };
  }
  if (c.mode === 'film' && c.film.stock === 'instant') {
    const fmt = INSTANT_FORMATS[instantFormatFor(c.film.instant, W, H)];
    const win = fitAspect(card, fmt.winW / fmt.winH, FRAME_MARGIN);
    const s = (win[2] - win[0]) / fmt.winW; // px per mm of the print
    const frame: Rect = [
      win[0] - Math.round(fmt.side * s), win[1] - Math.round(fmt.top * s),
      win[2] + Math.round(fmt.side * s), win[3] + Math.round(fmt.bottom * s),
    ];
    return {
      framing: 'instant', sceneRect: win, frameRect: frame, imageRect: win,
      surround: surround === 'none' || surround === 'cut' ? 'black' : surround, border: { kind: 'instant', colour: INSTANT_BORDER }, presentAs: 'print',
    };
  }
  const m = surround === 'none' || surround === 'cut' ? over : Math.max(over, Math.round(Math.min(W, H) * TABLE_MARGIN));
  let scene: Rect = [-m, -m, W + m, H + m];
  const aspect = (f as ExportFinish).exportAspect;
  if (aspect && surround !== 'none') scene = fitAspect(scene, aspect, 0);
  if (c.mode === 'antique' && c.antique.border) {
    const b = Math.round(0.05 * Math.max(W, H));
    return {
      framing: 'deckle', sceneRect: scene, frameRect: [scene[0] - b, scene[1] - b, scene[2] + b, scene[3] + b], imageRect: scene,
      surround, border: { kind: 'deckle', colour: [0xf4 / 255, 0xf0 / 255, 0xe6 / 255] }, presentAs: 'print',
    };
  }
  return { framing: 'card', sceneRect: scene, frameRect: scene, imageRect: scene, surround, border: null, presentAs: 'card' };
}

/**
 * [R4] Where OSD text may go (VHS date / PLAY, CRT on-screen text): the 10 % inset title-safe area of the virtual
 * 4:3 frame around the scene, INTERSECTED with the visible picture, so a card-shaped export never crops the date.
 */
export function osdRect(layout: CaptureLayout): Rect {
  const f = fitAspect(layout.sceneRect, 4 / 3, 0);
  const ix = 0.1 * (f[2] - f[0]);
  const iy = 0.1 * (f[3] - f[1]);
  const p = layout.imageRect;
  const m = 0.05 * Math.min(p[2] - p[0], p[3] - p[1]); // never closer than 5 % of the short side to the picture edge
  const im: Rect = [p[0] + m, p[1] + m, p[2] - m, p[3] - m];
  return [Math.max(f[0] + ix, im[0]), Math.max(f[1] + iy, im[1]), Math.min(f[2] - ix, im[2]), Math.min(f[3] - iy, im[3])].map(Math.round) as Rect;
}

/** Nominal VHS OSD glyph height (canvas px): 1/15 of the virtual 4:3 frame height. */
export function osdNominalHeight(layout: CaptureLayout): number {
  const f = fitAspect(layout.sceneRect, 4 / 3, 0);
  return (f[3] - f[1]) / 15;
}

/**
 * [RV7] Glyph height (canvas px) for stamp text inside `rect`: the nominal height, reduced when the longest line
 * would not fit the rect's width (or the lines its height). Without this a narrow custom card (e.g. 600 x 2100)
 * crops "DEC 24 1994" although osdRect is inside the picture. `advance` = glyph advance / glyph height.
 */
export function stampTextHeight(rect: Rect, lines: readonly string[], nominalPx: number, advance = 0.72): number {
  const maxChars = Math.max(1, ...lines.map((l) => l.length));
  const fitW = (0.95 * (rect[2] - rect[0])) / (maxChars * advance);
  const fitH = (rect[3] - rect[1]) / (Math.max(1, lines.length) * 1.25);
  return Math.max(0, Math.min(nominalPx, fitW, fitH));
}

/**
 * Film date stamp anchor, inset 4 % of the short side. Landscape: the bottom-right corner of the text box (reading left
 * to right). Portrait (R8): a camera date back turned a quarter counter-clockwise, so its bottom-right stamp lands at
 * the picture's TOP-right reading upward: the anchor is then the top-right corner of the rotated text box (its end).
 */
export function filmStampPlacement(layout: CaptureLayout): { x: number; y: number; heightPx: number; rotate90: boolean } {
  const im = layout.imageRect;
  const w = im[2] - im[0];
  const h = im[3] - im[1];
  const s = Math.min(w, h);
  const rotate90 = h > w;
  return { x: im[2] - 0.04 * s, y: rotate90 ? im[1] + 0.04 * s : im[3] - 0.04 * s, heightPx: 0.022 * s, rotate90 };
}

/** Export pixel size for scale k (1 or 2). ExportDialog shows THIS, not widthPx * k. */
export function outputSize(layout: CaptureLayout, k: number): { w: number; h: number } {
  return { w: Math.round((layout.frameRect[2] - layout.frameRect[0]) * k), h: Math.round((layout.frameRect[3] - layout.frameRect[1]) * k) };
}

/**
 * Native raster modes: a fixed pixel grid in CANVAS space, independent of zoom, dpr and export tiles, so the
 * viewport equals the export by construction and the export needs no apron (final passes read whole textures).
 */
export interface RasterSpec {
  kind: 'video' | 'digicam' | 'retro' | 'early3d';
  /** Canvas px rect the grid covers (== layout.sceneRect). */
  rect: Rect;
  nativeW: number;
  nativeH: number;
  /** Canvas px per native px; pixelH / pixelW = pixel aspect (1.2 for the classic tall pixel). */
  pixelW: number;
  pixelH: number;
  /** Scene render resolution = native * supersample (settled frames and export; 1 while interacting). */
  supersample: 1 | 2;
  downsample: 'area' | 'medoid' | 'point';
  upsample: 'nearest' | 'smooth' | 'video';
}

export const MAX_RASTER = 4096;
/** Cap on the native-scene render (pixels): 2x supersampling only while the scene render stays <= 4.5 MP (VRAM gate G6). */
export const MAX_RASTER_SCENE_PX = 4.5e6;
const COMPACT_SENSOR: Record<CompactMp, [number, number]> = { 0.3: [640, 480], 1: [1152, 864], 2: [1600, 1200], 5: [2592, 1944] };

function grid(kind: RasterSpec['kind'], rect: Rect, pitchW: number, par: number, ss: 1 | 2, down: RasterSpec['downsample'], up: RasterSpec['upsample']): RasterSpec {
  const w = rect[2] - rect[0];
  const h = rect[3] - rect[1];
  const nativeW = Math.max(8, Math.round(w / pitchW));
  const nativeH = Math.max(8, Math.round(h / (pitchW * par)));
  const fits = Math.max(nativeW, nativeH) * 2 <= MAX_RASTER && nativeW * nativeH * 4 <= MAX_RASTER_SCENE_PX;
  const supersample: 1 | 2 = ss === 2 && fits ? 2 : 1;
  return { kind, rect, nativeW, nativeH, pixelW: w / nativeW, pixelH: h / nativeH, supersample, downsample: down, upsample: up };
}

/**
 * The native raster PASS of a capture (NativeStage), or null. Only the 2000s digicam has one. VHS, CRT and 90s computer
 * art are drawn by the card composite (render/shaders/screenLook.ts) over a full-resolution scene, which quantises to
 * nativeGrid() itself; early 3D is not shipped.
 */
export function captureRaster(layout: CaptureLayout, c: CaptureSettings): RasterSpec | null {
  const g = nativeGrid(layout, c);
  return g && g.kind === 'digicam' ? g : null;
}

/** The native pixel grid of a capture, or null for optical modes. */
export function nativeGrid(layout: CaptureLayout, c: CaptureSettings): RasterSpec | null {
  const r = layout.sceneRect;
  const w = r[2] - r[0];
  const h = r[3] - r[1];
  const frame43 = fitAspect(r, 4 / 3, 0);
  if (c.mode === 'vhs' || c.mode === 'crt') {
    // [R9] lines per 4:3 frame height: NTSC 480 / PAL 576 (CRT 'monitor' 600); square native pixels
    const sys = c.vhs.system;
    const lines = c.mode === 'crt' && c.crt.screen === 'monitor' ? 600 : sys === 'pal' ? 576 : 480;
    return grid('video', r, (frame43[3] - frame43[1]) / lines, 1, 2, 'area', 'video');
  }
  if (c.mode === 'camera' && c.camera.body === 'compact') {
    const [sw] = COMPACT_SENSOR[c.camera.megapixels];
    return grid('digicam', r, (frame43[2] - frame43[0]) / sw, 1, 2, 'area', 'smooth');
  }
  if (c.mode === 'retro') {
    const t = c.retro.resolution === 'low' ? 0 : c.retro.resolution === 'medium' ? 1 : 2;
    const longPx = RETRO_LONG_PX[c.retro.variant][t];
    const par = c.retro.pixelShape === 'tall' && t === 0 && c.retro.variant !== 'onebit' && c.retro.variant !== 'pixel' ? 1.2 : 1;
    // long side of the covered rect = longPx pixel WIDTHS: a 4:3 frame at 320 gives 320 x 200 with tall pixels;
    // a 5x7 portrait card at 'low' gives 229 x 267 (pixel width 6.56 canvas px, height 7.87 at 300 dpi)
    return grid('retro', r, Math.max(w, h) / longPx, par, 2, c.retro.variant === 'pixel' ? 'medoid' : 'area', 'nearest');
  }
  if (c.mode === 'render' && c.render.variant === 'early3d') {
    return grid('early3d', r, Math.max(w, h) / 640, 1, 1, 'point', 'nearest');
  }
  return null;
}
