/**
 * The crumple worker. Two jobs, each in a worker of its own: 'story' simulates the sheet and hands over every frame as it is worked
 * out (stopping it = ending the worker; 'hurry' = nobody is looking any more), 'bake' turns a stored sheet into the picture the renderer reads.
 */
import { bakeLines, bakeSheet } from './bake';
import { decodeSheet, encodeSheet } from './format';
import { MOST_POINTS, storyOf, type Marks, type StoryFrame } from './story';

export interface StoryJob {
  do: 'story';
  w: number;
  h: number;
  seed: number;
  /** Of the card's paper. */
  thicknessMm: number;
  stiffness: number;
  /** How much stiffer the glued pieces make the card, 0..255, and where the paper has a white core (first row = top of the card). */
  solid: { w: number; h: number; data: Uint8Array };
  /** How much there is to see that stays on (survey.ts), on the same cells. */
  sight: { w: number; h: number; data: Uint8Array };
  core: { w: number; h: number; data: Uint8Array };
  /** Nobody looks at it: only the end counts. */
  hurry?: boolean;
}
export type HurryJob = { do: 'hurry' };
/** Fine enough for a fold line of 0.3 mm on a screen. */
const LINES_PX = 4.5;
export type BakeJob = { do: 'bake'; bytes: Uint8Array };
export type StoryMessage =
  | { is: 'sheet'; mat: Float32Array; tris: Uint32Array }
  | { is: 'frame'; frame: StoryFrame }
  /** After a press: how sharply each hinge has been bent; `ball`: that was the last one. */
  | { is: 'pressed'; bend: Uint32Array; peak: Float32Array; ball: boolean }
  /** The throw is worked out: its frames follow. */
  | { is: 'marks'; marks: Marks }
  /** The fold lines of the ball (bake.ts). */
  | { is: 'lines'; lines: ReturnType<typeof bakeLines> }
  /** So much of the work is done, 0..1 (only when nobody watches: then there is nothing else to see). */
  | { is: 'far'; share: number }
  | { is: 'done'; bytes: Uint8Array };

const self_ = self as unknown as { onmessage: (e: MessageEvent<StoryJob | BakeJob | HurryJob>) => void; postMessage(m: unknown, t?: Transferable[]): void };

let hurried = false;
const ears = new MessageChannel();
/** A moment in which a message can come in. */
const listen = () => new Promise<void>((ok) => ((ears.port1.onmessage = () => ok()), ears.port2.postMessage(0)));

self_.onmessage = ({ data: job }) => {
  if (job.do === 'hurry') hurried = true;
  else if (job.do === 'story') story(job).catch((e) => setTimeout(() => { throw e; }));
  else {
    try {
      const map = bakeSheet(decodeSheet(job.bytes));
      self_.postMessage({ map }, [map.data, map.torn?.data, map.rim?.data].flatMap((v) => (v ? [v.buffer] : [])));
    } catch (e) {
      self_.postMessage({ error: String(e) });
    }
  }
};

async function story(job: StoryJob): Promise<void> {
  const { w, h } = job;
  let told = 0;
  hurried ||= !!job.hurry;
  const at = (g: StoryJob['solid']) => (x: number, y: number) =>
    g.data[Math.min(g.h - 1, Math.max(0, Math.floor((0.5 - y / h) * g.h))) * g.w + Math.min(g.w - 1, Math.max(0, Math.floor((x / w + 0.5) * g.w)))] / 255;
  const it = storyOf(
    { w, h, seed: job.seed, thicknessMm: job.thicknessMm, stiffness: job.stiffness, points: hurried ? MOST_POINTS.unseen : MOST_POINTS.watched, solid: at(job.solid), sight: at(job.sight) },
    (frame) => self_.postMessage({ is: 'frame', frame } satisfies StoryMessage, [frame.pos.buffer]),
    {
      sheet: ({ mat, tris }) => self_.postMessage({ is: 'sheet', mat, tris } satisfies StoryMessage),
      pressed: ({ bend, mat, tris }, peak, ball) => {
        self_.postMessage({ is: 'pressed', bend, peak, ball } satisfies StoryMessage);
        if (!ball || hurried) return;
        const lines = bakeLines({ w, h, mat, tris, bend, z: new Float32Array(mat.length / 2), peak, rest: peak, core: job.core }, LINES_PX);
        self_.postMessage({ is: 'lines', lines } satisfies StoryMessage, [lines.data.buffer]);
      },
      far: (share) => {
        if (!hurried || share < told + 0.02) return;
        told = share;
        self_.postMessage({ is: 'far', share } satisfies StoryMessage);
      },
      marks: (marks) => self_.postMessage({ is: 'marks', marks } satisfies StoryMessage),
    },
    () => hurried,
  );
  let r = it.next();
  for (let last = performance.now(); !r.done; r = it.next()) {
    if (performance.now() - last < 25) continue;
    await listen();
    last = performance.now();
  }
  const { sheet, ...end } = r.value;
  const bytes = encodeSheet({ w, h, mat: sheet.mat, tris: sheet.tris, bend: sheet.bend, ...end, core: job.core, ruled: true });
  self_.postMessage({ is: 'done', bytes } satisfies StoryMessage, [bytes.buffer]);
}
