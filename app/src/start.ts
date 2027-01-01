/**
 * The page's own script, and all it does is begin one of two: main.tsx, where "How do you want to start?" is to be seen first and the program is run
 * behind it, or the program at once (program.tsx), in one go and with nothing before it, as the card is what is waited for. The files are on their way
 * from the beginning (firstPlugin.ts).
 *
 * Where public/frame.js has put up the frame of the last start the program begins when the page has done its part of painting that, one frame on:
 * begun before, it takes the page's time and the frame is never seen. Not when it is on the screen: that is up to the graphics process, which needs
 * the page no more for it, and 50 ms were lost at every start.
 */
import { asksFirst } from './quick/firstView';

const begin = (): void => void (asksFirst() ? import('./main') : import('./program')).then((m) => m.run()).catch(async (e: unknown) => (await import('./diag/plainError')).plainError(e));
if (document.querySelector('[data-shell]')) {
  let once = (): void => ((once = () => {}), begin());
  requestAnimationFrame(() => setTimeout(() => once(), 0));
  setTimeout(() => once(), 200); // (a page out of sight has no frames)
} else begin();
