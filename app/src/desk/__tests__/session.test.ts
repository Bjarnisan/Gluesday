/** The desk through the real store: what an edit leaves, what undo takes back, what a file keeps. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Layer, Project } from '../../model/types';
import { DEFAULT_STICKER } from '../../model/sticker';
import { createGlueLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer, startLoose } from '../../model/factory';
import { docForWrite, normalizeProject } from '../../project/zip';
import { createGlitterLayer } from '../../glitter/model';
import { useStore } from '../../state/store';
import { fixInPlace } from '../../state/pieceDefaults';
import { cleanDesk, normalizeDesk, setSwitch, tidyDesk } from '../log';
import { deskScene } from '../scene';
import { fromHand, handFollows, keepInHand, setPileUp, startDesk, stopDesk } from '../session';
import { AUTO_TIDY_KEEP, DESK_MAX_EVENTS, type Desk, type DeskEvent } from '../types';
import { mulberry32 } from '../../util/random';

const st = () => useStore.getState();
const desk = () => st().project.desk;
const kinds = () => (desk()?.events ?? []).map((e) => e.k);
const scene = (p: Project = st().project) => deskScene(p);
const setDesk = (fn: (d: Desk | undefined) => Desk | undefined) => st().updateProject((d) => {
  const next = fn(d.desk as Desk | undefined);
  if (next) d.desk = next;
  else delete d.desk;
}, { label: 'Desk' });
const select = (ids: string[]) => {
  st().select(ids);
  handFollows(ids);
};
function add(shape: 'star' | 'moon' | 'heart' = 'star'): string {
  const l = createShapeLayer(st().project, shape, '#c03030');
  st().addLayer(l);
  handFollows(st().selection);
  return l.id;
}
const recut = (id: string, seed: number) => st().updateLayer(id, (l) => { l.look.cut = { ...l.look.cut, seed }; }, { label: 'Cut' });

beforeEach(() => {
  stopDesk();
  setPileUp(true);
  st().setProject(createProject());
  startDesk({ picked: () => st().selection });
});
afterEach(() => stopDesk());

describe('DOC-185 / DOC-188 the desk fills as you work', () => {
  it('cutting pieces leaves offcuts, deleting them leaves something else', () => {
    expect(scene().scraps).toHaveLength(0);
    const a = add();
    expect(kinds()).toEqual(['cut']);
    const n = scene().scraps.length;
    expect(n).toBeGreaterThan(0);
    add('moon');
    expect(scene().scraps.length).toBeGreaterThan(n);
    st().removeLayers([a]);
    expect(kinds()).toEqual(['cut', 'cut', 'discard']);
  });
  it('a cut stores no outline while its piece is on the card, and keeps it when the piece goes', () => {
    const a = add();
    expect(desk()!.events[0]).toEqual({ id: 's1', sd: expect.any(Number), k: 'cut', of: a, pile: expect.anything() });
    const before = scene().scraps.map((s) => [s.key, s.x, s.y]);
    st().removeLayers([a]);
    const e = desk()!.events[0];
    expect(e.k === 'cut' && e.was?.out.length).toBeGreaterThan(0);
    expect(scene().scraps.slice(0, before.length).map((s) => [s.key, s.x, s.y])).toEqual(before);
  });
  it('tape leaves an end and, taken off, a wad; moving, resizing, hiding and renaming leave nothing', () => {
    const t = createTapeLayer(st().project, 300, 300);
    st().addLayer(t);
    expect(desk()!.events).toMatchObject([{ k: 'tape', what: 'end' }]);
    st().removeLayers([t.id]);
    expect(desk()!.events).toMatchObject([{ k: 'tape', what: 'end' }, { k: 'tape', what: 'wad' }]);
    const a = add();
    const was = desk();
    st().updateLayer(a, (l) => { l.transform.x += 30; l.transform.scale *= 1.6; l.visible = false; l.name = 'Mine'; });
    expect(desk()).toBe(was);
  });
  it('glue brushed over the edge leaves a film beside the card, glue on the card leaves none', () => {
    const g = createGlueLayer(st().project);
    st().addLayer({ ...g, strokes: [{ points: [[200, 200], [500, 500]], widthMm: 8 }] } as Layer);
    expect(kinds()).toEqual([]);
    st().updateLayer(g.id, (l) => { if (l.kind === 'glue') l.strokes.push({ points: [[200, 200], [-300, 200]], widthMm: 8 } as never); });
    expect(kinds()).toEqual(['film']);
    const [film] = scene().scraps;
    expect(film.discs!.every(([x]) => x < 0)).toBe(true);
  });
  it('glitter blown over the edge leaves specks on the side it went; glitter that stays on the card leaves none', () => {
    const g = createGlitterLayer(st().project);
    const pour = { k: 'pour', ink: 'red', seed: 5 } as never, blow = { k: 'blow', dirDeg: 90, seed: 6 } as never;
    st().addLayer({ ...g, inks: ['red'], actions: [pour], stats: { held: 900, stray: 0, seam: 0, offCard: 0 } });
    expect(kinds()).toEqual([]);
    st().updateLayer(g.id, (l) => { if (l.kind === 'glitter') { l.actions.push(blow); l.stats.offCard = 150; } });
    expect(desk()!.events).toMatchObject([{ k: 'specks', n: 150, dir: 90 }]);
    const [s] = scene().scraps;
    const right = s.discs!.filter(([x]) => x > scene().card.w).length;
    expect(right / s.discs!.length).toBeGreaterThan(0.7);
  });
  it('gluing with a wet glue drips beside the card for a messy hand, once per gluing; a glue stick does not drip', () => {
    const go = (glue: 'pva' | 'glue-stick') => {
      st().setProject(startLoose({ ...createProject(), pieceDefaults: { ...createProject().pieceDefaults, skill: 0 } } as Project));
      const id = add();
      st().updateLayer(id, (l) => { l.look.glue = { ...l.look.glue, type: glue }; });
      const film = desk()!.events.filter((e) => e.k === 'film').length;
      fixInPlace([id]);
      return [film, desk()!.events.filter((e) => e.k === 'film').length];
    };
    expect(go('glue-stick')).toEqual([0, 0]);
    expect(go('pva')).toEqual([1, 1]);
  });
  it('switching the style of the whole card leaves nothing', () => {
    add();
    const was = desk();
    st().updateProject((d) => { d.styleId = 'watercolour'; d.layers.forEach((l) => { l.look.cut = { ...l.look.cut, tool: 'torn' }; }); });
    expect(desk()).toBe(was);
  });
});

describe('DOC-186 / DOC-194 skill', () => {
  const at = (s: number) => deskScene(st().project, undefined, { skills: { cutting: s, tidiness: s } });
  it('the desk follows the skill live, and how a piece was thrown away does not change', () => {
    const ids = Array.from({ length: 8 }, () => add());
    st().removeLayers(ids.slice(0, 4));
    const stored = JSON.stringify(desk());
    const manners = (s: number) => at(s).scraps.filter((x) => desk()!.events.find((e) => e.id === x.event)!.k === 'discard').map((x) => x.key);
    expect(at(0).scraps.map((s) => s.x)).not.toEqual(at(1).scraps.map((s) => s.x));
    for (const s of [0, 0.3, 0.6, 1]) expect(manners(s)).toEqual(manners(0.5));
    expect(JSON.stringify(desk())).toBe(stored);
    const mess = (s: number) => at(s).scraps.filter((x) => !x.discs).reduce((a, x) => a + x.area, 0);
    expect(mess(0)).toBeGreaterThan(mess(1) * 1.5);
  });
  it('the skill of the card itself is the one that counts', () => {
    add();
    const p = st().project;
    const low = deskScene({ ...p, pieceDefaults: { ...p.pieceDefaults, skill: 0 } } as Project), high = deskScene({ ...p, pieceDefaults: { ...p.pieceDefaults, skill: 1 } } as Project);
    expect(low.scraps.length).not.toBe(high.scraps.length);
  });
});

describe('DOC-198 stickers', () => {
  it('one backing per put-down, and a wad when it is deleted', () => {
    const l = { ...createShapeLayer(st().project, 'heart', '#ff8899'), sticker: DEFAULT_STICKER };
    st().addLayer(l);
    expect(kinds()).toEqual(['liner']);
    expect(scene().scraps.map((s) => s.kind)).toEqual(['liner']);
    st().updateLayer(l.id, (x) => { x.transform.x += 40; });
    expect(kinds()).toEqual(['liner']);
    st().removeLayers([l.id]);
    expect(desk()!.events).toMatchObject([{ k: 'liner', was: {} }, { k: 'discard', how: 'wad' }]);
    expect(scene().scraps.map((s) => s.kind)).toEqual(['liner', 'wad']);
  });
  it('a sticker still on its backing sheet has left nothing; clear film has a see-through backing', () => {
    const l = { ...createShapeLayer(st().project, 'heart', '#ff8899'), sticker: { ...DEFAULT_STICKER, liner: true } };
    st().addLayer(l);
    expect(kinds()).toEqual([]);
    st().updateLayer(l.id, (x) => { if (x.kind === 'shape') x.sticker = { ...DEFAULT_STICKER, backing: 'clear' }; });
    expect(scene().scraps.map((s) => [s.kind, s.clear])).toEqual([['liner', true]]);
  });
});

describe('DOC-199 trying cuts in the hand is free', () => {
  it('recuts of a piece that was just added and is still picked leave nothing new', () => {
    const a = add();
    for (let i = 0; i < 5; i++) recut(a, 100 + i);
    expect(kinds()).toEqual(['cut']);
  });
  it('once it was put down, a recut throws the old piece away and opens a new cut', () => {
    const a = add();
    select([]);
    select([a]);
    recut(a, 77);
    expect(desk()!.events).toMatchObject([{ k: 'cut', was: {} }, { k: 'discard', of: a }, { k: 'cut', of: a }]);
    expect((desk()!.events[2] as { was?: unknown }).was).toBeUndefined();
    // (and that one is in the hand again)
    recut(a, 78);
    expect(kinds()).toHaveLength(3);
  });
  it('a card-wide change of pieces that are not picked leaves nothing', () => {
    add();
    add();
    select([]);
    const was = desk();
    st().updateProject((d) => d.layers.forEach((l) => { l.look.cut = { ...l.look.cut, tool: 'laser' }; }));
    expect(desk()).toBe(was);
  });
  it('Ctrl+X takes the piece in the hand: no discard, and putting it back cuts nothing; a second paste does', () => {
    const a = add();
    const piece = st().project.layers.find((l) => l.id === a)!;
    keepInHand(true, () => st().removeLayers([a]));
    expect(kinds()).toEqual(['cut']);
    fromHand(() => st().addLayer({ ...piece, id: 'back1' }));
    expect(kinds()).toEqual(['cut']);
    fromHand(() => st().addLayer({ ...piece, id: 'back2' }));
    expect(kinds()).toEqual(['cut', 'cut']);
  });
});

describe('DOC-200 undo', () => {
  it('scraps are part of the step that made them; undo and redo bring back the exact desk', () => {
    const steps = st().past.length;
    const a = add();
    expect(st().past.length).toBe(steps + 1);
    const d1 = desk(), s1 = scene();
    st().removeLayers([a]);
    const d2 = desk(), s2 = scene();
    st().undo();
    expect(desk()).toEqual(d1);
    expect(scene()).toEqual(s1);
    st().undo();
    expect(desk()).toBeUndefined();
    st().redo();
    st().redo();
    expect(desk()).toEqual(d2);
    expect(scene()).toEqual(s2);
  });
  it('Tidy and Clean are one step each and undo to the desk as it was', () => {
    add();
    add('heart');
    const s = scene();
    const steps = st().past.length;
    setDesk(tidyDesk);
    expect(st().past.length).toBe(steps + 1);
    expect(scene()).not.toEqual(s);
    setDesk(cleanDesk);
    expect(desk()).toBeUndefined();
    st().undo();
    st().undo();
    expect(scene()).toEqual(s);
  });
  it('a piece that is put back on the card takes its scrap off the desk', () => {
    const a = add();
    const piece = st().project.layers.find((l) => l.id === a)!;
    st().removeLayers([a]);
    st().addLayer(piece);
    expect(kinds()).toEqual(['cut']);
  });
  it('doing something else after an undo leaves other scraps', () => {
    const go = (seed: number) => {
      const l = createShapeLayer(st().project, 'star');
      st().addLayer({ ...l, id: 'same', seed });
      const e = desk()!.events[0].sd;
      st().undo();
      return e;
    };
    expect(go(1)).toBe(go(1));
    expect(go(1)).not.toBe(go(2));
  });
});

describe('DOC-201 a seeded log', () => {
  it('200 random sessions: the same log gives the same desk, and a new event never moves an older scrap', () => {
    for (let s = 1; s <= 200; s++) {
      const r = mulberry32(s);
      st().setProject({ ...createProject(), pieceDefaults: { ...createProject().pieceDefaults, skill: r() } } as Project);
      const seen = new Map<string, string>();
      for (let i = 0; i < 7; i++) {
        const ids = st().project.layers.map((l) => l.id);
        const u = r();
        if (u < 0.6 || !ids.length) st().addLayer(r() < 0.8 ? createShapeLayer(st().project, r() < 0.5 ? 'star' : 'rect') : createTapeLayer(st().project, 200, 200));
        else if (u < 0.85) st().removeLayers([ids[Math.floor(r() * ids.length)]]);
        else st().updateLayer(ids[0], (l) => { l.transform.x += 5; });
        handFollows([]);
        const now = deskScene(st().project).scraps;
        const at = new Map(now.map((x) => [x.key, JSON.stringify([x.x, x.y, x.rot, x.faceDown, x.rings])]));
        for (const [k, v] of seen) expect(at.get(k), `session ${s}, ${k}`).toBe(v);
        at.forEach((v, k) => seen.set(k, v));
      }
      // (a copy without any cache behind it)
      const copy = JSON.parse(JSON.stringify(st().project)) as Project;
      expect(JSON.stringify(deskScene(copy))).toBe(JSON.stringify(deskScene(st().project)));
    }
  });
  it('the log is small: outlines, never pixels, and at most 300 events', () => {
    for (let i = 0; i < 40; i++) st().removeLayers([add(i % 2 ? 'star' : 'heart')]);
    expect(JSON.stringify(desk()).length / desk()!.events.length).toBeLessThan(2500);
    const d = { v: 1 as const, events: Array.from({ length: 900 }, (_, i): DeskEvent => ({ id: `s${i + 1}`, sd: i, k: 'specks', c: '#ffffff', n: 3, dir: 0 })) };
    expect(normalizeDesk(d)!.events).toHaveLength(DESK_MAX_EVENTS);
  });

  const reopen = (p: unknown) => normalizeProject(JSON.parse(JSON.stringify(p)));
  it('a card is saved and opened with the same desk', () => {
    const a = add();
    st().addLayer({ ...createShapeLayer(st().project, 'heart'), sticker: DEFAULT_STICKER });
    st().addLayer(createTextLayer(st().project, 'Hi'));
    st().removeLayers([a]);
    setDesk(tidyDesk);
    setDesk((d) => setSwitch(d, 'left', true));
    add();
    const back = reopen(docForWrite(st().project));
    expect(back.desk).toEqual(desk());
    expect(deskScene(back)).toEqual(scene());
  });
  it('saving an opened card again changes no byte of the desk, balls thrown in a temper included', () => {
    st().updateProject((d) => { d.pieceDefaults = { ...d.pieceDefaults, skill: 0 }; });
    const ids = Array.from({ length: 12 }, () => add());
    st().addLayer(createTapeLayer(st().project, 300, 300));
    ids.forEach((id) => st().removeLayers([id]));
    expect(desk()!.events.some((e) => e.k === 'discard' && e.far)).toBe(true);
    expect(JSON.stringify(reopen(docForWrite(st().project)).desk)).toBe(JSON.stringify(desk()));
  });
  it('a card without a desk is written byte for byte as before: no key', () => {
    const p = createProject();
    expect('desk' in reopen(docForWrite(p))).toBe(false);
    expect(JSON.stringify(docForWrite(p))).not.toContain('"desk"');
    add();
    setDesk(cleanDesk);
    expect('desk' in st().project).toBe(false);
  });
  it('junk is dropped event by event, a newer version as a whole, and the card always opens', () => {
    const a = add();
    st().removeLayers([a]);
    const good = desk()!;
    const p = docForWrite(st().project) as unknown as Record<string, unknown>;
    for (const bad of [null, 7, 'x', [], {}, { v: 2, events: good.events }, { v: 1 }, { v: 1, events: 'no' }]) expect(reopen({ ...p, desk: bad }).desk).toBeUndefined();
    const junk = [null, 5, { id: 's1' }, { id: 'zz', sd: 1, k: 'cut', of: 'a' }, { id: 's3', sd: 1, k: 'cut', of: 'gone' }, { id: 's4', sd: 1, k: 'discard', of: 'a', how: 'eaten' }, { id: 's5', sd: NaN, k: 'specks' }, { id: 's6', sd: 1, k: 'film', glue: 'pva', discs: [1, 2] }, { id: 's7', sd: 1, k: 'tool', what: 'scissors' }];
    const mixed = reopen({ ...p, desk: { v: 1, events: [good.events[0], ...junk, { ...good.events[1], id: 's20' }], tidy: 1e9, auto: 'yes', extra: 1 } }).desk!;
    expect(mixed.events.map((e) => e.id)).toEqual(['s1', 's20']);
    expect(Object.keys(mixed).sort()).toEqual(['events', 'tidy', 'v']);
  });
});

describe('DOC-187 / DOC-202 / DOC-203 tidying', () => {
  it('Tidy up stacks and heaps, keeps glue films where they are and leaves some glitter', () => {
    const events: DeskEvent[] = [
      { id: 's1', sd: 3, k: 'film', glue: 'pva', discs: [-100, 500, 60] },
      { id: 's2', sd: 4, k: 'specks', c: '#ffcc00', n: 200, dir: 90 },
    ];
    st().updateProject((d) => { d.desk = { v: 1, events }; });
    add();
    const before = scene().scraps;
    setDesk(tidyDesk);
    const after = scene().scraps;
    expect(after.map((s) => s.key)).toEqual(before.map((s) => s.key));
    expect(after[0].discs).toEqual(before[0].discs);
    expect(after[1].discs!.length).toBeGreaterThan(20);
    expect(after[1].discs!.length).toBeLessThan(before[1].discs!.length / 2);
    expect(after.every((s) => s.tidied)).toBe(true);
    // new work lands untidied on top
    add();
    expect(scene().scraps.some((s) => !s.tidied)).toBe(true);
  });
  it('Clean the desk removes every scrap and keeps the settings', () => {
    add();
    setDesk((d) => setSwitch(d, 'left', true));
    setDesk(cleanDesk);
    expect(scene().scraps).toHaveLength(0);
    expect(desk()).toEqual({ v: 1, events: [], left: true });
  });
  it("'Keep it tidy as I go' tidies everything but the newest 8", () => {
    setDesk((d) => setSwitch(d, 'auto', true));
    for (let i = 0; i < 12; i++) add();
    const s = scene().scraps;
    const loose = new Set(s.filter((x) => !x.tidied).map((x) => x.event));
    expect(loose.size).toBe(AUTO_TIDY_KEEP);
    expect(loose.has('s12')).toBe(true);
    expect(loose.has('s4')).toBe(false);
  });
  it("'Let scraps pile up' off: nothing is recorded, and the desk the card has stays in it", () => {
    add();
    const was = desk();
    setPileUp(false);
    add();
    expect(desk()).toBe(was);
    setPileUp(true);
    add();
    expect(kinds()).toHaveLength(2);
  });
});

describe('DOC-191 no tools on the desk', () => {
  it('no event and no scrap can be a tool: only what is left of the work', () => {
    expect(normalizeDesk({ v: 1, events: [{ id: 's1', sd: 1, k: 'tool', of: 'scissors' }] })).toBeUndefined();
    for (let i = 0; i < 10; i++) add();
    const allowed = ['sheet', 'snip', 'strip', 'hole', 'sliver', 'char', 'ash', 'piece', 'half', 'letter', 'ball', 'wad', 'tape-end', 'liner', 'film', 'specks'];
    for (const s of scene().scraps) expect(allowed).toContain(s.kind);
  });
});

describe('off by default', () => {
  it('without the app nothing is ever recorded', () => {
    stopDesk();
    st().removeLayers([add()]);
    expect('desk' in st().project).toBe(false);
  });
});
