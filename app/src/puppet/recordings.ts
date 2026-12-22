/**
 * The real barks and meows that come with the program, what their licences ask to be said, and how they are read. Every
 * one is public domain (CC0), checked on its own page; never add share-alike, non-commercial or "free for personal use".
 * The cut pieces lie in app/public/sounds/ (16-bit mono WAV at 32 kHz, nothing but the sound in them; see SOURCES.md
 * there) and are fetched only when a pet sings. `hz` is the note measured on the piece as it is stored.
 */
import { SR } from '../sound/dsp';
import { wavSamples } from './clips';

export interface RecordedClip {
  file: string;
  /** The note it is on, Hz. */
  hz: number;
  /** For which size of pet: a small one has the high voices, a big one the low. "In between" has all. */
  for: readonly ('small' | 'big')[];
}

export interface Recording {
  id: string;
  animal: 'dog' | 'cat';
  title: string;
  author: string;
  /** e.g. "CC0 1.0". */
  licence: string;
  licenceUrl: string;
  /** The page of the recording. */
  page: string;
  /** Where it was found. */
  source: string;
  clips: readonly RecordedClip[];
}

export const CLIP_RATE = 32000;

const cc0 = { licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' } as const;
const bsb = (page: string) => ({ ...cc0, author: 'Joseph SARDIN', source: 'BigSoundBank.com', page: `https://bigsoundbank.com/${page}.html` });

export const RECORDINGS: readonly Recording[] = [
  { id: 'spitz', animal: 'dog', title: 'Barking of a Spitz', ...bsb('barking-of-a-spitz-s0682'), clips: [{ file: 'dog-spitz-a.wav', hz: 1450, for: ['small'] }, { file: 'dog-spitz-b.wav', hz: 1350, for: ['small'] }] },
  { id: 'sled', animal: 'dog', title: 'Barking dog #3', ...bsb('barking-dog-3-s2955'), clips: [{ file: 'dog-sled.wav', hz: 450, for: ['big'] }] },
  { id: 'old', animal: 'dog', title: 'Old dog barking #1', ...bsb('old-dog-barking-1-s2352'), clips: [{ file: 'dog-old-a.wav', hz: 725, for: ['small'] }, { file: 'dog-old-b.wav', hz: 654, for: ['small'] }, { file: 'dog-old-c.wav', hz: 599, for: ['big'] }, { file: 'dog-old-d.wav', hz: 537, for: ['big'] }] },
  { id: 'meow7', animal: 'cat', title: 'Meow cat #7', ...bsb('meow-cat-7-s1895'), clips: [{ file: 'cat-7-a.wav', hz: 500, for: ['small', 'big'] }, { file: 'cat-7-b.wav', hz: 733, for: ['small'] }] },
  { id: 'meow11', animal: 'cat', title: 'Meow cat #11', ...bsb('meow-cat-11-s1899'), clips: [{ file: 'cat-11.wav', hz: 510, for: ['small'] }] },
  {
    id: 'siamese',
    animal: 'cat',
    title: 'Meow of a Siamese cat',
    ...cc0,
    author: 'freemaster2',
    source: 'Wikimedia Commons',
    page: 'https://commons.wikimedia.org/wiki/File:Meow_of_a_Siamese_cat_-_freemaster2.wav',
    clips: [{ file: 'cat-siamese.wav', hz: 246, for: ['big'] }],
  },
];

/** The same sound at another number of samples a second (windowed sinc, so that nothing false is added). */
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x.slice();
  const out = new Float32Array(Math.floor((x.length * to) / from));
  const cut = Math.min(1, to / from) * 0.95, half = Math.ceil(16 / cut);
  for (let i = 0; i < out.length; i++) {
    const p = (i * from) / to;
    let sum = 0, weight = 0;
    for (let j = Math.ceil(p - half); j <= p + half; j++) {
      const d = p - j, s = Math.PI * cut * d;
      const w = (s ? Math.sin(s) / s : 1) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1)));
      sum += (x[j] ?? 0) * w;
      weight += w;
    }
    out[i] = sum / weight;
  }
  return out;
}

/** A stored piece -> samples at the film's rate. Throws when it is not what was stored. */
export function recordingSamples(bytes: ArrayBuffer): Float32Array {
  const x = wavSamples(bytes);
  const rate = x.length ? new DataView(bytes).getUint32(24, true) : 0;
  if (rate !== CLIP_RATE) throw new Error('not a recording of this program');
  return resample(x, rate, SR);
}

export type PetSize = 'small' | 'middle' | 'big';

/** The pieces that sing for this animal and size. */
export function clipsFor(animal: 'dog' | 'cat', size: PetSize): RecordedClip[] {
  return RECORDINGS.filter((r) => r.animal === animal)
    .flatMap((r) => r.clips)
    .filter((c) => size === 'middle' || c.for.includes(size));
}

/** The note the middle of a song is kept near, Hz. */
export const CENTRE: Record<'dog' | 'cat', Record<PetSize, number>> = { dog: { small: 850, middle: 620, big: 470 }, cat: { small: 650, middle: 460, big: 300 } };

/** Fetches and reads them. Any failure throws: the caller then lets the computer sing. */
export async function loadRecorded(animal: 'dog' | 'cat', size: PetSize, get: (url: string) => Promise<Response> = (u) => fetch(u)): Promise<{ x: Float32Array; hz: number }[]> {
  const list = clipsFor(animal, size);
  if (!list.length) throw new Error('no recordings');
  return Promise.all(
    list.map(async (c) => {
      const res = await get(`/sounds/${c.file}`);
      if (!res.ok) throw new Error(`${c.file}: ${res.status}`);
      return { x: recordingSamples(await res.arrayBuffer()), hz: c.hz };
    }),
  );
}
