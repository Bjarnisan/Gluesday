/**
 * Tells the helper, once, that the first picture of the card is on screen. It waits for that before it gets the AI part
 * ready: both need the whole processor, and the card comes first (backend/server.py, _wait_for_the_card).
 * A page that has no card to draw yet ("How do you want to start?", the choice of a quick card) says so too, once it has
 * prepared nothing for STILL_MS. In a new browser the card is there before all its drawing programs are: they go first too.
 */
export interface Draws {
  onFrame(fn: () => void): () => void;
  getStatus(): { warming: boolean };
  whenWarm(hurry?: boolean): Promise<void>;
}

const STILL_MS = 3000;
const LOOK_MS = 500;

export function tellWhenDrawn(engine: Draws): void {
  let still = 0;
  const tell = () => {
    clearInterval(look);
    stop();
    // (after this frame: the picture goes out first. No helper, no matter: it begins by itself after a while)
    setTimeout(() => void engine.whenWarm(false).then(() => fetch('/api/drawn', { method: 'POST' })).catch(() => undefined), 0);
  };
  const stop = engine.onFrame(() => void (!engine.getStatus().warming && tell()));
  // (counted in looks, not by the clock: a page that is held up is not still)
  const look = setInterval(() => {
    still = engine.getStatus().warming ? 0 : still + LOOK_MS;
    if (still >= STILL_MS) tell();
  }, LOOK_MS);
}
