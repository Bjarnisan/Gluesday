import { getLogger, stackOf } from './log';

/** An error before the program is there to say it well. */
export function plainError(error: unknown): void {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  getLogger().write('error', 'render', `The program did not start: ${text}`, undefined, { stack: stackOf(error) });
  const p = document.createElement('p');
  p.setAttribute('role', 'alert');
  p.style.cssText = 'padding: 24px; font: 20px/1.4 sans-serif';
  p.textContent = `Gluesday could not start. Close this page, start Gluesday again, and it goes on where it was. (${text})`;
  document.getElementById('root')!.replaceChildren(p);
}
