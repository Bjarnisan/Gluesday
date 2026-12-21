import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { useStore } from '../store';
import { fixInPlace } from '../pieceDefaults';
import { asGluedCount, clearAllRecordedMoves, RECORD_MAX, recordedMoves, replayAsGlued, withAsGluedMarks } from '../moveRecorder';

const st = () => useStore.getState();

function card() {
  const p = startLoose(createProject({ styleId: 'cutglue' }));
  const a = createShapeLayer(p, 'star', '#e8b23a');
  const b = createShapeLayer(p, 'moon', '#f4d35e');
  b.transform.x += 900; // apart: no beneath marks to muddy these tests
  p.layers.push(a, b);
  st().setProject(p);
  return { id: p.id, a: a.id, b: b.id };
}
const nudge = (id: string, dx = 40) => st().updateLayer(id, (l) => { l.transform.x += dx; }, { label: 'Move' });

describe('move recorder (as if glued all along)', () => {
  beforeEach(() => {
    clearAllRecordedMoves();
    st().setProject(createProject());
  });

  it('records loose moves, leaves the card without peels, and ignores glued moves', () => {
    const { id, a, b } = card();
    nudge(a);
    nudge(a);
    expect(recordedMoves(id).map((m) => m.layerId)).toEqual([a, a]);
    expect(st().project.peels).toBeUndefined();
    fixInPlace([b]);
    nudge(b); // glued: a real peel, not a record
    expect(recordedMoves(id).length).toBe(2);
    expect(st().project.peels!.length).toBeGreaterThan(0);
  });

  it('a drag is one move, noted where it started; a tiny nudge is none', () => {
    const { id, a } = card();
    const x0 = st().project.layers.find((l) => l.id === a)!.transform.x;
    for (let i = 0; i < 4; i++) st().updateLayer(a, (l) => { l.transform.x += 20; }, { label: 'Move', coalesce: 'rec-drag' });
    expect(recordedMoves(id).length).toBe(1);
    expect(recordedMoves(id)[0].footprint.x).toBeCloseTo((x0 * 25.4) / st().project.canvas.dpi, 3);
    nudge(a, 0.1);
    expect(recordedMoves(id).length).toBe(1);
  });

  it('replay: once the piece is glued the recorded moves give its marks, deterministically; loose or gone pieces give none', () => {
    const { a } = card();
    nudge(a);
    nudge(a, -15);
    expect(asGluedCount(st().project)).toBe(0); // still loose
    fixInPlace([a]);
    const p = st().project;
    const marks = replayAsGlued(p);
    expect(marks.length).toBeGreaterThan(1);
    expect(marks.every((m) => m.layerId === a)).toBe(true);
    expect(replayAsGlued(p)).toEqual(marks);
    expect(withAsGluedMarks(p).peels).toEqual(marks);
    st().removeLayers([a]);
    expect(replayAsGlued(st().project)).toEqual([]);
    expect(withAsGluedMarks(st().project)).toBe(st().project);
  });

  it('keeps only the most recent RECORD_MAX moves', () => {
    const { id, a } = card();
    for (let i = 0; i < RECORD_MAX + 25; i++) nudge(a, i % 2 ? -5 : 5);
    expect(recordedMoves(id).length).toBe(RECORD_MAX);
  });

  it('moves of another card are kept apart', () => {
    const { id, a } = card();
    nudge(a);
    expect(recordedMoves('other-card').length).toBe(0);
    expect(recordedMoves(id).length).toBe(1);
  });
});
