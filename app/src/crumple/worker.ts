/**
 * The crumple worker. Two jobs, each in a worker of its own: 'story' simulates the sheet and hands over every frame as it is worked
 * out (stopping it = ending the worker), 'bake' turns a stored sheet into the picture the renderer reads.
 */
import { bakeLines, bakeSheet } from './bake';
import { decodeSheet, encodeSheet } from './format';
import { runStory, type Marks, type StoryFrame } from './story';

export interface StoryJob {
  do: 'story';
  w: number;
  h: number;
  seed: number;
  /** How much stiffer the glued pieces make the card, 0..255, and where the paper has a white core (first row = top of the card). */
  solid: { w: number; h: number; data: Uint8Array };
  core: { w: number; h: number; data: Uint8Array };
}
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
  | { is: 'done'; bytes: Uint8Array };

const self_ = self as unknown as { onmessage: (e: MessageEvent<StoryJob | BakeJob>) => void; postMessage(m: unknown, t?: Transferable[]): void };

self_.onmessage = ({ data: job }) => {
  if (job.do === 'bake') {
    try {
      const map = bakeSheet(decodeSheet(job.bytes));
      self_.postMessage({ map }, map.rim ? [map.data.buffer, map.rim.data.buffer] : [map.data.buffer]);
    } catch (e) {
      self_.postMessage({ error: String(e) });
    }
    return;
  }
  const { w, h, solid } = job;
  const at = (x: number, y: number) =>
    solid.data[Math.min(solid.h - 1, Math.max(0, Math.floor((0.5 - y / h) * solid.h))) * solid.w + Math.min(solid.w - 1, Math.max(0, Math.floor((x / w + 0.5) * solid.w)))] / 255;
  const r = runStory(
    { w, h, seed: job.seed, solid: at },
    (frame) => self_.postMessage({ is: 'frame', frame } satisfies StoryMessage, [frame.pos.buffer]),
    {
      sheet: ({ mat, tris }) => self_.postMessage({ is: 'sheet', mat, tris } satisfies StoryMessage),
      pressed: ({ bend, mat, tris }, peak, ball) => {
        self_.postMessage({ is: 'pressed', bend, peak, ball } satisfies StoryMessage);
        if (!ball) return;
        const lines = bakeLines({ w, h, mat, tris, bend, z: new Float32Array(mat.length / 2), peak, rest: peak, core: job.core }, LINES_PX);
        self_.postMessage({ is: 'lines', lines } satisfies StoryMessage, [lines.data.buffer]);
      },
      marks: (marks) => self_.postMessage({ is: 'marks', marks } satisfies StoryMessage),
    },
  );
  const bytes = encodeSheet({ w, h, mat: r.sheet.mat, tris: r.sheet.tris, bend: r.sheet.bend, z: r.z, off: r.off, peak: r.peak, rest: r.rest, core: job.core });
  self_.postMessage({ is: 'done', bytes } satisfies StoryMessage, [bytes.buffer]);
};
