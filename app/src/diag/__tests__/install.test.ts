import { describe, expect, it } from 'vitest';
import { NONFATAL_TOAST_GAP_MS, createRateLimiter, diagnosticsInstalled, installDiagnostics, isBenignError } from '../install';
import { browserName, buildId } from '../buildInfo';

describe('non-fatal error toast rate limit', () => {
  it('at most one toast per 60 s', () => {
    const gate = createRateLimiter(NONFATAL_TOAST_GAP_MS);
    expect(gate(1000)).toBe(true);
    expect(gate(1000 + 1)).toBe(false);
    expect(gate(1000 + 59_999)).toBe(false);
    expect(gate(1000 + 60_000)).toBe(true);
    expect(gate(1000 + 60_001)).toBe(false);
  });

  it('harmless browser errors never toast', () => {
    expect(isBenignError('ResizeObserver loop completed with undelivered notifications.')).toBe(true);
    expect(isBenignError('ResizeObserver loop limit exceeded')).toBe(true);
    expect(isBenignError('TypeError: x is undefined')).toBe(false);
  });
});

describe('installDiagnostics', () => {
  it('does nothing in vitest / node (no window)', () => {
    installDiagnostics();
    expect(diagnosticsInstalled()).toBe(false);
  });
});

describe('build id and browser', () => {
  it('formats the build and names the browser', () => {
    expect(buildId({ version: '0.1.0', time: '2026-12-18 21:40', git: 'abc1234' })).toBe('0.1.0+abc1234 (2026-12-18 21:40)');
    expect(buildId({ version: '0.1.0', time: 'unknown', git: 'unknown' })).toBe('0.1.0');
    expect(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0')).toBe('Edge 143');
    expect(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36')).toBe('Chrome 143');
    expect(browserName('Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0')).toBe('Firefox 140');
  });
});
