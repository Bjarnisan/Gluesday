/** What lies on the table, made ready for a look from the side before the eye leaves the straight view (ui/useTiltedDesk.ts does it, while the desk is on screen). */
let make: (() => Promise<void>) | null = null;
export const onDeskWanted = (fn: (() => Promise<void>) | null): void => void (make = fn);
/** Resolves when it is ready, or there is nobody to do it. */
export const deskReady = async (): Promise<void> => make?.();
