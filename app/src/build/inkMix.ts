/**
 * What ink does to what is already there, and which part of a stroke lies on which piece. Plain pixel work on the
 * results of build/inkRun; all maps are RGBA8 as renderInk makes them.
 */
import { hash01 } from '../render/util';
import type { InkResult } from './inkRun';
import { FELT_FULL, onWaxStays, reachOf, roughOf, type Grip } from './marks/bite';
import { heightAt, LEVEL, setHeight } from './marks/dent';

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

/**
 * Paint over paint that is still wet (strokes drawn from now on): along the edge of the new stroke the two run a little into each other, unevenly.
 * (all premultiplied; in the middle of the stroke the new paint covers what was there. wets: the strokes under it, the oldest first)
 */
export function intoWet(ink: InkResult, wets: InkResult[], pxPerMm: number): void {
  if (!wets.length) return;
  const w = ink.width, h = ink.height, r = Math.max(1, Math.round(pxPerMm * 0.8));
  // how deep inside the new stroke a dot lies: its cover, averaged round about (rows, then columns)
  const row = new Float32Array(w * h), deep = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0, sum = 0; x < w + r; x++) {
      if (x < w) sum += ink.rgba[(y * w + x) * 4 + 3];
      if (x > 2 * r) sum -= ink.rgba[(y * w + x - 2 * r - 1) * 4 + 3];
      if (x >= r) row[y * w + x - r] = sum / (2 * r + 1);
    }
  for (let x = 0; x < w; x++)
    for (let y = 0, sum = 0; y < h + r; y++) {
      if (y < h) sum += row[y * w + x];
      if (y > 2 * r) sum -= row[(y - 2 * r - 1) * w + x];
      if (y >= r) deep[(y - r) * w + x] = sum / (2 * r + 1) / 255;
    }
  const ragged = Math.max(2, Math.round(pxPerMm * 0.6));
  for (const wet of wets) both(ink, wet, (i, j) => {
    const a = ink.rgba[i * 4 + 3], b = wet.rgba[j * 4 + 3];
    if (!a || b < 60) return;
    const x = ink.x + (i % w), y = ink.y + Math.floor(i / w);
    // (tongues of one paint into the other: a soft blotchy noise, fixed to the drawing)
    const gx = x / ragged, gy = y / ragged, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const at = (u: number, v: number) => hash01(u, v, 'wet');
    const n = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    const k = Math.min(0.75, (0.14 + 0.9 * (1 - smooth(0.35, 0.92, deep[i]))) * smooth(0.25, 0.75, n)) * (b / 255);
    if (k <= 0.01) return;
    for (let q = 0; q < 3; q++) ink.rgba[i * 4 + q] += ((wet.rgba[j * 4 + q] / b) * a - ink.rgba[i * 4 + q]) * k;
  });
}

/** What of a hard stick stays on a dot of this dry paint. */
function ridges(paint: InkResult, pxPerMm: number, least: number): (j: number) => number {
  const r = Math.max(2, Math.round(pxPerMm * 0.45));
  const w = paint.width, h = paint.height;
  const at = (x: number, y: number) => paint.map[(Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 4];
  return (j) => {
    const cover = paint.rgba[j * 4 + 3] / 255;
    if (cover < 0.2) return 1;
    const x = j % w, y = Math.floor(j / w);
    const around = (at(x - r, y) + at(x + r, y) + at(x, y - r) + at(x, y + r)) / 4;
    return 1 - cover * (1 - (least + (1 - least) * smooth(-4, 14, at(x, y) - around)));
  };
}

/** Crayon over dry paint: the hard stick touches only the ridges the brush left, and skips the hollows. least: what it leaves on flat paint. */
export function onRidges(ink: InkResult, paint: InkResult, pxPerMm: number, least = 0.12): void {
  const keeps = ridges(paint, pxPerMm, least);
  both(ink, paint, (i, j) => {
    if (ink.rgba[i * 4 + 3] === 0) return;
    const keep = keeps(j);
    if (keep === 1) return;
    for (let q = 0; q < 4; q++) ink.rgba[i * 4 + q] *= keep; // (premultiplied)
    ink.map[i * 4 + 1] *= keep;
  });
}

// ---- strokes with a bite (marks/bite.ts): what lies under one changes what its pen leaves, before the paper is asked. So all three views have it ----------

type Bitten = InkResult & { grip: Grip };
const byte = (v: number): number => Math.max(0, Math.min(255, v));
/** How much of the sheet this pen covers at a dot, its bumps taken together. */
const cover = (g: Grip, j: number, rough: number): number => (g.rgba[j * 4 + 3] / 255) * reachOf(g.tool, g.press[j] / 255, rough);

/** A copy whose grip can be changed. */
export const loose = (ink: Bitten): Bitten => ({ ...ink, grip: { ...ink.grip, rgba: ink.grip.rgba.slice(), press: ink.grip.press.slice() } });

/** Felt pen over crayon (waxResist): the pen is told where wax lies. Of crayon from before only its picture is there: that much less ink. */
export function onWaxBelow(ink: Bitten, wax: InkResult, pxPerMm: number): void {
  const g = ink.grip, bead = Math.max(2, Math.round(pxPerMm * 0.35)), from = (g.wax ??= new Uint8ClampedArray(ink.width * ink.height));
  both(ink, wax, (i, j) => {
    if (!g.press[i]) return;
    // (on the wax the ink stands in a few small beads)
    const beaded = hash01(Math.floor((ink.x + (i % ink.width)) / bead), Math.floor((ink.y + Math.floor(i / ink.width)) / bead), 'bead') > 0.93 ? 0.45 : 1;
    if (wax.grip) from[i] = Math.max(from[i], wax.grip.press[j] * beaded);
    else g.rgba[i * 4 + 3] *= onWaxStays((wax.rgba[j * 4 + 3] / 255) * beaded);
  });
}

/** Felt pen over felt pen (soaked): each colour of the light by itself. */
export function soakedBelow(ink: Bitten, below: InkResult, share: number): void {
  const g = ink.grip, b = below.grip;
  both(ink, below, (i, j) => {
    const d = g.rgba[i * 4 + 3] / 255 / FELT_FULL, e = b ? b.rgba[j * 4 + 3] / 255 / FELT_FULL : 1;
    if (d <= 0 || e <= 0) return;
    for (let q = 0; q < 3; q++) {
      const own = -d * Math.log(Math.max(1, g.rgba[i * 4 + q]) / 255), had = -e * Math.log(Math.max(1, (b ?? below).rgba[j * 4 + q]) / 255);
      if (own > 0.002) g.rgba[i * 4 + q] = 255 * Math.exp((-own * (1 - share * Math.min(1, had / own))) / d);
    }
  });
}

/** Crayon over crayon (onWax): deeper, a little of the colour below; and what the first one filled the second one need not reach down to. */
export function onCrayonBelow(ink: Bitten, wax: InkResult, paper: string): void {
  const g = ink.grip, b = wax.grip, rough = roughOf(paper);
  both(ink, wax, (i, j) => {
    if (!g.press[i]) return;
    const under = b ? cover(b, j, rough) : wax.rgba[j * 4 + 3] / 255, on = smooth(0.15, 0.75, under);
    if (!on) return;
    for (let q = 0; q < 3; q++) g.rgba[i * 4 + q] *= 1 - on * (0.08 + 0.2 * (1 - (b ? b.rgba[j * 4 + q] / 255 : Math.min(1, wax.rgba[j * 4 + q] / Math.max(1, wax.rgba[j * 4 + 3])))));
    if (b) g.press[i] = byte(g.press[i] + 0.3 * Math.min(g.press[i], b.press[j]));
  });
}

/** Crayon over dry paint (onRidges). */
export function onPaintBelow(ink: Bitten, paint: InkResult, pxPerMm: number, least = 0.12): void {
  const g = ink.grip, keep = ridges(paint, pxPerMm, least);
  both(ink, paint, (i, j) => {
    if (g.press[i]) g.press[i] *= keep(j);
  });
}

/** Even-odd fill of rings (flat x, y lists in texels) into `owner`. */
export function fill(owner: Uint8Array, w: number, h: number, rings: number[][], value: number): void {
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
      if ((!ink.rgba[i * 4 + 3] && !ink.grip?.press[i] && !(ink.dent && heightAt(ink.map, i) !== 0)) || !keep(i)) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  if (x1 < 0) return null;
  const pw = x1 - x0 + 1, ph = y1 - y0 + 1;
  const rgba = new Uint8ClampedArray(pw * ph * 4), map = new Uint8ClampedArray(pw * ph * 4);
  if (ink.dent) for (let i = 0; i < pw * ph; i++) setHeight(map, i, 0);
  for (let y = 0; y < ph; y++)
    for (let x = 0; x < pw; x++) {
      const i = (y + y0) * w + x + x0, o = (y * pw + x) * 4;
      if (keep(i)) {
        rgba.set(ink.rgba.subarray(i * 4, i * 4 + 4), o);
        map.set(ink.map.subarray(i * 4, i * 4 + 4), o);
      } else if (ink.multiply) rgba.set([255, 255, 255, 0], o);
    }
  const x = ink.x + x0, y = ink.y + y0, g = ink.grip;
  /** The same dots of something else that is kept for each. */
  const cut = <T extends Uint8ClampedArray | Uint16Array>(from: T, to: T, per = 1): T => {
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const i = (y + y0) * w + x + x0;
      if (keep(i)) for (let c = 0; c < per; c++) to[(y * pw + x) * per + c] = from[i * per + c];
    }
    return to;
  };
  const grip: Grip | undefined = g && { ...g, rgba: cut(g.rgba, new Uint8ClampedArray(pw * ph * 4), 4), press: cut(g.press, new Uint8ClampedArray(pw * ph)), ...(g.dent ? { dent: cut(g.dent, new Uint16Array(pw * ph).fill(LEVEL)) } : {}), ...(g.wax ? { wax: cut(g.wax, new Uint8ClampedArray(pw * ph)) } : {}) };
  return { rgba, map, multiply: ink.multiply, dry: ink.dry, ...(grip ? { grip } : {}), ...(ink.dent ? { dent: true as const } : {}), x, y, width: pw, height: ph, box: [x, y, x + pw, y + ph] };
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
