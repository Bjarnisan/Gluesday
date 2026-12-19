import { describe, expect, it } from 'vitest';
import zipSource from '../../zip.ts?raw';
import type { Project } from '../../../model/types';
import { normalizeProject } from '../../zip';
import { deepEqualJson, encodeHistorySides } from '../diff';
import type { AutosaveHistoryV1, HistoryEntryV2 } from '../format';
import { restoreRecordHistory } from '../record';
import { CARD_LAYER_KINDS, pinRawSnapshot, restoreHistory } from '../restore';
import { deepFreeze, jsonClone, smallCard, type AnyObj } from './helpers';

/**
 * Snapshots as an OLDER build stored them: no capture block, no lighting rig, no paper texture or
 * handling, the old format id. (Newer builds read history written by older ones: every snapshot goes
 * through the real normalizeProject on the way in.)
 */
function oldCard(): AnyObj {
  const p = jsonClone(smallCard()) as AnyObj;
  p.format = 'xmascard';
  delete p.lighting.rig;
  delete p.finish.capture;
  delete p.finish.paperTexture;
  delete p.finish.handling;
  return p;
}

/** Plain JSON edits of the old card, oldest first (states[0] .. states[n]). */
function oldStates(): AnyObj[] {
  const states: AnyObj[] = [oldCard()];
  const next = (fn: (p: AnyObj) => void): void => {
    const p = jsonClone(states[states.length - 1]);
    fn(p);
    p.updatedAt += 1000;
    states.push(p);
  };
  next((p) => (p.layers[1].transform.x += 40));
  next((p) => (p.layers[1].text = 'Happy holidays'));
  next((p) => (p.finish.grain = 0.4)); // a legacy finish slider
  next((p) => p.layers.splice(2, 1)); // delete the star
  next((p) => (p.lighting.intensity = 0.7));
  next((p) => (p.name = 'Family 2024'));
  next((p) => p.layers.push({ id: 'l_new', kind: 'shape', name: 'Heart', shape: 'heart', fill: '#c33', transform: { x: 5, y: 6 } })); // a partial piece
  return states;
}

function oldRecord(undos = 2): { rec: { project: Project; history: AutosaveHistoryV1 }; states: AnyObj[]; current: AnyObj; past: HistoryEntryV2<AnyObj>[]; future: HistoryEntryV2<AnyObj>[] } {
  const states = oldStates();
  const cur = states.length - 1 - undos;
  const past = states.slice(0, cur).map((project, i) => ({ id: `h_${i}`, label: `Step ${i}`, at: 100 + i, project }));
  const future = states.slice(cur + 1).map((project, i) => ({ id: `h_${cur + i}`, label: `Step ${cur + i}`, at: 100 + cur + i, project }));
  const enc = encodeHistorySides(states[cur], past, future);
  expect(enc.stopped).toEqual({ undo: null, redo: null });
  const history: AutosaveHistoryV1 = { v: 1, undo: enc.undo, redo: enc.redo };
  return { rec: jsonClone({ project: states[cur] as unknown as Project, history }), states, current: states[cur], past, future };
}

describe('migration: history written by an older build', () => {
  it('every restored snapshot equals normalizeProject of the raw snapshot', () => {
    const { rec, current, past, future } = oldRecord();
    const r = restoreRecordHistory(rec, 0, { isRegistered: () => true });
    expect(r.problems).toEqual([]);
    expect(r.past.length).toBe(past.length);
    expect(r.future.length).toBe(future.length);
    expect(deepEqualJson(r.project, normalizeProject(jsonClone(current)))).toBe(true);
    past.forEach((e, i) => expect(deepEqualJson(r.past[i].project, normalizeProject(jsonClone(e.project)))).toBe(true));
    future.forEach((e, i) => expect(deepEqualJson(r.future[i].project, normalizeProject(jsonClone(e.project)))).toBe(true));
    // the migrations really ran
    for (const e of [...r.past, ...r.future]) {
      expect(e.project.format).toBe('gluesday');
      expect(e.project.lighting.rig).toBeUndefined(); // a pre-scene card stays classic
      expect(e.project.finish.handling).toBe(0);
      expect(e.project.finish.paperTexture).toBe(1);
      expect(e.project.styleId).toBe('zine');
    }
    const heart = r.future[r.future.length - 1].project.layers.find((l) => l.id === 'l_new');
    expect(heart?.kind).toBe('shape');
    expect(heart?.transform.rotation).toBe(0); // filled by normalizeProject
    expect(heart?.seed).toBe(1);
  });

  it('restoring at an offset lands on the migrated neighbour', () => {
    const { rec, past } = oldRecord();
    const r = restoreRecordHistory(rec, -2, { isRegistered: () => true });
    expect(r.offset).toBe(-2);
    expect(deepEqualJson(r.project, normalizeProject(jsonClone(past[past.length - 2].project)))).toBe(true);
  });

  it('deep-frozen inputs are not mutated (and do not make the restore fail)', () => {
    const { rec } = oldRecord();
    const before = JSON.stringify(rec);
    deepFreeze(rec);
    const r = restoreRecordHistory(rec, -1, { isRegistered: () => true });
    expect(r.problems).toEqual([]);
    expect(r.past.length).toBeGreaterThan(0);
    expect(JSON.stringify(rec)).toBe(before);
  });

  it('a newer build’s normalizer (an injected future field) reaches every snapshot', () => {
    const { rec, past, future } = oldRecord();
    type Future = Project & { futureField: string };
    const normalize = (raw: unknown): Future => ({ ...normalizeProject(raw), futureField: (raw as AnyObj).futureField ?? 'filled by migration' });
    const raw = rec.project as unknown as AnyObj;
    const main = normalize(raw);
    const r = restoreHistory<Future>(raw, main, rec.history.undo, rec.history.redo, {
      normalize,
      pin: (x) => pinRawSnapshot(x, main.id, CARD_LAYER_KINDS),
      newStepId: () => 'h_new',
      now: () => 0,
    });
    expect(r.past.length).toBe(past.length);
    expect(r.future.length).toBe(future.length);
    for (const e of [...r.past, ...r.future]) expect(e.project.futureField).toBe('filled by migration');
    // unchanged parts are shared with the main card again (G6)
    expect(r.past[r.past.length - 1].project.layers[0]).toBe(main.layers[0]);
  });

  it('an old step whose piece has no id ends that side (normalize would invent a new id each time)', () => {
    const states = oldStates();
    const bad = jsonClone(states[0]);
    delete bad.layers[0].id;
    const past = [{ id: 'h_a', label: 'Old', at: 1, project: bad }, ...states.slice(0, 3).map((project, i) => ({ id: `h_${i}`, label: 'x', at: 2 + i, project }))];
    const enc = encodeHistorySides(states[3], past, []);
    const r = restoreRecordHistory({ project: states[3] as unknown as Project, history: { v: 1, undo: enc.undo, redo: [] } }, 0, { isRegistered: () => true });
    expect(r.past.length).toBe(3);
    expect(r.left).toEqual({ undo: 1, redo: 0, reason: 'unreadable' });
    expect(r.problems[0]).toMatch(/pieces without stable ids/);
  });

  it('an old step without the card id is pinned to the card; another card id is refused', () => {
    const states = oldStates();
    const noId = jsonClone(states[0]);
    delete noId.id;
    const other = { ...jsonClone(states[1]), id: 'p_other' };
    const enc = encodeHistorySides(states[3], [
      { id: 'h_o', label: 'x', at: 1, project: other },
      { id: 'h_n', label: 'x', at: 2, project: noId },
      { id: 'h_2', label: 'x', at: 3, project: states[2] },
    ], []);
    const r = restoreRecordHistory({ project: states[3] as unknown as Project, history: { v: 1, undo: enc.undo, redo: [] } }, 0, { isRegistered: () => true });
    expect(r.past.map((e) => e.project.id)).toEqual(['p_hist_test', 'p_hist_test']);
    expect(r.problems[0]).toMatch(/another card/);
  });
});

describe('the piece kinds the pin step knows', () => {
  it('CARD_LAYER_KINDS equals the LAYER_KINDS list in zip.ts (until Gate 0 exports it)', () => {
    const m = /const LAYER_KINDS(?:\s*:[^=]+)?\s*=\s*new Set(?:<[^>]*>)?\(\s*\[([^\]]*)\]\s*\)/.exec(zipSource);
    expect(m, 'zip.ts no longer declares LAYER_KINDS as a literal Set: import it instead of CARD_LAYER_KINDS').not.toBeNull();
    const kinds = [...m![1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1]).sort();
    expect([...CARD_LAYER_KINDS].sort()).toEqual(kinds);
    expect(kinds).toContain('glitter'); // the glitter layer survives a file round trip and a history restore
  });
});
