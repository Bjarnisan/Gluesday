import { describe, expect, it } from 'vitest';
import { cutData } from '../cutData';
import { peakOf } from '../dsp';
import { recorder } from '../filmSound';
import { CEILING, mix } from '../mix';
import { synth } from '../synth';
import { tune } from '../tune';

const disc: [number, number][] = Array.from({ length: 120 }, (_, i) => [20 * Math.cos((i / 120) * 2 * Math.PI), 20 * Math.sin((i / 120) * 2 * Math.PI)]);

describe('sound of paper', () => {
  it('the same seed gives the same samples, another seed others', () => {
    const a = synth('tear', { seed: 3, skill: 0.5, dur: 0.3 }), b = synth('tear', { seed: 3, skill: 0.5, dur: 0.3 });
    expect(a).toEqual(b);
    expect(synth('tear', { seed: 4, skill: 0.5, dur: 0.3 })).not.toEqual(a);
  });

  it('a pile of sounds at once stays under the peak limit', () => {
    const t = tune(0);
    const [L, R] = mix([...t.events, ...t.events.map((e) => ({ ...e, gain: 3 }))], t.seconds);
    expect(Math.max(peakOf(L), peakOf(R))).toBeLessThanOrEqual(CEILING + 1e-6);
  });

  it("there is one snip for each snip in the cut's data", () => {
    const d = cutData([disc], { skill: 0.75, seed: 11 });
    expect(d.snips).toBeGreaterThan(2);
    const steps = recorder().cutSteps([disc], 1, { skill: 0.75, seed: 11, tool: 'scissors', x: 0, key: 'disc' });
    expect(steps.filter((s) => s.cue?.kind === 'snip')).toHaveLength(d.snips);
  });
});
