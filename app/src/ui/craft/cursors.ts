/**
 * The ONE owner of every mouse pointer in the app (SKL-60 to SKL-68).
 *
 * How a pointer reaches the screen: this module writes one CSS custom property per kind on the app root
 * (`--craft-cursor-hand: url("data:...") 10 2, pointer`). Everyone else keeps writing plain CSS: `cursor: pointer`. The
 * Vite plugin `craftCursorCss` (cursorWords.ts) turns each such line into `cursor: var(--craft-cursor-hand, pointer)`
 * while the CSS is loaded, so no style sheet has to know about skill, and with the properties gone (hand-made pointers off,
 * high-contrast mode, the crash page) the system's own pointer is simply back. Inline styles use `cursorVar('pointer')`.
 *
 * They are real CSS cursors: nothing is drawn in the page, so they never lag behind the hand, and the click point is
 * the browser's own hot-spot. The images are SVG, so they stay sharp on high-resolution screens.
 */
import { cursorArt, fillSlip, inkWidth, type Fill, type Part, type Pt } from './cursorArt';
import type { PointerSize } from './craftPrefs';
import type { UiTheme } from '../theme/themes';
import { CURSOR_KINDS, FALLBACK_OF_KIND, cursorVar, cursorVarName, type CursorKind } from './cursorWords';

export { CURSOR_KINDS, FALLBACK_OF_KIND, KIND_OF_KEYWORD, cursorVar, cursorVarName, type CursorKind } from './cursorWords';

/** Image side in CSS px (SKL-66). x2 screens draw them at twice that, 128 px at most, which is what browsers allow. */
export const CURSOR_PX: Record<PointerSize, number> = { normal: 32, large: 48, xlarge: 64 };
export const CURSOR_SIZE_NAME: Record<PointerSize, string> = { normal: 'Normal', large: 'Large', xlarge: 'Extra large' };

// ---------------------------------------------------------------------------
// Colours: the theme's own, with a halo that shows on anything (SKL-63, SKL-65)
// ---------------------------------------------------------------------------

export interface CursorColors {
  ink: string;
  paper: string;
  accent: string;
  accent2: string;
  halo: string;
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** Contrast of two #rrggbb colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Ink and halo are as far apart as light and dark get, so on ANY colour at least one of the two stands out: with a contrast
 * of c between them, the better one has at least sqrt(c) against whatever is behind (12 gives 3.4 : 1).
 */
export function cursorColors(theme: Pick<UiTheme, 'colors'>): CursorColors {
  const { ink, input, accent, accent2 } = theme.colors;
  return { ink, paper: input, accent, accent2, halo: luminance(ink) < 0.18 ? '#ffffff' : '#0b0d14' };
}

// ---------------------------------------------------------------------------
// Drawing -> SVG -> CSS
// ---------------------------------------------------------------------------

/** Width of the halo outside the ink, in grid units: the same at every skill. */
const HALO = 1.5;
const r1 = (v: number): string => String(Math.round(v * 10) / 10);
const r2 = (v: number): string => String(Math.round(v * 100) / 100);
const P = (p: Pt): string => `${r2(p[0])} ${r2(p[1])}`; // (0.01 of the grid: 0.02 px at the largest size)
const half = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

function pathOf(p: Part): string {
  if (!p.round) return `M${p.pts.map(P).join('L')}${p.fill ? 'Z' : ''}`;
  const n = p.pts.length;
  return `M${P(half(p.pts[n - 1], p.pts[0]))}${p.pts.map((q, i) => `Q${P(q)} ${P(half(q, p.pts[(i + 1) % n]))}`).join('')}Z`;
}

/** Only what a data: URL inside url("...") really needs escaped, to keep it short. */
const escapeSvg = (svg: string): string => svg.replace(/[%#<>"]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

export interface CursorSpec {
  kind: CursorKind;
  /** Image side in CSS px (square). */
  size: number;
  /** The click point in image px: whole numbers, the same at every skill and theme. */
  hotspot: readonly [number, number];
  svg: string;
  dataUri: string;
  /** Ready for the CSS `cursor` property. */
  css: string;
}

export function cursorSpec(kind: CursorKind, skill: number, colors: CursorColors, size: PointerSize = 'normal'): CursorSpec {
  const px = CURSOR_PX[size];
  const art = cursorArt(kind, skill);
  const w = inkWidth(skill);
  const slip = r1(fillSlip(skill));
  const fillOf = (f: Fill): string => colors[f];
  const closed = art.parts.filter((p) => p.fill).map(pathOf).join('');
  const open = art.parts.filter((p) => !p.fill).map(pathOf).join('');
  // one shape after the other, so a later part covers an earlier one, outline and all
  const body = art.parts
    .map((p) => {
      const d = pathOf(p);
      const fill = p.fill ? `<path d='${d}' fill='${fillOf(p.fill)}' stroke='none'${slip === '0' ? '' : ` transform='translate(${slip} ${slip})'`}/>` : '';
      return `${fill}<path d='${d}'${p.fine && w > 1.6 ? ` stroke-width='1.6'` : ''}/>`;
    })
    .join('');
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${px}' height='${px}' viewBox='0 0 32 32'><g fill='none' stroke-linejoin='round' stroke-linecap='round'>` +
    `<g stroke='${colors.halo}' stroke-width='${r1(w + 2 * HALO)}'>${closed ? `<path d='${closed}' fill='${colors.halo}'/>` : ''}${open ? `<path d='${open}'/>` : ''}</g>` +
    `<g stroke='${colors.ink}' stroke-width='${w}'>${body}</g></g></svg>`;
  const dataUri = `data:image/svg+xml,${escapeSvg(svg)}`;
  const hotspot = [(art.hot[0] * px) / 32, (art.hot[1] * px) / 32] as const;
  return { kind, size: px, hotspot, svg, dataUri, css: `url("${dataUri}") ${hotspot[0]} ${hotspot[1]}, ${FALLBACK_OF_KIND[kind]}` };
}

/** Skill in steps of 1/20: a small nudge of the slider does not redraw the pointers. */
export const cursorStep = (skill: number): number => Math.round((Number.isFinite(skill) ? Math.min(1, Math.max(0, skill)) : 0) * 20) / 20;

const sets = new Map<string, Record<string, string>>();
/** Every pointer at a skill, theme and size, as custom properties for the app root. The last few sets are kept. */
export function cursorSet(skill: number, theme: Pick<UiTheme, 'id' | 'colors'>, size: PointerSize): Record<string, string> {
  const s = cursorStep(skill);
  const key = `${theme.id}|${size}|${s}`;
  const hit = sets.get(key);
  if (hit) return hit;
  const colors = cursorColors(theme);
  const out: Record<string, string> = {};
  for (const k of CURSOR_KINDS) out[cursorVarName(k)] = cursorSpec(k, s, colors, size).css;
  if (sets.size >= 8) sets.delete(sets.keys().next().value as string);
  sets.set(key, out);
  return out;
}

/** The pointers of things that name none themselves. No weight (`:where`), so any style sheet's own cursor wins. */
export function cursorBaseCss(): string {
  return [
    `:where(:root) { cursor: var(${cursorVarName('arrow')}, auto); }`,
    `:where(button, select, summary, label, input) { cursor: ${cursorVar('default')}; }`,
    `:where(a[href]) { cursor: ${cursorVar('pointer')}; }`,
    `:where(textarea, [contenteditable='true'], input:not([type]), input:is([type='text'], [type='search'], [type='number'], [type='url'], [type='email'], [type='password'])) { cursor: ${cursorVar('text')}; }`,
    // the crash page keeps the system's own pointers
    `.dg-cs { cursor: auto; }`,
    '',
  ].join('\n');
}
