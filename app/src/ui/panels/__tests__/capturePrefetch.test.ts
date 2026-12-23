/**
 * NFR-122: opening the Light tab (ScenePanel calls engine.prefetchCapturePrograms) compiles the capture programs ahead,
 * VHS and CRT included, so picking one does not stall. Renderer.prefetchCapturePrograms compiles the idle list below.
 *
 * DEFECT REPRODUCTION, `it.fails` (it fails today, which keeps the suite green): the VHS and CRT screen looks draw with
 * 'render-present-look' / 'render-present-view-look' (Renderer.ts, look.kind > 0), which compile synchronously on first
 * use and are not in the idle list. When they are prefetched, vitest flags this test: change `it.fails` back to `it`.
 * Change it together with render/__tests__/captureIdle.test.ts, which asserts the idle list is exactly four names.
 */
import { describe, expect, it } from 'vitest';
import { CAPTURE_IDLE_PROGRAMS_SRC } from '../../../render/capture/CaptureStage';

describe('NFR-122: the capture programs are prefetched', () => {
  it.fails('VHS and CRT present-look programs are in the prefetch list', () => {
    const names = CAPTURE_IDLE_PROGRAMS_SRC.map((p) => p[0]);
    expect(names).toContain('render-present-look');
    expect(names).toContain('render-present-view-look');
  });
});
