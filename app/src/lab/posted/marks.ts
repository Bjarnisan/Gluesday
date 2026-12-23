/**
 * The marks a real journey through the post leaves on a card, as plain data: the stages and their captions, the
 * four-state sorting barcode a machine sprays on, and the perforated edge of a stamp. Pure, mm and seconds.
 */
import { rng } from '../kit/math';

export interface Stage {
  key: 'written' | 'stamped' | 'cancelled' | 'sorted' | 'bag' | 'delivered';
  from: number;
  to: number;
  caption: string;
}

export const STAGES: readonly Stage[] = [
  { key: 'written', from: 0.3, to: 2.8, caption: 'Written by hand' },
  { key: 'stamped', from: 2.9, to: 4.2, caption: 'Stamped' },
  { key: 'cancelled', from: 4.3, to: 5.9, caption: 'Cancelled at Little Hollow, 23 Dec' },
  { key: 'sorted', from: 6.0, to: 7.7, caption: 'Sorted by machine' },
  { key: 'bag', from: 7.8, to: 10.3, caption: 'Three days in a sack' },
  { key: 'delivered', from: 10.4, to: 14, caption: 'Delivered, 27 Dec' },
];

export function stageAt(t: number): Stage | null {
  return STAGES.find((s) => t >= s.from && t < s.to) ?? null;
}

/** 0 full bar, 1 ascender, 2 descender, 3 tracker: the four states of a postal barcode. */
export type BarState = 0 | 1 | 2 | 3;

/** `count` bars for a routing code, the same for the same text. Starts and ends with a full bar, as the readers want. */
export function barcode(text: string, count = 63): BarState[] {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  const r = rng(h);
  const bars: BarState[] = [];
  for (let i = 0; i < count; i++) bars.push(i === 0 || i === count - 1 ? 0 : (Math.floor(r() * 4) as BarState));
  return bars;
}

/** Top and bottom of a bar (mm, y down) for a bar of state s, centred on the tracker band. */
export function barSpan(s: BarState, full = 5.2): [number, number] {
  const half = full / 2, tr = full * 0.18;
  switch (s) {
    case 0:
      return [-half, half];
    case 1:
      return [-half, tr];
    case 2:
      return [-tr, half];
    case 3:
      return [-tr, tr];
  }
}

/**
 * Outline of a stamp w x h (centred) whose edges are bitten by perforation holes of radius r every `pitch` mm: a
 * closed list of points, running clockwise on screen.
 */
export function perforated(w: number, h: number, pitch: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  const side = (ax: number, ay: number, bx: number, by: number) => {
    const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
    // inward normal of a clockwise outline with y down is (-uy, ux)
    const nx = -uy, ny = ux;
    const n = Math.max(1, Math.round(len / pitch)), step = len / n;
    pts.push([ax, ay]);
    for (let i = 0; i < n; i++) {
      const cx = ax + ux * (i + 0.5) * step, cy = ay + uy * (i + 0.5) * step;
      for (let k = 0; k <= 8; k++) {
        const a = Math.PI * (k / 8);
        // a half circle dipping inward from the edge
        const along = -Math.cos(a) * r, into = Math.sin(a) * r;
        pts.push([cx + ux * along + nx * into, cy + uy * along + ny * into]);
      }
    }
  };
  side(-w / 2, -h / 2, w / 2, -h / 2);
  side(w / 2, -h / 2, w / 2, h / 2);
  side(w / 2, h / 2, -w / 2, h / 2);
  side(-w / 2, h / 2, -w / 2, -h / 2);
  return pts;
}
