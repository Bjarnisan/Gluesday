import { describe, expect, it } from 'vitest';
import {
  beyondHumanScale, beyondPhysicsScale, convertStyleSkill, formatSkill, GOD_LIKE_PHYSICS, ladderToResearch, MASTER_LEVEL,
  researchToLadder, SKILL_LADDER, skillLabel, skillName,
} from '../skill';

describe('skill ladder', () => {
  it('has five named levels, Daycare to God-like, evenly spaced', () => {
    expect(SKILL_LADDER.map((s) => s.name)).toEqual(['Daycare', 'Kindergarten', 'Weekend crafter', 'Master paper artist', 'God-like']);
    SKILL_LADDER.forEach((s, k) => expect(s.value).toBeCloseTo(k / 4, 12));
    const all = JSON.stringify(SKILL_LADDER);
    for (const old of ['Toddler', 'Pro"', 'Preschool', 'Elementary', 'Middle school', 'Scrapbook club regular', 'Paper engineer', 'Design student', 'Professional designer', 'Art teacher']) expect(all).not.toContain(old);
  });

  it('the tooltip text of every level uses plain words: no "toddler", no "kid"', () => {
    for (const s of SKILL_LADDER) {
      expect(s.description, s.id).not.toMatch(/toddler|\bkids?\b/i);
      expect(s.description.length, s.id).toBeGreaterThan(20);
    }
    expect(SKILL_LADDER[0].description.startsWith('Very young hands: ')).toBe(true);
    // a level carries its name, value and tooltip text only (the stop chips of the panel read the full name)
    for (const s of SKILL_LADDER) expect(Object.keys(s).sort()).toEqual(['description', 'id', 'name', 'value']);
  });

  it('places the research anchors by who is cutting and round-trips below God-like', () => {
    expect(ladderToResearch(0)).toBe(0);
    expect(ladderToResearch(0.25)).toBeCloseTo(0.25, 9);
    expect(ladderToResearch(0.5)).toBeCloseTo(0.75, 9);
    expect(ladderToResearch(MASTER_LEVEL)).toBeCloseTo(1, 9);
    expect(ladderToResearch(1)).toBe(1);
    for (let s = 0; s <= MASTER_LEVEL + 1e-9; s += 0.01) expect(researchToLadder(ladderToResearch(s))).toBeCloseTo(s, 9);
    expect(convertStyleSkill(0.75)).toBe(0.5);
  });

  it('God-like: no mistakes, and slightly better than the tool physically allows; Master paper artist unchanged', () => {
    expect(beyondHumanScale(MASTER_LEVEL)).toBe(1);
    expect(beyondHumanScale(0.3)).toBe(1);
    expect(beyondHumanScale(1)).toBe(0);
    expect(beyondHumanScale(0.9)).toBeGreaterThan(0);
    expect(beyondHumanScale(0.9)).toBeLessThan(1);
    expect(beyondPhysicsScale(MASTER_LEVEL)).toBe(1);
    expect(beyondPhysicsScale(1)).toBeCloseTo(GOD_LIKE_PHYSICS, 12);
    expect(GOD_LIKE_PHYSICS).toBeGreaterThan(0.5);
    expect(GOD_LIKE_PHYSICS).toBeLessThan(1);
  });

  it('labels values with the ladder names', () => {
    expect(skillName(0.5)).toBe('Weekend crafter');
    expect(skillName(0.8)).toBe('Master paper artist');
    expect(skillLabel(0.56)).toBe('Weekend crafter +');
    expect(skillLabel(0.44)).toBe('Weekend crafter −');
    expect(skillLabel(0.52)).toBe('Weekend crafter');
    expect(formatSkill(0.5)).toBe('Weekend crafter · 50');
    expect(formatSkill(1)).toBe('God-like · 100');
  });
});
