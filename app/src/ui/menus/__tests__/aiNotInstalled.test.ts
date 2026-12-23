import { expect, it } from 'vitest';
import type { Health } from '../../../ai/client';
import { aiSummary } from '../menuStore';

it('a computer without the AI part says so, and not "offline" or "running"', () => {
  const none = { ok: true, ai: false, device: 'cpu', gpu: null, models: { segment: { available: false, loaded: false, name: '' } } } as unknown as Health;
  expect(aiSummary(none)).toEqual({ level: 'partial', text: 'AI not installed' });
  expect(aiSummary({ ...none, ai: undefined }).text).not.toContain('not installed');
  expect(aiSummary(null).text).toBe('AI offline');
});
