/** EXPERIMENT (puppet): the song and the timing of the gag, in frames of a 12 fps film. Pure. */
export const FPS = 12;

export interface Note {
  /** Note name for reports. */
  name: 'C' | 'D' | 'E' | 'G';
  start: number;
  frames: number;
}

/** "Jingle Bells" (J. L. Pierpont, 1857, public domain), first line of the chorus: 11 notes, one per letter. */
const SONG: readonly (readonly [Note['name'], number])[] = [
  ['E', 5], ['E', 5], ['E', 10],
  ['E', 5], ['E', 5], ['E', 10],
  ['E', 5], ['G', 5], ['C', 7], ['D', 3], ['E', 18],
];

export const T = {
  /** Scissor snips (the cut advances with each). */
  snips: [7, 11, 15, 19],
  cutDone: 23,
  pinIn: 29,
  glance: 38,
  sing: 46,
  /** The head starts to tip back. */
  tip: 114,
  /** The pin gives way: the song stops here. */
  snap: 124,
  jawLands: 129,
  pinLands: 131,
  lookDown: 147,
  end: 168,
} as const;

export const NOTES: readonly Note[] = SONG.reduce<Note[]>((all, [name, frames]) => {
  const last = all[all.length - 1];
  all.push({ name, frames, start: last ? last.start + last.frames : T.sing });
  return all;
}, []);

export const PITCH = {
  dog: { C: 261.63, D: 293.66, E: 329.63, G: 392.0 },
  cat: { C: 523.25, D: 587.33, E: 659.26, G: 783.99 },
} as const;
export type Animal = keyof typeof PITCH;

/** How far the jaw is open at film frame f: 0 closed, 1 wide. Opens on the first frame of each note. */
export function jawOpen(f: number): number {
  for (const n of NOTES) {
    const i = f - n.start;
    if (i < 0 || i >= n.frames) continue;
    if (n.frames >= 18) return [1, 0.92, 1, 0.95][i % 4];
    const shut = n.frames <= 3 ? 1 : 2;
    if (i >= n.frames - shut) return 0;
    return [1, 0.85, 0.72, 0.6, 0.55, 0.55, 0.5, 0.5][Math.min(i, 7)];
  }
  return 0;
}
