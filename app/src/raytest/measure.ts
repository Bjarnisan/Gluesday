/**
 * How fast this computer traces: the same picture the old way and the new way in turns, so that whatever else the computer does hits both.
 */
import type { Quality } from '../raytrace/quality';
import { RayTracer } from '../raytrace/tracer';
import type { Given } from './cards';
import type { Way } from './words';

const WAYS: readonly Way[] = ['old', 'new'];
/** One turn takes about this long, ms, and each way gets so many. */
const TURN_MS = 600, TURNS = 5;

export interface Measured {
  /** Millions of dots times samples a second, by way. */
  speed: Record<Way, number>;
  /** The largest difference between the two pictures; white paper is about 1. */
  apart: number;
  width: number;
  height: number;
  /** The picture, RGBA. */
  pixels: Uint8Array<ArrayBuffer>;
}

export const middle = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1];

/** So many samples make a turn of about TURN_MS at this speed (dots times samples a ms). */
export const samplesFor = (speed: number, dots: number): number => Math.max(1, Math.min(64, Math.round((speed * TURN_MS) / dots)));

/** Two tracers that differ in nothing but the way they work, and how long the graphics driver needs before it can start (it keeps what it has made ready, so the slower of the two counts). */
export async function tracers(quality: Quality, needs: Given['needs']): Promise<{ by: Record<Way, RayTracer>; startMs: number }> {
  const by = {} as Record<Way, RayTracer>;
  let startMs = 0;
  for (const way of WAYS) {
    const t0 = performance.now();
    by[way] = await RayTracer.create(quality, needs, way);
    startMs = Math.max(startMs, performance.now() - t0);
  }
  return { by, startMs };
}

/** null: stopped. */
export async function measure(by: Record<Way, RayTracer>, given: Given, stopped: () => boolean): Promise<Measured | null> {
  const { scene, opts } = given, photo = by.new.quality === 'photo', width = photo ? 384 : 640;
  const height = Math.round(((photo ? 4 / 3 : scene.view.height / scene.view.width) * width) / 8) * 8, dots = width * height;
  /** So many samples more for every dot; the ms it took. */
  const go = async (t: RayTracer, samples: number): Promise<number> => {
    const until = t.samples + samples, t0 = performance.now();
    while (t.samples < until && !t.lost && !stopped()) await t.step(photo ? 100 : 28, until);
    if (t.lost) throw new Error('The graphics card stopped the test.');
    return performance.now() - t0;
  };
  // (the first samples are not counted: the pieces of work are still finding their size)
  let slow = Infinity;
  for (const way of WAYS) {
    by[way].setScene(scene, width, height, opts);
    await go(by[way], 1);
    slow = Math.min(slow, dots / (await go(by[way], 1)));
  }
  const n = samplesFor(slow, dots), ms: Record<Way, number[]> = { old: [], new: [] };
  for (let k = 0; k < TURNS && !stopped(); k++) for (const way of k % 2 ? [...WAYS].reverse() : WAYS) ms[way].push(await go(by[way], n));
  if (stopped()) return null;
  const [a, b] = [await by.old.readLinear(false), await by.new.readLinear(false)];
  let apart = 0;
  for (let i = 0; i < a.length; i++) apart = Math.max(apart, Math.abs(a[i] - b[i]));
  const speed = (l: number[]): number => (dots * n) / middle(l) / 1000;
  return { speed: { old: speed(ms.old), new: speed(ms.new) }, apart, width, height, pixels: await by.new.readPixels(true) };
}
