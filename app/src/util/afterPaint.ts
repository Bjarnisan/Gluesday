/**
 * Runs `fn` once what is on the page now has been painted: after the next frame, in a task of its own. In a page that draws no frames
 * (hidden) it comes after a tenth of a second, without a page (tests) at once. Returns how to call it off.
 */
export function afterPaint(fn: () => void): () => void {
  if (typeof requestAnimationFrame !== 'function') {
    fn();
    return () => {};
  }
  let over = false;
  const stop = (): void => {
    over = true;
    cancelAnimationFrame(raf);
    clearTimeout(timer);
  };
  const go = (): void => {
    if (over) return;
    stop();
    fn();
  };
  const raf = requestAnimationFrame(() => {
    clearTimeout(timer);
    // (a message sent from inside a frame arrives once that frame is painted)
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      go();
    };
    ch.port2.postMessage(null);
  });
  const timer = setTimeout(go, 100);
  return stop;
}
