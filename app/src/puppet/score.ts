/** The songs the pet can sing and the timing of the film, in pictures of a 12 a second film. Pure. */
import { FPS } from '../film/plan';

export interface Note {
  /** Semitones above the tune's C. */
  semi: number;
  start: number;
  frames: number;
}

export const TUNES = {
  jingle: { title: 'Jingle Bells', words: 'JINGLE BELLS', notes: [[4, 5], [4, 5], [4, 10], [4, 5], [4, 5], [4, 10], [4, 5], [7, 5], [0, 7], [2, 3], [4, 18]] },
  birthday: { title: 'Happy Birthday', words: 'HAPPY BIRTHDAY', notes: [[7, 4], [7, 4], [9, 7], [7, 7], [12, 7], [11, 13], [7, 4], [7, 4], [9, 7], [7, 7], [14, 7], [12, 16]] },
  wish: { title: 'We Wish You a Merry Christmas', words: 'MERRY CHRISTMAS', notes: [[2, 6], [7, 7], [7, 4], [9, 4], [7, 4], [6, 4], [4, 7], [4, 14]] },
} as const;
export type TuneId = keyof typeof TUNES;

export interface Timing {
  /** The scissors close at these pictures; the cut is complete at cutDone. */
  snips: number[];
  cutDone: number;
  pinIn: number;
  glance: number;
  sing: number;
  notes: Note[];
  songEnd: number;
  /** When the pin gives; Infinity when the jaw stays on. */
  snap: number;
  jawLands: number;
  pinLands: number;
  lookDown: number;
  end: number;
}

export function timing(tune: TuneId, falls: boolean): Timing {
  const sing = 44;
  let at = sing;
  const notes = TUNES[tune].notes.map(([semi, frames]): Note => {
    const note = { semi, frames, start: at };
    at += frames;
    return note;
  });
  const songEnd = at;
  // the jaw goes towards the end of the last, long note
  const snap = falls ? songEnd - 6 : Infinity;
  return { snips: [8, 12, 16, 20], cutDone: 24, pinIn: 30, glance: 37, sing, notes, songEnd, snap, jawLands: snap + 5, pinLands: snap + 7, lookDown: snap + 20, end: falls ? snap + 44 : songEnd + 24 };
}

export const seconds = (frames: number): number => frames / FPS;

/** How far the mouth is open at picture f: 0 closed, 1 wide. It opens on the first picture of each note. */
export function mouthOpen(t: Timing, f: number): number {
  for (const n of t.notes) {
    const i = f - n.start;
    if (i < 0 || i >= n.frames) continue;
    if (n.frames >= 13) return [1, 0.92, 1, 0.95][i % 4];
    const shut = n.frames <= 4 ? 1 : 2;
    if (i >= n.frames - shut) return 0;
    return [1, 0.85, 0.72, 0.6, 0.55, 0.55, 0.5, 0.5][Math.min(i, 7)];
  }
  return 0;
}
