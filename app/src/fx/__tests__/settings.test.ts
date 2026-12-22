/** DOC-153, 155, 161, 163, 178: the two switches, the window listeners' turn counter and the desk's events. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { motionMenuItems } from '../../ui/menus/motionItems';
import { emitRemoved, onRemoved, type RemovedEvent } from '../events';
import { asCut, isCut } from '../intent';
import { TurnCounter } from '../moodWatch';
import { noticeShown, onNotice } from '../notices';
import { ANIMATE_KEY, LIVELY_KEY, setMotionSetting, useMotionSettings } from '../settings';

afterEach(() => {
  useMotionSettings.setState({ lively: true, animate: true });
  vi.unstubAllGlobals();
});

describe('Paper motion', () => {
  it('DOC-161, 163: both are on by default, are kept in the browser and are switched from the View menu', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect(useMotionSettings.getInitialState()).toEqual({ lively: true, animate: true });
    const items = motionMenuItems(useMotionSettings.getState());
    expect(items.map((i) => [i.label, i.checked])).toEqual([['Paper motion', undefined], ['Animate removing pieces', true], ['Lively paper', true]]);
    items[1].action?.();
    items[2].action?.();
    expect(useMotionSettings.getState()).toEqual({ lively: false, animate: false });
    expect([kept.get(ANIMATE_KEY), kept.get(LIVELY_KEY)]).toEqual(['0', '0']);
  });

  it('a browser that refuses to store still switches', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    setMotionSetting('animate', false);
    expect(useMotionSettings.getState().animate).toBe(false);
  });
});

describe('signals', () => {
  it('DOC-153: a pointer shaken back and forth counts, a steady or slow one does not', () => {
    const shake = (stepMs: number): boolean => {
      const c = new TurnCounter();
      let hit = false;
      for (let i = 0; i < 12; i++) hit = c.move(i * stepMs, i % 2 ? 200 : 20, 50) || hit;
      return hit;
    };
    expect(shake(60)).toBe(true);
    expect(shake(600)).toBe(false);
    const c = new TurnCounter();
    expect(Array.from({ length: 40 }, (_, i) => c.move(i * 16, i * 50, 10)).some(Boolean)).toBe(false);
  });

  it('a note tells only that it came up', () => {
    const heard = vi.fn();
    onNotice(heard);
    noticeShown();
    onNotice(null);
    noticeShown();
    expect(heard.mock.calls).toEqual([[]]);
  });

  it('DOC-181: the Cut note holds only while the cut runs, even when it throws', () => {
    expect(asCut(isCut)).toBe(true);
    expect(() => asCut(() => { throw new Error('x'); })).toThrow();
    expect(isCut()).toBe(false);
  });

  it('DOC-178: every listener hears an event, also after one that fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const got: RemovedEvent[] = [];
    const off = [onRemoved(() => { throw new Error('x'); }), onRemoved((e) => void got.push(e))];
    emitRemoved({ type: 'back', stepId: 's', layerIds: ['a'] });
    off.forEach((f) => f());
    emitRemoved({ type: 'back', stepId: 't', layerIds: [] });
    expect(got).toEqual([{ type: 'back', stepId: 's', layerIds: ['a'] }]);
    warn.mockRestore();
  });
});
