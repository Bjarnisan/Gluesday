import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { packProject, unpackProject, normalizeProject } from '../../project/zip';
import { useStore } from '../store';
import { fixInPlace } from '../pieceDefaults';
import { clearAllRecordedMoves, normalizeDryFitMoves, RECORD_MAX, recordedMoves } from '../moveRecorder';

const st = () => useStore.getState();

describe('dry-fit moves saved on the card', () => {
  beforeEach(() => {
    clearAllRecordedMoves();
    st().setProject(createProject());
  });

  it('round trips through save and load into the recorder', () => {
    const p = startLoose(createProject({ styleId: 'cutglue' }));
    const a = createShapeLayer(p, 'star', '#e8b23a');
    p.layers.push(a);
    st().setProject(p);
    st().updateLayer(a.id, (l) => { l.transform.x += 40; }, { label: 'Move' });
    const moves = recordedMoves(p.id).slice();
    expect(moves.length).toBe(1);
    const bytes = packProject(st().project, [], new Uint8Array(0));
    clearAllRecordedMoves();
    const up = unpackProject(bytes);
    expect(up.project.dryFitMoves).toEqual(moves);
    expect(recordedMoves(p.id)).toEqual(moves);
  });

  it('writes nothing when there are no moves, and gluedAt is set by Fix in place', () => {
    const p = startLoose(createProject({ styleId: 'cutglue' }));
    const a = createShapeLayer(p, 'star', '#e8b23a');
    p.layers.push(a);
    st().setProject(p);
    const json = JSON.stringify(unpackProject(packProject(st().project, [], new Uint8Array(0))).project);
    expect(json).not.toContain('dryFitMoves');
    fixInPlace([a.id]);
    expect(st().project.layers.find((l) => l.id === a.id)!.gluedAt).toBeGreaterThan(0);
  });

  it('validates untrusted moves: drops bad entries, clamps, caps', () => {
    expect(normalizeDryFitMoves('x')).toBeUndefined();
    expect(normalizeDryFitMoves([{ layerId: 1 }, { layerId: 'a', footprint: { x: NaN, y: 0, rotation: 0, w: 1, h: 1 } }])).toBeUndefined();
    const ok = normalizeDryFitMoves([{ layerId: 'a', footprint: { x: 1e12, y: -5, rotation: 0, w: -3, h: 2 } }])!;
    expect(ok[0].footprint.x).toBe(100000);
    expect(ok[0].footprint.w).toBe(0);
    const many = Array.from({ length: 500 }, (_, i) => ({ layerId: `l${i}`, footprint: { x: i, y: 0, rotation: 0, w: 1, h: 1 } }));
    const capped = normalizeDryFitMoves(many)!;
    expect(capped.length).toBe(RECORD_MAX);
    expect(capped[RECORD_MAX - 1].layerId).toBe('l499');
    const p = normalizeProject({ ...createProject(), dryFitMoves: many });
    expect(p.dryFitMoves!.length).toBe(RECORD_MAX);
  });
});
