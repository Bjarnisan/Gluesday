import { describe, expect, it } from 'vitest';
import { batteryFrom, type BatteryLike } from '../battery';

/** A make-believe battery: plugged in or not, and the plug pulled or put in. */
function fake(charging: boolean) {
  const cbs: (() => void)[] = [];
  const b: BatteryLike = { charging, addEventListener: (_t, cb) => void cbs.push(cb) };
  return { b, plug: (to: boolean) => ((b.charging = to), cbs.forEach((cb) => cb())) };
}
const settle = () => new Promise((ok) => setTimeout(ok, 0));

describe('the battery', () => {
  it('plugged in until the browser has told, then as it tells, and every change is told once', async () => {
    const f = fake(false), bat = batteryFrom(async () => f.b), seen: boolean[] = [];
    bat.changes((on) => seen.push(on));
    expect(bat.on()).toBe(false);
    await settle();
    expect(bat.on()).toBe(true);
    f.plug(true);
    f.plug(true);
    f.plug(false);
    expect([bat.on(), seen]).toEqual([true, [true, false, true]]);
  });
  it('no battery to be had, one that fails, or one that throws at once: plugged in, and no throw', async () => {
    const fails = batteryFrom(() => Promise.reject(new Error('no'))), none = batteryFrom(undefined);
    const throws = batteryFrom(() => {
      throw new Error('at once');
    });
    await settle();
    expect([fails.on(), none.on(), throws.on()]).toEqual([false, false, false]);
  });
  it('a listener that throws stops neither the others nor the battery; one that stops is not told', async () => {
    const f = fake(true), bat = batteryFrom(async () => f.b), seen: boolean[] = [], gone: boolean[] = [];
    bat.changes(() => {
      throw new Error('bad');
    });
    bat.changes((on) => seen.push(on));
    bat.changes((on) => gone.push(on))();
    await settle();
    f.plug(false);
    expect([bat.on(), seen, gone]).toEqual([true, [true], []]);
  });
});
