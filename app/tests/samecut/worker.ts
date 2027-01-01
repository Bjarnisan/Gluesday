/** The piece worker (src/build/worker/pieceWorker.ts) as one file for tests/samecut/inworker.mjs. */
import { createPieceHandler } from '../../src/build/worker/handler';

const page = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (m: unknown, t?: Transferable[]) => void };
const handle = createPieceHandler((m, t) => page.postMessage(m, t ?? []));
page.onmessage = (e) => handle(e.data);
page.postMessage({ type: 'ready' });
