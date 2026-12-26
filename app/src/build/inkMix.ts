/**
 * What ink does to what is already there, and which part of a stroke lies on which piece. Plain pixel work on the
 * results of build/inkRun; all maps are RGBA8 as renderInk makes them.
 */
import { hash01 } from '../render/util';
import type { InkResult } from './inkRun';

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const overlapping = (a: InkResult, b: InkResult): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Calls fn with the pixel indices (in `ink`, in `under`) that both cover. */
function both(ink: InkResult, under: InkResult, fn: (i: number, j: number) => void): void {
  const x0 = Math.max(ink.x, under.x), x1 = Math.min(ink.x + ink.width, under.x + under.width);
  const y0 = Math.max(ink.y, under.y), y1 = Math.min(ink.y + ink.height, under.y + under.height);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) fn((y - ink.y) * ink.width + x - ink.x, (y - under.y) * under.width + x - under.x);
}

/**
 * Felt-tip over crayon: wax repels water-based ink. It takes in the paper between the wax streaks; on the wax only a
 * faint film and a few small beads are left. (`ink` is a multiply layer: white lets everything through.)
 */
export function waxResist(ink: InkResult, wax: InkResult, pxPerMm: number): void {
  const bead = Math.max(2, Math.round(pxPerMm * 0.35));
  both(ink, wax, (i, j) => {
    const on = smooth(0.12, 0.6, wax.rgba[j * 4 + 3] / 255);
    if (on <= 0 || ink.rgba[i * 4 + 3] === 0) return;
    const x = ink.x + (i % ink.width), y = ink.y + Math.floor(i / ink.width);
    const beaded = hash01(Math.floor(x / bead), Math.floor(y / bead), 'bead') > 0.93 ? 0.55 : 0.1;
    const keep = 1 - on * (1 - beaded);
    for (let q = 0; q < 3; q++) ink.rgba[i * 4 + q] = 255 - (255 - ink.rgba[i * 4 + q]) * keep;
    ink.rgba[i * 4 + 3] *= keep;
  });
}

/**
 * Felt-tip over felt-tip: paper that is wet through takes less of the same dye. Judged for each colour of the light, so another
 * colour still mixes (blue over yellow is green). share: what it takes less where the first stroke is as deep (marks/media.ts soaking).
 */
export function soaked(ink: InkResult, below: InkResult, share: number): void {
  both(ink, below, (i, j) => {
    if (ink.rgba[i * 4 + 3] === 0 || below.rgba[j * 4 + 3] === 0) return;
    let least = 255;
    for (let q = 0; q < 3; q++) {
      const v = Math.max(1, ink.rgba[i * 4 + q]) / 255, own = -Math.log(v), had = -Math.log(Math.max(1, below.rgba[j * 4 + q]) / 255);
      if (own > 0.002) ink.rgba[i * 4 + q] = 255 * Math.pow(v, 1 - share * Math.min(1, had / own));
      least = Math.min(least, ink.rgba[i * 4 + q]);
    }
    ink.rgba[i * 4 + 3] = 255 - least;
  });
}

/** Wax over wax (strokes drawn from now on): where it goes over crayon already there it gets deeper, takes a little of that colour and shines more. */
export function onWax(ink: InkResult, wax: InkResult): void {
  both(ink, wax, (i, j) => {
    const a = ink.rgba[i * 4 + 3] / 255, under = wax.rgba[j * 4 + 3], on = smooth(0.2, 0.75, under / 255);
    if (!a || !on) return;
    // (premultiplied both: what the wax below lets through of each channel)
    for (let q = 0; q < 3; q++) ink.rgba[i * 4 + q] *= 1 - on * (0.08 + 0.2 * (1 - Math.min(1, wax.rgba[j * 4 + q] / Math.max(1, under))));
    ink.map[i * 4] = Math.min(255, ink.map[i * 4] + wax.map[j * 4] * 0.5);
    ink.map[i * 4 + 1] = Math.min(255, ink.map[i * 4 + 1] + on * a * 45);
  });
}

/** Crayon over dry paint: the hard stick touches only the ridges the brush left, and skips the hollows. least: what it leaves on flat paint. */
export function onRidges(ink: InkResult, paint: InkResult, pxPerMm: number, least = 0.12): void {
  const r = Math.max(2, Math.round(pxPerMm * 0.45));
  const w = paint.width, h = paint.height;
  const at = (x: number, y: number) => paint.map[(Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 4];
  both(ink, paint, (i, j) => {
    const cover = paint.rgba[j * 4 + 3] / 255;
    if (cover < 0.2 || ink.rgba[i * 4 + 3] === 0) return;
    const x = j % w, y = Math.floor(j / w);
    const around = (at(x - r, y) + at(x + r, y) + at(x, y - r) + at(x, y + r)) / 4;
    const keep = 1 - cover * (1 - (least + (1 - least) * smooth(-4, 14, at(x, y) - around)));
    for (let q = 0; q < 4; q++) ink.rgba[i * 4 + q] *= keep; // (premultiplied)
    ink.map[i * 4 + 1] *= keep;
  });
}

/** Even-odd fill of rings (flat x, y lists in texels) into `owner`. */
function fill(owner: Uint8Array, w: number, h: number, rings: number[][], value: number): void {
  const cuts: number[] = [];
  for (let y = 0; y < h; y++) {
    cuts.length = 0;
    const cy = y + 0.5;
    for (const r of rings)
      for (let i = 0, n = r.length; i < n; i += 2) {
        const ax = r[i], ay = r[i + 1], bx = r[(i + 2) % n], by = r[(i + 3) % n];
        if (ay <= cy !== by <= cy) cuts.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
      }
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c += 2)
      for (let x = Math.max(0, Math.ceil(cuts[c] - 0.5)), e = Math.min(w, Math.ceil(cuts[c + 1] - 0.5)); x < e; x++) owner[y * w + x] = value;
  }
}

/** Cuts `ink` to the pixels `keep` says, cropped round what is left; null when nothing is. */
function part(ink: InkResult, keep: (i: number) => boolean): InkResult | null {
  const { width: w, height: h } = ink;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!ink.rgba[i * 4 + 3] || !keep(i)) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  if (x1 < 0) return null;
  const pw = x1 - x0 + 1, ph = y1 - y0 + 1;
  const rgba = new Uint8ClampedArray(pw * ph * 4), map = new Uint8ClampedArray(pw * ph * 4);
  for (let y = 0; y < ph; y++)
    for (let x = 0; x < pw; x++) {
      const i = (y + y0) * w + x + x0, o = (y * pw + x) * 4;
      if (keep(i)) {
        rgba.set(ink.rgba.subarray(i * 4, i * 4 + 4), o);
        map.set(ink.map.subarray(i * 4, i * 4 + 4), o);
      } else if (ink.multiply) rgba.set([255, 255, 255, 0], o);
    }
  const x = ink.x + x0, y = ink.y + y0;
  return { rgba, map, multiply: ink.multiply, x, y, width: pw, height: ph, box: [x, y, x + pw, y + ph] };
}

/**
 * Parts a stroke along piece outlines. `hosts` are topmost first, each with its rings in layer-local build px:
 * a pixel belongs to the first that has it, else to the card. Returns [card, ...one per host], null where empty.
 */
export function split(ink: InkResult, hosts: number[][][]): (InkResult | null)[] {
  if (!hosts.length) return [ink];
  const owner = new Uint8Array(ink.width * ink.height);
  for (let k = Math.min(hosts.length, 254) - 1; k >= 0; k--)
    fill(owner, ink.width, ink.height, hosts[k].map((r) => r.map((v, i) => v - (i % 2 ? ink.y : ink.x))), k + 1);
  return [part(ink, (i) => owner[i] === 0), ...hosts.map((_, k) => part(ink, (i) => owner[i] === k + 1))];
}
