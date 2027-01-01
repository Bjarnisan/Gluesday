/**
 * Has the page got its card view yet? The drawing programs of a start are handed over before React puts the page together (engine/early.ts), as
 * they are made elsewhere. But nothing is asked about them, and so nothing drawn, until the view is there: at a second start, or without a
 * graphics card, the card would be drawn first, into a canvas nobody sees, and the whole page would wait for it (8 s in software).
 */
let building = false;
export const pageBuilding = (on: boolean): void => void (building = on);
export const pageBuilt = (): boolean => !building;
