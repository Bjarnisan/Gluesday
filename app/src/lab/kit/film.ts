/**
 * A lab film: draws its maps for a time t, the kit lights them and records them as a WebM (WebCodecs VP9 and the app's
 * own writer, film/webm.ts), with stills as JPEG. Only the lab page (labwild.html) loads this.
 */
import { writeWebm, type Chunk } from '../../film/webm';
import { Layers } from './layers';
import { Relief, type Light } from './relief';

export interface Film {
  name: string;
  title: string;
  seconds: number;
  /** Times of the stills, in seconds. */
  stills: number[];
  pxPerMm: number;
  hmaxMm: number;
  detailMm: number;
  /** Once, before the first frame (textures, the still background). */
  prepare(layers: Layers): Promise<void> | void;
  /** Draws the maps for time t and returns the light. */
  draw(t: number, layers: Layers): Light;
  /** Bits a second for this film (constant), when not the default: a busy picture needs more. */
  bitrate?: number;
  /** Times of hard cuts: each starts a key frame, so the encoder does not drag the old picture across. */
  cuts?: number[];
  /** Drawn over the lit picture (a caption), optional. */
  overlay?(t: number, ctx: OffscreenCanvasRenderingContext2D, w: number, h: number): void;
}

export const WIDTH = 1280;
export const HEIGHT = 720;
export const FPS = 30;

export class Stage {
  readonly layers: Layers;
  readonly relief: Relief;
  readonly out: OffscreenCanvas;
  private ctx: OffscreenCanvasRenderingContext2D;
  constructor(readonly film: Film) {
    this.layers = new Layers(WIDTH, HEIGHT, film.pxPerMm, film.hmaxMm);
    this.relief = new Relief(WIDTH, HEIGHT);
    this.out = new OffscreenCanvas(WIDTH, HEIGHT);
    this.ctx = this.out.getContext('2d') as OffscreenCanvasRenderingContext2D;
  }
  async prepare(): Promise<void> {
    this.layers.reset();
    await this.film.prepare(this.layers);
  }
  frame(t: number): OffscreenCanvas {
    this.layers.reset();
    const light = this.film.draw(t, this.layers);
    this.relief.render(this.layers, light, this.film.detailMm);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.drawImage(this.relief.canvas, 0, 0);
    this.film.overlay?.(t, this.ctx, WIDTH, HEIGHT);
    return this.out;
  }
}

export interface Recording {
  webm: Uint8Array;
  stills: { t: number; jpeg: Uint8Array }[];
  frames: number;
  msPerFrame: number;
}

/** Renders every frame, encodes VP9 at a constant bit rate (so a film's size is known before), and keeps the stills. */
export const DEFAULT_BITRATE = 850_000;

export async function record(film: Film, o: { bitrate?: number; onProgress?: (frame: number, of: number) => void; seconds?: number }): Promise<Recording> {
  const stage = new Stage(film);
  await stage.prepare();
  const seconds = o.seconds ?? film.seconds;
  const total = Math.round(seconds * FPS);
  const chunks: Chunk[] = [];
  let failure: unknown = null;
  const enc = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ data, timeMs: chunk.timestamp / 1000, key: chunk.type === 'key' });
    },
    error: (e) => (failure = e),
  });
  const cuts = (film.cuts ?? []).map((c) => Math.round(c * FPS));
  enc.configure({ codec: 'vp09.00.10.08', width: WIDTH, height: HEIGHT, bitrate: o.bitrate ?? film.bitrate ?? DEFAULT_BITRATE, framerate: FPS, latencyMode: 'quality', bitrateMode: 'constant' });
  const wanted = film.stills.map((s) => Math.round(s * FPS));
  const stills: Recording['stills'] = [];
  const t0 = performance.now();
  for (let i = 0; i < total; i++) {
    const canvas = stage.frame(i / FPS);
    const vf = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    enc.encode(vf, { keyFrame: i % (FPS * 5) === 0 || cuts.includes(i) });
    vf.close();
    if (wanted.includes(i)) {
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
      stills.push({ t: i / FPS, jpeg: new Uint8Array(await blob.arrayBuffer()) });
    }
    while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    o.onProgress?.(i + 1, total);
    if (failure) throw failure;
  }
  await enc.flush();
  enc.close();
  if (failure) throw failure;
  chunks.sort((a, b) => a.timeMs - b.timeMs);
  return { webm: writeWebm(chunks, { width: WIDTH, height: HEIGHT, codec: 'V_VP9', durationMs: (total * 1000) / FPS }), stills, frames: total, msPerFrame: (performance.now() - t0) / total };
}

/** One frame as JPEG (to look at a moment without recording the film). */
export async function still(film: Film, t: number): Promise<Uint8Array> {
  const stage = new Stage(film);
  await stage.prepare();
  const blob = await stage.frame(t).convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  return new Uint8Array(await blob.arrayBuffer());
}
