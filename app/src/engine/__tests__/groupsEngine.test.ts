/**
 * Layer groups in the Engine (real builds, in node): a piece hidden by its group is not built, not drawn (renderInput, which
 * the export uses too), not hit-tested; a piece locked by its group cannot be picked by the click hit test; a card without
 * groups behaves exactly as before.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project, ShapeLayer } from '../../model/types';
import type { GroupSet } from '../../model/groups';

type EngineModule = typeof import('../Engine');
let E: EngineModule;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../Engine');
  E.engine.builder.setWorkers(false);
});

const SET = (list: GroupSet['list'], parent: GroupSet['parent']): GroupSet => ({ v: 1, list, parent });

interface Card {
  p: Project;
  a: ShapeLayer;
  b: ShapeLayer;
  c: ShapeLayer;
  /** Canvas point at the middle of each piece. */
  at: Record<'a' | 'b' | 'c', [number, number]>;
}

/** Three well-apart rectangles a, b, c (bottom to top), all built. a and b share the group "Sleigh" when `grouped`. */
async function card(opts: { grouped?: boolean; hidden?: boolean; locked?: boolean } = {}): Promise<Card> {
  const p = createProject({ dpi: 60 });
  const mk = (x: number): ShapeLayer => {
    const l = createShapeLayer(p, 'rect');
    l.transform = { ...l.transform, x, y: 300, rotation: 0 };
    return l;
  };
  const a = mk(200);
  const b = mk(500);
  const c = mk(800);
  p.layers = [a, b, c];
  if (opts.grouped) {
    p.groups = SET(
      [{ id: 'g_1', name: 'Sleigh', visible: !opts.hidden, locked: !!opts.locked }],
      { [a.id]: 'g_1', [b.id]: 'g_1' },
    );
  }
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  E.engine.setProject(p);
  return { p, a, b, c, at: { a: [200, 300], b: [500, 300], c: [800, 300] } };
}

describe('hit testing and groups', () => {
  it('a card without groups: every piece is hit at its middle, as before', async () => {
    const k = await card();
    expect(E.engine.hitTest(...k.at.a)).toBe(k.a.id);
    expect(E.engine.hitTest(...k.at.b)).toBe(k.b.id);
    expect(E.engine.hitTest(...k.at.c)).toBe(k.c.id);
    expect(E.engine.hitTest(...[1000, 40] as [number, number])).toBeNull();
  });

  it('a visible, unlocked group changes nothing', async () => {
    const k = await card({ grouped: true });
    expect(E.engine.hitTest(...k.at.a)).toBe(k.a.id);
    expect(E.engine.hitTest(...k.at.b)).toBe(k.b.id);
    expect(E.engine.hitTest(...k.at.c)).toBe(k.c.id);
  });

  it('a hidden group hides its members from hit testing, even when locked pieces are asked for; the others are still hit', async () => {
    const k = await card({ grouped: true, hidden: true });
    expect(E.engine.hitTest(...k.at.a)).toBeNull();
    expect(E.engine.hitTest(...k.at.b)).toBeNull();
    expect(E.engine.hitTest(...k.at.a, { includeLocked: true })).toBeNull();
    expect(E.engine.hitTest(...k.at.c)).toBe(k.c.id);
    // showing the group again brings them back with no rebuild needed
    E.engine.setProject({ ...k.p, groups: SET([{ id: 'g_1', name: 'Sleigh', visible: true, locked: false }], k.p.groups!.parent) });
    expect(E.engine.hitTest(...k.at.a)).toBe(k.a.id);
  });

  it('a locked group makes its members unselectable by the click hit test; includeLocked still finds them; the others are unaffected', async () => {
    const k = await card({ grouped: true, locked: true });
    expect(E.engine.hitTest(...k.at.a)).toBeNull();
    expect(E.engine.hitTest(...k.at.b)).toBeNull();
    expect(E.engine.hitTest(...k.at.a, { includeLocked: true })).toBe(k.a.id);
    expect(E.engine.hitTest(...k.at.b, { includeLocked: true })).toBe(k.b.id);
    expect(E.engine.hitTest(...k.at.c)).toBe(k.c.id);
  });

  it('the piece\'s own flags still count inside a group that is visible and unlocked', async () => {
    const k = await card({ grouped: true });
    const p: Project = { ...k.p, layers: [{ ...k.a, visible: false }, { ...k.b, locked: true }, k.c] };
    E.engine.setProject(p);
    expect(E.engine.hitTest(...k.at.a)).toBeNull();
    expect(E.engine.hitTest(...k.at.b)).toBeNull();
    expect(E.engine.hitTest(...k.at.b, { includeLocked: true })).toBe(k.b.id);
    expect(E.engine.hitTest(...k.at.c)).toBe(k.c.id);
  });

  it('a piece on top of a hidden group\'s piece is still hit; hide it too and nothing is', async () => {
    const k = await card({ grouped: true, hidden: true });
    const over = { ...k.c, transform: { ...k.c.transform, x: 500 } }; // c now covers b
    E.engine.setProject({ ...k.p, layers: [k.a, k.b, over] });
    expect(E.engine.hitTest(...k.at.b)).toBe(over.id);
    E.engine.setProject({ ...k.p, layers: [k.a, k.b, { ...over, visible: false }] });
    expect(E.engine.hitTest(...k.at.b)).toBeNull(); // b is hidden by its group, not found underneath
  });
});

describe('what is drawn, built and exported', () => {
  const ids = (p: Project): string[] => E.engine.renderInput(p).layers.map((l) => l.layer.id);

  it('renderInput (which the export uses) leaves out the pieces of a hidden group, keeps the order of the rest', async () => {
    const k = await card({ grouped: true });
    expect(ids(k.p)).toEqual([k.a.id, k.b.id, k.c.id]);
    const hidden: Project = { ...k.p, groups: SET([{ id: 'g_1', name: 'Sleigh', visible: false, locked: false }], k.p.groups!.parent) };
    expect(ids(hidden)).toEqual([k.c.id]);
    // locked groups still draw
    const locked: Project = { ...k.p, groups: SET([{ id: 'g_1', name: 'Sleigh', visible: true, locked: true }], k.p.groups!.parent) };
    expect(ids(locked)).toEqual([k.a.id, k.b.id, k.c.id]);
  });

  it('the working view (render view off) keeps the groups: hidden pieces stay hidden there too', async () => {
    const { workingView } = await import('../workingView');
    const k = await card({ grouped: true, hidden: true });
    expect(workingView(k.p).groups).toBe(k.p.groups);
    expect(ids(workingView(k.p))).toEqual([k.c.id]);
  });

  it('a hidden group\'s pieces add no height: what sat on them rests on the card (as an individually hidden piece does)', async () => {
    const k = await card({ grouped: true });
    // c right on top of a (same place): it rests on a while a is drawn
    const c = { ...k.c, transform: { ...k.c.transform, x: 200 } };
    const stacked: Project = { ...k.p, layers: [k.a, k.b, c] };
    await E.engine.builder.ensure(stacked, c);
    const baseOf = (p: Project, id: string): number => E.engine.renderInput(p).layers.find((l) => l.layer.id === id)!.baseHeightMm;
    expect(baseOf(stacked, c.id)).toBeGreaterThan(0);
    const hidden: Project = { ...stacked, groups: SET([{ id: 'g_1', name: 'Sleigh', visible: false, locked: false }], k.p.groups!.parent) };
    expect(baseOf(hidden, c.id)).toBe(0);
    // the same as hiding piece a by its own flag
    const own: Project = { ...stacked, layers: [{ ...k.a, visible: false }, k.b, c] };
    expect(baseOf(own, c.id)).toBe(0);
  });

  it('setProject and whenIdle build only the pieces that are visible, groups counted', async () => {
    const p = createProject({ dpi: 60 });
    const mk = (x: number): ShapeLayer => {
      const l = createShapeLayer(p, 'rect');
      l.transform = { ...l.transform, x, y: 300, rotation: 0 };
      return l;
    };
    const [a, b, c] = [mk(200), mk(500), mk(800)];
    p.layers = [a, b, c];
    p.groups = SET([{ id: 'g_1', name: 'Sleigh', visible: false, locked: false }], { [a.id]: 'g_1', [b.id]: 'g_1' });
    E.engine.setProject(p);
    await E.engine.whenIdle();
    expect(E.engine.builder.latest(c.id)).toBeTruthy();
    expect(E.engine.builder.latest(a.id)).toBeUndefined();
    expect(E.engine.builder.latest(b.id)).toBeUndefined();

    // showing the group builds them
    E.engine.setProject({ ...p, groups: SET([{ id: 'g_1', name: 'Sleigh', visible: true, locked: false }], p.groups!.parent) });
    await E.engine.whenIdle();
    expect(E.engine.builder.latest(a.id)).toBeTruthy();
    expect(E.engine.builder.latest(b.id)).toBeTruthy();
  });
});
