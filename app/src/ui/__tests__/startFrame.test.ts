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

/** Runs frame.js on a stand-in page; what it put into #root, or '' for nothing. */
function start(kept: string | null, page: { items?: Record<string, string>; search?: string; hash?: string; w?: number; noStorage?: boolean; full?: boolean } = {}) {
  const child = { inert: false, marked: false, setAttribute(n: string) { if (n === 'data-shell') this.marked = true; } };
  const root = { innerHTML: '', firstChild: page.full ? {} : null, firstElementChild: child };
  const items = { ...(page.items ?? CHOSEN), ...(kept === null ? {} : { [FRAME_KEY]: kept }) };
  const world: Record<string, unknown> = {
    location: { search: page.search ?? '', hash: page.hash ?? '' },
    innerWidth: page.w ?? 1440, innerHeight: 900, devicePixelRatio: 1,
    document: {
      querySelector: () => ({ getAttribute: () => '/assets/index-abc.js' }),
      getElementById: () => root,
      documentElement: { setAttribute: () => {} },
      fonts: { add: () => {} },
    },
  };
  if (page.noStorage) Object.defineProperty(world, 'localStorage', { get() { throw new Error('denied'); } });
  else world.localStorage = store(items);
  vm.runInNewContext(SCRIPT, world);
  return { html: root.innerHTML, child };
}

describe('the frame of the last start', () => {
  it('is shown when all is as it was, and takes no press', () => {
    const { html, child } = start(frame());
    expect(html).toBe('<div class="app"></div>');
    expect(child.inert).toBe(true);
    expect(child.marked).toBe(true);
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

  it('does not mind what changes at every start', () => {
    const items = { ...CHOSEN, 'gluesday.sessions': '[1]', 'gluesday.log.a': 'x', 'gluesday.aliveNext': '5', 'gluesday.catLast': '6', 'gluesday.backendCrashAck': '7' };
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
