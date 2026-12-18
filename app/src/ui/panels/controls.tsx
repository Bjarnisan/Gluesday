/**
 * Small composite controls for the panels, built only from kit components.
 * OWNER: panels/viewport agent.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Field, Panel, TextInput } from '../kit';

/** Label that marks a value overridden on this layer (vs. following the project style). */
export function OvrLabel(props: { text: ReactNode; overridden?: boolean; onReset?: () => void; hint?: string }) {
  if (!props.overridden) return <span className="pp-lbl">{props.text}</span>;
  return (
    <span className="pp-lbl is-ovr">
      {props.text}
      <OvrDot onReset={props.onReset} hint={props.hint} />
    </span>
  );
}

/**
 * A control label with the ↺ mark as plain text + the mark, NOT one element. The kit names a range input from its
 * label's text (`textOf` reads strings and arrays, not elements), so `label={<OvrLabel …/>}` left every look slider
 * without an accessible name. Styled like OvrLabel through `:has(> .pp-ovr-dot)` (panels.css).
 */
export function ovrLabel(text: string, overridden: boolean, onReset?: () => void, hint?: string): ReactNode {
  return overridden ? [text, <OvrDot key="ovr" onReset={onReset} hint={hint} />] : text;
}

/** The ↺ mark: changed on this piece; click it (or Enter / Space on it) to follow the style again. */
function OvrDot(props: { onReset?: () => void; hint?: string }) {
  return (
    <span
      className="pp-ovr-dot"
      role="button"
      tabIndex={0}
      aria-label="Follow the style again"
      title={props.hint ?? 'Changed on this piece (not from the style) — click to follow the style again'}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        props.onReset?.();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          props.onReset?.();
        }
      }}
    >
      ↺
    </span>
  );
}

/** The accessible name of a NumField: its label text plus the unit, e.g. "X (mm)". */
export function numFieldName(label: ReactNode, suffix?: string): string | undefined {
  return typeof label === 'string' ? `${label}${suffix ? ` (${suffix})` : ''}` : undefined;
}

/**
 * Numeric text field. The typed text stays as typed and is committed on Enter or when the field loses focus (typing
 * "120" no longer jumps through 1 and 12 on the way); Escape puts the old value back. The arrow keys
 * step and commit at once (Shift: ten steps). Built from the kit TextInput.
 */
export function NumField(props: {
  label: ReactNode;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  digits?: number;
  suffix?: string;
  hint?: string;
  /** Spoken name (default: the label text plus the unit, "X (mm)"). */
  ariaLabel?: string;
}) {
  const digits = props.digits ?? 1;
  const fmt = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(digits))) : '');
  const [text, setText] = useState(fmt(props.value));
  const focused = useRef(false);
  const cancel = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(props.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value, digits]);
  const clamp = (v: number) => Math.max(props.min ?? -Infinity, Math.min(props.max ?? Infinity, v));
  const commitText = (s: string) => {
    const v = parseFloat(s.replace(',', '.'));
    if (Number.isFinite(v) && clamp(v) !== props.value) props.onChange(clamp(v));
  };
  const step = props.step ?? 1;
  return (
    <span
      className="pp-num"
      title={props.hint}
      onFocus={() => {
        focused.current = true;
        cancel.current = false;
      }}
      onBlur={() => {
        if (!cancel.current) commitText(text);
        cancel.current = false;
        focused.current = false;
        setText(fmt(props.value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const k = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
          const v = clamp(props.value + k);
          props.onChange(v);
          setText(fmt(v));
        } else if (e.key === 'Enter') {
          commitText(text);
          // (the blur that follows finds the value already committed: no second undo step)
          cancel.current = true;
          (e.target as HTMLElement).blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cancel.current = true;
          setText(fmt(props.value));
          (e.target as HTMLElement).blur();
        }
      }}
    >
      <Field label={props.label} inline>
        <span className="pp-num-box">
          <TextInput value={text} onChange={setText} ariaLabel={props.ariaLabel ?? numFieldName(props.label, props.suffix)} />
          {props.suffix && <span className="pp-num-suffix">{props.suffix}</span>}
        </span>
      </Field>
    </span>
  );
}

/** The fold the user chose for a section (true = folded), or null when they have not chosen one (or storage is unavailable). */
export function storedCollapse(key: string): boolean | null {
  try {
    const v = localStorage.getItem(key);
    return v === '1' ? true : v === '0' ? false : null;
  } catch {
    return null;
  }
}

/** A properties section: kit Panel with an optional "Reset to style" action. */
export function Section(props: {
  title: ReactNode;
  children: ReactNode;
  onReset?: () => void;
  canReset?: boolean;
  tone?: 'default' | 'alt' | 'note';
  className?: string;
  collapsible?: boolean;
  id?: string;
  /** Tooltip of the reset button (default: about this piece). */
  resetHint?: string;
  /** Label of the reset button (default "↺ Reset to style"). */
  resetLabel?: string;
  /** Start folded (e.g. a low-impact section on flat styles). A caret the user clicked is remembered and wins. */
  defaultCollapsed?: boolean;
}) {
  const key = `pp-collapsed:${props.id ?? String(props.title)}`;
  const [collapsed, setCollapsed] = useState(() => storedCollapse(key) ?? !!props.defaultCollapsed);
  // the same section stays mounted when the style (or piece) changes what it should start as: follow it while the user
  // has not folded or opened it themselves
  useEffect(() => {
    if (storedCollapse(key) === null) setCollapsed(!!props.defaultCollapsed);
  }, [key, props.defaultCollapsed]);
  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(key, collapsed ? '0' : '1');
    } catch {
      /* ignore */
    }
  };
  const title = props.collapsible ? (
    <button type="button" className="pp-sec-toggle" onClick={toggle} aria-expanded={!collapsed}>
      <span className={`pp-caret ${collapsed ? 'is-collapsed' : ''}`} aria-hidden>
        ▾
      </span>
      {props.title}
    </button>
  ) : (
    props.title
  );
  return (
    <Panel
      title={title}
      seed={props.id}
      tone={props.tone}
      className={`pp-section ${props.className ?? ''} ${collapsed ? 'is-collapsed' : ''}`}
      actions={
        props.onReset && !collapsed ? (
          <Button size="sm" variant="plain" disabled={!props.canReset} onClick={props.onReset} title={props.resetHint ?? 'Forget the changes made on this piece and follow the project style again'}>
            {props.resetLabel ?? '↺ Reset to style'}
          </Button>
        ) : undefined
      }
    >
      {collapsed ? null : props.children}
    </Panel>
  );
}

/** Two-column row helper. */
export function Row(props: { children: ReactNode; className?: string }) {
  return <div className={`pp-frow ${props.className ?? ''}`}>{props.children}</div>;
}

/** Small row of named stop buttons under a slider (e.g. skill levels). */
export function Stops(props: { stops: { label: string; value: number; hint?: string }[]; value: number; onPick: (v: number) => void }) {
  let nearest = 0;
  props.stops.forEach((s, i) => {
    if (Math.abs(s.value - props.value) < Math.abs(props.stops[nearest].value - props.value)) nearest = i;
  });
  return (
    <div className="pp-stops">
      {props.stops.map((s, i) => (
        <Button key={s.label} size="sm" variant={i === nearest ? 'chip' : 'plain'} active={i === nearest && Math.abs(s.value - props.value) < 0.04} onClick={() => props.onPick(s.value)} title={s.hint}>
          {s.label}
        </Button>
      ))}
    </div>
  );
}
