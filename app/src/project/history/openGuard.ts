/**
 * The open guard: armed by the crash flow (diag/startup.ts) for the card the crash note led with,
 * unless the user restored or opened that card from the note. The next open of THAT card in this
 * session (any path: the note's file chooser, Open…, Open file…, Recent), without an explicit
 * offset, takes it once (io.ts openProjectBytes), plans against the file just read and, if a
 * "without" exists, asks "Open without the last change?" before installing anything.
 */
import type { CrashContext, MarkerStep } from './format';

export interface OpenGuard {
  card: string;
  marker: MarkerStep;
  ctx: CrashContext;
}

export function createOpenGuard(): { arm(g: OpenGuard | null): void; take(card: string): OpenGuard | null; armed(): OpenGuard | null } {
  let g: OpenGuard | null = null;
  return {
    arm(next) {
      g = next;
    },
    take(card) {
      if (!g || g.card !== card) return null;
      const out = g;
      g = null;
      return out;
    },
    armed: () => g,
  };
}

/** The app's one guard (module state: lives for this page session). */
const guard = createOpenGuard();

/** Arms the guard for one card (null disarms it). A second arm replaces the first. */
export function armOpenGuard(g: OpenGuard | null): void {
  guard.arm(g);
}

/** Takes the guard if it is armed for `card` (once); null otherwise (it stays armed for its own card). */
export function takeOpenGuard(card: string): OpenGuard | null {
  return guard.take(card);
}

/** The armed guard, if any (not taken). */
export function armedOpenGuard(): OpenGuard | null {
  return guard.armed();
}
