/**
 * [A7] The marks pass's instances (CAPTURE design 2.1 "Marks pass"): scanner dust and hairs, photocopy toner specks
 * and drum streaks. Seeded and placed in CANVAS coordinates over the frame, so every zoom, dpr and export tile draws
 * the same marks (tile-safe). Pure: no GL. OWNER: render agent.
 *
 * Numbers (design 1.9, critic S1e / S2a / S2c; refs 09 photocopy__line-art-dropout-toner-speckle,
 * photocopy__high-contrast-xerox-zine-covers, 21 photocopy-xerox__1980-xeroxed-newsletter-front-page, all GT):
 *   specks       0.5 .. 3 per cm2 (Specks and streaks 0 .. 1), 0.05 .. 0.3 mm, +40 % per generation
 *   drum streaks 1 .. 3 along the paper feed (frame y), 0.2 .. 1 mm wide, density +-8 %
 *   dust / hairs sparse and sharp (on the glass): up to 0.35 dust specks and 0.02 hairs per cm2 at Dust 1
 */
import type { CaptureSettings } from '../../model/types';
import { mulberry32 } from '../../util/random';

export const MARK_SPECK = 0;
export const MARK_DUST = 1;
export const MARK_HAIR = 2;
export const MARK_STREAK = 3;
/** Floats per mark: x, y (canvas px), length (canvas px), angle (rad); kind, alpha, aspect (width / length), tone (encoded). */
export const MARK_FLOATS = 8;
/** Texels per row of the marks data texture (2 RGBA texels per mark). */
export const MARKS_TEX_W = 1024;

export const SPECKS_PER_CM2 = { min: 0.5, max: 3 } as const;
export const SPECK_MM = { min: 0.05, max: 0.3 } as const;
export const SPECKS_PER_GENERATION = 1.4;
export const STREAK_MM = { min: 0.2, max: 1 } as const;
export const STREAK_DENSITY = 0.08;
export const DUST_PER_CM2 = 0.35;
export const HAIRS_PER_CM2 = 0.02;
/** Encoded tones: toner #151515, dust grey, a hair's dark fibre. */
export const TONER_ENC = 0x15 / 255;
const DUST_TONE = 0.2;
const HAIR_TONE = 0.12;
/**
 * UI-M3: on a colour scan the lamp lights the dust on the glass from below, so it scatters light back: pale specks,
 * which read light on dark originals and faint grey on white paper (a copier prints the same dust dark: its tones
 * above). Hairs are dark or pale fibres.
 */
export const SCAN_DUST_TONE = 0.74;
const SCAN_HAIR_TONE = 0.7;

/** Marks of a capture over the frame (canvas px rect), or an empty array. */
export function captureMarks(c: CaptureSettings, frameRect: readonly number[], pxPerMm: number, seed: number): Float32Array {
  if (c.mode !== 'scanner') return new Float32Array(0);
  const s = c.scanner;
  const out: number[] = [];
  const x0 = frameRect[0];
  const y0 = frameRect[1];
  const w = frameRect[2] - frameRect[0];
  const h = frameRect[3] - frameRect[1];
  const areaCm2 = (w / pxPerMm / 10) * (h / pxPerMm / 10);
  const push = (x: number, y: number, len: number, ang: number, kind: number, alpha: number, aspect: number, tone: number) =>
    out.push(x, y, len, ang, kind, alpha, aspect, tone);
  // dust and hairs on the glass (scan and copy): their own seed stream, so a copier change keeps the dust
  if (s.dust > 0) {
    const r = mulberry32((seed * 2654435761) ^ 0x5d1e);
    const lit = s.kind !== 'photocopy';
    const nd = Math.round(DUST_PER_CM2 * s.dust * areaCm2);
    for (let i = 0; i < nd; i++) {
      const d = (0.04 + 0.16 * r() * r()) * pxPerMm;
      push(x0 + r() * w, y0 + r() * h, d, r() * Math.PI, MARK_DUST, 0.35 + 0.4 * r(), 0.6 + 0.4 * r(), lit ? SCAN_DUST_TONE : DUST_TONE);
    }
    const nh = Math.round(HAIRS_PER_CM2 * s.dust * areaCm2 + (s.dust >= 0.15 ? 0.5 : 0));
    for (let i = 0; i < nh; i++) {
      const len = (1.5 + 5 * r()) * pxPerMm;
      const width = (0.03 + 0.03 * r()) * pxPerMm;
      const tone = lit && r() < 0.5 ? SCAN_HAIR_TONE : HAIR_TONE;
      push(x0 + r() * w, y0 + r() * h, len, r() * Math.PI, MARK_HAIR, 0.55 + 0.3 * r(), width / len, tone);
    }
  }
  if (s.kind === 'photocopy' && s.grit > 0) {
    const r = mulberry32((seed * 2246822519) ^ 0xc0b1);
    const gen = Math.pow(SPECKS_PER_GENERATION, s.generations - 1);
    const density = (SPECKS_PER_CM2.min + (SPECKS_PER_CM2.max - SPECKS_PER_CM2.min) * s.grit) * gen;
    const n = Math.round(density * areaCm2);
    const lo = Math.log(SPECK_MM.min);
    const hi = Math.log(SPECK_MM.max);
    for (let i = 0; i < n; i++) {
      // log-uniform size, biased small (most specks are fine toner dust)
      const d = Math.exp(lo + (hi - lo) * r() * r()) * pxPerMm;
      push(x0 + r() * w, y0 + r() * h, d, r() * Math.PI, MARK_SPECK, 0.75 + 0.25 * r(), 0.55 + 0.45 * r(), TONER_ENC);
    }
    // drum streaks: along the feed direction (frame y), over the whole frame height
    const ns = 1 + Math.floor(r() * 3 * Math.min(1, 0.4 + s.grit));
    for (let i = 0; i < ns; i++) {
      const sw = (STREAK_MM.min + (STREAK_MM.max - STREAK_MM.min) * r()) * pxPerMm;
      const dark = r() < 0.7;
      const amount = STREAK_DENSITY * (0.5 + 0.5 * r()) * Math.min(1, 0.5 + s.grit);
      push(x0 + (0.05 + 0.9 * r()) * w, y0 + h / 2, h + 2 * sw, Math.PI / 2, MARK_STREAK, amount, sw / (h + 2 * sw), dark ? TONER_ENC : 1);
    }
  }
  return new Float32Array(out);
}

/** Stable key of a capture's marks (the data texture is rebuilt only when it changes). */
export function marksKey(c: CaptureSettings, frameRect: readonly number[], pxPerMm: number, seed: number): string {
  if (c.mode !== 'scanner') return 'none';
  const s = c.scanner;
  return [s.kind, s.dust, s.grit, s.generations, ...frameRect, pxPerMm, seed].join(',');
}
