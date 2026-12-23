/**
 * The copy of a card that is given to somebody is written from lists (project/giveCopy.ts). This compares the lists with
 * the model: every text field a card can hold, at any depth, must be named there with 'carry' or 'leave', or lie in a
 * part that stays behind whole. A new text field in the model fails here until somebody has decided.
 */
import { describe, expect, it } from 'vitest';
import { textsOf } from '../../model/__tests__/modelTexts';
import { GIVE_LEFT_WHOLE, GIVE_TEXTS } from '../giveCopy';

describe('a copy to give to somebody: the lists and the model', () => {
  const model = textsOf('model/types.ts', 'Project');
  const leftWhole = (path: string): boolean => GIVE_LEFT_WHOLE.some((p) => path === p || path.startsWith(`${p}.`) || path.startsWith(`${p}[`) || path.startsWith(`${p}{`));

  it('every text field of a card is decided', () => {
    expect(model.texts.size).toBeGreaterThan(200);
    const undecided = [...model.texts].filter((p) => !leftWhole(p) && !GIVE_TEXTS.has(p)).sort();
    expect(undecided, 'name these in project/giveCopy.ts: does the text go along in a copy for somebody else?').toEqual([]);
  });

  it('no field of a card has a type that says nothing', () => {
    expect([...model.open].filter((p) => !leftWhole(p))).toEqual([]);
  });

  it('the lists name nothing the model does not have', () => {
    expect([...GIVE_TEXTS.keys()].filter((p) => !model.texts.has(p)).sort()).toEqual([]);
  });
});
