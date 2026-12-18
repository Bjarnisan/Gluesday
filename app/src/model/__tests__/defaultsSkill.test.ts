/**
 * The skill seam of the new-card defaults (model/defaultsSkill.ts, model/styleIds.ts, styleCaptureFor in
 * model/captureStyles.ts): render defaults design section C, gate G12. Every number in the C.2 and C.3 tables is
 * checked at the five ladder levels (read from SKILL_LADDER) and at each style's own skill.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CAPTURE, activeBlocks } from '../capture';
import {
  DEFAULTS_ANCHOR_SKILL,
  GENERIC_NUDGE_FIELDS,
  NUDGE_FIELDS,
  SKILL_NUDGES,
  captureDefaults,
  defaultsSkill,
  nudge,
  round3,
  type NudgeField,
} from '../defaultsSkill';
import { DEFAULT_STYLE_ID, STYLE_IDS, STYLE_SKILL, type StyleId } from '../styleIds';
import { STYLE_CAPTURE, STYLE_CAPTURE_SPEC, styleCapture, styleCaptureFor } from '../captureStyles';
import { SKILL_LADDER } from '../skill';
import type { CaptureSettings } from '../types';

/** The five named levels, from the ladder (the code is the source of truth). */
const LEVELS = SKILL_LADDER.map((s) => s.value);
const MIDPOINTS = [0.125, 0.375, 0.625, 0.875];
const GRID = Array.from({ length: 101 }, (_, i) => i / 100);

const read = (c: CaptureSettings, f: NudgeField): number => {
  const [b, k] = f.split('.') as [keyof CaptureSettings, string];
  return (c[b] as unknown as Record<string, number>)[k];
};

describe('style ids and skills (one table)', () => {
  it('STYLE_SKILL holds every style on the ladder (design B.2)', () => {
    expect(STYLE_SKILL).toEqual({
      cutglue: 0.5, kindergarten: 0.25, zine: 0.4, rustic: 0.425, cartoon: 0.475, tissue: 0.475,
      scrapbook: 0.55, diorama: 0.63, matisse: 0.65, silhouette: 0.72, victorian: 0.75,
    });
    expect(STYLE_IDS[0]).toBe('cutglue');
    expect(DEFAULT_STYLE_ID).toBe('cutglue');
    expect([...STYLE_IDS].sort()).toEqual(Object.keys(STYLE_SKILL).sort());
  });

  it('defaultsSkill: the style skill, the default style for unknown ids, clamped and rounded', () => {
    for (const id of STYLE_IDS) expect(defaultsSkill({ styleId: id }), id).toBe(STYLE_SKILL[id]);
    expect(defaultsSkill({ styleId: 'no-such-style' })).toBe(STYLE_SKILL[DEFAULT_STYLE_ID]);
    // the maker field is reserved for the skill mixer: ignored today
    expect(defaultsSkill({ styleId: 'diorama', maker: { overall: 0 } })).toBe(STYLE_SKILL.diorama);
    for (const id of STYLE_IDS) {
      const v = defaultsSkill({ styleId: id });
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(round3(v)).toBe(v);
    }
  });

  it('round3 rounds ties the same way every time', () => {
    expect(round3(0.0005)).toBe(0.001);
    expect(round3(0.1235)).toBe(0.124);
    expect(round3(0.2 + 0.1)).toBe(0.3);
    expect(round3(0.1076)).toBe(0.108);
  });

  it('DEFAULTS_ANCHOR_SKILL is the Weekend crafter level of the ladder', () => {
    expect(DEFAULTS_ANCHOR_SKILL).toBe(SKILL_LADDER.find((s) => s.id === 'weekend')!.value);
    expect(DEFAULTS_ANCHOR_SKILL).toBe(0.5);
    expect(LEVELS).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
});

describe('nudge table C.2 (generic blocks)', () => {
  it('slopes and clamps', () => {
    expect(SKILL_NUDGES).toEqual({
      'camera.noise': { slope: -0.2, lo: 0.05, hi: 0.3 },
      'camera.vignette': { slope: -0.2, lo: 0.03, hi: 0.3 },
      'camera.glow': { slope: -0.08, lo: 0.06, hi: 0.2 },
      'camera.lens': { slope: -0.08, lo: 0.04, hi: 0.12 },
      'phone.processing': { slope: -0.1, lo: 0.15, hi: 0.3 },
      'phone.lowLight': { slope: -0.08, lo: 0, hi: 0.15 },
      'phone.vignette': { slope: -0.08, lo: 0, hi: 0.15 },
      'film.grain': { slope: -0.16, lo: 0.25, hi: 0.55 },
      'film.vignette': { slope: -0.16, lo: 0.1, hi: 0.45 },
      'scanner.dust': { slope: -0.12, lo: 0.03, hi: 0.2 },
      'scanner.noise': { slope: -0.08, lo: 0.05, hi: 0.3 },
      'clean.vignette': { slope: -0.04, lo: 0, hi: 0.06 },
      'clean.grain': { slope: -0.04, lo: 0, hi: 0.06 },
    });
    expect(GENERIC_NUDGE_FIELDS).toEqual(NUDGE_FIELDS.filter((f) => !f.startsWith('clean.')));
    expect(GENERIC_NUDGE_FIELDS).toHaveLength(11);
  });

  // Daycare 0 / Kindergarten .25 / Weekend crafter .5 / Master paper artist .75 / God-like 1
  const C2: Record<Exclude<NudgeField, 'clean.vignette' | 'clean.grain'>, number[]> = {
    'camera.noise': [0.3, 0.25, 0.2, 0.15, 0.1],
    'camera.vignette': [0.3, 0.25, 0.2, 0.15, 0.1],
    'camera.glow': [0.19, 0.17, 0.15, 0.13, 0.11],
    'camera.lens': [0.12, 0.12, 0.1, 0.08, 0.06],
    'phone.processing': [0.3, 0.275, 0.25, 0.225, 0.2],
    'phone.lowLight': [0.14, 0.12, 0.1, 0.08, 0.06],
    'phone.vignette': [0.14, 0.12, 0.1, 0.08, 0.06],
    'film.grain': [0.53, 0.49, 0.45, 0.41, 0.37],
    'film.vignette': [0.38, 0.34, 0.3, 0.26, 0.22],
    'scanner.dust': [0.16, 0.13, 0.1, 0.07, 0.04],
    'scanner.noise': [0.19, 0.17, 0.15, 0.13, 0.11],
  };

  it('every generic value at the five levels', () => {
    for (const [f, want] of Object.entries(C2) as [NudgeField, number[]][]) {
      LEVELS.forEach((s, i) => expect(read(captureDefaults(s), f), `${f} @ ${s}`).toBeCloseTo(want[i], 3));
    }
  });

  it('captureDefaults(Weekend crafter) deep-equals DEFAULT_CAPTURE; generic Clean stays 0 / 0', () => {
    expect(captureDefaults(DEFAULTS_ANCHOR_SKILL)).toEqual(DEFAULT_CAPTURE);
    for (const s of [...GRID, ...MIDPOINTS]) expect(captureDefaults(s).clean, `${s}`).toEqual({ vignette: 0, grain: 0 });
  });

  it('every value on the 0.01 grid (and the midpoints) stays in its clamp; lower skill is never cleaner', () => {
    for (const f of GENERIC_NUDGE_FIELDS) {
      const { lo, hi } = SKILL_NUDGES[f];
      let prev = Infinity;
      for (const s of [...GRID]) {
        const v = read(captureDefaults(s), f);
        expect(v, `${f} @ ${s}`).toBeGreaterThanOrEqual(lo);
        expect(v, `${f} @ ${s}`).toBeLessThanOrEqual(hi);
        expect(v, `${f} @ ${s}: monotone`).toBeLessThanOrEqual(prev + 1e-9);
        prev = v;
      }
      for (const s of MIDPOINTS) {
        const v = read(captureDefaults(s), f);
        expect(v >= lo && v <= hi, `${f} @ ${s}`).toBe(true);
      }
    }
  });

  it('nudge = clamp(round3(anchor + slope (s - s0)))', () => {
    expect(nudge('camera.noise', 0.2, 0, 0.5)).toBe(0.3);
    expect(nudge('camera.noise', 0.2, 1, 0.5)).toBe(0.1);
    expect(nudge('camera.lens', 0.1, 0, 0.5)).toBe(0.12); // clamped (0.14)
    expect(nudge('scanner.noise', 0.05, 1, 0.72)).toBe(0.05); // clamped (0.028)
  });

  it('deterministic: two calls give equal JSON (and the same shared object)', () => {
    for (const s of [...LEVELS, ...MIDPOINTS, 0.33]) {
      expect(JSON.stringify(captureDefaults(s))).toBe(JSON.stringify(captureDefaults(s)));
      expect(captureDefaults(s)).toBe(captureDefaults(s));
      for (const id of STYLE_IDS) expect(JSON.stringify(styleCaptureFor(id, s))).toBe(JSON.stringify(styleCaptureFor(id, s)));
    }
    // the memo is keyed by the rounded value
    expect(captureDefaults(0.5)).toBe(captureDefaults(0.5000001));
  });
});

describe('style anchors along the ladder (C.3)', () => {
  // [Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like, own skill]
  const C3: Partial<Record<StyleId, Partial<Record<NudgeField, number[]>>>> = {
    cutglue: {
      'camera.noise': [0.25, 0.2, 0.15, 0.1, 0.05, 0.15],
      'camera.vignette': [0.22, 0.17, 0.12, 0.07, 0.03, 0.12],
      'camera.glow': [0.16, 0.14, 0.12, 0.1, 0.08, 0.12],
      'camera.lens': [0.12, 0.1, 0.08, 0.06, 0.04, 0.08],
    },
    diorama: {
      'camera.noise': [0.3, 0.276, 0.226, 0.176, 0.126, 0.2],
      'camera.vignette': [0.3, 0.3, 0.276, 0.226, 0.176, 0.25],
      'camera.glow': [0.2, 0.18, 0.16, 0.14, 0.12, 0.15],
      'camera.lens': [0.12, 0.12, 0.11, 0.09, 0.07, 0.1],
    },
    matisse: {
      'camera.noise': [0.25, 0.2, 0.15, 0.1, 0.05, 0.12],
      'camera.vignette': [0.23, 0.18, 0.13, 0.08, 0.03, 0.1],
      'camera.glow': [0.172, 0.152, 0.132, 0.112, 0.092, 0.12],
      'camera.lens': [0.12, 0.112, 0.092, 0.072, 0.052, 0.08],
    },
    cartoon: {
      'clean.vignette': [0.049, 0.039, 0.029, 0.019, 0.009, 0.03],
      'clean.grain': [0.049, 0.039, 0.029, 0.019, 0.009, 0.03],
    },
    kindergarten: {
      'phone.processing': [0.275, 0.25, 0.225, 0.2, 0.175, 0.25],
      'phone.lowLight': [0.07, 0.05, 0.03, 0.01, 0, 0.05],
      'phone.vignette': [0.12, 0.1, 0.08, 0.06, 0.04, 0.1],
    },
    zine: {
      'scanner.noise': [0.232, 0.212, 0.192, 0.172, 0.152, 0.2],
      'scanner.dust': [0.198, 0.168, 0.138, 0.108, 0.078, 0.15],
    },
    scrapbook: {
      'film.grain': [0.488, 0.448, 0.408, 0.368, 0.328, 0.4],
      'film.vignette': [0.388, 0.348, 0.308, 0.268, 0.228, 0.3],
    },
    victorian: {
      'film.grain': [0.47, 0.43, 0.39, 0.35, 0.31, 0.35],
      'film.vignette': [0.42, 0.38, 0.34, 0.3, 0.26, 0.3],
    },
    rustic: {
      'film.grain': [0.518, 0.478, 0.438, 0.398, 0.358, 0.45],
      'film.vignette': [0.418, 0.378, 0.338, 0.298, 0.258, 0.35],
    },
    silhouette: {
      'scanner.noise': [0.108, 0.088, 0.068, 0.05, 0.05, 0.05],
      'scanner.dust': [0.146, 0.116, 0.086, 0.056, 0.03, 0.06],
    },
    tissue: {
      'scanner.noise': [0.138, 0.118, 0.098, 0.078, 0.058, 0.1],
      'scanner.dust': [0.157, 0.127, 0.097, 0.067, 0.037, 0.1],
    },
  };

  it('covers every style, and every nudged anchor of the active block', () => {
    expect(Object.keys(C3).sort()).toEqual([...STYLE_IDS].sort());
    for (const id of STYLE_IDS) {
      const spec = STYLE_CAPTURE_SPEC[id];
      const anchors = Object.keys((spec.over as Record<string, Record<string, unknown>>)[spec.mode] ?? {})
        .map((k) => `${spec.mode}.${k}`)
        .filter((f) => f in SKILL_NUDGES);
      expect(anchors.sort(), id).toEqual(Object.keys(C3[id]!).sort());
    }
  });

  it('every anchor row at the five levels and at the style own skill', () => {
    for (const id of STYLE_IDS) {
      for (const [f, want] of Object.entries(C3[id]!) as [NudgeField, number[]][]) {
        [...LEVELS, STYLE_SKILL[id]].forEach((s, i) => expect(read(styleCaptureFor(id, s), f), `${id} ${f} @ ${s}`).toBeCloseTo(want[i], 3));
      }
    }
  });

  it("STYLE_CAPTURE is each style at its own skill; styleCapture(id) is that same object", () => {
    for (const id of STYLE_IDS) {
      expect(STYLE_CAPTURE[id], id).toBe(styleCaptureFor(id, STYLE_SKILL[id]));
      expect(styleCapture(id), id).toBe(STYLE_CAPTURE[id]);
      expect(STYLE_CAPTURE[id].mode, id).toBe(STYLE_CAPTURE_SPEC[id].mode);
    }
    expect(styleCapture('no-such-style')).toBe(STYLE_CAPTURE[DEFAULT_STYLE_ID]);
    expect(styleCaptureFor('no-such-style', 0.25)).toBe(styleCaptureFor(DEFAULT_STYLE_ID, 0.25));
  });

  it("inactive blocks of a style's capture are the generic blocks at that skill", () => {
    for (const id of STYLE_IDS) {
      for (const s of LEVELS) {
        const c = styleCaptureFor(id, s);
        const g = captureDefaults(s);
        const active = new Set<string>(activeBlocks(c));
        for (const b of ['camera', 'phone', 'film', 'scanner', 'clean'] as const) if (!active.has(b)) expect(c[b], `${id} ${b} @ ${s}`).toEqual(g[b]);
      }
    }
  });

  it('every nudged value of every style on the 0.01 grid stays in its clamp', () => {
    for (const id of STYLE_IDS) {
      for (const s of GRID) {
        const c = styleCaptureFor(id, s);
        for (const f of NUDGE_FIELDS) {
          if (f.startsWith('clean.') && c.mode !== 'clean') continue;
          const v = read(c, f);
          expect(v >= SKILL_NUDGES[f].lo - 1e-9 && v <= SKILL_NUDGES[f].hi + 1e-9, `${id} ${f} @ ${s} = ${v}`).toBe(true);
        }
      }
    }
  });

  it('skill never changes blur, focus, flash, white balance or the look itself (C.4)', () => {
    const fixed = (c: CaptureSettings) =>
      JSON.stringify([
        c.mode, c.whiteBalance, c.camera.depthOfField, c.camera.focus, c.camera.flash, c.camera.body, c.camera.megapixels, c.camera.jpeg,
        c.phone.flash, c.phone.handheld, c.film.flash, c.film.halation, c.film.fade, c.film.format, c.film.stock, c.film.push,
        c.scanner.depthBlur, c.scanner.kind, c.scanner.sharpening, c.vhs, c.crt, c.render, c.retro, c.antique,
      ]);
    for (const id of STYLE_IDS) {
      const own = fixed(STYLE_CAPTURE[id]);
      for (const s of GRID) expect(fixed(styleCaptureFor(id, s)), `${id} @ ${s}`).toBe(own);
    }
    const g = fixed(DEFAULT_CAPTURE);
    for (const s of GRID) expect(fixed(captureDefaults(s)), `generic @ ${s}`).toBe(g);
  });
});
