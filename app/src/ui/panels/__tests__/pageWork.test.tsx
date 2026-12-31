/**
 * How much of the page is drawn anew for one thing done on a crowded card (crowdedCard.ts, 150 pieces). The list of pieces and the panel
 * under it are mounted for real, on a stand-in for the DOM, and React's own tree is asked after every commit which components were drawn.
 * These are counts, not times: they are the same on every computer.
 *
 * What must hold: a row is drawn only when something in it looks different (never in a drag), and a change of the card asks the list ONE
 * question, however many pieces there are. The whole program is counted in a browser by app/tests/perf/pagework.mjs.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../../model/types';

vi.mock('../../ai/sources', () => ({ useThumb: () => null })); // (thumbnails come from IndexedDB)

import { useStore } from '../../../state/store';
import { setGroupClosed } from '../../../state/groupUi';
import { setPieceDefault } from '../../../state/pieceDefaults';
import { beginDrag, endDrag } from '../../../project/history/coalesce';
import { BESIDE, crowdedCard, PER_GROUP, TOP } from './crowdedCard';

type Node = { children: Node[]; parentNode: Node | null; nodeType: number; [k: string]: unknown };

/** A canvas that draws nothing. */
const pen: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true, apply: () => pen });

/** The least of a DOM that react-dom needs for these two panels. */
function standInDom() {
  const handlers = new Map<string, Set<(e: unknown) => void>>();
  const mk = (tag: string, doc?: unknown): Node => {
    const attrs = new Map<string, string>();
    const n: Node = {
      nodeName: tag.toUpperCase(), tagName: tag.toUpperCase(), nodeType: tag === '#text' ? 3 : tag === '#document' ? 9 : 1,
      children: [], parentNode: null, style: { setProperty() {}, removeProperty() {} }, namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: doc,
      scrollTop: 0, clientHeight: 400, offsetHeight: 40, offsetWidth: 300, isConnected: true,
      addEventListener() {}, removeEventListener() {}, focus() {}, contains: () => false, closest: () => null, querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 300, bottom: 40, width: 300, height: 40 }),
      getContext: () => pen,
      setAttribute: (k: string, v: string) => void attrs.set(k, String(v)), removeAttribute: (k: string) => void attrs.delete(k),
      getAttribute: (k: string) => attrs.get(k) ?? null, hasAttribute: (k: string) => attrs.has(k),
    };
    const place = (c: Node, before: Node | null): Node => {
      if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1);
      c.parentNode = n;
      const i = before ? n.children.indexOf(before) : -1;
      n.children.splice(i < 0 ? n.children.length : i, 0, c);
      return c;
    };
    n.appendChild = (c: Node) => place(c, null);
    n.insertBefore = place;
    n.removeChild = (c: Node) => {
      n.children.splice(n.children.indexOf(c), 1);
      c.parentNode = null;
      return c;
    };
    Object.defineProperty(n, 'childNodes', { get: () => n.children });
    Object.defineProperty(n, 'firstChild', { get: () => n.children[0] ?? null });
    return n;
  };
  const doc = mk('#document');
  Object.assign(doc, {
    ownerDocument: null, createElement: (t: string) => mk(t, doc), createElementNS: (_: string, t: string) => mk(t, doc),
    createTextNode: (s: string) => Object.assign(mk('#text', doc), { nodeValue: s }), documentElement: mk('html', doc), body: mk('body', doc), head: mk('head', doc), defaultView: globalThis, activeElement: null,
  });
  return { doc, container: mk('div', doc), on: (t: string, f: (e: unknown) => void) => void (handlers.get(t) ?? handlers.set(t, new Set()).get(t)!).add(f), off: (t: string, f: (e: unknown) => void) => void handlers.get(t)?.delete(f) };
}

interface Fiber { tag: number; type: unknown; flags: number; child: Fiber | null; sibling: Fiber | null; alternate: Fiber | null; memoizedProps: { row?: { id: string } } }

/** Components drawn since the last `zero()`, by name; and which rows. */
const drawn = new Map<string, number>();
const rows: string[] = [];
/** Subscriptions of the card's store. */
let subscribed = 0;
const zero = (): void => {
  drawn.clear();
  rows.length = 0;
};
const COMPONENTS = new Set([0, 1, 11, 15]);
function drew(f: Fiber): void {
  if (!COMPONENTS.has(f.tag)) return;
  const t = f.type as { displayName?: string; name?: string; render?: { name?: string } }, name = t.displayName ?? t.name ?? t.render?.name ?? '?';
  drawn.set(name, (drawn.get(name) ?? 0) + 1);
  if (name === 'LayerRow' || name === 'GroupRow') rows.push(f.memoizedProps.row!.id);
}
function made(f: Fiber | null): void {
  for (; f; f = f.sibling) {
    drew(f);
    made(f.child);
  }
}
/** (as React's own developer tools find it out: a subtree that is still the same object was not touched) */
function changed(f: Fiber, was: Fiber): void {
  if (f.flags & 1) drew(f);
  if (f.child === was.child) return;
  for (let c = f.child; c; c = c.sibling) {
    if (c.alternate) changed(c, c.alternate);
    else {
      drew(c);
      made(c.child);
    }
  }
}

const g = globalThis as Record<string, unknown>;
const NAMES = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT', 'HTMLIFrameElement', '__REACT_DEVTOOLS_GLOBAL_HOOK__', 'addEventListener', 'removeEventListener', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'CSS'];
const saved = new Map(NAMES.map((k) => [k, g[k]]));
let act: (fn: () => unknown) => Promise<void>;
let unmount: () => Promise<void>;

const st = () => useStore.getState();
const row = (id: string) => rows.filter((r) => r === id).length;
/** Does `fn` and waits until the page has followed (the panel comes a frame behind the pick, a row's leave takes a moment). */
async function count(fn: () => void): Promise<void> {
  zero();
  await act(async () => {
    fn();
    await new Promise((ok) => setTimeout(ok, 40));
  });
}

beforeAll(async () => {
  const dom = standInDom();
  Object.assign(g, {
    window: globalThis, document: dom.doc, IS_REACT_ACT_ENVIRONMENT: true, HTMLIFrameElement: class {}, addEventListener: dom.on, removeEventListener: dom.off,
    CSS: { escape: (x: string) => x }, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, requestAnimationFrame: (f: (t: number) => void) => setTimeout(() => f(0), 0), cancelAnimationFrame: (h: number) => clearTimeout(h),
    __REACT_DEVTOOLS_GLOBAL_HOOK__: {
      renderers: new Map(), supportsFiber: true, inject: () => 1, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
      onCommitFiberRoot: (_: number, root: { current: Fiber }) => root.current.alternate && changed(root.current, root.current.alternate),
    },
  });
  st().setProject(crowdedCard(), { savedName: 'Crowded' });
  // (zustand keeps its listeners in a Set of its own and tells them with forEach: the size of that Set is the number of questions a change asks)
  const own = Set.prototype.forEach;
  vi.spyOn(Set.prototype, 'forEach').mockImplementation(function (this: Set<unknown>, fn, self) {
    if (/^\(?listener\)? => listener\(state/.test(String(fn))) subscribed = Math.max(subscribed, this.size);
    return own.call(this, fn, self);
  });
  const { createRoot } = await import('react-dom/client');
  const { act: reactAct } = await import('react');
  act = async (fn) => void (await reactAct(async () => void (await fn())));
  const { LayersPanel } = await import('../LayersPanel');
  const { PropertiesPanel } = await import('../PropertiesPanel');
  const root = createRoot(dom.container as never);
  await act(() =>
    root.render(
      <>
        <LayersPanel />
        <PropertiesPanel />
      </>,
    ),
  );
  unmount = () => act(() => root.unmount());
}, 30_000);

afterAll(async () => {
  await unmount();
  vi.restoreAllMocks();
  for (const [k, v] of saved) g[k] = v;
});

beforeEach(async () => {
  await act(() => {
    st().setProject(crowdedCard(), { savedName: 'Crowded' });
    st().select([TOP]);
    return new Promise((ok) => setTimeout(ok, 40));
  });
  subscribed = 0;
});

describe('a crowded card: what is drawn anew in the list and the panel', () => {
  it('has a row for every piece (and each asks for the resolution)', async () => {
    expect(st().project.layers).toHaveLength(150);
    await count(() => st().setProject({ ...crowdedCard(), id: 'p_other', canvas: { ...st().project.canvas, dpi: 301 } }));
    expect(new Set(rows).size).toBe(150);
  });

  it('a pick: the two rows that look different, once each', async () => {
    await count(() => st().select([BESIDE]));
    expect([...rows].sort()).toEqual([BESIDE, TOP]);
    expect(drawn.get('LayersPanel')).toBe(1);
    expect(drawn.get('PropertiesPanel')).toBe(1);
  });

  it('a drag of 60 steps: no row, and not the list', async () => {
    zero();
    const x = st().project.layers.at(-1)!.transform.x, held = beginDrag('move:test');
    for (let i = 1; i <= 60; i++) await act(() => st().updateProject((d) => void (d.layers.at(-1)!.transform.x = x + 3 * i), { label: 'Move', coalesce: 'move:test' }));
    endDrag(held);
    expect(st().project.layers.at(-1)!.transform.x).toBe(x + 180);
    expect(rows).toEqual([]);
    expect(drawn.get('LayersPanel')).toBeUndefined();
    // (of the panel only what shows the place, once a step: how it is cut, printed and glued stays)
    expect(drawn.get('TransformSection')).toBeGreaterThan(0);
    expect(drawn.get('TransformSection')).toBeLessThanOrEqual(60);
    for (const s of ['CutSection', 'PaperSection', 'GlueSection', 'HeightSection', 'ShapeProps']) expect(drawn.get(s), s).toBeUndefined();
    expect(st().past).toHaveLength(1);
  });

  it('a change of the card asks a handful of questions, not one per piece', async () => {
    await count(() => st().updateLayer(TOP, (l) => void (l.transform.x += 5)));
    expect(subscribed).toBeGreaterThan(0);
    expect(subscribed).toBeLessThanOrEqual(12);
  });

  it('undo and redo of a move: no row', async () => {
    await count(() => st().updateLayer(TOP, (l) => void (l.transform.x += 50)));
    await count(() => st().undo());
    expect(rows).toEqual([]);
    await count(() => st().redo());
    expect(rows).toEqual([]);
  });

  it('a slider in Cut: no row, not the list, and only the parts of the panel that show it', async () => {
    zero();
    for (let i = 0; i < 10; i++) await act(() => st().updateLayer(TOP, (l) => void (l.look.cut = { ...l.look.cut, roughness: i / 10 }), { coalesce: 'cut' }));
    expect(rows).toEqual([]);
    expect(drawn.get('LayersPanel')).toBeUndefined();
    expect(drawn.get('CutSection')).toBe(10);
    for (const s of ['PaperSection', 'GlueSection', 'HeightSection', 'ShapeProps', 'TransformSection', 'StickerSection', 'GrainSection', 'BehindSection']) expect(drawn.get(s), s).toBeUndefined();
  });

  it('the skill of the whole card: no row (they do not show it)', async () => {
    await count(() => setPieceDefault('skill', 0.8));
    expect(drawn.get('PropertiesPanel')).toBeGreaterThan(0);
    expect(rows).toEqual([]);
  });

  it('what a row does show draws that row: its glue, its name, its eye, its height', async () => {
    const edits: ((l: Layer) => void)[] = [(l) => void (l.look.glue = { type: 'foam-pads' }), (l) => void (l.name = 'Other'), (l) => void (l.visible = false), (l) => void (l.elevationMm = 3)];
    for (const edit of edits) {
      await count(() => st().updateLayer(TOP, (l) => edit(l as Layer)));
      expect(rows).toEqual([TOP]);
    }
  });

  it('a strip of tape taken off: its row goes, and the piece it held says so', async () => {
    const strip = st().project.layers.find((l) => l.kind === 'tape' && l.holds?.ids.some((id) => st().project.layers.some((x) => x.id === id && (x.kind === 'image' || x.kind === 'shape'))))!;
    const held = strip.kind === 'tape' ? strip.holds!.ids[0] : '';
    await count(() => st().removeLayers([strip.id]));
    expect(row(held)).toBe(1);
  });

  it('a group closed: its own row, and the list twice (at once, and when what left has gone)', async () => {
    zero();
    await act(async () => {
      setGroupClosed('g1', true);
      await new Promise((ok) => setTimeout(ok, 400));
    });
    expect(rows).toEqual(['g1']);
    expect(drawn.get('LayersPanel')).toBeLessThanOrEqual(3);
    await count(() => setGroupClosed('g1', false));
    expect(rows).toHaveLength(1 + PER_GROUP);
  });
});
