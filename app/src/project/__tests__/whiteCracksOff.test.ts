/** The line WORN_PRINT of model/newMarks.ts at 1: print breaks along creases as in version 1.2.0, without the white cracks of glossy paper; a card that has them keeps them. */
import { expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { olderLook, toNewestLook } from '../newestLook';

vi.mock('../../model/newMarks', async (original) => ({ ...(await original<typeof import('../../model/newMarks')>()), WORN_PRINT: 1 }));

it('new cards have the step before; "Update card" takes the cracks from nobody and gives them to nobody', () => {
  const p = createProject(), wrinkled = (crackedAs?: 1 | 2): Project => { const q: Project = structuredClone({ ...p, crackedAs }); q.background.paper.wrinkle = 0.8; if (!crackedAs) delete q.crackedAs; return q; };
  expect(p.crackedAs).toBe(1);
  expect(toNewestLook(wrinkled(2)).crackedAs).toBe(2);
  expect(olderLook(wrinkled(2)).items).toEqual(olderLook(wrinkled(1)).items);
  expect(toNewestLook(wrinkled(1)).crackedAs).toBe(1);
  expect(toNewestLook(wrinkled()).crackedAs).toBe(1);
});
