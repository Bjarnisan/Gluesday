/** SKL-70: the hand-wander tables per skill level (model/handWander.ts). */
import { describe, expect, it } from 'vitest';
import { WANDER_TABLE, WANDER_TOOLS, handWander, type WanderTool } from '../handWander';
import { SKILL_LADDER, ladderToResearch } from '../skill';
import { legacyToolRegionParams } from '../../cut/toolRegion';

describe('handWander tables (SKL-70)', () => {
  it('one row per ladder stop for every non-scissors tool', () => {
    expect(WANDER_TOOLS.slice().sort()).toEqual(['burned', 'deckle', 'folded', 'knife', 'laser', 'pinking', 'torn']);
    for (const t of WANDER_TOOLS) expect(WANDER_TABLE[t], t).toHaveLength(SKILL_LADDER.length);
  });

  it('matches the frozen pre-v2 region tables at Daycare .. Master paper artist (roughness 0, a wide margin)', () => {
    for (const t of WANDER_TOOLS) {
      SKILL_LADDER.slice(0, 4).forEach((stop, i) => {
        const legacy = legacyToolRegionParams(t as WanderTool, ladderToResearch(stop.value), 0, 10, false);
        const row = WANDER_TABLE[t][i];
        expect(row.unevenMm * 0.6, `${t} ${stop.name} mm`).toBeCloseTo(legacy.unevenMm, 3);
        expect(row.unevenBias, `${t} ${stop.name} bias`).toBeCloseTo(legacy.unevenBias ?? 0, 3);
      });
    }
  });

  it('never grows with skill, and God-like wanders not at all', () => {
    for (const t of WANDER_TOOLS) {
      const rows = WANDER_TABLE[t];
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i].unevenMm, t).toBeLessThanOrEqual(rows[i - 1].unevenMm);
        expect(rows[i].unevenBias, t).toBeLessThanOrEqual(rows[i - 1].unevenBias);
      }
      expect(rows[rows.length - 1]).toEqual({ unevenMm: 0, unevenBias: 0 });
    }
  });

  it('the Daycare hand wanders more than the Master hand for every tool except laser, which never wanders', () => {
    for (const t of WANDER_TOOLS) {
      if (t === 'laser') expect(WANDER_TABLE[t].every((r) => r.unevenMm === 0 && r.unevenBias === 0)).toBe(true);
      else expect(WANDER_TABLE[t][0].unevenMm, t).toBeGreaterThan(WANDER_TABLE[t][3].unevenMm * 4);
    }
  });

  it('handWander hits the rows on the stops, interpolates between them and clamps outside 0..1', () => {
    for (const t of WANDER_TOOLS) {
      SKILL_LADDER.forEach((s, i) => {
        const w = handWander(t, s.value);
        expect(w.unevenMm, `${t} ${s.name}`).toBeCloseTo(WANDER_TABLE[t][i].unevenMm, 9);
        expect(w.unevenBias, `${t} ${s.name}`).toBeCloseTo(WANDER_TABLE[t][i].unevenBias, 9);
      });
      expect(handWander(t, -1)).toEqual(WANDER_TABLE[t][0]);
      expect(handWander(t, 2)).toEqual(WANDER_TABLE[t][4]);
    }
    const mid = handWander('torn', 0.125).unevenMm;
    expect(mid).toBeCloseTo((WANDER_TABLE.torn[0].unevenMm + WANDER_TABLE.torn[1].unevenMm) / 2, 6);
  });
});
