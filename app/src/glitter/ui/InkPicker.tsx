/**
 * The glitter colours (nine plain ones and Holographic) as one radio group of 44 px chips (the flyout and the Properties section share it). Tab reaches
 * the picked chip, the arrow keys, Home and End move and pick; the picked colour's name is written under the chips.
 */
import { GLITTER_INKS } from '../model';
import { GLITTER_TEXT } from '../text';
import './glitter.css';

export function InkPicker(props: { value: string; onChange: (id: string) => void; ariaLabel?: string }) {
  const picked = Math.max(0, GLITTER_INKS.findIndex((i) => i.id === props.value));
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const n = GLITTER_INKS.length;
    let to = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (picked + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (picked + n - 1) % n;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = n - 1;
    if (to < 0) return;
    e.preventDefault();
    props.onChange(GLITTER_INKS[to].id);
    (e.currentTarget.children[to] as HTMLElement | undefined)?.focus();
  };
  return (
    <>
      <div className="gl-inks" role="radiogroup" aria-label={props.ariaLabel ?? GLITTER_TEXT.colour} onKeyDown={onKeyDown}>
        {GLITTER_INKS.map((ink, i) => (
          <button
            key={ink.id}
            type="button"
            role="radio"
            aria-checked={i === picked}
            aria-label={ink.name}
            title={ink.name}
            tabIndex={i === picked ? 0 : -1}
            className={`gl-ink ${i === picked ? 'is-active' : ''}`}
            style={{ background: ink.swatch ?? ink.hex }}
            onClick={() => props.onChange(ink.id)}
          />
        ))}
      </div>
      <div className="gl-ink-name">{GLITTER_INKS[picked].name}</div>
    </>
  );
}
