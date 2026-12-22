/** The pointer (or the focus) is on "Take a photo": if it rests there, what takes longest begins. Small: it is part of the menu. */
import type { Project } from '../../model/types';

const RESTS_MS = 150;
let timer: ReturnType<typeof setTimeout> | undefined;

/** `on`: is it still there? (On the way to another row the driver is left in peace.) */
export function nearPhoto(project: () => Project, on: () => boolean): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!on()) return;
    void Promise.all([import('./ready'), import('./needs'), import('./ui/PhotoDialog')]).then(([{ tracerSoon }, { needsOfCard }]) => tracerSoon(needsOfCard(project())), () => undefined);
  }, RESTS_MS);
}
