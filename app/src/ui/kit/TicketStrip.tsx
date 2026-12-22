/**
 * TicketStrip (UI-14): a small segmented choice drawn as a strip of tickets. The strip is one piece of card, perforated between the
 * tickets; a hovered ticket folds up at its perforation, the picked one is pressed flat in another paper. A radio group for the
 * keyboard, like ChoiceChips: Tab reaches the picked ticket, the arrow keys, Home and End move and pick.
 * The status bar's mode switch (menus/ModeSwitch.tsx) has the same look through surfaces.css.
 */
import type React from 'react';
import { Icon, type IconName } from './icons';
import { chipsKeyDown } from './radioKeys';
import './ticket.css';

export interface TicketOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  icon?: IconName;
  testId?: string;
}

/**
 * How far (degrees) a hovered ticket folds up: a wide ticket less than a small one, so the paper under its label never travels more
 * than CRAFT_LIMITS.paperTravel. The width is guessed from the label, on the generous side (the widest UI font has 10 px letters).
 */
export function foldAngle(label: string, icon: boolean, sm: boolean): number {
  const width = label.length * (sm ? 9 : 10) + (icon ? 25 : 0) + (sm ? 22 : 28);
  return Math.min(9, Math.max(0.8, 48000 / (width * width)));
}

export function TicketStrip<T extends string>(props: {
  value: T;
  options: TicketOption<T>[];
  onChange: (v: T) => void;
  /** Names the group for a screen reader. */
  ariaLabel: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  testId?: string;
}) {
  const picked = Math.max(0, props.options.findIndex((o) => o.value === props.value));
  return (
    <div
      className={`pk-tickets pk-tickets-${props.size ?? 'md'} ${props.className ?? ''}`}
      role="radiogroup"
      aria-label={props.ariaLabel}
      aria-disabled={props.disabled || undefined}
      data-testid={props.testId}
      onKeyDown={(e: React.KeyboardEvent<HTMLElement>) => chipsKeyDown(e, props.options, props.value, props.onChange)}
    >
      {props.options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          tabIndex={i === picked ? 0 : -1}
          disabled={props.disabled}
          className={`pk-ticket ${o.value === props.value ? 'is-active' : ''}`}
          style={{ ['--fold-max' as string]: `${foldAngle(o.label, !!o.icon, props.size === 'sm').toFixed(1)}deg` } as React.CSSProperties}
          title={o.hint}
          data-testid={o.testId}
          onClick={() => o.value !== props.value && props.onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} />}
          <span className="pk-ticket-label">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
