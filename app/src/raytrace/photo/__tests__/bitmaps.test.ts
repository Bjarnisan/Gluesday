/** Pictures of the whole card lie in the graphics card's memory until they are closed: what a photo makes on the way is closed. */
import { afterEach, describe, expect, it, vi } from 'vitest';

const made: { close: ReturnType<typeof vi.fn>; width: number; height: number }[] = [];
const bitmap = () => { const b = { close: vi.fn(), width: 4, height: 6 }; made.push(b); return b; };
vi.mock('../../../engine/Engine', () => ({ engine: { asDrawn: (p: unknown) => p, exportPng: async () => new Blob() } }));
vi.mock('../../../popup/collect', async (real) => ({ ...(await real<object>()), cardParts: async (p: unknown) => ({ view: p, plain: p }), solveCard: () => ({ units: [], solution: { layers: [], moved: [] } }), faces: async () => ({ wall: bitmap(), floor: bitmap() }), stripColors: () => new Map() }));

import { createProject } from '../../../model/factory';
import { popupCard } from '../../../popup/photo';
import { flatCard } from '../sketch';

afterEach(() => {
  made.length = 0;
  vi.unstubAllGlobals();
});

describe('pictures made on the way to a photo', () => {
  it('the card for the sketch is closed when its dots are read', async () => {
    vi.stubGlobal('createImageBitmap', async () => bitmap());
    vi.stubGlobal('OffscreenCanvas', class { getContext = () => ({ drawImage: () => undefined, getImageData: () => ({ data: new Uint8ClampedArray(4 * 24) }) }); });
    const flat = await flatCard(createProject(), 700);
    expect([flat.width, flat.height]).toEqual([4, 6]);
    expect(made).toHaveLength(1);
    expect(made[0].close).toHaveBeenCalledTimes(1);
  });

  it('the wall and the floor of a pop-up card too', async () => {
    await popupCard(createProject());
    expect(made).toHaveLength(2);
    for (const b of made) expect(b.close).toHaveBeenCalledTimes(1);
  });
});
