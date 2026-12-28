import { describe, expect, it } from 'vitest';
import { programsLine } from '../keptPrograms';

describe('the log line about the drawing programs', () => {
  it('names each with its time, the slowest first, and claims nothing about where it came from', () => {
    expect(programsLine({ 'render-card': 40, 'render-piece': 8123.4, glue: 9000, compiled: 9001, idle: 9100 })).toBe(
      'Drawing programs ready, ms after the start (kept by the browser or made now: not known): piece 8123, card 40; glue and tape 9000',
    );
  });
  it('says nothing without times', () => {
    expect(programsLine(undefined)).toBeNull();
    expect(programsLine({ glue: 5 })).toBeNull();
  });
});
