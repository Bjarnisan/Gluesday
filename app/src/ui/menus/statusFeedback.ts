/**
 * Keeps the status line about what just happened. Many actions write their own message; the ones that do not used to leave the
 * last message standing ("Type your text in the panel on the right" long after the text was typed). Two rules:
 *   - a new undo step that brought no message of its own says what it was and how to take it back;
 *   - picking a piece while a finished message is still up says what can be done with it.
 * A message written around the same moment (just before the step, or any time until it is announced) always wins.
 */
import { useStore } from '../../state/store';
import { TOOL_HINTS } from '../viewport/shortcuts';

/** The line for a finished step: "Move. Ctrl+Z takes it back." */
export const stepMessage = (label: string): string => `${label.trim().replace(/[.…]+$/, '')}. Ctrl+Z takes it back.`;

/** Lines that are over once a piece is picked: tool hints, the typing hint, undo / redo notes and finished steps. */
export function isSpent(status: string): boolean {
  return !status || Object.values(TOOL_HINTS).includes(status) || /^(Type your text|Undid: |Redid: )/.test(status) || /Ctrl\+Z takes it back\.$/.test(status);
}

/** A step is announced this long after it was made, so that a message of its own can come first (ms). */
export const SETTLE_MS = 60;
/** A message this short before a step belongs to it (ms). */
const OWN_MS = 250;

/** Starts listening; returns the stop function. */
export function installStatusFeedback(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let changes = 0;
  let changedAt = 0;
  const later = (text: () => string | null) => {
    // counted, not timed: on a busy computer the timer can fire long after the step, and its own message is still the right one
    const had = Date.now() - changedAt <= OWN_MS;
    const count = changes;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      pending = false;
      if (had || changes !== count) return;
      const line = text();
      if (line && line !== useStore.getState().ui.status) useStore.getState().setUi({ status: line });
    }, SETTLE_MS);
  };
  const off = useStore.subscribe((s, prev) => {
    if (s.ui.status !== prev.ui.status) {
      changes++;
      changedAt = Date.now();
    }
    const top = s.past[s.past.length - 1];
    if (top && s.past !== prev.past && top.id !== prev.past[prev.past.length - 1]?.id && s.future.length === 0 && Date.now() - (top.at ?? 0) < 1000) {
      later(() => stepMessage(top.label));
    } else if (s.selection !== prev.selection && s.selection.length && s.ui.tool === 'select' && !pending) {
      later(() => (isSpent(useStore.getState().ui.status) ? TOOL_HINTS.select : null));
    }
  });
  return () => {
    off();
    clearTimeout(timer);
  };
}
