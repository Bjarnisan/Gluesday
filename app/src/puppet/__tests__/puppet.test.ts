import { describe, expect, it } from 'vitest';
import { SR } from '../../sound/dsp';
import { bestBarks, clip, findBarks } from '../barks';
import { wavBytes, wavSamples } from '../clips';
import { suggestFace } from '../face';
import { jawShape, turnAbout } from '../jaw';
import { normalizePuppet, defaultSettings } from '../model';
import { cents, contour, medianPitch, retune } from '../pitch';
import { mouthOpen, timing, TUNES, type TuneId } from '../score';
import { measure, soundTrack, voice } from '../sound';

/** A "recording": made-up barks of the given notes in a noisy room. */
function recording(pitches: number[], noise = 0.004): Float32Array {
  const x = new Float32Array(SR * (pitches.length + 1));
  let seed = 7;
  for (let i = 0; i < x.length; i++) {
    seed = (seed * 48271) % 2147483647;
    x[i] = (seed / 2147483647 - 0.5) * 2 * noise;
  }
  pitches.forEach((hz, n) => {
    const bark = voice('dog', hz, 0.3, n + 1);
    for (let i = 0; i < bark.length; i++) x[Math.round((0.5 + n) * SR) + i] += bark[i] * 0.6;
  });
  return x;
}

describe('finding the barks in a recording', () => {
  it('finds each one, where it is, with its note', () => {
    const barks = findBarks(recording([300, 420, 350]));
    expect(barks).toHaveLength(3);
    barks.forEach((b, i) => {
      expect(b.from / SR).toBeGreaterThan(0.4 + i);
      expect(b.from / SR).toBeLessThan(0.6 + i);
      expect((b.to - b.from) / SR).toBeGreaterThan(0.2);
      expect(Math.abs(cents(b.hz, [300, 420, 350][i]))).toBeLessThan(200);
    });
    expect(bestBarks(barks)).toEqual([0, 1, 2]);
  });
  it('finds nothing in silence or in an even noise', () => {
    expect(findBarks(new Float32Array(SR * 2))).toEqual([]);
    expect(findBarks(recording([], 0.05))).toEqual([]);
  });
  it('keeps them as sound and reads them back', () => {
    const x = recording([330]);
    const c = clip(x, findBarks(x)[0]);
    const back = wavSamples(wavBytes(c).slice().buffer as ArrayBuffer);
    expect(back).toHaveLength(c.length);
    expect(Math.abs(back[100] - c[100])).toBeLessThan(0.001);
  });
});

describe('tuning', () => {
  it('moves a bark to the note asked for', () => {
    for (const semis of [-4, -2, 0, 3, 5]) {
      const want = 340 * 2 ** (semis / 12);
      const got = medianPitch(contour(retune(voice('dog', 340, 0.3, 2), want, 0.4))).hz;
      expect(Math.abs(cents(got, want)), `${semis} semitones`).toBeLessThan(60);
    }
  });
  it('every song, own barks and computer voices: notes near, nothing clipped', () => {
    const x = recording([300, 420, 350, 390]);
    const barks = findBarks(x).map((b) => ({ x: clip(x, b), hz: b.hz }));
    for (const tune of Object.keys(TUNES) as TuneId[]) {
      for (const who of [{ kind: 'barks', barks } as const, { kind: 'computer', animal: 'dog' } as const, { kind: 'computer', animal: 'cat' } as const]) {
        const t = timing(tune, true);
        const r = measure(t, soundTrack(t, who));
        const off = r.notes.map((n) => Math.abs(n.cents));
        console.log(tune, who.kind === 'barks' ? 'own' : who.animal, 'cents', r.notes.map((n) => Math.round(n.cents)).join(' '), 'peak', r.peakDb.toFixed(1), 'edge', r.edgeStep.toFixed(3));
        expect(off.filter((c) => c < 70).length).toBeGreaterThanOrEqual(off.length - 1);
        expect(r.clipped).toBe(0);
        expect(r.peakDb).toBeLessThan(-2);
        expect(r.edgeStep).toBeLessThan(0.05);
      }
    }
  }, 120_000);
});

describe('the film’s timing and jaw', () => {
  it('the mouth opens on every note and is shut before singing', () => {
    const t = timing('jingle', false);
    expect(t.notes).toHaveLength(11);
    for (const n of t.notes) expect(mouthOpen(t, n.start)).toBe(1);
    expect(mouthOpen(t, t.sing - 1)).toBe(0);
    expect(t.snap).toBe(Infinity);
    expect(timing('jingle', true).snap).toBeLessThan(timing('jingle', true).songEnd);
  });
  it('the far end of the jaw goes down when it turns on its pin', () => {
    for (const [left, right, chin] of [[[0, 0], [100, 0], [50, 40]], [[0, 0], [100, 30], [30, 70]], [[0, 0], [100, 0], [50, -40]]] as const) {
      const j = jawShape([...left], [...right], [...chin]);
      const to = turnAbout([...left], j.pin, j.turn);
      expect((to[0] - left[0]) * j.down[0] + (to[1] - left[1]) * j.down[1]).toBeGreaterThan(5);
    }
  });
});

describe('guessing the face', () => {
  const picture = (spots: [number, number, number][], w = 200, h = 200) => {
    const data = new Uint8ClampedArray(w * h * 4).fill(210);
    for (const [cx, cy, r] of spots)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - cx, y - cy) <= r) data.set([20, 20, 20, 255], (y * w + x) * 4);
    return { data, w, h };
  };
  it('finds two eyes and a nose and puts the mouth below', () => {
    const { face, found } = suggestFace(picture([[75, 70, 6], [125, 70, 6], [100, 100, 9]]), { x: 0, y: 0, w: 200, h: 200 });
    expect(found).toBe(true);
    expect(face.eyeA[0] * 200).toBeCloseTo(75, -1);
    expect(face.eyeB[0] * 200).toBeCloseTo(125, -1);
    expect(face.left[1] * 200).toBeGreaterThan(105);
    expect(face.chin[1]).toBeGreaterThan(face.left[1]);
  });
  it('puts the mouth above a tongue under the nose, not below it', () => {
    const p = picture([[75, 70, 6], [125, 70, 6], [100, 95, 8]]);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (Math.hypot(x - 100, y - 122) <= 10) p.data.set([215, 100, 120, 255], (y * p.w + x) * 4);
    const { face } = suggestFace(p, { x: 0, y: 0, w: 200, h: 200 });
    expect(face.left[1] * 200).toBeLessThan(114); // the top of the tongue is at 112
    expect(face.left[1] * 200).toBeGreaterThan(95);
    expect(face.chin[1] * 200).toBeGreaterThan(132); // and it ends at 132
    expect(face.left[0] + face.right[0]).toBeCloseTo(1, 1); // as far to either side
  });
  it('says so when there is no face', () => {
    expect(suggestFace(picture([]), { x: 0, y: 0, w: 200, h: 200 }).found).toBe(false);
  });
});

describe('the settings in a project file', () => {
  const face = { left: [0.3, 0.5] as [number, number], right: [0.7, 0.5] as [number, number], chin: [0.5, 0.7] as [number, number], eyeA: [0.4, 0.3] as [number, number], eyeB: [0.6, 0.3] as [number, number] };
  it('round trips, and trusts nothing', () => {
    const s = defaultSettings('a', face);
    expect(normalizePuppet(JSON.parse(JSON.stringify(s)), {})).toEqual(s);
    expect(normalizePuppet({ v: 2 }, {})).toBeNull();
    expect(normalizePuppet({ ...s, voice: 'mine', mine: { assetId: 'gone', clips: [], used: [] } }, {})!.voice).toBe('dog');
  });
});
