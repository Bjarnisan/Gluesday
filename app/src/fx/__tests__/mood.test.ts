/** DOC-150..154: the pace and frustration estimates. */
import { describe, expect, it } from 'vitest';
import { Mood, paceOfGap } from '../mood';

const edits = (m: Mood, n: number, gap: number, t0 = 0): number => {
  let t = t0;
  for (let i = 0; i < n; i++) m.feed({ t: (t += gap), kind: 'edit', op: 'other' });
  return t;
};
/** Trace M3: quick deletes, an undo burst and clicks on one spot. */
function frantic(m: Mood, t = 1000): number {
  for (let i = 0; i < 3; i++) m.feed({ t: (t += 700), kind: 'edit', op: 'delete', ids: [`p${i}`] });
  for (let i = 0; i < 4; i++) m.feed({ t: (t += 300), kind: 'undo' });
  for (let i = 0; i < 4; i++) m.feed({ t: (t += 120), kind: 'click', x: 100, y: 100 });
  return t;
}

describe('pace', () => {
  it('DOC-152: a gap of 0.5 s reads as 1 and 6 s as 0', () => {
    expect(paceOfGap(500)).toBe(1);
    expect(paceOfGap(6000)).toBe(0);
    expect(paceOfGap(3250)).toBeCloseTo(0.5);
  });
  it('DOC-151, DOC-152: brisk work reads at least 0.55, slow work near 0, and quicker work reads higher (traces M1, M2)', () => {
    const at = (gap: number) => { const m = new Mood(); return m.read(edits(m, 10, gap)).pace; };
    expect(at(1200)).toBeGreaterThanOrEqual(0.55);
    expect(at(2000)).toBeGreaterThanOrEqual(0.55);
    expect(at(8000)).toBeLessThan(0.05);
    expect(at(800)).toBeGreaterThan(at(2500));
    expect(at(2500)).toBeGreaterThan(at(4500));
  });
  it('DOC-152: delete bursts, fast flicks and quick select-then-act count too, and the pace fades at rest', () => {
    const slow = () => { const m = new Mood(); return { m, t: edits(m, 4, 5000) }; };
    const a = slow(); const before = a.m.read(a.t).pace;
    a.m.feed({ t: a.t + 100, kind: 'flick', speed: 3000 });
    expect(a.m.read(a.t + 100).pace).toBeGreaterThan(before);
    const b = slow(); b.m.feed({ t: b.t + 100, kind: 'flick', speed: 1500 });
    expect(b.m.read(b.t + 100).pace).toBe(before);
    const c = slow(); c.m.feed({ t: c.t + 4900, kind: 'select' }); c.m.feed({ t: c.t + 5000, kind: 'edit', op: 'other' });
    const d = slow(); d.m.feed({ t: d.t + 5000, kind: 'edit', op: 'other' });
    expect(c.m.read(c.t + 5000).pace).toBeGreaterThan(d.m.read(d.t + 5000).pace);
    const e = new Mood(); const t = edits(e, 10, 800);
    expect(e.read(t + 60_000).pace).toBeLessThan(0.02);
  });
});

describe('frustration', () => {
  it('DOC-150, DOC-153: calm work reads 0; quick deletes, an undo burst and rage clicks read above 0.6 (trace M3)', () => {
    const calm = new Mood();
    expect(calm.read(edits(calm, 20, 3000)).frustration).toBe(0);
    const m = new Mood();
    const f = m.read(frantic(m)).frustration;
    expect(f).toBeGreaterThan(0.6);
    expect(f).toBeLessThanOrEqual(1);
  });
  it('DOC-153: every listed signal adds something', () => {
    const f = (feed: (m: Mood) => void) => { const m = new Mood(); feed(m); return m.read(20_000).frustration; };
    const t = 19_000;
    const cases: Record<string, (m: Mood) => void> = {
      'delete soon after placing': (m) => { m.feed({ t: t - 3000, kind: 'edit', op: 'place', ids: ['a'] }); m.feed({ t, kind: 'edit', op: 'delete', ids: ['a'] }); },
      'repeated deletes': (m) => { m.feed({ t: t - 3000, kind: 'edit', op: 'delete', ids: ['a'] }); m.feed({ t, kind: 'edit', op: 'delete', ids: ['b'] }); },
      'repeated re-cuts': (m) => { for (let i = 0; i < 3; i++) m.feed({ t: t - 2000 + i * 900, kind: 'edit', op: 'recut', ids: ['a'] }); },
      'undo burst': (m) => { for (let i = 0; i < 3; i++) m.feed({ t: t - 900 + i * 300, kind: 'undo' }); },
      'undo / redo flip-flop': (m) => { m.feed({ t: t - 600, kind: 'undo' }); m.feed({ t, kind: 'redo' }); },
      'rage clicks': (m) => { for (let i = 0; i < 3; i++) m.feed({ t: t + i * 150, kind: 'click', x: 5, y: 5 }); },
      'erratic pointer': (m) => m.feed({ t, kind: 'erratic' }),
      'back and forth': (m) => { ([[0, 0], [90, 0], [2, 0]] as const).forEach((at, i) => m.feed({ t: t - 2000 + i * 900, kind: 'edit', op: 'move', ids: ['a'], at })); },
      'note closed at once': (m) => m.feed({ t, kind: 'notice-closed', afterMs: 300 }),
      'error note': (m) => m.feed({ t, kind: 'notice' }),
    };
    for (const [name, c] of Object.entries(cases)) expect(f(c), name).toBeGreaterThan(0.03);
  });
  it('ordinary work is not frustration: a double click, two undos, moving on, one delete', () => {
    const m = new Mood();
    m.feed({ t: 0, kind: 'click', x: 1, y: 1 });
    m.feed({ t: 200, kind: 'click', x: 1, y: 1 });
    m.feed({ t: 5000, kind: 'undo' });
    m.feed({ t: 6000, kind: 'undo' });
    ([[0, 0], [90, 0], [190, 0]] as const).forEach((at, i) => m.feed({ t: 8000 + i * 900, kind: 'edit', op: 'move', ids: ['a'], at }));
    m.feed({ t: 30_000, kind: 'edit', op: 'delete', ids: ['z'] });
    expect(m.read(30_000).frustration).toBe(0);
  });
  it('DOC-154: a minute of calm work leaves under 0.4 of a peak and two minutes under 0.15 (trace M4); hidden fades faster', () => {
    const m = new Mood();
    const t = frantic(m);
    const peak = m.read(t).frustration;
    edits(m, 15, 4000, t);
    const one = m.read(t + 60_000).frustration / peak;
    edits(m, 15, 4000, t + 60_000);
    const two = m.read(t + 120_000).frustration / peak;
    expect(one).toBeLessThan(0.4);
    expect(two).toBeLessThan(0.15);
    const h = new Mood();
    const u = frantic(h);
    h.feed({ t: u, kind: 'visible', on: false });
    expect(h.read(u + 15_000).frustration / peak).toBeCloseTo(0.5, 1);
  });
  it('reset forgets everything', () => {
    const m = new Mood();
    const t = frantic(m);
    m.reset();
    expect(m.read(t)).toEqual({ pace: 0, frustration: 0 });
  });
});
