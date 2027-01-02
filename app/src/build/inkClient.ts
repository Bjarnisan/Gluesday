/**
 * Asks the ink worker to write. Where there are no workers (tests), or the worker fails, the same function runs here.
 * A message that takes a while is pencilled in first: `useSketch` holds its strokes until the ink is there.
 */
import { create } from 'zustand';
import { laterCode } from '../util/later';
import type { InkJob, InkResult } from './inkRun';
import { givePaperData, type PaperData } from './marks/tooth';

const onPage = laterCode(() => import('./inkRun'));
const runInk = async (job: InkJob): Promise<InkResult> => (await onPage()).runInk(job);

export interface Sketch {
  color: string;
  /** [x, y, ...] in layer-local mm. */
  points: number[][];
}

/** Layer id -> the pencil lines to show while its ink is being drawn. */
export const useSketch = create<Record<string, Sketch[]>>(() => ({}));

/** A quick job shows nothing: the ink is there before a sketch would be seen. */
const SKETCH_AFTER_MS = 250;

interface Waiting {
  resolve: (i?: InkResult) => void;
  reject: (e: Error) => void;
  layer?: string;
  timer?: ReturnType<typeof setTimeout>;
  /** What this job pencilled in. */
  key?: string;
}

let worker: Worker | null = null;
let broken = false;
let nextId = 0;
const waiting = new Map<number, Waiting>();
/** Per layer: the job whose sketch is up, and what has already been inked (a second, softer render adds nothing). */
const shown = new Map<string, number>();
const inked = new Map<string, string>();

function settle(id: number): Waiting | undefined {
  const w = waiting.get(id);
  waiting.delete(id);
  if (!w?.layer) return w;
  clearTimeout(w.timer);
  if (w.key) inked.set(w.layer, w.key);
  if (shown.get(w.layer) === id) {
    shown.delete(w.layer);
    const rest = { ...useSketch.getState() };
    delete rest[w.layer];
    useSketch.setState(rest, true);
  }
  return w;
}

function start(): Worker | null {
  if (worker || broken || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./inkWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; ink?: InkResult; sketch?: Sketch[]; error?: string; paper?: PaperData }>) => {
      const { id, sketch } = data;
      if (data.paper) return givePaperData(data.paper);
      if (sketch) {
        const w = waiting.get(id);
        if (w?.layer) {
          const layer = w.layer;
          w.key = JSON.stringify(sketch);
          if (inked.get(layer) !== w.key)
            w.timer = setTimeout(() => {
              shown.set(layer, id);
              useSketch.setState({ [layer]: sketch });
            }, SKETCH_AFTER_MS);
        }
        return;
      }
      const w = settle(id);
      if (data.error) w?.reject(new Error(data.error));
      else w?.resolve(data.ink);
    };
    worker.onerror = () => {
      broken = true;
      worker?.terminate();
      worker = null;
      for (const id of [...waiting.keys()]) settle(id)?.reject(new Error('ink worker failed'));
    };
  } catch {
    broken = true;
  }
  return worker;
}

/** `layer`: whose sketch to show meanwhile (written messages only). */
export async function inkOffThread(job: InkJob, layer?: string): Promise<InkResult> {
  const w = start();
  if (!w) return runInk(job);
  const id = ++nextId;
  try {
    return await new Promise<InkResult>((resolve, reject) => {
      waiting.set(id, { resolve: (i) => resolve(i!), reject, layer });
      w.postMessage({ id, job });
    });
  } catch (e) {
    console.warn('ink worker:', e);
    return runInk(job);
  }
}

let bumps: Promise<void> | null = null;
/** The bumps of the papers (marks/relief.ts) are there, made by the worker: made in the page they hold it up. Where there is no worker, whoever asks for them makes them. */
export const bumpsReady = (): Promise<void> => (bumps ??= new Promise<void>((resolve, reject) => {
  const w = start();
  if (!w) return resolve();
  waiting.set(++nextId, { resolve: () => resolve(), reject });
  w.postMessage({ id: nextId });
}).catch((e) => console.warn('ink worker:', e)));
