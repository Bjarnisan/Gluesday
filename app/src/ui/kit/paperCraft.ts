/**
 * How crooked the paper of a control may be (UI-06 to UI-09), and the CSS variables that carry it.
 *
 * A control has two parts: its BOX (hit area, label, focus ring), which never moves, turns or gets a filter, and its PAPER, one
 * ::before layer behind the label that is cut, tilted, lifted and pressed (paper.css).
 *
 * Four custom properties scale the hand-made look for a whole subtree (set them on <html> for the app). Their defaults, declared
 * in paper.css, are today's look:
 *   --pk-tilt       1    how far papers are turned (0 = dead straight, 2 = twice as crooked)
 *   --pk-rough      1    how uneven a cut edge is (0 = machine straight)
 *   --pk-offset     0px  how far a paper may sit off its control's box, in px
 *   --pk-tape-mess  1    how crooked and ragged tape is (0 = perfectly neat)
 * Whatever they are set to, the caps in CRAFT_LIMITS hold: they are part of the CSS expressions, not of the caller.
 */
import { hash32 } from './paperGeometry';

export const CRAFT_LIMITS = {
  /** Tilt cap in degrees of the smallest and of the widest controls (tiltCap() goes from one to the other). */
  tiltSmall: 4,
  tiltWide: 0.66,
  /** A paper's offset from its control's box, px. */
  offset: 1.5,
  /** How deep an uneven chip edge may cut in, px. */
  edgeAmp: 5,
  /** How deep a scissor stop-notch may cut in, px. */
  snip: 1.6,
  /** The most the paper under a label may move, px. */
  paperTravel: 4.5,
  /** The most a label may move, px (in this kit it does not move at all). */
  labelTravel: 1,
} as const;

/** The largest tilt (degrees) for a paper about `width` px wide: wide papers turn less, so their ends never travel far. */
export function tiltCap(width: number): number {
  return Math.min(CRAFT_LIMITS.tiltSmall, Math.max(CRAFT_LIMITS.tiltWide, 120 / Math.max(1, width)));
}

/** An edge depth of `px` that follows --pk-rough and stops at the cap. */
export function roughPx(px: number, cap: number = CRAFT_LIMITS.edgeAmp): string {
  return px < 0.05 ? '0px' : `min(${cap}px,${px.toFixed(1)}px*var(--pk-rough,1))`;
}

/**
 * The outline of a hand-cut chip as a border-radius: with `corner-shape: bevel` every corner becomes one straight, slightly slanted
 * snip that runs about halfway along one side (where corner-shape is missing the sides bow a little instead). Unlike a clip-path the
 * box-shadow follows it, so paper edge, thickness and shadow are one cheap layer, and it fits any size without measuring.
 */
export function chipRadius(seed: number, amp = 2.2): string {
  const h: string[] = [];
  const v: string[] = [];
  for (let i = 0; i < 4; i++) {
    const depth = roughPx((0.35 + 0.65 * hash32(seed, 20 + i)) * amp);
    const run = `${(28 + hash32(seed, 30 + i) * 20).toFixed(0)}%`;
    const along = hash32(seed, 40 + i) < 0.6; // the snip runs along the horizontal side, else along the vertical one
    h.push(along ? run : depth);
    v.push(along ? depth : run);
  }
  return `${h.join(' ')} / ${v.join(' ')}`;
}

/**
 * CSS variables of one control's paper: its outline, its own tilt (scaled by --pk-tilt and capped in paper.css) and its direction
 * of offset (a unit, scaled by --pk-offset). `width` is the control's rough width in px, for the tilt cap.
 */
export function paperVars(seed: number, amp: number, maxRotDeg = 0.9, width = 100): React.CSSProperties {
  const unit = (i: number) => ((hash32(seed, i) - 0.5) * 2).toFixed(2);
  return {
    ['--chip-r' as string]: chipRadius(seed, amp),
    ['--chip-rot' as string]: `${((hash32(seed, 99) - 0.5) * 2 * maxRotDeg).toFixed(2)}deg`,
    ['--chip-cap' as string]: `${tiltCap(width).toFixed(2)}deg`,
    ['--chip-ox' as string]: unit(97),
    ['--chip-oy' as string]: unit(98),
  } as React.CSSProperties;
}
