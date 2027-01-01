/** Lays sheets for a photo beside the page, and settles those that the page lays (sceneBeside.ts), one after the other as they are asked for. */
import { SceneBuilder } from '../../three/scene3d/build';
import type { Settled } from '../../three/scene3d/apart';
import type { Beside } from '../../three/scene3d/photo';
import { finish } from '../../util/steps';
import { letGo, memoryOf } from '../memory';
import { rest } from './plate';
import type { SceneGot, SceneJob } from './sceneBeside';
import { signOf } from './settled';

/** What a job comes to. What was settled for the sheet before is taken as it is; all that was settled goes back with it. */
export function laid(job: SceneJob): SceneGot {
  if (!('lay' in job)) {
    finish(rest(job.p, job.rounds));
    return job.p.z;
  }
  const settled: Settled[] = [], beside: Beside = {
    waits: null,
    rest(p, rounds) {
      const sign = signOf(p, rounds), was = job.lay.settled.find((s) => s.sign === sign);
      if (was) settled.push(was);
      return Object.assign({ done: true, got: was?.z ?? null }, { sign });
    },
    keep: (of, z) => void settled.push({ sign: (of as unknown as Settled).sign, z: z.slice() }),
  };
  return { ...finish(new SceneBuilder().layApart(job.lay, beside)), settled };
}

// (absent where a test calls laid() itself)
const post = (m: unknown, over: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, over: Transferable[]): void }).postMessage(m, over);
if (typeof self !== 'undefined' && typeof document === 'undefined') self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: SceneJob }>) => {
  const got = laid(job), give = memoryOf(got);
  post({ id, got }, give);
  letGo(job);
};
// (it is here: crew.ts)
if (typeof self !== 'undefined' && typeof document === 'undefined') post({ ready: true });
