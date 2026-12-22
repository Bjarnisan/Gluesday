/** View > App look (SKL-51, SKL-52, SKL-68). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../engine/Engine', () => ({ engine: {} }));

import { useStore } from '../../../state/store';
import { appLookMenuItem } from '../craftMenu';
import { DEFAULT_CRAFT_PREFS, useCraftPrefs } from '../craftPrefs';

const items = () => appLookMenuItem(useCraftPrefs.getState()).submenu!;
const item = (id: string) => items().find((i) => i.id === id)!;

describe('View > App look', () => {
  beforeEach(() => useCraftPrefs.getState().set(DEFAULT_CRAFT_PREFS));

  it("starts on the card's maker and Normal pointers", () => {
    expect(items().filter((i) => i.checked).map((i) => i.label)).toEqual(["The card's maker", 'Normal']);
  });
  it('pins a level, says so, and adds no undo step', () => {
    const past = useStore.getState().past.length;
    item('applook-god').action!();
    expect(useCraftPrefs.getState().source).toEqual({ by: 'fixed', skill: 1 });
    expect(item('applook-god').checked).toBe(true);
    expect(useStore.getState().ui.status).toBe('App look: always God-like');
    item('applook-card').action!();
    expect(useCraftPrefs.getState().source).toEqual({ by: 'card' });
    expect(useStore.getState().ui.status).toBe("App look: follows the card's maker");
    expect(useStore.getState().past.length).toBe(past);
  });
  it('sets the pointer size; greyed out while the pointers are the system ones', () => {
    item('applook-pointer-xlarge').action!();
    expect(useCraftPrefs.getState().pointerSize).toBe('xlarge');
    expect(item('applook-pointer-large').disabled).toBe(false);
    useCraftPrefs.getState().set({ pointer: false });
    expect(item('applook-pointer-large').disabled).toBe(true);
  });
  it('every level is on offer, whatever the card (no gating)', () => {
    expect(items().filter((i) => i.id.startsWith('applook-') && i.radio && !i.id.includes('pointer')).every((i) => !i.disabled)).toBe(true);
  });
});
