/** The photo window's work: what is shown is of the card as it stands now, and nothing waits for ever. A studio made of promises stands in for the tracer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Shot = { angle: string; pose: string | undefined; signal?: AbortSignal; flash?: boolean; end: (error?: Error) => void };
const h = vi.hoisted(() => ({ shots: [] as unknown[], opened: 0, gone: false }));
vi.mock('../session', () => ({
  openStudio: async (_p: unknown, _n: unknown, _d: unknown, shot: { pose: string } | null) => {
    let pose = shot?.pose;
    h.opened++;
    h.gone = false;
    return {
      pose: (s: { pose: string }) => void (pose = s.pose), close: () => undefined, lost: () => h.gone,
      take: (a: { id: string }, size: { width: number; height: number; flash?: boolean }, on?: { signal?: AbortSignal }) => new Promise((ok, no) => {
        const of = pose;
        h.shots.push({ angle: a.id, pose: of, signal: on?.signal, flash: size.flash, end: (e?: Error) => (e ? no(e) : ok({ width: size.width, height: size.height, data: new Uint8Array(4), of })) });
      }),
    };
  },
}));
vi.mock('../sketch', () => ({ flatCard: async () => ({ width: 1, height: 1, data: new Uint8Array(4), rect: [0, 0, 1, 1] }), sketch: () => ({ width: 1, height: 1, data: new Uint8Array(4) }), lightFrom: () => [-0.6, -0.4, 0.7] }));

import { LOST_TEXT } from '../../../gpu/loss';
import { resolveCapture } from '../../../model/capture';
import { createProject } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { anglesOf } from '../camera';
import { UNFRAMED } from '../framing';
import { another, chooseFlash, chooseFraming, choosePerson, chooseQuality, chooseShadow, chooseShape, chooseSoftness, chooseStrength, choosePose, giveUp, leavePhoto, openPhoto, putAway, takePhoto, usePhoto } from '../job';
import { RESTARTED } from '../take';

const shots = h.shots as Shot[], get = usePhoto.getState, last = (): Shot => shots[shots.length - 1];
const tick = async (): Promise<void> => { for (let k = 0; k < 6; k++) await new Promise((r) => setTimeout(r, 0)); };
const abort = (): Error => new DOMException('Given up', 'AbortError');
/** Lets everything that is asked for be finished, as a tracer that hears about giving up would. */
const finish = async (): Promise<void> => {
  for (let n = 0; n !== shots.length; await tick()) {
    n = shots.length;
    last().end(last().signal?.aborted ? abort() : undefined);
  }
};
const folding = (): Project => {
  const p = createProject(), face = { color: '#ffffff', imageAssetId: null };
  return { ...p, opening: { v: 1, fold: 'left', open: 'front', parked: { back: { face, layers: [] }, 'inside-left': { face, layers: [] }, 'inside-right': { face, layers: [] } } } } as unknown as Project;
};

beforeEach(() => {
  shots.length = 0;
  h.opened = 0;
});
afterEach(async () => {
  giveUp();
  shots.forEach((s) => s.end(abort()));
  await tick();
  putAway();
  leavePhoto();
  usePhoto.setState({ phase: 'closed', previews: {}, picture: null, note: null });
});

describe('the photo window', () => {
  it('a small picture that is done just after the card was stood otherwise is not shown for it', async () => {
    await openPhoto(folding());
    await tick();
    const old = last(), was = get().shot!.pose;
    expect(old.pose).toBe(was);
    choosePose(was === 'open' ? 'standing' : 'open');
    old.end(); // (it was finished in the same moment, and does not hear that it is not wanted)
    await tick();
    expect(Object.values(get().previews)).toEqual([]);
    await finish();
    expect(Object.keys(get().previews)).toHaveLength(anglesOf(get().shot).length);
    for (const px of Object.values(get().previews)) expect((px as unknown as { of: string }).of).toBe(get().shot!.pose);
  });

  it('goes on with the small pictures after a photo was cancelled', async () => {
    await openPhoto(createProject());
    await tick();
    const taking = takePhoto(); // (before the first small picture is there)
    last().end(abort());
    await tick();
    expect(get().phase).toBe('taking');
    giveUp();
    last().end(abort());
    await taking;
    expect(get().phase).toBe('ready');
    await tick();
    await finish();
    expect(Object.keys(get().previews)).toHaveLength(anglesOf(null).length);
  });

  it('lays the card out anew when the graphics card was restarted under it', async () => {
    const p = createProject();
    await openPhoto(p);
    await tick();
    // (once more by itself first; the second time it says so: restart.test.ts)
    last().end(new Error(RESTARTED));
    await tick();
    last().end(new Error(RESTARTED));
    await tick();
    expect(get().phase).toBe('failed');
    expect(get().note).toBe(LOST_TEXT.photo);
    h.gone = true;
    another(p);
    await tick();
    expect(h.opened).toBe(3);
    expect(get().phase).toBe('ready');
  });

  it('never shows what the browser says about it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await openPhoto(createProject());
    await tick();
    last().end(new TypeError("Failed to execute 'mapAsync' on 'GPUBuffer'"));
    await tick();
    expect(get().phase).toBe('failed');
    expect(get().note).not.toMatch(/GPU|execute/);
  });
});

describe('what the photo window remembers', () => {
  const opened = async (kept: string | null): Promise<Record<string, string>> => {
    const store: Record<string, string> = kept === null ? {} : { 'gluesday:photo': kept };
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v), removeItem: (k: string) => void delete store[k] });
    usePhoto.setState({ phase: 'closed' });
    await openPhoto(createProject());
    await tick();
    return store;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('from before there was framing or anybody to take it: as it was then', async () => {
    await opened(JSON.stringify({ angle: 'above', quality: 'quick', things: true, wall: false }));
    expect(get()).toMatchObject({ angle: 'above', things: true, framing: UNFRAMED, person: 'none', shape: 'auto', shadow: 0.5 });
  });

  it('the flash, off at first; a card whose camera look has one begins with it on, and what is chosen there is for there', async () => {
    const look = (on: boolean) => { const p = createProject(); p.finish = { ...p.finish, capture: { ...resolveCapture(p.finish), mode: 'phone', phone: { ...resolveCapture(p.finish).phone, flash: on } } }; return p; };
    const begin = async (store: string | null, p = createProject()): Promise<() => { flash?: boolean }> => {
      const kept: Record<string, string> = store ? { 'gluesday:photo': store } : {};
      vi.stubGlobal('localStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v), removeItem: () => undefined });
      usePhoto.setState({ phase: 'closed', person: 'none' });
      await openPhoto(p);
      await tick();
      return () => JSON.parse(kept['gluesday:photo'] ?? '{}') as { flash?: boolean };
    };
    await begin(null);
    expect(get().flash).toBe(false);
    choosePerson('phone');
    const now = await begin(null);
    choosePerson('phone');
    chooseFlash(true);
    // (the hand stays chosen: with the flash off again it is there as before)
    expect(get()).toMatchObject({ flash: true, person: 'phone' });
    expect(now()).toMatchObject({ flash: true, person: 'phone' });
    await begin(JSON.stringify({ flash: true }));
    expect(get().flash).toBe(true);
    expect(last().flash).toBe(true);
    for (const kept of ['{"flash":"yes"}', '{"angle":"above"}']) { await begin(kept); expect(get().flash).toBe(false); }
    const there = await begin(null, look(true));
    expect(get().flash).toBe(true);
    chooseQuality('quick');
    expect(there().flash).toBe(false);
    chooseFlash(false);
    expect(get().flash).toBe(false);
    await begin(null, look(false));
    expect(get().flash).toBe(false);
  });

  it('keeps the framing, the shape, who takes it and their shadow, and reads nonsense as nothing', async () => {
    const store = await opened(null);
    chooseFraming({ ...UNFRAMED, turn: 20 });
    chooseShape('square');
    choosePerson('phone');
    chooseShadow(0.8);
    chooseSoftness(0.9);
    chooseStrength(0.2);
    const kept = store['gluesday:photo'];
    usePhoto.setState({ framing: UNFRAMED, shape: 'auto', person: 'none', shadow: 0.5, softness: 0.5, strength: 0.5 });
    await opened(kept);
    expect(get()).toMatchObject({ framing: { ...UNFRAMED, turn: 20 }, shape: 'square', person: 'phone', shadow: 0.8, softness: 0.9, strength: 0.2 });
    // (chosen while there were two hands and a whole person: the one hand there is now)
    for (const person of ['hands', 'whole']) {
      await opened(JSON.stringify({ person }));
      expect(get().person).toBe('phone');
    }
    await opened(JSON.stringify({ framing: 7, shape: 'round', person: 'a dog', shadow: 'x', softness: null, strength: [] }));
    expect(get()).toMatchObject({ framing: UNFRAMED, shape: 'auto', person: 'none', shadow: 0.5, softness: 0.5, strength: 0.5 });
  });
});
