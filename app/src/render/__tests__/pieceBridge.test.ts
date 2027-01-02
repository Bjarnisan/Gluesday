/** The bridge hands a sheet to the right program with exactly the values the whole one would have had, and never waits. */
import { describe, expect, it, vi } from 'vitest';
import type { GLKit } from '../glkit';
import { Program } from '../glkit';
import { PieceBridge, type Source } from '../pieceBridge';
import { RENDER_PROGRAMS } from '../Renderer';
import { smallPieces } from '../shaders/pieceSmall';

const WHOLE = RENDER_PROGRAMS.find(([n]) => n === 'render-piece') as Source;

/** A kit whose programs are lists of values. `there`: the programs already compiled. */
function fake() {
  const there = new Set<string>(), asked: string[] = [], state = new Map<string, Map<string, unknown>>();
  let using = '';
  const waiting = new Map<string, () => void>();
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (_, k: string) => {
      if (k === 'TEXTURE0') return 0;
      if (k === k.toUpperCase()) return k;
      if (k === 'useProgram') return (p: { of: string }) => (using = p.of);
      if (k === 'getUniformLocation') return (p: { of: string }, n: string) => `${p.of}|${n}`;
      if (k.startsWith('uniform')) return (l: string, ...v: unknown[]) => {
        const [of, n] = l.split('|');
        expect(of, 'the program in use').toBe(using);
        if (!state.has(of)) state.set(of, new Map());
        const flat = (k.startsWith('uniformMatrix') ? v.slice(1) : v).flatMap((x) => (typeof x === 'number' ? [x] : Array.from(x as ArrayLike<number>)));
        state.get(of)!.set(n, flat);
      };
      return () => {};
    },
  }) as unknown as WebGL2RenderingContext;
  const made = new Map<string, Program>();
  const program = (n: string, vs: string, fs: string): Program => {
    if (!there.has(n)) throw new Error(`the page would wait for ${n}`);
    if (!made.has(n)) made.set(n, new Program(gl, n, vs, fs, { of: n } as unknown as WebGLProgram));
    return made.get(n)!;
  };
  const kit = {
    gl, program,
    isReady: (n: string) => there.has(n),
    programAsync: (n: string, vs: string, fs: string) => {
      if (there.has(n)) return Promise.resolve(program(n, vs, fs));
      asked.push(n);
      return new Promise<Program>((r) => waiting.set(n, () => { there.add(n); r(program(n, vs, fs)); }));
    },
  } as unknown as GLKit;
  return { kit, there, asked, state, now: () => using, finish: async (n: string) => { waiting.get(n)!(); await Promise.resolve(); await Promise.resolve(); } };
}

const card = (p: Program) => p.use().tex('u_noise', null).tex('u_paperTex', null).f('u_card', 1).f('u_tool', 8).f('u_clip', 100, 200, 0, 8).mat3('u_view', [1, 0, 0, 0, 1, 0, 0, 0, 1]).f('u_opacity', 1);
const piece = (p: Program, tool = 0) => p.use().tex('u_noise', null).f('u_card', 0).f('u_tool', tool).f('u_clip', 100, 200, 1, 8).f('u_hasGlue', 1);

describe('the bridge', () => {
  it('draws the bare card with its small program, and pieces with theirs', async () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE);
    t.there.add('render-piece-card').add('render-piece-plain-0');
    card(b);
    expect(b.settle()).toBeNull();
    expect(t.now()).toBe('render-piece-card');
    piece(b);
    expect(b.settle()).toBeNull();
    expect(t.now()).toBe('render-piece-plain-0');
    expect(t.asked).toEqual([]);
  });

  it('gives every program what the whole one would know by then, also from the draws before', () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE), all = fake(), p = (all.there.add('render-piece'), all.kit.program(...WHOLE));
    t.there.add('render-piece-card').add('render-piece-plain-0');
    for (const q of [b, p]) { card(q).f('u_seedOff', 7, 9); if (q === b) b.settle(); }
    for (const q of [b, p]) { piece(q); if (q === b) b.settle(); } // (u_seedOff, u_opacity and u_view are left from the card)
    const want = all.state.get('render-piece')!, got = t.state.get('render-piece-plain-0')!;
    expect(Object.fromEntries(got)).toEqual(Object.fromEntries(want));
    expect(got.get('u_seedOff')).toEqual([7, 9]);
    // the card's program knows the part that is fixed under its other name
    expect(t.state.get('render-piece-card')!.get('u_clip_')).toEqual([100, 200, 0, 8]);
  });

  it('never waits: a sheet whose program is not there yet is not drawn, and says what to wait for', async () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE);
    piece(b, 1); // (a tool picked later)
    const wait = b.settle();
    expect(wait).toBeInstanceOf(Promise);
    expect(t.asked).toEqual(['render-piece-extras-1']); // (the one that will do for every piece cut with it)
    await t.finish('render-piece-extras-1');
    await wait;
    piece(b, 1);
    expect(b.settle()).toBeNull();
    expect(t.now()).toBe('render-piece-extras-1');
  });

  it('draws a plain piece with the larger stand-in when only that is there (a restored card lost its pieces for 6 s)', () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE);
    t.there.add('render-piece-extras-0');
    piece(b);
    expect(b.settle()).toBeNull();
    expect(t.now()).toBe('render-piece-extras-0');
    expect(t.asked).toEqual([]);
  });

  it('waits for the one that is on its way, and does not ask for another beside it', () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE);
    void b.ask(smallPieces(0).find((s) => s.name === 'render-piece-plain-0')!);
    piece(b);
    expect(b.settle()).toBeInstanceOf(Promise);
    expect(new Set(t.asked)).toEqual(new Set(['render-piece-plain-0']));
  });

  it('waits for the whole program when no small one will do', () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE);
    piece(b).f('u_clear', 1); // clear film
    expect(b.settle()).toBeInstanceOf(Promise);
    expect(t.asked).toEqual(['render-piece']);
  });

  it('takes the whole one as soon as it is there, with everything set before', () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE);
    t.there.add('render-piece-card').add('render-piece');
    expect(b.over).toBe(true);
    card(b).f('u_seedOff', 1, 2);
    expect(b.settle()).toBeNull();
    expect(t.now()).toBe('render-piece');
    expect(t.state.get('render-piece')!.get('u_clip')).toEqual([100, 200, 0, 8]);
    expect(t.state.get('render-piece')!.get('u_seedOff')).toEqual([1, 2]);
  });

  it('goes on with the whole one when a small one does not compile', async () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE), say = vi.spyOn(console, 'error').mockImplementation(() => {});
    (t.kit as { programAsync: unknown }).programAsync = (n: string) => (t.asked.push(n), n === 'render-piece' ? new Promise(() => {}) : Promise.reject(new Error('no')));
    await b.ask(smallPieces(8)[0]);
    await b.ask(smallPieces(8)[1]);
    await b.ask(smallPieces(8)[2]);
    await b.ask(smallPieces(8)[3]);
    await b.ask(smallPieces(8)[4]); // (the five that a blank sheet can be drawn by)
    card(b);
    expect(b.settle()).toBeInstanceOf(Promise);
    expect(t.asked).toEqual(['render-piece-blank', 'render-piece-card', 'render-piece-wrinkled', 'render-piece-card-8', 'render-piece-wrinkled-8', 'render-piece']);
    expect(say).toHaveBeenCalledTimes(5);
    say.mockRestore();
  });

  it('keeps its own copy of a list that is changed afterwards', () => {
    const t = fake(), b = new PieceBridge(t.kit, WHOLE), m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    t.there.add('render-piece-card');
    card(b).mat3('u_view', m);
    m[0] = 5;
    b.settle();
    expect((t.state.get('render-piece-card')!.get('u_view') as number[])[0]).toBe(1);
  });
});
