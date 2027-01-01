/** Puts a card's file together beside the page (pack.ts says why). */
import { answer, type PackAnswer, type PackJob } from './packParts';

const post = (a: PackAnswer, move: Transferable[]): void => (self as unknown as { postMessage(a: PackAnswer, m: Transferable[]): void }).postMessage(a, move);

self.onmessage = (e: MessageEvent<PackJob>) => {
  void answer(e.data).then((a) => post(a, a.bytes ? [a.bytes.buffer] : []));
};
