/**
 * The small pictures of the rows far from sight (listWindow.ts): a list that is rolled fast shows them at once. They are drawn while nothing
 * else is to be done, a few at a time, and stay drawn; when a piece is cut anew its picture follows once nothing is being cut any more. One ear at the builder for
 * all of them: 150 rows with an ear of their own were part of what a page cost that is turned to.
 */
import { engine } from '../../engine/Engine';
import { IDLE, runInSteps, type StepJob } from '../../util/stepRunner';

/** So long after the last piece was cut they begin: while a slider cuts every piece of a card anew, each would be drawn over and over for nobody. */
const CALM_MS = 250;
/** Draws the piece's small picture as it is now. */
type Draw = () => void;
const rows = new Map<string, Draw>(), waiting = new Set<string>();
let job: StepJob<void> | null = null, off: (() => void) | null = null, calm: ReturnType<typeof setTimeout> | undefined;

function* drawAll(): Generator<void, void> {
  for (const id of waiting) {
    yield;
    waiting.delete(id);
    try {
      rows.get(id)?.();
    } catch {
      /* (a piece that cannot be drawn has no picture) */
    }
  }
}
/** Begins once nothing is being cut. */
function soon(): void {
  clearTimeout(calm);
  calm = setTimeout(() => (engine.builder.getStatus().building ? soon() : begin()), CALM_MS);
}
function begin(): void {
  if (job || !waiting.size) return;
  const mine = (job = runInSteps(drawAll(), { urgency: IDLE }));
  const end = (): void => {
    if (job !== mine) return;
    job = null;
    begin();
  };
  void mine.done.then(end, end);
}

/** A row far from sight is there; the result: it is not any more, or is another. */
export function farThumb(layerId: string, draw: Draw): () => void {
  rows.set(layerId, draw);
  waiting.add(layerId);
  off ??= engine.builder.onBuilt((id) => {
    if (!rows.has(id)) return;
    waiting.add(id);
    job?.cancel();
    job = null;
    soon();
  });
  // (a row whose piece was cut long ago: its picture is at hand most often)
  if (engine.builder.getStatus().building) soon();
  else begin();
  return () => {
    if (rows.get(layerId) !== draw) return;
    rows.delete(layerId);
    waiting.delete(layerId);
    if (rows.size) return;
    clearTimeout(calm);
    job?.cancel();
    job = null;
    off?.();
    off = null;
  };
}
