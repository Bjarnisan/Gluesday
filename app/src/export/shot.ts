/** One render of a card, as it is on screen or as ink on paper (bare.ts). */
import { straightEdge } from '../crumple/record';
import type { OrbitShot } from '../engine/renderModes';
import { beyondCard } from '../model/cardShapes';
import type { Project } from '../model/types';
import { blankCard, isWhiteCard, seeThrough, whiten } from './bare';
import { hasHoles } from '../model/burn';
import type { Ring } from '../geometry/polygon';
import { cutRings } from './outline';
import { trace } from './outlineDraw';
import { onEngine } from './engineFor';
import { fillOut } from './outline';
import { behindEdit } from './through';

const render = async (project: Project, scale: number, tilted?: OrbitShot | null) => {
  // (made before the engine is taken: it has one of its own)
  const edit = await behindEdit(project, Math.round(project.canvas.widthPx * Math.max(1, scale)));
  return onEngine(project, (e) => e.exportPng(scale, 'final', project, tilted, edit));
};

/** A line round a hole that is to be cut out, mm wide. */
const HOLE_LINE_MM = 0.25;

/** The card as the render has it, but with one even colour behind its holes. */
async function over(project: Project, scale: number, colour: string): Promise<ImageBitmap> {
  const c = new OffscreenCanvas(4, 4), g = c.getContext('2d')!;
  g.fillStyle = colour;
  g.fillRect(0, 0, 4, 4);
  const behind = c.transferToImageBitmap();
  return createImageBitmap(await onEngine(project, (e) => e.exportPng(scale, 'final', project, null, (input) => ({ ...input, underImage: behind }))));
}

/**
 * Holes in the card itself, burnt or punched, on paper: nothing is printed inside them (they are to be cut out), their rim is.
 * Gives the picture to print with (black behind the holes, so that a pin prick stays a dot to prick) and the outlines of the
 * holes that can be cut. Null: there is no hole to see through, or the file is see-through there already (export/outline.ts).
 */
async function holesOf(project: Project, scale: number): Promise<{ png: Blob; rings: Ring[] } | null> {
  if (!(project.pokes || (project.burn && hasHoles(project.burn)))) return null;
  const room = beyondCard(project);
  if (room && !room.edge) return null;
  const [white, black] = [await over(project, scale, '#ffffff'), await over(project, scale, '#000000')];
  const { width, height } = black;
  const read = (img: ImageBitmap) => {
    const g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, width, height);
    return g.getImageData(0, 0, width, height);
  };
  const dark = read(black);
  const mask = seeThrough(read(white).data, dark.data);
  white.close();
  black.close();
  const c = new OffscreenCanvas(width, height);
  c.getContext('2d')!.putImageData(dark, 0, 0);
  return { png: await c.convertToBlob({ type: 'image/png' }), rings: cutRings({ data: mask, width, height }, (scale * project.canvas.dpi) / 25.4) };
}

/** Leaves the holes unprinted; `line`: with the line to cut along. */
function openHoles(c: OffscreenCanvasRenderingContext2D, rings: readonly Ring[], line: boolean, pxPerMm: number): void {
  trace(c, rings);
  c.fillStyle = '#ffffff';
  c.fill('evenodd');
  if (!line) return;
  c.strokeStyle = '#555555';
  c.lineJoin = 'round';
  c.lineWidth = Math.max(1, HOLE_LINE_MM * pxPerMm);
  c.stroke();
}

/**
 * `forPrinter`: a white card is left as bare paper, and holes are left unprinted ('line': with a line to cut them out along).
 * `tilted`: seen from the side, as on screen.
 */
export async function shoot(project: Project, scale: number, forPrinter: boolean | 'line', tilted?: OrbitShot | null): Promise<Blob> {
  // (on paper the card is ink on another sheet, which has a shape of its own)
  if (forPrinter) project = { ...straightEdge(project), finish: { ...project.finish, pressed: true } };
  const holes = forPrinter ? await holesOf(project, scale) : null;
  const png = holes ? holes.png : await render(project, scale, tilted);
  const pxPerMm = (scale * project.canvas.dpi) / 25.4;
  if (!forPrinter || !isWhiteCard(project.background.color)) {
    if (!holes) return png;
    const img = await createImageBitmap(png), c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    img.close();
    openHoles(g, holes.rings, forPrinter === 'line', pxPerMm);
    return c.convertToBlob({ type: 'image/png' });
  }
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
  if (holes) openHoles(c, holes.rings, forPrinter === 'line', pxPerMm);
  return c.canvas.convertToBlob({ type: 'image/png' });
}
