/** "A card they can move": the whole file, made when the button is pressed. Loaded only then. */
import { engine } from '../../engine/Engine';
import type { Project } from '../../model/types';
import { geoOf, makeArt, releaseMechEngine } from '../art';
import { packHands } from '../../hands/packed';
import { mul, scaling, shift } from '../frames';
import { HOLDS } from '../hold';
import { Player } from '../player';
import { stoppedBy } from '../stopped';
import { allShut } from '../work';
import { buildMovingPage, MOVING_FILE } from './page';

/** The size the file should stay under. */
export const SIZE_GOAL = 3e6;
/** Longest side of the card in px, and how much the pictures are pressed: tried in turn until the file is small enough. */
const STEPS: readonly [number, number][] = [[1800, 0.9], [1600, 0.85], [1350, 0.8], [1100, 0.75]];

async function address(c: OffscreenCanvas, type: 'image/jpeg' | 'image/webp', quality: number, share = 1): Promise<string> {
  let from = c;
  if (share < 1) {
    from = new OffscreenCanvas(Math.max(1, Math.round(c.width * share)), Math.max(1, Math.round(c.height * share)));
    const g = from.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, from.width, from.height);
  }
  const blob = await from.convertToBlob({ type, quality });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  // (a browser that cannot write webp makes a png)
  return `data:${blob.type === 'image/webp' || blob.type === 'image/jpeg' ? blob.type : 'image/png'};base64,${btoa(s)}`;
}

/** The card at rest, as one picture. */
function stillOf(player: Player, long: number): OffscreenCanvas {
  const { w, h } = player.c;
  const k = long / Math.max(w, h);
  const c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k));
  player.draw(c.getContext('2d')!, mul(shift(0, 0), scaling(k)));
  return c;
}


export async function makeMovingCard(project: Project): Promise<{ blob: Blob; file: string }> {
  const page = await import('virtual:mech-page');
  await engine.whenIdle();
  const p = allShut(project, geoOf(engine, project));
  const long = Math.max(p.canvas.widthPx, p.canvas.heightPx);
  const art = await makeArt(p, { scale: Math.min(1, STEPS[0][0] / long), onScreen: false });
  releaseMechEngine();
  if (!art) {
    const unburnt = { ...p, burn: undefined, layers: p.layers.map((l) => ({ ...l, burn: undefined })) };
    const burnt = stoppedBy(unburnt, p).ids.length > 0, whole = { ...unburnt, pokes: undefined, layers: unburnt.layers.map((l) => ({ ...l, pokes: undefined })) };
    if (!burnt && stoppedBy(whole, p).ids.length) throw new Error('There is a hole where something that should move is held, so it no longer moves. Undo brings it back');
    throw new Error(burnt ? 'What should move on this card is burnt, so it no longer moves. Undo brings it back' : 'Nothing on this card moves yet');
  }
  const had = Math.max(art.pictures[0].width, art.pictures[0].height);
  const still = stillOf(new Player(art.config, art.pictures, (w, h) => new OffscreenCanvas(w, h)), 1000);
  const hands = await packHands(p, ...art.config.mechs.map((m) => HOLDS[m.kind]));
  let html = '';
  for (const [side, quality] of STEPS) {
    const share = Math.min(1, side / had);
    const pics = await Promise.all(art.pictures.map((c, i) => address(c, i ? 'image/webp' : 'image/jpeg', quality, share)));
    html = buildMovingPage(art.config, pics, await address(still, 'image/jpeg', 0.8), page, hands);
    if (html.length < SIZE_GOAL) break;
  }
  return { blob: new Blob([html], { type: 'text/html' }), file: MOVING_FILE };
}
