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
      <span
        className="pp-ovr-dot"
        role="button"
        tabIndex={-1}
        title={props.hint ?? 'Changed on this piece (not from the style) — click to follow the style again'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          props.onReset?.();
        }}
      >
        ↺
      </span>
    </span>
  );
}

/**
 * Numeric text field (commits while typing when the text parses; arrow keys / wheel step).
 * Built from the kit TextInput.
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
}) {
  const digits = props.digits ?? 1;
  const fmt = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(digits))) : '');
  const [text, setText] = useState(fmt(props.value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(props.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value, digits]);
  const clamp = (v: number) => Math.max(props.min ?? -Infinity, Math.min(props.max ?? Infinity, v));
  const commit = (s: string) => {
    setText(s);
    const v = parseFloat(s.replace(',', '.'));
    if (Number.isFinite(v)) props.onChange(clamp(v));
  };
  const step = props.step ?? 1;
  return (
    <span
      className="pp-num"
      title={props.hint}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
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
        } else if (e.key === 'Enter' || e.key === 'Escape') {
          (e.target as HTMLElement).blur();
        }
      }}
    >
      <Field label={props.label} inline>
        <span className="pp-num-box">
          <TextInput value={text} onChange={commit} />
          {props.suffix && <span className="pp-num-suffix">{props.suffix}</span>}
        </span>
      </Field>
    </span>
  );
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
}) {
  const key = `pp-collapsed:${props.id ?? String(props.title)}`;
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(key, collapsed ? '0' : '1');
    } catch {
      /* ignore */
    }
  };
  const title = props.collapsible ? (
    <span className="pp-sec-toggle" onClick={toggle} role="button" aria-expanded={!collapsed}>
      <span className={`pp-caret ${collapsed ? 'is-collapsed' : ''}`}>▾</span>
      {props.title}
    </span>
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
