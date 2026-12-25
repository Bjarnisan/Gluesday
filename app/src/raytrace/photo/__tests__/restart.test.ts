/**
 * A restart of the graphics driver while the photo window is at work: laid out, its small pictures, or the photo before any light. It does what films do
 * (gpu/loss.ts): once more from the start by itself, and only the second time it says so. A studio made of promises stands in for the tracer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ opened: 0, closed: 0, failOpen: 0, failTake: [] as boolean[], takes: 0, lost: null as null | (() => void) }));
vi.mock('../session', () => ({
  openStudio: async () => {
    h.opened++;
    if (h.failOpen > 0) {
      h.failOpen--;
      h.lost!();
      throw new Error('The graphics card was restarted while the photo was being taken.');
    }
    let dead = false;
    return {
      pose: () => undefined, lost: () => dead, close: () => void h.closed++,
      take: async (_a: unknown, size: { width: number; height: number }) => {
        h.takes++;
        if (dead) throw new Error('a dead studio was asked');
        if (h.failTake.shift()) {
          dead = true;
          h.lost!();
          throw new Error('The graphics card was restarted while the photo was being taken.');
        }
        return { width: size.width, height: size.height, data: new Uint8Array(4) };
      },
    };
  },
}));
vi.mock('../sketch', () => ({ flatCard: async () => ({ width: 1, height: 1, data: new Uint8Array(4), rect: [0, 0, 1, 1] }), sketch: () => ({ width: 1, height: 1, data: new Uint8Array(4) }), lightFrom: () => [-0.6, -0.4, 0.7] }));

import { LOST_TEXT, noteGpuDeviceLost } from '../../../gpu/loss';
import { createProject } from '../../../model/factory';
import { anglesOf } from '../camera';
import { giveUp, leavePhoto, openPhoto, putAway, takePhoto, usePhoto } from '../job';

const get = usePhoto.getState;
const tick = async (): Promise<void> => { for (let k = 0; k < 40; k++) await new Promise((r) => setTimeout(r, 0)); };

beforeEach(() => {
  Object.assign(h, { opened: 0, closed: 0, failOpen: 0, failTake: [], takes: 0, lost: noteGpuDeviceLost });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(async () => {
  giveUp();
  await tick();
  putAway();
  leavePhoto();
  usePhoto.setState({ phase: 'closed', previews: {}, picture: null, note: null });
});

describe('the photo window after a restart of the graphics card', () => {
  it('lays the card out once more by itself', async () => {
    h.failOpen = 1;
    await openPhoto(createProject());
    await tick();
    expect(get().phase).toBe('ready');
    expect(h.opened).toBe(2);
  });

  it('says it in the words films use when it happens twice', async () => {
    h.failOpen = 2;
    await openPhoto(createProject());
    await tick();
    expect(get().phase).toBe('failed');
    expect(get().note).toBe(LOST_TEXT.photo);
    expect(h.opened).toBe(2);
  });

  it('goes on with the small pictures on a new studio', async () => {
    h.failTake = [true];
    await openPhoto(createProject());
    await tick();
    expect(get().phase).toBe('ready');
    expect(Object.keys(get().previews)).toHaveLength(anglesOf(null).length);
    expect(h.opened).toBe(2);
  });

  it('takes the photo once more by itself', async () => {
    await openPhoto(createProject());
    await tick();
    h.failTake = [true];
    await takePhoto();
    expect(get().phase).toBe('done');
    expect(get().picture).not.toBeNull();
    expect(h.opened).toBe(2);
  });

  it('says so when the photo is interrupted twice', async () => {
    await openPhoto(createProject());
    await tick();
    h.failTake = [true, true];
    await takePhoto();
    expect(get().phase).toBe('failed');
    expect(get().note).toBe(LOST_TEXT.photo);
  });
});
