/**
 * While a question about a card is on the screen ("Unsaved work found!", "Open your last card?"), its pieces are made
 * already, so that it is there soon after the yes.
 *
 * It only reads. The pieces wait in a builder of their own, each under the key of its content (build/builder.ts), and the
 * card's pictures are lent to that builder alone (assets/assetStore.ts): the card on the screen, the store, the kept record
 * and the saved file know nothing of it. Opening goes its usual way and finds the pieces made; what does not fit, is missing
 * or failed is made then, as ever.
 *
 * Never after a crash (diag/startup.ts does not call it; project/aheadMark.ts where another window told of it), and never again for
 * a card during which the program was killed: a mark stands while it works.
 */
import type { AssetMeta, Layer, Project } from '../model/types';
import { endLoan, lendAssets } from '../assets/assetStore';
import { LayerBuilder, buildScaleFor, setAhead } from '../build/builder';
import { forgetAdjusted } from '../build/imageSources';
import { buildBytes } from '../build/pastBuilds';
import { getPiecePool } from '../build/worker/pool';
import { log } from '../diag/log';
import { useStore } from '../state/store';
import { clearMark, mayWorkAhead, setMark } from './aheadMark';

/** Pieces and decoded pictures together; a card that needs more has the rest made when it is opened. */
export const MAX_AHEAD_BYTES = 256e6;
export const MAX_AHEAD_LAYERS = 150;
/** The first picture has to be on the screen by then, or nothing is made ahead (a first start on a slow computer takes half of it). */
const SEEN_MS = 60_000;
/** What was made and not asked for when the card opened goes after this. */
const LEFT_OVER_MS = 10_000;

export interface AheadCard {
  /** This card as it is now: another one once it has been worked on. */
  key: string;
  read(signal: AbortSignal): Promise<{ project: Project; pictures: [AssetMeta, Blob][] } | null>;
  /** The card alone, where it is at hand without reading. */
  card?(): Project;
}

interface Work {
  ctl: AbortController;
  builder: LayerBuilder | null;
  /** It was said yes to: nothing new is begun, what is being made is waited for. */
  opening: boolean;
  images: Set<string>;
  off: () => void;
}
let work: Work | null = null;

/** For tests and measuring. */
export const aheadState = { layers: 0, made: 0, bytes: 0, ms: 0, state: 'none' as 'none' | 'waiting' | 'working' | 'ready' | 'opened' | 'gone' | 'not' };

// ---- the work --------------------------------------------------------------------------------

const frame = (): Promise<void> => new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
/** The page has nothing better to do. */
const idle = (): Promise<void> => new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 500 }) : setTimeout(r, 0)));

/** The first picture is on the screen, whole, and the question with it. */
async function seen(engine: { getStatus(): { warming: boolean; building: number }; onFrame(fn: () => void): () => void; hasDrawn(): boolean }, signal: AbortSignal): Promise<boolean> {
  const there = (): boolean => engine.hasDrawn() && !engine.getStatus().warming && !engine.getStatus().building;
  if (!there()) {
    const ok = await new Promise<boolean>((res) => {
      const end = (v: boolean): void => {
        off();
        clearTimeout(timer);
        res(v);
      };
      const off = engine.onFrame(() => there() && end(true));
      const timer = setTimeout(() => end(false), SEEN_MS);
      signal.addEventListener('abort', () => end(false), { once: true });
    });
    if (!ok) return false;
  }
  await frame();
  await frame();
  await idle();
  return !signal.aborted;
}

const picturesOf = (l: Layer): string[] => {
  const ids = l.kind === 'image' ? [l.sourceAssetId, l.maskAssetId, l.paintSubject?.mask] : l.kind === 'shape' && l.fill.kind === 'image' ? [l.fill.assetId] : [];
  return ids.filter((id): id is string => !!id);
};

/** Bytes that a finished piece takes for each of its pixels, roughly: colour, heights, glue and the kept cut. */
const BYTES_PER_PX = 40;
/** What the pieces of `l` are likely to take (lettering and craft things are small: counted when they are made). */
const expectedBytes = (l: Layer): number => {
  const k = buildScaleFor(l) ** 2 * BYTES_PER_PX;
  return l.kind === 'image' ? l.crop.w * l.crop.h * l.sourceScale ** 2 * k : l.kind === 'shape' ? l.width * l.height * k : 0;
};

/** Makes the pieces of `card`, as long as the question about it stands. */
export function workAhead(card: AheadCard): void {
  if (work) return;
  const first = useStore.getState();
  const w: Work = {
    ctl: new AbortController(),
    builder: null,
    opening: false,
    images: new Set(),
    // (anything else begun: this card is not waited for any more)
    off: useStore.subscribe((s) => {
      if (!w.opening && (s.project !== first.project || s.loaded.seq !== first.loaded.seq)) letGo();
    }),
  };
  work = w;
  Object.assign(aheadState, { layers: 0, made: 0, bytes: 0, ms: 0, state: 'waiting' });
  void run(w, card).then(
    (done) => {
      clearMark();
      if (work !== w) return;
      if (!done && !w.opening) {
        letGo();
        aheadState.state = 'not';
      } else if (!w.opening) aheadState.state = 'ready';
    },
    (e) => {
      clearMark();
      if (work !== w) return;
      log.info('app', `nothing was made ahead for the card that is asked about: ${(e as Error).message}`);
      if (!w.opening) letGo();
      aheadState.state = 'not';
    },
  );
}

async function run(w: Work, card: AheadCard): Promise<boolean> {
  const { signal } = w.ctl;
  const stop = (): boolean => signal.aborted || w.opening;
  if (!(await mayWorkAhead(card.key))) {
    log.info('app', 'nothing is made ahead for the card that is asked about: the last start ended in a crash, or the program was stopped during that work');
    return false;
  }
  const { engine, layersToBuild } = await import('../engine/Engine');
  // (its drawing programs: seconds in a browser that makes them for the first time, and they are made beside the page. So at once, not when the empty card is seen, and all the more where yes was said already)
  if (card.card && !signal.aborted) (told = true), engine.expectCard(card.card);
  if (!(await seen(engine, signal)) || stop()) return false;
  // (without workers the pieces are cut on the page's own thread: the question would not answer)
  const pool = getPiecePool();
  if (!pool) return false;
  const t0 = performance.now();
  // (nothing can be remembered in this browser: a card that kills the program would do so at every start)
  if (!(await setMark(card.key)) || stop()) return false;
  aheadState.state = 'working';
  const got = await card.read(signal);
  if (!got || stop()) return false;
  const { project } = got;
  if (!card.card) engine.expectCard(() => project);
  engine.foreseeCard(project);
  const pictures = new Map(got.pictures.map((p) => [p[0].id, p]));
  const layers = layersToBuild(project).slice(0, MAX_AHEAD_LAYERS);
  aheadState.layers = layers.length;
  const builder = (w.builder = new LayerBuilder({ pastBytes: 2 * MAX_AHEAD_BYTES, quickLooks: false, inSlices: true }));
  setAhead(builder);
  const running = new Set<Promise<void>>();
  let tooLarge = 0;
  for (const l of layers) {
    // never more at a time than there are workers, and each begun while the page rests
    while (running.size >= pool.size) await Promise.race(running);
    await idle();
    if (stop()) break;
    const fresh = picturesOf(l).filter((id) => !w.images.has(id) && pictures.has(id));
    const size = expectedBytes(l);
    const bytes = size + fresh.reduce((n, id) => n + pictures.get(id)![0].width * pictures.get(id)![0].height * 4, 0);
    if (aheadState.bytes + bytes > MAX_AHEAD_BYTES) {
      tooLarge++;
      continue;
    }
    aheadState.bytes += bytes;
    for (const id of fresh) w.images.add(id);
    lendAssets(fresh.map((id) => pictures.get(id)!));
    const one = builder.ensure(project, l).then((built) => {
      running.delete(one);
      if (signal.aborted) return;
      aheadState.bytes -= size;
      if (!built) return;
      aheadState.made++;
      aheadState.bytes += buildBytes(built);
    });
    running.add(one);
  }
  await Promise.all(running);
  if (tooLarge) log.info('app', `made ahead for the card that is asked about: ${aheadState.made} of ${layers.length} layers; ${tooLarge} are too large for that`);
  aheadState.ms = performance.now() - t0;
  return !signal.aborted;
}

let told = false;
/** The drawing programs of the card that was said yes to are begun, if nobody has said so yet: a press in the moment the question comes is before all of this. */
export function tellEngine(card: () => Project): void {
  if (told) return;
  told = true;
  void import('../engine/Engine').then(({ engine }) => engine.expectCard(card)).catch(() => {});
}

/** The answer is yes: the card is being opened, and takes what is made and what is being made. */
export function openingNow(): void {
  const w = work;
  if (!w || w.opening) return;
  w.opening = true;
  aheadState.state = 'opened';
  clearMark(); // (a crash from here on is one of opening the card, diag/startup.ts)
  if (!w.builder) return drop(w);
  setTimeout(() => drop(w), LEFT_OVER_MS);
}

/** The answer is no, or something else was begun: the work stops, pieces and pictures go. */
export function letGo(): void {
  if (work) drop(work);
}

function drop(w: Work): void {
  if (work !== w) return;
  work = null;
  w.off();
  w.ctl.abort();
  clearMark();
  setAhead(null);
  w.builder?.clear();
  w.builder = null;
  endLoan(!w.opening);
  if (w.opening) return;
  forgetAdjusted(w.images);
  getPiecePool()?.forgetPictures();
  Object.assign(aheadState, { layers: 0, made: 0, bytes: 0, state: 'gone' });
}
