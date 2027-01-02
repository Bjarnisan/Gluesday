/** "Open your last card?" (project/lastCardQuestion.ts): in the place of the empty card's note, and of the quick card's first page. */
import { useEffect, useState } from 'react';
import { checkLastCard, openLastCard, startNew, useLastCard } from '../../project/lastCardQuestion';
import type { LastCard } from '../../project/lastCard';
import { questionThere } from '../../project/onItsWay';
import { useStore } from '../../state/store';
import { afterPaint } from '../../util/afterPaint';
import { Button, CutoutTitle, Panel } from '../kit';
import { timeAgo } from '../project/overlays';

/** What is known of the card besides its name. Empty until the helper has said when it changed. */
export const aboutLastCard = (c: LastCard): string => (c.at ? `Last changed ${timeAgo(c.at)}` : '');

/** Asks the helper, once this is on the screen and not before. */
export function useLastCardCheck(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const said = afterPaint(questionThere);
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => void checkLastCard())));
    return () => (said(), cancelAnimationFrame(frame));
  }, [on]);
}

export function LastCardPicture({ src }: { src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  return src && src !== failed ? <img src={src} alt="" draggable={false} onError={() => setFailed(src)} /> : null;
}

export function LastCardQuestion() {
  const ask = useLastCard((s) => s.ask);
  useLastCardCheck(!!ask);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      startNew();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!ask) return null;
  const { card, opening } = ask, file = card.kind === 'file';
  return (
    <div className="vp-empty vp-ui" onPointerDown={(e) => e.stopPropagation()}>
      <Panel tone="note" className="vp-empty-card vp-last">
        <div role="group" aria-label={`Open your last card, ${card.name}?`}>
          <div className="vp-empty-title">
            <CutoutTitle text="Open your last card?" size={24} />
          </div>
          <div className="vp-last-card">
            {!file && <span className="vp-last-picture"><LastCardPicture src={ask.picture} /></span>}
            <span className="vp-last-words">
              <strong>{card.name}</strong>
              <span>{aboutLastCard(card)}</span>
              {file && <span>It is a file on your computer. Choose it again to go on with it.</span>}
            </span>
          </div>
          <div className="vp-empty-actions">
            <Button variant="primary" icon="open" autoFocus onClick={() => void openLastCard()}>
              {file ? 'Choose the file…' : opening ? 'Opening…' : 'Open it'}
            </Button>
            <Button onClick={startNew}>Start something new</Button>
            <Button onClick={() => useStore.getState().openDialog('open-project')}>My cards</Button>
          </div>
          <p className="vp-last-helper">
            {ask.helper && <>The AI helper stopped unexpectedly last time. <button type="button" onClick={ask.helper.view}>View its log</button></>}
          </p>
        </div>
      </Panel>
    </div>
  );
}
