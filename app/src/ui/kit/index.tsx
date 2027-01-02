/**
 * UI kit: the ONLY building blocks panels/dialogs should use, so the paper-craft themes apply
 * everywhere. OWNER: UI theme agent (may restyle and extend; must keep these props working).
 *
 * Paper-craft rendering conventions:
 *  - big surfaces (Panel, Dialog, menus) draw a <PaperSheet/> behind their content: a measured,
 *    deterministic cut/torn outline (clip-path) with a paper core band, texture and soft shadow.
 *  - chips/buttons draw their paper in a ::before (paper.css: a size-agnostic hand-cut outline, a slight
 *    seeded tilt, a visible edge and shadow; paperVars() supplies the seed's part), so a control's box and
 *    its label never move, turn or get a filter.
 */
import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { chipPolygon, sheetOutline, strHash, tapePolygon, hash32, type EdgeKind, type EdgeSet } from './paperGeometry';
import { Icon, type IconName } from './icons';
import { useUiTheme } from '../theme/useUiTheme';
import './kit.css';
import './paper.css';
import './surfaces.css';
import './thumbFx.css';
import { setClosing, useExit } from './useExit';
import { useAnew } from './anew';
import { useOwnValue } from './ownValue';
import { gripped, stepped } from './pulled';
import { DialogHostContext } from './useDialogHost';
import { thumbFxOf, thumbFxProps, type ThumbFxKey } from './thumbFx';
import { chipRadius, paperVars } from './paperCraft';

export { Icon, ICON_NAMES } from './icons';
export { THUMB_FX, THUMB_KINDS, type ThumbFx, type ThumbFxKey, type ThumbKind } from './thumbFx';
export type { IconName } from './icons';
export type { EdgeKind, EdgeSet } from './paperGeometry';
export { Switch, type SwitchProps } from './Switch';
export { TicketStrip, type TicketOption } from './TicketStrip';
import { chipsKeyDown } from './radioKeys';
export { chipsKeyDown, radioTarget } from './radioKeys';
export { CRAFT_LIMITS } from './paperCraft';
import { PaperSelect } from './PaperSelect';
import { PAPER } from '../../model/paperColours';
import { beginDrag, endDrag } from '../../project/history/coalesce';
import { atPageStart, notAnyMore } from './sizeAtStart';
export { PaperSelect, type PaperSelectOption } from './PaperSelect';

type Children = { children?: React.ReactNode };

/** Stable numeric seed from a string/number, falling back to the React id of the instance. */
function useSeed(key?: string | number | null): number {
  const id = useId();
  return useMemo(() => (key != null && key !== '' ? (typeof key === 'number' ? key >>> 0 : strHash(String(key))) : strHash(id)), [key, id]);
}

/**
 * The text of a label: strings and numbers, arrays of them, and elements (a label made of an element such as
 * `<OvrLabel text="Skill" />` reads its `text` prop, any other element what it wraps). Parts marked aria-hidden
 * (a decoration) are left out.
 */
export function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) {
    const p = node.props as { text?: React.ReactNode; children?: React.ReactNode; 'aria-hidden'?: unknown };
    const hidden = p['aria-hidden'];
    if (hidden && hidden !== 'false') return '';
    return textOf(p.text ?? p.children);
  }
  return '';
}

/** A displayed value as a screen reader should say it: "40%" -> "40 percent", "2.5 mm" -> "2.5 millimetres", "3×" -> "3 times", "45°" -> "45 degrees". */
export function spokenValue(s: string): string {
  return s
    .replace(/%/g, ' percent')
    .replace(/\s*×\s*/g, ' times ')
    .replace(/\s*(?<![A-Za-z])mm\b/g, ' millimetres')
    .replace(/\s*°/g, ' degrees')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Rough width in px of a button from its label, for the tilt cap (a wide paper turns less). */
function labelWidth(label: string, icon: boolean, size: 'sm' | 'md' | 'lg'): number {
  const em = size === 'sm' ? 6.5 : size === 'lg' ? 9.5 : 7.5;
  return 28 + label.length * em + (icon ? 26 : 0);
}

// ---------------------------------------------------------------------------
// Paper sheet + tape (decorative building blocks)
// ---------------------------------------------------------------------------

export type TapeMode = 'auto' | 'none' | 'top' | 'corners' | 'corners-4' | 'side';

/** Edges a theme would cut a sheet with (deterministic per seed). */
export function themedEdges(main: EdgeKind, tornChance: number, seed: number): EdgeSet {
  const e = [0, 1, 2, 3].map((i) => (hash32(seed, 400 + i) < tornChance ? 'torn' : main)) as EdgeSet;
  return e;
}

/**
 * A sheet of paper filling its (position: relative) parent, drawn behind the content.
 * Measures itself so the cut/torn outline is pixel-exact and stable while resizing.
 */
export function PaperSheet(props: {
  seed?: string | number;
  edges?: EdgeSet | 'auto';
  /** Paper colour (default: theme panel paper picked by seed). */
  color?: string;
  texture?: 'paper' | 'chip' | 'notepad' | 'none';
  tape?: TapeMode;
  amp?: number;
  className?: string;
  /** Draw the lifted-corner shading. */
  curl?: boolean;
  shadow?: boolean;
}) {
  const theme = useUiTheme();
  const seed = useSeed(props.seed);
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setSize((s) => (s && s[0] === w && s[1] === h ? s : [w, h]));
    };
    if (!atPageStart(el, measure)) measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => (notAnyMore(el), ro.disconnect());
  }, []);

  const edges: EdgeSet = props.edges && props.edges !== 'auto' ? props.edges : themedEdges(theme.edges.main, theme.edges.tornChance, seed);
  const outline = size ? sheetOutline(size[0], size[1], seed, edges, props.amp ?? theme.edges.amp, theme.edges.skew) : null;
  const color = props.color ?? theme.panelPapers[seed % theme.panelPapers.length];
  const tex = props.texture ?? 'paper';
  const tape = props.tape ?? 'none';

  return (
    <span ref={ref} className={`pk-sheet ${props.shadow === false ? 'no-shadow' : ''} ${props.className ?? ''}`} aria-hidden style={{ ['--sheet-color' as string]: color } as React.CSSProperties}>
      {outline && (
        <span className="pk-sheet-paper">
          {outline.core && <span className="pk-sheet-core" style={{ clipPath: outline.core }} />}
          <span className={`pk-sheet-face pk-tex-${tex} ${props.curl ? 'has-curl' : ''}`} style={{ clipPath: outline.face }} />
        </span>
      )}
      {tape !== 'none' && <SheetTapes mode={tape} seed={seed} />}
    </span>
  );
}

function SheetTapes(props: { mode: TapeMode; seed: number }) {
  const theme = useUiTheme();
  if (theme.tape === 'none' || props.mode === 'none') return null;
  const s = props.seed;
  const r = (i: number) => hash32(s, 700 + i);
  const strips: { x: string; y: string; rot: number; jit?: number; len: number }[] = []; // (jit: how far off its angle the strip was stuck; --pk-tape-mess scales it)
  let mode = props.mode;
  if (mode === 'auto') mode = r(0) < 0.6 ? 'top' : 'corners';
  if (theme.tape === 'pin') {
    // push pins go through the paper, a little inside the edge
    const j = (i: number, k = 5) => ((r(i) - 0.5) * k).toFixed(1);
    if (mode === 'top') strips.push({ x: `${40 + r(1) * 20}%`, y: `${11 + r(2) * 3}px`, rot: 0, len: 0 });
    if (mode === 'side') strips.push({ x: '12px', y: `${30 + r(1) * 30}%`, rot: 0, len: 0 });
    if (mode === 'corners' || mode === 'corners-4') {
      strips.push({ x: `${13 + +j(4)}px`, y: `${13 + +j(5)}px`, rot: 0, len: 0 });
      strips.push({ x: `calc(100% - ${13 + +j(6)}px)`, y: `${13 + +j(7)}px`, rot: 0, len: 0 });
      if (mode === 'corners-4') {
        strips.push({ x: `${13 + +j(8)}px`, y: `calc(100% - ${13 + +j(9)}px)`, rot: 0, len: 0 });
        strips.push({ x: `calc(100% - ${13 + +j(10)}px)`, y: `calc(100% - ${13 + +j(11)}px)`, rot: 0, len: 0 });
      }
    }
  } else {
    if (mode === 'top') strips.push({ x: `${38 + r(1) * 24}%`, y: '1px', rot: 0, jit: (r(2) - 0.5) * 9, len: 64 + r(3) * 22 });
    if (mode === 'side') strips.push({ x: '0px', y: `${30 + r(1) * 30}%`, rot: 90, jit: (r(2) - 0.5) * 10, len: 56 + r(3) * 20 });
    if (mode === 'corners' || mode === 'corners-4') {
      strips.push({ x: '6px', y: '7px', rot: -43, jit: (0.5 - r(4)) * 10, len: 62 + r(5) * 16 });
      strips.push({ x: 'calc(100% - 6px)', y: '7px', rot: 43, jit: (r(6) - 0.5) * 10, len: 62 + r(7) * 16 });
      if (mode === 'corners-4') {
        strips.push({ x: '6px', y: 'calc(100% - 7px)', rot: 43, jit: (r(8) - 0.5) * 10, len: 58 + r(9) * 16 });
        strips.push({ x: 'calc(100% - 6px)', y: 'calc(100% - 7px)', rot: -43, jit: (0.5 - r(10)) * 10, len: 58 + r(11) * 16 });
      }
    }
  }
  return (
    <>
      {strips.map((t, i) => (
        <Tape key={i} seed={s + i * 17} style={{ left: t.x, top: t.y }} angle={t.rot} jitter={t.jit} length={t.len} />
      ))}
    </>
  );
}

const PIN_COLORS = ['#b3262e', '#2f6b47', '#d4a62a', '#2f5d8f', '#c23b6a', '#b3262e', '#3a3a3a'];

/**
 * A strip of tape (style follows the theme: masking, clear, washi, silver) or, for the corkboard
 * theme, a push pin. Absolutely positioned at its centre.
 */
export function Tape(props: { seed?: number; angle?: number; /** Degrees it is off that angle by hand (scaled by --pk-tape-mess). */ jitter?: number; length?: number; width?: number; style?: React.CSSProperties; kind?: 'masking' | 'clear' | 'washi' | 'silver' | 'pin' }) {
  const theme = useUiTheme();
  const kind = props.kind ?? (theme.tape === 'none' ? 'clear' : theme.tape);
  const seed = props.seed ?? 1;
  if (kind === 'pin') {
    return <span className="pk-pin" aria-hidden style={{ ['--pin' as string]: PIN_COLORS[seed % PIN_COLORS.length], ...props.style } as React.CSSProperties} />;
  }
  return (
    <span
      className={`pk-tape pk-tape-${kind}`}
      aria-hidden
      style={{
        width: props.length ?? 70,
        height: props.width ?? 19,
        ['--tape-rot' as string]: `${props.angle ?? 0}deg`,
        ['--tape-jit' as string]: `${(props.jitter ?? 0).toFixed(1)}deg`,
        ...props.style,
      }}
    >
      <span className="pk-tape-face" style={{ clipPath: tapePolygon(seed, 4 + (seed % 3)), backgroundPosition: `${(seed * 37) % 96}px 0` }} />
    </span>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------
export function Panel(props: Children & { title?: React.ReactNode; className?: string; tone?: 'default' | 'alt' | 'note'; actions?: React.ReactNode; style?: React.CSSProperties; seed?: string | number; tape?: TapeMode }) {
  const theme = useUiTheme();
  const tone = props.tone ?? 'default';
  const seedKey = props.seed ?? (textOf(props.title) || undefined);
  const seed = useSeed(seedKey);
  const color = tone === 'alt' ? theme.colors.panelAlt : tone === 'note' ? theme.colors.note : undefined;
  const edges: EdgeSet | 'auto' = tone === 'note' ? ['straight', 'cut', 'cut', 'cut'] : 'auto';
  const tape: TapeMode = props.tape ?? (tone === 'note' ? 'none' : hash32(seed, 5) < 0.55 ? 'top' : 'none');
  return (
    <section className={`pk-panel pk-tone-${tone} ${props.className ?? ''}`} style={props.style}>
      <PaperSheet seed={seed} color={color} edges={edges} tape={tape} curl={tone === 'note'} />
      {props.title != null && (
        <header className="pk-panel-head">
          <h3 className="pk-panel-title">{props.title}</h3>
          {props.actions && <div className="pk-panel-actions">{props.actions}</div>}
        </header>
      )}
      <div className="pk-panel-body">{props.children}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
export function Button(
  props: Children & {
    onClick?: (e: React.MouseEvent) => void;
    active?: boolean;
    disabled?: boolean;
    icon?: IconName;
    title?: string;
    variant?: 'chip' | 'tape' | 'plain' | 'primary' | 'danger';
    size?: 'sm' | 'md' | 'lg';
    className?: string;
    type?: 'button' | 'submit';
    /** Seed for the paper shape (defaults to the label text). */
    seed?: string | number;
    style?: React.CSSProperties;
    /** Takes the focus when it mounts (the safe answer of a question, so Enter never picks the dangerous one). */
    autoFocus?: boolean;
  },
) {
  const theme = useUiTheme();
  const label = textOf(props.children);
  const seed = useSeed(props.seed ?? (label || props.title || props.icon || undefined));
  const variant = props.variant ?? 'chip';
  const vars = variant === 'tape' ? ({ ['--tape-clip' as string]: tapePolygon(seed, 3), ['--chip-rot' as string]: `${((hash32(seed, 9) - 0.5) * 3).toFixed(2)}deg` } as React.CSSProperties) : paperVars(seed, theme.edges.chipAmp, 0.9, labelWidth(label, !!props.icon, props.size ?? 'md'));
  return (
    <button
      type={props.type ?? 'button'}
      className={`pk-btn pk-btn-${variant} pk-size-${props.size ?? 'md'} ${props.active ? 'is-active' : ''} ${props.className ?? ''}`}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      aria-pressed={props.active}
      autoFocus={props.autoFocus}
      style={{ ...vars, ...props.style }}
    >
      {props.icon && <Icon name={props.icon} />}
      {props.children != null && <span className="pk-btn-label">{props.children}</span>}
    </button>
  );
}

/** Size of an icon button in px (kit.css says the same). */
const ICON_BTN_PX = { sm: 30, md: 44, lg: 54 } as const;

export function IconButton(props: {
  icon: IconName;
  label: string;
  /** The tooltip, where it says more than the label. */
  title?: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  variant?: 'chip' | 'plain';
  /** -1 takes the button out of the Tab order (its row or group offers the same through the keyboard). */
  tabIndex?: number;
}) {
  const theme = useUiTheme();
  const seed = useSeed(props.label + props.icon);
  return (
    <button
      type="button"
      className={`pk-iconbtn pk-iconbtn-${props.variant ?? 'chip'} pk-size-${props.size ?? 'md'} ${props.active ? 'is-active' : ''} ${props.className ?? ''}`}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title ?? props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      tabIndex={props.tabIndex}
      style={paperVars(seed, theme.edges.chipAmp, 2.2, ICON_BTN_PX[props.size ?? 'md'])}
    >
      <Icon name={props.icon} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------
export function Field(props: Children & { label: React.ReactNode; hint?: string; inline?: boolean }) {
  return (
    <label className={`pk-field ${props.inline ? 'is-inline' : ''}`} title={props.hint}>
      <span className="pk-field-label">{props.label}</span>
      <span className="pk-field-control">{props.children}</span>
    </label>
  );
}

/**
 * Read a typed slider value ('+20', '−20', '-20', '20', ' 20 '): rounded to `step` (when given) and clamped to min..max.
 * Returns null when the text is not a number (the edit is then reverted).
 */
export function parseTypedValue(text: string, min: number, max: number, step?: number): number | null {
  const t = text.trim().replace(/[−–—]/g, '-').replace(/^\+/, '');
  if (t === '' || !/^-?\d*\.?\d+$/.test(t)) return null;
  let v = parseFloat(t);
  if (!Number.isFinite(v)) return null;
  if (step && step > 0) v = Math.round(v / step) * step;
  return Math.min(max, Math.max(min, v)) + 0; // (+ 0 turns -0 into 0)
}

/**
 * Whether a number field still says what it said when it was entered (typed and typed back counts as the same, and so do 19,1 and 19.10
 * for 19.1). A field shows its value rounded: one that is only visited must not write the rounded number, which moved a piece by a hair
 * and left a mark where it was stuck.
 */
export function saysTheSame(text: string, entered: string): boolean {
  const plain = (s: string): string => s.trim().replace(/[−–—]/g, '-').replace(',', '.').replace(/^\+/, '');
  const a = plain(text), b = plain(entered);
  return a === b || (/^-?(\d+\.?\d*|\.\d+)$/.test(a) && b !== '' && Number(a) === Number(b));
}

/**
 * Keyboard stepping for a Slider (CLR-22): arrows ±step, Shift+arrow / PageUp / PageDown ±10 steps, Home / End to the ends,
 * '0' back to `defaultValue` (when given). Returns the new value, or null when the key is not one of ours.
 * The result is snapped to the step grid (from min) and clamped.
 */
export function keyboardSliderValue(key: string, shift: boolean, value: number, min: number, max: number, step: number, defaultValue?: number): number | null {
  const big = step * 10;
  let v: number;
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      v = value + (shift ? big : step);
      break;
    case 'ArrowDown':
    case 'ArrowLeft':
      v = value - (shift ? big : step);
      break;
    case 'PageUp':
      v = value + big;
      break;
    case 'PageDown':
      v = value - big;
      break;
    case 'Home':
      v = min;
      break;
    case 'End':
      v = max;
      break;
    case '0':
      if (defaultValue === undefined) return null;
      v = defaultValue;
      break;
    default:
      return null;
  }
  if (step > 0) v = min + Math.round((v - min) / step) * step;
  return Math.min(max, Math.max(min, Math.round(v * 1e6) / 1e6)) + 0;
}

/** The readout of a Slider that can be typed into: click (or Enter/Space on) the value, type, Enter commits, Escape reverts. */
function TypedValue(props: { value: number; shown: string; min: number; max: number; step?: number; label: string; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const done = useRef(false);
  const entered = useRef('');
  if (text === null) {
    return (
      <span className="pk-slider-value">
        <button
          type="button"
          className="pk-slider-value-btn"
          title="Click to type an exact value"
          aria-label={`${props.label} value, ${props.shown}. Activate to type a number`}
          onClick={() => {
            done.current = false;
            entered.current = String(Math.round(props.value * 100) / 100);
            setText(entered.current);
          }}
        >
          {props.shown}
        </button>
      </span>
    );
  }
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (commit && !saysTheSame(text, entered.current)) {
      const v = parseTypedValue(text, props.min, props.max, props.step);
      if (v !== null && v !== props.value) props.onChange(v);
    }
    setText(null);
  };
  return (
    <span className="pk-slider-value">
      <input
        className="pk-slider-value-input"
        type="text"
        inputMode="numeric"
        autoFocus
        size={5}
        value={text}
        aria-label={`${props.label} exact value`}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          e.stopPropagation(); // arrows and letters must not nudge the selected piece on the card
          if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
          }
        }}
      />
    </span>
  );
}

export function Slider(props: {
  /** The value can be typed: click the readout, type, Enter commits (clamped to min..max), Escape reverts. */
  typed?: boolean;
  /** The slider's default: the key 0 and a double-click on the track put it back here (CLR-22). */
  defaultValue?: number;
  label: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** Called when the user releases the slider (for expensive updates). */
  onCommit?: (v: number) => void;
  format?: (v: number) => string;
  hint?: string;
  /** Labels shown under the ends of the track, e.g. ['Daycare', 'God-like']. */
  ends?: [string, string];
  disabled?: boolean;
  /** Spoken value (aria-valuetext), e.g. "2800 kelvin, tungsten" for a slider whose raw value means little. */
  valueText?: (v: number) => string;
  /** Called when a pointer gesture on the slider starts / ends (e.g. for a low-res live preview). */
  onGesture?: (active: boolean) => void;
  /** A value marked with a small notch on the track (e.g. 0 on a slider that goes negative). */
  mark?: number;
  /** Spoken name when the visible label is not plain text. */
  ariaLabel?: string;
  /**
   * What the knob shows: a key of THUMB_FX (kit/thumbFx.ts), named for what the slider MEANS (`wonkiness`, `skill`, `glueAmount`),
   * so the same setting looks the same wherever it appears. The knob is a little paper chip that wears the effect its slider
   * controls, live as it moves; the right end of the track is always MORE of what the title says. Required: a slider without
   * one does not compile, and the source scan in thumbFx.test.tsx fails it.
   */
  fx: ThumbFxKey;
  /** The selected pieces differ in this setting: the readout says "mixed", so the knob stays a plain chip (no effect) instead of wearing one value's effect. */
  mixed?: boolean;
}) {
  const fmt = props.format ?? ((v: number) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2)));
  const span = props.max - props.min;
  const [value, tell] = useOwnValue(props.value);
  const pct = span > 0 ? Math.min(1, Math.max(0, (value - props.min) / span)) : 0;
  const markPct = props.mark !== undefined && span > 0 && props.mark > props.min && props.mark < props.max ? (props.mark - props.min) / span : null;
  const seed = useSeed(textOf(props.label) || undefined);
  const fx = props.mixed ? undefined : thumbFxOf(props.fx);
  // a drag of the knob is ONE undo step, however long it rests on the way (project/history/coalesce.ts)
  const drag = useRef(0);
  const gestureEnd = () => {
    props.onGesture?.(false);
    endDrag(drag.current);
  };
  // a slider taken away while held (its panel closes, the pick changes, the layout switches) gets no pointer up: end its
  // drag here, or the arrow keys on that setting would keep joining the drag's step (endDrag ignores a drag already ended).
  // The same when the panel stays and shows another piece: the knob under the hand is then another element (anew.ts)
  const anew = useAnew();
  const about = useRef(anew);
  useEffect(() => {
    if (about.current !== anew) props.onGesture?.(false);
    about.current = anew;
    return () => endDrag(drag.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anew]);
  return (
    <div className={`pk-slider ${props.disabled ? 'is-disabled' : ''}`} title={props.hint} data-fx-key={props.fx} data-mixed={props.mixed ? 'true' : undefined}>
      <div className="pk-slider-top">
        <span className="pk-field-label">{props.label}</span>
        {props.typed && !props.disabled && !props.mixed ? (
          <TypedValue key={anew} value={value} shown={fmt(value)} min={props.min} max={props.max} step={props.step} label={textOf(props.label) || 'Value'} onChange={(v) => { props.onChange(v); props.onCommit?.(v); }} />
        ) : (
          <span className="pk-slider-value">{fmt(value)}</span>
        )}
      </div>
      <div className="pk-range" style={{ ['--pct' as string]: pct, ['--strip-r' as string]: chipRadius(seed, 1.6), ['--fill-r' as string]: chipRadius(seed + 1, 1.4), ...thumbFxProps(props.fx) } as React.CSSProperties}>
        <span className="pk-range-paper" aria-hidden>
          <span className="pk-range-strip" />
          <span className="pk-range-fill" />
          {markPct !== null && <span className="pk-range-mark" style={{ ['--mark' as string]: markPct } as React.CSSProperties} />}
        </span>
        <input
          key={anew}
          type="range"
          min={props.min}
          max={props.max}
          step={props.step ?? span / 100}
          value={value}
          disabled={props.disabled}
          aria-label={props.ariaLabel ?? (textOf(props.label) || undefined)}
          aria-valuetext={props.valueText?.(value) ?? spokenValue(fmt(value))}
          onChange={(e) => {
            stepped();
            tell(parseFloat(e.target.value), e.target, props.onChange);
          }}
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            const v = keyboardSliderValue(e.key, e.shiftKey, value, props.min, props.max, props.step ?? span / 100, props.defaultValue);
            if (v === null) return;
            e.preventDefault();
            if (v !== value) tell(v, e.currentTarget, props.onChange);
          }}
          onDoubleClick={
            props.defaultValue !== undefined
              ? (e) => {
                  if (props.defaultValue !== value) tell(props.defaultValue as number, e.currentTarget, props.onChange);
                  props.onCommit?.(props.defaultValue as number);
                }
              : undefined
          }
          onPointerDown={(e) => {
            gripped(e.currentTarget);
            drag.current = beginDrag();
            props.onGesture?.(true);
          }}
          onPointerUp={(e) => {
            props.onGesture?.(false);
            props.onCommit?.(parseFloat((e.target as HTMLInputElement).value));
            endDrag(drag.current);
          }}
          onPointerCancel={gestureEnd}
          onLostPointerCapture={gestureEnd}
          onKeyUp={(e) => props.onCommit?.(parseFloat((e.target as HTMLInputElement).value))}
        />
        {/* the knob: painted, never touched. It sits AFTER the input so input:hover ~ .pk-knob and input:focus-visible ~ .pk-knob match. */}
        <span className="pk-knob" data-fx={fx?.kind ?? ''} data-m={fx?.mode ?? ''} aria-hidden>
          <span className="pk-knob-ring" />
          <span className="pk-knob-body">
            <i className="pk-knob-core" />
            <i className="pk-knob-face" />
            <i className="pk-knob-over" />
            <i className="pk-knob-brad" />
          </span>
        </span>
      </div>
      {props.ends && (
        <div className="pk-slider-ends">
          <span>{props.ends[0]}</span>
          <span>{props.ends[1]}</span>
        </div>
      )}
    </div>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export function Select<T extends string>(props: { label?: React.ReactNode; value: T; options: Option<T>[]; onChange: (v: T) => void; hint?: string; disabled?: boolean }) {
  // UI-11: the paper listbox replaces the native popup (same props; no option groups or disabled options are used anywhere)
  const sel = (
    <PaperSelect<T> className="pk-select-paper" value={props.value} options={props.options} onChange={props.onChange} ariaLabel={textOf(props.label) || props.hint} hint={props.hint} disabled={props.disabled} />
  );
  return props.label ? <Field label={props.label}>{sel}</Field> : sel;
}

/**
 * A row of chunky choice chips (good for tools, paper types...). A radio group for the keyboard: Tab reaches the
 * picked chip only (the first when none is picked) and the arrow keys, Home and End move to a chip and pick it.
 * `ariaLabel` names the group (its visible caption, e.g. "Kind of tape").
 */
export function ChoiceChips<T extends string>(props: {
  value: T;
  options: (Option<T> & { icon?: IconName; swatch?: string })[];
  onChange: (v: T) => void;
  columns?: number;
  ariaLabel?: string;
}) {
  const theme = useUiTheme();
  const picked = props.options.findIndex((o) => o.value === props.value);
  const tabStop = picked >= 0 ? picked : 0;
  return (
    <div
      className="pk-chips"
      role="radiogroup"
      aria-label={props.ariaLabel}
      onKeyDown={(e) => chipsKeyDown(e, props.options, props.value, props.onChange)}
      style={{ gridTemplateColumns: `repeat(${props.columns ?? 3}, minmax(0,1fr))` }}
    >
      {props.options.map((o, i) => {
        const seed = strHash(o.value + ':' + i);
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === props.value}
            tabIndex={i === tabStop ? 0 : -1}
            className={`pk-chip ${o.value === props.value ? 'is-active' : ''}`}
            style={{ ['--i' as string]: i, ...paperVars(seed, theme.edges.chipAmp, 1.4, 260 / (props.columns ?? 3)) } as React.CSSProperties}
            title={o.hint}
            onClick={() => props.onChange(o.value)}
          >
            {o.swatch && <span className="pk-chip-swatch" style={{ background: o.swatch, ['--sw-clip' as string]: chipPolygon(seed + 3, 1.2, false) } as React.CSSProperties} />}
            {o.icon && <Icon name={o.icon} />}
            <span className="pk-chip-label">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Toggle(props: { label: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  const anew = useAnew(); // (another piece's box has its tick at once: it is not drawn stroke by stroke)
  const seed = useSeed(textOf(props.label) || undefined);
  const r = (i: number) => (hash32(seed, i) - 0.5) * 1.6;
  // a wobbly hand-drawn box and tick
  const box = `M${3 + r(1)} ${3.4 + r(2)} C ${8 + r(3)} ${2.6 + r(4)}, ${14 + r(5)} ${3.2 + r(6)}, ${19.2 + r(7)} ${2.8 + r(8)} C ${19.6 + r(9)} ${8 + r(10)}, ${19 + r(11)} ${14 + r(12)}, ${19.4 + r(13)} ${19.3 + r(14)} C ${14 + r(15)} ${19.8 + r(16)}, ${8 + r(17)} ${19 + r(18)}, ${3.1 + r(19)} ${19.5 + r(20)} C ${2.6 + r(21)} ${14 + r(22)}, ${3.4 + r(23)} ${8 + r(24)}, ${2.8 + r(25)} ${3.8 + r(26)}`;
  const tick = `M${5 + r(30)} ${11.5 + r(31)} L ${9.4 + r(32)} ${16.4 + r(33)} L ${21.5 + r(34)} ${1.6 + r(35)}`;
  return (
    <label key={anew} className={`pk-toggle ${props.checked ? 'is-checked' : ''} ${props.disabled ? 'is-disabled' : ''}`} title={props.hint}>
      <input type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />
      <span className="pk-toggle-box" aria-hidden>
        <svg viewBox="0 0 24 22" width="22" height="20">
          <path className="pk-toggle-paper" d={box} />
          <path className="pk-toggle-frame" d={box} />
          <path className="pk-toggle-tick" d={tick} pathLength={1} />
        </svg>
      </span>
      <span className="pk-toggle-label">{props.label}</span>
    </label>
  );
}

export function TextInput(props: { value: string; onChange: (v: string) => void; placeholder?: string; onEnter?: () => void; autoFocus?: boolean; onBlur?: () => void; className?: string; maxLength?: number; ariaLabel?: string }) {
  const theme = useUiTheme();
  const seed = useSeed(props.placeholder || undefined);
  return (
    <input
      className={`pk-input ${props.className ?? ''}`}
      value={props.value}
      placeholder={props.placeholder}
      autoFocus={props.autoFocus}
      maxLength={props.maxLength}
      aria-label={props.ariaLabel}
      style={paperVars(seed, theme.edges.chipAmp * 0.6, 0)}
      onChange={(e) => props.onChange(e.target.value)}
      onBlur={props.onBlur}
      onKeyDown={(e) => e.key === 'Enter' && props.onEnter?.()}
    />
  );
}

export function TextArea(props: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  const theme = useUiTheme();
  const seed = useSeed(props.placeholder || undefined);
  const [value, tell] = useOwnValue(props.value);
  return (
    <textarea
      className="pk-input pk-textarea"
      rows={props.rows ?? 3}
      value={value}
      placeholder={props.placeholder}
      style={paperVars(seed, theme.edges.chipAmp * 0.6, 0)}
      onChange={(e) => tell(e.target.value, e.target, props.onChange)}
    />
  );
}

/** The default colour swatches: paper colours for any occasion (model/occasions.ts STOCK). The old name is kept so that
 * the panels that import it need no change. */
export const CHRISTMAS_SWATCHES = [PAPER.red, '#d3551d', '#f8c243', '#fadf53', '#2d6a2c', '#46b091', '#3784b3', '#34578d', '#292f56', '#614c83', '#df8f92', '#f1cec8', '#f4efe2', '#ffffff', PAPER.black, '#7a4b2b'];

export interface SwatchGroup {
  label: string;
  colors: string[];
}

/**
 * Where an arrow key (or Home / End) takes the focus among the swatch grids of a colour popover, from cell `at` =
 * [grid, cell] (grids are `sizes.length` rows of `cols` cells; a grid may end in a short row). Left / Right step along
 * the cells and carry over into the next or previous grid, Up / Down step by a row and carry over the same column,
 * Home / End jump to the first / last swatch. Null: the key does nothing here (the edge of the popover).
 */
export function swatchTarget(key: string, at: [number, number], sizes: number[], cols = 8): [number, number] | null {
  const [g, i] = at;
  const size = sizes[g] ?? 0;
  if (size <= 0 || i < 0 || i >= size) return null;
  const col = i % cols;
  switch (key) {
    case 'ArrowLeft':
      return i > 0 ? [g, i - 1] : g > 0 ? [g - 1, sizes[g - 1] - 1] : null;
    case 'ArrowRight':
      return i < size - 1 ? [g, i + 1] : g < sizes.length - 1 ? [g + 1, 0] : null;
    case 'ArrowUp': {
      if (i >= cols) return [g, i - cols];
      if (g === 0) return null;
      const prev = sizes[g - 1];
      let j = Math.floor((prev - 1) / cols) * cols + col; // the same column in the last row of the grid above
      if (j > prev - 1) j -= cols; // (a short last row has no cell there: the row above it)
      return [g - 1, Math.max(0, j)];
    }
    case 'ArrowDown': {
      if (i + cols < size) return [g, i + cols];
      // a shorter last row below this cell: its last cell; else the first row of the next grid, same column
      if (Math.floor(i / cols) < Math.floor((size - 1) / cols)) return [g, size - 1];
      return g < sizes.length - 1 ? [g + 1, Math.min(col, sizes[g + 1] - 1)] : null;
    }
    case 'Home':
      return [0, 0];
    case 'End':
      return [sizes.length - 1, sizes[sizes.length - 1] - 1];
    default:
      return null;
  }
}

const SWATCH_NAV_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

/**
 * A colour chip that opens a popover of paper swatches (+ "mix your own").
 * Optional: `groups` (labelled rows, e.g. "This lettering" / "More papers") instead of a flat
 * `swatches` list, `children` drawn on the chip (e.g. a letter), `className` / `title` for the chip,
 * and `footer` rendered under the swatches (extra actions; call `close` to dismiss).
 * Keyboard: opening moves the focus to the picked swatch (else the first); the arrow keys move across the swatches
 * (they are one Tab stop); Tab goes on to "Mix your own" and the footer; leaving the popover by Tab, Escape or
 * picking a colour closes it and puts the focus back on the chip.
 */
interface ColorSwatchProps {
  color: string;
  onChange: (c: string) => void;
  swatches?: string[];
  label?: string;
  groups?: SwatchGroup[];
  children?: React.ReactNode;
  className?: string;
  title?: string;
  footer?: (close: () => void) => React.ReactNode;
  style?: React.CSSProperties;
}

export function ColorSwatch(props: ColorSwatchProps) {
  return <ColorSwatchBox key={useAnew()} {...props} />;
}

function ColorSwatchBox(props: ColorSwatchProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // the swatch Tab reaches (grid:cell): the one with focus, else the picked colour, else the first
  const [stop, setStop] = useState<string | null>(null);
  const seed = useSeed(props.label || undefined);
  const groups: SwatchGroup[] = props.groups?.filter((g) => g.colors.length) ?? [{ label: '', colors: props.swatches ?? CHRISTMAS_SWATCHES }];
  const pickedAt = (() => {
    for (let gi = 0; gi < groups.length; gi++) {
      const i = groups[gi].colors.findIndex((c) => c.toLowerCase() === props.color.toLowerCase());
      if (i >= 0) return `${gi}:${i}`;
    }
    return '0:0';
  })();
  // UI-31/33: closing (Esc, outside click, a swatch picked) keeps the popover for the exit; it is inert from the first frame
  const { mounted: popMounted, closing: popClosing } = useExit(open);
  useLayoutEffect(() => {
    setClosing(popRef.current, popClosing);
  }, [popClosing]);
  /** Closes the popover and puts the focus back on the chip that opened it. */
  const closeToChip = () => {
    setOpen(false);
    btnRef.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const pw = 8 * 24 + 7 * 6 + 28;
    const rows = groups.reduce((n, g) => n + Math.ceil(g.colors.length / 8), 0);
    const ph = 64 + rows * 30 + groups.filter((g) => g.label).length * 22 + (props.footer ? 40 : 0);
    let left = r.left;
    let top = r.bottom + 6;
    if (left + pw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - pw);
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
    setPos({ left, top });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeToChip();
      }
    };
    window.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', esc, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // opening moves the focus into the popover, onto the picked swatch
  useEffect(() => {
    if (!open || !pos) return;
    setStop(null);
    const pop = popRef.current;
    const cell = pop?.querySelector<HTMLElement>('.pk-color-cell.is-active') ?? pop?.querySelector<HTMLElement>('.pk-color-cell');
    cell?.focus({ preventScroll: true });
  }, [open, pos]);
  const onPopKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const pop = popRef.current;
    if (!pop || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement;
    const onCell = t.classList.contains('pk-color-cell');
    if (e.key === 'Tab') {
      // Tab runs on through "Mix your own" and the footer; off either end of the popover it closes and hands the
      // focus back to the chip (Shift+Tab stops there, Tab carries on to what follows the chip)
      const stops = Array.from(pop.querySelectorAll<HTMLElement>('button, input')).filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled);
      if (e.shiftKey ? onCell || t === stops[0] : t === stops[stops.length - 1]) {
        if (e.shiftKey) e.preventDefault();
        closeToChip();
      }
      return;
    }
    if (!onCell || !SWATCH_NAV_KEYS.includes(e.key)) return;
    // (the arrow keys must not also nudge the selected piece on the card)
    e.preventDefault();
    e.stopPropagation();
    const grids = Array.from(pop.querySelectorAll<HTMLElement>('.pk-color-grid')).map((g) => Array.from(g.querySelectorAll<HTMLElement>('.pk-color-cell')));
    const gi = grids.findIndex((cells) => cells.includes(t));
    if (gi < 0) return;
    const to = swatchTarget(e.key, [gi, grids[gi].indexOf(t)], grids.map((c) => c.length));
    if (to) grids[to[0]][to[1]].focus({ preventScroll: true });
  };
  return (
    <div className={`pk-color ${open ? 'is-open' : ''}`} ref={ref}>
      <button
        ref={btnRef}
        type="button"
        className={`pk-color-btn ${props.className ?? ''}`}
        style={{ ['--swatch' as string]: props.color, ['--chip-clip' as string]: chipPolygon(seed, 1.6), ...paperVars(seed, 1.6, 3, 36), ...props.style } as React.CSSProperties}
        title={props.title ?? props.label ?? props.color}
        onClick={() => setOpen(!open)}
        aria-label={props.label ?? 'Colour'}
        aria-expanded={open}
      >
        {props.children}
      </button>
      {popMounted &&
        pos &&
        createPortal(
          <div
            className="pk-color-pop"
            ref={popRef}
            style={{ left: pos.left, top: pos.top }}
            onKeyDown={onPopKeyDown}
            // focus moving to something outside the popover and its chip closes it (a click elsewhere is handled by pointerdown)
            onBlur={(e) => {
              const to = e.relatedTarget as Node | null;
              if (to && !popRef.current?.contains(to) && !ref.current?.contains(to)) setOpen(false);
            }}
          >
            <PaperSheet seed={seed + 5} texture="chip" color="var(--ui-chip)" edges={['cut', 'cut', 'cut', 'cut']} />
            {groups.map((g, gi) => (
              <React.Fragment key={g.label + gi}>
                {g.label && <div className="pk-color-group">{g.label}</div>}
                <div className="pk-color-grid">
                  {g.colors.map((c, i) => (
                    <button
                      type="button"
                      key={c + i}
                      className={`pk-color-cell ${c.toLowerCase() === props.color.toLowerCase() ? 'is-active' : ''}`}
                      style={{ ['--swatch' as string]: c, ...paperVars(strHash(c) + i + gi * 31, 1.4, 1.5, 24) } as React.CSSProperties}
                      tabIndex={`${gi}:${i}` === (stop ?? pickedAt) ? 0 : -1}
                      onFocus={() => setStop(`${gi}:${i}`)}
                      onClick={() => {
                        props.onChange(c);
                        closeToChip();
                      }}
                      aria-label={c}
                      title={c}
                    />
                  ))}
                </div>
              </React.Fragment>
            ))}
            <label className="pk-color-custom">
              <span>Mix your own</span>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(props.color) ? props.color : '#b3202a'} onChange={(e) => props.onChange(e.target.value)} />
            </label>
            {props.footer && <div className="pk-color-footer">{props.footer(() => setOpen(false))}</div>}
          </div>,
          document.body,
        )}
    </div>
  );
}

/**
 * A paint sample that is switched on or off by pressing it (the colours of a view, say), for a few fixed choices that stand in a row.
 * `paint` is any CSS background. To choose one colour of many take ColorSwatch.
 */
export function SwatchButton(props: { paint: string; label: string; active: boolean; onClick: () => void; className?: string }) {
  const seed = useSeed(props.label);
  return (
    <button
      type="button"
      className={`pk-color-btn ${props.className ?? ''}`}
      style={{ ['--swatch' as string]: props.paint, ['--chip-clip' as string]: chipPolygon(seed, 1.6), ...paperVars(seed, 1.6, 3, 36) } as React.CSSProperties}
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      onClick={props.onClick}
    />
  );
}

/**
 * A photo print you can press: the picture and its words (`children`) on white photo paper, which lifts under the pointer, lies flat when
 * pressed and wears the accent paper and a tick when picked. `bare`: a picture that already lies on a paper of its own.
 */
export function PrintButton(
  props: Children & { onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void; active?: boolean; disabled?: boolean; bare?: boolean; seed?: string | number; className?: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onClick' | 'style'>,
) {
  const { active, bare, seed: given, className, children, ...rest } = props;
  const theme = useUiTheme();
  const seed = useSeed(given ?? (rest['aria-label'] || rest.title || undefined));
  return (
    <button type="button" aria-pressed={active} {...rest} className={`pk-print ${bare ? 'pk-print-bare' : ''} ${active ? 'is-active' : ''} ${className ?? ''}`} style={bare ? undefined : paperVars(seed, theme.edges.chipAmp, 1.4, 90)}>
      {children}
    </button>
  );
}

/** How far something has come (0 to 1), as a coloured strip of paper on a pale one. */
export function ProgressStrip(props: { value: number; label: string }) {
  const seed = useSeed(props.label);
  const pct = Math.round(Math.max(0, Math.min(1, props.value)) * 100);
  return (
    <div className="pk-progress" role="progressbar" aria-label={props.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ ['--pct' as string]: `${pct}%`, ['--strip-r' as string]: chipRadius(seed, 1.6), ['--fill-r' as string]: chipRadius(seed + 1, 1.4) } as React.CSSProperties}>
      <span className="pk-range-strip" />
      <span className="pk-range-fill" />
    </div>
  );
}

/** Relative luminance of a #rgb / #rrggbb colour (null for anything else). */
function hexLuminance(c: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1];
  const ch = [0, 2, 4].map((k) => {
    const v = parseInt(h.slice(k, k + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** True when two colours are too close to tell apart (WCAG contrast below `min`). */
function lowContrast(a: string, b: string, min = 1.6): boolean {
  const la = hexLuminance(a);
  const lb = hexLuminance(b);
  if (la === null || lb === null) return false;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05) < min;
}

/**
 * Index-card flags: each tab is a little paper flag; the active one is pulled up and coloured.
 * Keyboard: roving tabindex (only the active flag is tabbable), Left/Right/Home/End switch tabs.
 */
export function Tabs<T extends string>(props: { tabs: { id: T; label: string; icon?: IconName; title?: string }[]; active: T; onChange: (id: T) => void; /** Spoken name of the row of tabs, e.g. "Panels". */ ariaLabel?: string }) {
  const theme = useUiTheme();
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = props.tabs.length;
    const cur = Math.max(0, props.tabs.findIndex((t) => t.id === props.active));
    const next = e.key === 'ArrowRight' ? (cur + 1) % n : e.key === 'ArrowLeft' ? (cur + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0 || !n) return;
    e.preventDefault();
    props.onChange(props.tabs[next].id);
    const btn = ref.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next];
    btn?.focus();
  };
  return (
    <div className="pk-tabs" role="tablist" aria-label={props.ariaLabel} ref={ref} onKeyDown={onKeyDown}>
      {props.tabs.map((t, i) => {
        const seed = strHash('tab:' + t.id);
        let paper = theme.letterPapers[(i + 1) % theme.letterPapers.length];
        // tabs stick out over the desk: a flag the colour of the desk (black on toner) would vanish
        if (lowContrast(paper.bg, theme.colors.desk)) {
          paper = lowContrast(theme.colors.accent, theme.colors.desk) ? { bg: theme.colors.chip, ink: theme.colors.chipInk } : { bg: theme.colors.accent, ink: theme.colors.accentInk };
        }
        return (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={t.id === props.active}
            tabIndex={t.id === props.active || (i === 0 && !props.tabs.some((x) => x.id === props.active)) ? 0 : -1}
            title={t.title}
            className={`pk-tab ${t.id === props.active ? 'is-active' : ''}`}
            style={{ ['--i' as string]: i, ['--tab-paper' as string]: paper.bg, ['--tab-ink' as string]: paper.ink, ...paperVars(seed, theme.edges.chipAmp, 1.6, 64) } as React.CSSProperties}
            onClick={() => props.onChange(t.id)}
          >
            {t.icon && <Icon name={t.icon} />}
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dialog: a sheet taped to the desk
// ---------------------------------------------------------------------------
/**
 * Where Tab takes the focus in a dialog so it never leaves the sheet: the element to focus instead of the browser's
 * own next stop, or null to let the browser move on. `items` are the sheet's tab stops in order, `box` the sheet itself
 * (focused when it has no stops). Tab on the last stop goes to the first, Shift+Tab on the first to the last; from
 * the sheet itself Tab goes to the first stop and Shift+Tab to the last.
 */
export function trapTabTarget<E>(items: E[], active: E | null, shift: boolean, box: E): E | null {
  if (!items.length) return box;
  const first = items[0];
  const last = items[items.length - 1];
  if (active === box) return shift ? last : first;
  if (shift && active === first) return last;
  if (!shift && active === last) return first;
  return null;
}

/** What can be reached with Tab inside `root`, in order: enabled, shown, not taken out of the Tab order. */
function tabStops(root: HTMLElement): HTMLElement[] {
  const all = root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]');
  return Array.from(all).filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-hidden') !== 'true' && !(el instanceof HTMLInputElement && el.type === 'hidden') && el.getClientRects().length > 0);
}

/** The field a sheet puts the cursor in when it opens: an element with the autofocus attribute, else the first text field. */
function firstFocusTarget(root: HTMLElement): HTMLElement | null {
  const marked = root.querySelector<HTMLElement>('[autofocus]');
  if (marked) return marked;
  const fields = Array.from(root.querySelectorAll<HTMLElement>('input, textarea'));
  return (
    fields.find((el) => {
      const text = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['hidden', 'checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'image'].includes(el.type));
      return text && !(el as HTMLInputElement).disabled && el.getClientRects().length > 0;
    }) ?? null
  );
}

/** Supplied by every Dialog: a footer button calls `requestClose()` to play the exit, then the parent's onClose runs. */
export interface DialogCloseValue {
  requestClose: () => void;
}
export const DialogCloseContext = createContext<DialogCloseValue | null>(null);
/** The close-with-exit of the enclosing Dialog (a no-op outside one). Use it from components rendered inside the Dialog. */
export function useDialogClose(): () => void {
  return useContext(DialogCloseContext)?.requestClose ?? (() => undefined);
}

export function Dialog(props: Children & { title: React.ReactNode; onClose: () => void; /** Asked before the sheet starts to leave; false = it stays (its owner has something to ask first). */ mayClose?: () => boolean; width?: number | string; footer?: React.ReactNode; className?: string; seed?: string | number; icon?: IconName; /** The owner already removed this sheet (a store-driven host keeps it for the exit): play the exit now. */ closing?: boolean; /** Called when the sheet's own controls (Esc, backdrop, X) start closing it, before the exit: the answer is given first. */ onCloseStart?: () => void }) {
  const theme = useUiTheme();
  const seedKey = props.seed ?? (textOf(props.title) || undefined);
  const seed = useSeed(seedKey);
  const closeRef = useRef(props.onClose);
  closeRef.current = props.onClose;
  const boxRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  // what had the focus before the sheet opened, read while rendering: a field inside with `autoFocus` takes the focus
  // as it mounts, before any effect runs
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  // UI-31/33: closing from the sheet's own controls (Esc, backdrop, the close button) plays the exit (the sheet is inert and
  // has returned the focus from its first frame), then the parent's onClose unmounts it
  const [open, setOpen] = useState(true);
  // the owner (props.closing) or the dialog host (the store closed it) already removed the sheet: only the exit is left
  const hostClosing = useContext(DialogHostContext).closing;
  const removed = !!props.closing || hostClosing;
  const { mounted, closing } = useExit(open && !removed);
  const requestClose = () => {
    if (removed || props.mayClose?.() === false) return;
    props.onCloseStart?.();
    setOpen(false);
  };
  const requestRef = useRef(requestClose);
  requestRef.current = requestClose;
  useEffect(() => {
    // (a host-kept sheet is already closed in the store: calling onClose again could close a dialog opened since)
    if (!mounted && !hostClosing) closeRef.current();
  }, [mounted, hostClosing]);
  useEffect(() => {
    // once the exit has played (!mounted) the sheet stays closed until the owner / host unmounts it: it must not flash back
    setClosing(backdropRef.current, closing || !mounted);
    if (closing && opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
  }, [closing, mounted, opener]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) requestRef.current();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => {
    // move focus into the sheet: a field that already took it (autoFocus) keeps it, else the first text field, else the sheet
    const el = boxRef.current;
    if (el && !el.contains(document.activeElement)) (firstFocusTarget(el) ?? el).focus({ preventScroll: true });
    // closing gives the focus back to what opened the sheet (when that is still on the page)
    return () => {
      if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);
  // Tab and Shift+Tab stay inside the sheet (the card and panels behind it are not reachable while it is open)
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const box = boxRef.current;
    // (keys from a popover drawn outside the sheet, e.g. a colour menu, are not ours)
    if (e.key !== 'Tab' || e.defaultPrevented || !box || !box.contains(e.target as Node)) return;
    const to = trapTabTarget(tabStops(box), document.activeElement as HTMLElement | null, e.shiftKey, box);
    if (to) {
      e.preventDefault();
      to.focus();
    }
  };
  const closeCtx = useMemo<DialogCloseValue>(() => ({ requestClose: () => requestRef.current() }), []);
  const titleText = textOf(props.title);
  const edges: EdgeSet | 'auto' = theme.edges.main === 'deckle' ? ['deckle', 'deckle', 'deckle', 'deckle'] : 'auto';
  return (
    <DialogCloseContext.Provider value={closeCtx}>
    <div ref={backdropRef} className="pk-dialog-backdrop" data-state="open" onPointerDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div ref={boxRef} tabIndex={-1} onKeyDown={onKeyDown} className={`pk-dialog ${props.className ?? ''}`} style={{ width: props.width ?? 560 }} role="dialog" aria-modal="true" aria-label={titleText || undefined}>
        <PaperSheet seed={seed} edges={edges} color={theme.colors.panelAlt} tape="corners" amp={theme.edges.amp + 1} />
        <header className="pk-dialog-head">
          <h2 className="pk-dialog-title">
            {props.icon && <Icon name={props.icon} />}
            {typeof props.title === 'string' ? <CutoutTitle text={props.title} variant="strip" /> : props.title}
          </h2>
          <button type="button" className="pk-dialog-close" onClick={requestClose} aria-label="Close" title="Close (Esc)">
            <Icon name="close" />
          </button>
        </header>
        <div className="pk-dialog-body">{props.children}</div>
        {props.footer && <footer className="pk-dialog-foot">{props.footer}</footer>}
      </div>
    </div>
    </DialogCloseContext.Provider>
  );
}

/** A footer button that closes its dialog with the exit: `requestClose` first runs the actions (`onClick`), as Esc/X do. */
export function DialogCloseButton(props: React.ComponentProps<typeof Button>) {
  const requestClose = useDialogClose();
  const { onClick, ...rest } = props;
  return (
    <Button
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        requestClose();
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Headings
// ---------------------------------------------------------------------------
/** The program's name as the UI shows it (the window title is in index.html). */
export const APP_NAME = 'Gluesday';
/**
 * Seed of the ransom-letter logo (`<CutoutTitle text={APP_NAME} seed={APP_LOGO_SEED} />`): picked
 * so every letter reads well in all six UI themes at the menu-bar size (19 px, 1x-1.5x screens).
 * Avoided: Permanent Marker "a" (reads "4"), Berkshire Swash "d" (reads "∂"), and an "l" in a
 * slab/wedge-serif or typewriter face (Ultra, Rye, Alfa Slab One, Special Elite, Courier Prime: reads "1").
 * Neighbouring letters also sit on different papers. Re-check all themes if the fonts or papers change.
 */
export const APP_LOGO_SEED = 186;

/**
 * Heading made of individually cut letters (ransom-note style, themed).
 * variant 'letters' (default): every letter its own paper chip; 'strip': one cut paper label.
 */
export function CutoutTitle(props: { text: string; size?: number; className?: string; variant?: 'letters' | 'strip'; seed?: number }) {
  const theme = useUiTheme();
  const base = props.seed ?? strHash(props.text);
  if (props.variant === 'strip') {
    const paper = theme.letterPapers[base % theme.letterPapers.length];
    return (
      <span
        className={`pk-cutout-strip ${props.className ?? ''}`}
        style={{ fontSize: props.size, ['--strip-paper' as string]: 'var(--ui-chip)', ['--strip-ink' as string]: 'var(--ui-chip-ink)', ...paperVars(base, theme.edges.chipAmp + 0.6, 1.2, props.text.length * 13) } as React.CSSProperties}
        data-paper={paper.bg}
      >
        {props.text}
      </span>
    );
  }
  let li = 0;
  return (
    <span className={`pk-cutout-title ${props.className ?? ''}`} style={{ fontSize: props.size }} aria-label={props.text} role="img">
      {props.text.split(' ').map((word, wi) => (
        <span key={wi} className="pk-cutout-word">
          {[...word].map((ch) => {
            const i = li++;
            const s = hash32(base, i * 3 + 1);
            const paper = theme.letterPapers[Math.floor(hash32(base, i * 3 + 2) * theme.letterPapers.length)];
            const font = theme.letterFonts[Math.floor(hash32(base, i * 3 + 3) * theme.letterFonts.length)];
            const rotDeg = (s - 0.5) * 11;
            const dy = (hash32(base, i * 7 + 5) - 0.5) * 0.12;
            const scale = 0.9 + hash32(base, i * 5 + 4) * 0.22;
            return (
              <span
                key={i}
                className="pk-cutout-letter"
                aria-hidden
                style={
                  {
                    ['--rot' as string]: `${rotDeg.toFixed(1)}deg`,
                    ['--dy' as string]: `${dy.toFixed(3)}em`,
                    ['--lp' as string]: paper.bg,
                    ['--li' as string]: paper.ink,
                    ['--chip-clip' as string]: chipPolygon(strHash(props.text) + i * 13, 2.2),
                    fontFamily: `'${font}', var(--ui-font-title)`,
                    fontSize: `${scale.toFixed(2)}em`,
                  } as React.CSSProperties
                }
              >
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </span>
  );
}

export function Spinner(props: { label?: string }) {
  return (
    <span className="pk-spinner" role="status">
      <Icon name="snowflake" className="pk-spinner-flake" />
      {props.label && <span>{props.label}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Small extras (theme agent additions)
// ---------------------------------------------------------------------------

/** A sticky note block (inline), e.g. for hints inside panels and dialogs. */
export function StickyNote(props: Children & { className?: string; color?: string; seed?: string | number }) {
  const seed = useSeed(props.seed ?? (textOf(props.children).slice(0, 40) || undefined));
  return (
    <div className={`pk-sticky ${props.className ?? ''}`} style={{ ['--note' as string]: props.color ?? 'var(--ui-note)', ['--chip-rot' as string]: `${((hash32(seed, 2) - 0.5) * 2.4).toFixed(2)}deg` } as React.CSSProperties}>
      <span className="pk-sticky-paper" aria-hidden />
      <div className="pk-sticky-body">{props.children}</div>
    </div>
  );
}

/** Keyboard shortcut label, e.g. <Kbd>Ctrl+S</Kbd>. */
export function Kbd(props: Children) {
  return <kbd className="pk-kbd">{props.children}</kbd>;
}

/** A torn-paper divider line. */
export function Divider(props: { className?: string }) {
  return <hr className={`pk-divider ${props.className ?? ''}`} />;
}
