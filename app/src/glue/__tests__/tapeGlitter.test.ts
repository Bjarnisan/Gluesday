// Glitter tape (TAP-004): a kind of tape of its own, with a nick at one end, saved and opened as other tape.
import { describe, expect, it } from 'vitest';
import { TAPE_KIND_ID, tapeProfile, tapeSpec } from '../tapeLook';
import { createProject, createTapeLayer } from '../../model/factory';
import { packProject, unpackProject } from '../../project/zip';
import { tapeMatter } from '../../raytrace/matter/table';
import { TAPE_KINDS } from '../../ui/panels/toolPrefs';

const spec = (seed: number) => tapeSpec('glitter', 90, 15, '#57b6cc', 0, seed);
/** The deepest sharp step in from the line of one end, mm. */
const nick = (seed: number): number => {
  const p = tapeProfile(spec(seed));
  let most = 0;
  for (const side of [0, 1]) for (let i = 40; i < p.n - 40; i++) {
    const at = (j: number) => p.data[j * 4 + side];
    most = Math.max(most, at(i) - (at(i - 40) + at(i + 40)) / 2);
  }
  return most;
};

describe('glitter tape', () => {
  it('is a kind of its own, in the list of tapes and in photos', () => {
    expect(new Set(Object.values(TAPE_KIND_ID)).size).toBe(6);
    expect(TAPE_KINDS.map((t) => t.id)).toContain('glitter');
    expect(tapeMatter('glitter')).toBe('tape-glitter');
  });

  it('is cut or torn at its ends, with a small nick and no threads, the same for the same seed', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = spec(seed), p = tapeProfile(s);
      expect(s.ends.every((e) => e === 0 || e === 2)).toBe(true);
      expect(s.bubbles).toEqual([]);
      for (let i = 0; i < p.n; i++) expect(p.data[i * 4 + 2] + p.data[i * 4 + 3]).toBe(0);
      expect(nick(seed)).toBeGreaterThan(0.3);
      expect(tapeProfile(spec(seed)).data).toEqual(p.data);
    }
  });

  it('is saved and opened with its kind and colour', () => {
    const p = createProject({ sizeMm: { w: 100, h: 140 }, dpi: 150 });
    const t = createTapeLayer(p, 100, 100, 0.2);
    t.tape = 'glitter';
    t.color = '#d9a93f';
    p.layers.push(t);
    const back = unpackProject(packProject(p, []));
    const got = back.project.layers.find((l) => l.id === t.id);
    expect(got).toMatchObject({ kind: 'tape', tape: 'glitter', color: '#d9a93f' });
  });
});
