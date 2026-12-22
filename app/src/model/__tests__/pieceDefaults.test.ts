/**
 * Piece defaults (docs/PIECE_DEFAULTS.md): the normaliser, the precedence of skill and glue type
 * (piece's own > project default > font > style per kind > style), the font guard and the style helpers.
 * The no-defaults parity is pieceDefaultsParity.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { GLUE_TYPES } from '../glues';
import { resolveLook } from '../look';
import { applyMaterials } from '../materials';
import {
  DEFAULT_FOLLOWING_KINDS,
  PIECE_DEFAULT_FIELDS,
  applyPieceDefaults,
  followsPieceDefaults,
  hasPieceDefaults,
  normalizePieceDefaults,
  styleDefaultOf,
  styleDefaultVariesByKind,
  withoutDefaultedFields,
} from '../pieceDefaults';
import { STYLES, getStyle } from '../styles';
import type { GlueTypeId, LayerKind, LookOverrides, PieceDefaults } from '../types';
import { withDefaults } from '../../fonts/common';
import { FONTS } from '../../fonts/registry';

const GLUE_IDS = GLUE_TYPES.map((g) => g.id);
const KINDS: LayerKind[] = ['image', 'text', 'shape', 'tape', 'glue'];
const SEED = 77;

// ---- a small deterministic generator (mulberry32) -----------------------------------------------------------------
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomValue(r: () => number, depth = 0): unknown {
  const pick = Math.floor(r() * (depth > 3 ? 8 : 11));
  switch (pick) {
    case 0: return null;
    case 1: return r() < 0.5;
    case 2: return Math.floor(r() * 21) - 5; // small integers incl. out of range
    case 3: return r() * 4 - 1.5;
    case 4: return [NaN, Infinity, -Infinity, 1e308, -0, 0.125, 0.285, 0.29, 0.999999][Math.floor(r() * 9)];
    case 5: return GLUE_IDS[Math.floor(r() * GLUE_IDS.length)];
    case 6: return ['', 'x', 'constructor', '__proto__', 'Glue-Stick', 'toString'][Math.floor(r() * 6)];
    case 7: return undefined;
    case 8: return Array.from({ length: Math.floor(r() * 3) }, () => randomValue(r, depth + 1));
    default: {
      const o: Record<string, unknown> = {};
      const keys = ['skill', 'glueType', 'skill', 'glueType', 'other', '__proto__', 'constructor'];
      const n = Math.floor(r() * 5);
      for (let i = 0; i < n; i++) {
        const k = keys[Math.floor(r() * keys.length)];
        Object.defineProperty(o, k, { value: randomValue(r, depth + 1), enumerable: true, writable: true, configurable: true });
      }
      return o;
    }
  }
}

describe('normalizePieceDefaults', () => {
  it('keeps good values and drops the rest', () => {
    expect(normalizePieceDefaults({ skill: 0.5, glueType: 'pva' })).toEqual({ skill: 0.5, glueType: 'pva' });
    expect(normalizePieceDefaults({ skill: 0.5 })).toEqual({ skill: 0.5 });
    expect(normalizePieceDefaults({ glueType: 'foam-pads' })).toEqual({ glueType: 'foam-pads' });
    expect(normalizePieceDefaults({ skill: 0 })).toEqual({ skill: 0 }); // 0 is a real value (Daycare)
  });

  it('clamps the skill to 0..1 and rounds it to the slider step (two decimals)', () => {
    expect(normalizePieceDefaults({ skill: 7 })).toEqual({ skill: 1 });
    expect(normalizePieceDefaults({ skill: -3 })).toEqual({ skill: 0 });
    expect(normalizePieceDefaults({ skill: 0.2900000001 })).toEqual({ skill: 0.29 });
    expect(normalizePieceDefaults({ skill: 0.504 })).toEqual({ skill: 0.5 });
    expect(normalizePieceDefaults({ skill: 0.506 })).toEqual({ skill: 0.51 });
  });

  it('drops a non-finite or non-number skill, an unknown glue id and unknown keys', () => {
    expect(normalizePieceDefaults({ skill: NaN })).toBeUndefined();
    expect(normalizePieceDefaults({ skill: Infinity })).toBeUndefined();
    expect(normalizePieceDefaults({ skill: '0.5' })).toBeUndefined();
    expect(normalizePieceDefaults({ glueType: 'superglue' })).toBeUndefined();
    expect(normalizePieceDefaults({ glueType: 'constructor' })).toBeUndefined();
    expect(normalizePieceDefaults({ skill: 0.25, glueType: 'x', extra: 1 })).toEqual({ skill: 0.25 });
    expect(normalizePieceDefaults({ skill: NaN, glueType: 'pva' })).toEqual({ glueType: 'pva' });
  });

  it('an empty result is undefined, never an empty object', () => {
    for (const v of [undefined, null, 0, 7, 'x', true, [], [1], {}, { other: 1 }, { skill: undefined }]) expect(normalizePieceDefaults(v), String(v)).toBeUndefined();
  });

  it('a second pass returns the same object when nothing changes', () => {
    const raw = { skill: 0.7, glueType: 'hot-glue' };
    const once = normalizePieceDefaults(raw)!;
    expect(once).toBe(raw); // already canonical: the very object comes back
    expect(normalizePieceDefaults(once)).toBe(once);
    const fixed = normalizePieceDefaults({ skill: 0.7000001, glueType: 'hot-glue', junk: true })!;
    expect(fixed).not.toBe(null);
    expect(normalizePieceDefaults(fixed)).toBe(fixed);
  });

  it('10 000 random values never throw, give a valid result, and settle in one pass', () => {
    const r = rng(20261218);
    let some = 0;
    for (let i = 0; i < 10_000; i++) {
      const v = randomValue(r);
      const out = normalizePieceDefaults(v);
      if (out === undefined) continue;
      some++;
      expect(Object.keys(out).length).toBeGreaterThan(0);
      for (const k of Object.keys(out)) expect(PIECE_DEFAULT_FIELDS as readonly string[]).toContain(k);
      if (out.skill !== undefined) {
        expect(Number.isFinite(out.skill)).toBe(true);
        expect(out.skill).toBeGreaterThanOrEqual(0);
        expect(out.skill).toBeLessThanOrEqual(1);
        expect(Math.round(out.skill * 100) / 100).toBe(out.skill);
      }
      if (out.glueType !== undefined) expect(GLUE_IDS).toContain(out.glueType);
      expect(normalizePieceDefaults(out)).toBe(out);
    }
    expect(some).toBeGreaterThan(200); // the generator does reach valid shapes
  });

  it('hasPieceDefaults', () => {
    expect(hasPieceDefaults(undefined)).toBe(false);
    expect(hasPieceDefaults({})).toBe(false);
    expect(hasPieceDefaults({ skill: 0 })).toBe(true);
    expect(hasPieceDefaults({ glueType: 'none' })).toBe(true);
  });
});

// ---- precedence ---------------------------------------------------------------------------------------------------

/** What the style alone gives a piece of this kind, read straight from the style data (not through the code under test). */
function styleSkill(styleId: string, kind: LayerKind): number {
  const s = getStyle(styleId);
  return s.lookByKind?.[kind]?.cut?.skill ?? s.look.cut.skill;
}
function styleGlue(styleId: string, kind: LayerKind): GlueTypeId {
  const s = getStyle(styleId);
  return s.lookByKind?.[kind]?.glue?.type ?? s.look.glue.type;
}

describe('precedence of skill and glue type: piece > project default > font > style per kind > style', () => {
  const OWN_SKILL = 0.13;
  const OWN_GLUE: GlueTypeId = 'rubber-cement';
  const DEF_SKILL = 0.9;
  const DEF_GLUE: GlueTypeId = 'spray';

  it('every style x kind x (default or not) x (custom or not)', () => {
    for (const s of STYLES) {
      for (const kind of KINDS) {
        const follows = followsPieceDefaults(kind);
        for (const pd of [undefined, { skill: DEF_SKILL }, { glueType: DEF_GLUE }, { skill: DEF_SKILL, glueType: DEF_GLUE }] as (PieceDefaults | undefined)[]) {
          for (const own of [false, true]) {
            const layer = { kind, seed: SEED, look: (own ? { cut: { skill: OWN_SKILL }, glue: { type: OWN_GLUE } } : {}) as LookOverrides };
            const got = resolveLook({ styleId: s.id, pieceDefaults: pd }, layer);
            const wantSkill = own ? OWN_SKILL : follows && pd?.skill !== undefined ? pd.skill : styleSkill(s.id, kind);
            const wantGlue = own ? OWN_GLUE : follows && pd?.glueType !== undefined ? pd.glueType : styleGlue(s.id, kind);
            const tag = `${s.id} ${kind} pd=${JSON.stringify(pd)} own=${own}`;
            expect(got.cut.skill, tag).toBe(wantSkill);
            expect(got.glue.type, tag).toBe(wantGlue);
          }
        }
      }
    }
  });

  it('the project default beats the style per-kind value: Diorama shapes use foam pads until a default says otherwise', () => {
    const shape = { kind: 'shape' as const, seed: SEED, look: {} };
    expect(resolveLook({ styleId: 'diorama' }, shape).glue.type).toBe('foam-pads');
    expect(resolveLook({ styleId: 'diorama', pieceDefaults: { glueType: 'glue-stick' } }, shape).glue.type).toBe('glue-stick');
    // the other way round: a default of foam pads reaches every kind (Cut & Glue lettering and pictures too)
    for (const kind of DEFAULT_FOLLOWING_KINDS) {
      expect(resolveLook({ styleId: 'cutglue', pieceDefaults: { glueType: 'foam-pads' } }, { kind, seed: SEED, look: {} }).glue.type).toBe('foam-pads');
    }
    // kindergarten shapes glue with white glue by their per-kind look; a default of Loose beats it
    expect(resolveLook({ styleId: 'kindergarten' }, shape).glue.type).toBe('pva');
    expect(resolveLook({ styleId: 'kindergarten', pieceDefaults: { glueType: 'none' } }, shape).glue.type).toBe('none');
  });

  it('only skill and glue type change, and with the skill the grade of paper and glue; everything else is exactly the style\'s', () => {
    for (const s of STYLES) {
      for (const kind of DEFAULT_FOLLOWING_KINDS) {
        const base = resolveLook({ styleId: s.id }, { kind, seed: SEED, look: {} });
        const withPd = resolveLook({ styleId: s.id, pieceDefaults: { skill: 0.33, glueType: 'hot-glue' } }, { kind, seed: SEED, look: {} });
        expect({ ...withPd.cut, skill: 0 }).toEqual({ ...base.cut, skill: 0 });
        const graded = applyMaterials(base, 0.33, base.cut.skill);
        expect(withPd.paper).toEqual(graded.paper);
        expect({ ...withPd.glue, type: 'x' }).toEqual({ ...graded.glue, type: 'x' });
        const glueOnly = resolveLook({ styleId: s.id, pieceDefaults: { glueType: 'hot-glue' } }, { kind, seed: SEED, look: {} });
        expect(glueOnly.paper).toEqual(base.paper);
        expect({ ...glueOnly.glue, type: 'x' }).toEqual({ ...base.glue, type: 'x' });
      }
    }
  });

  it('the seed rule is unchanged: the layer seed unless the piece stores a cut seed', () => {
    const pd = { skill: 0.2 };
    expect(resolveLook({ styleId: 'zine', pieceDefaults: pd }, { kind: 'image', seed: 99, look: {} }).cut.seed).toBe(99);
    expect(resolveLook({ styleId: 'zine', pieceDefaults: pd }, { kind: 'image', seed: 99, look: { cut: { seed: 5 } } }).cut.seed).toBe(5);
  });

  it('applyPieceDefaults never mutates the style data or its input, and returns the input when nothing changes', () => {
    const style = getStyle('diorama');
    const snap = JSON.stringify(style);
    const out = applyPieceDefaults(style.look, { skill: 0.1, glueType: 'pva' });
    expect(out).not.toBe(style.look);
    expect(out.cut.skill).toBe(0.1);
    expect(out.glue.type).toBe('pva');
    expect(JSON.stringify(style)).toBe(snap);
    expect(applyPieceDefaults(style.look, undefined)).toBe(style.look);
    expect(applyPieceDefaults(style.look, {})).toBe(style.look);
    expect(applyPieceDefaults(style.look, { skill: style.look.cut.skill, glueType: style.look.glue.type })).toBe(style.look);
  });

  it('tape and glue layers never read the defaults', () => {
    for (const kind of ['tape', 'glue'] as const) {
      const a = resolveLook({ styleId: 'zine', pieceDefaults: { skill: 0.01, glueType: 'none' } }, { kind, seed: SEED, look: {} });
      const b = resolveLook({ styleId: 'zine' }, { kind, seed: SEED, look: {} });
      expect(a).toEqual(b);
    }
  });
});

describe('the font suggestion never beats a project default', () => {
  const fontLook: LookOverrides = { cut: { tool: 'knife', skill: 0.2 }, glue: { type: 'pva', amount: 0.2 } };
  const base = resolveLook({ styleId: 'cutglue' }, { kind: 'text', seed: SEED, look: {} });

  it('without a project default the font applies where the piece has no own value', () => {
    const l = withDefaults(base, fontLook, {});
    expect(l.cut.skill).toBe(0.2);
    expect(l.glue.type).toBe('pva');
    // the piece wins over the font (the builder's base look already carries the piece's own value)
    const own: LookOverrides = { cut: { skill: 0.9 } };
    const ownBase = resolveLook({ styleId: 'cutglue' }, { kind: 'text', seed: SEED, look: own });
    expect(withDefaults(ownBase, fontLook, own).cut.skill).toBe(0.9);
  });

  it('a project default beats the font for that field only', () => {
    const withPd = resolveLook({ styleId: 'cutglue', pieceDefaults: { skill: 0.8 } }, { kind: 'text', seed: SEED, look: {} });
    const l = withDefaults(withPd, fontLook, {}, { skill: 0.8 });
    expect(l.cut.skill).toBe(0.8); // the default
    expect(l.cut.tool).toBe('knife'); // the font's other fields still apply
    expect(l.glue.type).toBe('pva'); // glue type is not defaulted: the font applies
    expect(l.glue.amount).toBe(0.2);
    const both = withDefaults(base, fontLook, {}, { skill: 0.8, glueType: 'none' });
    expect(both.glue.type).toBe(base.glue.type);
  });

  it('withoutDefaultedFields returns the same object when nothing is dropped and never mutates', () => {
    expect(withoutDefaultedFields(fontLook, undefined)).toBe(fontLook);
    expect(withoutDefaultedFields(fontLook, {})).toBe(fontLook);
    expect(withoutDefaultedFields(undefined, { skill: 1 })).toBeUndefined();
    const snap = JSON.stringify(fontLook);
    expect(withoutDefaultedFields(fontLook, { skill: 0.5 })).toEqual({ cut: { tool: 'knife' }, glue: { type: 'pva', amount: 0.2 } });
    expect(withoutDefaultedFields(fontLook, { glueType: 'none' })).toEqual({ cut: { tool: 'knife', skill: 0.2 }, glue: { amount: 0.2 } });
    expect(JSON.stringify(fontLook)).toBe(snap);
  });

  it('SAFETY NET: no font in the registry suggests a skill or a glue type (the guard above is not needed today)', () => {
    for (const f of FONTS) {
      expect(f.look?.cut?.skill, `${f.id} cut.skill`).toBeUndefined();
      expect(f.look?.glue?.type, `${f.id} glue.type`).toBeUndefined();
    }
  });
});

describe('style helpers', () => {
  it('styleDefaultOf gives the style\'s own value, base or per kind', () => {
    for (const s of STYLES) {
      expect(styleDefaultOf(s.id, 'skill')).toBe(s.look.cut.skill);
      expect(styleDefaultOf(s.id, 'glueType')).toBe(s.look.glue.type);
      for (const kind of KINDS) {
        expect(styleDefaultOf(s.id, 'skill', kind), `${s.id} ${kind}`).toBe(styleSkill(s.id, kind));
        expect(styleDefaultOf(s.id, 'glueType', kind), `${s.id} ${kind}`).toBe(styleGlue(s.id, kind));
      }
    }
    expect(styleDefaultOf('no-such-style', 'glueType')).toBe(getStyle('cutglue').look.glue.type);
  });

  it('says which styles differ per kind', () => {
    expect(styleDefaultVariesByKind('cutglue', 'glueType')).toBe(false);
    expect(styleDefaultVariesByKind('cutglue', 'skill')).toBe(false);
    expect(styleDefaultVariesByKind('kindergarten', 'glueType')).toBe(true); // shapes: white glue
    expect(styleDefaultVariesByKind('scrapbook', 'glueType')).toBe(true); // shapes: foam pads
    expect(styleDefaultVariesByKind('scrapbook', 'skill')).toBe(true);
    expect(styleDefaultVariesByKind('zine', 'glueType')).toBe(true); // lettering: glue stick
  });
});
