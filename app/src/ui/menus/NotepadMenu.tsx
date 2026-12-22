/**
 * Drop-down menus drawn as strips torn off a ruled notepad (perforated top edge, red margin line,
 * highlighter on hover). Keyboard: arrows, Enter/Space, Escape; submenus open to the right.
 * OWNER: UI theme agent.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, PaperSheet, type IconName } from '../kit';
import { setClosing } from '../kit/useExit';

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  /** Keyboard accelerator shown on the right, e.g. "Ctrl+S". */
  accel?: string;
  /** Second line in smaller writing. */
  description?: string;
  action?: () => void;
  /** The pointer or the focus is on it: a moment to prepare something slow. */
  onNear?: () => void;
  checked?: boolean;
  /** Radio-style mark instead of a tick. */
  radio?: boolean;
  disabled?: boolean;
  hint?: string;
  swatches?: string[];
  submenu?: MenuItem[];
  separator?: boolean;
  /** Small heading line (not clickable). */
  heading?: boolean;
  /** One-line item: the description becomes its tooltip (and it sits in a column of wide menus). */
  compact?: boolean;
  /** A 44 px high row (the group commands: the smallest touch target the app promises). */
  tall?: boolean;
}

/** The focus before the first of a run of top-level menus opened (switching File → Edit keeps it). */
let lastOpener: HTMLElement | null = null;

export function NotepadMenu(props: {
  items: MenuItem[];
  onClose: () => void;
  seed: string;
  /** Called with -1/+1 when the user presses ArrowLeft/ArrowRight at the top level. */
  onSideways?: (dir: -1 | 1) => void;
  autoFocus?: boolean;
  className?: string;
  style?: React.CSSProperties;
  wide?: boolean;
  /** Submenus are placed by their SubMenu wrapper. */
  nested?: boolean;
  /** Accessible name of the menu (e.g. the title of its menu-bar button). */
  ariaLabel?: string;
  /** UI-31/33: the menu is playing its exit: it is inert, hidden from assistive tech and fades out (the owner unmounts it after). */
  closing?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (props.closing) setClosing(ref.current, true);
    else if (ref.current?.getAttribute('data-state') === 'closing') setClosing(ref.current, false); // re-opened during the exit
  }, [props.closing]);
  const [sub, setSub] = useState<string | null>(null);
  /** The open submenu was opened from the keyboard: move focus into it. */
  const [subKb, setSubKb] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  /** Rows per column when the sheet is taller than the window (it cannot scroll: that would cut off its submenus). */
  const [split, setSplit] = useState(0);
  const subTimer = useRef(0);
  /** Where the focus was before this menu opened (top-level menus only): it goes back there. */
  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (props.nested) return;
    const a = document.activeElement as HTMLElement | null;
    // switching menus by hover: the focus is on the old menu (or already gone): keep the first opener
    opener.current = a && a !== document.body && !a.closest('.pk-menu') ? a : lastOpener;
    lastOpener = opener.current;
    return () => {
      // closed by clicking an item or outside: the focus fell to the page, give it back to where it
      // was (an action that moved the focus itself, or a dialog that opens, keeps its own)
      const back = opener.current;
      requestAnimationFrame(() => {
        if (document.querySelector('.pk-menu')) return; // switched to another menu: it keeps the opener
        lastOpener = null;
        const now = document.activeElement;
        if ((!now || now === document.body) && back?.isConnected) back.focus({ preventScroll: true });
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A menu takes the focus when it opens, so the arrow keys never reach the piece behind it
  // The first item when opened from the keyboard, else the sheet itself. A menu that
  // mounts hidden while it measures itself (context menu, submenus) cannot take the focus at once,
  // so it tries again two frames later.
  useEffect(() => {
    if (props.nested && !props.autoFocus) return;
    const grab = () => {
      const el = ref.current;
      if (!el || el.contains(document.activeElement)) return;
      if (props.autoFocus) focusItem(el, 0);
      else el.focus({ preventScroll: true });
    };
    grab();
    let r2 = 0;
    const r1 = requestAnimationFrame(() => (r2 = requestAnimationFrame(grab)));
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [props.autoFocus, props.nested]);

  useEffect(() => () => window.clearTimeout(subTimer.current), []);

  // too tall for a low window: two columns, read downwards
  const count = props.items.length;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || props.nested || props.wide || split) return;
    // (a right-click menu is moved up by its owner, at most to just under the menu bar)
    const top = el.classList.contains('pk-dropdown') ? el.offsetTop + (el.offsetParent?.getBoundingClientRect().top ?? 0) : 72;
    if (top + el.offsetHeight > window.innerHeight - 8) setSplit(Math.ceil(count / 2));
  }, [count, props.nested, props.wide, split]);

  // keep the sheet on screen horizontally (wide menus near the right edge, small windows)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || props.nested) return;
    const r = el.getBoundingClientRect();
    const over = r.right - shiftX - (window.innerWidth - 8);
    const next = over > 0 ? -Math.min(over, Math.max(0, r.left - shiftX - 8)) : 0;
    if (Math.abs(next - shiftX) > 0.5) setShiftX(next);
  });

  const onKey = (e: React.KeyboardEvent) => {
    const el = ref.current;
    if (!el) return;
    const items = menuItems(el);
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      items[idx < 0 ? 0 : (idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      // from the sheet itself (opened with the mouse): Up goes to the last item
      items[idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'ArrowRight') {
      const cur = document.activeElement as HTMLElement | null;
      const id = cur?.dataset.sub;
      e.preventDefault();
      e.stopPropagation();
      if (id) {
        setSub(id);
        setSubKb(true);
      } else props.onSideways?.(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      props.onSideways?.(-1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      // the focus goes back to the menu's title in the menu bar, else to where it was before
      const back = ref.current?.closest('.pk-topmenu')?.querySelector<HTMLElement>('.pk-topmenu-btn') ?? (props.nested ? null : opener.current);
      props.onClose();
      if (back) requestAnimationFrame(() => back.isConnected && back.focus({ preventScroll: true }));
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  return (
    <div
      ref={ref}
      className={`pk-menu ${props.wide ? 'is-wide' : ''} ${split ? 'is-split' : ''} ${props.className ?? ''}`}
      role="menu"
      tabIndex={-1}
      aria-label={props.ariaLabel}
      style={shiftX || split ? { ...props.style, ...(shiftX ? { marginLeft: shiftX } : null), ...(split ? { gridTemplateRows: `repeat(${split}, auto)` } : null) } : props.style}
      onKeyDown={onKey}
    >
      <PaperSheet seed={`menu:${props.seed}`} edges={['perforated', 'cut', 'cut', 'cut']} color="var(--ui-menu-paper)" texture="notepad" amp={2.2} />
      <span className="pk-menu-rules" aria-hidden />
      {props.items.map((it, i) => {
        if (it.separator) return <div key={`sep${i}`} className="pk-menu-sep" role="separator" />;
        if (it.heading) {
          return (
            <div key={it.id} className="pk-menu-heading" role="presentation">
              {it.label}
            </div>
          );
        }
        const hasSub = !!it.submenu?.length;
        const compact = !!it.compact;
        return (
          <div key={it.id} className={`pk-menu-row ${(hasSub || !it.description) && !compact ? 'is-full' : ''} ${compact ? 'is-compact' : ''}`} onFocus={it.onNear} onPointerEnter={() => {
            it.onNear?.();
            window.clearTimeout(subTimer.current);
            subTimer.current = window.setTimeout(() => {
              setSub(hasSub ? it.id : null);
              setSubKb(false);
            }, hasSub ? 60 : 180);
          }}>
            <button
              type="button"
              role={it.checked !== undefined ? (it.radio ? 'menuitemradio' : 'menuitemcheckbox') : 'menuitem'}
              aria-checked={it.checked}
              aria-haspopup={hasSub ? 'menu' : undefined}
              aria-expanded={hasSub ? sub === it.id : undefined}
              data-sub={hasSub ? it.id : undefined}
              className={`pk-menu-item ${it.description && !compact ? 'has-desc' : ''} ${it.tall ? 'is-tall' : ''} ${sub === it.id ? 'is-open' : ''}`}
              disabled={it.disabled}
              title={it.hint ?? (compact || props.wide ? it.description : undefined)}
              onClick={(e) => {
                if (hasSub) {
                  setSub(sub === it.id ? null : it.id);
                  setSubKb(e.detail === 0); // Enter / Space
                  return;
                }
                props.onClose();
                it.action?.();
              }}
            >
              <span className="pk-menu-mark" aria-hidden>
                {it.checked ? (
                  <span className={it.radio ? 'pk-menu-dot' : 'pk-menu-box is-checked'}>{!it.radio && <span className="pk-menu-tick" />}</span>
                ) : it.checked === false && !it.radio ? (
                  <span className="pk-menu-box" />
                ) : it.icon ? (
                  <Icon name={it.icon} />
                ) : null}
              </span>
              <span className="pk-menu-text">
                <span className="pk-menu-label">
                  {it.label}
                  {it.swatches && (
                    <span className="pk-menu-swatches" aria-hidden>
                      {it.swatches.slice(0, 6).map((c, k) => (
                        <span key={k} style={{ background: c }} />
                      ))}
                    </span>
                  )}
                </span>
                {it.description && !compact && <span className="pk-menu-desc">{it.description}</span>}
              </span>
              {it.accel && <span className="pk-menu-accel">{it.accel}</span>}
              {hasSub && <Icon name="chevron-right" className="pk-menu-subarrow" />}
            </button>
            {hasSub && sub === it.id && (
              <SubMenu
                items={it.submenu!}
                seed={`${props.seed}/${it.id}`}
                autoFocus={subKb}
                onClose={props.onClose}
                onBack={() => {
                  setSub(null);
                  (ref.current?.querySelector(`[data-sub="${it.id}"]`) as HTMLElement | null)?.focus();
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * A submenu opens to the right of its row; if there is no room it flips to the left, and if there is
 * no room on either side (wide menus, small windows) it overlaps the parent, hugging the window edge.
 * It also moves up as far as needed to stay above the bottom of the window.
 */
function SubMenu(props: { items: MenuItem[]; seed: string; onClose: () => void; onBack: () => void; autoFocus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ flip: boolean; dx: number; dy: number } | null>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    const el = host?.firstElementChild as HTMLElement | null;
    const row = host?.parentElement;
    if (!host || !el || !row) return;
    const rr = row.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const OVERLAP = 4; // matches the CSS calc(100% - 4px)
    let flip = false;
    let dx = 0;
    if (rr.right - OVERLAP + w > vw - 6) {
      if (rr.left + OVERLAP - w >= 6) flip = true;
      else dx = Math.max(6, vw - 6 - w) - (rr.right - OVERLAP);
    }
    const top = rr.top - 14; // CSS top: -14px
    const over = top + h - (vh - 8);
    const dy = over > 0 ? -Math.min(over, Math.max(0, top - 8)) : 0;
    setPos({ flip, dx, dy });
  }, []);
  return (
    <div
      ref={ref}
      className={`pk-submenu ${pos?.flip ? 'is-flipped' : ''}`}
      style={{ marginTop: pos?.dy || undefined, marginLeft: pos?.dx || undefined, visibility: pos ? undefined : 'hidden' }}
    >
      <NotepadMenu items={props.items} seed={props.seed} onClose={props.onClose} onSideways={(d) => d < 0 && props.onBack()} autoFocus={props.autoFocus} nested />
    </div>
  );
}

function menuItems(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll(':scope > .pk-menu-row > .pk-menu-item:not([disabled])')) as HTMLElement[];
}

function focusItem(root: HTMLElement | null, i: number) {
  menuItems(root)[i]?.focus();
}
