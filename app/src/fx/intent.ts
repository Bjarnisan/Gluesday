/**
 * Whether the delete that runs right now is a Cut (Ctrl+X): the step is an ordinary "Delete", only the caller knows
 * (DOC-181). Imports nothing, so any module may use it.
 */
let cutting = false;

/** Runs `fn` with the note that what it removes goes into the hand. */
export function asCut<T>(fn: () => T): T {
  cutting = true;
  try {
    return fn();
  } finally {
    cutting = false;
  }
}
export const isCut = (): boolean => cutting;
