/**
 * NFR-122: opening the Light tab (ScenePanel calls engine.prefetchCapturePrograms) compiles the capture programs ahead, the VHS and
 * CRT screen look included, so picking one does not stall. Renderer.prefetchCapturePrograms compiles the idle list below.
 */
import { describe, expect, it } from 'vitest';
import { CAPTURE_IDLE_PROGRAMS_SRC } from '../../../render/capture/CaptureStage';

describe('NFR-122: the capture programs are prefetched', () => {
  it('VHS and CRT present-look programs are in the prefetch list', () => {
    const names = CAPTURE_IDLE_PROGRAMS_SRC.map((p) => p[0]);
    expect(names).toContain('render-present-look');
    expect(names).toContain('render-present-view-look');
  });
});
