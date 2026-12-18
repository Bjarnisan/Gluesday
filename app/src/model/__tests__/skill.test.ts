import { describe, expect, it } from 'vitest';
import { beyondHumanScale, beyondPhysicsScale, GOD_LIKE_PHYSICS, convertStyleSkill, formatSkill, ladderToResearch, researchToLadder, SKILL_CHIPS, SKILL_LADDER, skillLabel, skillName } from '../skill';

describe('skill ladder', () => {
  it('has the ten named levels, Daycare to God-like, strictly increasing', () => {
    expect(SKILL_LADDER.map((s) => s.name)).toEqual([
      'Daycare', 'Preschool', 'Kindergarten', 'Elementary school', 'Middle school',
      'Weekend crafter', 'Scrapbook club regular', 'Paper engineer', 'Master paper artist', 'God-like',
    ]);
    for (let k = 1; k < SKILL_LADDER.length; k++) expect(SKILL_LADDER[k].value).toBeGreaterThan(SKILL_LADDER[k - 1].value);
    expect(SKILL_LADDER[0].value).toBe(0);
    expect(SKILL_LADDER[9].value).toBe(1);
    // no old names anywhere
    const all = JSON.stringify(SKILL_LADDER);
    for (const old of ['Toddler', 'Pro"', 'Design student', 'Professional designer', 'Art teacher']) expect(all).not.toContain(old);
  });

  it('places the research anchors by who is cutting and round-trips below God-like', () => {
    expect(ladderToResearch(0.24)).toBeCloseTo(0.25, 9);
    expect(ladderToResearch(0.36)).toBeCloseTo(0.5, 9);
    expect(ladderToResearch(0.6)).toBeCloseTo(0.75, 9);
    expect(ladderToResearch(0.9)).toBeCloseTo(1, 9);
    expect(ladderToResearch(1)).toBe(1);
    for (let s = 0; s <= 0.9 + 1e-9; s += 0.01) expect(researchToLadder(ladderToResearch(s))).toBeCloseTo(s, 9);
    expect(convertStyleSkill(0.75)).toBe(0.6);
  });

  it('God-like: no mistakes, and slightly better than the tool physically allows; Master paper artist unchanged', () => {
    expect(beyondHumanScale(0.9)).toBe(1);
    expect(beyondHumanScale(0.5)).toBe(1);
    expect(beyondHumanScale(1)).toBe(0);
    expect(beyondHumanScale(0.95)).toBeGreaterThan(0);
    expect(beyondHumanScale(0.95)).toBeLessThan(1);
    expect(beyondPhysicsScale(0.9)).toBe(1);
    expect(beyondPhysicsScale(0.3)).toBe(1);
    expect(beyondPhysicsScale(1)).toBeCloseTo(GOD_LIKE_PHYSICS, 12);
    expect(GOD_LIKE_PHYSICS).toBeGreaterThan(0.5);
    expect(GOD_LIKE_PHYSICS).toBeLessThan(1);
  });

  it('labels values with the ladder names', () => {
    expect(skillName(0.8)).toBe('Paper engineer');
    expect(skillName(0.7)).toBe('Scrapbook club regular');
    expect(skillLabel(0.63)).toBe('Weekend crafter +');
    expect(skillLabel(0.57)).toBe('Weekend crafter −');
    expect(formatSkill(0.6)).toBe('Weekend crafter · 60');
    expect(formatSkill(1)).toBe('God-like · 100');
    expect(SKILL_CHIPS).toHaveLength(10);
    expect(SKILL_CHIPS[9].hint).toContain('God-like');
  });
});
