/** A saved picture of the front or back of a card that opens is given the page behind, for its holes (export/through.ts). */
import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import { foldCard, pageProject } from '../../model/pages';
import type { RenderInput } from '../../render/contracts';
import { defaultOptions, planExport, type ExportChoice } from '../choices';
import { behindEdit, throughHoles } from '../through';

const asked: [string, number][] = [];
const picture = { width: 1 } as ImageBitmap;
vi.mock('../../burn/underPage', () => ({ pictureBehind: async (_p: unknown, of: string, px: number) => (asked.push([of, px]), picture) }));

const card = () => foldCard(createProject({ styleId: 'cutglue' }), 'side');
/** Any burn will do: only the render looks into it. */
const holed = () => ({ ...card(), burn: { cell: 6 } as never });

describe('the page behind, in a saved file', () => {
  it('a card without holes is exported as before', async () => {
    const whole = card(), front = pageProject(whole, 'front');
    expect(throughHoles(front, whole, 'front')).toBe(front);
    expect(await behindEdit(front, 1000)).toBeUndefined();
  });

  it('every picture and print of a holed front asks for the page behind it', async () => {
    for (const choice of ['send', 'post', 'picture', 'home', 'shop'] as ExportChoice[]) {
      asked.length = 0;
      const project = holed(), plan = planExport(project, choice, defaultOptions(choice, project));
      const edit = await behindEdit(plan.project, 1234);
      expect(edit, choice).toBeDefined();
      expect(edit!({} as RenderInput).underImage).toBe(picture);
      expect(asked).toEqual([['front', 1234]]);
    }
  });

  it('a hole poked with the punch counts, an inside page does not', async () => {
    const whole = { ...card(), pokes: [{ tool: 'punch', x: 100, y: 100 }] as never }, front = pageProject(whole, 'front');
    expect(await behindEdit(throughHoles(front, whole, 'front'), 500)).toBeDefined();
    expect(throughHoles(front, whole, 'inside-left')).toBe(front);
  });

  it('is never saved with the card', () => {
    const whole = holed(), page = throughHoles(pageProject(whole, 'front'), whole, 'front');
    expect(JSON.stringify(page)).toBe(JSON.stringify(pageProject(whole, 'front')));
  });
});
