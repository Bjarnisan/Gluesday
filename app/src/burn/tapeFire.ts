/**
 * What fire left on strips of paper tape, as pictures on the graphics card for the pass that paints tape (glue/gluePass.ts), which paints it for every view.
 * A draw that may do without for now (it gives `lack`) has a worker make them (burn/ask.ts); any other makes them itself.
 */
import { bakeStripSteps, type StripBurn } from '../build/burnPiece';
import type { BurnMap } from '../model/burn';
import type { GLKit, Mat3 } from '../render/glkit';
import { finish } from '../util/steps';
import { askFire } from './ask';

export interface TapeFireOn {
  mul: WebGLTexture;
  add: WebGLTexture;
  /** From the strip's own units to the picture. */
  toUv: Mat3;
  /** The colour it was reckoned with, sRGB 0..1. */
  own: [number, number, number];
}
type Lack = (what: string, until: Promise<unknown>, layers?: readonly string[]) => void;
/** Strips whose pictures are kept. */
const MOST = 24;

export class TapeFire {
  private readonly made = new Map<string, { map: BurnMap; on: TapeFireOn }>();
  private readonly coming = new Map<string, { map: BurnMap; own: string; stop: AbortController; wait: Promise<void>; here: StripBurn | 'failed' | null }>();
  /** `came`: a picture is there that a draw did without. */
  constructor(private readonly kit: GLKit, private readonly came: () => void) {}

  /** For a picture that cannot do without, made ahead: resolves when a worker has what `of` needs. Null: it is there. */
  ready(id: string, map: BurnMap, rgb: readonly [number, number, number], pxPerMm: number): Promise<unknown> | null {
    let wait: Promise<unknown> | null = null;
    const quiet = this.quiet;
    this.quiet = true;
    this.of(id, map, rgb, pxPerMm, (_what, until) => void (wait = until));
    this.quiet = quiet;
    return wait;
  }
  /** What is asked for now is waited for by who asks: no picture has to be drawn again when it comes. */
  private quiet = false;

  /** `rgb`: the tape's colour, 0..1. null: it is being made. */
  of(id: string, map: BurnMap, rgb: readonly [number, number, number], pxPerMm: number, lack?: Lack): TapeFireOn | null {
    const own = rgb.map((v) => Math.round(255 * v)), key = `${id}|${own.join()}`, had = this.made.get(key);
    if (had?.map === map) return had.on;
    const c = this.coming.get(id), mine = c?.map === map && c.own === key ? c : undefined;
    if (lack && !mine?.here) {
      if (mine) return lack('what fire left on a strip of tape', mine.wait, [id]), null;
      c?.stop.abort();
      const { quiet } = this, stop = new AbortController(), one = { map, own: key, stop, here: null as StripBurn | 'failed' | null, wait: Promise.resolve() };
      one.wait = askFire<'strip'>({ what: 'strip', map, own, pxPerMm }, { signal: stop.signal, priority: 2 }).then((b) => void (one.here = b), (e: unknown) => {
        // (then the next draw does it, and says what is wrong)
        one.here = 'failed';
        if (!stop.signal.aborted) console.error('the burn of a strip of tape could not be painted beside the page', e);
      }).then(() => void (stop.signal.aborted || quiet || this.came()));
      this.coming.set(id, one);
      return lack('what fire left on a strip of tape', one.wait, [id]), null;
    }
    const b = mine?.here && mine.here !== 'failed' ? mine.here : finish(bakeStripSteps(map, own, pxPerMm));
    if (mine) this.coming.delete(id);
    if (had) this.free(had.on);
    const tex = (data: Uint8ClampedArray<ArrayBuffer>) => this.kit.texture({ width: b.w, height: b.h, data: new Uint8Array(data.buffer) }), [x, y, w, h] = b.rect;
    const on: TapeFireOn = { mul: tex(b.mul), add: tex(b.add), toUv: Float32Array.of(1 / w, 0, 0, 0, 1 / h, 0, -x / w, -y / h, 1), own: own.map((v) => Math.max(24, v) / 255) as [number, number, number] };
    this.made.delete(key);
    this.made.set(key, { map, on });
    while (this.made.size > MOST) { const [k, e] = this.made.entries().next().value!; this.free(e.on); this.made.delete(k); }
    return on;
  }

  private free(on: TapeFireOn): void {
    this.kit.gl.deleteTexture(on.mul);
    this.kit.gl.deleteTexture(on.add);
  }

  dispose(): void {
    for (const c of this.coming.values()) c.stop.abort();
    this.coming.clear();
    for (const e of this.made.values()) this.free(e.on);
    this.made.clear();
  }
}
