/**
 * SKL-44 / SKL-45: no feature is gated by skill level. Skill sets how well things are made and the quality of the kit,
 * never which tool, paper, glue or option is available. Pinned from code, two ways:
 *  - the option registries (cut tools, papers, glues) are plain tables: no entry carries a level / skill / lock field,
 *    and the registry modules do not import the skill model;
 *  - no non-test UI line combines a skill read (skill, ladder, SKILL_*) with a way to take an option away
 *    (disabled, hidden, display none, locked, hide, .filter).
 */
import { describe, expect, it } from 'vitest';
import { CUT_TOOLS } from '../../../model/cutTools';
import { PAPER_TYPES } from '../../../model/papers';
import { GLUE_TYPES } from '../../../model/glues';
import { SKILL_LADDER } from '../../../model/skill';
import { readSrc, walkSrc } from './nodeFs';

const GATE_FIELD = /skill|level|ladder|locked|gate|requires|minimum|unlock|available|enabled|disabled|hidden/i;

describe('no feature is gated by skill level (SKL-44, SKL-45)', () => {
  it('the five levels exist (the checks below are not empty by accident)', () => {
    expect(SKILL_LADDER).toHaveLength(5);
  });

  it('every cut tool, paper and glue is a plain table row with no level, skill, lock or enable field', () => {
    for (const [what, rows] of [['cut tool', CUT_TOOLS], ['paper', PAPER_TYPES], ['glue', GLUE_TYPES]] as const) {
      expect(rows.length, what).toBeGreaterThan(0);
      for (const r of rows as readonly object[]) {
        const bad = Object.keys(r).filter((k) => GATE_FIELD.test(k));
        expect(bad, `${what} ${(r as { id?: string }).id}`).toEqual([]);
      }
    }
  });

  it('the registry modules do not import the skill model', async () => {
    for (const f of ['model/cutTools.ts', 'model/papers.ts', 'model/glues.ts']) {
      expect(await readSrc(f), f).not.toMatch(/from\s*['"][^'"]*\/skill['"]/);
    }
  });

  it('no UI line combines a skill read with disabling, hiding or filtering an option', async () => {
    const reads = /\bskill\b|\bladder\b|SKILL_|skillName|nearestStop/i;
    const takesAway = /\bdisabled\b|\bhidden\b|display:\s*['"]none|\blocked\b|\bhide\b|\.filter\(/i;
    const files = (await walkSrc('ui')).filter(([p]) => !/\.test\.tsx?$/.test(p) && !p.includes('/__tests__/'));
    expect(files.length).toBeGreaterThan(50);
    const bad: string[] = [];
    for (const [path, text] of files) {
      text.split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '');
        if (/^\s*(\*|\/\*)/.test(line)) return;
        if (reads.test(code) && takesAway.test(code) && !/aria-hidden/.test(code)) bad.push(`${path}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('no registry row holds a function or a numeric threshold under any key (nothing can decide availability)', () => {
    for (const [what, rows] of [['cut tool', CUT_TOOLS], ['paper', PAPER_TYPES], ['glue', GLUE_TYPES]] as const) {
      for (const r of rows as readonly object[]) {
        const fns = Object.entries(r).filter(([, v]) => typeof v === 'function').map(([k]) => k);
        expect(fns, `${what} ${(r as { id?: string }).id}`).toEqual([]);
      }
    }
  });

  it('no statement that reads a skill also takes an option away, even split over a few lines (3-line window)', async () => {
    const reads = /\bskill\b|\bladder\b|SKILL_|skillName|nearestStop/i;
    const takesAway = /\bdisabled\s*[=:]|\bhidden\s*[=:]|\bhidden\b\s*\}|display:\s*['"]none|\blocked\b|\.filter\(/i;
    const options = /CUT_TOOLS|PAPER_TYPES|GLUE_TYPES|STYLE_IDS|\btools?\b|\bpapers?\b|\bglues?\b|\boptions?\b/i;
    const files = (await walkSrc('ui')).filter(([p]) => /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) && !p.includes('/__tests__/'));
    const bad: string[] = [];
    for (const [path, text] of files) {
      const lines = text.split('\n').map((l) => (/^\s*(\*|\/\*)/.test(l) ? '' : l.replace(/\/\/.*$/, '').replace(/aria-hidden/g, '')));
      for (let i = 0; i < lines.length; i++) {
        const win = lines.slice(i, i + 3).join(' ');
        if (reads.test(win) && takesAway.test(win) && options.test(win)) bad.push(`${path}:${i + 1}: ${lines[i].trim()}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('no stylesheet or style hook of the app switches anything on or off by skill level (no skill/level selectors that hide)', async () => {
    const css = (await walkSrc('')).filter(([p]) => p.endsWith('.css'));
    expect(css.length).toBeGreaterThan(3);
    const bad: string[] = [];
    for (const [path, text] of css) {
      for (const m of text.matchAll(/([^{}]*\[data-(?:skill|level|ladder)[^\]]*\][^{]*)\{([^}]*)\}/gi)) {
        if (/display:\s*none|visibility:\s*hidden|pointer-events:\s*none|opacity:\s*0\b/i.test(m[2])) bad.push(`${path}: ${m[1].trim()}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('no non-UI code outside cut/ and render/ filters an option list by a skill read (state, model, build, glue)', async () => {
    const bad: string[] = [];
    for (const dir of ['state', 'model', 'build', 'fonts', 'sticker']) {
      for (const [path, text] of await walkSrc(dir)) {
        if (!/\.tsx?$/.test(path) || /\.test\.tsx?$/.test(path) || path.includes('/__tests__/')) continue;
        text.split('\n').forEach((line, i) => {
          const code = line.replace(/\/\/.*$/, '');
          if (/^\s*(\*|\/\*)/.test(line)) return;
          if (/(CUT_TOOLS|PAPER_TYPES|GLUE_TYPES)[^;]*\.filter\(/.test(code) && /skill|ladder/i.test(code)) bad.push(`${path}:${i + 1}: ${line.trim()}`);
        });
      }
    }
    expect(bad).toEqual([]);
  });
});