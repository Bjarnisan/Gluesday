/**
 * "How do you want to start?": the first thing a new browser shows. It is read and shown by itself (main.tsx), a tenth of a second before the
 * rest of the program, so nothing of the store, the card or the kit may be asked for here. What needs those, the card that was open last
 * (AskLast.tsx), comes with the program.
 */
import { useState, type ComponentType, type ReactNode } from 'react';
import { lastCard, type LastCard } from '../project/lastCard';
import { APP_LOGO_SEED, APP_NAME, CutoutLetters } from '../ui/kit/CutoutLetters';
import type { UiTheme } from '../ui/theme/themes';
import { T } from './text';
import birthday from './tiles/birthday-weekend.webp';
import christmas from './tiles/christmas-master.webp';
import newBaby from './tiles/new-baby-daycare.webp';
import wedding from './tiles/wedding-god.webp';
import './quick.css';

export interface AskMore {
  /** The card that was open last, before the two ways in. */
  AskLast: ComponentType;
  /** What stands under them for it. */
  AskUnder: ComponentType;
}

/** The card that was open last. Its place and its name are there from the beginning, or it would push the page down when the program comes; until then it takes no press. */
export function LastRow({ card, about = '', picture, open }: { card: LastCard; about?: string; picture?: ReactNode; open?: () => void }) {
  return (
    <button type="button" className="q-start q-last" disabled={!open} onClick={open}>
      <span className="q-start-picture" aria-hidden>{picture}</span>
      <strong>{T.askLast}</strong>
      <span>{card.name}</span>
      <span>{about || (card.kind === 'file' ? T.askLastFile : '')}</span>
    </button>
  );
}
export const CardsLink = ({ open }: { open?: () => void }) => <p className="q-under"><button type="button" className="q-link" disabled={!open} onClick={open}>{T.askCards}</button></p>;

export function AskPage({ theme, choose, more }: { theme: UiTheme; choose: (view: 'quick' | 'full') => void; more: AskMore | null }) {
  // (pressed before the program is there: the page stays until what was chosen can be shown)
  const [waits, setWaits] = useState(false), [last] = useState(lastCard);
  const choice = (view: 'quick' | 'full', title: string, about: string, picture: ReactNode) => (
    <button type="button" className="q-start" onClick={() => { setWaits(true); choose(view); }}>
      <span className="q-start-picture" aria-hidden>{picture}</span>
      <strong>{title}</strong>
      <span>{about}</span>
    </button>
  );
  return (
    <div className={`quick q-ask${waits ? ' is-waiting' : ''}`}>
      <header className="q-top">
        <CutoutLetters text={APP_NAME} theme={theme} seed={APP_LOGO_SEED} size={24} />
        <nav aria-label={APP_NAME} />
      </header>
      <main>
        <h1 className="q-title">{T.askTitle}</h1>
        <div className="q-starts">
          {more ? <more.AskLast /> : last && <LastRow card={last} />}
          {choice('quick', T.askQuick, T.askQuickAbout, <img src={birthday} alt="" />)}
          {choice('full', T.askFull, T.askFullAbout, <><img src={wedding} alt="" /><img src={christmas} alt="" /><img src={newBaby} alt="" /></>)}
        </div>
        {more ? <more.AskUnder /> : last && <CardsLink />}
        <p className="q-under">{T.askLater}</p>
      </main>
    </div>
  );
}
