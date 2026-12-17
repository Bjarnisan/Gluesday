/**
 * Piece worker entry: cut + rasterize (SDF / fields / glue map / albedo) off the main thread.
 * Spawned by build/worker/pool.ts as a module worker; see protocol.ts for the messages and
 * handler.ts for what it does with them.
 */
import { createPieceHandler } from './handler';
import type { FromWorker, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

const post = (msg: FromWorker, transfer: Transferable[] = []) => self.postMessage(msg, transfer);
const handle = createPieceHandler(post);

self.onmessage = (ev: MessageEvent<ToWorker>) => handle(ev.data);

post({ type: 'ready' });
