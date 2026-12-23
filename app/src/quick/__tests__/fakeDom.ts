/**
 * The least of a DOM that react-dom/client needs to mount the quick view (there is no DOM in these tests), as in
 * ui/viewport/__tests__/dragUnmount.test.tsx. The handlers are called through the props React keeps on each node.
 */
import type { ReactElement, ReactNode } from 'react';

export type FakeNode = { tag: string; children: FakeNode[]; parentNode: FakeNode | null; [k: string]: unknown };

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
      clientWidth: 500,
      clientHeight: 700,
      addEventListener() {},
      removeEventListener() {},
      focus() {},
      click() {},
      prepend() {},
      append: (c: FakeNode) => (n.appendChild as (c: FakeNode) => FakeNode)(c),
      remove: () => (n.parentNode?.removeChild as ((c: FakeNode) => FakeNode) | undefined)?.(n),
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 700 }),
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
// (the frame timer and the rest stay after `done`: a frame asked for just before still comes)
const KEYS = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT', 'HTMLIFrameElement'] as const;

type Props = Record<string, (e?: unknown) => unknown> & { children?: ReactNode };

/** Puts the stand-in in place; returns a way to mount, to find nodes by their props, and to take it all away again. */
export function useFakeDom() {
  const saved = Object.fromEntries(KEYS.map((k) => [k, g[k]]));
  const dom = fakeDom();
  Object.assign(g, {
    window: globalThis,
    document: dom.doc,
    IS_REACT_ACT_ENVIRONMENT: true,
    HTMLIFrameElement: class {}, // (react-dom looks for focus inside iframes)
    matchMedia: () => ({ matches: true }), // a touch screen: nothing takes the focus by itself
    requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
    cancelAnimationFrame: (t: number) => clearTimeout(t),
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  let root: { render(el: ReactElement): void; unmount(): void } | null = null;
  const propsOf = (n: FakeNode): Props | undefined => {
    const key = Object.keys(n).find((k) => k.startsWith('__reactProps'));
    return key ? (n[key] as Props) : undefined;
  };
  const live = (): FakeNode[] => {
    const out: FakeNode[] = [];
    const walk = (n: FakeNode): void => { out.push(n); n.children.forEach(walk); };
    walk(dom.container);
    return out;
  };
  return {
    async mount(el: ReactElement): Promise<void> {
      const { createRoot } = await import('react-dom/client');
      const { act } = await import('react');
      root = createRoot(dom.container as never);
      await act(async () => root!.render(el));
    },
    /** The props of the nodes on screen now that `pick` takes. */
    find(pick: (p: Props, n: FakeNode) => boolean): Props[] {
      return live().flatMap((n) => { const p = propsOf(n); return p && pick(p, n) ? [p] : []; });
    },
    async done(): Promise<void> {
      const { act } = await import('react');
      if (root) await act(async () => root!.unmount());
      Object.assign(g, saved);
    },
  };
}

/** The text a React child shows. */
export function textOf(c: ReactNode): string {
  if (c == null || typeof c === 'boolean') return '';
  if (typeof c === 'string' || typeof c === 'number') return String(c);
  if (Array.isArray(c)) return c.map(textOf).join('');
  return textOf((c as { props?: { children?: ReactNode } }).props?.children);
}
