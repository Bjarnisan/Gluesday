/**
 * "Open your last card?" at the start. Shown in the place of the empty card's note (ui/viewport/EmptyState.tsx) or of the
 * quick card's first page (quick/QuickApp.tsx), by ui/viewport/LastCardQuestion.tsx.
 *
 * It never comes together with, or after, the crash note or "Unsaved work found!" (diag/startup.ts decides), nor for a card
 * that is open in another window, nor when a link opens something else. It is there at once, from what this browser
 * remembers (project/lastCard.ts); the date and the picture come from the helper after that. It goes away by itself when the
 * card turns out to be gone, and for good as soon as anything else is begun: it never comes up over work.
 */
import { create } from 'zustand';
import { log } from '../diag/log';
import { aliveSessionIds, listSessions } from '../diag/session';
import { useStore, type AppState } from '../state/store';
import { cardForBuilding, fetchSavedCardBytes, listBackendProjectsDetailed, loadProjectFromBackend, pickAndOpenProjectFile, projectThumbnailUrl } from './io';
import { forgetCard, lastCard, REOPEN_KEY, sameName, type LastCard } from './lastCard';
import { cardComes, openingEnded, questionComes, questionThere } from './onItsWay';
import { letGo, openingNow, workAhead } from './openAhead';

/** Not known by then whether it may be asked: not asked at this start. Long, because a page that starts can stand still for seconds. */
const DECIDED_MS = 12_000;
/** "Open it" waits this long for a helper that is busy. */
const OPEN_WAIT_MS = 60_000;

/** The AI helper stopped unexpectedly last time: said in one line of the question instead of in a note beside it. */
export interface HelperLine {
  view: () => void;
  /** `seen`: false when the question went away by itself, perhaps before anybody read the line. */
  done: (seen: boolean) => void;
}

export interface Question {
  card: LastCard;
  picture: string | null;
  /** "Open it" was pressed: the card is on its way. */
  opening: boolean;
  helper: HelperLine | null;
}

interface LastCardState {
  /** It may still be asked: its place stays free that long, so that nothing jumps. */
  waiting: boolean;
  ask: Question | null;
  /** Answered with "Start something new": what comes in its place takes the focus. */
  answered: boolean;
}

/** Links that open something themselves. */
const opensOther = (search: string): boolean => ['demo', 'dialog', 'raytest'].some((k) => new URLSearchParams(search).has(k));

export const useLastCard = create<LastCardState>(() => ({
  waiting: typeof location !== 'undefined' && !opensOther(location.search) && lastCard() !== null,
  ask: null,
  answered: false,
}));

const first = useStore.getState();
/** (looking through all the cards is not yet beginning something: closed again, the question is still there) */
const begun = (s: AppState): boolean => s.project !== first.project || s.loaded.seq !== first.loaded.seq || (!!s.ui.dialog && !(s.ui.dialog === 'open-project' && useLastCard.getState().ask)) || (s.ui.tool !== 'select' && s.ui.tool !== 'pan');

function end(seen: boolean, answered = false): void {
  const { ask, waiting } = useLastCard.getState();
  if (!ask && !waiting) return;
  questionThere();
  useLastCard.setState({ waiting: false, ask: null, answered });
  if (!ask?.opening) letGo();
  ask?.helper?.done(seen);
}

if (useLastCard.getState().waiting) {
  questionComes();
  const off = useStore.subscribe((s) => {
    if (begun(s)) end(true);
  });
  useLastCard.subscribe((s) => {
    if (!s.waiting && !s.ask) off();
  });
  setTimeout(() => {
    if (!useLastCard.getState().waiting) return;
    log.info('app', 'the last card is not asked about: the start took too long to say whether it may be');
    end(false);
  }, DECIDED_MS);
}

async function openElsewhere(card: LastCard): Promise<boolean> {
  const alive = new Set(await aliveSessionIds().catch(() => [] as string[]));
  return listSessions().some((s) => {
    const name = card.kind === 'saved' ? s.project?.savedName : s.step?.fileName;
    return alive.has(s.id) && !!name && sameName(name, card.name);
  });
}

/** Another note has the word at this start. */
export function noLastCard(): void {
  end(false);
}

/** Nothing else has to be said first: asks, if there is a card to ask about. */
export async function askAboutLastCard(): Promise<void> {
  const card = lastCard();
  const elsewhere = card ? await openElsewhere(card) : true;
  if (!useLastCard.getState().waiting) return;
  if (!card || elsewhere || begun(useStore.getState())) {
    if (card) log.info('app', `the last card “${card.name}” is not asked about: ${elsewhere ? 'it is open in another window' : 'something else was begun'}`);
    return end(false);
  }
  useLastCard.setState({ waiting: false, ask: { card, picture: null, opening: false, helper: null } });
  if (updatedAway(card)) void openLastCard();
}

/** The page was loaded again by "Update" (ui/update/updates.ts), with this card open: it is opened as if "Open it" were pressed. Once. */
function updatedAway(card: LastCard): boolean {
  try {
    const name = sessionStorage.getItem(REOPEN_KEY);
    sessionStorage.removeItem(REOPEN_KEY);
    return card.kind === 'saved' && !!name && sameName(name, card.name);
  } catch {
    return false;
  }
}

/** Once the question is on the screen: is the card still there, when did it last change, and what does it look like? */
export async function checkLastCard(): Promise<void> {
  const card = useLastCard.getState().ask?.card;
  if (card?.kind !== 'saved') return;
  const { available, projects, error } = await listBackendProjectsDetailed(); // (waits as long as a slow helper needs)
  const { ask } = useLastCard.getState();
  if (!ask || ask.card.kind !== 'saved') return;
  const found = projects.find((p) => sameName(p.name, card.name));
  if (found) {
    useLastCard.setState({ ask: { ...ask, card: { ...ask.card, at: found.updatedAt }, picture: projectThumbnailUrl(found.name, found.updatedAt) } });
    if (!ask.opening) workAheadOn(found.name, found.updatedAt);
    return;
  }
  if (available && error !== undefined) return; // the helper runs but has no list: nothing is known to be wrong with the card
  if (available) forgetCard(card.name);
  // (pressed already: then opening it says what is wrong)
  if (!ask.opening) end(false);
}

/** The card's pieces are made while the question stands. Its file is only read, and nothing remembers it as opened. */
function workAheadOn(name: string, at: number): void {
  workAhead({
    key: `saved ${name} ${at}`,
    async read(signal) {
      const bytes = await fetchSavedCardBytes(name);
      return signal.aborted ? null : cardForBuilding(bytes);
    },
  });
}

/** "Start something new", Escape, or anything else that is begun. */
export function startNew(): void {
  end(true, true);
}

export async function openLastCard(): Promise<void> {
  const { ask } = useLastCard.getState();
  if (!ask || ask.opening) return;
  if (ask.card.kind === 'file') {
    void pickAndOpenProjectFile(); // (closed without a choice: the question is still there)
    return;
  }
  const { name } = ask.card;
  useLastCard.setState({ ask: { ...ask, opening: true } });
  openingNow();
  cardComes(useStore.getState().project.id);
  const bytes = await fetchSavedCardBytes(name, { timeoutMs: OPEN_WAIT_MS }).catch(() => undefined);
  if (!useLastCard.getState().ask?.opening) {
    log.info('app', `the last card “${name}” was not opened: something else was begun meanwhile`);
    openingEnded(useStore.getState().project.id);
    return;
  }
  try {
    await loadProjectFromBackend(name, { bytes, skipConfirm: true });
  } catch {
    // (it has said why) asked again, unless the card is gone
    const now = useLastCard.getState().ask;
    if (now) useLastCard.setState({ ask: { ...now, opening: false } });
    await checkLastCard();
  } finally {
    openingEnded(useStore.getState().project.id);
  }
}

/** True: the question says it. */
export function sayInQuestion(helper: HelperLine): boolean {
  const { ask } = useLastCard.getState();
  if (!ask) return false;
  useLastCard.setState({ ask: { ...ask, helper } });
  return true;
}
