/**
 * Handmade paper, the pure part (no DOM): a sheet's recipe made from the colours of the scraps, its name, and reading an
 * untrusted `sheets` block. The pixels are made from the recipe in maps.ts, so a sheet is a few numbers in the file.
 */
import type { HandSheet, Project, RGB } from '../model/types';

export const SHEETS_VERSION = 1;
export const MAX_SHEETS = 24;
const MAX_FLECKS = 8;

type Triple = [number, number, number];
export const toTriple = (hex: string): Triple => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Triple;
export const toHex = (c: readonly number[]): RGB => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

const lin = (c: number): number => Math.pow(c / 255, 2.2);
const enc = (l: number): number => Math.round(255 * Math.pow(Math.min(1, Math.max(0, l)), 1 / 2.2));
const ks = (r: number): number => ((1 - r) * (1 - r)) / (2 * r);

/**
 * Mix of dyed pulps, weighted by mass: red with white gives pink, red with green brown-grey. Pure Kubelka-Munk is for dye
 * dissolved evenly and lets a little dark colour swallow the white; coloured FIBRES lie side by side, so their light is
 * partly just averaged. 0.4 of the one, 0.6 of the other.
 */
export function mixPulp(parts: readonly { colour: Triple; mass: number }[]): Triple {
  const sum = [0, 0, 0], flat = [0, 0, 0];
  let n = 0;
  for (const p of parts) {
    if (!(p.mass > 0)) continue;
    for (let c = 0; c < 3; c++) {
      const r = Math.min(0.93, Math.max(0.025, lin(p.colour[c])));
      sum[c] += ks(r) * p.mass;
      flat[c] += r * p.mass;
    }
    n += p.mass;
  }
  if (!n) return [236, 231, 218];
  return sum.map((s, c) => {
    const k = s / n;
    return enc(0.4 * (1 + k - Math.sqrt(k * k + 2 * k)) + (0.6 * flat[c]) / n);
  }) as Triple;
}

export interface ScrapColour {
  c: RGB;
  /** Paper area, mm². */
  area: number;
}

/** The pulp colour and the bits that stay whole, from what was thrown in. */
export function pulpOf(scraps: readonly ScrapColour[]): { ground: RGB; flecks: HandSheet['flecks'] } {
  const groups = new Map<string, { sum: Triple; area: number }>();
  for (const s of scraps) {
    if (!(s.area > 0)) continue;
    const c = toTriple(s.c);
    const key = c.map((v) => v >> 6).join();
    const g = groups.get(key) ?? { sum: [0, 0, 0], area: 0 };
    for (let i = 0; i < 3; i++) g.sum[i] += c[i] * s.area;
    g.area += s.area;
    groups.set(key, g);
  }
  const list = [...groups.values()].map((g) => ({ colour: g.sum.map((v) => v / g.area) as Triple, mass: g.area })).sort((a, b) => b.mass - a.mass);
  const ground = mixPulp(list);
  // (a square root: a small red corner among much white still shows its red bits)
  const bits = list.slice(0, MAX_FLECKS).map((p) => ({ c: toHex(p.colour), w: Math.sqrt(p.mass) * (0.35 + Math.min(1, Math.hypot(...p.colour.map((v, i) => v - ground[i])) / 90)) }));
  const total = bits.reduce((a, b) => a + b.w, 0) || 1;
  return { ground: toHex(ground), flecks: bits.map((b) => ({ c: b.c, share: Math.round((b.w / total) * 1000) / 1000 })) };
}

/** An everyday word for a sheet's colour. */
export function colourName(hex: RGB): string {
  const [r, g, b] = toTriple(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (l > 0.86 && d < 0.09) return d > 0.035 ? 'cream' : 'white';
  if (s < 0.14 || d < 0.06) return l < 0.25 ? 'black' : 'grey';
  const h = (60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360;
  if (h < 18 || h >= 320) return l > 0.6 ? 'pink' : 'red';
  if (h < 45) return l > 0.72 ? 'peach' : l < 0.55 ? 'brown' : 'orange';
  if (h < 70) return l > 0.75 ? 'cream' : l < 0.45 ? 'olive' : 'yellow';
  if (h < 170) return 'green';
  if (h < 255) return 'blue';
  return l > 0.65 ? 'lilac' : 'purple';
}

export const sheetLabel = (s: HandSheet): string => `Handmade ${colourName(s.ground)}`;

export const sheetsOf = (p: Pick<Project, 'sheets'>): HandSheet[] => p.sheets?.list ?? [];

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The `sheets` block of a file: never trusted. Nothing valid (or a newer version) leaves the key off. */
export function normalizeSheets(raw: unknown): Project['sheets'] {
  const o = raw as { v?: unknown; list?: unknown } | null | undefined;
  if (!o || o.v !== SHEETS_VERSION || !Array.isArray(o.list)) return undefined;
  const seen = new Set<string>();
  const list: HandSheet[] = [];
  for (const s of o.list.slice(0, MAX_SHEETS) as Partial<HandSheet>[]) {
    if (!s || typeof s.id !== 'string' || !s.id || seen.has(s.id) || !isHex(s.ground) || !fin(s.seed)) continue;
    seen.add(s.id);
    const flecks = (Array.isArray(s.flecks) ? s.flecks : []).filter((f) => f && isHex(f.c) && fin(f.share) && f.share >= 0).slice(0, MAX_FLECKS).map((f) => ({ c: f.c, share: f.share }));
    list.push({ id: s.id, seed: s.seed >>> 0, skill: fin(s.skill) ? Math.min(1, Math.max(0, s.skill)) : 0.5, ground: s.ground, flecks, x: fin(s.x) ? s.x : 0, y: fin(s.y) ? s.y : 0 });
  }
  return list.length ? { v: 1, list } : undefined;
}
