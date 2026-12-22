/**
 * `LevelRoot`: one per panel body (`props`, `style`, `render`, `assets`, `refs`). It
 *  - holds the registry the scopes report to and sets `data-level-root` on a `display: contents` wrapper;
 *  - draws the ONE quiet, non-sticky footnote at the end of the panel body, with the exact strings of
 *    docs/SIMPLE_INTERFACE.md section 3, followed by the 44 px button "Show all settings";
 *  - repairs focus and scroll when the level changes (section 6): hiding is instant, no animation.
 *
 * Focus stays where it is. If the focused element is inside a Setting that disappears (switching to Simple), focus moves
 * before paint to: that scope's chip, else the selected tab, else the switch. Switching to All with focus on a chip that
 * vanishes moves it to the first newly shown setting of that scope; the footnote button moves it to the switch.
 * Scroll: before the change the scroll container records its first visible section (a `.pk-panel`) and its offset; after
 * layout the same offset is restored, so the panel does not jump under the pointer.
 *
 * The recording happens in a subscription to the level store (it runs inside `setLevel`, before React renders), the
 * repair in a layout effect plus a microtask (so it sees the chips that the new commit adds from its own layout effects).
 * Neither runs under a `LevelOverride` (tests render once).
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { Button } from '../kit';
import { useLevel } from './levelStore';
import { focusSoon } from './focusSoon';
import { createRootStore, type RootStore } from './registry';
import { RootContext } from './scopeContext';
import { useInterfaceLevel, useLevelOverridden } from './useInterfaceLevel';
import { footnoteName, footnoteParts, footnoteText, openSectionHint, SHOW_ALL_HINT, SHOW_ALL_LABEL, type FootnoteData } from './wording';
import './level.css';

export interface LevelRootProps {
  /** `props` | `style` | `render` | `assets` | `refs`. */
  id: string;
  /** Scope ids in panel order (e.g. PROPS_SECTION_ORDER), so a section that mounts late is still listed in its place. */
  sectionOrder?: readonly string[];
  children?: ReactNode;
}

export function LevelRoot(props: LevelRootProps) {
  const orderRef = useRef(props.sectionOrder);
  orderRef.current = props.sectionOrder;
  const storeRef = useRef<RootStore | null>(null);
  storeRef.current ??= createRootStore(() => orderRef.current);
  const store = storeRef.current;
  const foot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const { level } = useInterfaceLevel();
  const overridden = useLevelOverridden();
  const ref = useRef<HTMLDivElement>(null);
  useLevelRepair(ref, level, overridden);
  return (
    <RootContext.Provider value={store}>
      <div ref={ref} className="lv-root" data-level-root={props.id}>
        {props.children}
        {level === 'simple' && footnoteText(foot) ? <Footnote data={foot} /> : null}
      </div>
    </RootContext.Provider>
  );
}

/**
 * The footnote: what Simple does not show here, and the way to All settings. The name of a hidden section is a link that
 * opens that section in its own place (for this session), so a changed one is never more than one click away.
 */
export function Footnote(props: { data: FootnoteData; onShowAll?: () => void; onOpen?: (scopeId: string) => void }) {
  const open =
    props.onOpen ??
    ((id: string) => {
      useLevel.getState().peek(id, true);
      focusSoon(FOCUSABLE.split(', ').map((s) => `.lv-setting[data-level-scope="${id}"] ${s}`).join(', '));
    });
  return (
    <div className="lv-footnote" data-level-chrome="footnote">
      <p className="lv-footnote-text">
        {footnoteParts(props.data).map((part, i) =>
          typeof part === 'string' ? (
            part
          ) : part.opens ? (
            <button key={i} type="button" className="lv-peek-link" data-level-open={part.opens} title={openSectionHint(part)} onClick={() => open(part.opens!)}>
              {footnoteName(part)}
            </button>
          ) : (
            <Fragment key={i}>{footnoteName(part)}</Fragment>
          ),
        )}
      </p>
      <Button variant="chip" size="lg" className="lv-footnote-btn" title={SHOW_ALL_HINT} onClick={props.onShowAll ?? (() => useLevel.getState().setLevel('all', { announce: true }))}>
        {SHOW_ALL_LABEL}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- focus and scroll

interface Capture {
  to: 'simple' | 'all';
  focus: { el: HTMLElement; scopeId: string | null; chipScope: string | null; footnote: boolean } | null;
  scroller: HTMLElement | null;
  anchor: { el: HTMLElement; top: number } | null;
}

function useLevelRepair(ref: RefObject<HTMLElement | null>, level: string, overridden: boolean): void {
  const pending = useRef<Capture | null>(null);
  useEffect(() => {
    if (overridden) return;
    return useLevel.subscribe((s, prev) => {
      if (s.level !== prev.level && ref.current) pending.current = captureBefore(ref.current, s.level);
    });
  }, [overridden, ref]);
  useLayoutEffect(() => {
    const cap = pending.current;
    pending.current = null;
    const root = ref.current;
    if (!cap || !root) return;
    // after this commit's own layout effects have drawn the chips (they re-render synchronously, before the microtask)
    queueMicrotask(() => repairAfter(root, cap));
  }, [level, ref]);
}

function topOf(scroller: HTMLElement | null): number {
  return scroller ? scroller.getBoundingClientRect().top : 0;
}

/** The nearest ancestor that scrolls vertically, or null (the page scrolls). */
export function findScroller(from: HTMLElement): HTMLElement | null {
  for (let p = from.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}

function captureBefore(root: HTMLElement, to: 'simple' | 'all'): Capture {
  const active = document.activeElement as HTMLElement | null;
  let focus: Capture['focus'] = null;
  if (active && active !== document.body && root.contains(active)) {
    focus = {
      el: active,
      scopeId: active.closest('[data-level-scope]')?.getAttribute('data-level-scope') ?? null,
      chipScope: active.closest('[data-level-chip]')?.getAttribute('data-level-chip') ?? null,
      footnote: !!active.closest('.lv-footnote'),
    };
  }
  const scroller = findScroller(root);
  const base = topOf(scroller);
  let anchor: Capture['anchor'] = null;
  for (const el of root.querySelectorAll<HTMLElement>('.pk-panel')) {
    const r = el.getBoundingClientRect();
    if (r.bottom > base + 1) {
      anchor = { el, top: r.top - base };
      break;
    }
  }
  return { to, focus, scroller, anchor };
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function attrEquals(root: ParentNode, selector: string, attr: string, value: string): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>(selector)) if (el.getAttribute(attr) === value) return el;
  return null;
}

function repairAfter(root: HTMLElement, cap: Capture): void {
  if (!root.isConnected) return;
  const f = cap.focus;
  if (f && !f.el.isConnected) {
    const sw = document.querySelector<HTMLElement>('[role="switch"][aria-keyshortcuts="M"]');
    const tab = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    let target: HTMLElement | null = null;
    if (cap.to === 'simple') {
      target = (f.scopeId ? attrEquals(root, '[data-level-chip]', 'data-level-chip', f.scopeId) : null) ?? tab ?? sw;
    } else if (f.footnote) {
      target = sw ?? tab;
    } else if (f.chipScope) {
      let first: HTMLElement | null = null;
      for (const w of root.querySelectorAll<HTMLElement>('.lv-setting[data-level-scope]')) {
        if (w.getAttribute('data-level-scope') !== f.chipScope) continue;
        const el = w.querySelector<HTMLElement>(FOCUSABLE);
        if (!el) continue;
        if (w.getAttribute('data-level') !== 'simple') {
          first = el;
          break;
        }
        first ??= el;
      }
      target = first ?? tab ?? sw;
    } else {
      target = tab ?? sw;
    }
    target?.focus({ preventScroll: true });
  }
  // a focused element is never lost to the page body after a toggle
  if (f && (document.activeElement === document.body || !document.activeElement)) {
    (document.querySelector<HTMLElement>('[role="switch"][aria-keyshortcuts="M"]') ?? document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'))?.focus({ preventScroll: true });
  }
  const a = cap.anchor;
  if (a && a.el.isConnected) {
    const delta = a.el.getBoundingClientRect().top - topOf(cap.scroller) - a.top;
    if (Math.abs(delta) > 0.5) {
      if (cap.scroller) cap.scroller.scrollTop += delta;
      else window.scrollBy(0, delta);
    }
  }
}
