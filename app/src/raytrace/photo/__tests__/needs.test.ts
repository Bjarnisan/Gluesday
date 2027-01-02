/** A photo's shader holds what the card needs, and nothing else changes. */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Layer } from '../../../model/types';
import type { RtMaterial } from '../../scene';
import { traceWgsl } from '../../shaders';
import { missing, NEEDS, needsOf, needsOfCard, only, type Need } from '../needs';
import { tracerFor } from '../ready';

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
    expect(needsOf([{ ...sheet, paper, metal: 0.9, mirrors: 1 }])).toEqual(set('foil', 'mirror'));
    expect(needsOf([{ ...sheet, paper, metal: 0.9, mirrors: 3 }])).toEqual(set('foil', 'mirror', 'lone'));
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

  it('whatever the guess leaves out is there before a picture is drawn', async () => {
    const every: Record<Need, RtMaterial> = {
      clear: { ...sheet, matter: 'glue-dry' }, crepe: { ...sheet, matter: 'tape-masking' }, marks: { ...sheet, matter: 'ink-wax' }, grip: { ...sheet, matter: 'ink-wax', grip: { on: 0, tool: 'crayon', rough: 0.5 } }, chips: { ...sheet, matter: 'glitter' },
      foil: { ...sheet, paper, metal: 0.9 }, mirror: { ...sheet, paper, metal: 0.9, mirrors: 1 }, lone: { ...sheet, paper, metal: 0.9, mirrors: 3 }, lain: { ...sheet, metal: 0.9, paper: { ...paper!, lain: [10, 0, 0] } }, coat: { ...sheet, paper, coat: { sigmaUm: 0.2, alpha: 0.1, peelSlope: 0, peelTileMm: 1 } },
      dots: { ...sheet, paper, print: { kind: 'screen' } as RtMaterial['print'] }, solid: { ...sheet, opacity: 0.5 }, wool: { ...sheet, matter: 'wool' }, pile: { ...sheet, paper, matter: 'felted' },
      leaf: { ...sheet, leaf: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] },
    };
    // every guess there can be, against every single thing on the card and all of them at once
    for (let bits = 0; bits < 1 << NEEDS.length; bits++) for (const on of [...NEEDS.map((n) => [sheet, every[n]]), Object.values(every)]) {
      const guess = new Set(NEEDS.filter((_, i) => bits & (1 << i))), put = { away: 0 };
      const make = (needs: ReadonlySet<Need>) => ({ needs, tracer: Promise.resolve({ dispose: () => void put.away++ }) });
      const first = make(guess), held = tracerFor(first, needsOf(on), make);
      // (a hundred thousand of them: `expect` only where it would fail)
      if (missing(held.needs, on).length) expect(missing(held.needs, on)).toEqual([]);
      for (const n of guess) if (!held.needs.has(n)) expect(held.needs.has(n), n).toBe(true);
      if ((held === first) !== (missing(guess, on).length === 0)) expect(held === first).toBe(missing(guess, on).length === 0); // (built once more only if it must be)
      await held.tracer;
      if (put.away !== (held === first ? 0 : 1)) expect(put.away).toBe(held === first ? 0 : 1);
    }
    expect(missing(set('foil'), [every.clear])).toEqual(['clear']); // (the tracer itself refuses such a scene)
  });

  it('guesses from the card before it is cut', () => {
    const p = createProject();
    expect([...needsOfCard(p)]).toEqual([]);
    const gold = createShapeLayer(p, 'circle', '#d8a93a');
    gold.look.paper = { ...gold.look.paper, type: 'foil' };
    expect(needsOfCard({ ...p, layers: [gold] }).has('lain')).toBe(true); // (its creases go with the piece; the card itself lies where it lies)
    expect(needsOfCard({ ...p, layers: [gold], foiledAs: 1 }).has('lain')).toBe(false);
    p.background.paper = { ...p.background.paper, type: 'foil' };
    p.layers = [{ kind: 'tape', tape: 'masking', visible: true }, { kind: 'glitter', visible: true }, { kind: 'glue', glue: 'pva', visible: false }] as unknown as Layer[];
    expect(needsOfCard(p)).toEqual(set('foil', 'mirror', 'lone', 'clear', 'crepe', 'chips'));
    expect(needsOfCard(p, true)).toEqual(set('foil', 'mirror', 'lone', 'clear', 'crepe', 'chips', 'leaf'));
    p.mirroredAs = 2; // (a card made before foil left the light between other things alone)
    expect(needsOfCard(p)).toEqual(set('foil', 'mirror', 'clear', 'crepe', 'chips'));
    delete p.mirroredAs; // (a card made before foil mirrored the room)
    expect(needsOfCard(p)).toEqual(set('foil', 'clear', 'crepe', 'chips'));
  });
});
