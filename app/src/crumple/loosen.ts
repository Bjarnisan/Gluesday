/**
 * What comes off a crumpled card. No list and no dice decide it: every spot of every piece holds or lets go by the glue that is
 * really there (kind, how much, dried or not) against how sharply the paper was bent at that very spot in the ball; what is left of
 * the hold decides whether the piece stays, hangs from its last glue, or falls. Skill counts only through the glue it put there.
 * Pure.
 */
import { mulberry } from './sim';

export interface Spot {
  /** Card mm, origin top left, y down. */
  x: number;
  y: number;
  /** 0 no glue .. 1 set hot glue all over: strength of the glue x how much of it is on this spot x how far it has dried. */
  grip: number;
  /** What it is stuck to: a piece (its key), or null = the card. */
  on: string | null;
}
export interface StuckPiece {
  /** One per piece that can come off by itself: a letter, or a whole layer. */
  key: string;
  /** 0 limp .. 1 stiff: stiff paper does not follow a bend, it springs off. */
  stiff: number;
  /** mm² of one spot. */
  cell: number;
  spots: Spot[];
}
export type Fate =
  | { is: 'stays'; lost: number }
  /** Turned about (px, py) (card mm) by `turn` rad and pulled away a little; `lost` = share of its glue that gave way. */
  | { is: 'hangs'; lost: number; px: number; py: number; turn: number; dx: number; dy: number }
  | { is: 'falls'; lost: number }
  /** Still stuck to a piece that hangs or falls: goes where that one goes. */
  | { is: 'goes along'; lost: number; with: string };

/** The bend (rad) at which a spot lets go: nearly at once without glue, never for hot glue in a paper ball. */
export const holdsUpTo = (grip: number, stiff: number): number => (grip <= 0.004 ? 0 : (0.35 + 4.6 * grip) / (0.75 + 0.5 * stiff));

/** What still holds must carry the piece: this much glue (grip x mm²), and this much for its size; less, and it falls. */
const CARRY_MM2 = 1.2;
const CARRY_SHARE = 0.006;
/** Below this share left, and off its middle, it hangs. */
const HANG_SHARE = 0.32;

export function loosen(pieces: readonly StuckPiece[], bendAt: (x: number, y: number) => number, seed: number): Map<string, Fate> {
  const out = new Map<string, Fate>();
  const rnd = mulberry(seed);
  // from the card upwards, so what a piece lies on is known before it is
  for (const p of pieces) {
    const roll = [rnd(), rnd(), rnd()];
    const n = p.spots.length;
    if (!n) continue;
    const held = p.spots.filter((s) => bendAt(s.x, s.y) < holdsUpTo(s.grip, p.stiff));
    const lost = 1 - held.length / n;
    const enough = (grip: number) => grip >= n * CARRY_SHARE && grip * p.cell >= CARRY_MM2;
    // where the hold that is left leads: to the card, or to a piece that itself has come away
    const by = new Map<string | null, number>();
    for (const s of held) {
      let on = s.on;
      for (let f = on && out.get(on); f && f.is !== 'hangs' && f.is !== 'falls'; f = on && out.get(on)) on = f.is === 'goes along' ? f.with : null;
      by.set(on, (by.get(on) ?? 0) + s.grip);
    }
    const firm = by.get(null) ?? 0;
    const [away, most] = [...by].filter(([k]) => k !== null).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    if (away !== null && enough(most) && most > firm) {
      out.set(p.key, { is: 'goes along', lost, with: away });
      continue;
    }
    if (!enough(firm)) {
      out.set(p.key, { is: 'falls', lost: 1 });
      continue;
    }
    let cx = 0, cy = 0, px = 0, py = 0;
    for (const s of p.spots) (cx += s.x / n), (cy += s.y / n);
    for (const s of held) (px += s.x / held.length), (py += s.y / held.length);
    let size = 0, spread = 0;
    for (const s of p.spots) size += ((s.x - cx) ** 2 + (s.y - cy) ** 2) / n;
    for (const s of held) spread += ((s.x - px) ** 2 + (s.y - py) ** 2) / held.length;
    size = Math.sqrt(size) || 1;
    spread = Math.sqrt(spread);
    const off = Math.hypot(px - cx, py - cy) / size;
    // held at one side only: it can turn about that spot, the more the smaller the spot is (a blob of hot glue does not let it)
    const mean = held.reduce((q, s) => q + s.grip, 0) / held.length;
    if (mean < 0.95 && 1 - lost < HANG_SHARE && off + (HANG_SHARE - (1 - lost)) * 1.5 > 0.3) {
      const free = Math.max(0, 1 - spread / size);
      const turn = (roll[0] < 0.5 ? -1 : 1) * (0.06 + 0.5 * free * (0.4 + 0.6 * roll[1]));
      const pull = 0.6 * free;
      out.set(p.key, { is: 'hangs', lost, px, py, turn, dx: (roll[2] - 0.5) * 2 * pull, dy: pull });
      continue;
    }
    out.set(p.key, { is: 'stays', lost });
  }
  return out;
}

/** The sharpest bend near each place of the card (rad), from what every hinge of the sheet went through in the ball. */
export function bendField(s: { w: number; h: number; mat: ArrayLike<number>; bend: ArrayLike<number>; peak: ArrayLike<number> }): (x: number, y: number) => number {
  const STEP = 1.5, REACH = 2.6;
  const W = Math.ceil(s.w / STEP) + 1, H = Math.ceil(s.h / STEP) + 1;
  const f = new Float32Array(W * H);
  for (let k = 0; k < s.peak.length; k++) {
    const a = s.bend[k * 4 + 2], b = s.bend[k * 4 + 3];
    const x = (s.mat[a * 2] + s.mat[b * 2]) / 2 + s.w / 2, y = s.h / 2 - (s.mat[a * 2 + 1] + s.mat[b * 2 + 1]) / 2;
    const v = Math.abs(s.peak[k]);
    for (let j = Math.max(0, Math.ceil((y - REACH) / STEP)); j <= Math.min(H - 1, Math.floor((y + REACH) / STEP)); j++)
      for (let i = Math.max(0, Math.ceil((x - REACH) / STEP)); i <= Math.min(W - 1, Math.floor((x + REACH) / STEP)); i++) {
        const q = v * (1 - 0.6 * (((i * STEP - x) ** 2 + (j * STEP - y) ** 2) / (REACH * REACH)));
        if (q > f[j * W + i]) f[j * W + i] = q;
      }
  }
  return (x, y) => f[Math.min(H - 1, Math.max(0, Math.round(y / STEP))) * W + Math.min(W - 1, Math.max(0, Math.round(x / STEP)))];
}
