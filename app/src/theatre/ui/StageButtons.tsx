/** The buttons under the stage: the program's own paper buttons, mounted into the hall (which is not a React tree). */
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Button } from '../../ui/kit';

export interface StageActions {
  again: () => void;
  change?: () => void;
  film?: () => void;
  close: () => void;
}

/** Returns what takes them down again. */
export function stageButtons(bar: HTMLElement, does: StageActions): () => void {
  const root = createRoot(bar);
  // (there at once, so that Close can take the focus)
  flushSync(() =>
    root.render(
      <>
        <Button onClick={does.again}>Again</Button>
        {does.change && <Button onClick={does.change}>Change who plays</Button>}
        {does.film && (
          <Button variant="primary" onClick={does.film}>
            Save as a film
          </Button>
        )}
        <Button onClick={does.close}>Close</Button>
      </>,
    ),
  );
  bar.querySelector<HTMLButtonElement>('button:last-of-type')?.focus();
  return () => queueMicrotask(() => root.unmount());
}
