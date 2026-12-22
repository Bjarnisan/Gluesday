// How a strip was laid, and what it holds, survive save and open.
import { describe, expect, it } from 'vitest';
import { createProject, createTapeLayer } from '../../model/factory';
import { TAPE_LAID_VERSION, tapeLaid } from '../../glue/tapeSkill';
import { packProject, unpackProject } from '../zip';
import type { TapeLayer } from '../../model/types';

const reopened = (t: TapeLayer): TapeLayer => {
  const p = createProject();
  p.layers.push(t);
  return unpackProject(packProject(p, [])).project.layers[0] as TapeLayer;
};

describe('a strip of tape, saved and opened', () => {
  it('keeps how it was laid, in every version the program writes or has written', () => {
    for (let v = 1; v <= TAPE_LAID_VERSION; v++) {
      const t = createTapeLayer(createProject(), 100, 100, 0);
      t.laid = { ...tapeLaid(0.25), v: v as 1 | 2 };
      expect(reopened(t).laid, `version ${v}`).toEqual({ v, skill: 0.25 });
    }
  });
  it('drops a version from the future', () => {
    const t = createTapeLayer(createProject(), 100, 100, 0);
    t.laid = { v: (TAPE_LAID_VERSION + 1) as 2, skill: 0.25 };
    expect(reopened(t).laid).toBeUndefined();
  });
  it('keeps what it holds', () => {
    const t = createTapeLayer(createProject(), 100, 100, 0);
    t.holds = { v: 1, ids: ['l_a'], card: true };
    expect(reopened(t).holds).toEqual({ v: 1, ids: ['l_a'], card: true });
  });
});
