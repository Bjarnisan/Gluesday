/**
 * What real tape has and the painted strip does not (photos only; the shape, place and colour of a tape stay as they are). Measured on photos
 * of tape on paper: clear tape is found by its edge, a thin line that catches the light, more than by any tint. Duct tape is satin: its shine
 * lies in broad soft patches and its threads do not run ruler-straight. PURE.
 */
import { fbm2D } from '../../geometry/noise';
import { srgbToLinear } from '../../three/scene3d';
import { toSrgb } from '../../three/render/mixing';
import type { RtFilm } from '../films';
import { CREPE_PALE } from '../matter/clear';
import { FLAT } from '../skin';

/** Clear tape: how far in from its outline the edge line reaches, mm, how far its skin leans there, and how opaque it is at least. */
const EDGE_MM = 0.16, EDGE_LEAN = 0.45, EDGE_COVER = 0.3;
const OFF_LINE = 0.4, OFF_SOLID = 238, OFF_BASE = 0.6;
/** Duct tape: how far a thread wanders, mm, and over what length. */
const WANDER_MM = 0.3, WANDER_AT = 7;
/** Duct tape: lighter and darker (share), lean of its skin, and roughness more and less (share), over broad patches. */
const SATIN_TONE = 0.08, SATIN_LEAN = 0.08, SATIN_ROUGH = 0.2;

const LIN = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
/** And back, by table: a power per texel and colour took most of the time. */
const STEPS = 4095, SRGB = Uint8Array.from({ length: STEPS + 1 }, (_, i) => Math.round(255 * toSrgb(i / STEPS)));
const byte = (v: number): number => SRGB[v >= 1 ? STEPS : (v * STEPS + 0.5) | 0];
/** A skin's tilt byte (skin.ts) as a number -1..1, and back. */
const lean = (b: number): number => (LIN[b] / FLAT - 1) / 0.98;
const leanByte = (v: number): number => byte(FLAT * (1 + 0.98 * Math.min(1, Math.max(-1, v))));

/** `widthMm`: how wide the film's picture is on the card. */
export function realTape(film: RtFilm, kind: string | undefined, widthMm: number, seed: number): RtFilm {
  if (kind === 'clear') return edged(film, widthMm, seed);
  if (kind === 'duct') return satin(film, widthMm, seed);
  return film;
}

/**
 * Clear tape that shows where it leaves the card (TAP-006). A photo hardly takes the painted veil of a clear film (matter/clear.ts
 * CLEAR_VEIL: on the card its own mirroring does that), so past the card's edge, where there is nothing else to tell it by, the painted
 * lines of the cut sides and teeth are made all but solid, which matter/clear.ts takes for more on such a strip. The faint paint of the
 * whole film is thinned, or it was a smoked pane on a dark table. `rect`: what the picture covers, canvas mm.
 */
export function offCard(film: RtFilm, rect: readonly [number, number, number, number], wMm: number, hMm: number): RtFilm {
  const { width: w, height: h, data: from } = film.tex, [cx, cy, cw, ch] = film.crop, [x0, y0, x1, y1] = rect;
  let tex: Uint8Array | null = null;
  for (let y = 0; y < h; y++) {
    const Y = y0 + (cy + ((y + 0.5) / h) * ch) * (y1 - y0);
    for (let x = 0; x < w; x++) {
      const X = x0 + (cx + ((x + 0.5) / w) * cw) * (x1 - x0);
      const i = 4 * (y * w + x), a = from[i + 3];
      if (!a || (X >= 0 && X <= wMm && Y >= 0 && Y <= hMm)) continue;
      tex ??= new Uint8Array(from);
      const line = Math.min(1, Math.max(0, (a / 255 - OFF_LINE) / 0.4));
      const up = (line > 0 ? OFF_SOLID + (255 - OFF_SOLID) * line : a * OFF_BASE) / a;
      for (let c = 0; c < 3; c++) tex[i + c] = byte(LIN[from[i + c]] * up);
      tex[i + 3] = Math.round(a * up);
    }
  }
  return tex ? { ...film, tex: { ...film.tex, data: tex } } : film;
}

/** The outline of a clear tape: there its thickness turns the light, a line that is bright on the side of the lamp and dark on the other. */
function edged(film: RtFilm, widthMm: number, seed: number): RtFilm {
  const { width: w, height: h, data: from } = film.tex, skin = film.skin;
  if (!skin) return film;
  const r = Math.max(1, Math.round((EDGE_MM * w) / widthMm));
  let most = 0;
  for (let i = 3; i < from.length; i += 4) if (from[i] > most) most = from[i];
  const there = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && from[4 * (y * w + x) + 3] > 2;
  const tex = new Uint8Array(from), tilt = new Uint8Array(skin.data);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!there(x, y)) continue;
    const gx = (there(x + r, y) ? 0 : 1) - (there(x - r, y) ? 0 : 1), gy = (there(x, y + r) ? 0 : 1) - (there(x, y - r) ? 0 : 1);
    if (!gx && !gy) continue;
    const i = 4 * (y * w + x), l = Math.hypot(gx, gy), a = tex[i + 3];
    // (the colour is already times the opacity: both go up together)
    const up = Math.max(1, (EDGE_COVER * 255) / a);
    for (let c = 0; c < 3; c++) tex[i + c] = byte(LIN[tex[i + c]] * up);
    tex[i + 3] = Math.min(255, Math.round(a * up));
    // (pressed down here, loose there: the line is nowhere the same for long)
    const much = EDGE_LEAN * Math.min(1.6, Math.max(0.3, 1 + 2.5 * fbm2D((x * widthMm) / w, (y * widthMm) / w, seed + 9, 4, 2)));
    tilt[i] = leanByte((much * gx) / l);
    tilt[i + 1] = leanByte((much * gy) / l);
  }
  return { ...film, tex: { ...film.tex, data: tex }, skin: { ...skin, data: tilt } };
}

/** Duct tape: threads that wander a little, and a shine that comes and goes in soft patches. */
function satin(film: RtFilm, widthMm: number, seed: number): RtFilm {
  const { width: w, height: h, data: from } = film.tex, mm = widthMm / w, skin = film.skin;
  const tex = new Uint8Array(from), tilt = skin && new Uint8Array(skin.data);
  // (the slow fields are taken on a lattice of 0.5 mm: per texel they took a second)
  const step = Math.max(1, Math.round(0.5 / mm)), cols = Math.floor((w - 1) / step) + 2, rows = Math.floor((h - 1) / step) + 2;
  const field = (s: number, x: number, y: number, long: number): number => fbm2D(x, y, seed + s, long, 2);
  const at = new Float32Array(cols * rows * 5);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = i * step * mm, y = j * step * mm, k = 5 * (j * cols + i), tone = field(3, x, y, 11);
    at[k] = field(1, x, y, WANDER_AT) * (WANDER_MM / mm);
    at[k + 1] = field(2, x, y, WANDER_AT) * (WANDER_MM / mm);
    at[k + 2] = tone;
    at[k + 3] = (field(3, x + 0.5, y, 11) - tone) * 2;
    at[k + 4] = (field(3, x, y + 0.5, 11) - tone) * 2;
  }
  const v = [0, 0, 0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x);
    if (!from[i + 3]) continue;
    const fx = x / step, fy = y / step, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, k = 5 * (iy * cols + ix);
    for (let c = 0; c < 5; c++) v[c] = (at[k + c] * (1 - tx) + at[k + 5 + c] * tx) * (1 - ty) + (at[k + 5 * cols + c] * (1 - tx) + at[k + 5 * cols + 5 + c] * tx) * ty;
    // (the outline stays where it is: only inside the strip do the threads move)
    const sx = Math.min(w - 1, Math.max(0, Math.round(x + v[0]))), sy = Math.min(h - 1, Math.max(0, Math.round(y + v[1]))), s = 4 * (sy * w + sx);
    const inside = from[i + 3] > 250 && from[s + 3] > 250, take = inside ? s : i, tone = 1 + SATIN_TONE * 2 * v[2];
    for (let c = 0; c < 3; c++) tex[i + c] = byte(LIN[from[take + c]] * tone);
    if (tilt && skin) {
      const q = inside ? s : i;
      tilt[i] = leanByte(lean(skin.data[q]) + SATIN_LEAN * Math.max(-1, Math.min(1, v[3] * 8)));
      tilt[i + 1] = leanByte(lean(skin.data[q + 1]) + SATIN_LEAN * Math.max(-1, Math.min(1, v[4] * 8)));
      tilt[i + 2] = skin.data[q + 2];
      tilt[i + 3] = Math.round(Math.min(255, Math.max(1, skin.data[q + 3] * (1 + SATIN_ROUGH * 2 * v[2]))));
    }
  }
  return { ...film, tex: { ...film.tex, data: tex }, ...(skin && tilt ? { skin: { ...skin, data: tilt } } : {}) };
}

/** Under this share of the light an unburnt strip gives back it is burnt, and from here on it only begins to be. */
const BURNT = 0.65, SOUND = 0.9;
/**
 * Burnt masking tape. The shader takes some of the hue of creped paper (matter/clear.ts CREPE_PALE), which is right for the pale tape, but it made the brown of
 * a scorched strip grey: here that much is put into the colour beforehand, where it is darker than the tape was. `tape`: its colour, linear.
 */
export function browned(film: RtFilm, tape: readonly number[]): RtFilm {
  const { data: from } = film.tex, to = new Uint8Array(from), whole = light(tape[0], tape[1], tape[2]);
  for (let i = 0; i < from.length; i += 4) {
    const a = from[i + 3] / 255;
    if (!a) continue;
    // (times the opacity, as it is stored)
    const r = LIN[from[i]], g = LIN[from[i + 1]], b = LIN[from[i + 2]], l = light(r, g, b), much = Math.min(1, Math.max(0, (SOUND - l / a / whole) / (SOUND - BURNT)));
    if (!much) continue;
    const back = (v: number): number => byte(v + (Math.max(0, (v - CREPE_PALE * l) / (1 - CREPE_PALE)) - v) * much);
    to[i] = back(r);
    to[i + 1] = back(g);
    to[i + 2] = back(b);
  }
  return { ...film, tex: { ...film.tex, data: to } };
}
const light = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
