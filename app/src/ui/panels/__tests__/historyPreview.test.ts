import { describe, expect, it } from 'vitest';
import { createHoverGate, createPreviewCache, diffSummary, layoutPreview, stepProjectAt, type Timers } from '../historyPreview';

function fakeTimers() {
  let next = 1;
  const live = new Map<number, { fn: () => void; at: number }>();
  let now = 0;
  const timers: Timers = {
    set: (fn, ms) => {
      const id = next++;
      live.set(id, { fn, at: now + ms });
      return id;
    },
    clear: (h) => void live.delete(h as number),
  };
  return {
    timers,
    advance(ms: number) {
      now += ms;
      for (const [id, t] of [...live]) if (t.at <= now) { live.delete(id); t.fn(); }
    },
    pending: () => live.size,
  };
}

const entry = (id: string, project: string) => ({ id, at: 0, label: id, project });

describe('stepProjectAt', () => {
  // past oldest first: each entry holds the state BEFORE its step; future nearest first holds the state AFTER
  const past = [entry('a', 'P0'), entry('b', 'P1'), entry('c', 'P2')];
  const future = [entry('d', 'P4'), entry('e', 'P5')];
  it('offset 0 is now, negative goes back, positive forward, nothing is mutated', () => {
    const before = JSON.stringify([past, future]);
    expect(stepProjectAt(past, future, 'P3', 0)).toBe('P3');
    expect(stepProjectAt(past, future, 'P3', -1)).toBe('P2');
    expect(stepProjectAt(past, future, 'P3', -3)).toBe('P0');
    expect(stepProjectAt(past, future, 'P3', 1)).toBe('P4');
    expect(stepProjectAt(past, future, 'P3', 2)).toBe('P5');
    expect(JSON.stringify([past, future])).toBe(before);
  });
  it('out of range is null', () => {
    expect(stepProjectAt(past, future, 'P3', -4)).toBeNull();
    expect(stepProjectAt(past, future, 'P3', 3)).toBeNull();
  });
});

const tf = (x: number, y: number) => ({ x, y, rotation: 0, scale: 1, flipX: false });
const shape = (id: string, x: number, y: number, extra: object = {}) =>
  ({ id, kind: 'shape', name: id, visible: true, locked: false, transform: tf(x, y), shape: 'rect', width: 100, height: 50, fill: { kind: 'color', color: '#c00' }, ...extra }) as never;
const proj = (layers: unknown[], color = '#fff') =>
  ({ canvas: { widthPx: 1000, heightPx: 500, dpi: 254, presetId: 'x' }, background: { color }, styleId: 's', layers }) as never;

describe('layoutPreview', () => {
  it('keeps the card aspect inside the box and scales pieces', () => {
    const l = layoutPreview(proj([shape('a', 500, 250)]), 200, 200);
    expect(l.width).toBe(200);
    expect(l.height).toBe(100);
    expect(l.items).toHaveLength(1);
    expect(l.items[0]).toMatchObject({ cx: 100, cy: 50, w: 20, h: 10, fill: '#c00' });
  });
  it('skips hidden and degenerate pieces, labels text', () => {
    const text = { id: 't', kind: 'text', name: 't', visible: true, locked: false, transform: tf(10, 10), text: 'Merry\nXmas', sizeMm: 10, letterSpacing: 0, lineSpacing: 1.2, palette: ['#080'] } as never;
    const l = layoutPreview(proj([shape('h', 1, 1, { visible: false }), shape('z', 1, 1, { width: 0 }), text]), 200, 200);
    expect(l.items.map((i) => i.id)).toEqual(['t']);
    expect(l.items[0].label).toBe('Merry Xmas');
  });
  it('survives a zero-size canvas', () => {
    const l = layoutPreview({ canvas: { widthPx: 0, heightPx: 0, dpi: 0, presetId: '' }, background: { color: '' }, layers: [] } as never, 100, 100);
    expect(l.width).toBeGreaterThan(0);
    expect(l.background).toBeTruthy();
  });
});

describe('diffSummary', () => {
  const now = proj([shape('a', 1, 1), shape('b', 2, 2), shape('c', 3, 3)]);
  it('is empty for the same card', () => expect(diffSummary(now, now)).toBe(''));
  it('counts moved, changed, added and removed pieces', () => {
    const step = proj([shape('a', 9, 9), shape('b', 2, 2, { width: 7 }), shape('d', 0, 0)]);
    expect(diffSummary(step, now)).toBe('1 piece not on the card now, 1 piece added since, 1 piece moved, 1 piece changed');
  });
  it('mentions paper or style', () => expect(diffSummary(proj([], '#000'), proj([], '#fff'))).toBe('card paper or style differs'));
  it('is empty when a side is missing', () => expect(diffSummary(null, now)).toBe(''));
});

describe('createHoverGate', () => {
  function make() {
    const f = fakeTimers();
    const log: string[] = [];
    const gate = createHoverGate({ timers: f.timers, onShow: (k) => log.push(`show ${k}`), onHide: () => log.push('hide') });
    return { f, log, gate };
  }
  it('shows after the delay only', () => {
    const { f, log, gate } = make();
    gate.enter('a');
    f.advance(249);
    expect(log).toEqual([]);
    f.advance(1);
    expect(log).toEqual(['show a']);
    expect(gate.shownKey()).toBe('a');
  });
  it('leaving before the delay never shows; leaving after hides', () => {
    const { f, log, gate } = make();
    gate.enter('a');
    gate.leave();
    f.advance(1000);
    expect(log).toEqual([]);
    expect(f.pending()).toBe(0);
    gate.enter('a');
    f.advance(250);
    gate.cancel();
    expect(log).toEqual(['show a', 'hide']);
  });
  it('moving to another step hides, then waits again; re-entering the same one is a no-op', () => {
    const { f, log, gate } = make();
    gate.enter('a');
    f.advance(250);
    gate.enter('a');
    gate.enter('b');
    expect(log).toEqual(['show a', 'hide']);
    f.advance(250);
    expect(log).toEqual(['show a', 'hide', 'show b']);
  });
  it('keyboard focus shows at once', () => {
    const { log, gate } = make();
    gate.enter('a', true);
    expect(log).toEqual(['show a']);
  });
});

describe('createPreviewCache', () => {
  it('makes once per key and drops the oldest past the cap', () => {
    const c = createPreviewCache<number>(2);
    let made = 0;
    const mk = () => ++made;
    expect(c.get('a', mk)).toBe(1);
    expect(c.get('a', mk)).toBe(1);
    c.get('b', mk);
    c.get('c', mk);
    expect(c.size()).toBe(2);
    expect(c.get('a', mk)).toBe(4); // a was the oldest and went out
  });
});
