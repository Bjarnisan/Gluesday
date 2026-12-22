import { describe, expect, it } from 'vitest';
import { writeMp4 } from '../../film/mp4';
import { writeWebm } from '../../film/webm';
import { peakOf, SR } from '../dsp';
import { eventsFrom, type TimedCue } from '../filmSound';
import { integrated } from '../loudness';
import { CEILING, FILM_LUFS, mix } from '../mix';
import { SNIP_VOICES, synth, type SnipVoice, type SoundKind } from '../synth';

const KINDS: SoundKind[] = ['snip', 'tear', 'peel', 'squeeze', 'press', 'glitter', 'button', 'tapePull', 'tapeRip', 'pencil', 'crayon', 'felt', 'paper'];

describe('sound of paper', () => {
  it('the same seed gives the same samples, another seed others', () => {
    const a = synth('tear', { seed: 3, skill: 0.5, dur: 0.3 }), b = synth('tear', { seed: 3, skill: 0.5, dur: 0.3 });
    expect(a).toEqual(b);
    expect(synth('tear', { seed: 4, skill: 0.5, dur: 0.3 })).not.toEqual(a);
  });

  it('every sound starts and stops without a click and does not clip', () => {
    for (const kind of KINDS)
      for (const skill of [0, 0.5, 1]) {
        const x = synth(kind, { seed: 5, skill, dur: 0.3, wet: true });
        expect(peakOf(x), kind).toBeLessThanOrEqual(0.8 + 1e-6);
        expect(peakOf(x), kind).toBeGreaterThan(0.02);
        expect(Math.abs(x[0]), kind).toBeLessThan(0.001);
        expect(Math.abs(x[x.length - 1]), kind).toBeLessThan(0.001);
      }
  });

  it('there are three snips to choose from and they differ', () => {
    const made = (Object.keys(SNIP_VOICES) as SnipVoice[]).map((voice) => synth('snip', { seed: 5, skill: 0.5, dur: 0.125, voice }));
    expect(made).toHaveLength(3);
    expect(made[0]).not.toEqual(made[1]);
    expect(made[1]).not.toEqual(made[2]);
  });

  it('cues on following pictures are one sound, and each sound starts at its picture', () => {
    const cues: TimedCue[] = [
      { kind: 'snip', x: 100, frame: 6, frames: 2 }, { kind: 'snip', x: 100, frame: 8, frames: 2 },
      { kind: 'tear', key: 'a', x: 1, frame: 20 }, { kind: 'tear', key: 'a', x: 1, frame: 21 }, { kind: 'tear', key: 'a', x: 1, frame: 22 },
    ];
    const e = eventsFrom(cues, { skill: 0.5 });
    expect(e.map((x) => [x.kind, x.t])).toEqual([['snip', 0.5], ['snip', 8 / 12], ['tear', 20 / 12]]);
    expect(e[2].p.dur).toBeCloseTo(0.25);
  });

  it('a film is at the films loudness, under the ceiling, and silent where nothing happens', () => {
    const events = eventsFrom([1, 2, 3, 4, 5, 6].map((i): TimedCue => ({ kind: i % 2 ? 'snip' : 'press', x: 640, frame: i * 12 })), { skill: 0.5 });
    const [L, R] = mix(events, 8);
    expect(Math.max(peakOf(L), peakOf(R))).toBeLessThanOrEqual(CEILING + 1e-6);
    expect(integrated(L, R)).toBeGreaterThan(FILM_LUFS - 3);
    expect(integrated(L, R)).toBeLessThan(FILM_LUFS + 1);
    expect(peakOf(L.subarray(0, 0.99 * SR))).toBe(0);
    expect(peakOf(L.subarray(7.3 * SR))).toBe(0);
  });

  it('the films carry a sound track: mp4a in MP4, Opus in WebM', () => {
    const video = [{ data: new Uint8Array([1, 2, 3]), frame: 0, key: true }];
    const audio = { frames: [new Uint8Array(4), new Uint8Array(5)], config: new Uint8Array([17, 144]), sampleRate: 48000, channels: 2, samples: 1600, delay: 2112, bitrate: 160000 };
    const text = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');
    const mp4 = text(writeMp4(video, { width: 16, height: 16, fps: 30, avcC: new Uint8Array(8), audio }));
    for (const box of ['mp4a', 'esds', 'smhd', 'elst']) expect(mp4).toContain(box);
    expect(text(writeMp4(video, { width: 16, height: 16, fps: 30, avcC: new Uint8Array(8), audio: { ...audio, delay: 0 } }))).not.toContain('elst');
    expect(text(writeMp4(video, { width: 16, height: 16, fps: 30, avcC: new Uint8Array(8) }))).not.toContain('mp4a');
    const head = new Uint8Array(19);
    const webm = text(writeWebm([{ data: new Uint8Array(3), timeMs: 0, key: true }], { width: 16, height: 16, codec: 'V_VP8', durationMs: 33, audio: { chunks: [{ data: new Uint8Array(3), timeMs: 0 }], opusHead: head, sampleRate: 48000, channels: 2 } }));
    expect(webm).toContain('A_OPUS');
  });
});
