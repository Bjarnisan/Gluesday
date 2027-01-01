/** Pieces cut anew go to the graphics card between the frames, and the ones that are seen stay that long (Engine.forScreen). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BuiltLayer } from '../../build/types';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { Engine } from '../Engine';

const p = createProject({ dpi: 60 });
const built = (version: string, side: number): BuiltLayer => ({ layerId: 'l', version, buildScale: 1, pieces: [{ version: `${version}p`, width: side, height: side }] }) as unknown as BuiltLayer;
type Priv = {
  builder: { latest(id: string): BuiltLayer | undefined };
  renderer: unknown;
  mode: string;
  swapRoom: number;
  readied: Set<string>;
  onChip: Map<string, unknown>;
  forScreen(id: string, q: Project): BuiltLayer | undefined;
  swaps: number;
  dropSwap(id?: string): void;
  requestRender(): void;
};

function rig() {
  const e = new Engine() as unknown as Priv, latest = new Map<string, BuiltLayer>(), log: string[] = [];
  e.builder.latest = (id) => latest.get(id);
  e.requestRender = vi.fn();
  e.renderer = {
    *piecesAhead(b: BuiltLayer) {
      try {
        for (let i = 0; i < 3; i++) (log.push(`${b.version} ${i}`), yield);
        log.push(`${b.version} there`);
      } finally {
        log.push(`${b.version} over`);
      }
    },
  };
  const frame = () => ((e.swapRoom = 100_000), e.forScreen('l', p)?.version);
  return { e, latest, log, frame };
}
const wait = async (ok: () => boolean) => { for (let i = 0; i < 500 && !ok(); i++) await new Promise((r) => setTimeout(r, 2)); expect(ok()).toBe(true); };
afterEach(() => (vi.restoreAllMocks(), vi.unstubAllGlobals()));

describe('pieces cut anew, for the picture on screen', () => {
  it('a small one is in the next picture; a large one when it is on the graphics card, and a picture is asked for then', async () => {
    const { e, latest, log, frame } = rig();
    latest.set('l', built('a', 1000));
    expect(frame()).toBeUndefined(); // (a new layer: it comes when it is there)
    await wait(() => vi.mocked(e.requestRender).mock.calls.length === 1);
    expect(frame()).toBe('a');
    vi.mocked(e.requestRender).mockClear();
    latest.set('l', built('b', 100));
    expect(frame()).toBe('b');
    latest.set('l', built('c', 1000));
    expect(frame()).toBe('b');
    expect([...e.readied]).toEqual(['cp']); // (its textures are kept meanwhile)
    expect(e.swaps).toBe(1);
    expect(frame()).toBe('b');
    await wait(() => vi.mocked(e.requestRender).mock.calls.length === 1);
    expect(log.filter((l) => l === 'c 0')).toHaveLength(1);
    expect(frame()).toBe('c');
    expect([e.swaps, e.readied.size]).toEqual([0, 0]);
  });

  it('the first picture after the drawing programs were waited for takes all of them: a card that is opened is not shown bare first', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const { e } = rig(), rooms: number[] = [];
    const f = e as unknown as { canvas: unknown; project: Project; warming: boolean; first: boolean; renderInput(): never; frame(): void };
    Object.assign(f, { canvas: { clientWidth: 100, clientHeight: 100, width: 100, height: 100 }, project: p, warming: true });
    f.renderInput = () => { rooms.push(e.swapRoom); throw new Error('far enough'); };
    f.frame();
    expect(rooms).toEqual([]);
    f.warming = false;
    expect(() => f.frame()).toThrow('far enough');
    expect(() => f.frame()).toThrow('far enough');
    expect(rooms).toEqual([Infinity, 100_000]);
  });

  it('several small ones share the room of a frame', () => {
    const { e, latest } = rig();
    for (const id of ['x', 'y']) (latest.set(id, built(`${id}1`, 50)), e.forScreen(id, p));
    for (const id of ['x', 'y']) latest.set(id, built(`${id}2`, 250));
    e.swapRoom = 100_000;
    expect([e.forScreen('x', p)!.version, e.forScreen('y', p)!.version]).toEqual(['x2', 'y1']);
  });

  it('one that is overtaken on its way is given up; back at the one that is seen, nothing is on its way', async () => {
    const { e, latest, log, frame } = rig();
    const a = built('a', 100);
    latest.set('l', a);
    frame();
    latest.set('l', built('b', 1000));
    frame();
    latest.set('l', built('c', 1000));
    expect(frame()).toBe('a');
    expect(log).not.toContain('b there');
    expect([...e.readied]).toEqual(['cp']);
    latest.set('l', a);
    expect(frame()).toBe('a');
    expect([e.swaps, e.readied.size]).toEqual([0, 0]);
    await new Promise((r) => setTimeout(r, 30));
    expect(log.filter((l) => / there/.test(l))).toEqual([]);
    expect(e.requestRender).not.toHaveBeenCalled();
  });

  it('a layer that is deleted, a renderer that goes and another way of drawing leave nothing behind', () => {
    const { e, latest, frame } = rig();
    latest.set('l', built('a', 100));
    frame();
    latest.set('l', built('b', 1000));
    frame();
    e.dropSwap('l');
    expect([e.onChip.size, e.readied.size]).toEqual([0, 0]);
    frame();
    latest.set('l', built('c', 1000));
    frame();
    e.mode = 'paper3d';
    expect(frame()).toBe('c');
    expect([e.onChip.size, e.readied.size]).toEqual([0, 0]);
    latest.delete('l');
    expect(frame()).toBeUndefined();
  });
});
