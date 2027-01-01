/** Makes sheets for a photo beside the page (sheetsBeside.ts), one after the other as they are asked for. */
import { finish } from '../../util/steps';
import { memoryOf } from '../memory';
import { sheetWork, type SheetAsk } from './sheetWork';

self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: SheetAsk }>) => {
  const got = finish(sheetWork(job));
  (self as unknown as { postMessage(m: unknown, over: Transferable[]): void }).postMessage({ id, got }, memoryOf(got));
};
