// How a strip was laid, and what it holds, survive save and open.
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import { TAPE_LAID_VERSION, tapeLaid } from '../../glue/tapeSkill';
import { olderLook, toNewestLook } from '../newestLook';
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
  it('burns as paper only when it was made so: a strip from before gets no such mark by being opened, saved and opened', () => {
    const now = createTapeLayer(createProject(), 100, 100, 0), before = { ...now };
    delete before.charV;
    expect(now.charV).toBe(1);
    expect(reopened(now).charV).toBe(1);
    expect('charV' in reopened(before)).toBe(false);
    expect('charV' in reopened(reopened(before))).toBe(false);
    for (const odd of [0, 2, '1', true, null]) expect('charV' in reopened({ ...now, charV: odd as unknown as 1 }), String(odd)).toBe(false);
    // (nor does any other thing have it)
    const p = createProject();
    p.layers.push({ ...createShapeLayer(p, 'star'), charV: 1 } as never);
    expect('charV' in unpackProject(packProject(p, [])).project.layers[0]).toBe(false);
  });
  it('gets that mark when the card is brought up to date, and nothing else of it changes', () => {
    const p = createProject(), { charV: _c, ...before } = createTapeLayer(p, 100, 100, 0);
    p.layers.push({ ...before, lengthMm: 31, color: '#8a7a5a' });
    const [t] = toNewestLook(p).layers as TapeLayer[];
    expect(t).toEqual({ ...before, lengthMm: 31, color: '#8a7a5a', charV: 1 });
    // (nothing is said of it: it is not to be seen before the strip burns)
    expect(olderLook(p).items).toEqual(olderLook({ ...p, layers: [t] }).items);
  });
  it('keeps what it holds', () => {
    const t = createTapeLayer(createProject(), 100, 100, 0);
    t.holds = { v: 1, ids: ['l_a'], card: true };
    expect(reopened(t).holds).toEqual({ v: 1, ids: ['l_a'], card: true });
  });
});
