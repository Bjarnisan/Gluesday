/**
 * Checks of the joint hot glue (the first stage, which the slow solver builds on).
 * OPEN POINT, not brought along as a failing test: on the branch exp/glue-joint the case "a pressed piece rests at its gap
 * and a rim stands outside its edge" fails (the piece stops at 0.61 mm where film's reference run reaches 0.3 mm). Pressed
 * pieces keep today's look in the program until that is solved.
 */
import { describe, expect, it } from 'vitest';
import { FLOW_CASES, type GlueCase } from '../../bench';
import { PRESS_EDGE } from '../../film/cases';
import { solveJoint, type JointResult } from '../solve';

const CELL = 0.5;
const named = (n: string): GlueCase => FLOW_CASES.find((c) => c.name === n)!;
const CASES: [GlueCase, ((x: number, y: number) => boolean) | undefined][] = [[named('line'), undefined], [named('dots'), undefined], [PRESS_EDGE, PRESS_EDGE.pressArea]];
const SKILLS: [string, number][] = [['God-like', 1], ['Weekend crafter', 0.5], ['Daycare', 0]];
const run = (c: GlueCase, area: ((x: number, y: number) => boolean) | undefined, skill: number, cell = CELL): JointResult => solveJoint(c, cell, { skill, seed: 11, pressArea: area });
const kept = (r: JointResult): number => (r.volumeOut + r.onNozzle + r.lost - r.mended) / r.volumeIn;

describe('joint hot glue', () => {
  it('keeps the volume, at every level', () => {
    for (const [c, area] of CASES)
      for (const [, skill] of SKILLS) {
        const r = run(c, area, skill);
        expect(r.volumeIn).toBeGreaterThan(20);
        expect(Math.abs(kept(r) - 1)).toBeLessThan(0.01);
        expect(Math.abs(r.mended) / r.volumeIn).toBeLessThan(0.05);
      }
  }, 120_000);

  it('gives the same bytes twice', () => {
    const a = run(CASES[1][0], undefined, 0), b = run(CASES[1][0], undefined, 0);
    expect(new Uint8Array(a.height.buffer)).toEqual(new Uint8Array(b.height.buffer));
    expect(JSON.stringify(a.strands)).toBe(JSON.stringify(b.strands));
  }, 60_000);

  it('God-like leaves no hairs and nothing between the dots', () => {
    const r = run(named('dots'), undefined, 1);
    expect(r.strands.length).toBe(0);
    let between = 0;
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) {
      const x = (i + 0.5) * r.cell;
      if (x > 21 && x < 23 && r.height[j * r.w + i] > 0) between++;
    }
    expect(between).toBe(0);
  }, 60_000);
});
