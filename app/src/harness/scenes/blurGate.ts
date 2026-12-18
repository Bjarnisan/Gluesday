/**
 * Blur, tone, texture and print gates of the render defaults (render defaults design, sections A and F; the runner
 * that walks the whole gate set is tests/render/blurgate.mjs). OWNER: qa-gates.
 *
 *   harness.html?scene=blur-gate&mode=chart&style=<id>&capture=style|clean|<mode>[:<type>]&skill=<0..1>&scale=1|2
 *
 * mode=chart (default)  THE BLUR CHART (port of the blur audit's page-setup.js): laser-cut black (hi) and grey (lo)
 *                       11 mm markers on white platforms raised to card, +1, +3, +6, +9 and +12 mm. depth=deep
 *                       (default): elevationMm = h / style.depthScale, so the heights are the same in every style (the
 *                       worst case: a user may raise any piece); depth=style: the style's own range (h x depthScale / 3,
 *                       the deep chart stored for depthScale 3). Plus four 10 mm black markers on the card plane whose
 *                       outer edges are 4 mm from the frame corners (lens corner softness), a 10 mm black tone marker at
 *                       the chart centre (black / white plateaus) and a bare 12 mm card patch (texture). The chart is
 *                       exported with the capture under test AND with Clean (vignette 0, grain 0: the reference) at the
 *                       same export scale and on the same chart; results are ratios to Clean.
 * mode=print            THE PRINT CHART (port of printchart.mjs): a sharp black square printed on image pieces of every
 *                       print mode / paper, glued flat on a white card, Clean capture: the printed edge vs the unprinted
 *                       picture (printMode none). skill=<s> writes project.maker = { master: s } (the maker mixer's
 *                       Materials channel follows the master: the future material-quality model is gated with it).
 * mode=demo             THE DEMO CARD (ui/panels/demo.ts, fixed ids) of the style: whole-image edge acutance vs Clean.
 *
 * capture   style            the style's new-card capture: styleCaptureFor(style, skill) (model/captureStyles.ts);
 *                            without skill: the style's own skill (defaultsSkill)
 *           clean            Clean, vignette 0, grain 0 (the reference itself)
 *           <mode>           the generic block a mode pick falls back to: captureDefaults(skill) (model/defaultsSkill.ts)
 *                            with that mode (camera = Modern camera, film = Colour film, scanner = Colour scan)
 *           <mode>:<type>    the same + the chip the user picks: camera:compact, film:tungsten|bw|highspeed|disposable|
 *                            instant|toy, scanner:photocopy, render:<variant>, retro:<variant>, antique:<process>
 *           Before the skill seam exists (model/defaultsSkill.ts absent) style / generic captures fall back to
 *           STYLE_CAPTURE / DEFAULT_CAPTURE and the result says the skill was ignored.
 * style     the chart's project style (lighting, paper texture; the card itself is plain #f0f0f0 cardstock): the style
 *           under test for capture=style, the deep chart's 'diorama' for generic captures, STYLES[0] otherwise.
 * scale     export scale (1 = 300 dpi, 2 = the Export dialog's "2" chip).
 * png       sheet = 1:1 crops of the six slots and four corners (result.png, base64); full = the whole export.
 * set       block.field:value,... field overrides on top of the capture (diagnostics, the A.11 tuning checks).
 *
 * Measures (in the page, on the exported pixels; blur audit measure.mjs):
 *   edge     10-90 % rise of the edge spread function, averaged along the middle 60 % of each marker side (grain
 *            averages out, blur stays), normalised by its own plateaus (tone does not count): hi and lo markers per
 *            depth slot, the corner markers and the tone marker. Ratio to Clean's at the same marker.
 *   tone     black plateau (tone marker), white plateau (card ring round it), Michelson contrast, corner card luma / centre
 *            card luma, fraction of frame pixels with a channel at 0 or 255.
 *   texture  bare card patch: standard deviation of luma minus its 1.5 mm box mean (paper texture, noise and grain;
 *            shading and vignette do not count), divided by the patch mean. Ratio to Clean's.
 *   acutance whole-image sharpness on Clean's strongest 4 % of edges (signed steps at 1 px vs K px along Clean's gradient).
 * Limits (design A.1-A.5, A.7, C.6): LIMITS below; `verdict` applies them. The runner decides which gate a run belongs to.
 *
 * window.__blurGate (set on load): run(opts), chartWithCapture(opts), measureView(...), info(), LIMITS.
 * window.__blurGateResult: the result of the URL's run.
 */
import type { SceneFn } from '../main';
import { engine } from '../../engine/Engine';
import { createImageLayer, createProject, createShapeLayer } from '../../model/factory';
import { STYLES, getStyle } from '../../model/styles';
import * as CS from '../../model/captureStyles';
import {
  ANTIQUE_PRESETS,
  CAMERA_BODY_PRESETS,
  DEFAULT_CAPTURE,
  FILM_STOCK_PRESETS,
  RENDER_VARIANT_PRESETS,
  RETRO_VARIANT_PRESETS,
  normalizeCapture,
  withCapture,
} from '../../model/capture';
import { SKILL_LADDER } from '../../model/skill';
import { exportSize, layoutOf, renderedCapture } from '../../render/capture/caps';
import { putAsset } from '../../assets/assetStore';
import type {
  AntiqueProcess,
  CameraBody,
  CaptureSettings,
  FilmStock,
  LookOverrides,
  PaperTypeId,
  PrintModeId,
  Project,
  RenderVariant,
  RetroVariant,
} from '../../model/types';

type Rect = [number, number, number, number];
export interface Img {
  w: number;
  h: number;
  data: Uint8Array | Uint8ClampedArray;
}
export interface Luma {
  w: number;
  h: number;
  L: Float32Array;
}

/** The gate limits (design A.1-A.5, A.7, C.6). */
export const LIMITS = {
  /** export edge width, x Clean's, at every slot and corner (A.1) */
  edge: 1.3,
  /** exempt lo-fi chips (compact digicam, photocopy), export scale 1 (A.7) */
  edgeExempt: 1.9, // was 1.6 (design A.7); raised 18 Dec: Clean got sharper when cut skills moved to research values, the compact chip's own edge (3.3-3.7 px) is unchanged
  /** viewport at fit: Clean + this many screen px (A.2) */
  viewFitPx: 0.5,
  /** viewport at 100 %, x Clean's (A.3) */
  view100: 1.3,
  /** acutance ratio vs Clean (A.4) */
  acutance: 0.95,
  /** bare-card texture vs Clean (A.5 texture) */
  texture: 0.8,
  /** black marker plateau: Clean + levels (A.5) */
  blackLift: 12,
  /** instant film black level: recorded against this (A.7) */
  blackLiftInstant: 24,
  /** white card plateau within +- this fraction of Clean's */
  white: 0.08,
  /** Michelson contrast x Clean's */
  michelson: 0.9,
  /** corner card luma / centre card luma */
  vignette: 0.75,
  /** clipped pixels: Clean's fraction + this fraction of the frame */
  clip: 0.005,
  /** print path: printed edge x unprinted, Weekend crafter and above (C.6, G23) */
  print: 1.1,
  /** print path at every skill (C.6) */
  printAny: 1.3,
} as const;

// ============================================================================================ measuring (measure.mjs)

export function lumaOf(img: Img): Luma {
  const n = img.w * img.h;
  const L = new Float32Array(n);
  const d = img.data;
  for (let i = 0, o = 0; i < n; i++, o += 4) L[i] = 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];
  return { w: img.w, h: img.h, L };
}

const at = (Y: Luma, x: number, y: number): number =>
  Y.L[Math.min(Y.h - 1, Math.max(0, y)) * Y.w + Math.min(Y.w - 1, Math.max(0, x))];

/** ESF across one side of a rect (image px). Index i = 0..2*half, offset i - half along the INWARD normal. */
export function esf(Y: Luma, rect: Rect, side: 'l' | 'r' | 't' | 'b', half: number): Float64Array {
  const [x0, y0, x1, y1] = rect;
  const prof = new Float64Array(2 * half + 1);
  let n = 0;
  if (side === 'l' || side === 'r') {
    const ya = Math.round(y0 + 0.2 * (y1 - y0));
    const yb = Math.round(y1 - 0.2 * (y1 - y0));
    const xe = side === 'l' ? Math.round(x0) : Math.round(x1) - 1;
    const s = side === 'l' ? 1 : -1;
    for (let y = ya; y <= yb; y++, n++) for (let i = 0; i < prof.length; i++) prof[i] += at(Y, xe + s * (i - half), y);
  } else {
    const xa = Math.round(x0 + 0.2 * (x1 - x0));
    const xb = Math.round(x1 - 0.2 * (x1 - x0));
    const ye = side === 't' ? Math.round(y0) : Math.round(y1) - 1;
    const s = side === 't' ? 1 : -1;
    for (let x = xa; x <= xb; x++, n++) for (let i = 0; i < prof.length; i++) prof[i] += at(Y, x, ye + s * (i - half));
  }
  for (let i = 0; i < prof.length; i++) prof[i] /= Math.max(1, n);
  return prof;
}

export interface EdgeStats {
  A: number;
  B: number;
  w1090: number | null;
  peak: number;
  c50: number;
}

/** 10-90 width of a profile (outside at 0, inside at the end); plat = plateau length (samples). */
export function edgeStats(prof: Float64Array, plat: number): EdgeStats | null {
  const N = prof.length;
  const half = (N - 1) / 2;
  let A = 0;
  let B = 0;
  for (let i = 0; i < plat; i++) A += prof[i];
  for (let i = N - plat; i < N; i++) B += prof[i];
  A /= plat;
  B /= plat;
  const step = B - A;
  if (Math.abs(step) < 1e-6) return null;
  const q = Array.from(prof, (v) => (v - A) / step);
  let c50: number | null = null;
  let best = Infinity;
  for (let i = 0; i < N - 1; i++) {
    if ((q[i] - 0.5) * (q[i + 1] - 0.5) <= 0 && q[i] !== q[i + 1]) {
      const x = i + (0.5 - q[i]) / (q[i + 1] - q[i]);
      if (Math.abs(x - half) < best) {
        best = Math.abs(x - half);
        c50 = x;
      }
    }
  }
  if (c50 === null) return null;
  const c = c50;
  const cross = (target: number, dir: number): number | null => {
    for (let i = dir < 0 ? Math.ceil(c) : Math.floor(c); i + dir >= 0 && i + dir < N; i += dir) {
      const a = q[i];
      const b = q[i + dir];
      if ((a - target) * (b - target) <= 0 && a !== b) return i + dir * ((a - target) / (a - b));
    }
    return null;
  };
  const x10 = cross(0.1, -1);
  const x90 = cross(0.9, 1);
  let peak = 0;
  for (let i = 1; i < N - 1; i++) if (Math.abs(i - c) <= 6) peak = Math.max(peak, (q[i + 1] - q[i - 1]) / 2);
  return { A, B, w1090: x10 !== null && x90 !== null ? x90 - x10 : null, peak, c50: c - half };
}

export interface MarkerStats {
  w1090: number | null;
  wMin: number | null;
  wMax: number | null;
  peak: number | null;
  dark: number | null;
  light: number | null;
}

/** All four sides of a marker: mean 10-90 width over the sides that measured, plateaus. */
export function markerStats(Y: Luma, rect: Rect, half: number, plat: number): MarkerStats {
  const ok: EdgeStats[] = [];
  for (const s of ['l', 'r', 't', 'b'] as const) {
    const st = edgeStats(esf(Y, rect, s, half), plat);
    if (st && st.w1090 !== null) ok.push(st);
  }
  const mean = (f: (v: EdgeStats) => number): number | null => (ok.length ? ok.reduce((a, v) => a + f(v), 0) / ok.length : null);
  return {
    w1090: mean((v) => v.w1090 as number),
    wMin: ok.length ? Math.min(...ok.map((v) => v.w1090 as number)) : null,
    wMax: ok.length ? Math.max(...ok.map((v) => v.w1090 as number)) : null,
    peak: mean((v) => v.peak),
    dark: mean((v) => Math.min(v.A, v.B)),
    light: mean((v) => Math.max(v.A, v.B)),
  };
}

function bil(Y: Luma, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  return (1 - fy) * ((1 - fx) * at(Y, x0, y0) + fx * at(Y, x0 + 1, y0)) + fy * ((1 - fx) * at(Y, x0, y0 + 1) + fx * at(Y, x0 + 1, y0 + 1));
}

/** Clean's strongest `frac` of edge pixels (Sobel on a 3x3 box): packed [x, y, nx, ny, ...]. */
export function edgeMask(C: Luma, frac = 0.04, border = 24): Float32Array {
  const { w, h, L } = C;
  const S = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      S[i] = (L[i - w - 1] + L[i - w] + L[i - w + 1] + L[i - 1] + L[i] + L[i + 1] + L[i + w - 1] + L[i + w] + L[i + w + 1]) / 9;
    }
  }
  const M = new Float32Array(w * h);
  const b = Math.max(2, border);
  let max = 0;
  let nz = 0;
  for (let y = b; y < h - b; y++) {
    for (let x = b; x < w - b; x++) {
      const i = y * w + x;
      const gx = S[i - w + 1] + 2 * S[i + 1] + S[i + w + 1] - S[i - w - 1] - 2 * S[i - 1] - S[i + w - 1];
      const gy = S[i + w - 1] + 2 * S[i + w] + S[i + w + 1] - S[i - w - 1] - 2 * S[i - w] - S[i - w + 1];
      const m = Math.hypot(gx, gy);
      M[i] = m;
      if (m > 0) nz++;
      if (m > max) max = m;
    }
  }
  if (max <= 0) return new Float32Array(0);
  const BINS = 8192;
  const hist = new Uint32Array(BINS);
  for (let i = 0; i < M.length; i++) if (M[i] > 0) hist[Math.min(BINS - 1, Math.floor((M[i] / max) * BINS))]++;
  const want = Math.max(1, Math.floor(nz * frac));
  let acc = 0;
  let bin = BINS - 1;
  for (; bin > 0; bin--) {
    acc += hist[bin];
    if (acc >= want) break;
  }
  const thr = (bin / BINS) * max;
  const pts: number[] = [];
  for (let y = b; y < h - b; y++) {
    for (let x = b; x < w - b; x++) {
      const i = y * w + x;
      const m = M[i];
      if (m <= 0 || m < thr) continue;
      const gx = S[i - w + 1] + 2 * S[i + 1] + S[i + w + 1] - S[i - w - 1] - 2 * S[i - 1] - S[i + w - 1];
      const gy = S[i + w - 1] + 2 * S[i + w] + S[i + w + 1] - S[i - w - 1] - 2 * S[i - w] - S[i - w + 1];
      pts.push(x, y, gx / m, gy / m);
    }
  }
  return Float32Array.from(pts);
}

export function acutance(Y: Luma, mask: Float32Array, K: number): { s1: number; sK: number; a: number } {
  let s1 = 0;
  let sK = 0;
  for (let i = 0; i < mask.length; i += 4) {
    const x = mask[i];
    const y = mask[i + 1];
    const nx = mask[i + 2];
    const ny = mask[i + 3];
    s1 += bil(Y, x + nx, y + ny) - bil(Y, x - nx, y - ny);
    sK += bil(Y, x + K * nx, y + K * ny) - bil(Y, x - K * nx, y - K * ny);
  }
  return { s1, sK, a: sK !== 0 ? s1 / sK : 0 };
}

function meanIn(Y: Luma, r: Rect, hole: Rect | null = null): number {
  const x0 = Math.max(0, Math.round(r[0]));
  const y0 = Math.max(0, Math.round(r[1]));
  const x1 = Math.min(Y.w, Math.round(r[2]));
  const y1 = Math.min(Y.h, Math.round(r[3]));
  let s = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (hole && x >= hole[0] && x < hole[2] && y >= hole[1] && y < hole[3]) continue;
      s += Y.L[y * Y.w + x];
      n++;
    }
  }
  return n ? s / n : NaN;
}

/** Texture: sd of (luma - its (2 rad + 1)^2 box mean) over the patch, and that sd / the patch mean. */
function textureOf(Y: Luma, r: Rect, rad: number): { sd: number; mean: number; norm: number } {
  const x0 = Math.max(0, Math.round(r[0]) - rad);
  const y0 = Math.max(0, Math.round(r[1]) - rad);
  const x1 = Math.min(Y.w, Math.round(r[2]) + rad + 1);
  const y1 = Math.min(Y.h, Math.round(r[3]) + rad + 1);
  const W = x1 - x0;
  const H = y1 - y0;
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += Y.L[(y0 + y) * Y.w + x0 + x];
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row;
    }
  }
  const box = (ax: number, ay: number, bx: number, by: number): number =>
    I[by * (W + 1) + bx] - I[ay * (W + 1) + bx] - I[by * (W + 1) + ax] + I[ay * (W + 1) + ax];
  let s = 0;
  let s2 = 0;
  let sm = 0;
  let n = 0;
  for (let y = Math.round(r[1]); y < Math.round(r[3]); y++) {
    for (let x = Math.round(r[0]); x < Math.round(r[2]); x++) {
      const lx = x - x0;
      const ly = y - y0;
      const ax = Math.max(0, lx - rad);
      const ay = Math.max(0, ly - rad);
      const bx = Math.min(W, lx + rad + 1);
      const by = Math.min(H, ly + rad + 1);
      const m = box(ax, ay, bx, by) / ((bx - ax) * (by - ay));
      const v = Y.L[y * Y.w + x];
      const d = v - m;
      s += d;
      s2 += d * d;
      sm += v;
      n++;
    }
  }
  if (!n) return { sd: NaN, mean: NaN, norm: NaN };
  const mu = s / n;
  const sd = Math.sqrt(Math.max(0, s2 / n - mu * mu));
  const mean = sm / n;
  return { sd, mean, norm: mean > 0 ? sd / mean : NaN };
}

/** Fraction of pixels with a channel at 0 or 255 (any), and split: a channel at 0 (crushed black), at 255 (blown white). */
function clippedFraction(img: Img): { any: number; lo: number; hi: number } {
  const d = img.data;
  let c = 0;
  let lo = 0;
  let hi = 0;
  for (let o = 0; o < d.length; o += 4) {
    const r = d[o];
    const g = d[o + 1];
    const b = d[o + 2];
    const l = r === 0 || g === 0 || b === 0;
    const h = r === 255 || g === 255 || b === 255;
    if (l || h) c++;
    if (l) lo++;
    if (h) hi++;
  }
  const n = img.w * img.h;
  return { any: c / n, lo: lo / n, hi: hi / n };
}

// ============================================================================================ captures

interface Seam {
  defaultsSkill: (p: { styleId: string }) => number;
  captureDefaults: (s: number) => CaptureSettings;
  DEFAULTS_ANCHOR_SKILL: number;
}
/** The skill seam, loaded lazily: absent before the render-defaults change (the 'before' run). */
const SEAM_MODULE = import.meta.glob('../../model/defaultsSkill.ts');
let seamP: Promise<Seam | null> | null = null;
function loadSeam(): Promise<Seam | null> {
  seamP ??= (async () => {
    const load = Object.values(SEAM_MODULE)[0];
    if (!load) return null;
    const m = (await load()) as Partial<Seam>;
    return typeof m.captureDefaults === 'function' && typeof m.defaultsSkill === 'function' && typeof m.DEFAULTS_ANCHOR_SKILL === 'number' ? (m as Seam) : null;
  })();
  return seamP;
}
const styleCaptureFor = (CS as unknown as { styleCaptureFor?: (id: string, s: number) => CaptureSettings }).styleCaptureFor;

/** The reference: Clean, vignette 0, grain 0. */
export const CLEAN: CaptureSettings = normalizeCapture({ mode: 'clean', clean: { vignette: 0, grain: 0 } }, DEFAULT_CAPTURE);

export interface CaptureInfo {
  cap: CaptureSettings;
  label: string;
  /** where the values came from */
  source: string;
  /** the ladder skill the capture was made for (null: none / unknown) */
  skill: number | null;
  /** a skill was asked for but this build has no skill seam */
  skillIgnored: boolean;
  /** exempt lo-fi chip (design A.7): edge limit LIMITS.edgeExempt (1.9) at export scale 1 */
  exemptEdge: boolean;
  /** instant film: black level recorded, not gated (design A.7) */
  exemptBlack: boolean;
}

const GENERIC_TYPE_NAME: Record<string, string> = { camera: 'dslr', film: 'colour', scanner: 'colour' };

/** set=block.field:value,... (diagnostics and the A.11 tuning checks): field overrides on top of the capture. */
function applySet(c: CaptureSettings, set: string | null): CaptureSettings {
  if (!set) return c;
  const o = structuredClone(c) as unknown as Record<string, Record<string, unknown>>;
  for (const part of set.split(',')) {
    const m = /^(\w+)\.(\w+):(.+)$/.exec(part.trim());
    if (!m || typeof o[m[1]] !== 'object') continue;
    const v = m[3];
    o[m[1]][m[2]] = v === 'true' ? true : v === 'false' ? false : Number.isFinite(Number(v)) ? Number(v) : v;
  }
  return normalizeCapture(o, DEFAULT_CAPTURE);
}

export async function captureInfo(o: Pick<GateOpts, 'capture' | 'style' | 'skill' | 'set'>): Promise<CaptureInfo> {
  const seam = await loadSeam();
  const [mode, type] = o.capture.split(':') as [string, string | undefined];
  if (mode === 'clean' && !type) return { cap: CLEAN, label: 'clean (vignette 0, grain 0)', source: 'reference', skill: null, skillIgnored: false, exemptEdge: false, exemptBlack: false };
  if (mode === 'style') {
    const tag = o.set ? ` [${o.set}]` : '';
    if (seam && styleCaptureFor) {
      const s = o.skill ?? seam.defaultsSkill({ styleId: o.style });
      return { cap: applySet(styleCaptureFor(o.style, s), o.set), label: `style ${o.style} @${s}${tag}`, source: 'styleCaptureFor', skill: s, skillIgnored: false, exemptEdge: false, exemptBlack: false };
    }
    return {
      cap: applySet(CS.styleCapture(o.style), o.set), label: `style ${o.style}${tag}`, source: 'STYLE_CAPTURE', skill: null, skillIgnored: o.skill !== null, exemptEdge: false, exemptBlack: false,
    };
  }
  const s = seam ? o.skill ?? seam.DEFAULTS_ANCHOR_SKILL : null;
  const base = seam && s !== null ? seam.captureDefaults(s) : DEFAULT_CAPTURE;
  let c: CaptureSettings = { ...structuredClone(base), mode: mode as CaptureSettings['mode'] };
  if (type) {
    switch (mode) {
      case 'camera': c = { ...c, camera: { ...c.camera, ...CAMERA_BODY_PRESETS[type as CameraBody], body: type as CameraBody } }; break;
      case 'film': c = { ...c, film: { ...c.film, ...FILM_STOCK_PRESETS[type as FilmStock], stock: type as FilmStock } }; break;
      case 'scanner': c = { ...c, scanner: { ...c.scanner, kind: type as CaptureSettings['scanner']['kind'] } }; break;
      case 'render': c = { ...c, render: { ...c.render, ...RENDER_VARIANT_PRESETS[type as RenderVariant], variant: type as RenderVariant } }; break;
      case 'retro': c = { ...c, retro: { ...c.retro, ...RETRO_VARIANT_PRESETS[type as RetroVariant], variant: type as RetroVariant } }; break;
      case 'antique': c = { ...c, antique: { ...c.antique, ...ANTIQUE_PRESETS[type as AntiqueProcess], process: type as AntiqueProcess } }; break;
      default: break;
    }
  }
  const cap = normalizeCapture(c, DEFAULT_CAPTURE);
  const name = type ?? GENERIC_TYPE_NAME[mode] ?? '';
  return {
    cap: applySet(cap, o.set),
    label: `${mode}${name ? ' ' + name : ''}${s !== null ? ` @${s}` : ''}${o.set ? ` [${o.set}]` : ''}`,
    source: seam ? `captureDefaults${type ? ' + chip' : ''}` : `DEFAULT_CAPTURE${type ? ' + chip' : ''}`,
    skill: s,
    skillIgnored: !seam && o.skill !== null,
    exemptEdge: (mode === 'camera' && type === 'compact') || (mode === 'scanner' && type === 'photocopy'),
    exemptBlack: mode === 'film' && type === 'instant',
  };
}

// ============================================================================================ the charts

export interface GateOpts {
  mode: 'chart' | 'print' | 'demo';
  style: string;
  capture: string;
  skill: number | null;
  scale: number;
  depth: 'deep' | 'style';
  png: 'none' | 'sheet' | 'full';
  /** block.field:value,... overrides on the capture (diagnostics; null = none) */
  set: string | null;
}

export function parseOpts(q: URLSearchParams | Partial<Record<keyof GateOpts, unknown>>): GateOpts {
  const get = (k: keyof GateOpts): string | null => {
    if (q instanceof URLSearchParams) return q.get(k);
    const v = q[k];
    return v === undefined || v === null ? null : String(v);
  };
  const mode = (['chart', 'print', 'demo'] as const).find((m) => m === get('mode')) ?? 'chart';
  const capture = get('capture') ?? (mode === 'print' ? 'clean' : 'style');
  const generic = capture !== 'style';
  const style = get('style') ?? (mode === 'print' ? 'cartoon' : generic && mode === 'chart' ? 'diorama' : STYLES[0].id);
  const sk = get('skill');
  const skill = sk === null || sk === '' || sk === 'own' ? null : Math.min(1, Math.max(0, parseFloat(sk)));
  const scale = Math.max(0.1, parseFloat(get('scale') ?? '1') || 1);
  const depth = get('depth') === 'style' ? 'style' : 'deep';
  const png = (['none', 'sheet', 'full'] as const).find((m) => m === get('png')) ?? 'none';
  const set = get('set') || null;
  return { mode, style, capture, skill: skill !== null && Number.isFinite(skill) ? skill : null, scale, depth, png, set };
}

export interface ChartMarker {
  id: string;
  /** depth slot ('card', '+1' .. '+12'), corner ('tl', 'tr', 'bl', 'br') or 'centre' (the tone marker) */
  slot: string;
  kind: 'hi' | 'lo' | 'corner' | 'tone';
  /** nominal height above the card (mm) */
  h: number;
  layerId: string;
  /** canvas px */
  rect: Rect;
}
export interface Chart {
  key: string;
  p: Project;
  markers: ChartMarker[];
  /** canvas px: the bare card texture patch, the white ring round the tone marker */
  texture: Rect;
  ring: Rect;
  ringHole: Rect;
  toneInner: Rect;
}

/** depth slots: id, height above the card (mm), centre (mm on the 127 x 178 mm card) */
const SLOTS = [
  { id: 'card', h: 0, cx: 33, cy: 40 },
  { id: '+1', h: 1, cx: 94, cy: 40 },
  { id: '+3', h: 3, cx: 33, cy: 89 },
  { id: '+6', h: 6, cx: 94, cy: 89 },
  { id: '+9', h: 9, cx: 33, cy: 138 },
  { id: '+12', h: 12, cx: 94, cy: 138 },
] as const;
/** platform w, h; marker size; marker offset from the slot centre (mm) */
const PW = 38;
const PH = 26;
const MS = 11;
const MOFF = 9;
/** corner markers: size, gap to the frame edges (mm) */
const CORNER_MM = 10;
const CORNER_IN = 4;
/** tone marker at the chart centre, between the four nearest platforms; texture patch at the top centre (mm) */
const TONE = { cx: 63.5, cy: 64.5, size: 10, ringIn: 2, ringOut: 4 };
const TEX = { cx: 63.5, cy: 14, size: 12 };
const HI = '#141414';
const LO = '#d6d6d6';
const CARD = '#f0f0f0';

const flatLook = (): LookOverrides => ({
  cut: { tool: 'laser', skill: 1, marginMm: 0, roughness: 0 },
  paper: { type: 'cardstock', printMode: 'none', wrinkle: 0, aging: 0 },
  glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
});

const chartCache = new Map<string, Chart>();

/** The blur chart on a `styleId` card (its lighting and paper texture; plain #f0f0f0 card, no table, no handling). */
export function chartProject(styleId: string, depth: 'deep' | 'style' = 'deep'): Chart {
  const key = `${styleId}|${depth}`;
  const hit = chartCache.get(key);
  if (hit) return hit;
  const p = createProject({ styleId });
  p.id = `p_blurgate_${styleId}`;
  p.name = 'blur chart';
  p.background = { ...p.background, color: CARD, imageAssetId: null, paper: { ...p.background.paper, type: 'cardstock', tint: null, printMode: 'none', wrinkle: 0, aging: 0 } };
  p.finish = { ...p.finish, showSurface: false, handling: 0 };
  const ds = getStyle(styleId).depthScale || 1;
  const k = p.canvas.dpi / 25.4;
  const mm = (v: number): number => v * k;
  const Wmm = p.canvas.widthPx / k;
  const Hmm = p.canvas.heightPx / k;
  const markers: ChartMarker[] = [];
  const square = (id: string, name: string, col: string, cx: number, cy: number, w: number, h: number, elev: number, seed: number): Rect => {
    const l = createShapeLayer(p, 'rect', col);
    l.width = Math.round(mm(w));
    l.height = Math.round(mm(h));
    const x = Math.round(mm(cx));
    const y = Math.round(mm(cy));
    l.transform = { x, y, rotation: 0, scale: 1, flipX: false };
    l.elevationMm = elev;
    l.look = flatLook();
    l.id = id;
    l.seed = seed;
    l.name = name;
    p.layers.push(l);
    return [x - l.width / 2, y - l.height / 2, x + l.width / 2, y + l.height / 2];
  };
  // platforms first (markers rest on them: Engine.renderInput stacks a piece on the pieces it overlaps)
  SLOTS.forEach((s, i) => {
    if (s.h <= 0) return;
    const elev = depth === 'deep' ? s.h / ds : s.h / 3;
    square(`pl${i}`, `platform ${s.id}`, CARD, s.cx, s.cy, PW, PH, elev, i);
  });
  SLOTS.forEach((s, i) => {
    for (const [kind, col, dx, j] of [['hi', HI, -MOFF, 0], ['lo', LO, MOFF, 1]] as const) {
      const id = `m${i}${kind}`;
      const rect = square(id, `marker ${s.id} ${kind}`, col, s.cx + dx, s.cy, MS, MS, 0, 100 + i * 2 + j);
      markers.push({ id, slot: s.id, kind, h: depth === 'deep' ? s.h : (s.h * ds) / 3, layerId: id, rect });
    }
  });
  const c = CORNER_IN + CORNER_MM / 2;
  const corners: [string, number, number][] = [['tl', c, c], ['tr', Wmm - c, c], ['bl', c, Hmm - c], ['br', Wmm - c, Hmm - c]];
  corners.forEach(([id, cx, cy], i) => {
    const rect = square(`c_${id}`, `corner ${id}`, HI, cx, cy, CORNER_MM, CORNER_MM, 0, 200 + i);
    markers.push({ id: `c_${id}`, slot: id, kind: 'corner', h: 0, layerId: `c_${id}`, rect });
  });
  const tone = square('tone', 'tone marker', HI, TONE.cx, TONE.cy, TONE.size, TONE.size, 0, 300);
  markers.push({ id: 'tone', slot: 'centre', kind: 'tone', h: 0, layerId: 'tone', rect: tone });
  const grow = (r: Rect, g: number): Rect => [r[0] - mm(g), r[1] - mm(g), r[2] + mm(g), r[3] + mm(g)];
  const inset = mm(TONE.size / 4);
  const chart: Chart = {
    key,
    p,
    markers,
    texture: [mm(TEX.cx - TEX.size / 2), mm(TEX.cy - TEX.size / 2), mm(TEX.cx + TEX.size / 2), mm(TEX.cy + TEX.size / 2)],
    ring: grow(tone, TONE.ringOut),
    ringHole: grow(tone, TONE.ringIn),
    toneInner: [tone[0] + inset, tone[1] + inset, tone[2] - inset, tone[3] - inset],
  };
  chartCache.set(key, chart);
  return chart;
}

const withCap = (p: Project, cap: CaptureSettings): Project => ({ ...p, finish: withCapture({ ...p.finish }, structuredClone(cap)) });

/** The chart (or another project) with a capture: for the viewport runner (tests/render/blurgate.mjs, app page). */
export async function chartWithCapture(o: Partial<Record<keyof GateOpts, unknown>>): Promise<{
  p: Project;
  markers: ChartMarker[];
  /** canvas px the viewport's Fit shows */
  fit: Rect;
  capture: Omit<CaptureInfo, 'cap'> & { drawn: { mode: string; block: unknown } };
}> {
  const opts = parseOpts(o);
  const chart = chartProject(opts.style, opts.depth);
  const ci = await captureInfo(opts);
  const p = withCap(chart.p, ci.cap);
  const { cap: _c, ...rest } = ci;
  void _c;
  const drawn = renderedCapture(p);
  return {
    p: structuredClone(p),
    markers: chart.markers,
    fit: fitRectOf(p),
    capture: { ...rest, drawn: { mode: drawn.mode, block: (drawn as unknown as Record<string, unknown>)[drawn.mode] } },
  };
}

// ============================================================================================ export + measure

async function decodeBlob(b: Blob): Promise<Img> {
  const bmp = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, bmp.width, bmp.height);
  return { w: d.width, h: d.height, data: d.data };
}

type PixelRenderer = { renderToPixels?: (input: unknown, scale: number) => { width: number; height: number; data: Uint8Array } };

/** The export path: Engine.exportPng's pixels (renderToPixels of the project's render input), before PNG encoding. */
async function exportPixels(p: Project, scale: number): Promise<{ img: Img; ms: number; sizeOk: boolean }> {
  engine.setProject(p);
  await engine.whenWarm();
  await engine.whenIdle();
  const want = exportSize(p, scale);
  const r = (engine as unknown as { renderer?: PixelRenderer | null }).renderer;
  const t0 = performance.now();
  let img: Img;
  if (r && typeof r.renderToPixels === 'function') {
    const px = r.renderToPixels(engine.renderInput(p), scale);
    img = { w: px.width, h: px.height, data: px.data };
  } else img = await decodeBlob(await engine.exportPng(scale));
  return { img, ms: Math.round(performance.now() - t0), sizeOk: img.w === want.w && img.h === want.h };
}

async function pngOf(img: Img, regions: Rect[] | null, cols = 2): Promise<string> {
  const full = new ImageData(img.w, img.h);
  full.data.set(img.data);
  let c: OffscreenCanvas;
  if (!regions) {
    c = new OffscreenCanvas(img.w, img.h);
    c.getContext('2d')!.putImageData(full, 0, 0);
  } else {
    const rs = regions.map((r) => [Math.max(0, Math.round(r[0])), Math.max(0, Math.round(r[1])), Math.min(img.w, Math.round(r[2])), Math.min(img.h, Math.round(r[3]))] as Rect);
    const cw = Math.max(...rs.map((r) => r[2] - r[0]));
    const ch = Math.max(...rs.map((r) => r[3] - r[1]));
    const rows = Math.ceil(rs.length / cols);
    c = new OffscreenCanvas(cw * cols + (cols - 1) * 4, ch * rows + (rows - 1) * 4);
    const g = c.getContext('2d')!;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, c.width, c.height);
    rs.forEach((r, i) => {
      const tx = (i % cols) * (cw + 4);
      const ty = Math.floor(i / cols) * (ch + 4);
      g.putImageData(full, tx - r[0], ty - r[1], r[0], r[1], r[2] - r[0], r[3] - r[1]);
    });
  }
  const blob = await c.convertToBlob({ type: 'image/png' });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(buf.subarray(i, i + 0x8000)));
  return btoa(s);
}

const r3 = (v: number | null | undefined): number | null => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);

export interface MarkerResult {
  id: string;
  slot: string;
  kind: ChartMarker['kind'];
  h: number;
  /** surface height of the marker (mm above the table) */
  top: number | null;
  w: number | null;
  wMin: number | null;
  wMax: number | null;
  dark: number | null;
  light: number | null;
}
interface Tone {
  black: number;
  white: number;
  michelson: number;
  centre: number;
  corners: Record<string, number | null>;
  vignette: number | null;
  clip: number;
  /** a channel at 0 / at 255 */
  clipLo: number;
  clipHi: number;
}
interface ChartMeasure {
  size: [number, number];
  markers: MarkerResult[];
  tone: Tone;
  texture: { sd: number; mean: number; norm: number };
}

function heights(p: Project): Record<string, number> {
  const out: Record<string, number> = {};
  for (const rl of engine.renderInput(p).layers) {
    const t = rl.built ? Math.max(0, ...rl.built.pieces.map((q) => q.paper.thicknessMm + q.elevationMm)) : 0;
    out[rl.layer.id] = rl.baseHeightMm + rl.elevationMm + t;
  }
  return out;
}

function frameMap(p: Project, img: Img): { fr: Rect; sx: number; sy: number; to: (r: Rect) => Rect } {
  const fr = layoutOf(p).frameRect as Rect;
  const sx = img.w / (fr[2] - fr[0]);
  const sy = img.h / (fr[3] - fr[1]);
  return { fr, sx, sy, to: (r) => [(r[0] - fr[0]) * sx, (r[1] - fr[1]) * sy, (r[2] - fr[0]) * sx, (r[3] - fr[1]) * sy] };
}

function measureChart(chart: Chart, p: Project, img: Img, Y: Luma, scale: number): ChartMeasure {
  const { sx, to } = frameMap(p, img);
  const half = Math.max(10, Math.round(40 * scale));
  const plat = Math.max(3, Math.round(11 * scale));
  const hs = heights(p);
  const markers: MarkerResult[] = chart.markers.map((m) => {
    const st = markerStats(Y, to(m.rect), half, plat);
    return { id: m.id, slot: m.slot, kind: m.kind, h: m.h, top: r3(hs[m.layerId]), w: r3(st.w1090), wMin: r3(st.wMin), wMax: r3(st.wMax), dark: r3(st.dark), light: r3(st.light) };
  });
  const black = meanIn(Y, to(chart.toneInner));
  const white = meanIn(Y, to(chart.ring), to(chart.ringHole));
  const corners: Record<string, number | null> = {};
  for (const m of markers) if (m.kind === 'corner') corners[m.slot] = m.light;
  const cl = Object.values(corners).filter((v): v is number => v !== null);
  const tex = textureOf(Y, to(chart.texture), Math.max(2, Math.round(1.5 * (p.canvas.dpi / 25.4) * sx / 2)));
  const clip = clippedFraction(img);
  return {
    size: [img.w, img.h],
    markers,
    tone: {
      black: r3(black) ?? NaN,
      white: r3(white) ?? NaN,
      michelson: r3((white - black) / (white + black)) ?? NaN,
      centre: r3(white) ?? NaN,
      corners,
      vignette: cl.length ? r3(Math.min(...cl) / white) : null,
      clip: Math.round(clip.any * 1e6) / 1e6,
      clipLo: Math.round(clip.lo * 1e6) / 1e6,
      clipHi: Math.round(clip.hi * 1e6) / 1e6,
    },
    texture: { sd: r3(tex.sd) ?? NaN, mean: r3(tex.mean) ?? NaN, norm: Math.round(tex.norm * 1e6) / 1e6 },
  };
}

interface CleanRef {
  m: ChartMeasure;
  mask: Float32Array;
  acut: number;
  K: number;
  ms: number;
}
const cleanCache = new Map<string, CleanRef>();
function remember<K, V>(map: Map<K, V>, k: K, v: V, max: number): V {
  map.delete(k);
  map.set(k, v);
  while (map.size > max) map.delete(map.keys().next().value as K);
  return v;
}

async function cleanRef(chart: Chart, scale: number): Promise<CleanRef> {
  const key = `${chart.key}|${scale}`;
  const hit = cleanCache.get(key);
  if (hit) return remember(cleanCache, key, hit, 6);
  const p = withCap(chart.p, CLEAN);
  const e = await exportPixels(p, scale);
  const Y = lumaOf(e.img);
  const m = measureChart(chart, p, e.img, Y, scale);
  const mask = edgeMask(Y, 0.04, Math.round(24 * scale));
  const K = Math.max(4, Math.round(16 * scale));
  return remember(cleanCache, key, { m, mask, acut: acutance(Y, mask, K).a, K, ms: e.ms }, 6);
}

export interface Verdict {
  pass: boolean;
  worst: number | null;
  where: string | null;
  limit: number;
  note?: string;
}

export interface ChartResult {
  ok: true;
  mode: 'chart';
  opts: GateOpts;
  capture: Omit<CaptureInfo, 'cap'> & { cap: CaptureSettings; drawn: { mode: string; block: unknown } };
  chart: { style: string; depth: GateOpts['depth']; depthScale: number };
  size: [number, number];
  sizeOk: boolean;
  exportMs: number;
  markers: (MarkerResult & { clean: number | null; ratio: number | null })[];
  tone: Tone & { clean: Tone; blackLift: number; whiteRatio: number; michelsonRatio: number; michelsonGated: number; clipDelta: number };
  texture: { sd: number; mean: number; norm: number; clean: { sd: number; mean: number; norm: number }; ratio: number };
  acutance: { ratio: number; n: number; K: number };
  verdict: { edge: Verdict; edgeLo: Verdict; tone: Verdict & { failed: string[] }; texture: Verdict; acutance: Verdict };
  png?: string;
}

const variantCache = new Map<string, ChartResult>();

async function runChart(o: GateOpts): Promise<ChartResult> {
  const ci = await captureInfo(o);
  const chart = chartProject(o.style, o.depth);
  const vkey = `${chart.key}|${o.scale}|${JSON.stringify(ci.cap)}`;
  const cached = variantCache.get(vkey);
  if (cached && o.png === 'none') return { ...cached, opts: o, capture: { ...cached.capture, ...ci, drawn: cached.capture.drawn } };
  const ref = await cleanRef(chart, o.scale);
  const p = withCap(chart.p, ci.cap);
  const drawnCap = renderedCapture(p);
  const isClean = JSON.stringify(ci.cap) === JSON.stringify(CLEAN);
  const e = await exportPixels(p, o.scale);
  const Y = lumaOf(e.img);
  const m = measureChart(chart, p, e.img, Y, o.scale);
  const acut = isClean ? ref.acut : acutance(Y, ref.mask, ref.K).a;
  const markers = m.markers.map((x, i) => {
    const c = ref.m.markers[i].w;
    return { ...x, clean: c, ratio: x.w !== null && c ? r3(x.w / c) : null };
  });
  // ---- verdicts
  const edgeOf = (pick: (x: (typeof markers)[number]) => boolean, limit: number): Verdict => {
    const xs = markers.filter(pick);
    const bad = xs.filter((x) => x.ratio === null);
    let worst = -Infinity;
    let where: string | null = null;
    for (const x of xs) if (x.ratio !== null && x.ratio > worst) {
      worst = x.ratio;
      where = x.slot;
    }
    return { pass: !bad.length && worst <= limit, worst: Number.isFinite(worst) ? worst : null, where, limit, ...(bad.length ? { note: `not measured: ${bad.map((x) => x.slot).join(', ')}` } : {}) };
  };
  const edgeLimit = ci.exemptEdge ? LIMITS.edgeExempt : LIMITS.edge;
  const t = m.tone;
  const ct = ref.m.tone;
  const blackLift = r3(t.black - ct.black) ?? NaN;
  const whiteRatio = r3(t.white / ct.white) ?? NaN;
  const michelsonRatio = r3(t.michelson / ct.michelson) ?? NaN;
  const clipDelta = Math.round((t.clip - ct.clip) * 1e6) / 1e6;
  const failed: string[] = [];
  const blackLimit = ci.exemptBlack ? LIMITS.blackLiftInstant : LIMITS.blackLift;
  if (!(blackLift <= blackLimit)) failed.push(`black +${blackLift} > +${blackLimit}${ci.exemptBlack ? ' (instant, recorded)' : ''}`);
  if (!(Math.abs(whiteRatio - 1) <= LIMITS.white)) failed.push(`white x${whiteRatio}`);
  // instant film: its lifted black (A.7, recorded up to +24) lowers Michelson contrast by itself (+18 levels alone gives
  // about x0.85), so the contrast is gated on Clean's black: (white - Clean black) / (white + Clean black)
  const michelsonGated = ci.exemptBlack ? r3((t.white - ct.black) / (t.white + ct.black) / ct.michelson) ?? NaN : michelsonRatio;
  if (!(michelsonGated >= LIMITS.michelson)) failed.push(`contrast x${michelsonGated}${ci.exemptBlack ? ' (at Clean black)' : ''}`);
  if (!(t.vignette !== null && t.vignette >= LIMITS.vignette)) failed.push(`corners ${t.vignette} of centre`);
  if (!(clipDelta <= LIMITS.clip)) failed.push(`clipping +${(clipDelta * 100).toFixed(2)} %`);
  const texRatio = r3(m.texture.norm / ref.m.texture.norm) ?? NaN;
  const acutRatio = r3(acut / ref.acut) ?? NaN;
  const res: ChartResult = {
    ok: true,
    mode: 'chart',
    opts: o,
    capture: { ...ci, drawn: { mode: drawnCap.mode, block: (drawnCap as unknown as Record<string, unknown>)[drawnCap.mode] } },
    chart: { style: o.style, depth: o.depth, depthScale: getStyle(o.style).depthScale },
    size: m.size,
    sizeOk: e.sizeOk,
    exportMs: e.ms,
    markers,
    tone: { ...t, clean: ct, blackLift, whiteRatio, michelsonRatio, michelsonGated, clipDelta },
    texture: { ...m.texture, clean: ref.m.texture, ratio: texRatio },
    acutance: { ratio: acutRatio, n: ref.mask.length / 4, K: ref.K },
    verdict: {
      edge: edgeOf((x) => x.kind === 'hi' || x.kind === 'corner', edgeLimit),
      edgeLo: edgeOf((x) => x.kind === 'lo', edgeLimit),
      tone: { pass: failed.length === 0, worst: blackLift, where: 'black lift', limit: blackLimit, failed },
      texture: { pass: texRatio >= LIMITS.texture, worst: texRatio, where: 'card patch', limit: LIMITS.texture },
      acutance: { pass: acutRatio >= LIMITS.acutance, worst: acutRatio, where: 'chart edges', limit: LIMITS.acutance },
    },
  };
  if (o.png !== 'none') {
    const { to } = frameMap(p, e.img);
    const k = p.canvas.dpi / 25.4;
    const around = (m0: ChartMarker, wmm: number, hmm: number): Rect => {
      const r = m0.rect;
      const cx = m0.kind === 'hi' ? r[2] + (MOFF * k) : (r[0] + r[2]) / 2;
      const cy = (r[1] + r[3]) / 2;
      return to([cx - (wmm * k) / 2, cy - (hmm * k) / 2, cx + (wmm * k) / 2, cy + (hmm * k) / 2]);
    };
    res.png = o.png === 'full'
      ? await pngOf(e.img, null)
      : await pngOf(e.img, [
        ...chart.markers.filter((x) => x.kind === 'hi').map((x) => around(x, 40, 28)),
        ...chart.markers.filter((x) => x.kind === 'corner').map((x) => around(x, 20, 20)),
      ], 2);
  }
  if (o.png === 'none') remember(variantCache, vkey, res, 400);
  return res;
}

// ---------------------------------------------------------------------------------------------- print chart
const PRINTS: [string, string][] = [
  ['none', 'cardstock'], ['photo', 'glossy-photo'], ['photo', 'matte-photo'], ['inkjet', 'cardstock'], ['inkjet', 'printer'],
  ['inkjet', 'kraft'], ['inkjet', 'watercolor'], ['halftone', 'magazine'], ['newsprint', 'newspaper'], ['photocopy', 'printer'],
  ['riso', 'printer'], ['posterize', 'construction'],
];
/** The pairs G23 gates (the rest are recorded). */
const PRINT_GATED = new Set(['inkjet|printer', 'photo|matte-photo']);

export interface PrintResult {
  ok: true;
  mode: 'print';
  opts: GateOpts;
  materialsSkill: number | null;
  size: [number, number];
  exportMs: number;
  rows: { mode: string; paper: string; w: number | null; ratio: number | null; dark: number | null; light: number | null; gated: boolean }[];
  verdict: Verdict & { limitAny: number };
  png?: string;
}

async function runPrint(o: GateOpts): Promise<PrintResult> {
  const p = createProject({ styleId: o.style });
  const k = p.canvas.dpi / 25.4;
  const mm = (v: number): number => v * k;
  const W = Math.round(mm(30) * 2);
  const H = Math.round(mm(22) * 2);
  const S = Math.round(mm(12) * 2);
  const oc = new OffscreenCanvas(W, H);
  const g = oc.getContext('2d')!;
  g.fillStyle = '#f2f2f2';
  g.fillRect(0, 0, W, H);
  g.fillStyle = HI;
  g.fillRect(Math.round(W / 2 - S / 2), Math.round(H / 2 - S / 2), S, S);
  const meta = await putAsset(await oc.convertToBlob({ type: 'image/png' }), 'source', 'blur-edge.png', {}, 'a_blurgate_edge');
  p.id = 'p_blurgate_print';
  p.name = 'print chart';
  p.background = { ...p.background, color: CARD, imageAssetId: null, paper: { ...p.background.paper, type: 'cardstock', tint: null, printMode: 'none', wrinkle: 0, aging: 0 } };
  p.finish = withCapture({ ...p.finish, showSurface: false, handling: 0 }, CLEAN);
  p.assets[meta.id] = meta;
  // the maker mixer's Materials channel follows the master (contact design MakerSettings): ignored until it lands
  if (o.skill !== null) (p as Project & { maker?: { master: number } }).maker = { master: o.skill };
  const rects: { mode: string; paper: string; rect: Rect }[] = [];
  PRINTS.forEach(([mode, paper], i) => {
    const l = createImageLayer(p, { sourceAssetId: meta.id, maskAssetId: null, crop: { x: 0, y: 0, w: W, h: H }, fitFraction: 1 });
    l.sourceScale = 0.5;
    const cx = Math.round(mm(i % 3 === 0 ? 22 : i % 3 === 1 ? 63.5 : 105));
    const cy = Math.round(mm(20 + 34 * Math.floor(i / 3)));
    l.transform = { x: cx, y: cy, rotation: 0, scale: 1, flipX: false };
    l.elevationMm = 0;
    l.look = { ...flatLook(), paper: { type: paper as PaperTypeId, printMode: mode as PrintModeId, wrinkle: 0, aging: 0, tint: null } };
    l.id = `img${i}`;
    l.seed = i;
    p.layers.push(l);
    const s = (S / 2) * 0.5;
    rects.push({ mode, paper, rect: [cx - s, cy - s, cx + s, cy + s] });
  });
  const e = await exportPixels(p, o.scale);
  const Y = lumaOf(e.img);
  const { to } = frameMap(p, e.img);
  const half = Math.max(10, Math.round(40 * o.scale));
  const plat = Math.max(3, Math.round(11 * o.scale));
  const raw = rects.map((x) => ({ ...x, st: markerStats(Y, to(x.rect), half, plat) }));
  const ref = raw[0].st.w1090;
  const rows = raw.map((x) => ({
    mode: x.mode, paper: x.paper, w: r3(x.st.w1090), ratio: x.st.w1090 !== null && ref ? r3(x.st.w1090 / ref) : null, dark: r3(x.st.dark), light: r3(x.st.light),
    gated: PRINT_GATED.has(`${x.mode}|${x.paper}`),
  }));
  const limit = o.skill === null || o.skill >= 0.5 ? LIMITS.print : LIMITS.printAny;
  let worst = -Infinity;
  let where: string | null = null;
  let bad = false;
  for (const r of rows) {
    if (!r.gated) continue;
    if (r.ratio === null) bad = true;
    else if (r.ratio > worst) {
      worst = r.ratio;
      where = `${r.mode} on ${r.paper}`;
    }
  }
  const res: PrintResult = {
    ok: true, mode: 'print', opts: o, materialsSkill: o.skill, size: [e.img.w, e.img.h], exportMs: e.ms, rows,
    verdict: { pass: !bad && worst <= limit, worst: Number.isFinite(worst) ? worst : null, where, limit, limitAny: LIMITS.printAny },
  };
  if (o.png !== 'none') res.png = await pngOf(e.img, null);
  return res;
}

// ---------------------------------------------------------------------------------------------- demo card
export interface DemoResult {
  ok: true;
  mode: 'demo';
  opts: GateOpts;
  capture: Omit<CaptureInfo, 'cap'> & { cap: CaptureSettings; drawn: { mode: string; block: unknown } };
  size: [number, number];
  maxTopMm: number;
  acutance: { ratio: number; raw: number; contrast: number; n: number; K: number };
  verdict: { acutance: Verdict };
  png?: string;
}

async function runDemo(o: GateOpts): Promise<DemoResult> {
  const [D, S] = await Promise.all([import('../../ui/panels/demo'), import('../../state/store')]);
  await D.loadDemoProject(o.style, { fixedIds: true });
  const base = S.useStore.getState().project;
  // own new-card capture: the demo card as created (createProject); another skill / capture: written on it
  let ci: CaptureInfo;
  let p = base;
  if (o.capture === 'style' && o.skill === null) {
    const seam = await loadSeam();
    ci = { ...(await captureInfo(o)), cap: base.finish.capture ?? CS.styleCapture(o.style), source: 'createProject', skill: seam ? seam.defaultsSkill({ styleId: o.style }) : null };
  } else {
    ci = await captureInfo(o);
    p = withCap(base, ci.cap);
  }
  const clean = withCap(base, CLEAN);
  const c = await exportPixels(clean, o.scale);
  const C = lumaOf(c.img);
  const mask = edgeMask(C, 0.04, Math.round(24 * o.scale));
  const K = Math.max(4, Math.round(16 * o.scale));
  const v = await exportPixels(p, o.scale);
  const V = lumaOf(v.img);
  const a = acutance(C, mask, K);
  const b = acutance(V, mask, K);
  const hs = heights(p);
  const ratio = r3(b.a / a.a) ?? NaN;
  const drawn = renderedCapture(p);
  const res: DemoResult = {
    ok: true, mode: 'demo', opts: o,
    capture: { ...ci, drawn: { mode: drawn.mode, block: (drawn as unknown as Record<string, unknown>)[drawn.mode] } },
    size: [v.img.w, v.img.h],
    maxTopMm: r3(Math.max(0, ...Object.values(hs))) ?? 0,
    acutance: { ratio, raw: r3(b.s1 / a.s1) ?? NaN, contrast: r3(b.sK / a.sK) ?? NaN, n: mask.length / 4, K },
    verdict: { acutance: { pass: ratio >= LIMITS.acutance, worst: ratio, where: 'demo card edges', limit: LIMITS.acutance } },
  };
  if (o.png !== 'none') {
    // centre crops, clean | capture
    const cw = Math.round(500 * o.scale);
    const ch = Math.round(400 * o.scale);
    const x0 = Math.round(v.img.w * 0.5 - cw / 2);
    const y0 = Math.round(v.img.h * 0.55 - ch / 2);
    const both: Img = { w: cw * 2, h: ch, data: new Uint8ClampedArray(cw * 2 * ch * 4) };
    for (const [i, im] of [c.img, v.img].entries()) {
      for (let y = 0; y < ch; y++) {
        const src = ((y0 + y) * im.w + x0) * 4;
        both.data.set(im.data.subarray(src, src + cw * 4), (y * both.w + i * cw) * 4);
      }
    }
    res.png = await pngOf(both, null);
  }
  return res;
}

// ============================================================================================ viewport (runner)

/**
 * Viewport grabs (app page, tests/render/blurgate.mjs): 10-90 widths in SCREEN px of the chart markers fully inside
 * the canvas image. view = the store's zoom / pan (CSS px) and the device pixel ratio.
 */
export function measureView(img: Img, markers: ChartMarker[], view: { zoom: number; panX: number; panY: number; dpr: number }): { id: string; slot: string; kind: string; w: number | null; inside: boolean }[] {
  const Y = lumaOf(img);
  const z = view.zoom * view.dpr;
  const half = Math.max(8, Math.round(40 * z));
  const plat = Math.max(3, Math.round(11 * z));
  return markers.map((m) => {
    const rect: Rect = [
      (m.rect[0] * view.zoom + view.panX) * view.dpr, (m.rect[1] * view.zoom + view.panY) * view.dpr,
      (m.rect[2] * view.zoom + view.panX) * view.dpr, (m.rect[3] * view.zoom + view.panY) * view.dpr,
    ];
    const inside = rect[0] - half >= 0 && rect[1] - half >= 0 && rect[2] + half < img.w && rect[3] + half < img.h;
    return { id: m.id, slot: m.slot, kind: m.kind, w: inside ? r3(markerStats(Y, rect, half, plat).w1090) : null, inside };
  });
}

// ============================================================================================ entry points

export type GateResult = ChartResult | PrintResult | DemoResult | { ok: false; opts: GateOpts; error: string };

export async function runGate(input: URLSearchParams | Partial<Record<keyof GateOpts, unknown>>): Promise<GateResult> {
  const o = parseOpts(input);
  try {
    if (o.mode === 'print') return await runPrint(o);
    if (o.mode === 'demo') return await runDemo(o);
    return await runChart(o);
  } catch (e) {
    return { ok: false, opts: o, error: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) };
  }
}

export async function info(): Promise<{ styles: { id: string; name: string; depthScale: number; ownSkill: number | null }[]; seam: boolean; styleCaptureFor: boolean; anchor: number | null; ladder: { id: string; name: string; value: number }[]; limits: typeof LIMITS }> {
  const seam = await loadSeam();
  return {
    styles: STYLES.map((s) => ({ id: s.id, name: s.name, depthScale: s.depthScale, ownSkill: seam ? seam.defaultsSkill({ styleId: s.id }) : null })),
    seam: !!seam,
    styleCaptureFor: !!styleCaptureFor,
    anchor: seam ? seam.DEFAULTS_ANCHOR_SKILL : null,
    ladder: SKILL_LADDER.map((s) => ({ id: s.id, name: s.name, value: s.value })),
    limits: LIMITS,
  };
}

/** What the viewport fits (ui/viewport/viewActions.ts fitRect): the print when the capture presents one, else the card. */
function fitRectOf(p: Project): Rect {
  const lay = layoutOf(p);
  return lay.presentAs === 'print' ? ([...lay.frameRect] as Rect) : [0, 0, p.canvas.widthPx, p.canvas.heightPx];
}

const API = { version: 1, run: runGate, chartWithCapture, measureView, fitRect: fitRectOf, info, LIMITS };
declare global {
  interface Window {
    __blurGate?: typeof API;
    __blurGateResult?: GateResult;
  }
}
if (typeof window !== 'undefined') window.__blurGate = API;

function logLine(s: string): void {
  const el = typeof document !== 'undefined' ? document.getElementById('log') : null;
  if (el) el.textContent += s + '\n';
  console.log(s);
}

function summary(r: GateResult): string {
  if (!r.ok) return `blur-gate ERROR ${r.error.split('\n')[0]}`;
  const v = (x: Verdict) => `${x.pass ? 'PASS' : 'FAIL'} ${x.worst ?? '-'}${x.where ? ` (${x.where})` : ''}`;
  if (r.mode === 'print') return `blur-gate print ${r.opts.style} materials skill ${r.materialsSkill ?? '-'}: ${v(r.verdict)} limit ${r.verdict.limit}`;
  if (r.mode === 'demo') return `blur-gate demo ${r.opts.style} ${r.capture.label}: acutance ${v(r.verdict.acutance)}`;
  return `blur-gate chart ${r.chart.style} s${r.opts.scale} ${r.capture.label}${r.capture.skillIgnored ? ' (skill ignored: no skill seam in this build)' : ''}: ` +
    `edge ${v(r.verdict.edge)} | tone ${r.verdict.tone.pass ? 'PASS' : 'FAIL ' + r.verdict.tone.failed.join('; ')} | texture ${v(r.verdict.texture)} | acutance ${v(r.verdict.acutance)}`;
}

export const scenes: Record<string, SceneFn> = {
  async 'blur-gate'(params) {
    const r = await runGate(params);
    window.__blurGateResult = r;
    logLine(summary(r));
    if (!r.ok) throw new Error(r.error);
    // the harness shows the exported capture (a copy: main.ts rewrites ids of what a scene returns)
    if (r.mode === 'demo') {
      const S = await import('../../state/store');
      return structuredClone(S.useStore.getState().project);
    }
    if (r.mode === 'print') return structuredClone(engine.getProject() as Project);
    return structuredClone(withCap(chartProject(r.opts.style, r.opts.depth).p, r.capture.cap));
  },
};
