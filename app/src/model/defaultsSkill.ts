/**
 * The skill seam of the NEW-CARD defaults (render defaults design, section C). Defaults are "a bit skill
 * dependent": lower skill = a cheaper or more careless capture (more noise, vignette, glare, corner softness,
 * heavier phone processing, more grain and dust); higher = cleaner. Never more than a very subtle blur at any skill.
 *
 * Skill does NOT change: depthOfField, focus, scanner depthBlur (the blur policy), flash, white balance, framing /
 * tilt / handheld, halation, fade, format, film stock, scanner kind, sharpening, lights, room, mood, table or paper.
 * No tool is ever gated by skill.
 *
 * Where it is read (only these three places; nothing reads skill at render time):
 *   - createProject (model/factory.ts),
 *   - applyStyle (model/factory.ts: the old style's scene at the project's skill, the new one at the new skill),
 *   - "Camera to style" / "Scene to style" (resetScene -> styleScene(styleId), whose skill defaults to this seam).
 *
 * Pure functions of (styleId, skill): rounded to 3 decimals with a fixed tie rule, clamped, no randomness.
 * Imports only ./capture, ./skill and ./styleIds.
 */
import { DEFAULT_CAPTURE } from './capture';
import { SKILL_LADDER } from './skill';
import { DEFAULT_STYLE_ID, STYLE_SKILL } from './styleIds';

type CaptureSettings = typeof DEFAULT_CAPTURE;

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const clamp01 = (v: number): number => clamp(v, 0, 1);

/** Rounds to 3 decimals; the +1e-6 makes ties (x.xxx5) round the same way every time. */
export const round3 = (v: number): number => Math.round(v * 1000 + 1e-6) / 1000;

/**
 * Ladder skill 0..1 that NEW-CARD defaults are made for (Daycare 0 .. Weekend crafter 0.5 .. God-like 1).
 * Today: the style's own skill (STYLE_SKILL; unknown ids use the default style's), clamped and rounded.
 * When the maker skill mixer lands, ONLY this body changes: `return readMakerSkill(p.maker, p.styleId).value`.
 */
export function defaultsSkill(p: { styleId: string; maker?: unknown }): number {
  const own = (STYLE_SKILL as Readonly<Record<string, number | undefined>>)[p.styleId] ?? STYLE_SKILL[DEFAULT_STYLE_ID];
  return round3(clamp01(own));
}

/** The generic blocks' anchor skill: Weekend crafter, read from the ladder (model/skill.ts), never hard-coded. */
export const DEFAULTS_ANCHOR_SKILL: number = (SKILL_LADDER.find((s) => s.id === 'weekend') ?? SKILL_LADDER[2]).value;

export type NudgeField =
  | 'camera.noise'
  | 'camera.vignette'
  | 'camera.glow'
  | 'camera.lens'
  | 'phone.processing'
  | 'phone.lowLight'
  | 'phone.vignette'
  | 'film.grain'
  | 'film.vignette'
  | 'scanner.dust'
  | 'scanner.noise'
  | 'clean.vignette'
  | 'clean.grain';

/**
 * Change per unit of ladder skill, and the clamp every nudged value stays in (design table C.2). The clamps keep
 * every skill inside the blur and tone gates: lens at most .12 (corner softness at export scale 2), phone processing
 * at most .30 (its noise reduction erases paper texture), glow at most .20 (veiling glare).
 */
export const SKILL_NUDGES: Readonly<Record<NudgeField, { slope: number; lo: number; hi: number }>> = {
  'camera.noise': { slope: -0.2, lo: 0.05, hi: 0.3 },
  'camera.vignette': { slope: -0.2, lo: 0.03, hi: 0.3 },
  'camera.glow': { slope: -0.08, lo: 0.06, hi: 0.2 },
  'camera.lens': { slope: -0.08, lo: 0.04, hi: 0.12 },
  'phone.processing': { slope: -0.1, lo: 0.15, hi: 0.3 },
  'phone.lowLight': { slope: -0.08, lo: 0, hi: 0.15 },
  'phone.vignette': { slope: -0.08, lo: 0, hi: 0.15 },
  'film.grain': { slope: -0.16, lo: 0.25, hi: 0.55 },
  'film.vignette': { slope: -0.16, lo: 0.1, hi: 0.45 },
  'scanner.dust': { slope: -0.12, lo: 0.03, hi: 0.2 },
  'scanner.noise': { slope: -0.08, lo: 0.05, hi: 0.3 },
  'clean.vignette': { slope: -0.04, lo: 0, hi: 0.06 },
  'clean.grain': { slope: -0.04, lo: 0, hi: 0.06 },
};

export const NUDGE_FIELDS: readonly NudgeField[] = Object.keys(SKILL_NUDGES) as NudgeField[];

/** Fields captureDefaults nudges: all but clean.* (the generic Clean block IS the reference: always 0 / 0). */
export const GENERIC_NUDGE_FIELDS: readonly NudgeField[] = NUDGE_FIELDS.filter((f) => !f.startsWith('clean.'));

export function isNudgeField(f: string): f is NudgeField {
  return Object.prototype.hasOwnProperty.call(SKILL_NUDGES, f);
}

/** The value of `field` at skill `s`, for an anchor value made for skill `s0`: clamp(round3(anchor + slope (s - s0))). */
export function nudge(field: NudgeField, anchor: number, s: number, s0: number): number {
  const n = SKILL_NUDGES[field];
  return clamp(round3(anchor + n.slope * (s - s0)), n.lo, n.hi);
}

type Block = Record<string, unknown>;
const splitField = (f: NudgeField): [keyof CaptureSettings, string] => {
  const i = f.indexOf('.');
  return [f.slice(0, i) as keyof CaptureSettings, f.slice(i + 1)];
};

const genericMemo = new Map<number, CaptureSettings>();
/**
 * The generic blocks at ladder skill `s` (what a mode falls back to when it is picked in the Camera section of a new
 * card): DEFAULT_CAPTURE with every GENERIC_NUDGE_FIELDS field nudged from its DEFAULT value, anchored at
 * DEFAULTS_ANCHOR_SKILL. captureDefaults(DEFAULTS_ANCHOR_SKILL) deep-equals DEFAULT_CAPTURE (which stays the
 * normalizeCapture fallback for files). A shared constant per rounded skill: callers that store it deep-copy it.
 */
export function captureDefaults(s: number): CaptureSettings {
  const sk = round3(clamp01(Number.isFinite(s) ? s : DEFAULTS_ANCHOR_SKILL));
  const hit = genericMemo.get(sk);
  if (hit) return hit;
  const c = structuredClone(DEFAULT_CAPTURE);
  for (const f of GENERIC_NUDGE_FIELDS) {
    const [b, k] = splitField(f);
    const block = c[b] as unknown as Block;
    block[k] = nudge(f, (DEFAULT_CAPTURE[b] as unknown as Block)[k] as number, sk, DEFAULTS_ANCHOR_SKILL);
  }
  genericMemo.set(sk, c);
  return c;
}
