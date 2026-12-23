import { describe, expect, it } from 'vitest';
import type { RtMaterial } from '../scene';
import { ageOf, BROWN } from './age';
import { traceWgsl } from '../shaders';
import { NATURE_FLOATS } from './nature';
import { MATTER_FLOATS, matterRows } from './table';

const sheet = (more: Partial<RtMaterial> = {}): RtMaterial => ({ color: [0.8, 0.8, 0.8], transmit: 0, thicknessMm: 0.1, roughness: 0.8, f0: 0.04, tooth: 0, matter: 'plain', ...more });

describe('old paper', () => {
  it('new paper has no age: nothing about it changes', () => {
    expect(ageOf(undefined, [0, 0, 1, 1])).toBeUndefined();
    expect(ageOf(0, [0, 0, 1, 1])).toBeUndefined();
    const row = matterRows([sheet()], ['fine']);
    expect(row[13]).toBe(0);
    expect([...row.slice(12 + NATURE_FLOATS, 16 + NATURE_FLOATS)]).toEqual([0, 0, 0, 0]);
  });
  it('tells the shader how old, and where the edges of the sheet are', () => {
    const age = ageOf(2, [-10, -4, 30, 8])!;
    expect(age).toEqual({ much: 1, at: [10, -2, 20, 6], turn: 0 });
    const row = matterRows([sheet(), sheet({ age: { ...age, much: 0.5 } })], ['fine']).slice(MATTER_FLOATS);
    expect(row[13]).toBe(0.5);
    expect([...row.slice(12 + NATURE_FLOATS, 16 + NATURE_FLOATS)]).toEqual([10, -2, 20, 6]);
  });
  it('turns brown: blue goes first, red last', () => {
    expect(BROWN[2]).toBeGreaterThan(BROWN[1]);
    expect(BROWN[1]).toBeGreaterThan(BROWN[0]);
  });
  it('shows on dyed paper and on the paper under a print, not on the ink', () => {
    const code = traceWgsl('photo', new Set());
    expect(code).toContain('let old = agedAt(M.nature.y, M.nature.z, M.seed, M.age, mm)');
    expect(code).toContain('return Dye(min(bare, vec3f(0.97)) * old, mix(ink');
    // (once: the live law is not in the photo as well)
    expect(code).not.toContain('m.old.x');
    expect(traceWgsl('live')).toContain('col *= agedAt(m.old.x');
    // (the shader's own row is as long as ours)
    const fields = /struct Matter \{([^}]*)\}/.exec(code)![1].split(/,(?![^<]*>)/).map((f) => f.trim()).filter(Boolean);
    const floats = fields.reduce((n, f) => { const many = /array<vec4f, (\d+)>/.exec(f); return n + (many ? 4 * +many[1] : f.includes('vec4f') ? 4 : 1); }, 0);
    expect(floats).toBe(MATTER_FLOATS);
  });
});