/**
 * The small pictures of the page strip: real renders of each page, made when the browser is idle, one at a time, on an
 * offscreen engine of their own (the one the History hover preview uses). A page is rendered again only when something
 * that shows on it changed, and never while it is being changed: the work waits for a pause.
 */
import { useEffect, useRef, useState } from 'react';
import { flatPage, overLayers } from '../../model/overPage';
import { PAGE_IDS, PAGE_MARKS, pageContent, switchPage, type PageId } from '../../model/pages';
import type { Project } from '../../model/types';
import { log } from '../../diag/log';
import { useStore } from '../../state/store';
import { createLivePreviewEngine } from '../panels/historyEngine';
import { flat } from './savePages';

/** Twice the size on screen, so it stays crisp. */
const RENDER_WIDTH = 96;
const PAUSE_MS = 900;

const ids = new WeakMap<object, number>();
let nextId = 1;
const idOf = (o: object | undefined): number => {
  if (!o) return 0;
  let n = ids.get(o);
  if (!n) ids.set(o, (n = nextId++));
  return n;
};

/** Changes when the picture of `page` would. */
export function thumbKey(p: Project, page: PageId): string {
  const c = pageContent(p, page);
  const f = c.face;
  const bg = p.background;
  return [
    // (a page nobody has touched has no list of its own: it is given a new empty one whenever it is asked for, and counted as changed by that. All four pictures were made again after every change of one)
    c.layers.length ? idOf(c.layers) : 0, ...overLayers(switchPage(p, page)).map(idOf), idOf(c.groups), ...PAGE_MARKS.map((k) => idOf(c[k])), f.color, f.imageAssetId, f.imageZoom, idOf(f.imageOffset as object | undefined),
    idOf(bg.paper), bg.edge, idOf(bg.shape), idOf(p.lighting), idOf(p.finish), p.styleId, idOf(p.pieceDefaults), idOf(p.canvas), idOf(p.crease),
  ].join('|');
}

export type Thumbs = Partial<Record<PageId, ImageBitmap>>;

/** (it listens to the card beside React: a change only puts the work off, and only a new picture is drawn) */
export function usePageThumbs(): Thumbs {
  const [thumbs, setThumbs] = useState<Thumbs>({});
  const made = useRef<Partial<Record<PageId, string>>>({});
  const engine = useRef<ReturnType<typeof createLivePreviewEngine> | null>(null);
  const failed = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => () => {
    // (after the job in hand: disposing under it would make it fail)
    void queue.current.then(() => {
      engine.current?.dispose();
      engine.current = null;
      made.current = {};
    });
  }, []);

  useEffect(() => {
    let stop = (): void => {};
    const follow = (project: Project): void => {
      stop();
      stop = () => {};
      if (!project.opening || failed.current) return;
      let stale = false;
      const idle = () => new Promise<void>((done) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => done(), { timeout: 2000 }) : setTimeout(done, 50)));
      const timer = setTimeout(() => {
        queue.current = queue.current.then(async () => {
          for (const page of PAGE_IDS) {
            if (stale || failed.current) return;
            const key = thumbKey(project, page);
            if (made.current[page] === key) continue;
            await idle();
            if (stale) return;
            try {
              engine.current ??= createLivePreviewEngine(false); // (each page is drawn once, and its pieces are as many as the card's own)
              const bmp = await engine.current.render(flat(flatPage(project, page)), RENDER_WIDTH);
              made.current[page] = key;
              setThumbs((t) => ({ ...t, [page]: bmp }));
            } catch (e) {
              // no WebGL2 or a compile error: the strip shows the plain face colour
              failed.current = true;
              log.warn('ui', `page pictures unavailable: ${e instanceof Error ? e.message : String(e)}`);
            }
          }
        });
      }, PAUSE_MS);
      stop = () => {
        stale = true;
        clearTimeout(timer);
      };
    };
    follow(useStore.getState().project);
    const off = useStore.subscribe((s, was) => s.project !== was.project && follow(s.project));
    return () => {
      off();
      stop();
    };
  }, []);

  return thumbs;
}
