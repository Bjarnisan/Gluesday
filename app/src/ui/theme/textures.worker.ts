/// <reference lib="webworker" />
/**
 * Generates the procedural UI textures off the main thread (theme switches used to freeze the UI
 * for up to a second while the canvases were filled pixel by pixel). OWNER: UI theme agent.
 */
import { generateTexture, type TexRequest } from './textureGen';

interface Msg {
  id: number;
  req: TexRequest;
}

self.onmessage = async (e: MessageEvent<Msg>) => {
  const { id, req } = e.data;
  try {
    const r = await generateTexture(req);
    (self as unknown as Worker).postMessage({ id, blob: r.blob, size: r.size });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
