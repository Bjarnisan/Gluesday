/**
 * The analysis behind the level coverage runner (levelCoverage.test.tsx), as plain functions of static markup (no DOM
 * library is installed, so a tiny tokenizer reads what react-dom/server wrote). docs/SIMPLE_INTERFACE.md section 12:
 *
 *  - every interactive element has a `[data-level]` or `[data-level-chrome]` ancestor (or is kit chrome, EXEMPT);
 *  - Simple is an ordered subset of All;
 *  - no Section frame is empty at Simple;
 *  - counts within budgets.ts, and at most half of All on a surface with 10 or more controls;
 *  - no Simple control is disabled by a hidden one (its reason must not name a hidden label without a peek link);
 *  - a chip and the old folds (Camera "More...", Room's <details>) never show at the same level (A5);
 *  - no hidden setting is stranded: a scope without a chip never hides `more` settings or a changed one.
 *
 * WHAT IS COUNTED (amendments A9 and A10). Static markup never runs the layout effects that draw the chips, so the runner
 * works them out from the All markup: a scope that hides two or more `more` settings has one chip, a scope that hides
 * exactly one shows that row instead. One unit everywhere: a Setting is ONE control however many options, chips or buttons
 * its row has. Panels count Settings. Dialogs and flyouts count Settings, chips and every other Tab stop (the X, the footer
 * buttons, anything that is not inside a Setting).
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

/** A box that takes the focus only so the keyboard can scroll it (the crash log's lines): something to read, not a control. */
const READING_ROLES = new Set(['log', 'document', 'region']);

/** Buttons, fields, links with an href, summaries, anything with an interactive role or a tab stop. */
export function isInteractive(el: MarkupEl): boolean {
  if (el.tag === 'input') return el.attrs.type !== 'hidden';
  if (el.tag === 'button' || el.tag === 'select' || el.tag === 'textarea' || el.tag === 'summary') return true;
  if (el.tag === 'a') return hasAttr(el, 'href');
  if (el.attrs.role && INTERACTIVE_ROLES.has(el.attrs.role)) return true;
  if (el.attrs.role && READING_ROLES.has(el.attrs.role)) return false;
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

// ------------------------------------------------------------------------------------------------ hidden settings

export interface HiddenScope {
  scope: string;
  /** `more` settings (and changed `all` ones, which count as `more`) that Simple hides. */
  more: MarkupEl[];
  /** Unchanged `all` settings: named by the panel footnote only. */
  all: MarkupEl[];
  /** The scope has no chip at all (`chip="none"`). */
  noChip: boolean;
}

/** What each scope hides at Simple while its chip is closed, read from the All markup. */
export function hiddenByScope(all: readonly MarkupEl[]): HiddenScope[] {
  const out = new Map<string, HiddenScope>();
  for (const el of all) {
    if (!hasAttr(el, 'data-level')) continue;
    const scope = el.attrs['data-level-scope'];
    if (scope === undefined || el.attrs['data-level'] === 'simple' || el.attrs['data-keep'] === 'true') continue;
    let h = out.get(scope);
    if (!h) out.set(scope, (h = { scope, more: [], all: [], noChip: el.attrs['data-level-chips'] === 'none' }));
    (el.attrs['data-level'] === 'more' || el.attrs['data-changed'] === 'true' ? h.more : h.all).push(el);
  }
  return [...out.values()];
}

const inSetting = (el: MarkupEl) => el.ancestors.some((a) => hasAttr(a, 'data-level'));
/** A Tab stop: what the keyboard walks through (a row of roving options is one stop; the tabs of a tab row count one by one). */
const isStop = (el: MarkupEl) => isInteractive(el) && (el.attrs.tabindex !== '-1' || el.attrs.role === 'tab' || el.attrs.role === 'menuitem');

/** Settings on screen (outermost ones). */
export const countSettings = (els: readonly MarkupEl[]) => els.filter((e) => hasAttr(e, 'data-level') && !inSetting(e)).length;
/** Settings plus every other Tab stop outside them. */
export const countControls = (els: readonly MarkupEl[]) => countSettings(els) + els.filter((e) => isStop(e) && !hasAttr(e, 'data-level') && !inSetting(e)).length;

// ------------------------------------------------------------------------------------------------ surfaces

export interface SurfaceFixture {
  /** The surface id of budgets.ts (`props:image`, `render`, `dialog:export` ...). */
  id: string;
  title: string;
  /** The surface's markup WITHOUT a LevelOverride: the runner renders it at All and at Simple. */
  render: () => ReactElement;
  /** The same surface in other states: every rule holds there too. */
  also?: { name: string; render: () => ReactElement }[];
  /** Look only at the element with this class (a flyout inside the tool strip, the tab row of the right panel). */
  only?: string;
  /** A bar that never follows the Simple / All switch (UI-84): it must be the same at both levels, and only its number of controls is checked. */
  chrome?: boolean;
  /** How the Simple count is taken: `settings` = Settings (panels, default), `interactive` = Settings, chips and every other Tab stop (dialogs, flyouts). */
  unit?: 'settings' | 'interactive';
}

export interface Finding {
  surface: string;
  rule: 'uncovered' | 'order' | 'empty-section' | 'budget' | 'disabled-by-hidden' | 'chip-and-fold' | 'stranded' | 'render';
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
export function analyzeSurface(fx: Pick<SurfaceFixture, 'id' | 'unit' | 'only' | 'chrome'>, markup: { simple: string; all: string }): SurfaceReport {
  const part = (html: string) => {
    const els = parseMarkup(html);
    if (!fx.only) return els;
    const root = els.find((e) => classes(e).includes(fx.only!));
    if (!root) throw new Error(`no element with the class ${fx.only}`);
    return els.filter((e) => e.start > root.start && e.end <= root.end);
  };
  const simpleEls = part(markup.simple);
  const allEls = part(markup.all);
  const findings: Finding[] = [];
  const add = (rule: Finding['rule'], message: string) => findings.push({ surface: fx.id, rule, message });
  if (fx.chrome) {
    const names = (els: MarkupEl[]) => els.filter(isStop).map(describeEl);
    const simple = names(simpleEls);
    const all = names(allEls);
    if (simple.join('\n') !== all.join('\n')) add('order', `a bar must be the same at Simple and at All (Simple: ${simple.join(' | ')}; All: ${all.join(' | ')})`);
    const n = countControls(simpleEls);
    for (const f of checkBudget(fx.id, n, n)) if (!f.share) add('budget', f.message);
    return { surface: fx.id, findings, simpleCount: n, allCount: countControls(allEls), simpleLabels: simple, allLabels: all };
  }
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
  const count = unit === 'interactive' ? countControls : countSettings;
  // the chips and the lone rows that the live app adds once its layout effects have run
  const scopes = hiddenByScope(allEls);
  const shown = scopes.filter((h) => simpleEls.some((e) => e.attrs['data-level-scope'] === h.scope) || !h.noChip);
  const lone = shown.filter((h) => h.more.length === 1).length;
  const chips = shown.filter((h) => h.more.length >= 2 && !h.noChip).length;
  for (const h of scopes) {
    if (h.noChip && h.more.length >= 2) add('stranded', `Simple: "${h.scope}" has no chip but hides ${h.more.map((e) => `"${(e.text || 'a setting').slice(0, 30)}"`).join(', ')}`);
  }
  const simpleCount = count(simpleEls) + lone + (unit === 'interactive' ? chips : 0);
  const allCount = count(allEls);
  for (const f of checkBudget(fx.id, simpleCount, allCount)) add('budget', f.message);
  return { surface: fx.id, findings, simpleCount, allCount, simpleLabels, allLabels };
}

export type { BudgetFinding };
export { renderToStaticMarkup };
