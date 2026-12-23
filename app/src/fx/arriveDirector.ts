/** Watches the store and the pointer, and tells the Arrivals canvas what a hand just did. It never edits anything. */
import type { StoreApi } from 'zustand';
import { resolveLook } from '../model/look';
import type { Project } from '../model/types';
import { effectiveDefault } from '../state/pieceDefaults';
import { storedMode } from '../state/mode';
import type { AppState } from '../state/store';
import { isFromTheHand } from '../hands/settings';
import { arrivals } from './arriveMotion';
import { cardChange } from './change';
import type { Arrivals } from './overlay/arrivals';
import { useMotionSettings } from './settings';

/** Pieces that were on the card already and are held by thread from this edit on. */
function newlySewn(prev: Project, next: Project): string[] {
  if (prev.layers === next.layers) return [];
  const before = new Map(prev.layers.map((l) => [l.id, l] as const));
  return next.layers
    .filter((l) => {
      const was = before.get(l.id);
      return !!was && was !== l && l.kind !== 'craft' && l.look.glue?.type === 'stitched' && resolveLook(prev, was).glue.type !== 'stitched';
    })
    .map((l) => l.id);
}

export function installArrivals(store: Pick<StoreApi<AppState>, 'subscribe'>, stage: Pick<Arrivals, 'arrive' | 'grab' | 'release' | 'finish' | 'sew' | 'skipSewing'>, reducedMotion: () => boolean, win: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  let down = false;
  let carrying = false;
  const press = (): void => {
    down = true;
    stage.skipSewing();
  };
  const lift = (): void => {
    down = carrying = false;
    stage.release();
  };
  win.addEventListener('pointerdown', press, true);
  win.addEventListener('pointerup', lift, true);
  win.addEventListener('pointercancel', lift, true);
  const off = store.subscribe((next, prev) => {
    try {
      if (next.project === prev.project) return;
      if (reducedMotion() || !useMotionSettings.getState().animate) return stage.finish();
      const label = next.past[next.past.length - 1]?.label;
      // a drag is one step with many positions
      if (down && label === 'Move' && next.project.layers.length === prev.project.layers.length) {
        if (carrying) return;
        const was = new Map(prev.project.layers.map((l) => [l.id, l.transform] as const));
        const moved = next.project.layers.filter((l) => was.get(l.id) && was.get(l.id) !== l.transform);
        if (!moved.length) return;
        carrying = true;
        const stuck = (storedMode(next.project) ?? 'stuck') !== 'dry-fit';
        return stage.grab(next.project, moved.map((l) => l.id), stuck);
      }
      const sewn = newlySewn(prev.project, next.project);
      if (sewn.length && label !== 'Undo') return stage.sew(next.project, sewn, effectiveDefault(next.project, 'skill'));
      const ids = arrivals(cardChange(prev, next), label);
      if (ids.length && isFromTheHand()) stage.arrive(next.project, ids, effectiveDefault(next.project, 'skill'), true);
      else if (ids.length) stage.arrive(next.project, ids, effectiveDefault(next.project, 'skill'));
      else stage.finish(); // (any other edit: what was still coming down is down)
    } catch (e) {
      console.warn('placing animation skipped', e); // decoration only: the edit is done
    }
  });
  return () => {
    off();
    win.removeEventListener('pointerdown', press, true);
    win.removeEventListener('pointerup', lift, true);
    win.removeEventListener('pointercancel', lift, true);
  };
}
