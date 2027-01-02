/**
 * Mounts parts of the page for real, with no browser: a stand-in for the DOM that is just enough for react-dom, and counters. React's own
 * tree is asked after every commit which components were drawn, and zustand's set of listeners how many questions a change asks. Counts,
 * not times: they are the same on every computer. (Used by pageWork.test.tsx and others; one mounted page per test file.)
 */
import { vi } from 'vitest';
import type { ReactElement } from 'react';

export type PageNode = { children: PageNode[]; parentNode: PageNode | null; nodeType: number; [k: string]: unknown };
type Node = PageNode;

/** A canvas that draws nothing. */
const pen: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true, apply: () => pen });

/** Keeps what React writes into an element's style. */
const styleOf = (): Record<string, unknown> => {
  const kept: Record<string, unknown> = {};
  return new Proxy(kept, { get: (_, k) => (k === 'setProperty' ? (a: string, v: unknown) => void (kept[a] = v) : k === 'removeProperty' ? (a: string) => void delete kept[a] : kept[k as string]) });
};

/** The least of a DOM that react-dom needs for these two panels. */
function standInDom() {
  const handlers = new Map<string, Set<(e: unknown) => void>>();
  const mk = (tag: string, doc?: unknown): Node => {
    const attrs = new Map<string, string>();
    const n: Node = {
      nodeName: tag.toUpperCase(), tagName: tag.toUpperCase(), nodeType: tag === '#text' ? 3 : tag === '#document' ? 9 : 1,
      children: [], parentNode: null, attrs, style: styleOf(), namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: doc,
      blur() {}, scrollTop: 0, scrollHeight: 400, clientHeight: 400, clientWidth: 300, offsetTop: 0, classList: { contains: () => false, add() {}, remove() {} }, offsetHeight: 40, offsetWidth: 300, isConnected: true,
      addEventListener() {}, removeEventListener() {}, focus() {}, contains: () => false, closest: () => null, querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 300, bottom: 40, width: 300, height: 40 }),
      getContext: () => pen,
      setAttribute: (k: string, v: string) => void attrs.set(k, String(v)), removeAttribute: (k: string) => void attrs.delete(k), toggleAttribute() {},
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
    Object.defineProperty(n, 'parentElement', { get: () => n.parentNode });
    Object.defineProperty(n, 'childNodes', { get: () => n.children });
    Object.defineProperty(n, 'firstChild', { get: () => n.children[0] ?? null });
    return n;
  };
  const doc = mk('#document');
  Object.assign(doc, {
    ownerDocument: null, createElement: (t: string) => mk(t, doc), createElementNS: (_: string, t: string) => mk(t, doc),
    createTextNode: (s: string) => Object.assign(mk('#text', doc), { nodeValue: s }), documentElement: mk('html', doc), body: mk('body', doc), head: mk('head', doc), defaultView: globalThis, activeElement: null,
  });
  const fire = (type: string, e: Record<string, unknown> = {}): Record<string, unknown> => {
    const ev: Record<string, unknown> = { type, defaultPrevented: false, preventDefault: () => void (ev.defaultPrevented = true), stopPropagation() {}, stopImmediatePropagation() {}, target: null, ...e };
    for (const f of [...(handlers.get(type) ?? [])]) f(ev);
    return ev;
  };
  return { doc, fire, container: mk('div', doc), on: (t: string, f: (e: unknown) => void) => void (handlers.get(t) ?? handlers.set(t, new Set()).get(t)!).add(f), off: (t: string, f: (e: unknown) => void) => void handlers.get(t)?.delete(f) };
}

interface Fiber { tag: number; type: unknown; flags: number; child: Fiber | null; sibling: Fiber | null; alternate: Fiber | null; memoizedProps: { row?: { id: string } } }

/** Components drawn since the last `zero()`, by name; and which rows. */
const drawn = new Map<string, number>();
const rows: string[] = [];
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
const NAMES = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT', 'HTMLIFrameElement', 'HTMLElement', '__REACT_DEVTOOLS_GLOBAL_HOOK__', 'addEventListener', 'removeEventListener', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'CSS', 'getComputedStyle'];

export interface CountedPage {
  /** Components drawn since the last `zero`, by name; `rows`: the rows of the Layers list among them, by id. */
  drawn: ReadonlyMap<string, number>;
  rows: string[];
  zero(): void;
  act(fn: () => unknown): Promise<void>;
  /** `zero`, does `fn` and waits until the page has followed (the panel comes a frame behind a pick). */
  count(fn: () => void): Promise<void>;
  /** The most subscriptions one change of a store ran since the last `resetAsked`. */
  asked(): number;
  resetAsked(): void;
  /** Sends an event to those who listen on the window; gives it back. */
  fire(type: string, e?: Record<string, unknown>): Record<string, unknown>;
  /** The elements on the page that `is` says yes to, in order, and what React gave one of them. */
  find(is: (props: Record<string, unknown>, n: PageNode) => boolean): PageNode[];
  propsOf(n: PageNode): Record<string, unknown>;
  unmount(): Promise<void>;
  container: PageNode;
}

/** All the text in an element. */
export const textIn = (n: PageNode): string => (n.nodeType === 3 ? String(n.nodeValue) : typeof n.textContent === 'string' && !n.children.length ? n.textContent : n.children.map(textIn).join(''));

/** An element and all in it as text: names, attributes, values, words, styles. (What is cut by a chance of React's own ids is left out.) */
export function markup(n: PageNode, depth = 0): string {
  const own = ['value', 'checked', 'disabled', 'nodeValue', 'tabIndex', 'className', 'title'].filter((k) => n[k] !== undefined && typeof n[k] !== 'function').map((k) => `${k}=${String(n[k])}`);
  if (n.textContent && !n.children.length) own.push(`text=${String(n.textContent)}`); // (as in a real page: words are gone once elements stand there)
  const attrs = [...((n.attrs as Map<string, string>) ?? [])].filter(([k]) => k !== 'id' && k !== 'aria-controls' && k !== 'aria-activedescendant').map(([k, v]) => `${k}=${v}`).sort();
  const style = n.nodeName === 'INPUT' ? [] : Object.entries(n.style as Record<string, unknown>).filter(([, v]) => v !== '' && v !== null).map(([k, v]) => `${k}:${String(v)}`).sort();
  return `${' '.repeat(depth)}${[n.nodeName, ...attrs, ...own, ...style].join('|')}\n${n.children.map((c) => markup(c, depth + 1)).join('')}`;
}

/** What an element, and everything around it, does at an event (React passes most of them on). */
export function send(page: CountedPage, n: PageNode, handler: string, more: object = {}): void {
  const e = { preventDefault() {}, stopPropagation() {}, target: n, currentTarget: n, relatedTarget: null, key: '', ...more };
  for (let at: PageNode | null = n; at; at = at.parentNode) (page.propsOf(at)[handler] as ((e: unknown) => void) | undefined)?.({ ...e, currentTarget: at });
}

/** `el` is asked for once the stand-in is there: import the components in it, not above. */
export async function mountCounted(el: () => Promise<ReactElement>): Promise<CountedPage> {
  const saved = new Map(NAMES.map((k) => [k, g[k]]));
  const dom = standInDom();
  let most = 0;
  Object.assign(g, {
    window: globalThis, document: dom.doc, IS_REACT_ACT_ENVIRONMENT: true, HTMLIFrameElement: class {}, HTMLElement: class {}, addEventListener: dom.on, removeEventListener: dom.off,
    CSS: { escape: (x: string) => x }, getComputedStyle: () => ({ overflowY: 'visible', position: 'static' }), ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, requestAnimationFrame: (f: (t: number) => void) => setTimeout(() => f(0), 0), cancelAnimationFrame: (h: number) => clearTimeout(h),
    __REACT_DEVTOOLS_GLOBAL_HOOK__: {
      renderers: new Map(), supportsFiber: true, inject: () => 1, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
      onCommitFiberRoot: (_: number, root: { current: Fiber }) => root.current.alternate && changed(root.current, root.current.alternate),
    },
  });
  // (zustand keeps its listeners in a Set of its own and tells them with forEach: the size of that Set is the number of questions a change asks)
  const own = Set.prototype.forEach;
  const spy = vi.spyOn(Set.prototype, 'forEach').mockImplementation(function (this: Set<unknown>, fn, self) {
    if (/^\(?listener\)? => listener\(state/.test(String(fn))) most = Math.max(most, this.size);
    return own.call(this, fn, self);
  });
  const { createRoot } = await import('react-dom/client');
  const { act: reactAct } = await import('react');
  const act = async (fn: () => unknown): Promise<void> => void (await reactAct(async () => void (await fn())));
  const what = await el(), root = createRoot(dom.container as never);
  await act(() => root.render(what));
  const propsOf = (n: PageNode): Record<string, unknown> => (n[Object.keys(n).find((k) => k.startsWith('__reactProps')) ?? ''] ?? {}) as Record<string, unknown>;
  return {
    drawn, rows, zero, act, fire: dom.fire, propsOf,
    count: async (fn) => {
      zero();
      await act(async () => {
        fn();
        // (in a test with a clock of its own, that goes on instead)
        await (vi.isFakeTimers() ? vi.advanceTimersByTimeAsync(40) : new Promise((ok) => setTimeout(ok, 40)));
      });
    },
    container: dom.container,
    asked: () => most,
    resetAsked: () => void (most = 0),
    find: (is) => {
      const out: PageNode[] = [];
      const walk = (n: PageNode): void => {
        if (is(propsOf(n), n)) out.push(n);
        n.children.forEach(walk);
      };
      walk(dom.container);
      return out;
    },
    unmount: async () => {
      await act(() => root.unmount());
      await new Promise((ok) => setTimeout(ok, 20)); // (what waits for the next frame still finds the page)
      spy.mockRestore();
      for (const [k, v] of saved) g[k] = v;
    },
  };
}
