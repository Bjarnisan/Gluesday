/**
 * An on / off switch: a slot cut into card with a small paper tab that slides to the right when on.
 * For modes that change what you see at once (e.g. Render view), where a tick box reads like a form field.
 *
 *  - <button type="button" role="switch" aria-checked>: Space and Enter toggle (native button); the visible label
 *    is part of the accessible name (pass `ariaLabel` only to extend it, e.g. "Render" -> "Render view").
 *  - Built on the kit Toggle's tokens (--ui-input paper, --ui-ink frame, --ui-accent when on, --ui-focus ring) and the
 *    chip paper (--ui-chip, --tex-chip, --ui-chip-shadow), so the themes and the paper restyle apply. Styles in
 *    switch.css (kit.css is not touched).
 *  - Not a slider: on is to the right, as on any switch (the same right = more, see docs/SLIDERS.md).
 *
 * Imports only ./paperGeometry and ./icons (never ./index), so the kit index can re-export it.
 */
import type React from 'react';
import { chipPolygon, strHash } from './paperGeometry';
import './switch.css';

export interface SwitchProps {
  checked: boolean;
  onChange: (on: boolean) => void;
  /** Visible label (left of the switch). */
  label: string;
  /** Accessible name when it should say more than the label; it must contain the label (label in name). */
  ariaLabel?: string;
  /** Tooltip. */
  hint?: string;
  /** Keyboard shortcut announced to assistive tech (aria-keyshortcuts), e.g. "R". */
  keyShortcut?: string;
  /** `lg`: a 44 px high target with 14 px text and a 44 x 24 slot (the Simple / All settings switch in the menu bar). */
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
}

export function Switch(props: SwitchProps) {
  const seed = strHash(`switch:${props.label}`);
  const vars = { ['--switch-clip' as string]: chipPolygon(seed, 1.4) } as React.CSSProperties;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.ariaLabel}
      aria-keyshortcuts={props.keyShortcut}
      title={props.hint}
      disabled={props.disabled}
      className={`pk-switch pk-switch-${props.size ?? 'md'} ${props.checked ? 'is-on' : ''} ${props.className ?? ''}`}
      style={vars}
      onClick={() => props.onChange(!props.checked)}
    >
      <span className="pk-switch-label">{props.label}</span>
      <span className="pk-switch-track" aria-hidden>
        <span className="pk-switch-thumb" />
      </span>
    </button>
  );
}
