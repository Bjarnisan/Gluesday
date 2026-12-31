/**
 * A card's file put together beside the page (pack.worker.ts): the photos read, looked over for camera notes and zipped. With ten photos
 * that held the page up for a third of a second at every Ctrl+S. The photos go over as blobs, which costs nothing, and the finished file
 * comes back without being copied. Where there is no worker, or it fails or falls silent, the page does it as before: the same function on
 * the same parts, so the same bytes. A save never fails because of the worker.
 */
import { cleanedOrSame } from '../assets/cleanImage';
import { log } from '../diag/log';
import { yieldToMain } from '../util/stepRunner';
import { packParts, type FilePart, type PackAnswer, type Job } from './packParts';

/** A worker that is not asked anything goes: a packed card leaves it with as much memory as the card is large. */
const REST_MS = 15_000;
/** Silent for longer than this (and a second for every megabyte), it is taken for dead. */
export const PATIENCE_MS = 20_000;

let worker: Worker | null = null;
/** It could not be started, or broke: not tried again. */
let broken = false;
let rest: ReturnType<typeof setTimeout> | undefined;
let no = 0;
const waiting = new Map<number, { ok(b: Uint8Array): void; fail(e: Error): void }>();

function end(why: string | null): void {
  worker?.terminate();
  worker = null;
  if (why === null) return;
  broken = true;
  for (const w of [...waiting.values()]) w.fail(new Error(why));
}

function start(): Worker | null {
  if (worker || broken) return worker;
  try {
    const w = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module', name: 'card-pack' });
    w.onmessage = (e: MessageEvent<PackAnswer>) => {
      const { no, bytes, error } = e.data, p = waiting.get(no);
      if (bytes) p?.ok(bytes);
      else p?.fail(new Error(error));
    };
    w.onerror = () => end('the worker that packs cards failed');
    w.onmessageerror = () => end('the worker that packs cards could not be understood');
    worker = w;
  } catch {
    broken = true;
  }
  return worker;
}

function ask(job: Job, size: number, move: Transferable[] = []): Promise<Uint8Array> {
  const w = start();
  if (!w) return Promise.reject(new Error('no worker'));
  clearTimeout(rest);
  return new Promise<Uint8Array>((ok, fail) => {
    const mine = ++no, late = setTimeout(() => end('the worker that packs cards fell silent'), PATIENCE_MS + size / 1000);
    const over = (): void => {
      clearTimeout(late);
      waiting.delete(mine);
      if (waiting.size) return;
      clearTimeout(rest);
      rest = setTimeout(() => end(null), REST_MS);
      (rest as { unref?: () => void }).unref?.();
    };
    waiting.set(mine, { ok: (b) => (over(), ok(b)), fail: (e) => (over(), fail(e)) });
    try {
      w.postMessage({ ...job, no: mine }, move);
    } catch (e) {
      waiting.get(mine)!.fail(e as Error);
    }
  });
}

const sizeOf = (parts: readonly FilePart[]): number => parts.reduce((n, p) => n + (p.from instanceof Uint8Array ? p.from.length : p.from.size), 0);

/** The card's file. */
export async function packCard(parts: readonly FilePart[]): Promise<Uint8Array> {
  if (typeof Worker === 'undefined') return packParts(parts);
  try {
    return await ask({ do: 'pack', parts }, sizeOf(parts));
  } catch (e) {
    log.info('io', `the card is packed on the page itself: ${(e as Error).message}`);
    return packParts(parts);
  }
}

/** A picture out of a card file, without camera notes (cleanedOrSame). `bytes` stay as they are. */
export async function cleanedBeside(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof Worker === 'undefined') return cleanedOrSame(bytes);
  try {
    const copy = bytes.slice();
    return await ask({ do: 'clean', bytes: copy }, bytes.length, [copy.buffer]);
  } catch {
    await yieldToMain();
    return cleanedOrSame(bytes);
  }
}
