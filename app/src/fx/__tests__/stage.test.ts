/** DOC-172, 173, 175, 176, 178, 179, 182: the stage's course of events, on a canvas that only counts. Looks are checked in a browser. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Layer, Project } from '../../model/types';
import type { LeaveJob } from '../director';
import { onRemoved, type RemovedEvent } from '../events';
import { chooseOutcome } from '../outcome';
import { OverlayStage, type StageHost } from '../overlay/stage';
import { HALF_MAX_MS, TOTAL_MAX_MS, UNDO_MAX_MS } from '../timing';
import type { Outcome, Pt } from '../types';

let draws = 0;
function fakeCanvas(): HTMLCanvasElement {
  const ctx: unknown = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => {
      if (k in o) return o[k];
      if (k === 'getImageData' || k === 'createImageData') return (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (k === 'createPattern') return () => ({ setTransform: () => {} });
      if (k === 'createLinearGradient') return () => ({ addColorStop: () => {} });
      if (k === 'isPointInPath') return () => false;
      return () => void (k === 'drawImage' && draws++);
    },
    set: (o, k: string, v) => ((o[k] = v), true),
  });
  return { width: 400, height: 500, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

const proj = createProject({ styleId: 'cutglue' });
const layers = [0, 1, 2].map((i): Layer => ({ ...createShapeLayer(proj, 'star', '#c33'), id: `p${i}`, seed: i + 1 }));
const full: Project = { ...proj, layers };
const without = (...ids: string[]): Project => ({ ...full, layers: layers.filter((l) => !ids.includes(l.id)) });
const box = (i: number): Pt[][] => [[[20 + 30 * i, 40], [45 + 30 * i, 40], [45 + 30 * i, 70], [20 + 30 * i, 70]]];

let now = 0, shown = full, built = true, frames: (() => void)[] = [], engineFrame: (() => void) | null = null, events: RemovedEvent[] = [], off = (): void => {};
const src = fakeCanvas();
const host: StageHost = {
  source: () => src,
  view: () => ({ zoom: 0.3, panX: 0, panY: 0, dpr: 1 }),
  pieces: (p, l) => (p.layers.includes(l) ? [{ key: 'main', rings: box(+l.id[1]), print: null }] : []),
  visible: () => () => true,
  shown: () => shown,
  built: () => built,
  onFrame: (fn) => ((engineFrame = fn), () => void (engineFrame = null)),
  now: () => now,
  raf: (fn) => frames.push(fn),
};
const step = (ms: number, engine = false): void => {
  for (let t = 0; t < ms; t += 20) {
    now += 20;
    const f = frames;
    frames = [];
    f.forEach((g) => g());
    if (engine) engineFrame?.();
  }
};
const outcome = (o: Partial<Outcome> = {}): Outcome => ({ ...chooseOutcome({ kind: 'paper', mode: 'stuck', glued: true, glue: 'glue-stick', paper: 'printer', wMm: 25, hMm: 30, skill: 0.7, pace: 0, frustration: 0, seed: 4 }), ...o });
const job = (ids: string[], o: Partial<LeaveJob> = {}, out: Partial<Outcome> = {}): LeaveJob => ({
  stepId: 's1',
  prev: full,
  next: without(...ids),
  skill: 1,
  fadeMs: null,
  items: ids.map((id, i) => ({ layer: layers[+id[1]], z: +id[1], kind: 'paper', outcome: outcome(out), paper: 'printer', grainAngle: 0, startMs: i * 30, full: true })),
  ...o,
});
const types = (): string[] => events.map((e) => e.type);

beforeEach(() => {
  vi.stubGlobal('document', { createElement: fakeCanvas });
  vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} });
  vi.stubGlobal('DOMMatrix', class {});
  now = 1000;
  shown = full;
  built = true;
  frames = [];
  events = [];
  off = onRemoved((e) => void events.push(e));
});
afterEach(() => {
  off();
  vi.unstubAllGlobals();
});

describe('a delete', () => {
  it('DOC-175: waits until the engine has drawn the card without the piece, then plays, then holds nothing', () => {
    const canvas = fakeCanvas();
    const s = new OverlayStage(canvas, host);
    s.leave(job(['p1']));
    step(100, true); // the engine still draws the old card
    expect(events.map((e) => e.type)).toEqual(['leaving']);
    shown = without('p1');
    step(100, true);
    expect(canvas.style.display).toBe('block');
    step(1200, true);
    expect(types()).toEqual(['leaving', 'landed']);
    expect(s.busy).toBe(false);
    expect([canvas.width, canvas.height, canvas.style.display]).toEqual([1, 1, 'none']);
    expect(frames).toEqual([]);
  });

  it('never waits for ever: an engine that draws nothing does not hold it up', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    s.leave(job(['p1']));
    step(1500);
    expect(s.busy).toBe(false);
  });

  it('every way of leaving draws without an error', () => {
    const warn = vi.spyOn(console, 'warn');
    for (const [removal, disposal, parts, scrap] of [['lift', 'aside', 1, 0], ['peel', 'crumple', 1, 0], ['bend', 'tear-up', 4, 0], ['rip', 'flick', 2, 0], ['rip', 'crumple', 1, 0.2], ['peel', 'fold', 1, 0], ['peel', 'wad', 1, 0], ['lift', 'hand', 1, 0], ['wipe', 'gone', 1, 0]] as const) {
      const s = new OverlayStage(fakeCanvas(), host);
      shown = without('p1');
      s.leave(job(['p1'], {}, { removal, disposal, parts, scrap }));
      draws = 0;
      step(1500, true);
      expect(draws).toBeGreaterThan(10);
      expect(s.busy).toBe(false);
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('a rip in half plays both peels and lands both parts; several deletes at once are over in time', () => {
    const warn = vi.spyOn(console, 'warn');
    const s = new OverlayStage(fakeCanvas(), host);
    shown = without('p0', 'p1', 'p2');
    s.leave(job(['p0', 'p1', 'p2']));
    step(TOTAL_MAX_MS + 100, true);
    expect(s.busy).toBe(false);
    events = [];
    shown = without('p1');
    s.leave(job(['p1'], {}, { removal: 'rip', disposal: 'aside', parts: 2, scrap: 0 }));
    step(HALF_MAX_MS + 100, true);
    expect(s.busy).toBe(false);
    expect(types().filter((t) => t === 'landed')).toHaveLength(2);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('a delete while one is running hurries the first one along', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    shown = without('p1');
    s.leave(job(['p1'], {}, { removal: 'rip', disposal: 'aside', parts: 2, scrap: 0 }));
    step(200, true);
    shown = without('p0', 'p1');
    s.leave(job(['p0'], { stepId: 's2', prev: without('p1') }));
    step(240, true);
    expect(events.filter((e) => e.type === 'landed' && e.stepId === 's1')).toHaveLength(2);
  });

  it('DOC-172: a long pause of the page does not swallow the motion', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    shown = without('p1');
    s.leave(job(['p1']));
    step(40, true);
    now += 5000;
    step(20, true);
    expect(s.busy).toBe(true);
  });

  it('on a slow machine a delete is still over within a second of real time', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    shown = without('p1');
    s.leave(job(['p1'], {}, { removal: 'peel', parts: 1, scrap: 0 }));
    for (let i = 0; i < 12; i++) {
      now += 200.3217; // (five pictures a second, far slower than the stage's own clock moves; uneven, to catch rounding)
      step(16, true);
      if (i >= 6) expect(s.busy).toBe(false);
    }
  });

  it('DOC-178, 163: with the animation off the desk still hears of the piece, after a short fade', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    shown = without('p1');
    s.leave(job(['p1'], { fadeMs: 90 }));
    step(160, true);
    expect(types()).toEqual(['leaving', 'landed']);
    expect(s.busy).toBe(false);
  });

  it('DOC-182: a jump tells the desk nothing', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    s.leave(job(['p1'], { fadeMs: 120, stepId: '' }));
    step(600);
    expect(events).toEqual([]);
  });

  it('an error while drawing ends the motion and still lands the pieces', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('Path2D', class { constructor() { throw new Error('no paths'); } });
    const s = new OverlayStage(fakeCanvas(), host);
    s.leave(job(['p0', 'p1'], {}, {}));
    step(100, true);
    expect(s.busy).toBe(false);
    expect(types().filter((t) => t === 'landed')).toHaveLength(types().filter((t) => t === 'leaving').length);
    warn.mockRestore();
  });
});

describe('an undo', () => {
  const run = (s: OverlayStage, playMs: number): void => {
    shown = without('p1');
    s.leave(job(['p1']));
    step(playMs, true);
    shown = full;
    s.comeBack({ stepId: 's1', ids: ['p1'], jerky: false, fadeMs: null, skill: 1 });
  };
  it('DOC-176: plays back within 400 ms and hands over when the piece is built', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    built = false;
    run(s, 1500);
    expect(events.at(-1)).toEqual({ type: 'back', stepId: 's1', layerIds: ['p1'] });
    step(UNDO_MAX_MS + 100, true);
    expect(s.busy).toBe(true); // (still covers for the engine)
    built = true;
    step(120, true);
    expect(s.busy).toBe(false);
  });
  it('DOC-176: in the middle of the delete it turns round from where it is', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    run(s, 200);
    step(300, true);
    expect(s.busy).toBe(false);
    expect(types()).toEqual(['leaving', 'back']); // it never landed
  });
  it('gives up on a piece that is never built', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    built = false;
    run(s, 1500);
    step(3200, true);
    expect(s.busy).toBe(false);
  });
  it('a delete right after it takes over', () => {
    const s = new OverlayStage(fakeCanvas(), host);
    run(s, 1500);
    step(60, true);
    s.leave(job(['p1'], { stepId: 's2' }));
    shown = without('p1');
    step(1500, true);
    expect(s.busy).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: 'landed', stepId: 's2' });
  });
});
