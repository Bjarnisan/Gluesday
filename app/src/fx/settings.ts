/**
 * View > Paper motion: two app preferences (DOC-161, 163), kept in this browser and never in a card. Both are on by default.
 */
import { create } from 'zustand';

export const LIVELY_KEY = 'gluesday.livelyPaper';
export const ANIMATE_KEY = 'gluesday.animateRemoving';

export interface MotionSettings {
  /** Pieces leave a little differently when you work fast. Off: how you work changes nothing at all. */
  lively: boolean;
  /** Off: a removed piece fades out. How it was removed is still worked out, so the card does not depend on this. */
  animate: boolean;
}

const read = (key: string): boolean => {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(key) !== '0';
  } catch {
    return true;
  }
};

export const useMotionSettings = create<MotionSettings>(() => ({ lively: read(LIVELY_KEY), animate: read(ANIMATE_KEY) }));

export function setMotionSetting(which: keyof MotionSettings, on: boolean): void {
  useMotionSettings.setState({ [which]: on });
  try {
    localStorage.setItem(which === 'lively' ? LIVELY_KEY : ANIMATE_KEY, on ? '1' : '0');
  } catch {
    /* kept for this session */
  }
}

export const MOTION_TEXT = {
  heading: 'Paper motion',
  animate: 'Animate removing pieces',
  animateHint: 'Pieces are lifted, torn or crumpled as they leave. Off: they fade out',
  lively: 'Lively paper',
  livelyHint: 'Paper moves with your rhythm: quick work makes for livelier paper. Nothing about it is saved',
} as const;
