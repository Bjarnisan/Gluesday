/**
 * The glitter most like a bright spot, as an eye judges it (OKLab: hue first). The middle of a lamp is often burnt out to
 * white, so the colour is that of the light it adds: what the spot and its glow have beyond the surroundings.
 */
import { GLITTER_INKS } from '../model';

export const lin = (c: number): number => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};

/** OKLab of linear RGB. */
export function oklab(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Below this chroma a light has no tint of its own: snow white or silver. */
const PLAIN = 0.045;

const INKS = GLITTER_INKS.filter((i) => !i.holo).map((i) => {
  const [L, a, b] = oklab(lin(parseInt(i.hex.slice(1, 3), 16)), lin(parseInt(i.hex.slice(3, 5), 16)), lin(parseInt(i.hex.slice(5, 7), 16)));
  return { id: i.id, L, C: Math.hypot(a, b), h: Math.atan2(b, a) };
});

/** The ink most like a colour given in OKLab. */
export function nearestInk(L: number, a: number, b: number): string {
  const C = Math.hypot(a, b);
  if (C < PLAIN) return L > 0.9 ? 'snow' : 'silver';
  const h = Math.atan2(b, a);
  let best = 'gold', bd = Infinity;
  for (const k of INKS) {
    if (k.id === 'snow' || k.id === 'silver') continue;
    const dh = Math.abs(Math.atan2(Math.sin(h - k.h), Math.cos(h - k.h)));
    // (copper is a metal one rarely takes for a light: warm lamps read as gold)
    const d = dh + 0.5 * Math.abs(L - k.L) + 0.6 * Math.abs(C - k.C) + (k.id === 'copper' ? 0.25 : 0);
    if (d < bd) bd = d, best = k.id;
  }
  return best;
}

export const isSkin = (r: number, g: number, b: number): boolean => {
  const cb = 128 - 0.169 * r - 0.331 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.419 * g - 0.081 * b;
  return r > 70 && r > g && g > b * 0.9 && cr > 138 && cr < 170 && cb > 85 && cb < 125 && r - b > 20 && r - b < 130;
};

export function pickInk(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number): { ink: string; chroma: number; skin: number; skinCore: number; skinWide: number } {
  const reach = Math.ceil(r * 3.2) + 2;
  const inner: number[] = [], glow: number[] = [], outer: number[] = [];
  let skin = 0, around = 0, core = 0;
  const skinReach = Math.max(reach, Math.round(Math.max(w, h) * 0.02));
  for (let y = Math.max(0, Math.round(cy) - skinReach); y < Math.min(h, Math.round(cy) + skinReach + 1); y++) {
    for (let x = Math.max(0, Math.round(cx) - skinReach); x < Math.min(w, Math.round(cx) + skinReach + 1); x++) {
      const d = Math.hypot(x - cx, y - cy);
      const i = 4 * (y * w + x);
      if (d > r + 1 && d <= skinReach) {
        around++;
        if (isSkin(rgba[i], rgba[i + 1], rgba[i + 2])) skin++;
      }
      // (burnt out to white is no skin colour, so a warm lamp stays)
      if (d <= r && isSkin(rgba[i], rgba[i + 1], rgba[i + 2]) && Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 245) core++;
      if (d <= r) inner.push(i);
      else if (d <= r * 2 + 1.5) glow.push(i);
      else if (d <= reach) outer.push(i);
    }
  }
  // what is round the spot: the middle value of each channel a little further out
  const back = [0, 1, 2].map((c) => {
    const list = (outer.length ? outer : glow).map((i) => rgba[i + c]).sort((p, q) => p - q);
    return list.length ? lin(list[Math.floor(list.length * 0.4)]) : 0;
  });
  const light = [0, 0, 0];
  let weight = 0;
  const added = [0, 0, 0];
  let whole = 0;
  for (const i of inner.concat(glow)) {
    // burnt out to white says nothing about the colour
    const clipped = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) > 232;
    if (clipped) continue;
    const add = [0, 1, 2].map((c) => Math.max(0, lin(rgba[i + c]) - back[c]));
    const e = add[0] + add[1] + add[2];
    if (e < 0.02) continue;
    // (the colour as it is seen, not what is added to the surroundings: a white glint on blue snow is white, not yellow)
    for (let c = 0; c < 3; c++) light[c] += lin(rgba[i + c]) * e;
    for (let c = 0; c < 3; c++) added[c] += add[c];
    whole += e;
    weight += e;
  }
  const share = around ? skin / around : 0;
  // and further out: a glint in an eye lies in the dark of the eye, but the face is round it
  let wide = 0, seen = 0;
  const far = Math.round(Math.max(w, h) * 0.045);
  for (let y = Math.max(0, Math.round(cy) - far); y < Math.min(h, Math.round(cy) + far + 1); y += 2) {
    for (let x = Math.max(0, Math.round(cx) - far); x < Math.min(w, Math.round(cx) + far + 1); x += 2) {
      const i = 4 * (y * w + x);
      seen++;
      if (isSkin(rgba[i], rgba[i + 1], rgba[i + 2])) wide++;
    }
  }
  const skinWide = seen ? wide / seen : 0;
  const top = Math.max(light[0], light[1], light[2]);
  const skinCore = inner.length ? core / inner.length : 0;
  if (weight < 0.05 || top <= 0) return { ink: 'snow', chroma: 0, skin: share, skinCore, skinWide };
  // the colour of the light by itself, as bright as a light is seen
  const [L, a, b] = oklab((light[0] / top) * 0.9, (light[1] / top) * 0.9, (light[2] / top) * 0.9);
  // a lamp in the dark: the light it adds round itself tells its colour, and a warm white one is gold to anybody who glitters it
  if (back[0] + back[1] + back[2] < 0.25 && whole > 0) {
    const t = Math.max(added[0], added[1], added[2]);
    const [, a2, b2] = oklab((added[0] / t) * 0.9, (added[1] / t) * 0.9, (added[2] / t) * 0.9);
    const hue = (Math.atan2(b2, a2) * 180) / Math.PI, chroma = Math.hypot(a2, b2);
    if (hue > 41 && hue < 105 && chroma > 0.035 && chroma < 0.17) return { ink: 'gold', chroma, skin: share, skinCore, skinWide };
  }
  return { ink: nearestInk(L, a, b), chroma: Math.hypot(a, b), skin: share, skinCore, skinWide };
}
