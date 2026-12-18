/**
 * Simple is independent of the skill ladder (docs/SIMPLE_INTERFACE.md section 1 rule 1, G13): the ladder (Daycare ...
 * God-like) is never gated, and what Simple shows is a function of the declarations and the switch only. Extend
 * noGating.test.ts with the same rule when the skill lane creates it.
 */
import { describe, expect, it } from 'vitest';
import { CONTROL_LEVELS, INTERFACE_LEVELS, effectiveTier, isShown } from '../levels';
import { SKILL_LADDER } from '../../../model/skill';
import { readFolder } from './nodeFs';

/** Code of a file without its comments (the docs may name the ladder; the code may not). */
const code = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('Simple does not depend on the skill ladder', () => {
  it('the five skill names exist (the table below is not empty by accident)', () => {
    expect(SKILL_LADDER.map((s) => s.name)).toEqual(['Daycare', 'Kindergarten', 'Weekend crafter', 'Master paper artist', 'God-like']);
  });

  it('nothing in the level kit imports the skill model or the project store, or even says a skill name in code', async () => {
    const files = await readFolder('ui/level');
    expect(files.length).toBeGreaterThanOrEqual(12);
    const bad: string[] = [];
    for (const [path, text] of files) {
      const c = code(text);
      if (/from\s*['"][^'"]*model\/skill['"]/.test(c)) bad.push(`${path}: imports model/skill`);
      if (/\bSKILL_LADDER\b|\bcut\.skill\b|ladderToResearch|\bskillScales\b/.test(c)) bad.push(`${path}: reads the skill`);
      for (const s of SKILL_LADDER) if (c.includes(s.name) || c.includes(`'${s.id}'`)) bad.push(`${path}: names the skill "${s.name}"`);
    }
    expect(bad).toEqual([]);
  });

  it('the deciding functions take no skill: only the declaration, the escapes, the level and the peek', () => {
    expect(effectiveTier.length).toBe(2);
    expect(isShown.length).toBe(3);
  });

  it('the Simple set is the same for the five skill names (a skill name is not an input)', () => {
    const simpleSet = (_skill: string) => {
      const out: string[] = [];
      for (const declared of CONTROL_LEVELS) for (const changed of [false, true]) for (const keepWhen of [false, true]) {
        if (isShown(effectiveTier(declared, { changed, keepWhen }), 'simple', false)) out.push(`${declared}/${changed}/${keepWhen}`);
      }
      return out;
    };
    const first = simpleSet(SKILL_LADDER[0].name);
    expect(first.length).toBeGreaterThan(0);
    for (const s of SKILL_LADDER) expect(simpleSet(s.name), s.name).toEqual(first);
    // and the interface levels are exactly two, neither of them a skill word
    expect(INTERFACE_LEVELS).toEqual(['simple', 'all']);
  });
});
