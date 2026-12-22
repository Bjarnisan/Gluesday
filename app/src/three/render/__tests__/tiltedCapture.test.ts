/** Which capture is taken of the tilted card: the cameras, not the scanner, the screen or the pixel-grid pictures. */
import { describe, expect, it } from 'vitest';
import { CAPTURE_MODES } from '../../../model/types';
import { captureDefaults } from '../../../model/defaultsSkill';
import { frameHalf } from '../ThreeRenderer';
import { tiltedCapture } from '../../../render/tiltedLook';

const base = captureDefaults(0.5);

describe('frameHalf', () => {
  it('holds all of the card that shows in the window, whatever the shape of the picture', () => {
    for (const window of [0.6, 1, 1.8]) for (const aspect of [0.56, 0.75, 1, 1.5]) for (const card of [[0.1, 0.15], [0.3, 0.2], [2, 2]] as [number, number][]) {
      const h = frameHalf(card, 0.25, window, aspect);
      const seen = [Math.min(card[0], 0.25 * window), Math.min(card[1], 0.25)];
      expect(h * aspect).toBeGreaterThanOrEqual(seen[0] - 1e-9);
      expect(h).toBeGreaterThanOrEqual(seen[1] - 1e-9);
      // and no more than it must: one side fits exactly
      expect(Math.min(h * aspect - seen[0], h - seen[1])).toBeLessThan(1e-9);
    }
  });
});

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
