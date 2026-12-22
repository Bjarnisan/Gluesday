/** EXPERIMENT (sound of paper): the sounds one can try, and the three skills they are tried at. */
import type { SoundKind, SoundParams } from './synth';

export const LEVELS = [
  { name: 'Daycare', skill: 0 },
  { name: 'Weekend crafter', skill: 0.5 },
  { name: 'Master paper artist', skill: 0.75 },
] as const;

export const SOUNDS: { name: string; kind: SoundKind; params: (skill: number) => SoundParams }[] = [
  { name: 'Scissor snip', kind: 'snip', params: (skill) => ({ seed: 11, skill, mm: 18, thick: 0.12 }) },
  { name: 'Snip, thick card', kind: 'snip', params: (skill) => ({ seed: 12, skill, mm: 18, thick: 0.35 }) },
  { name: 'Tearing', kind: 'tear', params: (skill) => ({ seed: 13, skill, mm: 60, dur: 0.9 }) },
  { name: 'Peeling off', kind: 'peel', params: (skill) => ({ seed: 14, skill, dur: 0.6 }) },
  { name: 'Glue squeeze', kind: 'squeeze', params: (skill) => ({ seed: 15, skill, dur: 0.9 }) },
  { name: 'Press down (wet)', kind: 'press', params: (skill) => ({ seed: 16, skill, wet: true }) },
  { name: 'Glitter', kind: 'glitter', params: (skill) => ({ seed: 17, skill, dur: 1 }) },
  { name: 'Button', kind: 'button', params: (skill) => ({ seed: 18, skill }) },
  { name: 'Tape off the roll', kind: 'tapePull', params: (skill) => ({ seed: 19, skill, dur: 0.5 }) },
  { name: 'Tape torn off', kind: 'tapeRip', params: (skill) => ({ seed: 20, skill }) },
  { name: 'Pencil', kind: 'pencil', params: (skill) => ({ seed: 21, skill, dur: 1.1 }) },
  { name: 'Crayon', kind: 'crayon', params: (skill) => ({ seed: 22, skill, dur: 1.1 }) },
  { name: 'Paper put down', kind: 'paper', params: (skill) => ({ seed: 23, skill, thick: 0.2, dur: 0.22 }) },
  { name: 'Tap on a piece', kind: 'tap', params: (skill) => ({ seed: 24, skill, hz: 660 }) },
  { name: 'Giggle', kind: 'giggle', params: (skill) => ({ seed: 25, skill }) },
];
