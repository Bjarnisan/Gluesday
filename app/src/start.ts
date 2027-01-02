/**
 * The page's own script. All it does is begin the program (main.tsx), whose file is on its way from the beginning (firstPlugin.ts).
 *
 * In a browser that has not been here before it does so at once. Where public/frame.js has put up the frame of the last start the program begins when the
 * page has done its part of painting that, one frame on: begun before, it takes the page's time and the frame is seen only with the real one. It does not wait until it is on the
 * screen: that is up to the graphics process, which needs the page no more for it, and 50 ms were lost at every start.
 */
/** The program did not come, or broke before it could say so itself. (Said here, with nothing that would have to come first: the log and the crash page are in that same file.) */
const failed = (e: unknown): void => {
  console.error('The program did not start:', e);
  const p = document.createElement('p'), root = document.getElementById('root')!;
  p.setAttribute('role', 'alert');
  p.style.cssText = 'padding: 24px; font: 20px/1.4 sans-serif';
  p.textContent = `Gluesday could not start. Close this page, start Gluesday again, and it goes on where it was. (${e instanceof Error ? e.message : String(e)})`;
  root.replaceChildren(p);
};
const begin = (): void => void import('./main').catch(failed);
if (document.querySelector('[data-shell]')) {
  let once = (): void => ((once = () => {}), begin());
  requestAnimationFrame(() => setTimeout(() => once(), 0));
  setTimeout(() => once(), 200); // (a page out of sight has no frames)
} else begin();
