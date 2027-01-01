/**
 * Is there anything on this page that could stand still? The places where work begins say so (`stir`), and the pulse of diag/still.ts beats
 * for a while after the last word. On its own, and of nothing: the engine, the workers' desk and the steps all take it along.
 */
/** So long after the last input or the last piece of work the page counts as at rest. */
export const REST_MS = 3000;

let told: (() => void) | null = null;
/** Work begins, or goes on. Said before the work, so that it counts even when the page stands still with it at once. Costs next to nothing. */
export const stir = (): void => told?.();
export const onStir = (f: (() => void) | null): void => void (told = f);

let busy = false;
/** Something long is under way that the page waits for (saving, exporting): it counts as awake until that is over, however quiet it is. */
export const keepAwake = (on: boolean): void => {
  if (on !== busy) stir();
  busy = on;
};
export const keptAwake = (): boolean => busy;
