/** EXPERIMENT (time machine): life stories. Times are years, distances are parts of the card width / height. */
import type { Card } from './card';

export type StoryId = 'fridge' | 'shoebox' | 'wallet' | 'coffee';
export type LayerKey = keyof Card['id'];

export interface Event {
  at: number;
  layer: LayerKey;
  /** fall: gone from the card. slip: moves and stays. */
  kind: 'fall' | 'slip';
  dx?: number;
  dy?: number;
  rot?: number;
}

export interface Story {
  id: StoryId;
  title: string;
  /** Light-years of fading per year. */
  light: number;
  yellow: number;
  dust: number;
  foxing: number;
  wear: number;
  oil: number;
  folds: boolean;
  /** Year the coffee cup was put down (0 = never). */
  coffeeAt: number;
  events: Event[];
  captions: [number, string][];
}

export const STORIES: Record<StoryId, Story> = {
  fridge: {
    id: 'fridge', title: 'on the fridge, by the window', light: 1, yellow: 1, dust: 1, foxing: 25, wear: 0, oil: 0, folds: false, coffeeAt: 0,
    events: [
      { at: 9, layer: 'bauble2', kind: 'fall' },
      { at: 14, layer: 'bauble', kind: 'slip', dx: -0.012, dy: 0.05, rot: 0.3 },
      { at: 19, layer: 'tape2', kind: 'fall' },
      { at: 19.3, layer: 'photo', kind: 'slip', dx: -0.022, dy: 0.04, rot: -0.17 },
      { at: 29, layer: 'news', kind: 'fall' },
      { at: 37, layer: 'tree', kind: 'slip', dx: 0.004, dy: 0.035, rot: 0.07 },
    ],
    captions: [[0, 'just made'], [2, 'up on the fridge'], [9, 'the blue bauble drops off'], [14, 'the glue stick gives up'], [19, 'one strip of tape lets go'], [29, 'the newspaper bit is gone'], [44, 'nobody takes it down']],
  },
  shoebox: {
    id: 'shoebox', title: 'in a shoebox', light: 0.015, yellow: 1.5, dust: 0.25, foxing: 130, wear: 0.1, oil: 0, folds: false, coffeeAt: 0,
    events: [
      { at: 22, layer: 'tape1', kind: 'fall' },
      { at: 26, layer: 'tape2', kind: 'fall' },
      { at: 27, layer: 'photo', kind: 'slip', dx: 0.012, dy: 0.018, rot: 0.05 },
      { at: 33, layer: 'news', kind: 'slip', dx: -0.02, dy: 0.04, rot: -0.09 },
    ],
    captions: [[0, 'just made'], [2, 'put away safe'], [22, 'the tape dries out'], [44, 'found in the attic']],
  },
  wallet: {
    id: 'wallet', title: 'carried in a wallet', light: 0.06, yellow: 1, dust: 0, foxing: 20, wear: 1, oil: 1, folds: true, coffeeAt: 0,
    events: [
      { at: 3, layer: 'bauble2', kind: 'fall' },
      { at: 7, layer: 'tape2', kind: 'fall' },
      { at: 12, layer: 'bauble', kind: 'fall' },
      { at: 20, layer: 'tape1', kind: 'fall' },
    ],
    captions: [[0, 'just made'], [1, 'folded to fit'], [30, 'opened a thousand times']],
  },
  coffee: {
    id: 'coffee', title: 'the kitchen table', light: 0.22, yellow: 1.1, dust: 0.4, foxing: 30, wear: 0.15, oil: 0.2, folds: false, coffeeAt: 3,
    events: [{ at: 24, layer: 'bauble', kind: 'slip', dx: 0.02, dy: 0.03, rot: 0.2 }],
    captions: [[0, 'just made'], [3, 'somebody’s coffee']],
  },
};
