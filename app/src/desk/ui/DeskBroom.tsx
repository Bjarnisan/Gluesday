/**
 * The broom (DOC-205): a cut-paper hand brush on a torn tag at the bottom left of the viewport, there only while scraps lie on
 * the desk. A click tidies up; the arrow beside it opens the rest. Also the note that explains the scraps, once per app.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { NotepadMenu } from '../../ui/menus/NotepadMenu';
import { StickyNote } from '../../ui/kit';
import { useExit } from '../../ui/kit/useExit';
import { deskItems, tidyUp } from './actions';
import { usePileUp } from './DeskLayer';
import './desk.css';

export const NOTE_KEY = 'gluesday.deskNote';
export const NOTE_MS = 6000;

/** A hand brush cut from paper: a wooden handle, a red band, bristles. */
function HandBrush() {
  return (
    <svg viewBox="0 0 34 30" width="34" height="30" aria-hidden="true" focusable="false">
      <g transform="rotate(-24 17 15)" stroke="rgba(40,25,10,.35)" strokeWidth=".5" strokeLinejoin="round">
        <path d="M1.6 11.4 14.8 9.8 15.6 15.3 2.4 15.8 0.9 13.7Z" fill="#c08a4e" />
        <path d="M14.4 7.9 19 7.4 19.9 18.2 15.2 18.5Z" fill="#b3202a" />
        <path d="M18.6 6.2 31.8 5.1 33.1 8 32.3 11.2 33.4 14.1 32.2 17.2 33 20.6 19.6 19.6Z" fill="#ecd9a8" />
        <path d="M20.6 9 31.6 8.2M20.9 12 31.8 11.6M21 14.9 32 15M21.1 17.6 31.8 18.4" stroke="#a98545" strokeWidth=".7" fill="none" />
      </g>
    </svg>
  );
}

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return '1'; // (no storage: rather no note than one every time)
  }
};

/** The first scraps ever: a paper note for a few seconds. */
function FirstNote() {
  const [open, setOpen] = useState(() => read(NOTE_KEY) === null);
  useEffect(() => {
    if (!open) return;
    try {
      localStorage.setItem(NOTE_KEY, '1');
    } catch {
      /* shown once this session */
    }
    const t = setTimeout(() => setOpen(false), NOTE_MS);
    return () => clearTimeout(t);
  }, [open]);
  const { mounted, closing } = useExit(open, 300);
  if (!mounted) return null;
  return (
    <div className={`desk-note ${closing ? 'is-leaving' : ''}`} role="status">
      <StickyNote seed="desk-note">Your scraps land on the desk. The brush tidies them up.</StickyNote>
    </div>
  );
}

export const DeskBroom = memo(function DeskBroom() {
  const some = useStore((s) => !!s.project.desk?.events.length);
  return usePileUp() && some ? <Broom /> : null;
});

function Broom() {
  const [open, setOpen] = useState(false);
  const { mounted, closing } = useExit(open);
  const box = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const project = useStore((s) => (mounted ? s.project : null)); // (only the open menu reads the card)
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [open]);
  const close = () => {
    setOpen(false);
    more.current?.focus();
  };
  return (
    <div className="desk-broom vp-ui" ref={box} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} data-testid="desk-broom">
      {mounted && project && (
        <div className="desk-broom-menu" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), close())}>
          <NotepadMenu items={deskItems(project)} seed="desk" onClose={close} autoFocus ariaLabel="The desk" closing={closing} />
        </div>
      )}
      <FirstNote />
      <button type="button" className="desk-broom-tidy" onClick={tidyUp} title="Tidy up the desk: sheets in a stack, bits in a heap" aria-label="Tidy up the desk">
        <HandBrush />
      </button>
      <button
        ref={more}
        type="button"
        className="desk-broom-more"
        aria-label="More for the desk"
        title="Clean the desk and more"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => (e.key === 'ArrowUp' || e.key === 'ArrowDown') && (e.preventDefault(), setOpen(true))}
      >
        <svg viewBox="0 0 10 8" width="10" height="8" aria-hidden="true" focusable="false">
          <path d="M.8 6.4 5 1.4 9.3 6.2Z" fill="currentColor" />
        </svg>
      </button>
    </div>
  );
}
