/** What the first picture of an opened card needs beside its pieces is begun when it is opened (Renderer.foresee). */
import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import type { PeelMark, Project } from '../../model/types';
import { Renderer } from '../Renderer';

const ahead = vi.hoisted(() => vi.fn());
vi.mock('../peelBake', async (orig) => ({ ...(await orig<object>()), foreseeMarks: ahead }));

let made = (): void => {};
const rig = (of: object = Renderer.prototype) => {
  const kit = { software: null as string | null, atATime: undefined as number | undefined, isReady: () => false, programAsync: vi.fn((_name: string) => new Promise<void>((done) => (made = done))) }, glue = { foresee: vi.fn() }, sheetSoon = { foresee: vi.fn() };
  return { r: Object.assign(Object.create(of), { kit, glue, sheetSoon, rareWaits: new Map(), warmDone: true }) as Renderer, kit, glue, sheetSoon };
};

describe('a card that is opened', () => {
  it('its glue and its sheet are begun; peel marks and their program only where there are any', () => {
    const p = createProject(), { r, kit, glue, sheetSoon } = rig();
    r.foresee(p);
    expect(glue.foresee).toHaveBeenCalledWith(p);
    expect(sheetSoon.foresee).toHaveBeenCalledWith(p, false);
    expect([ahead.mock.calls.length, kit.programAsync.mock.calls.length]).toEqual([0, 0]);
    const marks = [{ id: 'a' }] as unknown as PeelMark[], q: Project = { ...p, peels: marks };
    r.foresee(q);
    const [coming, before, w, h] = ahead.mock.calls[0];
    expect([coming, before]).toEqual([marks, undefined]);
    expect([w, h]).toEqual([(p.canvas.widthPx * 25.4) / p.canvas.dpi, (p.canvas.heightPx * 25.4) / p.canvas.dpi]);
    expect((kit.programAsync.mock.calls[0] as unknown[])[0]).toBe('render-peel');
  });
  it('its first picture waits for the small program that only it needs, beside the page; the picture of another card does not, nor does it wait for ever', async () => {
    vi.useFakeTimers();
    const base = createProject(), marked: Project = { ...base, peels: [{ id: 'a' }] as unknown as PeelMark[] }, { r, kit } = rig();
    expect(r.sheetFor(marked)).toBeNull(); // (nobody has asked for it: a mark that a drag leaves is drawn as ever)
    r.expect(marked); // (the question stands there)
    r.foresee(marked);
    expect(kit.programAsync.mock.calls.map(([n]) => n)).toEqual(['render-peel']); // (once)
    expect(r.sheetFor(base)).toBeNull();
    expect(r.sheetFor(marked)).not.toBeNull();
    made();
    await vi.advanceTimersByTimeAsync(1);
    expect(r.sheetFor(marked)).toBeNull();
    const slow = rig().r;
    slow.foresee(marked);
    await vi.advanceTimersByTimeAsync(300);
    expect(slow.sheetFor(marked)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    expect(slow.sheetFor(marked)).toBeNull();
    vi.useRealTimers();
  });
  it('drawn in software it is as it was: the mark program is begun, and nobody waits for it', () => {
    const marked: Project = { ...createProject(), peels: [{ id: 'a' }] as unknown as PeelMark[] }, { r, kit } = rig();
    kit.software = 'at once';
    r.foresee(marked);
    expect(kit.programAsync).toHaveBeenCalledTimes(1);
    expect(r.sheetFor(marked)).toBeNull();
  });
  it('another view does none of it: it draws these in its own way', () => {
    class Other extends Renderer {}
    const { r, glue } = rig(Other.prototype);
    r.foresee(createProject());
    expect(glue.foresee).not.toHaveBeenCalled();
  });
});
