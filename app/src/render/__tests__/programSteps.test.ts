/** Drawing in software, the programs that the first picture does not need are made one after another (programSteps.ts, gpu/software.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { softwareByName, softwareDrawing } from '../../gpu/software';
import { LEAVING_MS } from '../pageSight';
import { BESIDE, ProgramSteps, QUIET_MS, REST_MS } from '../programSteps';

/** A queue whose programs are ready when the test says so. */
function rig(free: () => boolean = () => true, atRest?: () => Promise<void>) {
  const begun: string[] = [], end = new Map<string, () => void>(), steps = new ProgramSteps(free, atRest), through: string[] = [];
  for (const n of ['a', 'b', 'c']) void steps.later(n, () => (begun.push(n), new Promise<void>((r) => end.set(n, r)))).then(() => through.push(n));
  return { steps, begun, through, finish: (n: string) => end.get(n)!() };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('programs one after another', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('with a graphics card: none before the first picture, then all together, as what nobody waits for; one that is wanted is pressed on', async () => {
    const steps = new ProgramSteps(() => true, () => Promise.resolve(), BESIDE), begun: string[] = [], pressed: string[] = [];
    for (const n of ['a', 'b', 'c']) void steps.later(n, (ahead) => (begun.push(`${n} ${ahead}`), new Promise<void>(() => {})), () => void pressed.push(n));
    await pass(60_000);
    expect(begun).toEqual([]);
    steps.want((n) => n === 'b');
    expect(begun).toEqual(['b false']);
    steps.begin();
    await pass(BESIDE.quietMs + 300);
    expect(begun).toEqual(['b false', 'a true', 'c true']);
    // (b was wanted from the start; the same one is pressed on once)
    steps.want(() => true);
    steps.want(() => true);
    expect(pressed).toEqual(['a', 'c']);
  });

  it('none before the first picture, nor until it has been quiet for a while; then one at a time with a rest between', async () => {
    const { steps, begun, finish, through } = rig();
    await pass(60_000);
    expect(begun).toEqual([]);
    steps.begin();
    await pass(QUIET_MS - 200);
    expect(begun).toEqual([]);
    await pass(400);
    expect(begun).toEqual(['a']);
    await pass(60_000);
    expect(begun).toEqual(['a']);
    finish('a');
    await pass(REST_MS - 100);
    expect(through).toEqual(['a']);
    expect(begun).toEqual(['a']);
    await pass(5000);
    expect(begun).toEqual(['a', 'b']);
  });

  it('a hand at work, a picture drawn or a graphics process that is still busy put them off', async () => {
    let free = false, busy = 0;
    const { steps, begun } = rig(() => free, () => new Promise((r) => setTimeout(r, busy)));
    steps.begin();
    await pass(10_000);
    free = true;
    await pass(QUIET_MS - 500);
    steps.hold();
    await pass(QUIET_MS - 500);
    expect(begun).toEqual([]);
    // (it is still drawing what was asked for before: quiet only begins when that is done)
    busy = 1500;
    await pass(2000);
    busy = 0;
    await pass(QUIET_MS - 700);
    expect(begun).toEqual([]);
    await pass(1000);
    expect(begun).toEqual(['a']);
  });

  it('what somebody waits for is begun at once, before the first picture too, and nothing twice', async () => {
    const { steps, begun, finish } = rig();
    steps.want((n) => n === 'b');
    steps.want((n) => n === 'b');
    expect(begun).toEqual(['b']);
    let all = false;
    void steps.all().then(() => (all = true));
    expect(begun).toEqual(['b', 'a', 'c']);
    for (const n of ['a', 'b']) finish(n);
    await pass(0);
    expect(all).toBe(false);
    finish('c');
    await pass(0);
    expect(all).toBe(true);
    expect(steps.left).toBe(0);
    await steps.all();
  });

  it('none out of sight, none once the page is being left; back again, they go on', async () => {
    vi.resetModules();
    const on = new Map<string, () => void>(), page = { visibilityState: 'hidden' };
    vi.stubGlobal('window', { addEventListener: (k: string, f: () => void) => on.set(k, f) });
    vi.stubGlobal('document', page);
    const { ProgramSteps: Steps } = await import('../programSteps');
    const begun: string[] = [], steps = new Steps();
    for (const n of ['a', 'b']) void steps.later(n, async () => void begun.push(n));
    steps.begin();
    await pass(20_000);
    expect(begun).toEqual([]);
    page.visibilityState = 'visible';
    await pass(QUIET_MS + 200);
    expect(begun).toEqual(['a']);
    on.get('pagehide')!();
    await pass(20_000);
    steps.want(() => true);
    expect(begun).toEqual(['a']);
    on.get('pageshow')!();
    // (the wish to leave counts for a moment; asked back by the browser, the person stayed)
    on.get('beforeunload')!();
    await pass(LEAVING_MS);
    expect(begun).toEqual(['a']);
    await pass(QUIET_MS + 200);
    expect(begun).toEqual(['a', 'b']);
  });

  it('given up: nobody keeps waiting and nothing more is begun', async () => {
    const { steps, begun, through } = rig();
    steps.want((n) => n === 'a');
    const all = steps.all();
    steps.dispose();
    await all;
    await pass(20_000);
    expect(through.sort()).toEqual(['a', 'b', 'c']);
    expect(begun).toEqual(['a', 'b', 'c']);
    void steps.later('d', async () => void begun.push('d'));
    await pass(20_000);
    expect(begun).not.toContain('d');
  });
});

describe('is it drawn in software', () => {
  it('by the name of the graphics card', () => {
    expect(softwareByName('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe('per draw');
    expect(softwareByName('llvmpipe (LLVM 17.0.6, 256 bits)')).toBe('per draw');
    expect(softwareByName('ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('at once');
    expect(softwareByName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x00002206) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBeNull();
    expect(softwareByName('ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-85 GPU Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBeNull();
    expect(softwareByName('Apple M2')).toBeNull();
  });
  it('a browser that does not say counts as one with a graphics card', () => {
    expect(softwareDrawing({ getExtension: () => null } as unknown as WebGL2RenderingContext)).toBeNull();
    expect(softwareDrawing({} as WebGL2RenderingContext)).toBeNull();
  });
});
