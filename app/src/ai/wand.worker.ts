/// <reference lib="webworker" />
/**
 * Magic wand off the main thread. The picture (RGBA, working resolution) is sent once per cutting-mat
 * picture and kept here; each click then only sends the point and tolerance and gets back the
 * selection (transferred, not copied) with its bounding box. OWNER: AI frontend agent.
 */
import { magicWand, maskBBox } from './maskOps';

export type WandIn =
  | { type: 'image'; imageId: number; rgba: Uint8ClampedArray; W: number; H: number }
  | { type: 'release' }
  | { type: 'wand'; id: number; imageId: number; x: number; y: number; tolerance: number; contiguous: boolean };

export type WandOut =
  | { type: 'wand'; id: number; data: Uint8Array; bbox: { x0: number; y0: number; x1: number; y1: number } | null; ms: number }
  | { type: 'error'; id: number; message: string };

let image: { id: number; rgba: Uint8ClampedArray; W: number; H: number } | null = null;

self.onmessage = (e: MessageEvent<WandIn>) => {
  const m = e.data;
  if (m.type === 'image') {
    image = { id: m.imageId, rgba: m.rgba, W: m.W, H: m.H };
    return;
  }
  if (m.type === 'release') {
    image = null;
    return;
  }
  if (m.type === 'wand') {
    try {
      if (!image || image.id !== m.imageId) throw new Error('wand: picture not loaded');
      const t0 = performance.now();
      const sel = magicWand(image.rgba, image.W, image.H, m.x, m.y, m.tolerance, m.contiguous);
      const bbox = maskBBox(sel);
      const out: WandOut = { type: 'wand', id: m.id, data: sel.data, bbox, ms: performance.now() - t0 };
      (self as unknown as DedicatedWorkerGlobalScope).postMessage(out, [sel.data.buffer]);
    } catch (err) {
      const out: WandOut = { type: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) };
      (self as unknown as DedicatedWorkerGlobalScope).postMessage(out);
    }
  }
};
