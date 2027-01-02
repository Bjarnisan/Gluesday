/** What is far from sight in the properties is not painted while a hand is at work, and is there again before it can be seen or asked for (outOfSight.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const frames: (() => void)[] = [];
vi.mock('../../../util/afterPaint', () => ({ afterPaint: (f: () => void) => { frames.push(f); return () => void frames.splice(frames.indexOf(f) >>> 0, 1); } }));
import { allInSight, outOfSight } from '../outOfSight';

class El {
  children: El[] = [];
  parent: El | null = null;
  away = false;
  style = { containIntrinsicBlockSize: '' };
  constructor(readonly name: string, public top = 0, public height = 0, kids: El[] = []) {
    this.children = kids;
    kids.forEach((k) => (k.parent = this));
  }
  getBoundingClientRect = () => ({ top: this.top, bottom: this.top + this.height, height: this.height, width: this.height ? 300 : 0 });
  contains = (o: El | null): boolean => !!o && (o === this || this.contains(o.parent));
  closest = (s: string): El | null => (s === `.${this.name}` ? this : (this.parent?.closest(s) ?? null));
  matches = (s: string): boolean => s.split(', ').some((t) => t === `.${this.name}` || t === this.name || (t === '.pk-panel' && this.name.startsWith('sheet')) || t.startsWith(`${this.name}[`) || (t === 'input' && this.name.startsWith('input')));
  querySelector = (): El | null => pane;
  querySelectorAll = (s: string): El[] => (s === '.pp > *' ? [wrapper] : this.children.filter((c) => c.name === 'pk-panel-body'));
  setAttribute = () => void (this.away = true);
  removeAttribute = () => void (this.away = false);
}
// a pane of 400 px: a sheet that is seen, a tall one seen in part, and three far down
let note: El, text: El, knob: El, row: El[], sheets: El[], wrapper: El, pane: El, panel: El, card: El, stop: () => void;
const win = new EventTarget(), watched: { tell(e: El): void; left: boolean }[] = [];
const event = (type: string, at: El | null, more: object = {}): void => {
  const e = new Event(type);
  for (const [k, v] of Object.entries({ target: at, ...more })) Object.defineProperty(e, k, { value: v });
  win.dispatchEvent(e);
};
/** (the picture of the first step has been painted) */
const away = (): string => (frames.splice(0).forEach((f) => f()), lie());
const lie = (): string => [...sheets, ...row].filter((e) => e.away).map((e) => e.name).join();

beforeEach(() => {
  vi.useFakeTimers();
  text = new El('textarea', 20, 50);
  knob = new El('input[type=range]', 120, 20);
  row = [new El('row1', 210, 50), new El('row2', 500, 50), new El('row3', 900, 50)];
  sheets = [new El('sheet1', 0, 200, [text, knob]), new El('sheet2', 200, 900, [new El('pk-panel-body', 210, 800, row)]), new El('sheet3', 1100, 100), new El('sheet4', 1200, 100)];
  note = new El('note', -60, 20);
  wrapper = new El('wrapper', 0, 0, sheets); // (display: contents)
  pane = new El('rp-props', 0, 400, [wrapper]);
  panel = new El('rightpanel', 0, 400, [pane]);
  card = new El('viewport', 0, 400);
  vi.stubGlobal('window', win);
  vi.stubGlobal('Element', El);
  vi.stubGlobal('document', { activeElement: null });
  vi.stubGlobal('getComputedStyle', () => ({ paddingTop: '4px', paddingBottom: '6px', borderTopWidth: '0px', borderBottomWidth: '1px' }));
  vi.stubGlobal('IntersectionObserver', class {
    left = false;
    constructor(private readonly fn: (l: unknown[]) => void) { watched.push(this); }
    observe() {}
    unobserve() {}
    disconnect() { this.left = true; }
    tell(e: El) { this.fn([{ isIntersecting: true, target: e }]); }
  });
  stop = outOfSight(panel as never);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  watched.length = 0;
});
const FAR = 'sheet3,sheet4,row3';

/** One after the other, the nearest first; what is still away after each. */
const comeBack = (): string[] => { const l: string[] = []; for (let i = 0; i < 10 && away(); i++) { vi.advanceTimersByTime(40); l.push(away()); } return l; };
const IN_TURN = ['sheet3,sheet4', 'sheet4', ''];

describe('out of sight', () => {
  it('a key in a field of the panel: what lies further than 200 px is left out, of a tall sheet its rows; back one by one a second and a half after the last key', () => {
    expect(away()).toBe('');
    event('keydown', text, { key: 'a' });
    expect(lie()).toBe('');
    expect(away()).toBe(FAR);
    // (as tall as it was: 100 px less its edges)
    expect(sheets[2].style.containIntrinsicBlockSize).toBe('89px');
    vi.advanceTimersByTime(1400);
    event('keydown', text, { key: 'b' });
    vi.advanceTimersByTime(1400);
    expect(away()).toBe(FAR);
    vi.advanceTimersByTime(100);
    expect(away()).toBe(FAR);
    expect(comeBack()).toEqual(IN_TURN);
    expect(sheets[2].style.containIntrinsicBlockSize).toBe('');
    expect(watched.every((w) => w.left)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a slider that is pulled and a piece that is dragged, until the button is let go', () => {
    for (const at of [knob, card]) {
      event('pointerdown', at, { buttons: 1 });
      expect(away()).toBe('');
      event('pointermove', at, { buttons: 1, movementX: 3, movementY: 0 });
      expect(away()).toBe(FAR);
      vi.advanceTimersByTime(60_000);
      expect(away()).toBe(FAR);
      event('pointerup', at);
      expect(comeBack()).toEqual(IN_TURN);
    }
    // (not a press on anything else of the panel, which may roll it)
    event('pointerdown', sheets[0], { buttons: 1 });
    event('pointermove', sheets[0], { buttons: 1, movementX: 3, movementY: 0 });
    expect(away()).toBe('');
  });

  it.each([
    ['the field is left', () => event('focusout', text)], ['the pointer moves', () => event('pointermove', pane, { buttons: 0, movementX: 1, movementY: 0 })], ['a press', () => event('pointerdown', sheets[0])], ['a key elsewhere', () => event('keydown', card, { key: 'x' })], ['the window changes', () => event('resize', null)],
  ] as [string, () => void][])('%s: they come back in turn', (_, does) => {
    event('keydown', text, { key: 'a' });
    expect(away()).toBe(FAR);
    does();
    does(); // (again and again is no quicker and no slower)
    expect(comeBack()).toEqual(IN_TURN);
  });

  it.each([['the Tab key', () => event('keydown', text, { key: 'Tab' })], ['who gives the focus away', () => allInSight()]] as [string, () => void][])('%s: everything at once', (_, does) => {
    event('keydown', text, { key: 'a' });
    expect(away()).toBe(FAR);
    does();
    expect(away()).toBe('');
  });

  it('a tall sheet that is seen in part: of its rows only those below are left out (above them, what is seen would move); whole sheets on both sides', () => {
    sheets[0].top = text.top = knob.top = -900;
    [sheets[1].top, row[0].top, row[1].top, row[2].top] = [-600, -590, 100, 700];
    [sheets[2].top, sheets[3].top] = [1500, 1600];
    sheets[1].height = 1900;
    sheets[1].children[0].top = -590;
    note.top = -950;
    wrapper.children = [note, ...sheets];
    event('pointerdown', card, { buttons: 1 });
    event('pointermove', card, { buttons: 1, movementX: 3, movementY: 0 });
    expect(away()).toBe('sheet1,sheet3,sheet4,row3');
    expect(note.away).toBe(false);
  });

  it('over before the first picture was there: nothing was left out', () => {
    event('pointerdown', card, { buttons: 1 });
    event('pointermove', card, { buttons: 1, movementX: 3, movementY: 0 });
    event('pointerup', card);
    expect(frames).toHaveLength(0);
    expect(away()).toBe('');
  });

  it('the wheel, and a panel that rolls: at once what may be seen next, the rest in turn', () => {
    const last = new El('sheet5', 3000, 100);
    sheets.push(last);
    wrapper.children = sheets;
    for (const type of ['wheel', 'scroll']) {
      event('keydown', text, { key: 'a' });
      expect(away()).toBe('sheet3,sheet4,sheet5,row3');
      event(type, pane);
      expect(away()).toBe('sheet5');
      expect(comeBack()).toEqual(['']);
    }
  });

  it('the hand goes on before all of it is back: it is left out again', () => {
    event('keydown', text, { key: 'a' });
    expect(away()).toBe(FAR);
    event('focusout', text);
    vi.advanceTimersByTime(40);
    expect(away()).toBe('sheet3,sheet4');
    event('keydown', text, { key: 'b' });
    expect(away()).toBe(FAR);
    vi.advanceTimersByTime(1400);
    expect(away()).toBe(FAR);
    vi.advanceTimersByTime(100);
    expect(comeBack()).toEqual(IN_TURN);
  });

  it('a long text that rolls in its own field, and the move the browser makes up for a pointer that rests, do not', () => {
    event('keydown', text, { key: 'a' });
    event('scroll', text);
    event('pointermove', text, { buttons: 0, movementX: 0, movementY: 0 });
    expect(away()).toBe(FAR);
  });

  it('a sheet that comes near by itself is there', () => {
    event('keydown', text, { key: 'a' });
    expect(away()).toBe(FAR);
    watched[0].tell(sheets[2]);
    expect(away()).toBe('sheet4,row3');
  });

  it('what has the focus is never hidden: it would lose it', () => {
    vi.stubGlobal('document', { activeElement: sheets[3] });
    event('pointerdown', card, { buttons: 1 });
    event('pointermove', card, { buttons: 1, movementX: 3, movementY: 0 });
    expect(away()).toBe('sheet3,row3');
  });
});
