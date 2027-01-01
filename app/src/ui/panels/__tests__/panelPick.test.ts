/** The properties follow a pick one frame behind the outline, and never keep anybody from the piece that is picked now. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// (a clock that goes on only when the test says so: on a busy computer a hand that moved rested as well)
vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
const frames: (() => void)[] = [];
const win = new EventTarget();
vi.stubGlobal('window', win);
vi.stubGlobal('document', { activeElement: null, body: new EventTarget() });
vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn));
vi.stubGlobal('cancelAnimationFrame', () => {});
vi.stubGlobal('KeyboardEvent', class extends Event {
  key: string;
  constructor(type: string, o: { key?: string }) {
    super(type, { cancelable: true });
    this.key = o.key ?? '';
  }
});
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { useStore } = await import('../../../state/store');
const { mk } = await import('../../../model/__tests__/groupsKit');
const { handOnCard, listPick, onPanelView, panelView, warmPanel } = await import('../panelPick');
const { requestTextFocus } = await import('../toolPrefs');
const { asTold } = await import('../../kit/ownValue');

const st = () => useStore.getState();
/** Every message that is on its way has come: they are told in order, so one sent now comes last. */
const said = (): Promise<void> => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
const painted = async (): Promise<void> => {
  for (const f of frames.splice(0)) f();
  await vi.advanceTimersByTimeAsync(20); // (the message after the frame)
  await said();
};
/** An event at something in the panel (`there`: it is still there once the panel has followed). */
const at = (type: string, there: boolean, inPanel = true, key?: string): Event => {
  const e = new Event(type, { cancelable: true });
  Object.defineProperty(e, 'target', { value: { closest: () => (inPanel ? {} : null), isConnected: there } });
  if (key) Object.defineProperty(e, 'key', { value: key });
  win.dispatchEvent(e);
  return e;
};
let told = 0, off = (): void => {};

beforeEach(async () => {
  st().setProject(mk(['a', 'b', 'c']), { resetHistory: true });
  st().select(['a']);
  await painted();
  told = 0;
  off = onPanelView(() => told++);
});
afterEach(() => off());

describe('the properties after a pick', () => {
  it('follow once the outline is painted', async () => {
    st().select(['b']);
    expect(panelView().selection).toEqual(['a']);
    expect(told).toBe(0);
    await painted();
    expect(panelView().selection).toEqual(['b']);
    expect(told).toBe(1);
  });

  it('leave the list alone: a pick is marked there at once', () => {
    st().select(['b']);
    expect(listPick()).toEqual(['b']);
  });

  it('are made once for several picks in one frame, for the last', async () => {
    st().select(['b']);
    st().select(['b', 'c']);
    await painted();
    expect(panelView().selection).toEqual(['b', 'c']);
    expect(told).toBe(1);
  });

  it('stay whole until then: a change of the card in the same frame comes with the pick', async () => {
    const before = panelView();
    st().select(['b']);
    st().updateLayer('b', (l) => void (l.name = 'other'));
    expect(panelView()).toBe(before);
    await painted();
    expect(panelView().project).toBe(st().project);
  });

  it('follow a change of the card at once when the pick is the same', () => {
    st().updateLayer('a', (l) => void (l.name = 'other'));
    expect(panelView().project).toBe(st().project);
    expect(told).toBe(1);
  });

  it('never show a piece that has gone', () => {
    st().removeLayers(['a']);
    expect(panelView().selection).toEqual([]);
    expect(panelView().project).toBe(st().project);
  });

  for (const type of ['pointermove', 'pointerdown', 'keydown', 'focusin', 'wheel'])
    it(`catch up at once on ${type} in the panel`, () => {
      st().select(['b']);
      at(type, true, false);
      expect(panelView().selection).toEqual(['a']);
      at(type, true);
      expect(panelView().selection).toEqual(['b']);
    });

  it('catch up when Tab is pressed anywhere, and when the text box is asked for', () => {
    st().select(['b']);
    at('keydown', true, false, 'Tab');
    expect(panelView().selection).toEqual(['b']);
    st().select(['c']);
    requestTextFocus();
    expect(panelView().selection).toEqual(['c']);
  });

  it('let nothing through that was meant for the piece before; a key goes where the keyboard is now', () => {
    const through: string[] = [], keys: string[] = [];
    const after = (e: Event): void => void through.push(e.type);
    st().select(['b']);
    win.addEventListener('pointerdown', after, true);
    at('pointerdown', false);
    win.removeEventListener('pointerdown', after, true);
    expect(through).toEqual([]);
    document.body.addEventListener('keydown', (e) => keys.push((e as KeyboardEvent).key));
    st().select(['c']);
    at('keydown', false, true, 'z');
    expect(keys).toEqual(['z']);
    expect(panelView().selection).toEqual(['c']);
  });

  it('and the same for a button that stays there for the next piece; with the same piece it is let through', () => {
    st().select(['b']);
    expect(at('pointerdown', true).cancelBubble).toBe(true);
    st().updateLayer('b', (l) => void (l.name = 'other'));
    expect(at('pointerdown', true).cancelBubble).toBe(false);
  });

  it('listen to nothing once they have caught up', async () => {
    st().select(['b']);
    await painted();
    const e = at('pointerdown', false);
    expect(e.cancelBubble).toBe(false);
  });

  it('are made ready once for a kind of piece while nothing is picked, and then show nothing again', () => {
    st().select([]);
    const seen: unknown[] = [], stop = onPanelView(() => seen.push(panelView().selection));
    st().select(['a']);
    at('keydown', true);
    expect(warmPanel()).toBe(false); // (something is picked)
    st().removeLayers(['a']);
    seen.length = 0;
    expect(warmPanel()).toBe(true);
    expect(seen).toEqual([['c'], []]);
    expect(warmPanel()).toBe(false);
    stop();
  });

  describe('under a hand that holds something on the card', () => {
    const move = (x: number) => st().updateLayer('b', (l) => void (l.transform.x = x));
    const x = () => panelView().project.layers.find((l) => l.id === 'b')?.transform.x;
    const rest = async (ms: number): Promise<void> => void (await vi.advanceTimersByTimeAsync(ms));
    afterEach(() => void win.dispatchEvent(new Event('pointerup')));

    it('wait for the whole drag, and are right soon after it', async () => {
      handOnCard();
      st().select(['b']);
      for (let i = 1; i < 6; i++) {
        move(i);
        await painted();
      }
      expect(told).toBe(0);
      expect(panelView().selection).toEqual(['a']);
      expect(listPick()).toEqual(['a']);
      expect(st().selection).toEqual(['b']); // (the card itself has it at once)
      win.dispatchEvent(new Event('pointerup'));
      await painted();
      expect(told).toBe(1);
      expect(listPick()).toEqual(['b']);
      expect(panelView().selection).toEqual(['b']);
      expect(x()).toBe(5);
    });

    it('follow when the hand rests, and wait again when it goes on', async () => {
      handOnCard();
      st().select(['b']);
      await rest(320);
      expect(panelView().selection).toEqual(['b']);
      move(3);
      await painted();
      expect(x()).not.toBe(3);
      await rest(320);
      expect(x()).toBe(3);
    });

    for (const end of ['pointercancel', 'blur'])
      it(`follow also when the drag ends with ${end}`, async () => {
        handOnCard();
        st().select(['b']);
        win.dispatchEvent(new Event(end));
        await painted();
        expect(panelView().selection).toEqual(['b']);
        move(4); // (and nobody waits any more)
        expect(x()).toBe(4);
      });

    it('are right after an undo in the middle of a drag', async () => {
      const x0 = st().project.layers.find((l) => l.id === 'b')!.transform.x;
      handOnCard();
      st().select(['b']);
      move(x0 + 7);
      st().undo();
      win.dispatchEvent(new Event('pointerup'));
      await painted();
      expect(panelView().project).toBe(st().project);
      expect(x()).toBe(x0);
    });

    it('still catch up at once when somebody goes to the panel, and never show a piece that has gone', () => {
      handOnCard();
      st().select(['b']);
      at('pointerdown', true);
      expect(panelView().selection).toEqual(['b']);
      st().removeLayers(['b']);
      expect(panelView().selection).toEqual([]);
    });
  });

  it('do not wait when nobody shows them', () => {
    off();
    st().select(['b']);
    expect(panelView().selection).toEqual(['b']);
  });
});

describe('the properties under a hand of their own', () => {
  /** A field or a knob in the panel (or elsewhere), and one change of it. */
  const control = (inPanel = true) => ({ closest: (sel: string) => (inPanel && sel === '.rp-props' ? {} : null), isConnected: true }) as unknown as Element;
  const change = (el: Element | null, name: string): void => asTold(el, () => st().updateLayer('a', (l) => void (l.name = name)));
  const event = (type: string, target: Element): void => {
    const e = new Event(type, { cancelable: true });
    Object.defineProperty(e, 'target', { value: target });
    win.dispatchEvent(e);
  };
  const name = (): string => panelView().project.layers.find((l) => l.id === 'a')!.name;
  const clock = (ms: number) => vi.spyOn(performance, 'now').mockReturnValue(ms);
  afterEach(() => vi.restoreAllMocks());

  it('come after the picture of a key, once for all that was typed by then; the card has it at once', async () => {
    const field = control();
    change(field, 'H');
    change(field, 'Ho');
    expect(st().project.layers.find((l) => l.id === 'a')!.name).toBe('Ho');
    expect(told).toBe(0);
    await painted();
    expect([told, name()]).toEqual([1, 'Ho']);
    await painted();
  });

  it('the field itself goes on meanwhile, every other control brings them up to date first', () => {
    const field = control();
    change(field, 'H');
    for (const type of ['keydown', 'pointermove', 'wheel']) event(type, field);
    expect(told).toBe(0);
    event('pointerdown', control());
    expect([told, name()]).toEqual([1, 'H']);
  });

  it('a change from anywhere else is there at once, as ever', () => {
    change(control(false), 'x');
    expect(told).toBe(1);
    st().updateLayer('a', (l) => void (l.name = 'y'));
    expect([told, name()]).toEqual([2, 'y']);
  });

  it('where they take long they wait until the hand rests, or for a good while; then they have all of it', async () => {
    const field = control(), now = clock(1000);
    change(field, '1');
    // (this time it takes 90 ms with its picture)
    now.mockReturnValue(1000);
    frames.splice(0).forEach((f) => f());
    await vi.advanceTimersByTimeAsync(20);
    await said();
    expect(told).toBe(1);
    now.mockReturnValue(1090);
    await painted();
    for (let i = 2; i < 8; i++) {
      now.mockReturnValue(1000 + 100 * i);
      change(field, `${i}`);
      await vi.advanceTimersByTimeAsync(60); // (the next key before the hand has rested)
    }
    expect(told).toBe(1);
    await vi.advanceTimersByTimeAsync(260);
    expect([told, name()]).toEqual([2, '7']);
    // (quick again: picture by picture)
    now.mockReturnValue(5000);
    await painted();
    change(field, '8');
    expect(told).toBe(2);
    await painted();
  });
});
