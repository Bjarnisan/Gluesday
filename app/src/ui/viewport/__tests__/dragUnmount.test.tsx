/**
 * A drag that is taken away while it is held gets no pointer up: its panel closes, the pick changes by itself, the layout
 * switches. The component must end its drag when it unmounts (project/history/coalesce.ts endDrag), or the drag stays open
 * with its key and later arrow-key edits with that key join the drag's one step for ever.
 *
 * The real components are mounted with react-dom/client on a tiny stand-in for the DOM (there is no DOM in these tests):
 * just enough nodes for React to create, fill and take away the elements. The handlers are called through the props React
 * keeps on each node.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

vi.mock('../../ai/sources', () => ({ useThumb: () => null })); // the picture's thumbnail comes from IndexedDB

import { endCoalesce, useStore } from '../../../state/store';
import { editRuns } from '../../../project/history/coalesce';
import { createProject } from '../../../model/factory';
import { setPieceDefault } from '../../../state/pieceDefaults';
import { framingOf } from '../../../model/cardFraming';
import type { Project } from '../../../model/types';

type FakeNode = { tag: string; children: FakeNode[]; parentNode: FakeNode | null; [k: string]: unknown };

/** The least of a DOM that react-dom/client needs to mount and unmount a component. */
function fakeDom() {
  const all: FakeNode[] = [];
  const mk = (tag: string, doc?: unknown): FakeNode => {
    const attrs: Record<string, string> = {};
    const n: FakeNode = {
      tag,
      nodeName: tag.toUpperCase(),
      tagName: tag.toUpperCase(),
      nodeType: tag === '#text' ? 3 : tag === '#document' ? 9 : 1,
      children: [],
      childNodes: [],
      parentNode: null,
      style: { setProperty() {}, removeProperty() {} },
      namespaceURI: 'http://www.w3.org/1999/xhtml',
      ownerDocument: doc,
      addEventListener() {},
      removeEventListener() {},
      setAttribute: (k: string, v: string) => void (attrs[k] = String(v)),
      removeAttribute: (k: string) => void delete attrs[k],
      getAttribute: (k: string) => attrs[k] ?? null,
      hasAttribute: (k: string) => k in attrs,
      appendChild: (c: FakeNode) => {
        c.parentNode = n;
        n.children.push(c);
        n.childNodes = n.children;
        return c;
      },
      insertBefore: (c: FakeNode, ref: FakeNode) => {
        c.parentNode = n;
        const i = n.children.indexOf(ref);
        n.children.splice(i < 0 ? n.children.length : i, 0, c);
        n.childNodes = n.children;
        return c;
      },
      removeChild: (c: FakeNode) => {
        n.children = n.children.filter((x) => x !== c);
        n.childNodes = n.children;
        c.parentNode = null;
        return c;
      },
    };
    all.push(n);
    return n;
  };
  const doc = mk('#document');
  Object.assign(doc, {
    ownerDocument: null,
    createElement: (t: string) => mk(t.toLowerCase(), doc),
    createElementNS: (_ns: string, t: string) => mk(t, doc),
    createTextNode: (s: string) => Object.assign(mk('#text', doc), { nodeValue: s, textContent: s }),
    documentElement: mk('html', doc),
    body: mk('body', doc),
    defaultView: globalThis,
  });
  return { doc, container: mk('div', doc), all };
}

const g = globalThis as Record<string, unknown>;
const saved = { window: g.window, document: g.document, act: g.IS_REACT_ACT_ENVIRONMENT, iframe: g.HTMLIFrameElement };
let dom: ReturnType<typeof fakeDom>;
beforeEach(() => {
  dom = fakeDom();
  g.window = globalThis;
  g.document = dom.doc;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.HTMLIFrameElement = class {}; // (react-dom looks for focus inside iframes)
});
afterEach(() => {
  g.window = saved.window;
  g.document = saved.document;
  g.IS_REACT_ACT_ENVIRONMENT = saved.act;
  g.HTMLIFrameElement = saved.iframe;
  endCoalesce();
  vi.restoreAllMocks();
});

/** Mounts `el`; returns the props React keeps on the first node `pick` finds, and a way to take the component away. */
async function mount(el: ReactElement, pick: (n: FakeNode) => boolean) {
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const root = createRoot(dom.container as never);
  await act(async () => root.render(el));
  const node = dom.all.find(pick);
  expect(node, 'the element to hold').toBeDefined();
  const key = Object.keys(node!).find((k) => k.startsWith('__reactProps'))!;
  return { props: node![key] as Record<string, (e?: unknown) => void>, unmount: () => act(async () => root.unmount()) };
}

const st = () => useStore.getState();
let clock = 0;
function open(p: Project = createProject({ name: 'Unmount card' })): void {
  st().setProject(p, { savedName: 'Unmount card' });
  endCoalesce();
  clock = 1_000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
}

describe('a drag taken away while held ends with it', () => {
  it('a Slider unmounted mid-drag: the arrow keys on its setting afterwards make their own step', async () => {
    open();
    const { Slider } = await import('../../kit/index');
    const s = await mount(<Slider label="Skill" value={0.5} min={0} max={1} onChange={() => {}} fx="skill" />, (n) => n.tag === 'input');
    s.props.onPointerDown({ currentTarget: { closest: () => null } });
    setPieceDefault('skill', 0.3, { coalesce: true }); // the drag's edit (the panel's onChange)
    expect(st().past).toHaveLength(1);
    await s.unmount(); // the panel closes: no pointer up
    expect(editRuns.dragging).toBe(false);
    clock += 5_000;
    setPieceDefault('skill', 0.31, { coalesce: true }); // an arrow key on the same setting, later
    expect(st().past).toHaveLength(2);
  });

  it('the card picture unmounted mid-drag: a later edit with its key makes its own step', async () => {
    const p = createProject({ name: 'Picture card' });
    p.assets.pic = { id: 'pic', kind: 'source', name: 'pic', mime: 'image/jpeg', createdAt: 0, width: 800, height: 600 } as Project['assets'][string];
    p.background.imageAssetId = 'pic';
    p.background.imageZoom = 2;
    open(p);
    const { CardPictureFraming } = await import('../../panels/CardPictureFraming');
    const s = await mount(<CardPictureFraming project={st().project} />, (n) => typeof n.getAttribute === 'function' && Object.keys(n).some((k) => k.startsWith('__reactProps') && typeof (n[k] as { onPointerDown?: unknown }).onPointerDown === 'function'));
    const target = { setPointerCapture() {}, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 70 }) };
    s.props.onPointerDown({ button: 0, pointerId: 1, clientX: 50, clientY: 35, currentTarget: target });
    s.props.onPointerMove({ pointerId: 1, clientX: 40, clientY: 35, currentTarget: target });
    expect(st().past).toHaveLength(1);
    const key = editRunsKey();
    await s.unmount(); // the panel closes: no pointer up
    expect(editRuns.dragging).toBe(false);
    clock += 5_000;
    st().updateProject((d) => void (d.background.imageOffset = [0.1, 0]), { label: 'Move card picture', coalesce: key });
    expect(st().past).toHaveLength(2);
    expect(framingOf(st().project.background).ox).toBe(0.1);
  });
});

/** The key the open run writes with (the picture drag makes its own, `pic-move:<n>`). */
function editRunsKey(): string {
  const run = (editRuns as unknown as { run: { key: string } | null }).run;
  expect(run).not.toBeNull();
  return run!.key;
}
