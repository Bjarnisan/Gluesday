/**
 * Piece defaults in the project file (docs/PIECE_DEFAULTS.md gate 6): they survive a save and load, garbage is repaired
 * inside normalizeProject only, an empty set is never written, and a card without them is saved exactly as before.
 * Also the style switch: it keeps the defaults and says so.
 */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { normalizeProject, packProject, unpackProject } from '../zip';
import { applyProjectStyle } from '../styleSwitch';
import { useStore } from '../../state/store';
import { getStyle } from '../../model/styles';

const projectJson = (bytes: Uint8Array): Record<string, unknown> => JSON.parse(strFromU8(unzipSync(bytes)['project.json']));
const withDefaults = (pd: unknown): Project => ({ ...createProject({ styleId: 'diorama' }), pieceDefaults: pd as Project['pieceDefaults'] });

describe('piece defaults in the file', () => {
  it('round trip: skill and glue type are written and read back', () => {
    const p = withDefaults({ skill: 0.25, glueType: 'foam-pads' });
    p.layers.push(createShapeLayer(p, 'star'));
    const out = unpackProject(packProject(p, []));
    expect(out.project.pieceDefaults).toEqual({ skill: 0.25, glueType: 'foam-pads' });
    expect(out.warnings).toEqual([]);
    // and once more: the second trip changes nothing
    expect(unpackProject(packProject(out.project, [])).project.pieceDefaults).toEqual({ skill: 0.25, glueType: 'foam-pads' });
  });

  it('a card without defaults is saved without the key, byte for byte the project as it is', () => {
    const p = createProject({ styleId: 'cutglue' });
    const bytes = packProject(p, []);
    expect('pieceDefaults' in projectJson(bytes)).toBe(false);
    expect(strFromU8(unzipSync(bytes)['project.json'])).toBe(JSON.stringify(p));
    expect('pieceDefaults' in unpackProject(bytes).project).toBe(false);
  });

  it('only one field set is kept as it is', () => {
    expect(unpackProject(packProject(withDefaults({ skill: 0 }), [])).project.pieceDefaults).toEqual({ skill: 0 });
    expect(unpackProject(packProject(withDefaults({ glueType: 'none' }), [])).project.pieceDefaults).toEqual({ glueType: 'none' });
  });

  it('garbage is repaired on load: NaN, 7, "x", an unknown glue id, an array', () => {
    const load = (pd: unknown): Project['pieceDefaults'] => normalizeProject(JSON.parse(JSON.stringify({ ...createProject(), pieceDefaults: pd }))).pieceDefaults;
    expect(load({ skill: 7 })).toEqual({ skill: 1 });
    expect(load({ skill: 'x', glueType: 'pva' })).toEqual({ glueType: 'pva' });
    expect(load({ glueType: 'mystery-glue', skill: 0.4 })).toEqual({ skill: 0.4 });
    expect(load({ skill: null, glueType: null })).toBeUndefined();
    expect(load([])).toBeUndefined();
    expect(load([{ skill: 0.5 }])).toBeUndefined();
    expect(load('x')).toBeUndefined();
    expect(load(7)).toBeUndefined();
    expect(load({})).toBeUndefined();
    // NaN does not exist in JSON (it is written as null); the loader still copes with a hand-made one
    expect(normalizeProject({ ...createProject(), pieceDefaults: { skill: NaN, glueType: 'hot-glue' } }).pieceDefaults).toEqual({ glueType: 'hot-glue' });
  });

  it('a repaired or empty set leaves the key off the project (never an empty object)', () => {
    for (const pd of [{}, [], 'x', { skill: 'x' }, { other: 1 }, null]) {
      const p = normalizeProject({ ...createProject(), pieceDefaults: pd });
      expect('pieceDefaults' in p, JSON.stringify(pd)).toBe(false);
    }
  });

  it('unknown keys inside the set are dropped', () => {
    const p = normalizeProject({ ...createProject(), pieceDefaults: { skill: 0.5, perKind: { text: 1 }, glueType: 'pva' } });
    expect(Object.keys(p.pieceDefaults!).sort()).toEqual(['glueType', 'skill']);
  });

  it('a hostile __proto__ key does not pollute anything', () => {
    const p = normalizeProject(JSON.parse('{"format":"gluesday","layers":[],"pieceDefaults":{"__proto__":{"skill":1},"skill":0.5}}'));
    expect(p.pieceDefaults).toEqual({ skill: 0.5 });
    expect(({} as Record<string, unknown>).skill).toBeUndefined();
  });
});

describe('the style switch keeps the defaults and says so', () => {
  const start = (pd: Project['pieceDefaults']): void => {
    const p = createProject({ styleId: 'diorama' });
    if (pd) p.pieceDefaults = pd;
    useStore.getState().setProject(p, { resetHistory: true });
  };

  it('both fields', () => {
    start({ skill: 0.2, glueType: 'pva' });
    expect(applyProjectStyle('zine')).toBe(true);
    const s = useStore.getState();
    expect(s.project.styleId).toBe('zine');
    expect(s.project.pieceDefaults).toEqual({ skill: 0.2, glueType: 'pva' });
    expect(s.ui.status).toContain('your own default skill and attachment kept');
    expect(s.ui.status).toContain(getStyle('zine').name);
  });

  it('one field names that one', () => {
    start({ skill: 0.9 });
    applyProjectStyle('rustic');
    expect(useStore.getState().ui.status).toContain('your own default skill kept');
    expect(useStore.getState().ui.status).not.toContain('attachment');
    start({ glueType: 'none' });
    applyProjectStyle('rustic');
    expect(useStore.getState().ui.status).toContain('your own default attachment kept');
    expect(useStore.getState().ui.status).not.toContain('default skill');
  });

  it('no defaults: no mention; undo gives the old style back with the defaults', () => {
    start(undefined);
    applyProjectStyle('zine');
    expect(useStore.getState().ui.status).not.toContain('default');
    start({ skill: 0.2 });
    applyProjectStyle('zine');
    useStore.getState().undo();
    expect(useStore.getState().project.styleId).toBe('diorama');
    expect(useStore.getState().project.pieceDefaults).toEqual({ skill: 0.2 });
  });

  it('the status line is plain text (no brand names)', () => {
    start({ skill: 0.2, glueType: 'pva' });
    applyProjectStyle('zine');
    expect(useStore.getState().ui.status).not.toMatch(/claude|anthropic|openai/i);
  });
});
