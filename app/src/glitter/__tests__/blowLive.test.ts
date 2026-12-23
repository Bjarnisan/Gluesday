/**
 * The blow as the program runs and shows it (GLU-157): the show is the run itself, it never changes the result, and it
 * can be cut short.
 */
import { describe, expect, it } from 'vitest';
import { startBlowLive, type LiveFrame, type LiveJob } from '../blowLive';
import { COUNT_MASK, COUNT_SHIFT, decodeDeposit, depositCounts, SLOT_HELD } from '../deposit/format';
import { liveDepositOf } from '../deposit/live';
import { BlowShow, type ShowHost } from '../fx/blowShow';
import { LiveRun } from '../sim2/liveRun';
import { depositForJob, runPour, type SimScene } from '../simPort';

const scene: SimScene = {
  widthMm: 60,
  heightMm: 50,
  glue: [{ order: 1, grab: 0.95, strokes: [{ points: [[10, 38], [50, 38]], widthMm: 3 }] }],
  pieces: [
    { order: 0, rings: [[[14, 10], [30, 10], [30, 24], [14, 24]]], stepMm: 0.3, paperId: 'printer', tape: false },
    { order: 2, rings: [[[36, 8], [50, 8], [50, 20], [36, 20]]], stepMm: 0.2, paperId: 'foil', tape: false },
  ],
} as unknown as SimScene;

async function poured(): Promise<Uint8Array> {
  const a = await runPour({ scene, deposit: null, inks: [], action: { k: 'pour', seed: 5, ink: 'gold', size: 'fine', amount: 2, streamMm: 20, path: [[6, 14], [54, 14]], skill: 0.5 } } as never);
  const b = await runPour({ scene, deposit: a.bytes, inks: a.inks, action: { k: 'pour', seed: 6, ink: 'gold', size: 'fine', amount: 2, streamMm: 20, path: [[6, 36], [54, 36]], skill: 0.5 } } as never);
  return b.bytes;
}

const jobOf = (deposit: Uint8Array, over: Partial<LiveJob> = {}): LiveJob => ({ scene, layers: [{ deposit, seed: 77 }], strength: 'normal', dirDeg: 0, skill: 0.5, ...over });

/** A host with a clock and frames that the test turns by hand. */
function fakeHost(): ShowHost & { t: number; turn(ms: number): boolean } {
  let next: (() => void) | null = null;
  const h = {
    t: 0,
    canvas: () => null,
    source: () => null,
    view: () => ({ zoom: 1, panX: 0, panY: 0, dpr: 1 }),
    tilted: () => false,
    now: () => h.t,
    raf: (fn: () => void) => {
      next = fn;
      return 1;
    },
    cancel: () => {
      next = null;
    },
    turn(ms: number): boolean {
      const fn = next;
      if (!fn) return false;
      next = null;
      h.t += ms;
      fn();
      return true;
    },
  };
  return h;
}

describe('the blow, shown as it is worked out', () => {
  it('gives the same bytes watched, unwatched, in one go or frame by frame', async () => {
    const bytes = await poured();
    const frames: LiveFrame[] = [];
    const watched = await startBlowLive(jobOf(bytes), { onFrame: (f) => frames.push(f) }, { inline: true }).result;
    const unwatched = await startBlowLive(jobOf(bytes), {}, { quiet: true, inline: true }).result;
    const cut = startBlowLive(jobOf(bytes), {}, { inline: true });
    cut.quiet();
    const afterCut = await cut.result;
    expect(frames.length).toBeGreaterThan(30);
    expect(Array.from(unwatched[0].bytes)).toEqual(Array.from(watched[0].bytes));
    expect(Array.from(afterCut[0].bytes)).toEqual(Array.from(watched[0].bytes));
    expect(unwatched[0].stats).toEqual(watched[0].stats);
    // and it is a blow: loose glitter left the card, the glitter on the glue is still there
    const before = depositCounts(decodeDeposit(bytes));
    const after = depositCounts(decodeDeposit(watched[0].bytes));
    expect(after.loose + after.caught).toBeLessThan((before.loose + before.caught) * 0.6);
    expect(after.held).toBeGreaterThanOrEqual(before.held);
    const other = await startBlowLive(jobOf(bytes, { layers: [{ deposit: bytes, seed: 78 }] }), {}, { quiet: true, inline: true }).result;
    expect(Array.from(other[0].bytes)).not.toEqual(Array.from(watched[0].bytes));
  }, 120000);

  it('the frames are the run: their changes, written into a copy of the deposit, end at the result', async () => {
    const bytes = await poured();
    const copy = depositForJob(bytes, scene);
    const run = new LiveRun(jobOf(bytes));
    let flying = 0;
    let gone = 0;
    let last = 0;
    for (let f = run.next(); f; f = run.next()) {
      expect(f.t).toBeGreaterThan(last);
      last = f.t;
      flying = Math.max(flying, f.n);
      gone += f.gone.length / 6;
      expect(f.flakes.length).toBe(f.n * 5);
      for (let i = 0; i < f.slots[0].length; i++) copy.lattices[f.slots[0][i] >>> 24].data[f.slots[0][i] & 0xffffff] = f.vals[0][i];
    }
    expect(flying).toBeGreaterThan(20);
    expect(gone).toBeGreaterThan(20);
    const end = decodeDeposit(run.outcomes()[0].bytes);
    // (the result also marks the flakes caught at edges: one loose flake of such a slot is written as its caught bit)
    let held = 0;
    for (let li = 0; li < end.lattices.length; li++) {
      const a = copy.lattices[li].data;
      const b = end.lattices[li].data;
      for (let k = 0; k < a.length; k++) {
        const looseA = (a[k] & COUNT_MASK) >> COUNT_SHIFT;
        const looseB = ((b[k] & COUNT_MASK) >> COUNT_SHIFT) + ((b[k] >> 1) & 1);
        if (looseA !== looseB || (a[k] & SLOT_HELD) !== (b[k] & SLOT_HELD)) throw new Error(`slot ${k} of lattice ${li}: shown ${a[k]}, result ${b[k]}`);
        held += a[k] & SLOT_HELD;
      }
    }
    expect(held).toBeGreaterThan(100);
  }, 120000);

  it('plays by itself, shows the working copy while it plays, and is gone at once when stopped', async () => {
    const bytes = await poured();
    const frames: LiveFrame[] = [];
    await startBlowLive(jobOf(bytes), { onFrame: (f) => frames.push(f) }, { inline: true }).result;
    const host = fakeHost();
    const working = depositForJob(bytes, scene);
    const show = new BlowShow([{ id: 'g1', deposit: working }], 300, host);
    let ended = 0;
    show.onEnd(() => ended++);
    expect(liveDepositOf('g1')?.deposit).toBe(working);
    const v0 = liveDepositOf('g1')!.version;
    for (const f of frames.slice(0, 40)) show.push(f);
    for (let i = 0; i < 20; i++) host.turn(16);
    expect(show.playing).toBe(true);
    expect(liveDepositOf('g1')!.version).toBeGreaterThan(v0);
    expect(depositCounts(working).loose).toBeLessThan(depositCounts(decodeDeposit(bytes)).loose);
    // the clock never runs ahead of what has been worked out: with no new frames it waits
    for (let i = 0; i < 200; i++) host.turn(16);
    expect(show.playing).toBe(true);
    show.stop();
    expect(show.playing).toBe(false);
    expect(liveDepositOf('g1')).toBeUndefined();
    expect(ended).toBe(1);
    expect(host.turn(16)).toBe(false);
  }, 120000);

  it('plays to the end and then lets go by itself, once the card has the result', async () => {
    const bytes = await poured();
    const frames: LiveFrame[] = [];
    await startBlowLive(jobOf(bytes), { onFrame: (f) => frames.push(f) }, { inline: true }).result;
    const host = fakeHost();
    const show = new BlowShow([{ id: 'g2', deposit: depositForJob(bytes, scene) }], 300, host);
    for (const f of frames) show.push(f);
    let turns = 0;
    while (show.buffer().aheadMs > 0 && turns < 1000 && host.turn(16)) turns++;
    for (let i = 0; i < 5; i++) host.turn(16);
    // all played, but the card does not have the result yet: the working copy stays up
    expect(show.playing).toBe(true);
    expect(liveDepositOf('g2')).toBeDefined();
    show.release();
    while (show.playing && turns < 2000 && host.turn(16)) turns++;
    expect(show.playing).toBe(false);
    expect(liveDepositOf('g2')).toBeUndefined();
    // about as long as the blow itself (a breath of 1 to 2.5 s and what still flies after it)
    expect(turns * 16).toBeGreaterThan(900);
    expect(turns * 16).toBeLessThan(6000);
  }, 120000);
});
