/** What the program adds to "How do you want to start?" (AskPage.tsx) once it is there: the card that was open last, and what goes on behind the question. */
import { useEffect } from 'react';
import { startEarly } from '../engine/early';
import { lastCard } from '../project/lastCard';
import { openLastCard, startNew, useLastCard } from '../project/lastCardQuestion';
import { whenShown } from '../render/screenShown';
import { useStore } from '../state/store';
import { QuickApp } from '../ui/App';
import { aboutLastCard, LastCardPicture, useLastCardCheck } from '../ui/viewport/LastCardQuestion';
import { CardsLink, LastRow } from './AskPage';
import { quickOf } from './meta';
import { T } from './text';
import { setStartView, useQuickEntry } from './view';

export function AskLast() {
  const last = useLastCard((s) => s.ask), waiting = useLastCard((s) => s.waiting);
  const card = last?.card ?? (waiting ? lastCard() : null); // (waiting: it is not decided yet whether it may be asked about)
  if (!card) return null;
  const about = last?.opening ? T.askLastOpening : last && card.kind !== 'file' ? aboutLastCard(card) : '';
  return <LastRow card={card} about={about} picture={last && <LastCardPicture src={last.picture} />} open={last ? () => void openLastCard() : undefined} />;
}

export function AskUnder() {
  const there = useLastCard((s) => !!s.ask || (s.waiting && !!lastCard()));
  return there && <CardsLink open={() => useStore.getState().openDialog('open-project')} />;
}

/** Goes on while the question stands. */
export function BehindAsk() {
  useLastCardCheck(useLastCard((s) => !!s.ask));
  useEffect(() => whenShown(startEarly), []);
  // a card was opened here (the last one, or a file dropped on the page): shown in the view that can
  const loaded = useStore((s) => s.loaded);
  useEffect(() => {
    if (loaded.kind !== 'new') useQuickEntry.setState({ view: quickOf(useStore.getState().project) ? 'quick' : 'full' });
  }, [loaded]);
  return null;
}

/** One of the two ways in was chosen. (The quick card's own program first, or an empty page would be between.) */
export async function begin(view: 'quick' | 'full'): Promise<void> {
  if (view === 'quick') await QuickApp.load();
  startNew();
  setStartView(view);
}
