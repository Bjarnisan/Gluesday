/**
 * Tells the helper, once, that the first picture of the card is on screen. It waits for that before it gets the AI part
 * ready: both need the whole processor, and the card comes first (backend/server.py, _wait_for_the_card).
 */
export interface Draws {
  onFrame(fn: () => void): () => void;
  getStatus(): { warming: boolean };
}

export function tellWhenDrawn(engine: Draws): void {
  let told = false;
  const stop = engine.onFrame(() => {
    if (told || engine.getStatus().warming) return;
    told = true;
    // (after this frame: the picture goes out first. No helper, no matter: it begins by itself after a while)
    setTimeout(() => {
      stop();
      fetch('/api/drawn', { method: 'POST' }).catch(() => undefined);
    }, 0);
  });
}
