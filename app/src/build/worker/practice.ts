/**
 * A worker that cuts for the first time takes four times as long as one that has cut before: the browser first reads the cutting code and then makes
 * it quick while it runs. The first shape on an empty card took 250 ms in the worker, the tenth 60; and every worker has its own first time. So while
 * nothing else is going on each of them cuts a few practice pieces, of the kind and with the tool that this card uses. Nobody sees them and
 * nothing of them is kept: what is made later is the same to the last bit. One worker at a time, and only while none has anything to do, so that a real
 * piece finds the others free. A card full of pieces has practised them by being opened.
 */
import { createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getStyle } from '../../model/styles';
import type { Project } from '../../model/types';
import { pxPerMm } from '../../model/units';
import { layerWornChance } from '../../model/wornCorners';
import { practiseOn } from '../pieceJobs';
import { shapeSources } from '../shapes';
import { getPiecePool, type PieceWorkerPool } from './pool';

/** So many pieces make it quick. */
export const ENOUGH = 4;
/** It has to be quiet for so long, ms; so long it rests from one piece to the next; and so long till it looks again when it was not quiet. */
export const QUIET_MS = 250, REST_MS = 20, AGAIN_MS = 1000;
/** How large they are, mm: small, so that one is soon done with when a real one comes. */
export const SIZE_MM = 22;

export interface PracticeHost {
  /** The card, while nothing is going on: no hand at work, nothing being built or drawn, the page in sight. Else null. */
  free: () => Project | null;
  pool?: () => PieceWorkerPool | null;
  cut?: typeof practise;
}

/** One practice piece for this worker. */
export async function practise(project: Project, slot: Parameters<typeof practiseOn>[0], pool: PieceWorkerPool, n: number): Promise<void> {
  const ppm = pxPerMm(project.canvas.dpi), layer = createShapeLayer(project, n % 2 ? 'star' : 'heart', '#c8202c'), k = (SIZE_MM * ppm) / Math.max(layer.width, layer.height);
  Object.assign(layer, { id: 'practice', seed: 1 + n, width: layer.width * k, height: layer.height * k });
  const style = getStyle(project.styleId), look = resolveLook(project, layer, style), sources = await shapeSources(layer, { project, style, pxPerMm: ppm, buildScale: 1, look });
  for (const s of sources) s.layerId = layer.id;
  await practiseOn(slot, pool, sources, ppm, { worn: layerWornChance(project, layer, look), pxPerMm: ppm, shade: { pxPerMm: ppm, buildScale: 1 } });
}

export class Practice {
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  private busy = false;
  private n = 0;
  constructor(private readonly host: PracticeHost) {}

  /** Something has come to an end: is there time now? */
  soon(): void {
    if (!this.busy) this.wait(QUIET_MS);
  }
  stop(): void {
    clearTimeout(this.timer || undefined);
    this.timer = 0;
  }

  private wait(ms: number): void {
    this.stop();
    this.timer = setTimeout(() => void this.turn(), ms);
  }

  private async turn(): Promise<void> {
    this.timer = 0;
    const pool = (this.host.pool ?? getPiecePool)();
    if (!pool?.usable || pool.practised(ENOUGH)) return;
    const project = this.host.free(), slot = project && pool.unpractised(ENOUGH);
    if (!project || !slot) return this.wait(AGAIN_MS);
    this.busy = true;
    try {
      // (the last step of a piece has a file of its own: fetched now, not behind the first cut)
      if (!this.n) void import('../cornerPiece').catch(() => {});
      await (this.host.cut ?? practise)(project, slot, pool, this.n++);
    } catch {
      return; // (a worker that went away: whoever wants a piece will see to it)
    } finally {
      this.busy = false;
    }
    this.wait(REST_MS);
  }
}
