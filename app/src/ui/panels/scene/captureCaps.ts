/**
 * What the renderer can draw: the UI hides every gallery tile, chip and control whose CaptureFeature is not shipped.
 *
 * The source of truth is `CAPTURE_CAPS: CaptureCaps` exported by render/capture/CaptureStage.ts (render team; the
 * contract, PART 7). The render engineers add a feature to `shipped` when it passes its gate, and this module picks
 * that up without a UI change. Until that module exists the UI offers what today's finish pass draws: Clean, the
 * Modern camera and the colour scan (the three looks of the old Photo / Scanned / Digital chips), with only the
 * controls that pass reads (vignette and grain / noise; LEGACY_CONTROLS) and no "Like the real device".
 *
 * The module is found with an eager import.meta.glob, so this file compiles and runs before CaptureStage.ts exists
 * (the glob is then empty) and starts using it as soon as it is created (Vite re-evaluates the glob).
 * Not imported by the pure modules (captureUi.ts, sceneOps.ts), so unit tests never load render code.
 */
import { useEffect, useState } from 'react';
import type { CaptureFeature } from '../../../model/capture';
import type { CaptureCaps } from '../../../render/contracts';

/** Today's three looks (FINISH_FS legacy photo / scan / clean). */
export const FALLBACK_SHIPPED: ReadonlySet<CaptureFeature> = new Set<CaptureFeature>(['clean', 'camera', 'camera.dslr', 'scanner', 'scanner.colour']);

/** Control ids (captureUi `<block>.<field>`) today's finish pass draws: its vignette and grain uniforms. */
export const LEGACY_CONTROLS: ReadonlySet<string> = new Set(['clean.vignette', 'clean.grain', 'camera.vignette', 'camera.noise', 'scanner.noise']);

export interface UiCaptureCaps extends CaptureCaps {
  /**
   * Control ids the renderer draws when narrower than the shipped features (cameraLayout's `drawn`); null = every
   * control of a shipped feature, and the device white balance [L3] is drawn.
   */
  drawn: ReadonlySet<string> | null;
}

const FALLBACK: UiCaptureCaps = { shipped: FALLBACK_SHIPPED, ready: () => true, drawn: LEGACY_CONTROLS };

const mods = import.meta.glob<{ CAPTURE_CAPS?: CaptureCaps & { drawn?: ReadonlySet<string> } }>('../../../render/capture/CaptureStage.ts', { eager: true });

/** The renderer's capabilities (CAPTURE_CAPS, with its `drawn` controls), or today's three looks before the capture stage lands. */
export function captureCaps(): UiCaptureCaps {
  for (const m of Object.values(mods)) {
    const caps = m?.CAPTURE_CAPS;
    if (caps && caps.shipped && typeof caps.shipped.has === 'function') {
      const drawn = caps.drawn && typeof caps.drawn.has === 'function' ? caps.drawn : null;
      return { shipped: caps.shipped, ready: typeof caps.ready === 'function' ? (f) => caps.ready(f) : () => true, drawn };
    }
  }
  return FALLBACK;
}

/** "Like the real device" is drawn: every control (drawn null) or the renderer lists 'wb.device'. */
export const deviceWhiteBalanceDrawn = (caps: Pick<UiCaptureCaps, 'drawn'>): boolean => caps.drawn === null || caps.drawn.has('wb.device');

/**
 * The capabilities for a React component. While some of `watch` are still compiling (ready() false: the tile shows
 * "Preparing..."), it re-checks twice a second so the label goes away by itself.
 */
export function useCaptureCaps(watch: readonly CaptureFeature[] = []): UiCaptureCaps {
  const caps = captureCaps();
  const [, tick] = useState(0);
  const pending = watch.some((f) => caps.shipped.has(f) && !caps.ready(f));
  useEffect(() => {
    if (!pending) return;
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, [pending]);
  return caps;
}
