/**
 * The card maker, task by task (SKL-02, model/tasks.ts): a card with no task levels is made as before, each task changes
 * only its own kind of thing, a skill set on a piece wins, one drag is one undo step, and the levels survive a save.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { hasPieceDefaults, normalizePieceDefaults, taskLevel } from '../../model/pieceDefaults';
import { STYLES } from '../../model/styles';
import { normalizeTaskLevels, TASKS_OF_THE_MAKER } from '../../model/tasks';
import type { Layer, PieceLook, Project, TaskChannel } from '../../model/types';
import { HAND, handAt } from '../../quick/hand';
import { packProject, unpackProject } from '../../project/zip';
import { taskDiffLine } from '../../ui/panels/taskText';
import { clearTaskLevels, setPieceDefault, setTaskLevel } from '../pieceDefaults';
import { endCoalesce, useStore } from '../store';

const st = () => useStore.getState();
const project = () => st().project;

function card(styleId = 'cutglue'): Project {
  const p = createProject({ styleId });
  p.layers.push(createImageLayer(p, { sourceAssetId: 'asset-1', maskAssetId: null, crop: { x: 0, y: 0, w: 600, h: 400 } }), createTextLayer(p, 'Joy'), createShapeLayer(p, 'star', '#e8b23a'));
  return p;
}
const looks = (p: Project): PieceLook[] => p.layers.map((l) => resolveLook(p, l));
const withTasks = (p: Project, tasks: Partial<Record<TaskChannel, number>>): Project => ({ ...p, pieceDefaults: { ...p.pieceDefaults, tasks } });

/** Every leaf of the looks that differs, as "kind section.key". */
function changed(a: Project, b: Project): Set<string> {
  const out = new Set<string>();
  const x = looks(a), y = looks(b);
  a.layers.forEach((l: Layer, i) => {
    for (const sec of ['cut', 'paper', 'glue', 'hands'] as const) {
      const u = (x[i][sec] ?? {}) as Record<string, unknown>, v = (y[i][sec] ?? {}) as Record<string, unknown>;
      for (const k of new Set([...Object.keys(u), ...Object.keys(v)])) if (JSON.stringify(u[k]) !== JSON.stringify(v[k])) out.add(`${l.kind} ${sec}.${k}`);
    }
  });
  return out;
}

const PAPER = ['wrinkle', 'aging', 'showThrough', 'thicknessMm', 'evenness', 'printFaults'];
const ALLOWED: Record<TaskChannel, (what: string) => boolean> = {
  cutting: (w) => /^(image|shape) cut\.skill$/.test(w) || /^(image|shape) hands\./.test(w),
  lettering: (w) => w === 'text cut.skill' || w.startsWith('text hands.'),
  gluing: (w) => / glue\.(mess|amount|lift)$/.test(w) || / hands\.gluing$/.test(w),
  materials: (w) => PAPER.some((k) => w.endsWith(` paper.${k}`)) || / hands\.materials$/.test(w),
  tidiness: (w) => / hands\.tidiness$/.test(w),
  taping: () => false,
  placing: () => false,
};

describe('task levels on a card', () => {
  beforeEach(() => {
    st().setProject(card());
    endCoalesce();
  });

  it('a card without them (or with none left) resolves every look exactly as before, in every style', () => {
    for (const s of STYLES) {
      const p = card(s.id);
      for (const skill of [undefined, 0, 0.5, 1]) {
        const a: Project = skill === undefined ? p : { ...p, pieceDefaults: { skill } };
        expect(JSON.stringify(looks(withTasks(a, {})))).toBe(JSON.stringify(looks(a)));
        for (const l of looks(a)) expect('hands' in l).toBe(false);
      }
    }
  });

  it('each task changes only its own kind of thing, in every style', () => {
    for (const s of STYLES) {
      const p = card(s.id);
      for (const { id } of TASKS_OF_THE_MAKER) {
        for (const v of [0, 1]) {
          const wrong = [...changed(p, withTasks(p, { [id]: v }))].filter((w) => !ALLOWED[id](w));
          expect(wrong, `${s.id} ${id} ${v}`).toEqual([]);
        }
      }
    }
  });

  it('neat cutting with messy glue: the pieces cut neatly and carry too much glue', () => {
    const p = card();
    const q = withTasks(p, { cutting: 1, gluing: 0 });
    const image = resolveLook(q, q.layers[0]), was = resolveLook(p, p.layers[0]);
    expect(image.cut.skill).toBe(1);
    expect(image.hands?.gluing).toBe(0);
    // (the materials still follow the overall 0.5, kept apart from the cut's 1)
    expect(image.hands?.materials).toBe(0.5);
    const glued = withTasks(p, { gluing: 0 });
    expect(resolveLook(glued, glued.layers[0]).glue.mess).toBeGreaterThan(was.glue.mess + 0.5);
    expect(resolveLook(glued, glued.layers[0]).paper.wrinkle).toBe(was.paper.wrinkle);
  });

  it('a skill set on a piece is its skill for every task', () => {
    const p = card();
    p.layers[0].look = { cut: { skill: 0.75 } };
    const q = withTasks(p, { cutting: 0, gluing: 0, materials: 0, tidiness: 0 });
    expect(resolveLook(q, q.layers[0])).toEqual(resolveLook(p, p.layers[0]));
  });

  it('one drag of a fader is one undo step, and clearing the last one leaves no trace', () => {
    const before = project();
    const steps = st().past.length;
    for (const v of [0.6, 0.8, 1]) setTaskLevel('cutting', v, { coalesce: true });
    endCoalesce();
    expect(st().past.length).toBe(steps + 1);
    expect(project().pieceDefaults).toEqual({ tasks: { cutting: 1 } });
    expect(taskLevel(project(), 'cutting')).toBe(1);
    expect(taskLevel(project(), 'gluing')).toBe(0.5);
    st().undo();
    expect(project().pieceDefaults).toBe(before.pieceDefaults);
    st().redo();
    setTaskLevel('cutting', undefined);
    expect('pieceDefaults' in project()).toBe(false);
  });

  it('the overall skill moves the tasks that follow and leaves the others', () => {
    setTaskLevel('gluing', 0.1);
    setPieceDefault('skill', 1);
    expect(taskLevel(project(), 'gluing')).toBe(0.1);
    expect(taskLevel(project(), 'cutting')).toBe(1);
    clearTaskLevels();
    expect(taskLevel(project(), 'gluing')).toBe(1);
    expect(project().pieceDefaults).toEqual({ skill: 1 });
    // clearing the overall skill keeps the tasks
    setTaskLevel('taping', 0);
    setPieceDefault('skill', undefined);
    expect(project().pieceDefaults).toEqual({ tasks: { taping: 0 } });
    expect(hasPieceDefaults(project().pieceDefaults)).toBe(true);
  });

  it('a quick card: the values it wrote go with their own task', () => {
    const p = card();
    const shape = p.layers[2];
    shape.look = { cut: { roughness: HAND.weekend.rough }, glue: { mess: HAND.weekend.mess }, paper: { wrinkle: HAND.weekend.wrinkle } };
    (p as { quick?: unknown }).quick = { v: 1 };
    st().setProject(p);
    setTaskLevel('gluing', 0);
    const now = project().layers[2].look;
    expect(now.glue?.mess).toBe(handAt('mess', 0));
    expect(now.cut?.roughness).toBe(HAND.weekend.rough);
    expect(now.paper?.wrinkle).toBe(HAND.weekend.wrinkle);
  });

  it('saved and opened again; rubbish in a file is dropped', () => {
    setTaskLevel('gluing', 0.25);
    setPieceDefault('skill', 0.75);
    const back = unpackProject(packProject(project(), [])).project;
    expect(back.pieceDefaults).toEqual({ skill: 0.75, tasks: { gluing: 0.25 } });
    expect(normalizeTaskLevels({ gluing: 'x', cutting: 7, sneezing: 1 })).toEqual({ cutting: 1 });
    expect(normalizeTaskLevels({})).toBeUndefined();
    expect(normalizePieceDefaults({ tasks: [] })).toBeUndefined();
    const same = { tasks: { cutting: 1 } };
    expect(normalizePieceDefaults(same)).toBe(same);
  });

  it('says in plain words which tasks differ', () => {
    expect(taskDiffLine(undefined)).toBe('');
    expect(taskDiffLine({ gluing: 0, cutting: 0.75 })).toBe('Not all alike: Cutting is Master paper artist, Gluing is Daycare. The rest follow this slider.');
  });
});
