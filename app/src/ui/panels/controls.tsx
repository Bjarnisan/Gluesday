/**
 * Small composite controls for the panels, built only from kit components.
 * OWNER: panels/viewport agent.
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Field, Panel, saysTheSame, TextInput, textOf } from '../kit';
import { LevelScope } from '../level/LevelScope';
import type { SectionLevel } from '../level/levels';
import { useAnew } from '../kit/anew';
import { MoreSettings } from '../level/MoreSettings';
import { useScopeInfo } from '../level/scopeContext';
import { resetNote } from '../level/wording';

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
 * step and commit at once (Shift: ten steps). A field that is left saying what it said when it was entered writes nothing: it shows the
 * value rounded, and the rounded number is not the value. Built from the kit TextInput.
 */
interface NumFieldProps {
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
}

/** (for another piece it is another field: what was typed for the piece before is not carried over, kit/anew.ts) */
export function NumField(props: NumFieldProps) {
  return <NumFieldBox key={useAnew()} {...props} />;
}

function NumFieldBox(props: NumFieldProps) {
  const digits = props.digits ?? 1;
  const fmt = (v: number) => (Number.isFinite(v) ? String(Number(v.toFixed(digits))) : '');
  const [text, setText] = useState(fmt(props.value));
  const focused = useRef(false);
  /** What it said when it was entered, or after the last step or commit: only something else is a new value. */
  const said = useRef(text);
  const cancel = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(props.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value, digits]);
  const clamp = (v: number) => Math.max(props.min ?? -Infinity, Math.min(props.max ?? Infinity, v));
  const commitText = (s: string) => {
    if (saysTheSame(s, said.current)) return;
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
        said.current = text;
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
          said.current = fmt(v);
          setText(said.current);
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

export interface SectionProps {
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
  /**
   * Simple / All settings (docs/SIMPLE_INTERFACE.md): `simple` is shown at both levels, `all` is not shown in Simple at all.
   * Required: a section that lost it at run time hides nothing and is noted once (level/warn.ts).
   */
  level: SectionLevel;
  /** What the "more" chip counts, as a plural ('settings' default, 'tools', 'options'). */
  noun?: string;
  /** A short plain list under the chip's count (dialogs). */
  contains?: string;
  /** One quiet line under a closed chip (where a hidden default shapes the result). */
  recap?: string;
  /** `auto` (default) draws the chip at the foot of the body, `manual` leaves it to the caller (`<MoreSettings/>`), `none` has no chip. */
  chip?: 'auto' | 'manual' | 'none';
  /** The section differs from the style where only the section (not each field) is known to: "(differs from the style)". */
  sectionChanged?: boolean;
}

/**
 * A properties section: kit Panel with an optional "Reset to style" action, inside a LevelScope (level/): with no `level` the
 * scope is inert and the markup is exactly what it was before the level kit (sectionBaseline.test.tsx).
 */
export function Section(props: SectionProps) {
  return (
    <LevelScope
      id={props.id ?? textOf(props.title)}
      title={textOf(props.title)}
      level={props.level}
      noun={props.noun}
      contains={props.contains}
      recap={props.recap}
      chip={props.chip === 'none' ? 'none' : 'manual'}
      sectionChanged={props.sectionChanged}
    >
      <SectionFrame {...props} />
    </LevelScope>
  );
}

function SectionFrame(props: SectionProps) {
  const key = `pp-collapsed:${props.id ?? String(props.title)}`;
  const [folded, setCollapsed] = useState(() => storedCollapse(key) ?? !!props.defaultCollapsed);
  // the same section stays mounted when the style (or piece) changes what it should start as: follow it while the user
  // has not folded or opened it themselves
  useEffect(() => {
    if (storedCollapse(key) === null) setCollapsed(!!props.defaultCollapsed);
  }, [key, props.defaultCollapsed]);
  // the level kit (inert, and so all of this a no-op, for a section with no declared level)
  const scope = useScopeInfo();
  const declared = !!scope && !scope.inert;
  // Simple: this section is its header plus the chip, or was opened from the footnote and has a button to put it away: no caret
  const chipOnly = declared && (scope.chipOnly || scope.opened);
  const collapsed = folded && !(declared && scope.opened);
  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(key, collapsed ? '0' : '1');
    } catch {
      /* ignore */
    }
  };
  const hiddenChanged = declared ? scope.summary.hiddenChanged : 0;
  const note = resetNote(hiddenChanged);
  const resetHint = props.resetHint ?? 'Forget the changes made on this piece and follow the project style again';
  const resetLabel = props.resetLabel ?? '↺ Reset to style';
  const title =
    props.collapsible && !chipOnly ? (
      <button type="button" className="pp-sec-toggle" onClick={toggle} aria-expanded={!collapsed}>
        <span className={`pp-caret ${collapsed ? 'is-collapsed' : ''}`} aria-hidden>
          ▾
        </span>
        {props.title}
        {/* a folded section shows neither its chip nor its reset button: say here that something in it was changed */}
        {declared && collapsed && props.canReset && typeof props.title === 'string' ? <span className="lv-fold-note"> (changed)</span> : null}
      </button>
    ) : (
      props.title
    );
  const body = collapsed ? null : props.children;
  // a collapsed section mounts no children, so it shows no chip; the body and the chip keep their own slots so the chip
  // appearing never remounts the controls
  const chip = declared && !collapsed && ((props.chip ?? 'auto') === 'auto' || scope.opened) ? <MoreSettings /> : null;
  return (
    <Panel
      title={title}
      seed={props.id}
      tone={props.tone}
      className={`pp-section ${props.className ?? ''} ${collapsed ? 'is-collapsed' : ''}${declared && scope.frameHidden ? ' lv-frame-hidden' : ''}`}
      actions={
        props.onReset && !collapsed ? (
          <Button size="sm" variant="plain" disabled={!props.canReset} onClick={props.onReset} title={note ? `${resetHint} ${note}` : resetHint} seed={note ? resetLabel : undefined}>
            {note ? (
              <>
                {resetLabel}
                <span className="lv-sr-only"> {note}</span>
              </>
            ) : (
              resetLabel
            )}
          </Button>
        ) : undefined
      }
    >
      {declared ? [<Fragment key="lv-body">{body}</Fragment>, <Fragment key="lv-chip">{chip}</Fragment>] : body}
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
