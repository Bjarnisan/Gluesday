/** "Update the card": what will change, the card before and after in the same place, and the choice. */
import { useEffect, useRef, useState } from 'react';
import { onEngine } from '../../export/engineFor';
import { toNewestLook } from '../../project/newestLook';
import { keepOldLook, updateCard } from '../../project/updateCard';
import { cardHoleSteps } from '../../render/holeCard';
import { runInSteps, SOON } from '../../util/stepRunner';
import type { Project } from '../../model/types';
import { useStore } from '../../state/store';
import { Button, Dialog, DialogCloseButton } from '../kit';
import { olderNow } from './older';
import './version.css';

/** The longer side of the two pictures, px. */
const LONG = 1100;

const picture = async (p: Project): Promise<string> => {
  const scale = Math.min(1, LONG / Math.max(p.canvas.widthPx, p.canvas.heightPx));
  return URL.createObjectURL(await onEngine(p, (e) => e.exportPng(scale, 'final', p)));
};

function useCardPictures(before: Project): { before: string | null; after: string | null; failed: boolean; holes?: number } {
  const [made, setMade] = useState<{ before: string | null; after: string | null; failed: boolean; holes?: number }>({ before: null, after: null, failed: false });
  useEffect(() => {
    let gone = false;
    const urls: string[] = [];
    // (the new holes in the card first, a few at a time, so that the window answers meanwhile; drawn at once they stood the page still)
    const after = toNewestLook(before);
    const holes = runInSteps(
      cardHoleSteps(after, (done, all) => !gone && setMade((m) => ({ ...m, holes: Math.floor((100 * done) / all) }))),
      { urgency: SOON },
    );
    const show = async (side: 'before' | 'after', p: Project): Promise<void> => {
      const url = await picture(p);
      urls.push(url);
      if (gone) URL.revokeObjectURL(url);
      else setMade((m) => ({ ...m, [side]: url }));
    };
    // (one after the other, and after the window has been drawn)
    const t = setTimeout(
      () =>
        void holes.done
          .then(async () => void (!gone && (await show('after', after))))
          .then(async () => void (!gone && (await show('before', before))))
          .catch(() => !gone && setMade((m) => ({ ...m, failed: true }))),
      60,
    );
    return () => {
      gone = true;
      holes.cancel();
      clearTimeout(t);
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [before]);
  return made;
}

/** The button that opened the window goes with the older look: the focus moves on to the version beside it (in the quick view: to the button under the card), not to nowhere. */
const holdFocus = (): void => {
  setTimeout(() => {
    if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>('.pk-version-btn, .q-row button')?.focus({ preventScroll: true });
  }, 700);
};

export default function UpdateCardDialog() {
  const close = useStore((s) => s.closeDialog);
  const savedName = useStore((s) => s.savedName);
  // (the card as it was when the window opened: the window stays as it is while it closes)
  const [card] = useState(() => useStore.getState().project);
  const [look] = useState(() => olderNow(card));
  const pictures = useCardPictures(card);
  const [side, setSide] = useState<'before' | 'after'>('after');
  // (the picture at its own size, to look at an edge or a strip of tape; flipping keeps the spot)
  const [closer, setCloser] = useState(false);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => first.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(), []);
  const shown = pictures[side];
  const flip = (e: React.KeyboardEvent): void => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const to = side === 'after' ? 'before' : 'after';
    setSide(to);
    first.current?.querySelector<HTMLElement>(`[data-side="${to}"]`)?.focus();
  };
  return (
    <Dialog
      title="Update the card"
      onClose={close}
      width={760}
      footer={
        <>
          <DialogCloseButton variant="plain" onClick={() => (keepOldLook(card.id), holdFocus())}>
            Keep the old look
          </DialogCloseButton>
          <DialogCloseButton variant="primary" disabled={!look.items.length} onClick={() => (updateCard(), holdFocus())}>
            Update the card
          </DialogCloseButton>
        </>
      }
    >
      {look.items.length ? (
        <ul className="pk-upd-list">
          {look.items.map((i) => (
            <li key={i.id}>{i.text}</li>
          ))}
          {look.kept.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      ) : (
        <p>This card already looks as one made today.</p>
      )}
      <div className="pk-upd-switch" role="radiogroup" aria-label="Which look to see" ref={first} onKeyDown={flip}>
        {(['before', 'after'] as const).map((s) => (
          <button key={s} type="button" className={`pk-upd-side${side === s ? ' on' : ''}`} role="radio" aria-checked={side === s} data-side={s} tabIndex={side === s ? 0 : -1} onClick={() => setSide(s)}>
            {s === 'before' ? 'As it is now' : 'Updated'}
          </button>
        ))}
      </div>
      <label className="pk-upd-closer">
        <input type="checkbox" checked={closer} onChange={(e) => setCloser(e.target.checked)} /> Look closer
      </label>
      <div className={`pk-upd-stage${closer ? ' closer' : ''}`} tabIndex={closer ? 0 : -1} onClick={() => setSide(side === 'after' ? 'before' : 'after')} title="Click to flip">
        {shown ? <img src={shown} alt={side === 'before' ? 'The card as it is now' : 'The card updated'} /> : <span className="pk-upd-wait" role="status">{pictures.failed ? 'The picture could not be made.' : pictures.holes !== undefined && pictures.holes < 100 ? `Working out the new holes… ${pictures.holes} %` : 'Making the picture…'}</span>}
      </div>
      <p className="pk-upd-note">
        Your pieces, words, colours and photos stay as they are. One Undo brings the old look back.
        {savedName ? ` Your saved card changes only when you save. The first time you save over it, the old one is kept beside it as “${savedName} (older look)”.` : ' Nothing is saved until you save.'}
      </p>
    </Dialog>
  );
}
