/** Makes sheets for a photo beside the page (sheetsBeside.ts), one after the other as they are asked for. */
import { finish } from '../../util/steps';
import { letGo, memoryOf } from '../memory';
import { sheetWork, type SheetAsk } from './sheetWork';

self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: SheetAsk }>) => {
  const got = finish(sheetWork(job)), give = memoryOf(got);
  (self as unknown as { postMessage(m: unknown, over: Transferable[]): void }).postMessage({ id, got }, give);
  // (what it was made from is a copy that nobody else has; what went out is not here any more)
  letGo(job);
};
