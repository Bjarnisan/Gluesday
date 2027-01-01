/**
 * The page's own script: it begins main.tsx, and nothing else. Where public/frame.js has put up the frame of the last start, that is on the screen
 * first: whatever runs on the page meanwhile takes the processors from the threads that paint it, even the small first part (20 ms later for 11 ms
 * of it). The files are on their way from the beginning (firstPlugin.ts), so nothing is lost by it.
 */
let begin = (): void => {
  begin = () => {};
  void import('./main');
};
if (document.querySelector('[data-shell]')) {
  // (when it is on the screen, not a frame after it was begun. And not for ever: a page out of sight is never painted)
  new PerformanceObserver((l) => l.getEntries().some((e) => e.name === 'first-contentful-paint') && begin()).observe({ type: 'paint', buffered: true });
  setTimeout(() => begin(), 500);
} else begin();
