/**
 * How the desk gets from one state to the next (DOC-194, DOC-202). Pure: two scenes and a time give the scene to draw. The
 * project already holds the end state when a motion starts, so nothing waits for it: a new edit simply shows the end.
 */
import type { Desk, DeskScene, PlacedScrap } from '../types';

/** tidy: stacking and heaping. clean: swept off the desk. fader: the skill moved. land: new scraps. snap: just show it. */
export type MotionKind = 'tidy' | 'clean' | 'fader' | 'land' | 'snap';

export const MOTION_MS: Readonly<Record<MotionKind, number>> = { tidy: 520, clean: 600, fader: 380, land: 160, snap: 0 };
/** With reduced motion nothing travels: the old desk fades into the new one. */
export const REDUCED_MS = 150;

/** What happened, read off the two desks. */
export function motionKind(prev: Desk | undefined, next: Desk | undefined): MotionKind {
  if (prev === next) return 'fader'; // (same log: the skill, the hand or the card changed)
  const a = prev?.events ?? [], b = next?.events ?? [];
  if (a.length && !b.length) return 'clean';
  if (b.length && a.length === b.length && a.every((e, i) => e.id === b[i].id && e.sd === b[i].sd)) return (next?.tidy ?? 0) !== (prev?.tidy ?? 0) ? 'tidy' : 'fader';
  const last = a[a.length - 1];
  return b.length > a.length && (!last || b.some((e) => e.id === last.id && e.sd === last.sd)) ? 'land' : 'snap';
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (t: number): number => (t > 0 ? (t < 1 ? t : 1) : 0);

/** Does the straight way from one place to another lead over the card or the empty ring? */
export function crossesCard(a: { x: number; y: number }, b: { x: number; y: number }, s: Pick<DeskScene, 'card' | 'clearMm'>): boolean {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [
    [a.x, b.x - a.x, -s.clearMm, s.card.w + s.clearMm],
    [a.y, b.y - a.y, -s.clearMm, s.card.h + s.clearMm],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    const u = (lo - p) / d, v = (hi - p) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 < t1;
}

/** Shortest way round between two angles. */
const turn = (a: number, b: number): number => {
  const d = (b - a) % (2 * Math.PI);
  return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d;
};

const faded = (s: PlacedScrap, k: number): PlacedScrap => ({ ...s, alpha: (s.alpha ?? 1) * k });

/** The desk at `t` (0..1) of a motion. t >= 1 gives `to` itself. `sweep`: the share of `clean` in which the brush passes from one side to the other. */
export function between(from: DeskScene, to: DeskScene, kind: MotionKind, t: number, reduced = false, sweep = 0.22): DeskScene {
  if (!(t < 1) || kind === 'snap') return to;
  const k = clamp(t);
  if (reduced) return { ...to, scraps: [...from.scraps.map((s) => faded(s, 1 - k)), ...to.scraps.map((s) => faded(s, k))] };
  const was = new Map(from.scraps.map((s) => [s.key, s] as const));
  const scraps: PlacedScrap[] = [];
  if (kind === 'clean') {
    // one sweep of the brush, starting on the side of the other hand; everything goes straight off the desk, never over the card
    const { w, h } = to.card;
    const span = w * 3;
    for (const s of from.scraps) {
      const [cx, cy] = s.discs?.length ? [s.discs[0][0], s.discs[0][1]] : [s.x, s.y];
      const lag = sweep * clamp(((to.hand === 'right' ? cx : w - cx) + w) / span);
      const q = clamp((k - lag) / (1 - sweep));
      const go = q * q * Math.max(w, h) * 1.4;
      const out = [-cx, cx - w, -cy, cy - h];
      const side = out.indexOf(Math.max(...out));
      const dx = side === 0 ? -go : side === 1 ? go : 0, dy = side === 2 ? -go : side === 3 ? go : 0;
      if (s.discs) scraps.push(faded(s, 1 - q)); // (wiped off)
      else scraps.push({ ...faded(s, 1 - q ** 4), x: s.x + dx, y: s.y + dy, rot: s.rot + q * q * ((s.seed % 100) / 50 - 1) * 1.5 });
    }
    return { ...to, scraps };
  }
  const e = ease(k);
  const now = new Set<string>();
  for (const s of to.scraps) {
    now.add(s.key);
    const o = was.get(s.key);
    if (!o) scraps.push(faded(s, k));
    else if (kind === 'land') scraps.push(s);
    else if (s.discs) {
      // glitter that is swept up fades, the rest does not move
      const kept = s.discs.length, had = o.discs?.length ?? 0;
      if (had > kept) scraps.push(faded({ ...s, key: `${s.key}~`, discs: o.discs!.slice(kept) }, 1 - k));
      scraps.push(s);
    } else if (crossesCard(o, s, to)) {
      // it would have to fly over the card: it goes here and comes there
      scraps.push(k < 0.5 ? faded(o, 1 - 2 * k) : faded(s, 2 * k - 1));
    } else scraps.push({ ...s, x: o.x + (s.x - o.x) * e, y: o.y + (s.y - o.y) * e, rot: o.rot + turn(o.rot, s.rot) * e, faceDown: k < 0.5 ? o.faceDown : s.faceDown });
  }
  for (const o of from.scraps) if (!now.has(o.key)) scraps.push(faded(o, 1 - k));
  return { ...to, scraps };
}
