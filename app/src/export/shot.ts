/** One render of a card, as it is on screen or as ink on paper (bare.ts). */
import { straightEdge } from '../crumple/record';
import type { OrbitShot } from '../engine/renderModes';
import type { Project } from '../model/types';
import { blankCard, isWhiteCard, whiten } from './bare';
import { onEngine } from './engineFor';

const render = (project: Project, scale: number, tilted?: OrbitShot | null) => onEngine(project, (e) => e.exportPng(scale, 'final', project, tilted));

/** `forPrinter`: a white card is left as bare paper. `tilted`: seen from the side, as on screen. */
export async function shoot(project: Project, scale: number, forPrinter: boolean, tilted?: OrbitShot | null): Promise<Blob> {
  // (on paper the card is ink on another sheet, which has a shape of its own)
  if (forPrinter) project = { ...straightEdge(project), finish: { ...project.finish, pressed: true } };
  const png = await render(project, scale, tilted);
  if (!forPrinter || !isWhiteCard(project.background.color)) return png;
  const [pic, ref] = [await createImageBitmap(png), await createImageBitmap(await render(blankCard(project), scale))];
  const { width: w, height: h } = pic;
  const canvas = (cw: number, ch: number) => new OffscreenCanvas(cw, ch).getContext('2d', { willReadFrequently: true })!;
  const read = (img: CanvasImageSource) => {
    const c = canvas(w, h);
    c.drawImage(img, 0, 0, w, h);
    return c.getImageData(0, 0, w, h);
  };
  // the light alone: the blank card made very small and large again
  const small = canvas(Math.max(1, w >> 5), Math.max(1, h >> 5));
  small.imageSmoothingQuality = 'high';
  small.drawImage(ref, 0, 0, small.canvas.width, small.canvas.height);
  const out = read(pic);
  whiten(out.data, read(ref).data, read(small.canvas).data);
  pic.close();
  ref.close();
  const c = canvas(w, h);
  c.putImageData(out, 0, 0);
  return c.canvas.convertToBlob({ type: 'image/png' });
}
