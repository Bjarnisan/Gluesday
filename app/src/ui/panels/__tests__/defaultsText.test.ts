/**
 * The sentences of the piece defaults (ui/panels/defaultsText.ts; docs/PIECE_DEFAULTS.md, ledger UI-99 / UI-100 / UI-101):
 * plain words, the right plural, no data names on the screen, no brand names.
 */
import { describe, expect, it } from 'vitest';
import * as T from '../defaultsText';
import { SKILL_LADDER } from '../../../model/skill';

const allStrings = (): string[] => {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(T);
  // the sentences the functions build, for every kind of input
  for (const field of ['skill', 'glueType'] as const) {
    for (const n of [0, 1, 2, 3]) out.push(T.ownCountLine(field, n), T.makeFollowTitle(field, n), T.madeFollowStatus(field, n));
    out.push(T.followGroupName(field), T.followAgainStatus(field, 'X'), T.customNowStatus(field, 'X'));
  }
  out.push(T.usingDefaultLine('Weekend crafter'), T.usingDefaultLine(null), T.usingDefaultText('Glue stick'), T.notFollowingLine('custom'), T.notFollowingLine('mixed'));
  for (const isSet of [true, false]) for (const variesByKind of [true, false]) out.push(T.defaultSourceNote({ styleName: 'Holiday', isSet, styleValueName: 'Weekend crafter', variesByKind }));
  return out;
};

describe('defaults wording', () => {
  it('the section: title, intro and reset hint', () => {
    expect(T.EVERY_PIECE_TITLE).toBe('Every piece');
    expect(T.EVERY_PIECE_INTRO).toBe('Pieces follow these unless you set their own on the piece.');
    expect(T.MAKE_FOLLOW).toBe('Make them follow');
  });

  it('the source note says whose value it is, with the style name', () => {
    const base = { styleName: 'Holiday', styleValueName: 'Weekend crafter' };
    expect(T.defaultSourceNote({ ...base, isSet: false, variesByKind: false })).toBe("The Holiday style's own.");
    expect(T.defaultSourceNote({ ...base, isSet: true, variesByKind: false })).toBe('Set by you. The Holiday style has Weekend crafter.');
  });

  it('"some pieces have their own" is said only while the style decides: a value set by the owner covers every kind', () => {
    const base = { styleName: 'Diorama', styleValueName: 'Foam pads' };
    expect(T.defaultSourceNote({ ...base, isSet: false, variesByKind: true })).toBe("The Diorama style's own. Some pieces in this style have their own.");
    expect(T.defaultSourceNote({ ...base, isSet: true, variesByKind: true })).not.toContain('Some pieces');
  });

  it('the count line: singular and plural, empty at zero', () => {
    expect(T.ownCountLine('skill', 3)).toBe('3 pieces have their own skill');
    expect(T.ownCountLine('skill', 1)).toBe('1 piece has its own skill');
    expect(T.ownCountLine('glueType', 2)).toBe('2 pieces have their own attachment');
    expect(T.ownCountLine('glueType', 0)).toBe('');
    expect(T.madeFollowStatus('skill', 3)).toBe('3 pieces follow the default skill again.');
    expect(T.madeFollowStatus('glueType', 1)).toBe('1 piece follows the default attachment again.');
    expect(T.madeFollowStatus('skill', 0)).toBe('');
  });

  it('the Follow default / Custom row', () => {
    expect(T.FOLLOW_LABEL).toEqual({ follow: 'Follow default', custom: 'Custom' });
    expect(T.usingDefaultText('Weekend crafter')).toBe('Using the default: Weekend crafter (Style tab)');
    expect(T.usingDefaultLine(null)).toBe("Using each piece's default");
    expect(T.followGroupName('skill')).toBe('Skill: follow the default or custom');
    expect(T.followGroupName('glueType')).toBe('Stuck down with: follow the default or custom');
    expect(T.followAgainStatus('skill', 'Weekend crafter')).toBe('Skill follows the default again (Weekend crafter)');
    expect(T.followAgainStatus('glueType', 'Glue stick')).toBe('Glue follows the default again (Glue stick)');
  });

  it('the names of the values are the ladder names and the glue names', () => {
    for (const s of SKILL_LADDER) expect(T.defaultValueName('skill', s.value)).toBe(s.name);
    expect(T.defaultValueName('glueType', 'foam-pads')).toBe('Foam pads');
    expect(T.defaultValueName('glueType', 'glue-stick')).toBe('Glue stick');
  });

  it('the card picture buttons', () => {
    expect(T.CHOOSE_PICTURE).toBe('Choose a picture…');
    expect(T.CHOOSE_AGAIN).toBe('Choose again');
    expect(T.REMOVE_PICTURE).toBe('Remove');
  });

  it('plain words: no data name, no code, no brand name in any sentence', () => {
    const strings = allStrings();
    expect(strings.length).toBeGreaterThan(30);
    for (const s of strings) {
      expect(s, s).not.toMatch(/pieceDefaults|glueType|piece defaults|undefined|\[object|\bnull\b|\{|\}/i);
      expect(s, s).not.toMatch(/\b(Photoshop|Canva|Pinterest|Instagram|Cricut)\b/i);
    }
  });
});
