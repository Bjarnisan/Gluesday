import { describe, expect, it } from 'vitest';
import type { Project } from '../../model/types';
import { filmSteps } from '../steps';
import { writeWebm } from '../webm';

const layer = (id: string, x = 0) => ({ id, kind: 'shape', name: id, transform: { x, y: 0 } });
const card = (...layers: ReturnType<typeof layer>[]) => ({ layers, background: {} }) as unknown as Project;

describe('film steps', () => {
  it('reads adds, moves, removes and changes from the history, and drops steps that show nothing', () => {
    const a = layer('a'), b = layer('b');
    const states = [card(), card(a), card(a, b), card(a, layer('b', 5)), card(a, layer('b', 5)), card(a)];
    expect(filmSteps(states).map((s) => s.kind)).toEqual(['add', 'add', 'move', 'remove']);
  });
  it('splits one step that adds several pieces, ending on the real state', () => {
    const last = card(layer('a'), layer('b'));
    const steps = filmSteps([card(), last]);
    expect(steps).toHaveLength(2);
    expect(steps[1].after).toBe(last);
  });
});

describe('webm writer', () => {
  it('writes an EBML header and one cluster per key frame', () => {
    const chunk = (t: number, key: boolean) => ({ data: new Uint8Array([1, 2, 3]), timeMs: t, key });
    const out = writeWebm([chunk(0, true), chunk(100, false), chunk(200, true)], { width: 16, height: 16, codec: 'V_VP9', durationMs: 300 });
    expect([...out.slice(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    const hex = [...out].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(hex.split('1f43b675').length - 1).toBe(2);
  });
});
