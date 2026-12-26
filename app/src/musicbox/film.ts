/**
 * The music box film: the card is the instrument. The outlines of its pieces become a tune (tune.ts), punched into a paper
 * strip that runs through a music box kit fitted where the card has least on it (place.ts, scene.ts); each piece lifts a
 * little at its note.
 */
import { redoIfLost, releaseGpu } from '../gpu/loss';
import { table } from '../film/film';
import { filmHands } from '../film/hands';
import { onPage } from '../film/plan';
import { videoSink, type Video } from '../film/sink';
import { engine as liveEngine, type Engine } from '../engine/Engine';
import { cutOut } from '../crumple/record';
import { candleOut, isBehind } from '../model/candle';
import { captureFor, withCapture } from '../model/capture';
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { PAGE_IDS, type PageId } from '../model/pages';
import type { LayerKind, Project } from '../model/types';
import { asCut, asStraight } from '../model/cardShapes';
import { layoutOf } from '../render/capture/caps';
import { cardSkill } from '../sound/filmSound';
import { playBox } from './comb';
import { handsSent } from '../hands/settings';
import { ANGLE, bestSpot, lowCrank, type Busy, type Side, type Spot } from './place';
import { craftOf, knobAt, paintOver, paintUnder, type BoxPose, type Mount } from './scene';
import { compose, cranking, punch, when, type Hole, type Material, type Piece } from './tune';

export interface MusicBoxOptions {
  project: Project;
  /** The side the strip runs in from, where the comb then sits. Left out: where the card has least on it. */
  from?: 'left' | 'right';
  /** Default on. */
  sound?: boolean;
  signal?: AbortSignal;
  onProgress?: (done: number) => void;
  onPose?: (canvas: HTMLCanvasElement, index: number) => void;
  format?: 'auto' | 'webm';
}

export interface MusicBoxResult extends Video {
  frames: number;
  seconds: number;
  ms: number;
  skill: number;
  pieces: number;
  /** Where the box was fitted. */
  spot: Spot;
  /** What sounds when, seconds. */
  notes: { at: number; row: number; wrong: boolean }[];
}

const W = 1280, H = 896, FPS = 30;
/** Photographs are made this much finer than the film. */
const RES = 1.5;

/** The room a card may take with the box on this side: large, with space left outside it for the incoming strip. */
const AREA: Record<Side, { w: number; h: number }> = { right: { w: 850, h: 852 }, left: { w: 850, h: 852 }, bottom: { w: 1100, h: 660 } };

type Pt = [number, number];
interface Shot {
  id: PageId;
  project: Project;
  pieces: Piece[];
  /** Pieces with no outline of their own (writing, glitter): the room they take. They tremble but do not lift. */
  boxed: Set<string>;
  busy: Busy;
}
interface Page extends Shot {
  img: ImageBitmap;
}

const materialOf = (paper: string): Material => (paper === 'foil' || paper === 'tissue' || paper === 'kraft' ? paper : 'card');
/** What must not be covered: the greeting and photographs before coloured shapes. */
const WEIGHT: Partial<Record<LayerKind, number>> = { text: 3, image: 3, craft: 2, shape: 1.4 };

async function shoot(eng: Engine, p: Project, k: number): Promise<ImageBitmap> {
  eng.setProject(p);
  const whole = await createImageBitmap(await eng.exportPng(k * RES));
  const f = layoutOf(p).frameRect;
  const img = await createImageBitmap(whole, Math.max(0, Math.round(-f[0] * k * RES)), Math.max(0, Math.round(-f[1] * k * RES)), Math.round(p.canvas.widthPx * k * RES), Math.round(p.canvas.heightPx * k * RES));
  whole.close();
  return img;
}

/** How much matters where: detail in the picture (a face, a printed background), and the pieces, by what they are. */
function busyMap(img: ImageBitmap, pieces: readonly { ring: Pt[]; weight: number }[]): Busy {
  const w = 100, h = Math.max(20, Math.round((100 * img.height) / img.width));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const light = (i: number): number => (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.6 + d[i * 4 + 2] * 0.1) / 255;
  const v = new Float32Array(w * h);
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x;
      // (the grain of blank paper is not detail)
      v[i] = Math.max(0, Math.min(1, (Math.abs(light(i) - light(i + 1)) + Math.abs(light(i) - light(i + w))) * 5 - 0.1));
    }
  for (const weight of new Set(pieces.map((p) => p.weight))) {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff';
    for (const p of pieces) {
      if (p.weight !== weight) continue;
      g.beginPath();
      p.ring.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * w, y * h));
      g.closePath();
      g.fill();
    }
    const m = g.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) if (m[i * 4 + 3] > 127) v[i] += weight;
  }
  return { w, h, v };
}

async function photograph(eng: Engine, project: Project, id: PageId): Promise<Shot> {
  const real = asStraight(asCut(onPage(project, id)));
  // the card under its own lamp, without the camera effects and the table of its photograph
  const p: Project = cutOut({ ...candleOut(real), finish: withCapture({ ...real.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' })) });
  const cw = p.canvas.widthPx, ch = p.canvas.heightPx;
  const img = await shoot(eng, p, Math.min(400 / cw, 400 / ch));
  const groups = groupIndex(p);
  const pieces: Piece[] = [];
  const weighed: { ring: Pt[]; weight: number }[] = [];
  const boxed = new Set<string>();
  for (const l of p.layers) {
    if (!groups.visible(l) || isBehind(l)) continue;
    let rings: Pt[][] = eng.outlines(l.id).filter((r) => r.length > 2);
    const box = rings.length ? null : eng.layerBounds(l.id);
    // writing, glitter and the like have no outline: the room they take is one
    if (box) rings = [[[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]]];
    const material = materialOf(resolveLook(p, l).paper.type);
    rings.forEach((r, i) => {
      const ring = r.map(([x, y]): Pt => [x / cw, y / ch]);
      pieces.push({ id: `${l.id}:${i}`, material, ring });
      if (box) boxed.add(`${l.id}:${i}`);
      // (a sheet over the whole card is background: it says nothing about where the figure is)
      const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
      if (Math.max(...xs) - Math.min(...xs) < 0.85 || Math.max(...ys) - Math.min(...ys) < 0.85) weighed.push({ ring, weight: WEIGHT[l.kind] ?? 1 });
    });
  }
  const busy = busyMap(img, weighed);
  img.close();
  return { id, project: p, pieces, boxed, busy };
}

const sizeOf = ({ widthPx: cw, heightPx: ch }: Project['canvas']) => (side: Side) => {
  const k = Math.min(AREA[side].w / cw, AREA[side].h / ch);
  return { k, w: Math.round(cw * k), h: Math.round(ch * k) };
};

/** The pages that play, in the order a card is read: front, inside, back. An empty page inside is not turned to. */
async function survey(eng: Engine, project: Project, stop: () => void, each?: (done: number) => void): Promise<Shot[]> {
  const ids: PageId[] = project.opening ? [...PAGE_IDS] : ['front'];
  const shots: Shot[] = [];
  for (const [i, id] of ids.entries()) {
    stop();
    const shot = await photograph(eng, project, id);
    if (shot.pieces.length || id === 'front') shots.push(shot);
    each?.((i + 1) / ids.length);
  }
  return shots;
}

/** An engine of its own for the length of `use`, so the card on screen is not touched. */
async function withEngine<T>(use: (eng: Engine) => Promise<T>): Promise<T> {
  const EngineCtor = liveEngine.constructor as new (opts: { viewport?: boolean }) => Engine;
  const eng = new EngineCtor({ viewport: false });
  const glCanvas = document.createElement('canvas');
  try {
    eng.attach(glCanvas);
    return await use(eng);
  } finally {
    eng.releaseGpu();
    eng.detach();
    releaseGpu(glCanvas);
  }
}

/** Where the box goes when nobody chooses: what the dialog shows as picked. */
export function pickSide(project: Project, signal?: AbortSignal): Promise<Side> {
  return withEngine(async (eng) => {
    const shots = await survey(eng, project, () => signal?.throwIfAborted());
    return bestSpot(shots.map((s) => s.busy), sizeOf(shots[0].project.canvas), undefined, handsSent()).side;
  });
}

export function makeMusicBox(o: MusicBoxOptions): Promise<MusicBoxResult> {
  return redoIfLost('film', () => boxOnce(o), { signal: o.signal });
}

async function boxOnce(o: MusicBoxOptions): Promise<MusicBoxResult> {
  const t0 = performance.now();
  const stop = (): void => {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  };
  const project = o.project;
  const pages: Page[] = [];
  let sink: Awaited<ReturnType<typeof videoSink>> | null = null;
  return withEngine(async (eng) => {
    const shots = await survey(eng, project, stop, (done) => o.onProgress?.(0.08 * done));
    const size = sizeOf(shots[0].project.canvas);
    const spot = bestSpot(shots.map((s) => s.busy), size, o.from, handsSent());
    const card = size(spot.side);
    // the card a little to one side, so the strip can be seen coming in (and going out at the far side)
    const spare = W - card.w;
    const left = Math.round(spot.side === 'right' ? Math.max(24, spare * 0.3) : spot.side === 'left' ? Math.min(W - card.w - 24, spare * 0.7) : spare / 2);
    const top = Math.round(spot.side === 'bottom' ? Math.max(18, (H - card.h - 210) / 2 + 10) : (H - card.h) / 2);
    const mount: Mount = {
      x: spot.side === 'right' ? left + card.w : spot.side === 'left' ? left : left + spot.at * card.w,
      y: spot.side === 'bottom' ? top + card.h : top + spot.at * card.h,
      angle: ANGLE[spot.side],
      under: spot.side === 'bottom' ? card.h : card.w,
      low: lowCrank(spot.side, handsSent()),
    };
    for (const s of shots) {
      stop();
      pages.push({ ...s, img: await shoot(eng, s.project, card.k) });
    }

    const skill = cardSkill(project);
    const tune = compose(pages.map((p) => p.pieces));
    const holes: Hole[] = punch(tune.notes, skill, 4);
    const strip = cranking(tune.end, skill);
    const strikes = holes.map((hole) => ({ at: when(strip, hole.t), hole })).filter((s) => Number.isFinite(s.at));
    const seconds = strip.length / 1000 + 1.8;
    const frames = Math.ceil(seconds * FPS);
    sink = await videoSink(W, H, FPS, o.format, seconds, o.sound ?? true);

    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const g = out.getContext('2d')!;
    const wood = table();
    const craft = craftOf(skill);
    const hands = await filmHands(g, project, skill, (card.k * project.canvas.dpi) / 25.4);
    const at = (i: number): number => strip[Math.min(strip.length - 1, i)];
    const sprites = new Map<string, HTMLCanvasElement>();
    /** A piece lifted off the card: that part of the card's own photograph. */
    const sprite = (page: Page, piece: Piece) => {
      const xs = piece.ring.map((q) => q[0] * card.w), ys = piece.ring.map((q) => q[1] * card.h);
      const x = Math.floor(Math.min(...xs)) - 1, y = Math.floor(Math.min(...ys)) - 1;
      const w = Math.ceil(Math.max(...xs)) + 1 - x, h = Math.ceil(Math.max(...ys)) + 1 - y;
      let c = sprites.get(piece.id);
      if (!c) {
        c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * RES));
        c.height = Math.max(1, Math.round(h * RES));
        const cg = c.getContext('2d')!;
        cg.setTransform(RES, 0, 0, RES, -x * RES, -y * RES);
        cg.beginPath();
        piece.ring.forEach(([u, v], i) => cg[i ? 'lineTo' : 'moveTo'](u * card.w, v * card.h));
        cg.closePath();
        cg.clip();
        cg.drawImage(page.img, 0, 0, card.w, card.h);
        sprites.set(piece.id, c);
      }
      return { c, x, y, w, h };
    };
    /** The thickness of a crumpled card, or one with a shape: its own outline, in the colour of the cut edge. */
    const solids = new Map<PageId, HTMLCanvasElement>();
    const solid = (page: Page): HTMLCanvasElement => {
      let c = solids.get(page.id);
      if (!c) {
        c = document.createElement('canvas');
        c.width = page.img.width;
        c.height = page.img.height;
        const cg = c.getContext('2d')!;
        cg.drawImage(page.img, 0, 0);
        cg.globalCompositeOperation = 'source-in';
        cg.fillStyle = '#cfc6b2';
        cg.fillRect(0, 0, c.width, c.height);
        solids.set(page.id, c);
      }
      return c;
    };
    /** The card stands a little over the table, on the strip: a soft far shadow and its own thickness. */
    const drawCard = (page: Page): void => {
      g.save();
      g.shadowColor = 'rgba(20,8,0,0.5)';
      g.shadowBlur = 30;
      g.shadowOffsetX = 20;
      g.shadowOffsetY = 28;
      if (page.project.crease || page.project.background.shape) g.drawImage(solid(page), left + 3, top + 4, card.w, card.h);
      else {
        g.fillStyle = '#cfc6b2';
        g.fillRect(left + 3, top + 4, card.w, card.h);
      }
      g.restore();
      g.drawImage(page.img, left, top, card.w, card.h);
    };

    let shown = 0;
    for (let f = 0; f < frames; f++) {
      stop();
      const t = f / FPS;
      // what sounds before the middle of this picture is seen in it
      const now = t + 0.5 / FPS;
      const s = at(Math.round(t * 1000));
      const teeth = new Map<number, number>(), hopping = new Map<string, number>();
      for (const k of strikes) {
        const age = now - k.at;
        if (age < 0 || age > 0.4) continue;
        teeth.set(k.hole.row, Math.min(age, teeth.get(k.hole.row) ?? 9));
        for (const id of k.hole.pieces) hopping.set(id, Math.min(age, hopping.get(id) ?? 9));
      }
      const pose: BoxPose = { s, holes, teeth, craft };
      g.drawImage(wood, -4, -4, W + 8, H + 8);
      paintUnder(g, mount, pose);
      // the page being read; it is turned over (hinged at the left) while the strip is between two pages
      let n = 0;
      for (let i = 1; i < pages.length; i++) if (tune.spans[i].slots && s >= tune.spans[i].start - 3) n = i;
      const page = pages[n];
      const coming = n > 0 ? Math.max(0, Math.min(1, (s - (tune.spans[n].start - 3)) / 2.5)) : 1;
      if (coming >= 1) shown = n;
      drawCard(pages[shown]);
      if (coming < 1) {
        const w = card.w * coming * coming * (3 - 2 * coming);
        if (w > 1) g.drawImage(page.img, left, top, w, card.h);
        g.fillStyle = 'rgba(20,8,0,0.25)';
        if (!page.project.background.shape) g.fillRect(left + w, top, 5, card.h);
      } else {
        for (const piece of page.pieces) {
          const age = hopping.get(piece.id);
          if (age === undefined || age > 0.35) continue;
          const k = Math.exp(-age / 0.13), sp = sprite(page, piece), flat = page.boxed.has(piece.id);
          g.save();
          g.translate(left + sp.x + sp.w / 2, top + sp.y + sp.h / 2 - (flat ? 0 : 8 * k));
          // it trembles; a large piece turns less, so that its edge moves no further than a small one's
          g.rotate(Math.sin(age * 55) * 0.035 * k * Math.min(1, 80 / Math.max(sp.w, sp.h)));
          if (!flat) {
            g.shadowColor = `rgba(20,8,0,${0.55 * k})`;
            g.shadowBlur = 8 * k;
            g.shadowOffsetX = 5 * k;
            g.shadowOffsetY = 10 * k;
          }
          g.drawImage(sp.c, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
          g.restore();
        }
      }
      paintOver(g, mount, pose);
      if (hands) {
        // a hand turns the crank: the one on that side, so that its arm does not lie over the card. It lets go when the tune is over
        const [x, y] = knobAt(mount, s), turning = s < strip[strip.length - 1];
        const knob = Array.from({ length: 16 }, (_, i): Pt => [x + 17 * Math.cos(i * 0.3927), y + 17 * Math.sin(i * 0.3927)]);
        const gone = turning ? 1 - Math.min(1, (t + 0.05) / 0.35) : Math.min(1, (t - strip.length / 1000 + 0.05) / 0.3);
        if (gone < 1) hands.hand('tips', x, y, { other: (spot.side === 'left') !== hands.left, under: turning ? [knob] : undefined, away: Math.max(0, gone), lift: 8, tips: true, turn: spot.side === 'left' ? -0.75 : 0.75 });
      }
      await sink.add(out);
      o.onPose?.(out, f);
      o.onProgress?.(0.1 + (0.88 * (f + 1)) / frames);
      if (f % 6 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const speed = Array.from({ length: Math.ceil(strip.length / 10) }, (_, i) => Math.max(0, (at(i * 10 + 10) - at(i * 10)) / 0.01) * 0.2);
    const video = await sink.finish((o.sound ?? true) ? playBox(strikes, speed, frames / FPS) : undefined);
    o.onProgress?.(1);
    return {
      ...video, frames, seconds: frames / FPS, ms: performance.now() - t0, skill, spot, pieces: pages.reduce((m, p) => m + p.pieces.length, 0),
      notes: strikes.map((k) => ({ at: k.at, row: k.hole.row, wrong: k.hole.wrong })),
    };
  }).finally(() => {
    sink?.close();
    for (const p of pages) p.img.close();
  });
}
