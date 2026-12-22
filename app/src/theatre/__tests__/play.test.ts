import { describe, expect, it } from 'vitest';
import { motionTable } from '../motion';
import { MISHAPS, TROUBLES, poseAt, writePlay, type Force, type Mishap, type Thing } from '../play';
import { normalizeShow } from '../../model/show';

const thing = (id: string, role: Thing['role'], name: string, x = 0, y = 0, w = 60, h = 80): Thing => ({ id, role, name, x, y, w, h });
const letters = [...'MERRY'].map((c, i) => thing(`l${i}`, 'letter', 'letter', -80 + i * 40, 90, 34, 40));
const full: Thing[] = [thing('d', 'figure', 'Dog', 10, 0, 70, 120), thing('r', 'figure', 'Rabbit', -60), thing('t', 'tree', 'Christmas tree', 80, 0, 80, 130), thing('s', 'sky', 'Gold star', 70, 160, 40, 40), ...letters];
const poor: Record<string, Thing[]> = {
  'no figure': [thing('t', 'tree', 'Tree', -40), thing('s', 'sky', 'Moon', 60, 150), ...letters],
  'no text': [thing('d', 'figure', 'Dog', 10), thing('t', 'tree', 'Tree', -40)],
  'one figure only': [thing('d', 'figure', 'Dog')],
  'one tree only': [thing('t', 'tree', 'Tree')],
  'words only': letters,
  nothing: [],
};

const finite = (things: Thing[], skill: number, force: Force = {}) => {
  const p = writePlay(things, skill, undefined, force);
  for (const tr of p.tracks) {
    for (let i = 1; i < tr.keys.length; i++) expect(tr.keys[i].t).toBeGreaterThan(tr.keys[i - 1].t);
    for (let t = 0; t <= p.duration; t += 0.25) for (const v of Object.values(poseAt(tr, t, p.clumsy))) expect(Number.isFinite(v)).toBe(true);
  }
  return p;
};

describe('the little play', () => {
  it('is the same for the same card', () => {
    expect(writePlay(full, 0)).toEqual(writePlay(structuredClone(full), 0));
  });
  it('has at least ten troubles and ten mishaps, and each can be played', () => {
    expect(TROUBLES.length).toBeGreaterThanOrEqual(10);
    expect(MISHAPS.length).toBeGreaterThanOrEqual(10);
    for (const trouble of TROUBLES) expect(finite(full, 0.5, { trouble, mishaps: [] }).trouble).toBe(trouble);
    for (const m of MISHAPS) expect(finite(full, 0, { trouble: 'jump', mishaps: [m] }).mishaps).toEqual([m]);
  });
  it('gives Daycare two or three mishaps, not the same for every card, and Master and God-like none', () => {
    const seen = new Set<Mishap>(), counts = new Set<number>(), sets = new Set<string>();
    for (let seed = 1; seed < 120; seed++) {
      const p = writePlay(full, 0, seed);
      counts.add(p.mishaps.length);
      p.mishaps.forEach((m) => seen.add(m));
      sets.add([...p.mishaps].sort().join());
      expect(writePlay(full, 0.75, seed).mishaps).toEqual([]);
      expect(writePlay(full, 1, seed).mishaps).toEqual([]);
    }
    expect([...counts].sort()).toEqual([2, 3]);
    expect(seen.size).toBe(MISHAPS.length);
    expect(sets.size).toBeGreaterThan(30);
  });
  it('ends with the curtain shut and the greeting in front of it', () => {
    for (const skill of [0, 1]) {
      const p = finite(full, skill);
      expect(p.curtain.at(-1)!.v).toBe(0);
      for (const l of letters) {
        const end = poseAt(p.tracks.find((t) => t.id === l.id)!, p.duration, p.clumsy);
        expect(end.z).toBeGreaterThan(0);
        expect(end.y).toBeLessThan(190);
      }
    }
  });
  it('plays a poor card, and a shorter show', () => {
    for (const [name, things] of Object.entries(poor))
      for (const skill of [0, 0.5, 1]) {
        const p = finite(things, skill);
        expect(p.duration, name).toBeLessThan(writePlay(full, skill).duration + 2);
      }
    expect(writePlay(poor['words only'], 1).duration).toBeLessThan(11);
    expect(writePlay(poor['one figure only'], 1).duration).toBeLessThan(13);
  });
  it('lets the person pick the hero, whatever it is', () => {
    const picked = full.map((t) => (t.id === 't' ? { ...t, lead: true } : t));
    expect(writePlay(picked, 1, 7).lines.join(' ')).toContain('Enter the christmas tree');
  });
  it('moves nothing in jumps', () => {
    const all: Force[] = [...TROUBLES.map((trouble) => ({ trouble })), ...MISHAPS.map((m) => ({ trouble: 'chase' as const, mishaps: [m] }))];
    for (const force of all)
      for (const skill of [0, 1]) {
        const p = writePlay(full, skill, 11, force);
        const trouble = `${force.trouble} ${force.mishaps ?? ''}`;
        for (const m of motionTable(p, 30)) {
          if (m.id.startsWith('l') || m.id.startsWith('x:')) continue;
          // (a hand's fastest move is under 0.8 m a second; a quick turn-about is half a turn in a quarter of a second)
          expect(m.step, `${trouble} ${m.id} at ${m.stepAt}`).toBeLessThan(26);
          expect(m.turn, `${trouble} ${m.id} at ${m.turnAt}`).toBeLessThan(0.75);
        }
      }
  });
  it('keeps a saved cast and refuses nonsense', () => {
    expect(normalizeShow({ v: 1, cast: { a: 'hero', b: 'hero', c: 'boss' } })).toEqual({ v: 1, cast: { a: 'hero', b: 'actor' } });
    expect(normalizeShow({ v: 2, cast: { a: 'hero' } })).toBeNull();
    expect(normalizeShow('x')).toBeNull();
  });
});
