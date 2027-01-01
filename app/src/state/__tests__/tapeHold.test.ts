// Tape holds what it covers (model/tapeHold.ts) and the edit path keeps to it (state/tapeRule.ts).
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../store';
import { onTug, type EditMode } from '../mode';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import { holdsOf, measureHolds, tapedSets } from '../../model/tapeHold';
import { arrange, arrangeLevel } from '../../model/arrange';
import { tapeLaid } from '../../glue/tapeSkill';
import type { GlueTypeId, Layer, Project, ShapeLayer, TapeLayer } from '../../model/types';
import { nudgeSelection } from '../../ui/panels/layerOps';
import { liftTape } from '../../ui/panels/holdActions';
import { foldCard, switchPage } from '../../model/pages';
import { groupSelection } from '../groupOps';
import { pieceHold, tapedTo } from '../../ui/panels/holdState';

const st = () => useStore.getState();
let px = 1; // canvas px per mm

function card(mode: EditMode | undefined, pieces = 1): { p: Project; a: ShapeLayer[] } {
  const p = createProject({ styleId: 'cutglue' });
  px = p.canvas.dpi / 25.4;
  p.editMode = mode;
  const a = Array.from({ length: pieces }, (_, i) => piece(p, 60 + i * 60, 80, 'none'));
  p.layers = [...a];
  return { p, a };
}
function piece(p: Project, xMm: number, yMm: number, glue: GlueTypeId): ShapeLayer {
  const l = createShapeLayer(p, 'rect', '#e8b23a');
  l.width = 40 * px;
  l.height = 40 * px;
  l.transform = { ...l.transform, x: xMm * px, y: yMm * px, rotation: 0, scale: 1 };
  l.look = { ...l.look, glue: { type: glue } };
  return l;
}
/** A strip laid flat, centred at (x, y) mm. */
function strip(p: Project, xMm: number, yMm: number, lengthMm = 30, widthMm = 15, skill = 0.5): TapeLayer {
  const l = createTapeLayer(p, xMm * px, yMm * px, 0);
  l.lengthMm = lengthMm;
  l.widthMm = widthMm;
  l.laid = { ...tapeLaid(skill), v: 1 }; // (laid dead straight, so the numbers below are exact)
  return l;
}
const at = (id: string): Layer => st().project.layers.find((l) => l.id === id)!;
const xMm = (id: string) => Math.round((at(id).transform.x / px) * 100) / 100;
const drag = (id: string, dxMm: number, key = 'move:t') =>
  st().updateProject((d) => void (d.layers.find((l) => l.id === id)!.transform.x += dxMm * px), { label: 'Move', coalesce: key });
/** Lays the strip the way the tape tool does, and returns it with what it holds. */
function lay(t: TapeLayer): TapeLayer {
  st().addLayer(t);
  return at(t.id) as TapeLayer;
}

beforeEach(() => st().setProject(createProject()));

describe('what a strip holds', () => {
  it('a strip over the corner of a piece and onto the card holds it to the card', () => {
    const { p, a } = card('stuck');
    st().setProject(p);
    expect(lay(strip(p, 80, 60)).holds).toEqual({ v: 1, ids: [a[0].id], card: true });
  });
  it('a Layers row reads the same from a word as from the card, and the word stays while a piece moves (no row drawn anew)', () => {
    const { p, a } = card('dry-fit', 2);
    st().setProject(p);
    lay(strip(p, 80, 60));
    const [taped, free] = [at(a[0].id), at(a[1].id)];
    expect([tapedTo(st().project, taped), tapedTo(st().project, free)]).toEqual(['card', null]);
    for (const l of [taped, free]) expect(pieceHold({ ...st().project, layers: undefined, tapedTo: tapedTo(st().project, l) }, l)).toEqual(pieceHold(st().project, l));
    drag(a[1].id, 5);
    expect(tapedTo(st().project, at(a[0].id))).toBe('card');
  });
  it('a strip wholly on a piece is not on the card', () => {
    const { p, a } = card('stuck');
    st().setProject(p);
    expect(lay(strip(p, 60, 80)).holds).toEqual({ v: 1, ids: [a[0].id], card: false });
  });
  it('a graze holds nothing: along an edge, or a hair over a corner', () => {
    const { p } = card('stuck');
    // piece spans 40..80 x 60..100 mm
    expect(measureHolds(p, strip(p, 60, 53, 40, 15)).ids).toEqual([]); // 0.5 mm over the top edge, all along
    expect(measureHolds(p, strip(p, 93, 53, 30, 18)).ids).toEqual([]); // 2 x 2 mm over the corner
  });
  it('goes by the real outline: the empty corner of a round piece is not held', () => {
    const { p, a } = card('stuck');
    a[0].shape = 'circle';
    const round = [Array.from({ length: 90 }, (_, i): [number, number] => [20 * Math.cos((i / 90) * 2 * Math.PI), 20 * Math.sin((i / 90) * 2 * Math.PI)])];
    return import('../../model/peelMarks').then(({ setPieceOutlineSource }) => {
      setPieceOutlineSource(() => round);
      expect(measureHolds(p, strip(p, 82, 58, 12, 12)).ids).toEqual([]);
      expect(measureHolds(p, strip(p, 80, 80, 20, 12)).ids).toEqual([a[0].id]);
      setPieceOutlineSource(null);
    });
  });
  it('only what lies under it, and only the topmost paper', () => {
    const { p, a } = card('stuck');
    const over = piece(p, 60, 80, 'none'); // covers the first completely
    p.layers.push(over);
    expect(measureHolds(p, strip(p, 80, 60)).ids).toEqual([over.id]);
    const under = strip(p, 80, 60);
    p.layers.unshift(under);
    expect(measureHolds(p, under).ids).toEqual([]);
    expect(a).toHaveLength(1);
  });
  it('is read again when the strip is moved, and a piece slid under it later is not caught', () => {
    const { p, a } = card('stuck', 2);
    st().setProject(p);
    const t = lay(strip(p, 80, 60));
    drag(t.id, 60);
    expect((at(t.id) as TapeLayer).holds?.ids).toEqual([a[1].id]);
    drag(t.id, -130, 'move:2');
    expect((at(t.id) as TapeLayer).holds?.ids).toEqual([]);
    drag(a[0].id, -50, 'move:3'); // under the strip now
    expect((at(t.id) as TapeLayer).holds?.ids).toEqual([]);
  });
});

describe('several strips laid at once (pasted)', () => {
  it('each holds what it holds measured alone', () => {
    const { p } = card('stuck', 5), strips = [strip(p, 80, 60), strip(p, 140, 60), strip(p, 90, 80, 50), strip(p, 300, 190), strip(p, 200, 100, 90, 25)];
    st().setProject(p);
    st().updateProject((d) => void d.layers.push(...strips), { label: 'Paste' });
    const now = st().project, laid = now.layers.filter((l): l is TapeLayer => l.kind === 'tape');
    expect(laid.map((t) => t.holds)).toEqual(laid.map((t) => measureHolds(now, t)));
    expect(new Set(laid.map((t) => t.holds!.ids.length)).size).toBeGreaterThan(1);
  });
});

describe('pieces that cannot reach a strip', () => {
  it('are passed over, and what it holds is the same: their outlines are not even asked for', async () => {
    const { setPieceOutlineSource } = await import('../../model/peelMarks');
    const { seeded } = await import('../../project/__tests__/workedCard');
    const rnd = seeded(9), { p } = card('stuck', 0);
    for (let i = 0; i < 60; i++) {
      const l = piece(p, 10 + 180 * rnd(), 10 + 250 * rnd(), 'none');
      l.transform = { ...l.transform, rotation: 6 * rnd(), scale: 0.2 + 0.9 * rnd(), ...(i % 3 ? {} : { aspect: 0.5 + rnd() }) };
      p.layers.push(l);
    }
    // (an outline that is not round its middle and reaches out of its box: a star that leans)
    const shape = (l: Layer): [number, number][] => Array.from({ length: 11 }, (_, k) => { const a = (k / 11) * 6.283, r = (k % 2 ? 14 : 27) * l.transform.scale; return [r * Math.cos(a) * (l.transform.aspect ?? 1) + 4 * l.transform.scale, r * Math.sin(a)]; });
    let asked = 0;
    const outline = (l: Layer): [number, number][][] => (asked++, [shape(l)]), reach = (l: Layer): number => Math.max(...shape(l).map(([x, y]) => Math.hypot(x, y)));
    const strips = Array.from({ length: 25 }, () => strip(p, 190 * rnd(), 270 * rnd(), 10 + 60 * rnd(), 8 + 20 * rnd()));
    try {
      setPieceOutlineSource(outline);
      const all = strips.map((t) => measureHolds(p, t)), every = asked;
      asked = 0;
      setPieceOutlineSource(outline, reach);
      expect(strips.map((t) => measureHolds(p, t))).toEqual(all);
      expect(all.some((h) => h.ids.length > 1)).toBe(true);
      expect(asked).toBeLessThan(every / 2);
    } finally {
      setPieceOutlineSource(null);
    }
  });
});

describe('Arrange', () => {
  it('a taped set is moved as one, and its strip still holds it', () => {
    const { p, a } = card('dry-fit', 2);
    st().setProject(p);
    const t = lay(strip(p, 80, 60));
    const outlines = (id: string) => {
      const l = at(id), w = l.kind === 'tape' ? 30 : 20, h = l.kind === 'tape' ? 7.5 : 20;
      const { x, y } = l.transform;
      return [[[x - w * px, y - h * px], [x + w * px, y - h * px], [x + w * px, y + h * px], [x - w * px, y + h * px]] as [number, number][]];
    };
    let moved = false;
    for (let seed = 1; seed <= 6; seed++) {
      const r = arrange(st().project, outlines, { seed, level: arrangeLevel(st().project), tied: [[a[0].id, t.id]] });
      if (!r.transforms.has(a[0].id)) continue;
      moved = true;
      expect(r.transforms.has(t.id)).toBe(true);
      st().updateProject((d) => {
        for (const l of d.layers) {
          const to = r.transforms.get(l.id);
          if (to) l.transform = { ...to };
        }
      }, { label: 'Arrange' });
      expect((at(t.id) as TapeLayer).holds?.ids).toContain(a[0].id);
    }
    expect(moved).toBe(true);
  });
});

describe('moving a taped piece', () => {
  for (const mode of ['dry-fit', 'stuck', 'keeps', undefined] as const) {
    it(`held to the card it does not slide (${mode ?? 'no mode chosen'}), with a tug and no undo step`, () => {
      const { p, a } = card(mode);
      st().setProject(p);
      lay(strip(p, 80, 60));
      const steps = st().past.length;
      const heard: string[][] = [];
      const off = onTug((_, tapes) => heard.push([...tapes]));
      drag(a[0].id, 10);
      drag(a[0].id, 0.01);
      st().select([a[0].id]);
      nudgeSelection(px, 0);
      st().updateProject((d) => void (d.layers.find((l) => l.id === a[0].id)!.transform.rotation += 0.5), { label: 'Rotate' });
      off();
      expect(xMm(a[0].id)).toBe(60);
      expect(at(a[0].id).transform.rotation).toBe(0);
      expect(st().past.length).toBe(steps);
      expect(st().project.peels).toBeUndefined();
      expect(heard[0]).toHaveLength(1);
    });
  }
  it('leaves no mark: one lift and it moves, and nothing is left behind', () => {
    const { p, a } = card('dry-fit');
    st().setProject(p);
    lay(strip(p, 80, 60));
    drag(a[0].id, 10);
    expect(xMm(a[0].id)).toBe(60);
    expect(liftTape([a[0].id])).toBe(1);
    drag(a[0].id, 10, 'move:after');
    expect(xMm(a[0].id)).toBe(70);
    expect(st().project.peels).toBeUndefined();
  });
  it('a taped pair dragged over another piece does not pick it up on the way', () => {
    const { p, a } = card('stuck');
    const b = piece(p, 100, 80, 'none');
    const below = piece(p, 180, 80, 'none');
    p.layers.push(b, below);
    st().setProject(p);
    const t = lay(strip(p, 80, 80, 20, 12));
    for (let i = 0; i < 12; i++) drag(a[0].id, 10);
    expect((at(t.id) as TapeLayer).holds?.ids).toEqual([a[0].id, b.id]);
    expect(xMm(below.id)).toBe(180);
  });
  it('a group with one taped piece stays whole, and lifting for the group frees it', () => {
    const { p, a } = card('stuck', 2);
    st().setProject(p);
    st().select([a[0].id, a[1].id]);
    expect(groupSelection().groupId).toBeDefined();
    lay(strip(p, 80, 60));
    st().select([a[0].id, a[1].id]);
    nudgeSelection(10 * px, 0);
    expect(xMm(a[0].id)).toBe(60);
    expect(liftTape(a.map((l) => l.id))).toBe(1);
    st().select([a[0].id, a[1].id]);
    nudgeSelection(10 * px, 0);
    expect([xMm(a[0].id), xMm(a[1].id)]).toEqual([70, 130]);
  });
  it('tape on an inside page of a card that opens holds there', () => {
    const { p, a } = card('stuck');
    st().setProject(switchPage(foldCard(p, 'side'), 'inside-right'));
    const l = piece(st().project, 60, 80, 'none');
    st().addLayer(l);
    lay(strip(st().project, 80, 60));
    drag(l.id, 10);
    expect(xMm(l.id)).toBe(60);
    st().updateProject((d) => Object.assign(d, switchPage(d as Project, 'front')), { label: 'Turn the page' });
    st().updateProject((d) => Object.assign(d, switchPage(d as Project, 'inside-right')), { label: 'Turn the page' });
    drag(l.id, 10, 'move:back');
    expect(xMm(l.id)).toBe(60);
    expect(a).toHaveLength(1);
  });
  it('lifting a strip that lay half on a piece marks only the card', () => {
    const { p, a } = card('stuck');
    st().setProject(p);
    lay(strip(p, 80, 60));
    liftTape([a[0].id]);
    const m = st().project.peels![0];
    expect(m.within).toHaveLength(2); // the box around the strip, less the piece
  });
  it('lifting the tape lets go, leaves the mark of peeled tape, and undo puts it back', () => {
    const { p, a } = card('stuck');
    st().setProject(p);
    const t = lay(strip(p, 80, 60));
    expect(liftTape([a[0].id])).toBe(1);
    expect(st().past[st().past.length - 1].label).toBe('Lift the tape');
    const marks = st().project.peels!;
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ glue: 'tape-corners', kind: 'scar', layerId: t.id, along: true, w: 30, h: 15 });
    drag(a[0].id, 10);
    expect(xMm(a[0].id)).toBe(70);
    st().undo();
    st().undo();
    expect(at(t.id)).toBeDefined();
    expect(st().project.peels).toBeUndefined();
  });
  it('a God-like hand leaves no mark, and neither does lifting while moving leaves no mark', () => {
    for (const [mode, skill] of [['stuck', 1], ['dry-fit', 0]] as const) {
      const { p, a } = card(mode);
      st().setProject(p);
      lay(strip(p, 80, 60, 30, 15, skill));
      expect(liftTape([a[0].id])).toBe(1);
      expect(st().project.peels).toBeUndefined();
    }
  });
  it('two loose pieces taped only to each other move together, by mouse and by key, turned as one', () => {
    const { p, a } = card('stuck');
    const b = piece(p, 100, 80, 'none'); // edge to edge with the first
    p.layers.push(b);
    st().setProject(p);
    const t = lay(strip(p, 80, 80, 20, 12));
    expect(t.holds).toEqual({ v: 1, ids: [a[0].id, b.id], card: false });
    drag(a[0].id, 5);
    expect([xMm(a[0].id), xMm(b.id), xMm(t.id)]).toEqual([65, 105, 85]);
    st().select([b.id]);
    nudgeSelection(5 * px, 0);
    expect([xMm(a[0].id), xMm(b.id), xMm(t.id)]).toEqual([70, 110, 90]);
    st().updateProject((d) => void (d.layers.find((l) => l.id === a[0].id)!.transform.rotation = Math.PI), { label: 'Rotate' });
    expect(xMm(b.id)).toBe(30);
    expect(tapedSets(st().project)).toHaveLength(1);
    expect(st().project.peels).toBeUndefined();
  });
  it('a piece that is glued and taped needs the tape lifted first, then the glue says what happens', () => {
    for (const mode of ['stuck', 'keeps'] as const) {
      const { p, a } = card(mode);
      a[0].look = { ...a[0].look, glue: { type: 'glue-stick' } };
      st().setProject(p);
      lay(strip(p, 80, 60));
      drag(a[0].id, 10);
      expect(xMm(a[0].id)).toBe(60);
      liftTape([a[0].id]);
      drag(a[0].id, 10, 'move:after');
      expect(xMm(a[0].id)).toBe(mode === 'keeps' ? 60 : 70);
    }
  });
  it('not allowed: pieces only tied to each other stay when one of them is glued', () => {
    const { p, a } = card('keeps');
    const b = piece(p, 100, 80, 'glue-stick');
    p.layers.push(b);
    st().setProject(p);
    lay(strip(p, 80, 80, 20, 12));
    drag(a[0].id, 5);
    expect([xMm(a[0].id), xMm(b.id)]).toEqual([60, 100]);
  });
  it('dragging the piece and its strip together lifts the strip and takes both', () => {
    const { p, a } = card('stuck');
    st().setProject(p);
    const t = lay(strip(p, 80, 60));
    st().select([a[0].id, t.id]);
    nudgeSelection(10 * px, 0); // (stuck down: the first press only says what it will cost)
    expect([xMm(a[0].id), xMm(t.id)]).toEqual([60, 80]);
    nudgeSelection(10 * px, 0);
    expect([xMm(a[0].id), xMm(t.id)]).toEqual([70, 90]);
    expect((at(t.id) as TapeLayer).holds?.ids).toEqual([a[0].id]);
  });
  it('a hidden strip holds nothing; a strip with nothing written on it holds what it covers', () => {
    const { p, a } = card('stuck');
    const t = strip(p, 80, 60);
    p.layers.push(t);
    st().setProject(p);
    expect(tapedSets(st().project)).toHaveLength(1);
    drag(a[0].id, 10);
    expect(xMm(a[0].id)).toBe(60);
    st().updateLayer(t.id, (l) => void (l.visible = false));
    drag(a[0].id, 10, 'move:4');
    expect(xMm(a[0].id)).toBe(70);
  });
});

describe('the taped sets are kept for the card as it is', () => {
  /** Worked out anew: a copy of the layer list is a card never asked about before. */
  const anew = (p: Project) => tapedSets({ ...p, layers: [...p.layers] });
  /** A card of loose pieces, groups, hidden and locked pieces, laid and unread strips, strips on strips. */
  function busyCard(seed: number): void {
    let s = seed;
    const r = (): number => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const { p, a } = card(r() < 0.5 ? 'stuck' : 'dry-fit', 0);
    for (let i = 0; i < 10; i++) {
      const l = piece(p, 30 + r() * 120, 30 + r() * 160, r() < 0.3 ? 'pva' : 'none');
      l.visible = r() > 0.15;
      l.locked = r() < 0.15;
      a.push(l);
    }
    p.layers = [...a];
    // strips with nothing written on them (a card file made by hand): what they cover is measured
    for (let i = 0; i < 3; i++) p.layers.push(strip(p, 30 + r() * 120, 30 + r() * 160));
    st().setProject(p);
    for (let g = 0; g < 2; g++) {
      st().select([a[Math.floor(r() * 10)].id, a[Math.floor(r() * 10)].id].filter((id, i, all) => all.indexOf(id) === i));
      groupSelection();
    }
    for (let i = 0; i < 5; i++) {
      const t = lay(strip(p, 30 + r() * 120, 30 + r() * 160, 20 + r() * 40));
      if (r() < 0.2) st().updateLayer(t.id, (l) => void (l.visible = false));
    }
    const gs = st().project.groups?.list ?? [];
    if (gs.length) st().updateProject((d) => void (d.groups!.list[0].visible = r() < 0.5), { label: 'Hide group' });
  }

  it('gives the same answer as working it out anew, on cards of every kind', () => {
    let taped = 0;
    for (let seed = 1; seed <= 25; seed++) {
      busyCard(seed);
      const p = st().project;
      expect(tapedSets(p)).toEqual(anew(p));
      taped += tapedSets(p).length;
      // moved, hidden, a group changed: a new answer, again the same as anew
      const one = p.layers.find((l) => l.kind === 'shape')!;
      drag(one.id, 7, `k:${seed}`);
      expect(tapedSets(st().project)).toEqual(anew(st().project));
      if (st().project.groups?.list.length) {
        st().updateProject((d) => void (d.groups!.list[0].visible = !d.groups!.list[0].visible), { label: 'Show group' });
        expect(tapedSets(st().project)).toEqual(anew(st().project));
      }
    }
    expect(taped).toBeGreaterThan(10); // (the cards do have taped sets)
  });

  it('a change of the view works out nothing; a changed group or canvas gives a new answer', () => {
    busyCard(3);
    const before = tapedSets(st().project);
    st().setUi({ zoom: 0.7, panX: 12, panY: -30 });
    st().select([]);
    expect(tapedSets(st().project)).toBe(before);
    const p = st().project;
    expect(tapedSets({ ...p, groups: p.groups && { ...p.groups } })).not.toBe(before);
    expect(tapedSets({ ...p, canvas: { ...p.canvas } })).not.toBe(before);
  });

  it('a strip with nothing written on it is measured anew when the canvas changes', () => {
    const { p, a } = card('stuck');
    const t = strip(p, 80, 60);
    p.layers.push(t);
    expect(holdsOf(p, t)).toEqual({ v: 1, ids: [a[0].id], card: true });
    // the same layers on a card cut down to 64 mm wide: the strip (65 to 95 mm) no longer reaches the card
    const cut = { ...p, canvas: { ...p.canvas, widthPx: 64 * px } };
    expect(holdsOf(cut, t)).toEqual({ v: 1, ids: [a[0].id], card: false });
    expect(holdsOf(cut, t)).toEqual(measureHolds(cut, t));
  });
});
