/**
 * PaperSelect (UI-11): a button showing the current value that opens a paper-menu listbox in place of the native <select> popup.
 *
 *  - Keyboard (button closed): Alt+Down / Down / Up / Enter / Space open it; a letter opens it on the matching row.
 *    Open: Up / Down move, Home / End jump, Enter / Space pick, Escape closes (focus back on the button), Tab picks the
 *    highlighted row and moves on, a letter jumps to the next row starting with what was typed (type-ahead, 700 ms).
 *  - The highlighted row is announced through aria-activedescendant (focus stays on the listbox).
 *  - Closing (pick, Esc, outside click) keeps the menu for the 140 ms exit (useExit); reduced motion closes at once.
 *  - Paper: chip paper + chip ink tokens, a hand-cut outline and edge like .pk-btn (paper.css), 44 px rows, kept inside the viewport.
 *
 * Imports only ./paperGeometry, ./paperCraft, ./icons, ./useExit and the theme hook (never ./index), so the kit index can re-export it.
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { strHash } from './paperGeometry';
import { paperVars } from './paperCraft';
import { useAnew } from './anew';
import { Icon } from './icons';
import { setClosing, useExit } from './useExit';
import { useUiTheme } from '../theme/useUiTheme';

export interface PaperSelectOption<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

/** Row height of the menu in px (a 44 px touch target; the CSS says the same). */
export const PAPER_SELECT_ROW = 44;
/** How long a type-ahead prefix lives, ms. */
export const TYPEAHEAD_MS = 700;

/** Where an open listbox's highlight goes for `key` from row `cur` of `n` (no wrap, as a native list); null for other keys. */
export function listboxTarget(key: string, cur: number, n: number): number | null {
  if (n <= 0) return null;
  const at = Math.min(n - 1, Math.max(0, cur));
  switch (key) {
    case 'ArrowDown':
      return Math.min(n - 1, at + 1);
    case 'ArrowUp':
      return Math.max(0, at - 1);
    case 'Home':
      return 0;
    case 'End':
      return n - 1;
    default:
      return null;
  }
}

/**
 * Type-ahead: the row to highlight after typing `ch` with `prev` already typed (within TYPEAHEAD_MS). The same letter typed
 * again cycles through the rows starting with it; a longer prefix stays on a row it still matches. Returns the new prefix
 * and row (row -1: nothing matches).
 */
export function typeahead(labels: readonly string[], cur: number, prev: string, ch: string): { prefix: string; index: number } {
  const c = ch.toLowerCase();
  const n = labels.length;
  const starts = (i: number, p: string) => labels[i].toLowerCase().startsWith(p);
  if (!n) return { prefix: prev + c, index: -1 };
  const at = Math.min(n - 1, Math.max(0, cur));
  // a first letter, or the same letter again: look from the row after the current one, wrapping (prefix is that letter)
  if (prev === '' || [...prev].every((x) => x === c)) {
    for (let k = 1; k <= n; k++) {
      const i = (at + k) % n;
      if (starts(i, c)) return { prefix: c, index: i };
    }
    return { prefix: c, index: -1 };
  }
  // a longer prefix: the current row if it still matches, else the next that does
  const p = prev + c;
  for (let k = 0; k < n; k++) {
    const i = (at + k) % n;
    if (starts(i, p)) return { prefix: p, index: i };
  }
  return { prefix: p, index: -1 };
}

/** Menu placement: below the button, or above when there is no room, clamped into the viewport. */
export function menuPlacement(btn: { left: number; top: number; bottom: number; width: number }, menuH: number, vw: number, vh: number, minW = 0): { left: number; top: number; width: number; maxHeight: number } {
  const width = Math.max(btn.width, minW);
  const left = Math.max(8, Math.min(btn.left, vw - 8 - width));
  const below = vh - 8 - (btn.bottom + 4);
  const above = btn.top - 4 - 8;
  const up = menuH > below && above > below;
  const maxHeight = Math.max(PAPER_SELECT_ROW, Math.min(menuH, up ? above : below));
  const top = up ? Math.max(8, btn.top - 4 - maxHeight) : btn.bottom + 4;
  return { left, top, width, maxHeight };
}

interface PaperSelectProps<T extends string> {
  value: T;
  options: PaperSelectOption<T>[];
  onChange: (v: T) => void;
  /** Spoken name (as the native select had). */
  ariaLabel?: string;
  hint?: string;
  disabled?: boolean;
  testId?: string;
  className?: string;
}

export function PaperSelect<T extends string>(props: PaperSelectProps<T>) {
  return <PaperSelectBox<T> key={useAnew()} {...props} />;
}

function PaperSelectBox<T extends string>(props: PaperSelectProps<T>) {
  const theme = useUiTheme();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const typed = useRef<{ prefix: string; at: number }>({ prefix: '', at: 0 });
  const { options } = props;
  const picked = Math.max(0, options.findIndex((o) => o.value === props.value));
  const seed = strHash(props.ariaLabel ?? props.testId ?? uid);
  const { mounted, closing } = useExit(open);
  useLayoutEffect(() => {
    setClosing(popRef.current, closing);
  }, [closing]);

  const openAt = (i: number) => {
    setHi(i);
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus({ preventScroll: true });
  };
  const pick = (i: number, refocus = true) => {
    const o = options[i];
    close(refocus);
    if (o && o.value !== props.value) props.onChange(o.value);
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    setPos(menuPlacement(r, options.length * PAPER_SELECT_ROW + 20, window.innerWidth, window.innerHeight, 120));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // opening focuses the listbox so the keys act on it
  useEffect(() => {
    if (open && pos) popRef.current?.focus({ preventScroll: true });
  }, [open, pos]);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, [open]);
  // the highlighted row stays in view
  useEffect(() => {
    if (open && pos) popRef.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [hi, open, pos]);

  const typeKey = (key: string, from: number): number => {
    const now = Date.now();
    const prev = now - typed.current.at <= TYPEAHEAD_MS ? typed.current.prefix : '';
    const r = typeahead(
      options.map((o) => o.label),
      from,
      prev,
      key,
    );
    typed.current = { prefix: r.prefix, at: now };
    return r.index;
  };

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (props.disabled || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      // (Alt+Down goes on to the menu bar: it must see that Alt was not tapped alone, or letting go of Alt opens the File menu)
      if (!e.altKey) e.stopPropagation();
      openAt(picked);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.stopPropagation(); // (a focused dropdown is a form control: its arrows must not nudge the selected piece)
    } else if (e.key.length === 1 && !e.altKey) {
      const i = typeKey(e.key, picked);
      if (i >= 0) {
        e.preventDefault();
        openAt(i);
      }
    }
  };
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) return;
    if (e.altKey && e.key === 'ArrowUp') {
      // the other half of Alt+Down: take the highlighted row and close (not stopped, see onButtonKey)
      e.preventDefault();
      pick(hi);
      return;
    }
    const to = listboxTarget(e.key, hi, options.length);
    if (to !== null) {
      e.preventDefault();
      if (!e.altKey) e.stopPropagation(); // (arrows must not also nudge the selected piece on the card)
      setHi(to);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      pick(hi);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      e.stopPropagation(); // (Left / Right do nothing in a list, but must not nudge the selected piece either)
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      // Tab commits the highlighted row and moves on
      pick(hi, false);
    } else if (e.key.length === 1 && !e.altKey) {
      e.stopPropagation();
      const i = typeKey(e.key, hi);
      if (i >= 0) setHi(i);
    }
  };

  const listId = `${uid}-list`;
  return (
    <span className={`pk-psel ${open ? 'is-open' : ''} ${props.className ?? ''}`}>
      <button
        ref={btnRef}
        type="button"
        className="pk-psel-btn"
        style={{ ...paperVars(seed, theme.edges.chipAmp * 0.7, 0) }}
        disabled={props.disabled}
        title={props.hint}
        aria-label={props.ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-testid={props.testId}
        onClick={() => (open ? close(false) : openAt(picked))}
        onKeyDown={onButtonKey}
      >
        <span className="pk-psel-value">{options[picked]?.label ?? ''}</span>
        <Icon name="chevron-down" className="pk-psel-arrow" />
      </button>
      {mounted &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            id={listId}
            className="pk-psel-pop"
            role="listbox"
            tabIndex={-1}
            aria-label={props.ariaLabel}
            aria-activedescendant={`${uid}-o${hi}`}
            style={{ left: pos.left, top: pos.top, minWidth: pos.width, maxHeight: pos.maxHeight, ...paperVars(seed + 7, theme.edges.chipAmp * 0.7, 0) }}
            onKeyDown={onListKey}
            onBlur={(e) => {
              const to = e.relatedTarget as Node | null;
              if (to && !popRef.current?.contains(to) && !btnRef.current?.contains(to)) setOpen(false);
            }}
          >
            {options.map((o, i) => (
              <div
                key={o.value}
                id={`${uid}-o${i}`}
                data-i={i}
                data-value={o.value}
                role="option"
                aria-selected={o.value === props.value}
                title={o.hint}
                className={`pk-psel-opt ${i === hi ? 'is-hi' : ''} ${o.value === props.value ? 'is-picked' : ''}`}
                onPointerMove={() => i !== hi && setHi(i)}
                onClick={() => pick(i)}
              >
                {o.label}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </span>
  );
}
