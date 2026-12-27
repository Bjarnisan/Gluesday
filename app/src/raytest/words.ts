/** The text of the speed test: what the chip is and how fast it was. Nothing of the person, their cards or their folders is in it. */
import type { Quality } from '../raytrace/quality';
import type { Way } from '../raytrace/search';

/** What is compared: before and now. In photos the walks inside the paper are made ahead as well (raytrace/walks.ts), which gives other grains of noise, so 'new' is there to compare the pictures by. */
export const WAYS: Record<Quality, readonly Way[]> = { live: ['old', 'new'], photo: ['old', 'new', 'ahead'] };
export type Speeds = Record<'old' | 'new', number> & { ahead?: number };

export interface Line {
  card: string;
  view: Quality;
  speed: Speeds;
  /** The largest difference between the pictures of the old and the new way; white paper is about 1. */
  apart: number;
}
export interface Chip {
  name: string;
  features: readonly string[];
  limits: Readonly<Record<string, number>>;
}
export interface Told {
  build: string;
  browser: string;
  chip: Chip;
  /** How long the graphics driver took to get ready, ms. */
  start: Partial<Record<Quality, number>>;
  lines: readonly Line[];
}

export const VIEW: Record<Quality, string> = { live: 'live view', photo: 'photo' };
/** What the ray tracer could make use of one day. */
const FEATURES = ['shader-f16', 'subgroups', 'timestamp-query'];
export const LIMITS = { maxComputeWorkgroupStorageSize: 'workgroup memory', maxComputeInvocationsPerWorkgroup: 'dots in a workgroup', maxStorageBufferBindingSize: 'largest buffer', maxStorageBuffersPerShaderStage: 'buffers' } as const;

const number = (x: number): string => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));

/** The speed of the way the program works. */
const nowOf = (s: Speeds): number => s.ahead ?? s.new;

/** "Example card, live view: 42.0 million dots a second, 1.35 times as fast as before (31.1)" */
export const lineText = (l: Line): string => `${l.card}, ${VIEW[l.view]}: ${number(nowOf(l.speed))} million dots a second, ${(nowOf(l.speed) / l.speed.old).toFixed(2)} times as fast as before (${number(l.speed.old)})`;

export function reportOf(t: Told): string {
  const worst = Math.max(0, ...t.lines.map((l) => l.apart));
  return [
    'Gluesday ray tracing speed test',
    `Gluesday ${t.build}`,
    `Browser: ${t.browser}`,
    `Graphics chip: ${t.chip.name || 'not told'}`,
    `It offers: ${FEATURES.map((f) => `${f} ${t.chip.features.includes(f) ? 'yes' : 'no'}`).join(', ')}`,
    `Limits: ${Object.entries(LIMITS).map(([k, w]) => `${w} ${t.chip.limits[k] ?? '?'}`).join(', ')}`,
    ...(['live', 'photo'] as const).flatMap((q) => (t.start[q] === undefined ? [] : [`Getting ready, ${VIEW[q]}: ${(t.start[q] / 1000).toFixed(1)} s`])),
    ...(t.lines.length ? ['', ...t.lines.map(lineText), '', worst === 0 ? 'The old and the new search gave exactly the same pictures.' : `Largest difference between the old and the new search: ${worst.toExponential(1)} (white paper is 1)`] : []),
  ].join('\n');
}
