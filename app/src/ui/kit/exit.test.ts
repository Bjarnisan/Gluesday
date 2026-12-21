/**
 * UI-31 / UI-33 / UI-32: exit animation logic (fake timers, no DOM) and the exit CSS, read as source text.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXIT_MS, mergeExiting, nextExiting, scheduleExit, setClosing, type ExitGhost } from './useExit';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const kit = fs.readFileSync(`${UI}/kit/kit.css`, 'utf8');
const index = fs.readFileSync(`${UI}/kit/index.tsx`, 'utf8');

afterEach(() => vi.useRealTimers());

describe('scheduleExit', () => {
  it('keeps the node for the exit duration, then finishes', () => {
    vi.useFakeTimers();
    const done = vi.fn();
    scheduleExit(EXIT_MS, done);
    vi.advanceTimersByTime(EXIT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });
  it('cancelling (re-open during the exit) never finishes', () => {
    vi.useFakeTimers();
    const done = vi.fn();
    const cancel = scheduleExit(EXIT_MS, done);
    vi.advanceTimersByTime(50);
    cancel();
    vi.advanceTimersByTime(1000);
    expect(done).not.toHaveBeenCalled();
  });
  it('zero duration (reduced motion) finishes at once', () => {
    const done = vi.fn();
    scheduleExit(0, done);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('useExitList logic (exiting copies of entries a store removed)', () => {
  type N = { id: number };
  const key = (n: N) => n.id;
  const a = { id: 1 };
  const b = { id: 2 };
  const c = { id: 3 };

  it('a removed entry stays rendered, closing, in its old place, for EXIT_MS, then drops', () => {
    vi.useFakeTimers();
    let ghosts: ExitGhost<N>[] = nextExiting([a, b, c], [a, c], [], key, false);
    expect(mergeExiting([a, c], ghosts).map((r) => [r.item.id, r.closing])).toEqual([
      [1, false],
      [2, true],
      [3, false],
    ]);
    // what the hook's timer does: drop the copy after EXIT_MS
    scheduleExit(EXIT_MS, () => (ghosts = []));
    vi.advanceTimersByTime(EXIT_MS - 1);
    expect(mergeExiting([a, c], ghosts)).toHaveLength(3);
    vi.advanceTimersByTime(1);
    expect(mergeExiting([a, c], ghosts).map((r) => r.item.id)).toEqual([1, 3]);
  });
  it('an entry that comes back during its exit stops exiting and is not duplicated', () => {
    const ghosts = nextExiting([a, b], [a], [], key, false);
    const back = nextExiting([a], [a, b], ghosts, key, false);
    expect(back).toEqual([]);
    expect(mergeExiting([a, b], back).map((r) => [r.item.id, r.closing])).toEqual([
      [1, false],
      [2, false],
    ]);
  });
  it('an entry already exiting is kept once; a second removal adds its own copy', () => {
    const g1 = nextExiting([a, b], [a], [], key, false);
    const g2 = nextExiting([a], [], g1, key, false);
    expect(g2.map((g) => g.item.id).sort()).toEqual([1, 2]);
    expect(nextExiting([a, b], [a], g1, key, false)).toHaveLength(1);
  });
  it('reduced motion (immediate) keeps no copy: removed at once', () => {
    expect(nextExiting([a, b], [a], [], key, true)).toEqual([]);
    expect(mergeExiting([a], [])).toEqual([{ item: a, closing: false }]);
  });
  it('a toast removed early (its cancel function) behaves like any other removal', () => {
    const g = nextExiting([a, b], [b], [], key, false);
    expect(mergeExiting([b], g).map((r) => [r.item.id, r.closing])).toEqual([
      [1, true],
      [2, false],
    ]);
  });
});

describe('closing state', () => {
  it('setClosing marks inert, aria-hidden and data-state, and undoes on re-open', () => {
    const attrs = new Map<string, string>();
    const el = {
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      removeAttribute: (k: string) => attrs.delete(k),
    } as unknown as HTMLElement;
    setClosing(el, true);
    expect(attrs.get('inert')).toBe('');
    expect(attrs.get('aria-hidden')).toBe('true');
    expect(attrs.get('data-state')).toBe('closing');
    setClosing(el, false);
    expect(attrs.has('inert')).toBe(false);
    expect(attrs.has('aria-hidden')).toBe(false);
    expect(attrs.get('data-state')).toBe('open');
  });
});

describe('exit CSS and wiring', () => {
  it('EXIT_MS equals the out token and is <= 180 ms (UI-32)', () => {
    expect(EXIT_MS).toBe(Number(kit.match(/--pk-motion-out:\s*(\d+)ms/)![1]));
    expect(EXIT_MS).toBeLessThanOrEqual(180);
  });
  it('dialog exit uses the out token, blocks pointer input, and Less motion turns it off', () => {
    expect(kit).toMatch(/\.pk-dialog-backdrop\[data-state='closing'\] \{\s*pointer-events: none;\s*animation: pk-fade-out var\(--pk-motion-out\)/);
    expect(kit).toMatch(/\.pk-dialog-backdrop\[data-state='closing'\] \.pk-dialog \{\s*animation: pk-lift var\(--pk-motion-out\)/);
    const reduce = kit.slice(kit.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduce).toMatch(/\.pk-dialog-backdrop\[data-state='closing'\] \.pk-dialog \{\s*animation: none/);
  });
  it('menus, popovers, tooltips and toasts adopt the exit (UI-31/33): inert while closing, out token, Less motion off', () => {
    const read = (p: string) => fs.readFileSync(`${UI}/${p}`, 'utf8');
    const menu = read('menus/NotepadMenu.tsx');
    expect(menu).toMatch(/closing\?: boolean/);
    expect(menu).toMatch(/setClosing\(ref\.current, true\)/);
    expect(read('menus/MenuBar.tsx')).toMatch(/useExit\(props\.open\)[\s\S]*mounted &&[\s\S]*closing=\{closing\}/);
    const ctx = read('viewport/ContextMenu.tsx');
    expect(ctx).toMatch(/useExit\(open\)/);
    expect(ctx).toMatch(/const onClose = useCallback\(\(\) => setOpen\(false\)/); // action first (NotepadMenu), then the exit
    expect(ctx).toMatch(/if \(!mounted\) parentClose\.current\(\)/);
    expect(read('theme/TooltipLayer.tsx')).toMatch(/useExit\(!!tip\)/);
    // (changed: a toast used to run its own exit and then remove itself. Now it leaves the store at once and the host keeps an
    // exiting copy, so a toast taken away early by its cancel function plays the exit too)
    const overlays = read('project/overlays.tsx');
    expect(overlays).toMatch(/useExitList\(list, \(o\) => o\.id\)/);
    expect(overlays).toMatch(/window\.setTimeout\(\(\) => remove\(t\.id\)/);
    expect(overlays).toMatch(/<ToastItem key=\{item\.id\} t=\{item\} i=\{i\} closing=\{closing\}/);
    expect(overlays).toMatch(/<PromptBox key=\{item\.id\} o=\{item\} closing=\{closing\}/);
    expect(overlays).toMatch(/<ConfirmBox key=\{item\.id\} o=\{item\} closing=\{closing\}/);
    expect(overlays).toMatch(/<RestoreNote key=\{restore\.item\.id\}[^>]*closing=\{restore\.closing\}/);
    expect(read('diag/DiagHost.tsx')).toMatch(/useExitList\(shownNotes, \(n\) => n\.id\)/);
    expect(read('diag/CrashNote.tsx')).toMatch(/setClosing\(wrap\.current, closing\)/);
    expect(read('diag/diag.css')).toMatch(/\.dg-scrim\[data-state='closing'\] \{ pointer-events: none; animation: dg-fade-out var\(--pk-motion-out\)/);
    expect(read('project/project.css')).toMatch(/\.pp-restore\[data-state='closing'\] \{ pointer-events: none; animation: pp-restore-out var\(--pk-motion-out\)/);
    expect(index).toMatch(/useExit\(open\);\s*useLayoutEffect\(\(\) => \{\s*setClosing\(popRef\.current, popClosing\)/);
    const menus = read('menus/menus.css');
    expect(menus).toMatch(/\.pk-menu\[data-state='closing'\] \{\s*pointer-events: none;\s*animation: pk-fade-out var\(--pk-motion-out\)/);
    expect(menus).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.pk-menu\[data-state='closing'\] \{\s*animation: none/);
    expect(kit).toMatch(/\.pk-color-pop\[data-state='closing'\],\s*\.pk-tooltip\[data-state='closing'\] \{\s*pointer-events: none;\s*animation: pk-fade-out var\(--pk-motion-out\)/);
    expect(read('project/project.css')).toMatch(/\.pp-toast\[data-state='closing'\] \{ pointer-events: none; animation: pp-toast-out var\(--pk-motion-out\)/);
  });
  it('a menu choice runs its action first, then the exit (logic): action at t=0, unmount after EXIT_MS, re-open cancels', () => {
    vi.useFakeTimers();
    const order: string[] = [];
    const action = () => order.push('action');
    const el = { setAttribute: () => undefined, removeAttribute: () => undefined } as unknown as HTMLElement;
    // what NotepadMenu's click does: action, then onClose (= start the exit); the owner unmounts when the exit is done
    action();
    setClosing(el, true);
    const cancel = scheduleExit(EXIT_MS, () => order.push('unmount'));
    expect(order).toEqual(['action']);
    vi.advanceTimersByTime(EXIT_MS);
    expect(order).toEqual(['action', 'unmount']);
    const done = vi.fn();
    const c2 = scheduleExit(EXIT_MS, done);
    vi.advanceTimersByTime(EXIT_MS / 2);
    c2(); // re-opened during the exit
    vi.advanceTimersByTime(EXIT_MS);
    expect(done).not.toHaveBeenCalled();
    cancel();
  });
  it('the shared Dialog frame closes through the exit and returns focus when closing starts', () => {
    // (changed: Dialog now takes `closing` from a store-driven host and `onCloseStart`, so the answer runs before the exit)
    expect(index).toMatch(/useExit\(open && !props\.closing\)/);
    expect(index).toMatch(/props\.onCloseStart\?\.\(\)/);
    expect(index).toMatch(/onClick=\{requestClose\}/);
    expect(index).toMatch(/setClosing\(backdropRef\.current, closing\)/);
  });
});
