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
});