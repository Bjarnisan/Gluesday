/** A photo's shader holds what the card needs, and nothing else changes. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { Layer } from '../../../model/types';
import type { RtMaterial } from '../../scene';
import { traceWgsl } from '../../shaders';
import { NEEDS, needsOf, needsOfCard, only, type Need } from '../needs';

const set = (...n: Need[]): Set<Need> => new Set(n);
const sheet: RtMaterial = { color: [1, 1, 1], transmit: 0, thicknessMm: 0.2, roughness: 0.6, f0: 0.04, tooth: 0 };
const paper = { crumple: {} } as unknown as RtMaterial['paper'];

describe('what a card needs of the shader', () => {
  it('leaves out what is between marks, also inside one another', () => {
    const t = 'a/*?foil*/b/*?dots*/c/*!*/d/*!*/e';
    expect(only(t, set('foil', 'dots'))).toBe('abcde');
    expect(only(t, set('foil'))).toBe('abde');
    expect(only(t, set('dots'))).toBe('ae');
    expect(only(t, set())).toBe('ae');
  });

  it('every mark is known, closed and gone from the text', () => {
    for (const q of ['live', 'photo'] as const) for (const needs of [set(...NEEDS), set(), ...NEEDS.map((n) => set(n))]) {
      const t = traceWgsl(q, needs);
      expect(t).not.toMatch(/\/\*[?!]/);
      expect(t.split('{').length).toBe(t.split('}').length);
      expect(t).not.toMatch(/else\s*}/);
    }
    const all = traceWgsl('photo').length;
    for (const n of NEEDS) expect(traceWgsl('photo', new Set(NEEDS.filter((x) => x !== n))).length, n).toBeLessThan(all);
  });

  it('asks for foil, glitter, glue and drawing only where they are', () => {
    expect([...needsOf([sheet, { ...sheet, paper, matter: 'card' }])]).toEqual([]);
    expect(needsOf([{ ...sheet, paper, metal: 0.9 }])).toEqual(set('foil'));
    expect(needsOf([{ ...sheet, paper, metal: 0.65, flakeMm: 0.2 }])).toEqual(set('chips'));
    expect(needsOf([{ ...sheet, matter: 'glue-dry', opacity: 0.5 }])).toEqual(set('clear'));
    expect(needsOf([{ ...sheet, matter: 'glue-smear', opacity: 0.5 }])).toEqual(set('clear'));
    expect(needsOf([{ ...sheet, matter: 'glue-glitter', gel: { origin: [0, 0], seed: 1, wet: false } }])).toEqual(set('clear', 'chips'));
    expect(needsOf([{ ...sheet, matter: 'tape-clear' }])).toEqual(set('clear'));
    expect(needsOf([{ ...sheet, matter: 'wool' }])).toEqual(set('clear', 'wool'));
    expect(needsOf([{ ...sheet, matter: 'ink-wax' }])).toEqual(set('clear', 'marks'));
    expect(needsOf([{ ...sheet, matter: 'tape-washi' }])).toEqual(set('clear', 'crepe'));
    expect(needsOf([{ ...sheet, opacity: 0.5 }])).toEqual(set('solid'));
  });

  it('guesses from the card before it is cut', () => {
    const p = createProject();
    expect([...needsOfCard(p)]).toEqual([]);
    p.background.paper = { ...p.background.paper, type: 'foil' };
    p.layers = [{ kind: 'tape', tape: 'masking', visible: true }, { kind: 'glitter', visible: true }, { kind: 'glue', glue: 'pva', visible: false }] as unknown as Layer[];
    expect(needsOfCard(p)).toEqual(set('foil', 'clear', 'crepe', 'chips'));
  });
});
