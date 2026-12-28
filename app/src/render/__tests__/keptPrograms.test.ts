import { describe, expect, it } from 'vitest';
import { keptLine } from '../keptPrograms';

describe('the log line about kept programs', () => {
  it('names the slowest drawing program and whether it was kept', () => {
    expect(keptLine({ 'render-card': 900, 'render-piece': 8123.4, glue: 9000, compiled: 9001, idle: 9100 })).toBe('The slowest drawing program (render-piece) was ready after 8123 ms: made at this start');
    expect(keptLine({ 'render-card': 40, 'render-piece': 84, idle: 2000 })).toBe('The slowest drawing program (render-piece) was ready after 84 ms: kept from an earlier start');
  });
  it('says nothing without times', () => {
    expect(keptLine(undefined)).toBeNull();
    expect(keptLine({ glue: 5 })).toBeNull();
  });
});
