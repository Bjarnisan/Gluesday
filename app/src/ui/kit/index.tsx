/**
 * UI kit: the ONLY building blocks panels/dialogs should use, so the paper-craft themes apply
 * everywhere. OWNER: UI theme agent (may restyle and extend; must keep these props working).
 */
import React, { useEffect, useRef, useState } from 'react';
import './kit.css';

type Children = { children?: React.ReactNode };

export function Panel(props: Children & { title?: React.ReactNode; className?: string; tone?: 'default' | 'alt' | 'note'; actions?: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <section className={`pk-panel pk-tone-${props.tone ?? 'default'} ${props.className ?? ''}`} style={props.style}>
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
  },
) {
  return (
    <button
      type={props.type ?? 'button'}
      className={`pk-btn pk-btn-${props.variant ?? 'chip'} pk-size-${props.size ?? 'md'} ${props.active ? 'is-active' : ''} ${props.className ?? ''}`}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      aria-pressed={props.active}
    >
      {props.icon && <Icon name={props.icon} />}
      {props.children != null && <span className="pk-btn-label">{props.children}</span>}
    </button>
  );
}

export function IconButton(props: { icon: IconName; label: string; active?: boolean; disabled?: boolean; onClick?: () => void; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button type="button" className={`pk-iconbtn pk-size-${props.size ?? 'md'} ${props.active ? 'is-active' : ''}`} onClick={props.onClick} disabled={props.disabled} title={props.label} aria-label={props.label} aria-pressed={props.active}>
      <Icon name={props.icon} />
    </button>
  );
}

export function Field(props: Children & { label: React.ReactNode; hint?: string; inline?: boolean }) {
  return (
    <label className={`pk-field ${props.inline ? 'is-inline' : ''}`} title={props.hint}>
      <span className="pk-field-label">{props.label}</span>
      <span className="pk-field-control">{props.children}</span>
    </label>
  );
}

export function Slider(props: {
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
  /** Labels shown under the ends of the track, e.g. ['Toddler', 'Pro']. */
  ends?: [string, string];
}) {
  const fmt = props.format ?? ((v: number) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2)));
  return (
    <div className="pk-slider" title={props.hint}>
      <div className="pk-slider-top">
        <span className="pk-field-label">{props.label}</span>
        <span className="pk-slider-value">{fmt(props.value)}</span>
      </div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? (props.max - props.min) / 100}
        value={props.value}
        onChange={(e) => props.onChange(parseFloat(e.target.value))}
        onPointerUp={(e) => props.onCommit?.(parseFloat((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => props.onCommit?.(parseFloat((e.target as HTMLInputElement).value))}
      />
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

export function Select<T extends string>(props: { label?: React.ReactNode; value: T; options: Option<T>[]; onChange: (v: T) => void; hint?: string }) {
  const sel = (
    <select className="pk-select" value={props.value} onChange={(e) => props.onChange(e.target.value as T)} title={props.hint}>
      {props.options.map((o) => (
        <option key={o.value} value={o.value} title={o.hint}>
          {o.label}
        </option>
      ))}
    </select>
  );
  return props.label ? <Field label={props.label}>{sel}</Field> : sel;
}

/** A row of chunky choice chips (good for tools, paper types...). */
export function ChoiceChips<T extends string>(props: { value: T; options: (Option<T> & { icon?: IconName; swatch?: string })[]; onChange: (v: T) => void; columns?: number }) {
  return (
    <div className="pk-chips" style={{ gridTemplateColumns: `repeat(${props.columns ?? 3}, minmax(0,1fr))` }}>
      {props.options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          className={`pk-chip ${o.value === props.value ? 'is-active' : ''}`}
          style={{ ['--i' as string]: i } as React.CSSProperties}
          title={o.hint}
          onClick={() => props.onChange(o.value)}
          aria-pressed={o.value === props.value}
        >
          {o.swatch && <span className="pk-chip-swatch" style={{ background: o.swatch }} />}
          {o.icon && <Icon name={o.icon} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Toggle(props: { label: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="pk-toggle" title={props.hint}>
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span className="pk-toggle-box" />
      <span>{props.label}</span>
    </label>
  );
}

export function TextInput(props: { value: string; onChange: (v: string) => void; placeholder?: string; onEnter?: () => void; autoFocus?: boolean }) {
  return (
    <input
      className="pk-input"
      value={props.value}
      placeholder={props.placeholder}
      autoFocus={props.autoFocus}
      onChange={(e) => props.onChange(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && props.onEnter?.()}
    />
  );
}

export function TextArea(props: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  return <textarea className="pk-input pk-textarea" rows={props.rows ?? 3} value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value)} />;
}

export const CHRISTMAS_SWATCHES = ['#b3202a', '#d62828', '#7a1c22', '#1f6b3a', '#2a9d3c', '#0f4a22', '#e8b23a', '#c9a227', '#f4efe2', '#ffffff', '#111111', '#2a4d8f', '#7fb3d5', '#ff70a6', '#8d5524', '#5b3a29'];

export function ColorSwatch(props: { color: string; onChange: (c: string) => void; swatches?: string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, [open]);
  return (
    <div className="pk-color" ref={ref}>
      <button type="button" className="pk-color-btn" style={{ background: props.color }} title={props.label ?? props.color} onClick={() => setOpen(!open)} aria-label={props.label ?? 'Colour'} />
      {open && (
        <div className="pk-color-pop">
          <div className="pk-color-grid">
            {(props.swatches ?? CHRISTMAS_SWATCHES).map((c) => (
              <button
                type="button"
                key={c}
                className="pk-color-cell"
                style={{ background: c }}
                onClick={() => {
                  props.onChange(c);
                  setOpen(false);
                }}
                aria-label={c}
              />
            ))}
          </div>
          <input type="color" value={props.color} onChange={(e) => props.onChange(e.target.value)} />
        </div>
      )}
    </div>
  );
}

export function Tabs<T extends string>(props: { tabs: { id: T; label: string; icon?: IconName }[]; active: T; onChange: (id: T) => void }) {
  return (
    <div className="pk-tabs" role="tablist">
      {props.tabs.map((t, i) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={t.id === props.active}
          className={`pk-tab ${t.id === props.active ? 'is-active' : ''}`}
          style={{ ['--i' as string]: i } as React.CSSProperties}
          onClick={() => props.onChange(t.id)}
        >
          {t.icon && <Icon name={t.icon} />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Dialog(props: Children & { title: React.ReactNode; onClose: () => void; width?: number | string; footer?: React.ReactNode; className?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [props.onClose]);
  return (
    <div className="pk-dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`pk-dialog ${props.className ?? ''}`} style={{ width: props.width ?? 560 }} role="dialog" aria-modal="true">
        <header className="pk-dialog-head">
          <h2 className="pk-dialog-title">{props.title}</h2>
          <button type="button" className="pk-dialog-close" onClick={props.onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="pk-dialog-body">{props.children}</div>
        {props.footer && <footer className="pk-dialog-foot">{props.footer}</footer>}
      </div>
    </div>
  );
}

/** Heading made of individually cut letters (ransom-note style, themed). */
export function CutoutTitle(props: { text: string; size?: number; className?: string }) {
  return (
    <span className={`pk-cutout-title ${props.className ?? ''}`} style={{ fontSize: props.size }} aria-label={props.text}>
      {[...props.text].map((ch, i) =>
        ch === ' ' ? (
          <span key={i} className="pk-cutout-space" />
        ) : (
          <span key={i} className="pk-cutout-letter" style={{ ['--i' as string]: i } as React.CSSProperties} aria-hidden>
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

export function Spinner(props: { label?: string }) {
  return (
    <span className="pk-spinner" role="status">
      <span className="pk-spinner-dot" />
      {props.label && <span>{props.label}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Icons (placeholder glyphs; theme agent replaces with cut-paper SVG icons)
// ---------------------------------------------------------------------------
export type IconName =
  | 'select'
  | 'pan'
  | 'text'
  | 'shape'
  | 'lasso'
  | 'tape'
  | 'glue'
  | 'scissors'
  | 'knife'
  | 'torn'
  | 'flame'
  | 'fold'
  | 'pinking'
  | 'deckle'
  | 'laser'
  | 'magic'
  | 'image'
  | 'layers'
  | 'eye'
  | 'eye-off'
  | 'lock'
  | 'unlock'
  | 'trash'
  | 'up'
  | 'down'
  | 'plus'
  | 'save'
  | 'open'
  | 'export'
  | 'undo'
  | 'redo'
  | 'sparkle'
  | 'palette'
  | 'refresh'
  | 'duplicate'
  | 'brush'
  | 'eraser'
  | 'box'
  | 'zoom-in'
  | 'zoom-out'
  | 'light'
  | 'book';

const GLYPHS: Record<IconName, string> = {
  select: '↖', pan: '✋', text: 'A', shape: '★', lasso: '➰', tape: '▭', glue: '💧', scissors: '✂', knife: '🔪', torn: '≈', flame: '🔥',
  fold: '◩', pinking: '⩘', deckle: '⌇', laser: '⌁', magic: '✨', image: '🖼', layers: '☰', eye: '👁', 'eye-off': '◌', lock: '🔒', unlock: '🔓',
  trash: '🗑', up: '▲', down: '▼', plus: '+', save: '💾', open: '📂', export: '⇪', undo: '↶', redo: '↷', sparkle: '✦', palette: '🎨',
  refresh: '↻', duplicate: '⧉', brush: '🖌', eraser: '⌫', box: '▢', 'zoom-in': '+', 'zoom-out': '−', light: '☀', book: '📖',
};

export function Icon(props: { name: IconName; size?: number }) {
  return (
    <span className={`pk-icon pk-icon-${props.name}`} style={{ fontSize: props.size }} aria-hidden>
      {GLYPHS[props.name]}
    </span>
  );
}
