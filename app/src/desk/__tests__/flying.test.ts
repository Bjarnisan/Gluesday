import { afterEach, describe, expect, it, vi } from 'vitest';
import { emitRemoved, type DeskPiece } from '../../fx/events';
import { onLanded, withoutFlying } from '../flying';
import type { DeskEvent, DeskScene } from '../types';

const events = [{ id: 's1', k: 'cut', of: 'a' }, { id: 's2', k: 'discard', of: 'a' }, { id: 's3', k: 'discard', of: 'b' }] as unknown as DeskEvent[];
const scene = { scraps: events.map((e) => ({ event: e.id })) } as unknown as DeskScene;
const seen = () => withoutFlying(scene, events).scraps.map((s) => s.event);
const leave = (id: string, layerId: string) => emitRemoved({ type: 'leaving', piece: { id, layerId } as DeskPiece, inMs: 500 });

describe('the desk waits for a thrown piece to land (DOC-178)', () => {
  afterEach(() => vi.useRealTimers());

  it('hides what was thrown until both halves are down, not its offcuts or other pieces', () => {
    vi.useFakeTimers();
    const painted = vi.fn(), off = onLanded(painted);
    leave('x:0', 'a');
    leave('x:1', 'a');
    expect(seen()).toEqual(['s1', 's3']);
    emitRemoved({ type: 'landed', id: 'x:0', stepId: 'x' });
    expect(seen()).toEqual(['s1', 's3']);
    emitRemoved({ type: 'landed', id: 'x:1', stepId: 'x' });
    expect(seen()).toEqual(['s1', 's2', 's3']);
    expect(painted).toHaveBeenCalledTimes(2);
    off();
  });

  it('lets go on undo, and by itself when nothing is heard', () => {
    vi.useFakeTimers();
    leave('y', 'a');
    emitRemoved({ type: 'back', stepId: 'y', layerIds: ['a'] });
    expect(seen()).toHaveLength(3);
    leave('z', 'b');
    vi.advanceTimersByTime(1400);
    expect(seen()).toEqual(['s1', 's2']);
    vi.advanceTimersByTime(200);
    expect(seen()).toHaveLength(3);
  });
});
