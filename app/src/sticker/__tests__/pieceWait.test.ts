// A sheet that needs the full piece program never makes the app wait for its compile (Renderer.pieceFor, deferFullPiece).
import { describe, expect, it, vi } from 'vitest';
import { lacksOf } from '../../render/onItsWay';
import { Renderer } from '../../render/Renderer';

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function rig(defer: boolean) {
  let ready = false;
  let done!: () => void;
  const full = { full: true };
  const kit = {
    isReady: () => ready,
    program: vi.fn(() => full),
    programAsync: vi.fn(() => new Promise<void>((res) => (done = () => ((ready = true), res())))),
    gl: { isContextLost: () => false },
  };
  const r = Object.assign(Object.create(Renderer.prototype), { kit, deferFullPiece: defer, missedFullPiece: false, lacks: new Map(), awaited: new Set(), fullPieceWait: null, fullPieceFailed: false, invalidate: vi.fn() }) as Any;
  const lean = { lean: true };
  const film = () => r.pieceFor({ id: 'construction' }, 'none', false, lean, true);
  return { r, kit, lean, full, film, finish: () => done() };
}

describe('pieceFor while the full program compiles', () => {
  it('draws with the lean program, starts one background compile, and asks for a redraw when it is done', async () => {
    const { r, kit, lean, full, film, finish } = rig(true);
    expect(film()).toBe(lean);
    expect(film()).toBe(lean);
    expect(kit.program).not.toHaveBeenCalled();
    expect(kit.programAsync).toHaveBeenCalledTimes(1);
    expect(r.missedFullPiece).toBe(true);
    expect(lacksOf(r)).toEqual(["the shader 'render-piece-full'"]);
    const wait = r.pieceWait();
    expect(wait).not.toBeNull();
    // (the exact picture at rest waits for it, and no longer than that)
    expect(r.awaits()).toBe(true);
    finish();
    await wait;
    await Promise.resolve();
    expect(r.awaits()).toBe(false);
    expect(r.invalidate).toHaveBeenCalledTimes(1);
    expect(r.pieceWait()).toBeNull();
    expect(film()).toBe(full);
  });

  it('compiles on the spot where nothing may be left out (tests and the harness)', () => {
    const { full, film, kit } = rig(false);
    expect(film()).toBe(full);
    expect(kit.programAsync).not.toHaveBeenCalled();
  });
});
