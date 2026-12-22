/**
 * Moves the keyboard focus to the first element that matches, once the page has drawn the change that brings it on screen
 * (opening a hidden section from the footnote, putting it away again). Tries a few frames, then gives up quietly.
 */
export function focusSoon(selector: string, frames = 10): void {
  const step = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest' });
    } else if (--frames > 0) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
