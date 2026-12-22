/** Handmade paper: the recipe, the file, and the commands through the real store. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deskScene } from '../../desk/scene';
import { handFollows, setPileUp, startDesk, stopDesk } from '../../desk/session';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { docForWrite, normalizeProject } from '../../project/zip';
import { useStore } from '../../state/store';
import { cardFrom, cutFrom, makePaper, NO_SCRAPS, PILE_OFF, throwAway } from '../actions';
import { colourName, mixPulp, normalizeSheets, pulpOf, sheetLabel, sheetsOf } from '../sheets';

// no piece builder here: the desk works from the pieces' plain outlines, as in the desk's own tests
vi.mock('../../desk/ui/actions', () => ({ engineOutlines: () => () => undefined }));

const st = () => useStore.getState();
const project = () => st().project;
function add(color: string): string {
  const l = createShapeLayer(project(), 'star', color);
  st().addLayer(l);
  handFollows(st().selection);
  return l.id;
}
async function make() {
  const r = await makePaper();
  if (!('sheet' in r)) throw new Error(r.why);
  return r.sheet;
}

beforeEach(() => {
  stopDesk();
  setPileUp(true);
  st().setProject(createProject(), { resetHistory: true });
  startDesk({ picked: () => st().selection });
});
afterEach(() => stopDesk());

describe('the pulp', () => {
  it('red and white give pink with red and white bits', () => {
    const { ground, flecks } = pulpOf([{ c: '#b3202a', area: 100 }, { c: '#f7f4ea', area: 300 }]);
    expect(colourName(ground)).toBe('pink');
    expect(flecks.map((f) => f.c).sort()).toEqual(['#b3202a', '#f7f4ea']);
    expect(flecks.reduce((a, f) => a + f.share, 0)).toBeCloseTo(1, 2);
  });
  it('one colour stays that colour, and nothing at all is off-white', () => {
    expect(colourName(pulpOf([{ c: '#2f6b45', area: 50 }]).ground)).toBe('green');
    expect(mixPulp([])).toEqual([236, 231, 218]);
  });
});

describe('the file', () => {
  it('rejects what is not a sheet', () => {
    expect(normalizeSheets(undefined)).toBeUndefined();
    expect(normalizeSheets({ v: 2, list: [] })).toBeUndefined();
    expect(normalizeSheets({ v: 1, list: [{ id: 'a', ground: 'red', seed: 1 }, null] })).toBeUndefined();
    expect(normalizeSheets({ v: 1, list: [{ id: 'a', ground: '#c08080', seed: 3, skill: 9, flecks: [{ c: 'x', share: 1 }] }] })!.list[0]).toMatchObject({ skill: 1, flecks: [], x: 0, y: 0 });
  });
  it('keeps the sheet and what was made of it through a save', async () => {
    const id = add('#b3202a');
    const sheet = await make();
    cutFrom(sheet.id, [id]);
    cardFrom(sheet.id);
    const back = normalizeProject(JSON.parse(JSON.stringify(docForWrite(project()))));
    expect(back.sheets).toEqual(project().sheets);
    expect(back.background.paper).toEqual(project().background.paper);
    expect(resolveLook(back, back.layers[0]).paper.sheet).toEqual(sheet);
  });
});

describe('the commands', () => {
  it('says what to do when there are no scraps, or scraps are off', async () => {
    expect(await makePaper()).toEqual({ why: NO_SCRAPS });
    setPileUp(false);
    expect(await makePaper()).toEqual({ why: PILE_OFF });
  });
  it('uses up the scraps in one step that undo takes back', async () => {
    add('#b3202a');
    add('#f7f4ea');
    const before = deskScene(project()).scraps.length;
    expect(before).toBeGreaterThan(0);
    const sheet = await make();
    expect(sheetLabel(sheet)).toBe('Handmade pink');
    expect(deskScene(project()).scraps).toHaveLength(0);
    st().undo();
    expect(sheetsOf(project())).toHaveLength(0);
    expect(deskScene(project()).scraps).toHaveLength(before);
  });
  it('throwing a sheet away puts pieces and card back on ordinary paper', async () => {
    const id = add('#b3202a');
    const plain = structuredClone(project().background);
    const sheet = await make();
    cutFrom(sheet.id, [id]);
    cardFrom(sheet.id);
    expect(project().background.paper).toMatchObject({ type: 'handmade', sheetId: sheet.id });
    throwAway(sheet.id);
    expect(project().sheets).toBeUndefined();
    expect(project().layers[0].look.paper).toBeUndefined();
    expect(project().background.paper.type).toBe(plain.paper.type);
    expect(project().background.paper.sheetId).toBeUndefined();
    expect(project().background.color).toBe(plain.color);
    st().undo();
    expect(sheetsOf(project())).toHaveLength(1);
    expect(project().layers[0].look.paper?.sheetId).toBe(sheet.id);
  });
});
