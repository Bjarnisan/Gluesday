/** What the first picture of an opened card needs beside its pieces is begun when it is opened (Renderer.foresee). */
import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import type { PeelMark, Project } from '../../model/types';
import { Renderer } from '../Renderer';

const ahead = vi.hoisted(() => vi.fn());
vi.mock('../peelBake', async (orig) => ({ ...(await orig<object>()), foreseeMarks: ahead }));

const rig = (of: object = Renderer.prototype) => {
  const kit = { programAsync: vi.fn(() => Promise.resolve()) }, glue = { foresee: vi.fn() }, sheetSoon = { foresee: vi.fn() };
  return { r: Object.assign(Object.create(of), { kit, glue, sheetSoon }) as Renderer, kit, glue, sheetSoon };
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
  it('another view does none of it: it draws these in its own way', () => {
    class Other extends Renderer {}
    const { r, glue } = rig(Other.prototype);
    r.foresee(createProject());
    expect(glue.foresee).not.toHaveBeenCalled();
  });
});
