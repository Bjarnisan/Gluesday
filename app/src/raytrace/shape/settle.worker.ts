/** Settles sheets for a photo beside the page (beside.ts), one after the other as they are asked for. */
import { finish } from '../../util/steps';
import { rest, type Plate } from './plate';

self.onmessage = ({ data: { id, p, rounds } }: MessageEvent<{ id: number; p: Plate; rounds: readonly number[] }>) => {
  finish(rest(p, rounds));
  (self as unknown as { postMessage(m: unknown, over: Transferable[]): void }).postMessage({ id, z: p.z }, [p.z.buffer as ArrayBuffer]);
};
