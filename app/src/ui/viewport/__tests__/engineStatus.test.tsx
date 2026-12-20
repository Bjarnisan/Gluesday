/**
 * UI-47: while shaders compile (engine status `warming`), the viewport shows the warm-up note instead of a blank canvas;
 * once the engine is ready the note is gone, and a build in progress does not show it.
 * No DOM here: the first render is read with renderToStaticMarkup (the warm-up note is drawn at once, with no delay).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const eng = vi.hoisted(() => ({ status: { warming: true, building: 0 } as { warming: boolean; building: number } }));

vi.mock('../../../engine/Engine', () => ({
  effectiveElevationMm: () => 0,
  engine: {
    getStatus: () => eng.status,
    onStatus: () => () => undefined,
  },
}));

import { EngineStatusOverlay } from '../EngineStatus';

beforeEach(() => {
  eng.status = { warming: true, building: 0 };
});

describe('warm-up overlay', () => {
  it('is shown while the renderer is warming up: a status note with the title, a text and a spinner', () => {
    const h = renderToStaticMarkup(<EngineStatusOverlay />);
    expect(h).toContain('vp-warm');
    expect(h).toContain('role="status"');
    expect(h).toContain('aria-live="polite"');
    expect(h).toMatch(/Mixing the paste/);
    expect(h).toContain('prepares the paper shaders');
    expect(h).toContain('vp-warm-spin');
  });

  it('is gone once the engine is ready', () => {
    eng.status = { warming: false, building: 0 };
    expect(renderToStaticMarkup(<EngineStatusOverlay />)).not.toContain('vp-warm');
  });

  it('does not show while only building pieces (the small cutting chip is delayed and the note stays away)', () => {
    eng.status = { warming: false, building: 2 };
    expect(renderToStaticMarkup(<EngineStatusOverlay />)).not.toContain('vp-warm');
  });

  it('while warming, the note swallows pointer-downs so the card cannot be dragged under it', () => {
    const h = renderToStaticMarkup(<EngineStatusOverlay />);
    expect(h).toContain('vp-warm vp-ui');
  });
});
