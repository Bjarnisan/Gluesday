import { describe, expect, it, vi } from 'vitest';
import { SR } from '../../sound/dsp';
import { BEND_DOWN, BEND_UP, cents, contour, medianPitch } from '../pitch';
import { CENTRE, clipsFor, loadRecorded, RECORDINGS, recordingSamples, type PetSize } from '../recordings';
import { timing, TUNES, type TuneId } from '../score';
import { measure, sing, soundTrack, sounding, type Singer } from '../sound';

// Every song is sung with the same few barks: how high each is, and how it sounds moved to a note, is worked out once.
vi.mock('../pitch', async (orig) => {
  const real = await orig<typeof import('../pitch')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
  return { ...real, contour: keptAnswers(real.contour), retune: keptAnswers(real.retune) };
});

// node:fs without @types/node (the app tsconfig is browser-only)
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as { existsSync(p: string): boolean; readdirSync(p: string): string[]; readFileSync(p: string): Uint8Array };
const { existsSync, readdirSync, readFileSync } = fs;
const bytesOf = (file: string): ArrayBuffer => new Uint8Array(readFileSync(`public/sounds/${file}`)).buffer;
const fromDisk = async (url: string): Promise<Response> => new Response(bytesOf(url.replace('/sounds/', '')));
const SIZES: PetSize[] = ['small', 'middle', 'big'];
/** How far apart two notes are, an octave more or less not counted (a meow is often heard an octave up). */
const off = (got: number, want: number): number => {
  const c = cents(got, want);
  return c - 1200 * Math.round(c / 1200);
};

describe('the recordings that come with the program', () => {
  const clips = RECORDINGS.flatMap((r) => r.clips);
  it('are all there, all listed, small, and hold nothing but sound', () => {
    expect(readdirSync('public/sounds').filter((f) => f.endsWith('.wav') && !f.startsWith('scissors-')).sort()).toEqual(clips.map((c) => c.file).sort());
    expect(existsSync('public/sounds/SOURCES.md')).toBe(true);
    let total = 0;
    for (const c of clips) {
      const b = bytesOf(c.file);
      total += b.byteLength;
      // a 44 byte header and then only samples: no names, places or dates
      expect(new DataView(b).getUint32(40, true) + 44).toBe(b.byteLength);
    }
    expect(total).toBeLessThan(300_000);
    for (const r of RECORDINGS) expect([r.licence, r.clips.length > 0]).toEqual(['CC0 1.0', true]);
  });
  it('are all as loud as each other, never at full scale, quiet at both ends, and on the note written down', () => {
    for (const c of clips) {
      const x = recordingSamples(bytesOf(c.file));
      let peak = 0;
      for (const v of x) peak = Math.max(peak, Math.abs(v));
      let e = 0, n = 0;
      for (const v of x) if (Math.abs(v) > peak * 0.1) (e += v * v), n++;
      const rms = 10 * Math.log10(e / n);
      const got = medianPitch(contour(x));
      console.log(c.file, (x.length / SR).toFixed(2), 's rms', rms.toFixed(1), 'peak', (20 * Math.log10(peak)).toFixed(1), 'hz', got.hz.toFixed(0), 'listed', c.hz);
      expect(Math.abs(rms + 14), c.file).toBeLessThan(1.5);
      expect(peak, c.file).toBeLessThan(0.95);
      expect(Math.max(Math.abs(x[0]), Math.abs(x[x.length - 1])), c.file).toBeLessThan(0.02);
      expect(Math.abs(off(got.hz, c.hz)), c.file).toBeLessThan(450);
    }
  });
  it('a small pet has higher voices than a big one', () => {
    for (const animal of ['dog', 'cat'] as const) {
      const mean = (size: PetSize): number => clipsFor(animal, size).reduce((n, c) => n + c.hz, 0) / clipsFor(animal, size).length;
      expect(mean('small')).toBeGreaterThan(mean('middle'));
      expect(mean('middle')).toBeGreaterThan(mean('big'));
      expect(CENTRE[animal].small).toBeGreaterThan(CENTRE[animal].big);
    }
  });
  it('cannot be read: that is an error the caller can catch', async () => {
    await expect(loadRecorded('dog', 'big', async () => new Response('', { status: 404 }))).rejects.toThrow();
    await expect(loadRecorded('cat', 'big', async () => new Response(new Uint8Array(60)))).rejects.toThrow();
  });
  it('sings every song: near the note, never bent too far, nothing clipped and no click', async () => {
    for (const animal of ['dog', 'cat'] as const) {
      for (const size of SIZES) {
        const barks = await loadRecorded(animal, size, fromDisk);
        for (const tune of Object.keys(TUNES) as TuneId[]) {
          const who: Singer = { kind: 'barks', barks, centre: CENTRE[animal][size] };
          const t = timing(tune, true);
          const made = soundTrack(t, who);
          const r = measure(t, made);
          const moved = made.notes.map((n) => cents(n.hz, barks[n.bark].hz));
          const miss = r.notes.map((n) => Math.round(off(n.got, n.want)));
          console.log(animal, size, tune, 'cents', miss.join(' '), '| bent', Math.round(Math.min(...moved)), 'to', Math.round(Math.max(...moved)), '| peak', r.peakDb.toFixed(1), 'clipped', r.clipped, 'edge', r.edgeStep.toFixed(3), '| voices', new Set(made.notes.map((n) => n.bark)).size);
          const label = `${animal} ${size} ${tune}`;
          expect(Math.max(...moved), label).toBeLessThanOrEqual(BEND_UP);
          expect(Math.min(...moved), label).toBeGreaterThanOrEqual(-BEND_DOWN);
          const near = miss.map(Math.abs).sort((a, b) => a - b);
          expect(near[near.length >> 1], label).toBeLessThan(70);
          expect(near.filter((c) => c < 200).length, label).toBeGreaterThanOrEqual(near.length - 2);
          expect(r.clipped, label).toBe(0);
          expect(r.peakDb, label).toBeLessThan(-2);
          expect(r.edgeStep, label).toBeLessThan(0.05);
          // the mouth has something to open to on every note
          for (const n of t.notes) if (n.start < t.snap) expect(sounding(made.notes, n.start) || sounding(made.notes, n.start + 1), label).toBe(true);
          expect(sounding(made.notes, t.sing - 3)).toBe(false);
        }
      }
    }
  }, 300_000);
  it('the person’s own barks and the computer are sung as before', () => {
    const t = timing('jingle', false);
    expect(sing(t, { kind: 'computer', animal: 'dog', scale: 1.35 })[0].hz).toBeCloseTo(sing(t, { kind: 'computer', animal: 'dog' })[0].hz * 1.35, 3);
  });
});
