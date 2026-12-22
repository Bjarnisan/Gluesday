/** Which capture is taken of the tilted card: the cameras, not the scanner, the screen or the pixel-grid pictures. */
import { describe, expect, it } from 'vitest';
import { CAPTURE_MODES } from '../../../model/types';
import { captureDefaults } from '../../../model/defaultsSkill';
import { tiltedCapture } from '../ThreeRenderer';

const base = captureDefaults(0.5);

describe('tiltedCapture', () => {
  it('keeps the camera looks and clean as they are', () => {
    for (const mode of ['clean', 'camera', 'phone', 'film'] as const) {
      const c = { ...base, mode, camera: { ...base.camera, body: 'dslr' as const } };
      expect(tiltedCapture(c)).toBe(c);
    }
  });

  it('every other look, and the old digicam, is the clean one with its own settings kept', () => {
    const others = CAPTURE_MODES.filter((m) => !['clean', 'camera', 'phone', 'film'].includes(m));
    const compact = { ...base, mode: 'camera' as const, camera: { ...base.camera, body: 'compact' as const } };
    for (const c of [compact, ...others.map((mode) => ({ ...base, mode }))]) expect(tiltedCapture(c)).toEqual({ ...c, mode: 'clean' });
  });
});
