// The drawing programs of a new browser are begun behind "How do you want to start?", and the card view takes over what was begun (engine/early.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ attach: vi.fn(), lost: false }));
vi.mock('../Engine', () => ({ engine: { attach: h.attach } }));

import { useRenderMode } from '../../state/renderMode';
import { startEarly, takeCanvas } from '../early';
import { DEFAULT_RENDER_MODE } from '../renderModes';

const made: { className: string; dataset: Record<string, string> }[] = [];
beforeEach(() => {
  h.attach.mockReset();
  h.lost = false;
  made.length = 0;
  useRenderMode.setState({ wanted: DEFAULT_RENDER_MODE });
  vi.stubGlobal('document', {
    createElement: () => {
      const c = { className: '', dataset: {} as Record<string, string>, getContext: () => ({ isContextLost: () => h.lost }) };
      made.push(c);
      return c;
    },
  });
});
afterEach(() => {
  takeCanvas(''); // (whatever a test left)
  vi.unstubAllGlobals();
});

describe('beginning behind the question', () => {
  it('begins once, and the first card view gets that very canvas; the next one gets its own', () => {
    startEarly();
    startEarly();
    expect(h.attach).toHaveBeenCalledTimes(1);
    const c = takeCanvas('viewport-canvas');
    expect(c).toBe(h.attach.mock.calls[0][0]);
    expect(c.className).toBe('viewport-canvas');
    expect(c.dataset.blank).toBe(''); // (not shown black before something is drawn on it, nor taken for the card by who looks)
    expect(takeCanvas('viewport-canvas')).not.toBe(c);
  });

  it('does not begin when the card will be drawn in another mode', () => {
    useRenderMode.setState({ wanted: 'three' as never });
    startEarly();
    expect(h.attach).not.toHaveBeenCalled();
    expect(takeCanvas('q-canvas')).toBe(made[0]);
  });

  it('hands over a new canvas when the graphics card was restarted meanwhile, or there is none', () => {
    startEarly();
    h.lost = true;
    expect(takeCanvas('q-canvas')).not.toBe(h.attach.mock.calls[0][0]);
    h.attach.mockImplementation(() => {
      throw new Error('no WebGL2');
    });
    startEarly();
    expect(takeCanvas('q-canvas')).not.toBe(h.attach.mock.calls[1][0]);
  });
});
