import { describe, expect, it } from 'vitest';
import { middle, samplesFor } from '../measure';
import { lineText, reportOf, type Line, type Told } from '../words';

const LINE: Line = { card: 'Example card', view: 'live', speed: { old: 31.1, new: 42 }, apart: 0 };
const TOLD: Told = {
  build: '1.0.0+abc1234', browser: 'Edge 143', chip: { name: 'qualcomm adreno-8xx', features: ['shader-f16', 'subgroups'], limits: { maxComputeWorkgroupStorageSize: 32768 } },
  start: { live: 4200 }, lines: [LINE, { ...LINE, view: 'photo', speed: { old: 0.5, new: 0.75, ahead: 1 } }],
};

describe('the text of the speed test', () => {
  it('has one line a card in plain words', () => {
    expect(lineText(LINE)).toBe('Example card, live view: 42.0 million dots a second, 1.35 times as fast as before (31.1)');
  });

  it('says what chip it is, what it offers, and that the pictures are the same', () => {
    const t = reportOf(TOLD);
    for (const s of ['Graphics chip: qualcomm adreno-8xx', 'shader-f16 yes, subgroups yes, timestamp-query no', 'Browser: Edge 143', 'Getting ready, live view: 4.2 s', 'photo: 0.75 million dots a second, 1.50 times as fast as before (0.50); 2.00 times with the trial version (1.00)', 'exactly the same pictures']) expect(t).toContain(s);
    expect(reportOf({ ...TOLD, lines: [{ ...LINE, apart: 0.0004 }] })).toContain('Largest difference between the two ways: 4.0e-4');
  });

  it('has something to say when nothing could be measured', () => {
    expect(reportOf({ ...TOLD, chip: { name: '', features: [], limits: {} }, start: {}, lines: [] })).toContain('Graphics chip: not told');
  });
});

describe('a turn of the test', () => {
  it('takes about as long on a slow chip as on a fast one', () => {
    expect(samplesFor(1000, 400_000)).toBe(2);
    expect(samplesFor(1, 400_000)).toBe(1);
    expect(samplesFor(1e6, 400_000)).toBe(64);
    expect(middle([5, 1, 9, 2, 3])).toBe(3);
  });
});
