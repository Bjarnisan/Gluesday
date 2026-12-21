import { describe, expect, it } from 'vitest';
import type { Ring } from '../../geometry/polygon';
import { Rng } from '../../util/random';
import { getPaperType } from '../../model/papers';
import { knifeCutPiece } from '../knife';
import { tornCut } from '../torn';
import type { ToolContext } from '../context';
import { skillScales } from '../scale';
import { lookFor, MM } from './fixtures';

function circle(rMm: number, n = 360): Ring {
  const r = rMm * MM;
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    out.push([200 + r * Math.cos(a), 200 + r * Math.sin(a)]);
  }
  return out;
}

function ctxOf(tool: 'knife' | 'torn', ladder: number, extra: Partial<ToolContext>): ToolContext {
  const sk = skillScales(ladder);
  const look = lookFor(tool, ladder);
  return {
    pxPerMm: MM, skill: sk.r, ladder, human: sk.human, physics: sk.physics, anisotropy: 0.8, sizeMm: 40, bladeSharpness: 0.9,
    rough: 0.2, marginMm: 0, seed: 1234, rng: new Rng(1234), paper: getPaperType('kraft'), look, featureMm: 40, grainAngle: 0.3, ...extra,
  };
}

const flat = (r: { rings: Ring[] }): number[] => r.rings.flatMap((R) => R.flatMap((p) => [p[0], p[1]]));
const maxDiff = (a: number[], b: number[]): number => {
  let m = a.length === b.length ? 0 : Infinity;
  for (let i = 0; i < Math.min(a.length, b.length); i++) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
};

describe('grain pull in the cut tools', () => {
  it('knife: absent / 0 pull is byte-identical, a pull moves the edge a little', () => {
    const base = flat(knifeCutPiece([circle(20)], ctxOf('knife', 0.25, {})));
    const zero = flat(knifeCutPiece([circle(20)], ctxOf('knife', 0.25, { grainPullMm: 0 })));
    const pulled = flat(knifeCutPiece([circle(20)], ctxOf('knife', 0.25, { grainPullMm: 0.12 })));
    expect(zero).toEqual(base);
    const d = maxDiff(pulled, base);
    expect(d).toBeGreaterThan(0.01 * MM);
    expect(d).toBeLessThan(0.6 * MM);
  });
  it('torn: absent / 0 pull is byte-identical, a pull changes the tear', () => {
    const base = flat(tornCut([circle(20)], ctxOf('torn', 0.25, {})));
    const zero = flat(tornCut([circle(20)], ctxOf('torn', 0.25, { grainPullMm: 0 })));
    const pulled = flat(tornCut([circle(20)], ctxOf('torn', 0.25, { grainPullMm: 0.12 })));
    expect(zero).toEqual(base);
    expect(maxDiff(pulled, base)).toBeGreaterThan(0.01 * MM);
  });
});
