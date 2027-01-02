// The note that this browser has made our drawing programs (madeBefore.ts): another program, another note; no store, no first start.
import { afterEach, expect, it, vi } from 'vitest';
import { madeBefore, noteMade, stampOf } from '../madeBefore';

afterEach(() => void vi.unstubAllGlobals());

it('changes with a program, with their order and with their number', () => {
  const a = 'void main() {}'.repeat(40), b = 'uniform float u;'.repeat(40), was = stampOf([a, b]);
  expect(stampOf([a, b])).toBe(was);
  expect(new Set([was, stampOf([b, a]), stampOf([a]), stampOf([a, `${b} `]), stampOf([a, b, ''])]).size).toBe(5);
});

it('says yes only for what was noted, and yes where nothing can be noted', () => {
  expect(madeBefore('x')).toBe(true);
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  expect(madeBefore('x')).toBe(false);
  noteMade('x');
  expect([madeBefore('x'), madeBefore('y')]).toEqual([true, false]);
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('private'); }, setItem: () => { throw new Error('full'); } });
  expect(madeBefore('x')).toBe(true);
  expect(() => noteMade('x')).not.toThrow();
});
