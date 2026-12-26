/**
 * The pictures of a moving card. The card is rendered by the program's own renderer: once without what moves, and once for each
 * thing that moves, which is then cut out along its real cut edge. What comes back is plain pictures and measures (player.ts).
 */
import { engine, layerMatrix, type Engine } from '../engine/Engine';
import { createOffscreenEngine, type OffscreenEngine } from '../engine/offscreen';
import { workingView } from '../engine/workingView';
import { pieceSides } from '../build/pieceColour';
import { asCut, asRectangle, asStraight } from '../model/cardShapes';
import { exportSize } from '../render/capture/caps';
import { mat3Apply } from '../render/glkit';
import { lightVector } from '../fx/overlay/paint';
import { captureFor, withCapture } from '../model/capture';
import { candleLit, candleOut, isOfTheCard } from '../model/candle';
import { groupIndex } from '../model/groups';
import { isPins } from '../craftbox/pins';
import type { ID, Layer, PaperTypeId, Project, RGB, RGB3, Vec2 } from '../model/types';
import { resolvePrintMode } from '../render/Renderer';
import { punchPart } from './burnt';
import { apply, gain, inv, mul, scaling, type Mat } from './frames';
import type { Box } from './make';
import type { PartConfig, PlayerConfig } from './player';
import { boxOfRings, isThere, resolveMechanisms, type Geo, type Mech, type Resolved } from './resolve';
import { mechConfigs, skillOf } from './left';
import { STILL_PARTS } from './tag';

export interface Art {
  config: PlayerConfig;
  /** Picture 0 = the card without what moves. */
  pictures: OffscreenCanvas[];
  resolved: Resolved;
}

/** The cut pieces as an engine has them. */
export function geoOf(e: Engine, p: Project): Geo {
  const byId = new Map(p.layers.map((l) => [l.id, l]));
  return {
    rings(id) {
      const l = byId.get(id);
      if (!l || l.kind === 'glitter') return null;
      const built = e.builder.latest(id);
      if (l.kind === 'tape' || l.kind === 'glue' || l.kind === 'craft') {
        const r = e.outlines(id) as Vec2[][];
        return r.length ? r.map((ring) => [ring]) : null;
      }
      if (!built) return null;
      const m = layerMatrix(l, built);
      return built.pieces.map((pc) => pc.rings.map((ring) => ring.map(([x, y]) => mat3Apply(m, x, y) as Vec2)));
    },
  };
}

/** The mechanisms of the card on screen. */
export const readCard = (p: Project): Resolved => resolveMechanisms(p, geoOf(engine, p));

let spare: { off: OffscreenEngine; mode: string } | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Gives the memory of the second engine back. */
export function releaseMechEngine(): void {
  void queue.then(() => {
    spare?.off.dispose();
    spare = null;
  });
}

/**
 * The engine that draws the pictures: the one on screen when it has cut exactly these pieces. Ray tracing would take far too long
 * for a part that is about to move, so there the pictures come from a second, standard engine.
 */
async function withEngine<T>(p: Project, fn: (e: Engine) => Promise<T>): Promise<T> {
  const live = engine.getProject();
  if (live && live.layers === p.layers && engine.getRenderMode() !== 'raytrace') return fn(engine);
  const mode = engine.getRenderMode() === 'raytrace' ? 'standard' : engine.getRenderMode();
  if (spare && spare.mode !== mode) {
    spare.off.dispose();
    spare = null;
  }
  if (!spare) {
    spare = { off: createOffscreenEngine(), mode };
    spare.off.engine.shapes = true;
    if (mode !== 'standard') await spare.off.follow();
  }
  spare.off.engine.setProject(p);
  await spare.off.engine.whenIdle();
  return fn(spare.off.engine);
}

/** The card as it is drawn for the pictures: everything on it, no table, no camera around it. */
function plain(p: Project, asOnScreen: boolean): Project {
  const gi = groupIndex(p);
  const some = p.layers.some((l) => l.moves?.off && !gi.visible(l));
  const q = some ? { ...p, layers: p.layers.map((l) => (l.moves?.off ? { ...l, visible: true } : l)) } : p;
  if (asOnScreen && !engine.isRenderOn()) return { ...workingView(q) };
  if (asOnScreen) {
    // the card's own camera look, as long as it leaves the card whole and in its place (no frame, no print around it)
    const look: Project = { ...q, finish: { ...q.finish, showSurface: false } };
    const size = exportSize(look, 1);
    if (size.w === q.canvas.widthPx && size.h === q.canvas.heightPx) return look;
  }
  return { ...q, finish: withCapture({ ...q.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 } })) };
}

/** Nothing but a sheet of this paper, as large as the card, lit as the card is: the back of a door is cut from it. */
export function bareSheet(p: Project, type: PaperTypeId, color: RGB): Project {
  const q = candleOut(asRectangle(p)), paper = { ...q.background.paper, type, tint: null, printMode: 'none' as const, wrinkle: 0, aging: 0 };
  return { ...q, layers: [], groups: undefined, burn: undefined, pokes: undefined, pinches: undefined, crease: undefined, spill: undefined, peels: undefined, background: { ...q.background, imageAssetId: null, color, edge: 'clean', paper } };
}

const hexOf = (c: RGB3): RGB => `#${c.map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('')}`;
/** Tape from its sticky side, and what is no paper. By candlelight the side turned to the room is this much darker. */
const TAPE_BACK = '#e9e4d2', OTHER_BACK = '#efeae0', IN_THE_DARK = '#2e2420';

/** What the player and the pictures need to know before anything is drawn. Pure apart from `Geo`. */
export function layOut(p: Project, geo: Geo, r: Resolved): { base: ID[]; runs: { mech: number; part: string; ids: ID[]; still: boolean }[] } {
  const gi = groupIndex(p);
  const layers = p.layers.filter((l) => isThere(gi, l));
  const boxes = new Map<ID, Box | null>();
  const boxOf = (l: Layer) => {
    if (!boxes.has(l.id)) boxes.set(l.id, boxOfRings(geo.rings(l.id)));
    return boxes.get(l.id)!;
  };
  const near = (l: Layer): boolean => {
    const b = boxOf(l);
    return !!b && r.mechs.some((m) => Math.hypot(Math.max(b.x0 - m.reach.x, 0, m.reach.x - b.x1), Math.max(b.y0 - m.reach.y, 0, m.reach.y - b.y1)) < m.reach.r);
  };
  const base: ID[] = [];
  const runs: { mech: number; part: string; ids: ID[]; still: boolean }[] = [];
  const at = new Map(r.mechs.map((m, i) => [m.id, i]));
  for (const l of layers) {
    if (isOfTheCard(l)) {
      base.push(l.id); // (a hole in the sheet, or glued behind it: never lies over a part that moves)
      continue;
    }
    const c = r.carrier.get(l.id);
    const last = runs[runs.length - 1];
    if (c && !STILL_PARTS.includes(c.part)) {
      const mech = at.get(c.mech)!;
      if (last && !last.still && last.mech === mech && last.part === c.part) last.ids.push(l.id);
      else runs.push({ mech, part: c.part, ids: [l.id], still: false });
    } else if (runs.length && near(l)) {
      if (last?.still) last.ids.push(l.id);
      else runs.push({ mech: -1, part: 'still', ids: [l.id], still: true });
    } else base.push(l.id);
  }
  return { base, runs };
}

export interface ArtOptions {
  /** Picture px per canvas px. */
  scale: number;
  /** As the card looks in the window right now (else as a finished picture). */
  onScreen: boolean;
}

/** Null: nothing on this card moves. */
export async function makeArt(project: Project, o: ArtOptions): Promise<Art | null> {
  const job = queue.then(() => paint(project, o));
  queue = job.catch(() => undefined);
  return job;
}

async function paint(project: Project, o: ArtOptions): Promise<Art | null> {
  // (over the window the pictures have the card's own torn edge; for a film it stays its rectangle)
  const cut = asCut(project), p = plain(o.onScreen ? cut : asStraight(cut), o.onScreen);
  return withEngine(p, async (e) => {
    await e.whenIdle();
    const geo = geoOf(e, p);
    const r = resolveMechanisms(p, geo);
    if (!r.mechs.length) return null;
    const k = p.canvas.dpi / 25.4;
    const { base, runs } = layOut(p, geo, r);
    const byId = new Map(p.layers.map((l) => [l.id, l]));
    const shot = async (ids: readonly ID[]): Promise<ImageBitmap> => {
      // (what is cut out of the card or glued behind it belongs to every picture: by candlelight it shows through the parts too)
      // (and the pin picture's layers: they are what gives a pricked part its own holes, craftbox/pins.ts punctureLayers)
      const want = new Set([...ids, ...p.layers.filter((l) => isOfTheCard(l) || isPins(l)).map((l) => l.id)]);
      return createImageBitmap(await e.exportPng(o.scale, 'final', { ...p, layers: p.layers.filter((l) => want.has(l.id)) }));
    };
    const first = await shot(base);
    const pictures: OffscreenCanvas[] = [copy(first)];
    const S = first.width / p.canvas.widthPx; // picture px per canvas px, as it came out
    first.close();
    const parts: PartConfig[] = [];
    const order: PlayerConfig['order'] = [];
    const toMm = scaling(1 / k);

    for (const run of runs) {
      const m: Mech | null = run.still ? null : r.mechs[run.mech];
      const frame: Mat = m ? m.parts.get(run.part)! : scaling(k);
      const own = run.ids.filter((id) => {
        const t = byId.get(id)?.moves;
        return !!t && !t.on;
      });
      const bmp = await shot(run.ids);
      const front = cutOut(bmp, run.ids, frame, S);
      bmp.close();
      if (!front) continue;
      pictures.push(front.canvas);
      const pic = pictures.length - 1;
      if (!m) {
        order.push({ pic, box: front.box });
        continue;
      }
      const part: PartConfig = { mech: run.mech, part: run.part, m: mul(toMm, frame), box: front.box, pic };
      if (m.kind === 'flap' && own.length) {
        // seen from behind: the backs of what sticks out over its edge, the lowest nearest, and the door's own paper before them all
        const c = new OffscreenCanvas(front.canvas.width, front.canvas.height), x = c.getContext('2d')!;
        for (const id of [...run.ids.filter((q) => !own.includes(q)).reverse(), ...own]) {
          const l = byId.get(id)!, piece = l.kind === 'tape' ? undefined : e.builder.latest(id)?.pieces[0];
          const colour = piece ? hexOf(pieceSides(l, piece, resolvePrintMode(piece.look.paper, piece.paper)).back) : l.kind === 'tape' ? TAPE_BACK : OTHER_BACK;
          const sheet = piece && own.includes(id) ? await createImageBitmap(await e.exportPng(o.scale, 'final', bareSheet(p, piece.paper.id, colour))) : null;
          const side = cutOut(sheet, [id], frame, S, front.box, colour);
          sheet?.close();
          if (side) x.drawImage(side.canvas, 0, 0);
        }
        if (candleLit(p)) {
          x.globalCompositeOperation = 'source-atop';
          x.fillStyle = `${IN_THE_DARK}d0`;
          x.fillRect(0, 0, c.width, c.height);
        }
        pictures.push(c);
        part.back = pictures.length - 1;
      }
      parts.push(part);
      order.push({ part: parts.length - 1 });
    }

    const { azimuthDeg, elevationDeg } = p.lighting;
    const light = lightVector(azimuthDeg, Math.max(38, elevationDeg));
    const config: PlayerConfig = {
      v: 1,
      w: p.canvas.widthPx / k,
      h: p.canvas.heightPx / k,
      skill: skillOf(p, r),
      light,
      order,
      parts,
      mechs: mechConfigs(r, k),
    };
    return { config, pictures, resolved: r };

    /** The pieces cut out of a picture of the whole card, laid straight in their own frame. `plain`: their colour where the picture has nothing. */
    function cutOut(img: ImageBitmap | null, ids: readonly ID[], frame: Mat, s: number, box?: [number, number, number, number], plain?: RGB): { canvas: OffscreenCanvas; box: [number, number, number, number] } | null {
      const back = inv(frame);
      const shapes = ids.flatMap((id) => geo.rings(id) ?? []);
      const b = boxOfRings(shapes.map((piece) => piece.map((ring) => ring.map((q) => apply(back, q)))));
      if (!b) return null;
      const ppm = gain(frame) * s;
      const pad = 1.5 / ppm;
      const [x, y, w, h] = box ?? [b.x0 - pad, b.y0 - pad, b.x1 - b.x0 + 2 * pad, b.y1 - b.y0 + 2 * pad];
      const c = new OffscreenCanvas(Math.max(1, Math.round(w * ppm)), Math.max(1, Math.round(h * ppm)));
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      // canvas px -> this picture's px
      const m = mul(mul(scaling(ppm), [1, 0, 0, 1, -x, -y]), back);
      g.setTransform(...m);
      g.fillStyle = plain ?? '#000';
      for (const piece of shapes) {
        g.beginPath();
        for (const ring of piece) {
          ring.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
          g.closePath();
        }
        g.fill('evenodd');
      }
      g.globalCompositeOperation = plain ? 'source-atop' : 'source-in';
      g.setTransform(...mul(m, scaling(1 / s)));
      if (img) g.drawImage(img, 0, 0);
      punchPart(g, ids.flatMap((id) => byId.get(id) ?? []), m, project.canvas.dpi / 25.4);
      return { canvas: c, box: [x, y, w, h] };
    }
  });
}

function copy(b: ImageBitmap): OffscreenCanvas {
  const c = new OffscreenCanvas(b.width, b.height);
  c.getContext('2d')!.drawImage(b, 0, 0);
  return c;
}

