/** Hands the desk to the 3D renderer while the card is tilted (ViewState.desk), and takes it back when it is not. */
import { useEffect, useLayoutEffect, useState } from 'react';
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
import { makeDeskTop, type LyingSheet } from './deskTop';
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

export function useTiltedDesk(tilted: boolean, scene: DeskScene, desk: Desk | undefined): void {
  // (something landed, or a picture that was still loading has come)
  const [news, setNews] = useState(0);
  useEffect(() => onLanded(() => setNews((n) => n + 1)), []);
  const sheets = useStore((s) => s.project.sheets);
  const lighting = useStore((s) => s.project.lighting);
  const renderOn = useStore((s) => s.ui.renderOn);
  useLayoutEffect(() => {
    if (!tilted) {
      setLaid([]);
      dropCopies();
      setDeskComing(false);
      // (none is there: told all the same, the engine drew the whole card again after every key in a piece with offcuts)
      if (engine.getView().desk) engine.setView({ desk: undefined });
      return;
    }
    const picture = copyOf(() => setNews((n) => n + 1));
    // (all prints are there before anything is laid: no scrap is blank first)
    const prints = scene.scraps.flatMap((s) => s.paper.pic?.a ?? []);
    prints.forEach(picture);
    const coming = prints.some((id) => copies.get(id) === 'loading');
    setDeskComing(coming);
    if (coming) return;
    const { project, ui } = useStore.getState();
    const size = { w: window.innerWidth, h: window.innerHeight }, el = document.querySelector('.viewport-canvas')?.parentElement;
    if (el) Object.assign(size, { w: el.clientWidth, h: el.clientHeight });
    const view = { zoom: ui.zoom, panX: ui.panX, panY: ui.panY, dpi: project.canvas.dpi, cardW: project.canvas.widthPx };
    const lying = sheetsOf(project).map((s, i): LyingSheet => ({ ...lyingOf(s, i, view, size), picture: pictureOfSheet(s) }));
    const { light } = deskViewOf(project, ui, size, 1, renderOn);
    const top = makeDeskTop(`desk${++made}`, withoutFlying(scene, desk?.events), lying, light.dir, picture);
    setLaid(lying);
    engine.setView({ desk: top ?? undefined });
  }, [tilted, scene, desk, sheets, lighting, renderOn, news]);
}
