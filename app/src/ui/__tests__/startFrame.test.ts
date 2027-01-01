/** The kept frame is shown only when nothing it depends on has changed; anything odd means a start as it always was. */
import { describe, expect, it } from 'vitest';
import { choices, FRAME_KEY } from '../startFrame';

// node's own parts without @types/node (the app's tsconfig is browser-only)
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: URL, e: string): string };
const vm = (await import(/* @vite-ignore */ ['node', 'vm'].join(':'))) as { runInNewContext(code: string, world: object): unknown };
const read = (p: string): string => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const SCRIPT = read('../../../public/frame.js');

/** A Storage whose keys are its own properties, as in a browser. */
function store(items: Record<string, string>): Storage {
  const s = Object.create({ getItem(this: Record<string, string>, k: string) { return Object.hasOwn(this, k) ? this[k] : null; } }) as Record<string, string>;
  return Object.assign(s, items) as unknown as Storage;
}

const CHOSEN = { 'gluesday.startView': 'full', 'gluesday.theme': 'craft' };
const frame = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ build: '/assets/index-abc.js', w: 1440, h: 900, dpr: 1, choices: choices(store(CHOSEN)), theme: 'craft', style: '--a:1', html: '<div class="app"></div>', fonts: [], ...over });

interface El { localName: string; attributes: { name: string; value: string }[]; inert?: boolean; html: string }
/** One element as the stand-in page reads it: enough for the checks of frame.js, which a real browser goes through in tests/frame.mjs. */
const parse = (html: string): El => ({ localName: /^<(\w+)/.exec(html)?.[1] ?? '', attributes: [...html.matchAll(/ ([\w:-]+)='([^']*)'/g)].map((m) => ({ name: m[1], value: m[2] })), html });

/** Runs frame.js on a stand-in page; what it put into #root, or '' for nothing. */
function start(kept: string | null, page: { items?: Record<string, string>; search?: string; hash?: string; w?: number; noStorage?: boolean; full?: boolean } = {}) {
  const child = { inert: false, marked: false, gone: false };
  const root = { innerHTML: '', firstChild: page.full ? {} : null, appendChild(el: El) { this.innerHTML = el.html; child.inert = !!el.inert; } };
  const items = { ...(page.items ?? CHOSEN), ...(kept === null ? {} : { [FRAME_KEY]: kept }) };
  const asked: unknown[] = [], frames: (() => void)[] = [];
  const world: Record<string, unknown> = {
    requestAnimationFrame: (f: () => void) => void frames.push(f),
    setTimeout: (f: () => void) => f(),
    location: { search: page.search ?? '', hash: page.hash ?? '', href: 'http://127.0.0.1:8765/', origin: 'http://127.0.0.1:8765' },
    innerWidth: page.w ?? 1440, innerHeight: 900, devicePixelRatio: 1,
    document: {
      querySelector: () => ({ getAttribute: () => '/assets/index-abc.js' }),
      getElementById: (id: string) => (id === 'program' ? { content: 'the files of the program' } : root),
      head: { appendChild: (x: unknown) => void asked.push(x) },
      documentElement: { setAttribute: () => {} },
      fonts: { add: () => {} },
      importNode: (el: El) => el,
    },
    URL,
    DOMParser: class {
      parseFromString(html: string) {
        const all = html.split(/(?=<\w)/).map(parse);
        const app = Object.assign(all[0], { querySelectorAll: () => all.slice(1), setAttribute: (n: string) => { if (n === 'data-shell') child.marked = true; } });
        return { body: { firstElementChild: app, childNodes: [app] } };
      }
    },
  };
  if (page.noStorage) Object.defineProperty(world, 'localStorage', { get() { throw new Error('denied'); } });
  else {
    const kind = Object.assign(Object.getPrototypeOf(store({})), { removeItem() { child.gone = true; } });
    world.localStorage = Object.assign(Object.create(kind), items);
  }
  vm.runInNewContext(SCRIPT, world);
  return { html: root.innerHTML, child, asked, painted: () => frames.forEach((f) => f()) };
}

describe('the frame of the last start', () => {
  it('is shown when all is as it was, and takes no press', () => {
    const { html, child } = start(frame());
    expect(html).toBe('<div class="app"></div>');
    expect(child.inert).toBe(true);
    expect(child.marked).toBe(true);
  });

  it('the program is asked for when the frame has been painted, and at once where there is none', () => {
    const second = start(frame());
    expect(second.asked).toEqual([]);
    second.painted();
    expect(second.asked).toEqual(['the files of the program']);
    for (const other of [start(null), start('{broken'), start(frame(), { search: '?view=full' }), start(frame(), { noStorage: true })]) expect(other.asked).toEqual(['the files of the program']);
  });

  it('is not shown for another build, window size, or remembered choice', () => {
    expect(start(frame({ build: '/assets/index-old.js' })).html).toBe('');
    expect(start(frame(), { w: 1200 }).html).toBe('');
    expect(start(frame({ dpr: 2 })).html).toBe('');
    expect(start(frame(), { items: { ...CHOSEN, 'gluesday.theme': 'plain' } }).html).toBe('');
    expect(start(frame(), { items: { ...CHOSEN, 'gluesday.new': '1' } }).html).toBe('');
    expect(start(frame(), { items: { 'gluesday.theme': 'craft' } }).html).toBe('');
  });

  it('is not shown when the page was asked for something', () => {
    expect(start(frame(), { search: '?demo' }).html).toBe('');
    expect(start(frame(), { hash: '#x' }).html).toBe('');
  });

  it('says nothing and shows nothing with no frame, a broken one, no storage, or a page that has begun', () => {
    expect(start(null).html).toBe('');
    expect(start('{"build":').html).toBe('');
    expect(start(frame(), { noStorage: true }).html).toBe('');
    expect(start(frame(), { full: true }).html).toBe('');
  });

  it('is thrown away when something in it could run, load from elsewhere or send', () => {
    const inside = (x: string) => start(frame({ html: `<div class='app'>${x}</div>` }));
    for (const x of ["<script src='/a.js'>", "<b onclick='x()'>", "<img src='https://example.com/a.png'>", "<img src='//example.com/a.png'>", "<a href='javascript:x()'>", "<iframe src='/'>",
      "<i style='background:url(https://example.com/a.png)'>", "<i style='background:image-set(\"https://example.com/a.png\" 1x)'>", "<i style='background:\\75 rl(x)'>", "<path fill='url(//example.com/a.svg#b)'>", "<form action='/api/x'>", "<img srcset='/a.png 1x'>"]) {
      const r = inside(x);
      expect(r.html, x).toBe('');
      expect(r.child.gone, x).toBe(true);
    }
    expect(start(frame({ style: '--a:url(https://example.com/a)' })).html).toBe('');
    for (const x of ["<img src='/assets/a.png'>", "<img src='data:image/png;base64,AA//'>", "<use href='#a'>", "<path fill='url(#b)'>", "<i style='background:url(\"data:image/svg+xml,http://www.w3.org\")'>"]) expect(inside(x).html, x).not.toBe('');
  });

  it('keeps no copy of what is remembered', () => {
    expect(choices(store({ ...CHOSEN, 'gluesday.recent': 'Card for Ada' }))).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('does not mind what changes at every start', () => {
    const items = { ...CHOSEN, 'gluesday.sessions': '[1]', 'gluesday.sessions.s-a': '1', 'gluesday.log.a': 'x', 'gluesday.aliveNext': '5', 'gluesday.catLast': '6', 'gluesday.backendCrashAck': '7', 'gluesday.screenShownBefore': '1' };
    expect(start(frame(), { items }).html).not.toBe('');
    expect(choices(store(items))).toBe(choices(store(CHOSEN)));
  });

  it('knows the same exceptions in both places', () => {
    const here = read('../startFrame.ts');
    const rule = /\/\^gluesday\\\.\([^\n]*\)\//;
    expect(rule.exec(SCRIPT)?.[0]).toBeTruthy();
    expect(rule.exec(here)?.[0]).toBe(rule.exec(SCRIPT)?.[0]);
  });
});
