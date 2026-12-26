/** One render of a card, as it is on screen or as ink on paper (bare.ts). */
import { straightEdge } from '../crumple/record';
import type { OrbitShot } from '../engine/renderModes';
import { beyondCard } from '../model/cardShapes';
import type { Project } from '../model/types';
import { blankCard, isWhiteCard, whiten } from './bare';
import { onEngine } from './engineFor';
import { fillOut } from './outline';
import { behindEdit } from './through';

const render = async (project: Project, scale: number, tilted?: OrbitShot | null) => {
  // (made before the engine is taken: it has one of its own)
  const edit = await behindEdit(project, Math.round(project.canvas.widthPx * Math.max(1, scale)));
  return onEngine(project, (e) => e.exportPng(scale, 'final', project, tilted, edit));
};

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
    // (a card with pieces that stick out has a larger picture than the bare card: that one lies in its middle)
    if (img === ref) c.drawImage(ref, Math.round((w - ref.width) / 2), Math.round((h - ref.height) / 2));
    else c.drawImage(img, 0, 0, w, h);
    return c.getImageData(0, 0, w, h);
  };
  const bare = read(ref);
  // the light alone: the blank card made very small and large again
  const small = canvas(Math.max(1, w >> 5), Math.max(1, h >> 5));
  small.imageSmoothingQuality = 'high';
  const light = canvas(w, h);
  light.putImageData(bare, 0, 0);
  small.drawImage(light.canvas, 0, 0, small.canvas.width, small.canvas.height);
  // beside a card that does not fill its picture the same light goes on: what sticks out there is as bright as on the card
  const beside = !!beyondCard(project);
  if (beside) {
    const s = small.getImageData(0, 0, small.canvas.width, small.canvas.height);
    fillOut(s);
    small.putImageData(s, 0, 0);
  }
  const out = read(pic), smooth = read(small.canvas).data;
  if (beside) for (let i = 0; i < smooth.length; i += 4) if (bare.data[i + 3] < 250) for (let c = i; c < i + 3; c++) bare.data[c] = smooth[c];
  whiten(out.data, bare.data, smooth);
  pic.close();
  ref.close();
  const c = canvas(w, h);
  c.putImageData(out, 0, 0);
  return c.canvas.convertToBlob({ type: 'image/png' });
}
