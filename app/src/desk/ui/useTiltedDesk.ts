/** Hands the desk to the 3D renderer while the card is tilted (ViewState.desk), and takes it back when it is not. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { engine } from '../../engine/Engine';
import { getAssetBlob } from '../../assets/assetStore';
import type { HandSheet, ID } from '../../model/types';
import { lyingOf } from '../../papermill/lie';
import { sheetsOf } from '../../papermill/sheets';
import { setLaid } from '../../papermill/tilted';
import { paint } from '../../papermill/ui/DeskPaper';
import { useStore } from '../../state/store';
import { useRenderMode } from '../../state/renderMode';
import { onLanded, withoutFlying } from '../flying';
import type { Desk, DeskScene } from '../types';
import { IDLE, runInSteps, SOON, type StepJob } from '../../util/stepRunner';
import { onDeskWanted } from '../ready';
import type { DeskTop } from '../top';
import { deskTopSteps, type LyingSheet } from './deskTop';
import { deskViewOf } from './DeskLayer';
import type { PictureSource } from './paint2d';

let made = 0;
const painted = new WeakMap<HandSheet, HTMLCanvasElement>();
function pictureOfSheet(s: HandSheet): HTMLCanvasElement {
  let c = painted.get(s);
  if (!c) {
    c = document.createElement('canvas');
    paint(c, s);
    painted.set(s, c);
  }
  return c;
}

/**
 * The pictures printed on the scraps, as copies of its own. (The desk is read back from its canvas, and a browser that has drawn a picture
 * on such a canvas samples that picture a little differently ever after: the straight-down view, which shares the originals, would change.)
 */
const copies = new Map<ID, ImageBitmap | 'loading' | null>();
const copyOf = (redraw: () => void): PictureSource => (id) => {
  const hit = copies.get(id);
  if (hit !== undefined) return hit === 'loading' ? null : hit;
  copies.set(id, 'loading');
  Promise.resolve(getAssetBlob(id)).then((b) => createImageBitmap(b!)).then(
    (b) => {
      // (straight again before it came)
      if (!copies.has(id)) return b.close();
      copies.set(id, b);
      redraw();
    },
    () => (copies.set(id, null), redraw()), // (not in this card: blank paper)
  );
  return null;
};
function dropCopies(): void {
  copies.forEach((b) => b !== 'loading' && b?.close());
  copies.clear();
}

const setDeskComing = (on: boolean): void => useRenderMode.getState().setDeskComing(on);

/** A desk that is painted within this is not waited for, ms. */
const AT_ONCE_MS = 12;
/** All that the desk is made from. */
interface Made { of: readonly unknown[]; top: DeskTop | null; lying: LyingSheet[] }
const sameOf = (a: readonly unknown[], b: readonly unknown[]): boolean => a.every((v, i) => v === b[i]);

/**
 * The desk is painted in steps behind the picture, and the one that is there stays until the next has come. One at a time: when a whole card is cut anew its
 * scraps come down one after the other, over a hundred, and the desk was painted again in one go for each. What changes meanwhile comes with the next.
 */
export function useTiltedDesk(tilted: boolean, scene: DeskScene, desk: Desk | undefined): void {
  // (something landed, or a picture that was still loading has come)
  const [news, setNews] = useState(0);
  useEffect(() => onLanded(() => setNews((n) => n + 1)), []);
  const sheets = useStore((s) => s.project.sheets);
  const lighting = useStore((s) => s.project.lighting);
  const renderOn = useStore((s) => s.ui.renderOn);
  const now = useRef({ tilted, scene, desk, of: [] as readonly unknown[] }), job = useRef<StepJob<Made> | null>(null), ahead = useRef<{ made: Made | null; tell: (() => void)[] } | null>(null);
  const waits = useRef<(() => void) | null>(null);
  now.current = { tilted, scene, desk, of: [scene, desk, sheets, lighting, renderOn, news] };

  /** Makes the desk as it is now, and again if it has changed by then. */
  const begin = useCallback((): void => {
    if (job.current) return;
    // (the table that is there stays while pieces are still being made: each of them lets other scraps fall, and a table takes seconds to paint. It was painted
    // for every one, and the pieces themselves waited behind it)
    const there = now.current.tilted && !!engine.getView().desk;
    if (there && engine.builder.isBusy()) return void (waits.current ??= engine.builder.onStatus(() => {
      if (engine.builder.isBusy()) return;
      waits.current?.();
      waits.current = null;
      if (now.current.tilted) begin();
    }));
    const { scene, desk, of } = now.current, picture = copyOf(() => setNews((n) => n + 1));
    // (all prints are there before anything is laid: no scrap is blank first. When one comes this is asked again)
    const prints = scene.scraps.flatMap((s) => s.paper.pic?.a ?? []);
    prints.forEach(picture);
    if (prints.some((id) => copies.get(id) === 'loading')) return;
    const { project, ui } = useStore.getState();
    const size = { w: window.innerWidth, h: window.innerHeight }, el = document.querySelector('.viewport-canvas')?.parentElement;
    if (el) Object.assign(size, { w: el.clientWidth, h: el.clientHeight });
    const view = { zoom: ui.zoom, panX: ui.panX, panY: ui.panY, dpi: project.canvas.dpi, cardW: project.canvas.widthPx };
    const lying = sheetsOf(project).map((s, i): LyingSheet => ({ ...lyingOf(s, i, view, size), picture: pictureOfSheet(s) }));
    const { light } = deskViewOf(project, ui, size, 1, renderOn), steps = deskTopSteps(`desk${++made}`, withoutFlying(scene, desk?.events), lying, light.dir, picture);
    // (a few scraps are there at once)
    for (const t0 = performance.now(); performance.now() - t0 < AT_ONCE_MS; ) {
      const r = steps.next();
      if (r.done) return came({ of, top: r.value, lying });
    }
    const mine = (job.current = runInSteps((function* () { return { of, top: yield* steps, lying }; })(), { urgency: there ? IDLE : SOON }));
    void mine.done.then((m) => {
      if (job.current !== mine) return;
      job.current = null;
      if (m) came(m);
    }, (e: unknown) => {
      if (job.current !== mine) return;
      job.current = null;
      console.error('[desk] what lies on the table, for the look from the side', e);
      came({ of, top: null, lying });
    });
  }, [renderOn]);
  const came = (m: Made): void => {
    const { tilted, of } = now.current;
    if (tilted) show(m);
    else if (ahead.current) {
      if (sameOf(m.of, of)) (ahead.current.made = m), ahead.current.tell.splice(0).forEach((f) => f());
    } else return;
    if (!sameOf(m.of, of)) begin();
  };
  const show = (m: Made): void => {
    setLaid(m.lying);
    engine.setView({ desk: m.top ?? undefined });
    setDeskComing(false);
  };

  useEffect(() => {
    onDeskWanted(() => new Promise((ready) => {
      ahead.current ??= { made: null, tell: [] };
      if (now.current.tilted || (ahead.current.made && sameOf(ahead.current.made.of, now.current.of))) return ready();
      ahead.current.tell.push(ready);
      begin();
    }));
    return () => {
      onDeskWanted(null);
      job.current?.cancel();
      job.current = null;
      waits.current?.();
      waits.current = null;
      ahead.current?.tell.forEach((f) => f());
      ahead.current = null;
    };
  }, [begin]);

  useLayoutEffect(() => {
    if (!tilted) {
      // (wanted for a look that is about to begin: made ready beside the straight view)
      if (ahead.current) return ahead.current.tell.length ? begin() : undefined;
      job.current?.cancel();
      job.current = null;
      setLaid([]);
      dropCopies();
      setDeskComing(false);
      // (none is there: told all the same, the engine drew the whole card again after every key in a piece with offcuts)
      if (engine.getView().desk) engine.setView({ desk: undefined });
      return;
    }
    const ready = ahead.current?.made;
    ahead.current = null;
    if (ready && sameOf(ready.of, now.current.of)) return show(ready);
    if (!engine.getView().desk) setDeskComing(true);
    begin();
  }, [tilted, scene, desk, sheets, lighting, renderOn, news, begin]);
}
