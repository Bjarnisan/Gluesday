/**
 * UI craft: how well made the app's own paper looks, from the card's master skill (SKL-50 to SKL-59). Pure: no store, no DOM.
 *
 *   uiSkillOf(...)      which skill the interface follows: the open card, a pinned level, or a fallback with no card
 *   craftValues(skill)  that skill as named amounts, each one a monotonic curve through the five ladder levels
 *   CRAFT_VARS          the ONE list of the CSS custom properties made from them (name, unit, what a style does with it)
 *   craftCssVars(...)   the properties and their values, ready for the app root
 *
 * Weekend crafter is the look the app had before this existed: there every multiplier is exactly 1 and every added
 * flaw exactly 0, so a style written as `calc(var(--chip-rot) * var(--craft-tilt))` changes nothing at that level.
 * God-like makes no mistakes at all: every flaw is 0; only the paper's own fine edge is left.
 *
 * These are looks only. No amount here may be used for a box, a margin, a font, a font size or letter spacing: labels
 * keep their lettering and nothing that can be clicked ever moves (SKL-56, SKL-58).
 */
import { SKILL_LADDER } from '../../model/skill';

/** The interface's level with no card open and none remembered: Master paper artist (SKL-52). */
export const DEFAULT_UI_SKILL = 0.75;
/** The level that looks like the app always did: Weekend crafter (SKL-55). */
export const TODAY_LOOK_SKILL = 0.5;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const isSkill = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Who the interface is made by: the maker of the open card, or always the same level. */
export type CraftSource = { by: 'card' } | { by: 'fixed'; skill: number };

/**
 * The skill the interface follows. `card`: the open card's master skill (null = no card open). `last`: the last card's,
 * remembered. A pinned level beats both; with nothing to go on it is DEFAULT_UI_SKILL.
 */
export function uiSkillOf(o: { source: CraftSource; card: number | null; last?: number | null }): number {
  if (o.source.by === 'fixed' && isSkill(o.source.skill)) return clamp01(o.source.skill);
  if (isSkill(o.card)) return clamp01(o.card);
  if (isSkill(o.last)) return clamp01(o.last);
  return DEFAULT_UI_SKILL;
}

type Unit = '' | 'deg' | 'px';
/**
 * When an amount may change:
 *  - 'live': also while the skill slider is being dragged (ink, marks, shadows: nothing changes shape). They stand
 *    on <body> and are not inherited (craftRuntime.ts, craftStyleText): written on <html>, or inherited, each step of the drag made the
 *    browser work out the style of the whole page anew (40 to 70 ms), though nothing reads them yet. Who comes to use one gives it to
 *    the elements that need it, not to all;
 *  - 'cut': only once the slider is let go (tilt, edges, tape: the paper is cut again).
 */
type When = 'live' | 'cut';

interface Def {
  css: `--craft-${string}`;
  unit: Unit;
  when: When;
  /** The amount at Daycare, Kindergarten, Weekend crafter, Master paper artist and God-like. */
  at: readonly [number, number, number, number, number];
  /** What a style does with it. */
  use: string;
}

const DEFS = {
  // --- how straight things lie
  tilt: { css: '--craft-tilt', unit: '', when: 'cut', at: [2.6, 1.7, 1, 0.4, 0], use: "Multiply a paper face's own small angle by this" },
  offset: { css: '--craft-offset', unit: 'px', when: 'cut', at: [2, 1, 0, 0, 0], use: 'How far a paper face may sit off its place; multiply by a fixed -1..1 per piece' },
  // --- how well the edges are cut
  edge: { css: '--craft-edge', unit: '', when: 'cut', at: [2.4, 1.6, 1, 0.5, 0.15], use: "Multiply an outline's roughness by this" },
  edgeAlong: { css: '--craft-edge-along', unit: '', when: 'cut', at: [1.5, 1.25, 1, 0.5, 0.15], use: "Like --craft-edge, for edges that run along the paper's grain (top and bottom): straighter at low skill" },
  edgeAcross: { css: '--craft-edge-across', unit: '', when: 'cut', at: [3.2, 1.95, 1, 0.5, 0.15], use: "Like --craft-edge, for edges across the paper's grain (left and right): rougher at low skill" },
  notch: { css: '--craft-notch', unit: '', when: 'cut', at: [1, 0.45, 0, 0, 0], use: 'Depth of the small snips scissors leave at the corners, 0 = none' },
  // --- tape
  tapeNeatness: { css: '--craft-tape-neatness', unit: '', when: 'cut', at: [0, 0.25, 0.5, 0.8, 1], use: 'How neat the tape is, 0 = crumpled and torn off, 1 = cut square and pressed flat' },
  tapeTilt: { css: '--craft-tape-tilt', unit: '', when: 'cut', at: [2.6, 1.7, 1, 0.4, 0], use: "Multiply a tape strip's own small angle by this" },
  tapeExtra: { css: '--craft-tape-extra', unit: '', when: 'cut', at: [1, 0.5, 0, 0, 0], use: 'Opacity of the extra strips a child would add' },
  tapeShow: { css: '--craft-tape-show', unit: '', when: 'cut', at: [1, 1, 1, 1, 0], use: 'Opacity of the ordinary strips; 0 = held by hidden adhesive' },
  corners: { css: '--craft-corners', unit: '', when: 'cut', at: [0, 0, 0, 0, 1], use: 'Opacity of paper photo corners on dialogs, in place of tape' },
  // --- lettering (the font, its size and its spacing never change)
  labelTilt: { css: '--craft-label-tilt', unit: 'deg', when: 'cut', at: [1.1, 0.5, 0, 0, 0], use: 'Slight turn of a label, as a transform; multiply by a fixed -1..1 per piece' },
  labelShift: { css: '--craft-label-shift', unit: 'px', when: 'cut', at: [1, 0.5, 0, 0, 0], use: 'Slight up or down of a label, as a transform; multiply by a fixed -1..1 per piece' },
  labelStroke: { css: '--craft-label-stroke', unit: 'px', when: 'cut', at: [0.4, 0.2, 0, 0, 0], use: 'Heavier pen: -webkit-text-stroke-width (does not change the width of the text)' },
  // --- what handling leaves behind
  inkMottle: { css: '--craft-ink-mottle', unit: '', when: 'live', at: [0.3, 0.14, 0, 0, 0], use: 'How blotchy marker ink is, 0 = even' },
  smudge: { css: '--craft-smudge', unit: '', when: 'live', at: [1, 0.4, 0, 0, 0], use: 'Opacity of fingerprints and glue smudges on big sheets' },
  shadowUneven: { css: '--craft-shadow-uneven', unit: '', when: 'live', at: [1, 0.5, 0, 0, 0], use: 'How uneven the shadow under a paper is, 0 = even' },
  lift: { css: '--craft-lift', unit: '', when: 'live', at: [1.7, 1.3, 1, 0.75, 0.5], use: 'Multiply the shadow length by this: badly stuck paper stands off, well pressed paper lies flat' },
} as const satisfies Record<string, Def>;

/** The name of one craft amount. */
export type CraftKnob = keyof typeof DEFS;
export type CraftValues = Readonly<Record<CraftKnob, number>>;
export const CRAFT_KNOBS = Object.keys(DEFS) as CraftKnob[];

/** The skill itself, for the rare style that needs its own curve. */
export const CRAFT_SKILL_VAR = '--craft-skill';
/** The easing of paper motion. Only the easing follows skill, never how long anything takes (UI-32). */
export const CRAFT_EASE_VAR = '--craft-ease';

export interface CraftVar {
  /** The CSS custom property on the app root. */
  name: `--craft-${string}`;
  knob: CraftKnob | 'skill' | 'ease';
  unit: Unit;
  when: When;
  /** The value at Weekend crafter, which is also what an unset property falls back to. */
  today: string;
  use: string;
}

/**
 * EVERY craft property on the app root, in one list. Kit styles read these and nothing else about skill. They are
 * registered with the browser, so `var(--craft-tilt)` always has a value even before the first card is read.
 */
export const CRAFT_VARS: readonly CraftVar[] = [
  { name: CRAFT_SKILL_VAR, knob: 'skill', unit: '', when: 'cut', today: String(TODAY_LOOK_SKILL), use: 'The skill itself, from 0 (lowest level) to 1 (highest). Prefer the amounts below' },
  ...CRAFT_KNOBS.map((k): CraftVar => ({ name: DEFS[k].css, knob: k, unit: DEFS[k].unit, when: DEFS[k].when, today: `${DEFS[k].at[2]}${DEFS[k].unit}`, use: DEFS[k].use })),
  { name: CRAFT_EASE_VAR, knob: 'ease', unit: '', when: 'cut', today: craftEase(TODAY_LOOK_SKILL), use: 'Easing for paper motion: jerky stop-motion at the lowest level, smooth from the middle level up' },
];

/** The amounts at a skill: straight lines between the five levels, so each one only ever goes one way. */
export function craftValues(skill: number): CraftValues {
  const x = clamp01(isSkill(skill) ? skill : DEFAULT_UI_SKILL) * (SKILL_LADDER.length - 1);
  const i = Math.min(SKILL_LADDER.length - 2, Math.floor(x));
  const t = x - i;
  const out = {} as Record<CraftKnob, number>;
  for (const k of CRAFT_KNOBS) {
    const at = DEFS[k].at;
    out[k] = Math.round((at[i] + (at[i + 1] - at[i]) * t) * 1e4) / 1e4;
  }
  return out;
}

/** The easing at a skill: a few held frames in small hands, the kit's own smooth curve from Weekend crafter up. */
export function craftEase(skill: number): string {
  const s = clamp01(isSkill(skill) ? skill : DEFAULT_UI_SKILL);
  if (s < 0.125) return 'steps(5, end)';
  if (s < 0.375) return 'steps(9, end)';
  return 'cubic-bezier(0.2, 0.8, 0.3, 1)';
}

/**
 * The paper controls' own four inputs (kit/paperCraft.ts), made from the amounts above: this is where skill reaches what
 * is really drawn. At Weekend crafter they are the kit's defaults, at God-like everything is straight. Clumsier than today
 * is damped, so it stays a hint; the kit's caps hold on top.
 */
export function paperCssVars(skill: number): Record<'--pk-tilt' | '--pk-rough' | '--pk-offset' | '--pk-tape-mess', string> {
  const v = craftValues(skill);
  const soft = (x: number, over: number): number => (x > 1 ? 1 + (x - 1) * over : x);
  const n = (x: number): string => String(Math.round(x * 100) / 100);
  // (the edge amount never reaches 0, the paper's own fine edge; here God-like is cut dead straight)
  const rough = v.edge > 1 ? soft(v.edge, 0.7) : Math.max(0, (v.edge - 0.15) / 0.85);
  return {
    '--pk-tilt': n(soft(v.tilt, 0.6)),
    '--pk-rough': n(rough),
    '--pk-offset': `${n(v.offset * 0.6)}px`,
    '--pk-tape-mess': n(soft(v.tapeTilt, 0.6)),
  };
}

/**
 * The strips of paper behind panel titles are glued on a little askew by small hands. Only the strip turns, never the words.
 * (Nothing at all applies from Weekend crafter up, so there the page is drawn exactly as without this.)
 */
export function craftLabelCss(): string {
  const turn = (sign: number) => `rotate: calc(var(--craft-label-tilt) * ${sign});`;
  return (
    `:root[data-craft-askew] .pk-panel-title::before, :root[data-craft-askew] .pk-panel-title::after { ${turn(1)} }\n` +
    `:root[data-craft-askew] .pk-panel:nth-child(even) .pk-panel-title::before, :root[data-craft-askew] .pk-panel:nth-child(even) .pk-panel-title::after { ${turn(-1)} }\n`
  );
}

/** The properties and their values at a skill. `part` 'live': only those that may follow a drag. */
export function craftCssVars(skill: number, part: 'all' | 'live' = 'all'): Record<string, string> {
  const s = clamp01(isSkill(skill) ? skill : DEFAULT_UI_SKILL);
  const v = craftValues(s);
  const out: Record<string, string> = {};
  for (const d of CRAFT_VARS) {
    if (part === 'live' && d.when !== 'live') continue;
    out[d.name] = d.knob === 'skill' ? String(s) : d.knob === 'ease' ? craftEase(s) : `${v[d.knob]}${d.unit}`;
  }
  return out;
}

/**
 * What keeps the same shape at every level (SKL-58): the selection frame and handles over the card, slider knobs, text
 * being typed, the cutting mat, the crash page, and anything marked `data-craft-geometry="fixed"`. craftStyleText puts
 * the 'cut' amounts back to today's look inside these, and the wave leaves them alone.
 */
export const FIXED_GEOMETRY = ['.vp-overlay', '.pk-knob', 'input', 'textarea', '.cm-mat', '.dg-cs', "[data-craft-geometry='fixed']"] as const;
export const FIXED_GEOMETRY_SELECTOR = FIXED_GEOMETRY.join(', ');

/** The shape amounts of this list that a style really reads (craftValues.test.ts looks). A piece that waits for the wave holds on to these. */
export const READ_KNOBS: readonly CraftKnob[] = ['labelTilt'];

/**
 * What a piece holds on to until the wave reaches it: the shape amounts that differ between two levels and that something is drawn
 * by, before and after. (Each one more is worked out again for every piece. The live ones have followed already, and the skill and the easing
 * are not looks of their own.)
 */
export function craftShapeChange(from: number, to: number): [Record<string, string>, Record<string, string>] {
  const [a, b] = [craftValues(from), craftValues(to)];
  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  for (const k of READ_KNOBS) {
    const d = DEFS[k];
    if (a[k] === b[k]) continue;
    before[d.css] = `${a[k]}${d.unit}`;
    after[d.css] = `${b[k]}${d.unit}`;
  }
  const [was, now] = [paperCssVars(from), paperCssVars(to)];
  for (const k of Object.keys(now) as (keyof typeof now)[]) {
    if (was[k] === now[k]) continue;
    before[k] = was[k];
    after[k] = now[k];
  }
  return [before, after];
}

/** The sheet that registers the properties and holds the fixed-geometry rule. Installed once by craftRuntime.ts. */
export function craftStyleText(): string {
  const reg = CRAFT_VARS.map((v) =>
    v.knob === 'ease'
      ? `@property ${v.name} { syntax: '*'; inherits: true; }`
      : `@property ${v.name} { syntax: '${v.unit === 'deg' ? '<angle>' : v.unit === 'px' ? '<length>' : '<number>'}'; inherits: ${v.when !== 'live'}; initial-value: ${v.today}; }`,
  );
  const fixed = CRAFT_KNOBS.filter((k) => DEFS[k].when === 'cut').map((k) => `${DEFS[k].css}: ${DEFS[k].at[2]}${DEFS[k].unit};`);
  const paper = Object.entries(paperCssVars(TODAY_LOOK_SKILL)).map(([k, x]) => `${k}: ${x};`);
  return `${reg.join('\n')}\n${FIXED_GEOMETRY_SELECTOR} { ${[...fixed, ...paper].join(' ')} }\n`;
}
