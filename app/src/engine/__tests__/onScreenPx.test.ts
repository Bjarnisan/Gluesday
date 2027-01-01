/** How much of the view a layer takes, for whose turn it is to be cut anew (Engine.onScreenPx, build/builder.ts takeTurns). */
import { describe, expect, it } from 'vitest';
import { Engine } from '../Engine';

type Priv = { view: Record<string, unknown>; layerBounds(id: string): unknown; onScreenPx(id: string): number; builder: { inSight: unknown } };

describe('how much of a layer is in sight', () => {
  const e = new Engine() as unknown as Priv;
  const box = { x0: 100, y0: 200, x1: 300, y1: 260 };
  e.layerBounds = (id) => (id === 'unbuilt' ? null : box);
  const px = (v: object, id = 'l'): number => ((e.view = { zoom: 1, panX: 0, panY: 0, viewportW: 1000, viewportH: 800, orbit: null, ...v }), e.onScreenPx(id));

  it('its box in screen px, cut off at the edge of the view; nothing when it lies outside', () => {
    expect(px({})).toBe(200 * 60);
    expect(px({ zoom: 2 })).toBe(400 * 120);
    expect(px({ panX: -200 })).toBe(100 * 60);
    expect(px({ panX: -300 })).toBe(0);
    expect(px({ panY: 620 })).toBe(0);
    expect(px({ zoom: 0.5, panX: 940 })).toBe(10 * 30);
  });
  it('what is not known counts as seen: not built yet, no size of the view yet, seen from the side', () => {
    expect(px({}, 'unbuilt')).toBeGreaterThan(0);
    expect(px({ viewportW: 0, panX: -5000 })).toBeGreaterThan(0);
    expect(px({ orbit: { yawDeg: 20, tiltDeg: 40, zoom: 1 }, panX: -5000 })).toBeGreaterThan(0);
  });
  it('the card on the screen asks for it, an engine that is not on the screen does not', () => {
    expect(e.builder.inSight).toBeTypeOf('function');
    expect((new Engine({ viewport: false }) as unknown as Priv).builder.inSight).toBeNull();
  });
});
