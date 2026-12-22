/** DOC-149, 159, 161, 163, 173, 176, 179, 181, 182 through the REAL store: what the stage is asked to show. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { copyPicked, deletePicked } from '../../state/groupOps';
import { useStore } from '../../state/store';
import { installDirector, type LeaveJob, type Stage } from '../director';
import { Mood } from '../mood';
import { forgetOutcomes, outcomesOf } from '../registry';
import { useMotionSettings } from '../settings';
import { FADE_MS, JUMP_FADE_MS } from '../timing';

const st = () => useStore.getState();
let left: LeaveJob[] = [], back: Parameters<Stage['comeBack']>[0][] = [], cleared = 0, clock = 0, reduced = false, stop = (): void => {}, mood = new Mood();
const stage: Stage = { leave: (j) => void left.push(j), comeBack: (j) => void back.push(j), clear: () => void cleared++ };

function card(n = 3): string[] {
  const p = createProject({ styleId: 'cutglue' });
  const ls = Array.from({ length: n }, (_, i) => ({ ...createShapeLayer(p, 'star', '#c33'), id: `p${i}`, seed: 100 + i }));
  st().setProject({ ...p, layers: ls });
  return ls.map((l) => l.id);
}
const pick = (...ids: string[]): void => useStore.setState({ selection: ids });
const del = (...ids: string[]): string => {
  pick(...ids);
  deletePicked();
  return st().past[st().past.length - 1].id!;
};

beforeEach(() => {
  mood = new Mood();
  clock = 0;
  reduced = false;
  useMotionSettings.setState({ lively: true, animate: true });
  forgetOutcomes();
  stop = installDirector(useStore, { stage, mood, now: () => clock, reducedMotion: () => reduced });
  card();
  left = [];
  back = [];
  cleared = 0;
});
afterEach(() => stop());

describe('deletes', () => {
  it('DOC-173: the card is already changed when the stage hears of it, and one edit stays one undo step', () => {
    let atThatMoment = -1;
    stop();
    stop = installDirector(useStore, { stage: { ...stage, leave: () => void (atThatMoment = st().project.layers.length) }, mood, now: () => 0, reducedMotion: () => false });
    const steps = st().past.length;
    del('p1');
    expect(atThatMoment).toBe(2);
    expect(st().past.length).toBe(steps + 1);
  });

  it('DOC-173: a stage that fails never harms the edit', () => {
    stop();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stop = installDirector(useStore, { stage: { ...stage, leave: () => { throw new Error('no canvas'); } }, mood, now: () => 0, reducedMotion: () => false });
    del('p1');
    expect(st().project.layers.map((l) => l.id)).toEqual(['p0', 'p2']);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('DOC-179: several pieces: top one first, 25 to 45 ms apart', () => {
    del('p0', 'p1', 'p2');
    const items = [...left[0].items].sort((a, b) => a.startMs - b.startMs);
    expect(items.map((i) => i.layer.id)).toEqual(['p2', 'p1', 'p0']);
    for (let i = 1; i < items.length; i++) expect(items[i].startMs - items[i - 1].startMs).toBeGreaterThanOrEqual(25), expect(items[i].startMs - items[i - 1].startMs).toBeLessThanOrEqual(45);
  });

  it('a hidden piece leaves without a picture', () => {
    st().updateProject((d) => void (d.layers[1].visible = false));
    del('p1');
    expect(left).toEqual([]);
    expect(outcomesOf(st().past[st().past.length - 1].id!)?.size).toBe(1);
  });

  it('DOC-181: Cut lifts every piece into the hand; Delete right after it does not', () => {
    pick('p0');
    copyPicked(true);
    expect(left[0].items[0].outcome).toMatchObject({ removal: 'lift', disposal: 'hand' });
    del('p1');
    expect(left[1].items[0].outcome.disposal).not.toBe('hand');
  });
});

describe('undo, redo and jumps', () => {
  it('DOC-176, 149: undo asks for the same step, redo shows the very same outcome', () => {
    const step = del('p1');
    const first = left[0].items[0].outcome;
    st().undo();
    expect(back[0]).toMatchObject({ stepId: step, ids: ['p1'], jerky: false, fadeMs: null });
    clock = 60_000;
    for (let i = 0; i < 6; i++) mood.feed({ t: clock, kind: 'erratic' });
    st().redo();
    expect(left[1].items[0].outcome).toEqual(first);
    expect(left[1].stepId).toBe(step);
  });

  it('DOC-177: in For keeps the piece comes back in jerks', () => {
    st().updateProject((d) => void (d.editMode = 'keeps'));
    del('p1');
    st().undo();
    expect(back.at(-1)?.jerky).toBe(true);
  });

  it('undoing an Add and redoing it is no delete', () => {
    st().updateProject((d) => void d.layers.push({ ...createShapeLayer(st().project, 'star', '#c33'), id: 'new' }), { label: 'Add Star' });
    st().undo();
    st().redo();
    expect([left, back]).toEqual([[], []]);
  });

  it('DOC-182: a jump in History only fades, opening a card shows nothing', () => {
    st().updateProject((d) => void (d.name = 'x'), { label: 'Rename' });
    st().updateProject((d) => void d.layers.push({ ...createShapeLayer(st().project, 'star', '#c33'), id: 'new' }), { label: 'Add Star' });
    st().jumpBy(-2);
    expect(left[0]).toMatchObject({ fadeMs: JUMP_FADE_MS, stepId: '' });
    left = [];
    card(2);
    expect(left).toEqual([]);
    expect(cleared).toBe(1);
  });
});

describe('settings', () => {
  const outcomes = (setup: () => void): unknown[] => {
    // the same steps with the same ids and seeds, under different moods
    const out: unknown[] = [];
    setup();
    for (const [i, frustrated] of [false, true].entries()) {
      card();
      if (frustrated) for (let k = 0; k < 40; k++) mood.feed({ t: (clock += 50), kind: 'click', x: 5, y: 5 });
      del('p0');
      const o = left.at(-1)!.items[0].outcome;
      out[i] = { tempo: o.tempo > 0.5, mood: mood.read(clock).frustration > 0.6 };
    }
    return out;
  };
  it('DOC-161: with Lively paper off nothing about how you work reaches the outcome; on, it does', () => {
    expect(outcomes(() => useMotionSettings.setState({ lively: false }))).toEqual([{ tempo: false, mood: false }, { tempo: false, mood: true }]);
    mood.reset();
    expect(outcomes(() => useMotionSettings.setState({ lively: true }))).toEqual([{ tempo: false, mood: false }, { tempo: true, mood: true }]);
  });

  it('DOC-161: off, edits do not even feed the estimates', () => {
    useMotionSettings.setState({ lively: false });
    for (const id of ['p0', 'p1', 'p2']) del(id);
    st().undo(), st().undo(), st().undo();
    expect(mood.read(clock)).toEqual({ pace: 0, frustration: 0 });
  });

  it('DOC-163: Animate removing pieces off, or reduced motion: one short fade, the outcome is still worked out', () => {
    useMotionSettings.setState({ animate: false });
    const a = del('p0');
    useMotionSettings.setState({ animate: true });
    reduced = true;
    const b = del('p1');
    expect(left.map((j) => j.fadeMs)).toEqual([FADE_MS, FADE_MS]);
    expect(outcomesOf(a)?.size).toBe(1);
    expect(outcomesOf(b)?.size).toBe(1);
    st().undo();
    expect(back[0].fadeMs).toBe(FADE_MS);
  });

  it('DOC-160: no trace of the estimates in the card, its history or the job', () => {
    for (let k = 0; k < 40; k++) mood.feed({ t: (clock += 50), kind: 'click', x: 5, y: 5 });
    del('p0');
    const { project, past, future } = st();
    expect(JSON.stringify({ project, past, future })).not.toMatch(/frustration|"pace"|"tempo"/); // ("mood" is a lighting setting of the card)
    expect(Object.keys(left[0])).not.toContain('mood');
  });
});
