import { expect, it } from 'vitest';
import type { Health } from '../../../ai/client';
import { aiSummary } from '../menuStore';

it('a computer without the AI part says so, and not "offline" or "running"', () => {
  const none = { ok: true, ai: false, device: 'cpu', gpu: null, models: { segment: { available: false, loaded: false, name: '' } } } as unknown as Health;
  expect(aiSummary(none)).toEqual({ level: 'partial', text: 'AI not installed' });
  expect(aiSummary({ ...none, ai: undefined }).text).not.toContain('not installed');
  expect(aiSummary(null).text).toBe('AI offline');
});

it('while the helper gets ready it does not claim to be ready, nor where it runs', () => {
  const h = { ok: true, device: 'cpu', gpu: null, warmup: { done: false }, models: { segment: { available: true, loaded: false, warming: true, name: '' } } } as unknown as Health;
  expect(aiSummary(h)).toEqual({ level: 'partial', text: 'AI warming up…' });
  expect(aiSummary({ ...h, warmup: { done: true }, models: { segment: { available: true, loaded: true, name: '' } } }).text).toBe('AI ready · cpu');
});
