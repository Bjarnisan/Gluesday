import { describe, expect, it } from 'vitest';
import type { RtMaterial } from '../scene';
import { wayOf } from '../search';
import { traceWgsl } from '../shaders';
import { depthsOf, ROWS, WALKS_WGSL } from '../walks';

const paper = (transmit: number, more: Partial<RtMaterial> = {}): RtMaterial => ({ color: [1, 1, 1], transmit, thicknessMm: 0.2, matter: 'plain', ...more }) as unknown as RtMaterial;

describe('walks made ahead', () => {
  it('are made for every depth of paper on the card once, and never for more than there is room for', () => {
    expect(depthsOf([paper(0.1), paper(0.1), paper(0.2), paper(0)]).map((d) => +d.toFixed(3))).toEqual([12, 5.333, 24]);
    expect(depthsOf([{ ...paper(0.1), matter: undefined } as RtMaterial, paper(0.1, { matter: 'glue-dry' })])).toEqual([]);
    expect(depthsOf(Array.from({ length: 40 }, (_, i) => paper(0.04 + i * 0.01))).length).toBe(ROWS);
  });

  it('go the very steps of the walk in the photo', () => {
    const photo = traceWgsl('photo');
    for (const step of ['let s = -log(1.0 - walkRand()); let to = q + d * s;', 'let c = 2.0 * walkRand() - 1.0; let t = 2.0 * PI * walkRand();', 'd = vec3f(sqrt(max(0.0, 1.0 - c * c)) * vec2f(cos(t), sin(t)), c);', 'let k = -q.z / d.z; way += k; q += d * k;', 'let c0 = sqrt(walkRand()); let t0 = 2.0 * PI * walkRand();']) {
      expect(photo).toContain(step);
      expect(WALKS_WGSL).toContain(step);
    }
    const rand = /fn walkRand\(\)[^\n]*/.exec(photo)![0];
    expect(WALKS_WGSL).toContain(rand);
  });

  it('are used in photos, never in the live view', () => {
    expect(wayOf('photo')).toBe('ahead');
    expect(wayOf('live')).toBe('new');
    expect(traceWgsl('photo')).not.toContain('readyWalk');
    expect(traceWgsl('photo', undefined, 'ahead')).toContain('let ready = readyWalk(deep);');
    expect(traceWgsl('live', undefined, 'ahead')).toBe(traceWgsl('live'));
  });
});
