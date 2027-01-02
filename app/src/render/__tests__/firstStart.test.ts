// A first start: the card is shown when what IT is drawn with is there, not when every drawing program is (Renderer.warmFor, GluePass.stillFor).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGluePass, glueProgramList } from '../../glue/gluePass';
import { glueNeeds } from '../../glue/needs';
import { createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import type { Layer, Project } from '../../model/types';
import type { GLKit } from '../glkit';
import { BARE, RENDER_PROGRAMS, Renderer } from '../Renderer';
import { bareCard, edgedSheet, KNIFE_PIECE, ownSheet, sheetNeeds } from '../standIns';
import { RARE_PROGRAMS, rareFor } from '../rarePrograms';
import { BESIDE, CARD_KNOWN_MS } from '../programSteps';

/** A kit that makes a program when it is told to. */
function fakeKit(software: 'per draw' | 'at once' | null = null) {
  const asked: string[] = [], end = new Map<string, () => void>(), there = new Set<string>();
  const base = { isContextLost: () => false };
  const gl = new Proxy(base, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : k === k.toUpperCase() ? 1 : () => null) });
  const kit = {
    gl,
    colorBufferFloat: false,
    software,
    hand: () => 0,
    asked,
    programAsync: (n: string) => (asked.push(n), new Promise<void>((res) => end.set(n, () => (there.add(n), res())))),
    isReady: () => false, // (nothing is primed: there is no graphics chip here)
    program: vi.fn(),
    texture: () => ({}),
    target: () => ({ bind() {}, bindDrawBuffers() {}, dispose() {}, textures: [{}] }),
    gpuIdle: () => Promise.resolve(),
    sent() {},
  };
  const finish = async (which: (n: string) => boolean): Promise<void> => {
    for (const [n, f] of end) if (which(n)) f();
    for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
  };
  return { kit: kit as unknown as GLKit, asked, finish };
}
/** `app`: as in the program, with stand-ins for the whole piece program. */
function rig(app = false, software: 'per draw' | 'at once' | null = null) {
  const k = fakeKit(software), glue = createGluePass(k.kit);
  const r = Object.assign(Object.create(Renderer.prototype), { kit: k.kit, glue, deferFullPiece: app, steps: null, wholeWait: null, sheetWait: null, cutWait: null, ownWaits: new Map(), rareWaits: new Map(), askOwn: null, bridge: null, onScreen: false, leftOut: false, cache: { dummyTex: () => null }, warming: null, warmDone: false, firstDone: false, firstWarm: null, bareDone: false, bareWarm: null, tableWait: null, laterCame: null, glitterThere: false, warmTimes: {}, invalidate: vi.fn(), prime: vi.fn(), paper() {}, paper2() {}, wear() {}, crumple() {}, optical: () => ({ grainTexture() {} }), prefetchFullPiece() {} }) as Renderer;
  return { ...k, glue, r };
}
const LATER = /^(render-table|render-piece|glue-tape-\d|glue-surface-[56])$/;
const card = (...layers: Layer[]): Project => ({ ...createProject(), layers });
const shown = (r: Renderer, project: Project): { yet: boolean } => {
  const s = { yet: false };
  void r.warmFor(() => ({ project, beside: [] })).then(() => (s.yet = true));
  return s;
};

describe('the programs of a later start', () => {
  const five = (n: string): boolean => /^glue-surface-\d$/.test(n) && !LATER.test(n);
  it('are handed over in the same order as ever, and a card waits for the glue that is on it, not for five kinds', async () => {
    const { r, asked, finish } = rig(true), old = rig(), base = card(), star = createShapeLayer(base, 'star');
    const with_ = (type: 'none' | 'glue-stick'): Project => card({ ...star, look: { ...star.look, glue: { ...star.look.glue, type } } });
    const without = shown(r, with_('none')), glued = shown(r, with_('glue-stick')), own = [...glueNeeds(with_('glue-stick')).glues];
    void old.r.warmUp();
    expect(asked.filter(five)).toEqual(old.asked.filter(five));
    expect(asked.filter(five)).toHaveLength(5);
    expect(asked.indexOf(asked.filter(five)[4])).toBeLessThan(asked.indexOf('render-piece'));
    await finish((n) => !five(n));
    expect([without.yet, glued.yet]).toEqual([true, false]);
    expect(own).toEqual(['glue-stick']);
    await finish((n) => n === 'glue-surface-1');
    expect(glued.yet).toBe(true);
  });

  it('first it is asked whether what every card needs is there; in software the order is another', () => {
    const first = (software: 'at once' | null): ((n: string) => boolean) | undefined => {
      const { r, kit } = rig(true, software);
      void r.warmUp();
      return (kit as { first?: (n: string) => boolean }).first;
    };
    expect(['render-capture', 'render-piece'].map(first(null)!)).toEqual([true, false]);
    expect(first('at once')).toBeUndefined();
  });
});

describe('the programs of a first start', () => {
  it('are all asked for in one go (or the browser would not keep them), those of every card first', () => {
    const { r, asked } = rig();
    void r.warmUp();
    expect([...asked].sort()).toEqual([...RENDER_PROGRAMS.map(([n]) => n), ...glueProgramList().map(([n]) => n)].sort());
    const from = asked.findIndex((n) => LATER.test(n));
    expect(asked.slice(from).every((n) => LATER.test(n))).toBe(true);
    expect(asked.slice(from)).toHaveLength(10);
  });

  it('an empty card waits for none of the large ones; files and the other modes wait for all', async () => {
    const { r, finish } = rig(), p = card(), s = shown(r, p);
    let all = false;
    void r.warmUp().then(() => (all = true));
    await finish((n) => !LATER.test(n));
    expect([s.yet, r.ready]).toEqual([false, false]);
    await finish((n) => n === 'render-piece');
    expect([s.yet, r.ready, all]).toEqual([true, true, false]);
    await finish(() => true);
    expect(all).toBe(true);
    expect(r.stillFor(p)).toEqual([]);
  });

  it('a card with tape waits for its own tape, and for no other', async () => {
    const base = card(), tape = { ...createTapeLayer(base, 100, 100), tape: 'washi' as const }, p = card(tape), { r, finish } = rig(), s = shown(r, p);
    await finish((n) => !LATER.test(n) || n === 'render-piece');
    expect(s.yet).toBe(false);
    await finish((n) => n === 'glue-tape-1');
    expect(s.yet).toBe(false);
    await finish((n) => n === 'glue-tape-2');
    expect(s.yet).toBe(true);
    expect(r.coming()).toEqual(['tape', 'glue']);
    await finish(() => true);
    expect(r.coming()).toEqual([]);
  });

  it('a card on a table waits for the table: without it there is no picture', async () => {
    const base = card(), on = (showSurface: boolean): Project => ({ ...base, finish: { ...base.finish, showSurface } }), { r, finish } = rig(), s = shown(r, on(true));
    await finish((n) => !LATER.test(n) || n === 'render-piece');
    expect(r.sheetFor(on(false))).toBeNull();
    expect(r.sheetFor(on(true))).not.toBeNull();
    expect(s.yet).toBe(false);
    await finish((n) => n === 'render-table');
    expect(r.sheetFor(on(true))).toBeNull();
    expect(s.yet).toBe(true);
  });
});

describe('with a graphics card, in a browser that has not made these programs yet', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  afterEach(() => void vi.unstubAllGlobals());
  const waits = /^(render-table|glue-tape-\d|glue-surface-\d)$/;
  /** A flat sheet of coloured paper with a star on it, glued with white glue. */
  const flat = (): Project => {
    const base = card(), star = createShapeLayer(base, 'star', '#c03028');
    return { ...base, background: { ...base.background, paper: { ...base.background.paper, type: 'construction' } }, layers: [{ ...star, look: { ...star.look, glue: { ...star.look.glue, type: 'pva' } } }] };
  };

  it('a card stands behind nothing that it is not drawn with: its sheet, its glue and its piece are handed over, the rest once it is seen', async () => {
    const { r, asked, finish } = rig(true), p = flat(), s = shown(r, p), glue = [...glueNeeds(p).glues];
    expect(glue).toEqual(['pva']);
    expect(asked).toEqual(expect.arrayContaining(['render-piece-card', 'render-piece-extras-0']));
    // (the whole piece program takes one of about three places at the driver for 11 s)
    expect(asked).not.toContain('render-piece');
    expect(asked.filter((n) => waits.test(n))).toHaveLength(1);
    await finish(() => true);
    expect(s.yet).toBe(true);
    await new Promise((res) => setTimeout(res, BESIDE.quietMs + 400));
    expect(asked.filter((n) => waits.test(n)).sort()).toEqual([...glueProgramList().map(([n]) => n), 'render-table'].filter((n) => waits.test(n)).sort());
    expect(asked.indexOf('render-piece')).toBeLessThan(asked.indexOf('render-table'));
    expect(store.size).toBe(0); // (not all are made yet)
    await finish(() => true);
    expect(store.size).toBe(1);
  });

  const cutWith = (tool: 'scissors' | 'knife' | 'pinking'): Project => { const p = flat(), [l] = p.layers as Extract<Layer, { kind: 'shape' }>[]; return { ...p, layers: [{ ...l, look: { ...l.look, cut: { ...l.look!.cut, tool } } } as Layer] }; };
  it('a card cut with a craft knife does not stand behind the scissors: they come when it is seen; one that needs the whole program has it at once', async () => {
    const { r, asked, finish } = rig(true);
    shown(r, cutWith('knife'));
    await new Promise((res) => setTimeout(res, CARD_KNOWN_MS + 100));
    expect(asked).toContain(KNIFE_PIECE.name);
    expect(asked).not.toContain('render-piece-extras-0');
    await finish(() => true);
    await new Promise((res) => setTimeout(res, BESIDE.quietMs + 400));
    expect(asked).toEqual(expect.arrayContaining(['render-piece-extras-0', 'render-piece']));
    const whole = rig(true);
    shown(whole.r, cutWith('pinking'));
    expect(whole.asked).toContain('render-piece');
    // (on a table it has the table at once, and the stand-in for a sheet whose edge is seen)
    const table = rig(true), p = flat();
    shown(table.r, { ...p, finish: { ...p.finish, showSurface: true } });
    expect(table.asked).toEqual(expect.arrayContaining([edgedSheet('clean').name, 'render-table']));
    expect(table.asked).not.toContain('render-piece');
  });
  it('the small ones that only some cards need are never made at a draw: a card waits for its own, the rest come before the large ones', async () => {
    const { r, asked, finish } = rig(true), base = flat(), word = { ...createTextLayer(base, 'hi'), written: { v: 1, tool: 'felt' } } as Layer, s = shown(r, { ...base, layers: [...base.layers, word] });
    const small = RARE_PROGRAMS.map(([n]) => n);
    expect(asked.filter((n) => small.includes(n))).toEqual(['render-ink']);
    await finish((n) => n !== 'render-ink');
    expect(s.yet).toBe(false);
    await finish((n) => n === 'render-ink');
    expect(s.yet).toBe(true);
    await new Promise((res) => setTimeout(res, BESIDE.quietMs + 400));
    expect(asked.filter((n) => small.includes(n)).sort()).toEqual([...small].sort());
    expect(Math.max(...small.map((n) => asked.indexOf(n)))).toBeLessThan(asked.indexOf('render-piece'));
  });
  it('which those are: each thing that can be on a card, and nothing for a plain one', () => {
    const base = card(), tape = (kind: 'clear' | 'masking', more = {}) => ({ ...createTapeLayer(base, 100, 100), tape: kind, ...more }) as Layer, some = {} as never;
    expect(rareFor(flat())).toEqual([]);
    expect(rareFor({ ...base, peels: [some] })).toEqual(['render-peel']);
    expect(rareFor({ ...base, burn: some })).toEqual(['render-burn-card']);
    expect(rareFor({ ...base, pokes: some })).toEqual(['render-hole-card']);
    expect(rareFor({ ...base, spill: some })).toEqual(['render-spill-card']);
    expect(rareFor({ ...base, crease: some })).toEqual(['render-crease', 'crease-edge-sheet', 'crease-edge-scene']);
    expect(rareFor(card(tape('clear')))).toEqual(['glue-tape-off']);
    expect(rareFor(card(tape('masking', { pokes: some })))).toEqual(['hole-tape']);
    expect(rareFor({ ...card(tape('masking')), burn: some })).toEqual(['render-burn-card', 'render-corner-keep-own', 'render-own-keep-h']);
    expect(rareFor(base, [{ kind: 'craft' } as Layer])).toEqual(['craft-shadow', 'craft-lit', 'craft-height']);
    expect(new Set(RARE_PROGRAMS.map(([n]) => n)).size).toBe(RARE_PROGRAMS.length);
  });
  it('on an empty card the scissors are begun soon, and at once when a card that needs them is opened', async () => {
    const a = rig(true), b = rig(true);
    shown(a.r, card());
    shown(b.r, card());
    for (const { asked } of [a, b]) expect(asked).not.toContain('render-piece-extras-0');
    b.r.wantFor(flat());
    expect(b.asked).toContain('render-piece-extras-0');
    await new Promise((res) => setTimeout(res, CARD_KNOWN_MS + 100));
    expect(a.asked).toContain('render-piece-extras-0');
  });
  it('while it is asked whether to restore a card, its programs are made already; at a later start there is nothing to do early', async () => {
    const { r, asked, finish } = rig(true);
    shown(r, card());
    r.expect(cutWith('knife'));
    expect(asked).toEqual(expect.arrayContaining([KNIFE_PIECE.name, 'render-piece-card']));
    expect(asked.filter((n) => waits.test(n))).toHaveLength(1); // (its glue)
    expect(r.makesPrograms()).toBe(true);
    void r.hurry();
    await finish(() => true);
    await finish(() => true);
    const later = rig(true);
    shown(later.r, card());
    expect(later.r.makesPrograms()).toBe(false);
    later.r.expect(cutWith('knife'));
    expect(later.asked).not.toContain(KNIFE_PIECE.name);
    expect(later.asked).toEqual(expect.arrayContaining(['render-piece', 'render-piece-extras-0']));
  });

  it('a file waits for none of them in line', () => {
    const { r, asked } = rig(true);
    shown(r, flat());
    void r.hurry();
    expect([...asked].filter((n) => !/^render-piece-/.test(n)).sort()).toEqual([...RENDER_PROGRAMS.map(([n]) => n), ...glueProgramList().map(([n]) => n), ...RARE_PROGRAMS.map(([n]) => n)].sort());
  });

  it('from the next start on all are handed over in one go, as ever; again in order when a program has changed', async () => {
    const first = rig(true);
    shown(first.r, flat());
    void first.r.hurry();
    await first.finish(() => true);
    await first.finish(() => true);
    const [key, note] = [...store][0], second = rig(true);
    shown(second.r, flat());
    expect(second.asked.filter((n) => waits.test(n)).length).toBeGreaterThan(12);
    store.set(key, `${note}x`);
    const third = rig(true);
    shown(third.r, flat());
    expect(third.asked.filter((n) => waits.test(n))).toHaveLength(1);
  });
});

describe('drawing in software', () => {
  const inTurn = /^(render-table|glue-tape-\d|glue-surface-\d)$/;
  it('hands over what every card needs and the piece programs; table, tape and glue wait for their turn', async () => {
    const { r, asked, finish } = rig(true, 'per draw'), p = card(), s = shown(r, p);
    expect(asked.some((n) => inTurn.test(n))).toBe(false);
    expect(asked).toEqual(expect.arrayContaining(['render-piece-blank', 'render-piece-extras-0', 'render-piece', 'render-desk', 'glue-copy']));
    await finish(() => true);
    expect(s.yet).toBe(true);
    // (one would be made twice there: Renderer.prime)
    expect((r as unknown as { prime: ReturnType<typeof vi.fn> }).prime).not.toHaveBeenCalled();
    expect(asked.some((n) => inTurn.test(n))).toBe(false);
  });

  it('a card with tape begins with its own tape at once, beside the rest', () => {
    const base = card(), tape = { ...createTapeLayer(base, 100, 100), tape: 'washi' as const }, { r, asked } = rig(true, 'per draw');
    shown(r, card(tape));
    expect(asked.filter((n) => inTurn.test(n))).toEqual(['glue-tape-2']);
  });

  it('a card opened later, a tool taken in hand and a file do not wait for a turn', async () => {
    const { r, asked, finish } = rig(true, 'at once');
    shown(r, card());
    await finish(() => true);
    const base = card(), strip = { ...createTapeLayer(base, 100, 100), tape: 'masking' as const };
    r.wantFor({ ...base, layers: [strip], finish: { ...base.finish, showSurface: true } });
    expect(asked.filter((n) => inTurn.test(n)).sort()).toEqual(['glue-tape-1', 'render-table']);
    r.wantTool('tape');
    expect(asked.filter((n) => n.startsWith('glue-tape-')).length).toBeGreaterThan(3);
    expect(asked.some((n) => n.startsWith('glue-surface-'))).toBe(false);
    const all = r.hurry();
    expect([...asked].filter((n) => !/^render-piece-/.test(n)).sort()).toEqual([...RENDER_PROGRAMS.map(([n]) => n), ...glueProgramList().map(([n]) => n)].sort());
    await finish(() => true);
    await all;
    expect(r.hurry()).toBeNull();
    expect(r.coming()).toEqual([]);
  });

  it('other views and files on their own engine get all of them at once, as with a graphics card', () => {
    const { r, asked } = rig(false, 'per draw');
    void r.warmUp();
    expect(asked.filter((n) => inTurn.test(n)).length).toBeGreaterThan(8);
  });
});

describe('stand-ins for the whole piece program', () => {
  it('are asked for in the program only, before the whole one, and only where files are not drawn', async () => {
    const { r, asked } = rig(true);
    void r.warmUp();
    // (what a card with nothing on it is drawn with comes first, the largest of it, its sheet, before all)
    expect(asked[0]).toBe('render-piece-blank');
    expect(asked.slice(1, 1 + BARE.length).sort()).toEqual([...BARE].sort());
    expect(asked.indexOf('render-piece-blank')).toBeLessThan(asked.indexOf('render-piece-extras-0'));
    expect(asked.indexOf('render-piece-extras-0')).toBeLessThan(asked.indexOf('render-piece'));
    // on screen the bridge; for a file, a photo or a thumbnail (renderToPixels) the whole program, always
    const at = r as unknown as { onScreen: boolean; pieceProgram(): unknown; prog(n: string): unknown; bridge: unknown };
    at.prog = (n) => n;
    expect(at.pieceProgram()).toBe('render-piece');
    at.onScreen = true;
    expect(at.pieceProgram()).toBe(at.bridge);
    expect(r.standsIn()).toBe(true);
  });

  it('show an empty card first, then one with pieces cut with scissors; anything else waits for the whole one', async () => {
    const base = card(), star = createShapeLayer(base, 'star'), cut = (tool: 'scissors' | 'pinking'): Layer => ({ ...star, look: { ...star.look, cut: { ...star.look?.cut, tool } } }) as Layer;
    const { r, finish } = rig(true), empty = shown(r, base), scissors = shown(r, card(cut('scissors'))), pinking = shown(r, card(cut('pinking')));
    const foil = shown(r, { ...base, background: { ...base.background, paper: { ...base.background.paper, type: 'foil' } } } as Project);
    await finish((n) => !LATER.test(n) && !/^render-piece/.test(n));
    expect([empty.yet, scissors.yet, pinking.yet, foil.yet]).toEqual([false, false, false, false]);
    await finish((n) => n === 'render-piece-blank');
    expect([empty.yet, scissors.yet, pinking.yet, foil.yet]).toEqual([true, false, false, false]);
    await finish((n) => n === 'render-piece-extras-0');
    expect([empty.yet, scissors.yet, pinking.yet, foil.yet]).toEqual([true, true, false, false]);
    const redrawn = (r as unknown as { invalidate: ReturnType<typeof vi.fn> }).invalidate, before = redrawn.mock.calls.length;
    await finish((n) => n === 'render-piece');
    expect([pinking.yet, foil.yet]).toEqual([true, true]);
    expect(redrawn.mock.calls.length).toBeGreaterThan(before); // what a stand-in drew is drawn again
  });
});

describe('a card with nothing on it', () => {
  const bareIs = (n: string): boolean => BARE.includes(n) || n === 'render-piece-blank';
  it('is shown when what it is drawn with is there; one with anything on it, a table or an old mark waits for the rest', async () => {
    const base = card(), tape = createTapeLayer(base, 100, 100), at = (S: number) => ({ project: base, beside: [], S });
    const { r, finish } = rig(true), empty = shown(r, base), peeled = shown(r, { ...base, peels: [{} as never] }), taped = shown(r, card(tape)), table = shown(r, { ...base, finish: { ...base.finish, showSurface: true } });
    const near = { yet: false };
    void r.warmFor(() => at(1.2)).then(() => (near.yet = true)); // (close up the card is put on the screen another way)
    await finish(bareIs);
    expect([empty.yet, r.ready]).toEqual([true, true]);
    expect([peeled.yet, taped.yet, table.yet, near.yet]).toEqual([false, false, false, false]);
    // what comes on the card now: the picture before stays until it can be drawn whole
    expect(r.sheetFor(base)).toBeNull();
    expect(r.sheetFor(card(tape))).not.toBeNull();
    expect(r.sheetFor(base, [tape])).not.toBeNull();
    expect(r.sheetFor(base, [], 1.2)).not.toBeNull();
    await finish((n) => !LATER.test(n) || n === 'render-piece');
    expect([peeled.yet, near.yet]).toEqual([true, true]);
    expect(r.sheetFor(card(tape))).toBeNull();
  });
  it('begun before there is a card: it is asked for again, and the card that came meanwhile does not wait for the rest', async () => {
    const { r, finish } = rig(true), s = { yet: false };
    let now: Project | null = null;
    void r.warmFor(() => now && { project: now, beside: [] }).then(() => (s.yet = true));
    now = card();
    await finish(bareIs);
    expect(s.yet).toBe(true);
  });
  it('on an engine without stand-ins (files, checks) nothing of this applies', async () => {
    const { r, finish } = rig(false), s = shown(r, card());
    await finish(bareIs);
    expect([s.yet, r.ready]).toEqual([false, false]);
  });
});

describe('the stand-in for a wrinkled sheet', () => {
  const kindergarten = (): Project => ({ ...createProject({ styleId: 'kindergarten' }), layers: [] }), asks = (a: string[]): number => a.filter((n) => n === 'render-piece-wrinkled').length;
  it('is made only for a card that has such a sheet, once, and shows it before the whole program is there', async () => {
    const flat = rig(true);
    shown(flat.r, card());
    await flat.finish(() => true);
    expect(asks(flat.asked)).toBe(0);

    const { r, asked, finish } = rig(true), p = kindergarten(), s = shown(r, p);
    // (asked for at once, beside the others, not when the first group is there)
    expect(asks(asked)).toBe(1);
    await finish((n) => !LATER.test(n) && n !== 'render-piece-wrinkled');
    expect(s.yet).toBe(false);
    await finish((n) => n === 'render-piece-wrinkled');
    expect(s.yet).toBe(true);
    expect(r.sheetFor(p)).toBeNull();
    expect(asks(asked)).toBe(1);
  });

  it('is asked for when such a card is opened in the first seconds, and no more when the whole program is there', async () => {
    const early = rig(true), late = rig(true);
    void early.r.warmUp();
    early.r.wantFor(kindergarten());
    expect(asks(early.asked)).toBe(1);
    void late.r.warmUp();
    await late.finish((n) => !LATER.test(n) || n === 'render-piece');
    late.r.wantFor(kindergarten());
    expect(asks(late.asked)).toBe(0);
    expect(late.r.sheetFor(kindergarten())).toBeNull();
  });

  it('a flat sheet that is not plain card has one of its own too, made only for it', async () => {
    const base = card(), blue = { ...base, background: { ...base.background, paper: { ...base.background.paper, type: 'construction' as const } } };
    expect([sheetNeeds(blue), sheetNeeds({ ...base, background: { ...base.background, paper: { ...base.background.paper, aging: 0.2 } } }), sheetNeeds({ ...base, background: { ...base.background, imageAssetId: 'a' } })]).toEqual(['flat', 'flat', 'flat']);
    const { r, asked, finish } = rig(true), s = shown(r, blue);
    expect(asked.filter((n) => n === 'render-piece-card')).toHaveLength(1);
    await finish((n) => !LATER.test(n) && n !== 'render-piece-card');
    expect(s.yet).toBe(false);
    await finish((n) => n === 'render-piece-card');
    expect(s.yet).toBe(true);
    const plain = rig(true);
    shown(plain.r, base);
    await plain.finish(() => true);
    expect(plain.asked).not.toContain('render-piece-card');
  });

  it('on a table and under a scanner lid has an edge, and a stand-in of its own for that; for foil, a shape or a burnt edge nothing but the whole program will do', () => {
    const base = kindergarten(), wrinkled = (over: Partial<Project>): string | null => sheetNeeds({ ...base, ...over } as Project);
    expect(wrinkled({})).toBe('wrinkled');
    expect(wrinkled({ foldedAs: undefined })).toBe('wrinkled'); // (a card of an earlier version)
    const table = { finish: { ...base.finish, showSurface: true } };
    expect(wrinkled(table)).toBe('edged wrinkled');
    expect(sheetNeeds({ ...card(), ...table })).toBe('edged');
    expect(wrinkled({ ...table, background: { ...base.background, edge: 'burned' } })).toBeNull();
    // (each edge has its own: how it was cut is a part of the program)
    expect(['rustic', 'scrapbook', 'zine'].map((styleId) => ownSheet(createProject({ styleId }))?.name)).toEqual(['torn', 'deckle', 'torn'].map((e) => edgedSheet(e as 'torn', true).name));
    expect(wrinkled({ ...table, background: { ...base.background, shape: { kind: 'round' } as never } })).toBeNull();
    expect(wrinkled({ ...table, burn: {} as never })).toBeNull();
    expect(bareCard({ ...card(), ...table })).toBe(false);
    expect(wrinkled({ background: { ...base.background, paper: { ...base.background.paper, type: 'foil' } } })).toBeNull();
    expect(sheetNeeds(createProject({ styleId: 'zine' }))).toBe('edged wrinkled');
    expect(sheetNeeds(card())).toBe('blank');
  });
});

describe('the stand-in for pieces cut with a craft knife', () => {
  const base = card(), star = createShapeLayer(base, 'star'), cut = (tool: 'scissors' | 'knife' | 'pinking'): Layer => ({ ...star, id: tool, look: { ...star.look, cut: { ...star.look?.cut, tool } } }) as Layer;
  const NAME = KNIFE_PIECE.name, asks = (a: string[]): number => a.filter((n) => n === NAME).length;
  it('is made only for a card that has such pieces; it is shown when that and all else it needs is there', async () => {
    const { r, asked, finish } = rig(true), both = shown(r, card(cut('scissors'), cut('knife')));
    expect(NAME).toBe('render-piece-extras-1');
    expect(asks(asked)).toBe(1);
    await finish((n) => !LATER.test(n) && n !== NAME && n !== 'render-piece-extras-0');
    expect(both.yet).toBe(false);
    await finish((n) => n === NAME);
    expect(both.yet).toBe(false); // (the piece cut with scissors)
    await finish((n) => n === 'render-piece-extras-0');
    expect(both.yet).toBe(true);
    const plain = rig(true);
    shown(plain.r, card(cut('scissors')));
    await plain.finish(() => true);
    expect(asks(plain.asked)).toBe(0);
  });

  it('none of a card\'s own is made where another piece on it waits for the whole program', async () => {
    const { r, asked, finish } = rig(true), p = { ...createProject({ styleId: 'kindergarten' }), layers: [cut('knife'), cut('pinking')] }, s = shown(r, p);
    await finish((n) => n !== 'render-piece');
    expect(asked.filter((n) => n === NAME || n === 'render-piece-wrinkled')).toEqual([]);
    expect(s.yet).toBe(false);
    await finish((n) => n === 'render-piece');
    expect(s.yet).toBe(true);
  });
});

describe('tape laid before its program is there', () => {
  it('is left out of the picture, which says what it lacks; it is drawn when the program has come', async () => {
    const { glue, finish } = rig();
    void glue.warmUp('later');
    const p = card(), tape = { ...createTapeLayer(p, 100, 100), tape: 'masking' as const }, lack = vi.fn();
    const ctx = { project: p, pxPerMm: 4, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], targetSize: [100, 100], target: { bindDrawBuffers() {} }, lack } as never;
    const rl = { layer: tape, look: {}, layerMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] } as never;
    glue.drawTapeLayer(ctx, tape, rl);
    expect(lack).toHaveBeenCalledTimes(1);
    expect(lack.mock.calls[0][0]).toBe("the shader 'glue-tape-1'");
    expect(lack.mock.calls[0][2]).toEqual([tape.id]);
    await finish((n) => n === 'glue-tape-1');
    await lack.mock.calls[0][1];
    expect(glue.stillFor!(card(tape))).toEqual([]);
  });
});

describe('what tape and glue a card draws with', () => {
  it('counts strips, squeezed glue, and what holds the pieces down', () => {
    const p = card(), shape = createShapeLayer(p, 'star');
    const taped = { ...shape, look: { ...shape.look, glue: { type: 'tape-corners' as const } } }, hot = { ...shape, look: { ...shape.look, glue: { type: 'hot-glue' as const } } };
    expect(glueNeeds(card(taped)).tapes.size).toBe(1);
    expect([...glueNeeds(card(hot)).glues]).toEqual(['hot-glue']);
    expect(glueNeeds(card(), [createTapeLayer(p, 0, 0)]).tapes.size).toBe(1);
  });
});
