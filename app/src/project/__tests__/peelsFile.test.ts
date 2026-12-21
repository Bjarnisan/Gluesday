/**
 * Peel marks and the editing mode in the project file (DOC-079..139): they survive a real pack and unpack, garbage is repaired
 * inside normalizeProject only, an absent set is never written, and a card without them is saved exactly as before.
 */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createProject } from '../../model/factory';
import { PEEL_MAX } from '../../model/peelMarks';
import type { PeelMark, Project } from '../../model/types';
import { normalizeProject, packProject, unpackProject } from '../zip';

const mark = (o: Partial<PeelMark> = {}): PeelMark => ({ x: 12.5, y: 30, rotation: 0.4, w: 20, h: 14, kind: 'fibre-tear', strength: 0.6, seed: 123456, glue: 'pva', layerId: 'l_a', skill: 0.25, ...o });
const withPeels = (peels: unknown, extra: Partial<Project> = {}): Project => ({ ...createProject({ styleId: 'cutglue' }), ...extra, peels: peels as PeelMark[] });
const json = (bytes: Uint8Array): Record<string, unknown> => JSON.parse(strFromU8(unzipSync(bytes)['project.json']));
const load = (peels: unknown): PeelMark[] | undefined => normalizeProject(JSON.parse(JSON.stringify({ ...createProject(), peels }))).peels;

describe('peel marks in the file', () => {
  it('round trip: marks and mode are written and read back, twice', () => {
    const peels = [mark(), mark({ kind: 'residue', glue: 'glue-stick', seed: 9 }), mark({ kind: 'scar', glue: 'tape-corners', seed: 4000000000 })];
    const out = unpackProject(packProject(withPeels(peels, { editMode: 'keeps' }), []));
    expect(out.project.peels).toEqual(peels);
    expect(out.project.editMode).toBe('keeps');
    expect(out.warnings).toEqual([]);
    expect(unpackProject(packProject(out.project, [])).project.peels).toEqual(peels);
  });

  it('a card without marks is saved without the key, and loads without it', () => {
    const p = createProject({ styleId: 'cutglue' });
    const bytes = packProject(p, []);
    expect('peels' in json(bytes)).toBe(false);
    expect('peels' in unpackProject(bytes).project).toBe(false);
    expect('editMode' in unpackProject(bytes).project).toBe(false);
  });

  it('garbage entries are dropped, good ones kept', () => {
    const good = mark();
    expect(load([good, { junk: 1 }, null, 7, 'x', mark({ kind: 'weird' as never }), mark({ glue: 'none' as never }), mark({ glue: 'mystery' as never }), mark({ layerId: 5 as never })])).toEqual([good]);
  });

  it('numbers are clamped and seeds made unsigned', () => {
    const [m] = load([mark({ strength: 9, skill: -3, w: -4, h: -1, seed: -1 })])!;
    expect(m.strength).toBe(1);
    expect(m.skill).toBe(0);
    expect(m.w).toBe(0);
    expect(m.h).toBe(0);
    expect(m.seed).toBe(4294967295);
  });

  it('non-finite or missing numbers drop the entry', () => {
    const noX: Record<string, unknown> = { ...mark() };
    delete noX.x;
    expect(load([{ ...mark(), x: null }, noX, { ...mark(), rotation: 'a' }])).toBeUndefined();
    expect(normalizeProject({ ...createProject(), peels: [{ ...mark(), x: NaN }] }).peels).toBeUndefined();
  });

  it('not a list, or an empty one, leaves the key off (never an empty list)', () => {
    for (const bad of [{}, 'x', 7, null, [], [{}], { 0: mark() }]) {
      expect('peels' in normalizeProject({ ...createProject(), peels: bad }), JSON.stringify(bad)).toBe(false);
    }
  });

  it('a huge list is capped at PEEL_MAX, keeping the strongest', () => {
    const many = Array.from({ length: PEEL_MAX + 50 }, (_, i) => mark({ seed: i, strength: i < 50 ? 0.01 : 0.5 }));
    const back = load(many)!;
    expect(back.length).toBe(PEEL_MAX);
    expect(back.every((m) => m.strength === 0.5)).toBe(true);
  });

  it('a bad editMode is ignored; a hostile __proto__ key pollutes nothing', () => {
    expect('editMode' in normalizeProject({ ...createProject(), editMode: 'loud' })).toBe(false);
    const p = normalizeProject(JSON.parse(JSON.stringify(createProject()).replace(/\}$/, ',"peels":[{"__proto__":{"x":1}}]}')));
    expect(p.peels).toBeUndefined();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});
