/**
 * One drag is ONE undo step, for every tool that drags, however long the drag lasts (project/history/coalesce.ts).
 *
 * The cause of the second step: edits merged only while they came less than 1.2 s apart, so a drag that rested longer than
 * that (a piece held still and then moved on, a glue brush resting, a slider held while the render catches up) made a new
 * step for the rest of the drag. Now a drag holds its step from pointer down to release (beginDrag .. endDrag).
 *
 * Each test makes the store calls the tool makes (as state/__tests__/history.test.ts does for the Viewport), with the
 * clock moved on by seconds between two edits; the last part reads the handlers' source to check each one holds its drag.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { continueLastStep, endCoalesce, markHistory, rewindTo, useStore } from '../../../state/store';
import { beginDrag, endDrag } from '../../../project/history/coalesce';
import { createGlueLayer, createProject, createShapeLayer } from '../../../model/factory';
import type { GlueLayer, Layer, Project, Vec2 } from '../../../model/types';
import { duplicateSelection } from '../../panels/layerOps';
import { moveTo, rotateTo, scaleTo, snapshotOf, type Snapshot } from '../groupCanvas';
import { commitRecuts, holdCut, scaleStartOf } from '../recutEdit';
import { edgeGeometry, stretchSingle } from '../stretch';
import { setPieceDefault } from '../../../state/pieceDefaults';
import { framingOf, moveFraming, writeFraming } from '../../../model/cardFraming';
import { readSrc } from '../../level/__tests__/nodeFs';

const st = () => useStore.getState();
const layer = (id: string) => st().project.layers.find((l) => l.id === id)!;

/** The clock the store reads (performance.now). `rest(ms)` moves it on, as a pointer resting mid-drag. */
let clock = 0;
const rest = (ms: number) => void (clock += ms);
const LONG = 5_000; // far past the 1.2 s window

beforeEach(() => {
  clock = 1_000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  endCoalesce();
  vi.restoreAllMocks();
});

/** A fresh card with a star and a heart, opened (no history, nothing picked). */
function open(): { p: Project; star: Layer; heart: Layer } {
  const p = createProject({ name: 'Drag card' });
  const star = createShapeLayer(p, 'star', '#b3202a');
  p.layers.push(star);
  const heart = createShapeLayer(p, 'heart', '#2a7d3b');
  p.layers.push(heart);
  st().setProject(p, { savedName: 'Drag card' });
  endCoalesce();
  return { p, star, heart };
}

/** Runs one drag the way the Viewport does: the step is held from pointer down (`begin`) to release (`release`). */
function drag(key: string, ticks: Array<() => void>, atRelease?: () => void): void {
  const token = beginDrag(key);
  try {
    for (const tick of ticks) {
      tick();
      rest(LONG);
    }
    atRelease?.();
  } finally {
    endDrag(token);
  }
}

describe('select tool: Move', () => {
  it('a move that rests for seconds between ticks is one step', () => {
    const { star } = open();
    const t0 = new Map<string, Snapshot>([[star.id, snapshotOf(star)]]);
    const tick = (dx: number) => () =>
      st().updateProject(
        (d) => {
          for (const l of d.layers) {
            const t = t0.get(l.id);
            if (t) moveTo(l, t, dx, 0);
          }
        },
        { label: 'Move', coalesce: 'move:1' },
      );
    drag('move:1', [tick(10), tick(20), tick(40)]);
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Move');
    expect(layer(star.id).transform.x).toBe(star.transform.x + 40);
    st().undo();
    expect(layer(star.id).transform.x).toBe(star.transform.x);
  });

  it('without the drag held, the same ticks made two steps (the bug)', () => {
    const { star } = open();
    for (const x of [10, 20]) {
      st().updateLayer(star.id, (l) => void (l.transform.x = x), { label: 'Move', coalesce: 'move:bug' });
      rest(LONG);
    }
    expect(st().past).toHaveLength(2);
  });

  it('Alt-drag: the copy and a long move are one step named "Copy by dragging"', () => {
    const { star } = open();
    st().select([star.id]);
    const key = 'move:2';
    let copies: string[] = [];
    const tick = (dx: number) => () =>
      st().updateProject((d) => void d.layers.filter((l) => copies.includes(l.id)).forEach((l) => (l.transform.x = star.transform.x + dx)), {
        label: 'Move',
        coalesce: key,
      });
    drag(key, [
      () => {
        // the copy is made when the pointer first moves, after the drag began
        copies = duplicateSelection(0);
        continueLastStep('Copy by dragging', key);
      },
      tick(30),
      tick(60),
    ]);
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Copy by dragging');
    st().undo();
    expect(st().project.layers).toHaveLength(2);
  });

  it('Escape after a long rest takes the whole drag back and leaves no step', () => {
    const { star } = open();
    const before = st().project;
    const mark = markHistory();
    const token = beginDrag('move:3');
    st().updateLayer(star.id, (l) => void (l.transform.x += 5), { label: 'Move', coalesce: 'move:3' });
    rest(LONG);
    st().updateLayer(star.id, (l) => void (l.transform.x += 5), { label: 'Move', coalesce: 'move:3' });
    expect(rewindTo(mark)).toBe(true);
    endDrag(token);
    expect(st().project).toBe(before);
    expect(st().past).toHaveLength(0);
  });

  it('two moves of the same piece, one right after the other, are two steps', () => {
    const { star } = open();
    for (const key of ['move:4', 'move:5']) drag(key, [() => st().updateLayer(star.id, (l) => void (l.transform.x += 5), { label: 'Move', coalesce: key })]);
    expect(st().past).toHaveLength(2);
  });
});

describe('select tool: Scale (corner handle)', () => {
  it('a long scale is one step, the re-cut at release included', () => {
    const { star } = open();
    const t0 = new Map<string, Snapshot>([[star.id, snapshotOf(star)]]);
    const starts = new Map([[star.id, scaleStartOf(star)]]);
    const c: Vec2 = [star.transform.x, star.transform.y];
    const tick = (f: number) => () =>
      st().updateProject(
        (d) => {
          for (const l of d.layers) {
            const t = t0.get(l.id);
            if (!t) continue;
            scaleTo(l, t, c, f, true);
            holdCut(l as Layer, starts.get(l.id));
          }
        },
        { label: 'Scale', coalesce: 'xf:1' },
      );
    let recut = 0;
    drag('xf:1', [tick(1.1), tick(1.6), tick(2)], () => (recut = commitRecuts(starts, 'xf:1', 'Scale')));
    expect(recut).toBe(1); // crossed the band: cut again at release
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Scale');
    st().undo();
    expect(layer(star.id).transform.scale).toBe(star.transform.scale);
    expect(layer(star.id).cutScale).toBe(star.cutScale);
  });
});

describe('select tool: Stretch (edge chip)', () => {
  it('a long stretch is one step, the re-cut at release included', () => {
    const { star } = open();
    const starts = new Map([[star.id, scaleStartOf(star)]]);
    const t = star.transform;
    const geom = edgeGeometry([[0, 0], [100, 0], [100, 100], [0, 100]], 1)!;
    const base = { x: t.x, y: t.y, rotation: t.rotation, scale: t.scale, aspect: t.aspect ?? 1 };
    const tick = (d: number) => () => {
      const r = stretchSingle(base, geom, d, { shift: true, alt: false });
      st().updateProject(
        (draft) => {
          const l = draft.layers.find((x) => x.id === star.id)!;
          l.transform.x = r.x;
          l.transform.y = r.y;
          l.transform.scale = r.scale;
          holdCut(l as Layer, starts.get(l.id));
        },
        { label: 'Stretch', coalesce: 'xf:2' },
      );
    };
    drag('xf:2', [tick(20), tick(60), tick(100)], () => commitRecuts(starts, 'xf:2', 'Stretch'));
    expect(layer(star.id).transform.scale).not.toBe(star.transform.scale);
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Stretch');
    st().undo();
    expect(layer(star.id).transform.scale).toBe(star.transform.scale);
  });
});

describe('select tool: Rotate', () => {
  it('a long turn is one step', () => {
    const { star } = open();
    const t0 = new Map<string, Snapshot>([[star.id, snapshotOf(star)]]);
    const c: Vec2 = [star.transform.x, star.transform.y];
    const tick = (a: number) => () =>
      st().updateProject(
        (d) => {
          for (const l of d.layers) {
            const t = t0.get(l.id);
            if (t) rotateTo(l, t, c, a, true, null);
          }
        },
        { label: 'Rotate', coalesce: 'xf:3' },
      );
    drag('xf:3', [tick(0.2), tick(0.5), tick(1)]);
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Rotate');
    st().undo();
    expect(layer(star.id).transform.rotation).toBe(star.transform.rotation);
  });
});

describe('glue tool (and the glitter tool\'s glue step)', () => {
  const strokeTick = (id: string, key: string, pt: Vec2) => () =>
    st().updateLayer(
      id,
      (l) => {
        const strokes = (l as GlueLayer).strokes;
        strokes[strokes.length - 1]?.points.push(pt);
      },
      { label: 'Glue stroke', coalesce: key },
    );

  for (const glue of ['pva', 'hot-glue'] as const) {
    it(`a new ${glue} smear with long rests is one step ("Glue smear")`, () => {
      const { p } = open();
      const l = createGlueLayer(p);
      l.glue = glue;
      l.strokes = [{ points: [[0, 0]], widthMm: 4 }];
      const key = `glue:${glue}`;
      drag(key, [
        () => st().updateProject((d) => void d.layers.push(l as never), { label: 'Glue smear', coalesce: key }),
        strokeTick(l.id, key, [10, 0]),
        strokeTick(l.id, key, [20, 5]),
      ]);
      expect(st().past).toHaveLength(1);
      expect(st().past[0].label).toBe('Glue smear');
      expect((layer(l.id) as GlueLayer).strokes[0].points).toHaveLength(3);
      st().undo();
      expect(st().project.layers.some((x) => x.id === l.id)).toBe(false);
    });
  }

  it('a stroke onto a glue layer that is there already, with long rests, is one step ("Glue stroke")', () => {
    const { p } = open();
    const l = createGlueLayer(p);
    l.strokes = [{ points: [[0, 0]], widthMm: 4 }];
    st().addLayer(l);
    endCoalesce();
    const before = st().past.length;
    const key = 'glue:onto';
    drag(key, [
      () => st().updateLayer(l.id, (x) => void (x as GlueLayer).strokes.push({ points: [[50, 50]], widthMm: 4 }), { label: 'Glue stroke', coalesce: key }),
      strokeTick(l.id, key, [60, 50]),
      strokeTick(l.id, key, [70, 55]),
    ]);
    expect(st().past).toHaveLength(before + 1);
    expect((layer(l.id) as GlueLayer).strokes).toHaveLength(2);
    st().undo();
    expect((layer(l.id) as GlueLayer).strokes).toHaveLength(1);
  });
});

describe('sliders (kit Slider: a drag without a key)', () => {
  it('a slider held still for seconds mid-drag is one step', () => {
    open();
    const token = beginDrag();
    for (const v of [0.2, 0.4, 0.7]) {
      setPieceDefault('skill', v, { coalesce: true });
      rest(LONG);
    }
    endDrag(token);
    expect(st().past).toHaveLength(1);
  });

  it('two quick drags of the same slider are two steps (UI-L5)', () => {
    open();
    for (const v of [0.3, 0.6]) {
      const token = beginDrag();
      setPieceDefault('skill', v, { coalesce: true });
      endDrag(token);
    }
    expect(st().past).toHaveLength(2);
  });
});

describe('card picture framing (dragging the picture in the panel)', () => {
  it('a long drag of the picture is one step', () => {
    open();
    st().updateProject((d) => writeFraming(d.background, { zoom: 2, ox: 0, oy: 0 }), { label: 'Zoom card picture' });
    endCoalesce();
    const before = st().past.length;
    const from = framingOf(st().project.background);
    const key = 'pic-move:1';
    const tick = (dx: number) => () =>
      st().updateProject((d) => writeFraming(d.background, moveFraming(from, dx, 0, 800, 600, 1000, 700)), { label: 'Move card picture', coalesce: key });
    drag(key, [tick(-20), tick(-60), tick(-90)]);
    expect(st().past).toHaveLength(before + 1);
  });
});

describe('every drag handler holds its drag (source)', () => {
  it('the Viewport: each gesture that edits while the pointer moves has a key, and begin() holds a step for it', async () => {
    const src = await readSrc('ui/viewport/Viewport.tsx');
    const type = src.slice(src.indexOf('type Gesture ='), src.indexOf('/** The match and the fire'));
    const kinds = type.split(/\n {2}\| /).map((part) => ({ kind: /kind: '(\w+)'/.exec(part)?.[1], keyed: /\bkey: string/.test(part) })).filter((k) => k.kind);
    const keyed = kinds.filter((k) => k.keyed).map((k) => k.kind);
    // the tools tested above: if a gesture gains a key, it needs a test here
    expect(keyed.sort()).toEqual(['glue', 'move', 'rotate', 'scale', 'stretch']);

    // the pointer-move cases that write the card are exactly the keyed gestures
    const move = src.slice(src.indexOf('const onPointerMove'), src.indexOf('const finish ='));
    const cases = move.split(/\n {6}case '/).slice(1);
    const editing = cases.filter((c) => /updateProject\(|updateLayer\(|applyMove\(|applyStretch\(/.test(c)).map((c) => c.slice(0, c.indexOf("'")));
    expect(editing.sort()).toEqual(keyed.sort());

    const begin = src.slice(src.indexOf('const begin = '), src.indexOf('const startTransform'));
    expect(begin).toMatch(/if \('key' in g\) dragToken\.current = beginDrag\(g\.key\)/);
    const release = src.slice(src.indexOf('const release = '), src.indexOf('const drawnBy'));
    expect(release).toMatch(/finish\(e\);[\s\S]*finally[\s\S]*endDrag\(dragToken\.current\)/);
    expect(src).toMatch(/onPointerUp = [\s\S]*?release\(e\);/);
    expect(src).toMatch(/onPointerCancel=\{\(\) => release\(null\)\}/);
    expect(src.match(/\bfinish\(/g)).toHaveLength(1); // only through release
    // taken away in the middle of a drag (no pointer up): the held step ends on unmount (mounted tests: dragUnmount.test.tsx)
    expect(src).toMatch(/useEffect\(\(\) => \(\) => endDrag\(dragToken\.current\), \[\]\);/);
    const cancel = src.slice(src.indexOf('cancelGesture()'), src.indexOf('pasteFiles'));
    expect(cancel).toMatch(/rewindTo\(g\.mark\);\s*endDrag\(dragToken\.current\);/);

    // the glue tool's first edit comes after begin(): it is in the held step
    const glue = src.slice(src.indexOf('const startGlue'), src.indexOf('const applyMove'));
    for (const branch of glue.split('const l = createGlueLayer')) expect(branch.indexOf("begin({ kind: 'glue'")).toBeLessThan(branch.search(/updateLayer\(|updateProject\(/));
  });

  it('the re-cut at release relies on the held drag, not on renewing the newest step', async () => {
    const src = await readSrc('ui/viewport/recutEdit.ts');
    expect(src).not.toMatch(/continueLastStep\(/);
  });

  it('the kit Slider, the card picture framing and the quick stage hold their drags', async () => {
    const kit = await readSrc('ui/kit/index.tsx');
    expect(kit).toMatch(/onPointerDown=\{\(e\) => \{\s*gripped\(e\.currentTarget\);\s*drag\.current = beginDrag\(\);/);
    expect(kit).toMatch(/onPointerUp=\{\(e\) => \{[\s\S]*?endDrag\(drag\.current\);/);
    expect(kit).toMatch(/onPointerCancel=\{gestureEnd\}/);
    const framing = await readSrc('ui/panels/CardPictureFraming.tsx');
    expect(framing).toMatch(/token: beginDrag\(key\)/);
    expect(framing).toMatch(/endDrag\(g\.token\)/);
    const quick = await readSrc('quick/QuickStage.tsx');
    expect(quick).toMatch(/const token = beginDrag\(\);\s*try \{\s*place\([\s\S]*?\} finally \{\s*endDrag\(token\);/);
  });
});
