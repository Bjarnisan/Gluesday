/**
 * The analysis behind the level coverage runner (levelCoverage.test.tsx), as plain functions of static markup (no DOM
 * library is installed, so a tiny tokenizer reads what react-dom/server wrote). docs/SIMPLE_INTERFACE.md section 12:
 *
 *  - every interactive element has a `[data-level]` or `[data-level-chrome]` ancestor (or is kit chrome, EXEMPT);
 *  - Simple is an ordered subset of All;
 *  - no Section frame is empty at Simple;
 *  - counts within budgets.ts, and at most half of All on a surface with 10 or more controls;
 *  - no Simple control is disabled by a hidden one (its reason must not name a hidden label without a peek link);
 *  - a chip and the old folds (Camera "More...", Room's <details>) never show at the same level (A5).
 */
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checkBudget, targetFor, type BudgetFinding } from '../budgets';

export interface MarkupEl {
  tag: string;
  attrs: Record<string, string>;
  /** Outermost first, not including the element itself. */
  ancestors: readonly MarkupEl[];
  /** Index of the element's `<` in the markup. */
  start: number;
  /** Text inside it (tags stripped, entities decoded, spaces collapsed); filled when it closes. */
  text: string;
  /** Index just after its closing tag (or the end of the open tag for a void element). */
  end: number;
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>/g;
const ATTR = /([^\s=>/]+)(?:="([^"]*)")?/g;

export function decodeEntities(s: string): string {
  return s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/** Text of a piece of markup. */
export function textOfMarkup(h: string): string {
  return decodeEntities(h.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** Every element of the markup in document order. */
export function parseMarkup(html: string): MarkupEl[] {
  const out: MarkupEl[] = [];
  const stack: { el: MarkupEl; contentStart: number }[] = [];
  TAG.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG.exec(html))) {
    const [whole, close, tagRaw, attrText, selfClose] = m;
    const tag = tagRaw.toLowerCase();
    if (close) {
      // pop to the matching open tag (static markup is well formed; be forgiving anyway)
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].el.tag === tag) {
          const { el, contentStart } = stack[i];
          el.text = textOfMarkup(html.slice(contentStart, m.index));
          el.end = m.index + whole.length;
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const attrs: Record<string, string> = {};
    ATTR.lastIndex = 0;
    let a: RegExpExecArray | null;
    while ((a = ATTR.exec(attrText))) attrs[a[1]] = a[2] === undefined ? '' : decodeEntities(a[2]);
    const el: MarkupEl = { tag, attrs, ancestors: stack.map((s) => s.el), start: m.index, text: '', end: m.index + whole.length };
    out.push(el);
    if (!VOID.has(tag) && !selfClose) stack.push({ el, contentStart: m.index + whole.length });
  }
  return out;
}

const classes = (el: MarkupEl) => (el.attrs.class ?? '').split(/\s+/).filter(Boolean);
const hasAttr = (el: MarkupEl, a: string) => a in el.attrs;

const INTERACTIVE_ROLES = new Set(['button', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'checkbox', 'radio', 'slider', 'textbox', 'combobox', 'searchbox', 'spinbutton', 'link']);

/** Buttons, fields, links with an href, summaries, anything with an interactive role or a tab stop. */
export function isInteractive(el: MarkupEl): boolean {
  if (el.tag === 'input') return el.attrs.type !== 'hidden';
  if (el.tag === 'button' || el.tag === 'select' || el.tag === 'textarea' || el.tag === 'summary') return true;
  if (el.tag === 'a') return hasAttr(el, 'href');
  if (el.attrs.role && INTERACTIVE_ROLES.has(el.attrs.role)) return true;
  const ti = el.attrs.tabindex;
  return ti !== undefined && Number(ti) >= 0 && el.tag !== 'body';
}

/**
 * Kit chrome that needs no `data-level-chrome` of its own: the section header with its caret and Reset button, tab rows,
 * dialog header and its close X. Lanes add to this list only for chrome of the kit itself.
 */
export const EXEMPT_CLASSES: readonly string[] = ['pk-panel-head', 'pk-tabs', 'pk-dialog-head', 'pk-dialog-close'];

const isLevelMarked = (el: MarkupEl) => hasAttr(el, 'data-level') || hasAttr(el, 'data-level-chrome');
const isExempt = (el: MarkupEl) => classes(el).some((c) => EXEMPT_CLASSES.includes(c));

/** Interactive elements with no `[data-level]` / `[data-level-chrome]` ancestor (and not exempt kit chrome). */
export function uncoveredControls(els: readonly MarkupEl[]): MarkupEl[] {
  return els.filter((el) => isInteractive(el) && ![el, ...el.ancestors].some((e) => isLevelMarked(e) || isExempt(e)));
}

export function describeEl(el: MarkupEl): string {
  const name = el.attrs['aria-label'] || el.text || el.attrs.title || el.attrs.placeholder || '';
  const cls = el.attrs.class ? `.${el.attrs.class.split(/\s+/).filter(Boolean).slice(0, 2).join('.')}` : '';
  return `<${el.tag}${cls}> "${name.slice(0, 40)}"`;
}

/** The labels of the Settings shown, in order (the text of each `[data-level]` wrapper, else the first control's name). */
export function settingLabels(els: readonly MarkupEl[]): string[] {
  const out: string[] = [];
  for (const el of els) {
    if (!hasAttr(el, 'data-level')) continue;
    const inner = els.find((e) => e.start > el.start && e.end <= el.end && isInteractive(e) && e.attrs['aria-label']);
    out.push(el.text || inner?.attrs['aria-label'] || '(unnamed)');
  }
  return out;
}

/** `small` is an ordered subsequence of `big`. */
export function isOrderedSubset(small: readonly string[], big: readonly string[]): boolean {
  let i = 0;
  for (const b of big) if (i < small.length && small[i] === b) i++;
  return i === small.length;
}

/** Section frames (`pp-section`, not folded, not a note) with no control in their body. */
export function emptySections(els: readonly MarkupEl[]): MarkupEl[] {
  return els.filter((el) => {
    const c = classes(el);
    if (!c.includes('pp-section') || c.includes('is-collapsed') || c.includes('pk-tone-note')) return false;
    return !els.some((e) => e.start > el.start && e.end <= el.end && (isInteractive(e) || hasAttr(e, 'data-level')) && ![e, ...e.ancestors].some((a) => classes(a).includes('pk-panel-head')));
  });
}

/** Sections (`pk-panel`) that show a chip and an old fold (a `<details>`, Camera's "More...") at once (A5). */
export function chipAndFoldSections(els: readonly MarkupEl[]): MarkupEl[] {
  return els.filter((el) => {
    if (!classes(el).includes('pk-panel')) return false;
    const inside = els.filter((e) => e.start > el.start && e.end <= el.end);
    return inside.some((e) => hasAttr(e, 'data-level-chip')) && inside.some((e) => e.tag === 'details' || classes(e).includes('sc-cap-more'));
  });
}

/** Controls that are disabled while their reason names a label that Simple hides (and carries no peek link). */
export function disabledByHidden(simple: readonly MarkupEl[], hiddenLabels: readonly string[]): MarkupEl[] {
  const names = hiddenLabels.map((l) => l.toLowerCase()).filter((l) => l.length >= 3);
  return simple.filter((el) => {
    const off = hasAttr(el, 'disabled') || el.attrs['aria-disabled'] === 'true';
    if (!off) return false;
    const reason = `${el.attrs.title ?? ''} ${el.attrs['aria-description'] ?? ''}`.toLowerCase();
    if (!names.some((n) => reason.includes(n))) return false;
    const wrapper = [...el.ancestors].reverse().find((a) => hasAttr(a, 'data-level'));
    return !(wrapper && simple.some((e) => hasAttr(e, 'data-level-peek-link') && e.start >= wrapper.start && e.end <= wrapper.end));
  });
}

// ------------------------------------------------------------------------------------------------ surfaces

export interface SurfaceFixture {
  /** The surface id of budgets.ts (`props:image`, `render`, `dialog:export` ...). */
  id: string;
  title: string;
  /** The surface's markup WITHOUT a LevelOverride: the runner renders it at All and at Simple. */
  render: () => ReactElement;
  /** How the Simple count is taken: `settings` = `[data-level]` wrappers (panels, default), `interactive` = every interactive element (dialogs, flyouts). */
  unit?: 'settings' | 'interactive';
}

export interface Finding {
  surface: string;
  rule: 'uncovered' | 'order' | 'empty-section' | 'budget' | 'disabled-by-hidden' | 'chip-and-fold' | 'render';
  message: string;
}

export interface SurfaceReport {
  surface: string;
  findings: Finding[];
  simpleCount: number;
  allCount: number;
  simpleLabels: string[];
  allLabels: string[];
}

/** Runs every rule on one surface, given a function that renders it at a level. */
export function analyzeSurface(fx: Pick<SurfaceFixture, 'id' | 'unit'>, markup: { simple: string; all: string }): SurfaceReport {
  const simpleEls = parseMarkup(markup.simple);
  const allEls = parseMarkup(markup.all);
  const findings: Finding[] = [];
  const add = (rule: Finding['rule'], message: string) => findings.push({ surface: fx.id, rule, message });
  for (const [name, els] of [['Simple', simpleEls], ['All', allEls]] as const) {
    for (const el of uncoveredControls(els)) add('uncovered', `${name}: ${describeEl(el)} has no [data-level] or [data-level-chrome] ancestor`);
  }
  const simpleLabels = settingLabels(simpleEls);
  const allLabels = settingLabels(allEls);
  if (!isOrderedSubset(simpleLabels, allLabels)) add('order', `Simple is not an ordered subset of All (Simple: ${simpleLabels.join(' | ')}; All: ${allLabels.join(' | ')})`);
  for (const el of emptySections(simpleEls)) add('empty-section', `Simple: the section "${el.text.slice(0, 30)}" is empty`);
  for (const [name, els] of [['Simple', simpleEls], ['All', allEls]] as const) {
    for (const el of chipAndFoldSections(els)) add('chip-and-fold', `${name}: a section shows a chip and an old fold at once (${el.text.slice(0, 30)})`);
  }
  const hidden = allLabels.filter((l) => !simpleLabels.includes(l));
  for (const el of disabledByHidden(simpleEls, hidden)) add('disabled-by-hidden', `Simple: ${describeEl(el)} is disabled and its reason names a hidden setting`);
  const unit = fx.unit ?? (targetFor(fx.id)?.unit === 'interactive' ? 'interactive' : 'settings');
  const count = (els: MarkupEl[], labels: string[]) => (unit === 'interactive' ? els.filter(isInteractive).length : labels.length);
  const simpleCount = count(simpleEls, simpleLabels);
  const allCount = count(allEls, allLabels);
  for (const f of checkBudget(fx.id, simpleCount, allCount)) add('budget', f.message);
  return { surface: fx.id, findings, simpleCount, allCount, simpleLabels, allLabels };
}

export type { BudgetFinding };
export { renderToStaticMarkup };
