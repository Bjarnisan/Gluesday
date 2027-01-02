/**
 * "Jump to": the names of the setting groups of the picked piece, always in sight at the top of its panel. The groups are longer
 * than the window (Skill sits about 1000 px down on a photo), so without this strip nothing says that they exist. A click opens
 * the group when it is folded, brings it to the top and moves the keyboard focus to its heading. It holds no setting, so it is
 * the same at Simple and at All settings.
 */
import { allInSight } from './outOfSight';
import type { Layer } from '../../model/types';

export interface JumpTarget {
  /** Class of the section (controls.tsx Section `className`). */
  cls: string;
  label: string;
  title: string;
}

const COLOURS: JumpTarget = { cls: 'pp-text-colors', label: 'Colours', title: 'The colour of each letter' };
const PAPER: JumpTarget = { cls: 'pp-paper', label: 'Paper', title: 'What it is printed on or cut from' };
const CUT: JumpTarget = { cls: 'pp-cut', label: 'Cut: neat or messy', title: 'Scissors, knife or torn, and how neat or messy the cut is' };
const POSITION: JumpTarget = { cls: 'pp-transform', label: 'Position', title: 'Size, turn and place' };
export const GLUE_JUMP: JumpTarget = { cls: 'pp-glue', label: 'Glue', title: 'What holds it: glue, tape, foam pads or nothing' };

/** The groups worth a jump for these pieces, in panel order. Tape, smears, glitter and handwriting have short panels: none. */
export function jumpTargets(layers: readonly Layer[]): JumpTarget[] {
  if (!layers.some((l) => l.kind === 'image' || l.kind === 'shape' || (l.kind === 'text' && !l.written))) return [];
  return [...(layers.length === 1 && layers[0].kind === 'text' ? [COLOURS] : []), PAPER, ...(layers.every((l) => l.kind === 'shape' && l.snow) ? [] : [CUT]), POSITION, GLUE_JUMP];
}

/** Opens the section `cls` of the panel around `from`, scrolls to it and focuses its heading. */
export function jumpToSection(from: Element, cls: string): void {
  const pane = from.closest<HTMLElement>('.rp-props');
  const section = pane?.querySelector<HTMLElement>(`.pp-section.${cls}`);
  if (!pane || !section) return;
  section.querySelector<HTMLElement>('.pp-sec-toggle[aria-expanded="false"]')?.click();
  requestAnimationFrame(() => {
    const strip = pane.querySelector<HTMLElement>('.pp-jump');
    const sticky = strip && getComputedStyle(strip).position === 'sticky' ? strip.offsetHeight : 0;
    pane.scrollTop += section.getBoundingClientRect().top - pane.getBoundingClientRect().top - sticky - 12;
    allInSight();
    section.querySelector<HTMLElement>('.pp-sec-toggle, button, input')?.focus({ preventScroll: true });
  });
}

export function JumpStrip({ layers }: { layers: readonly Layer[] }) {
  const targets = jumpTargets(layers);
  if (!targets.length) return null;
  return (
    <nav className="pp-jump" aria-label="Jump to a group of settings" data-level-chrome="nav">
      {targets.map((t) => (
        <button key={t.cls} type="button" className="pp-jump-btn" title={t.title} onClick={(e) => jumpToSection(e.currentTarget, t.cls)}>
          {t.label}
        </button>
      ))}
    </nav>
  );
}
