/**
 * The music box film: the outlines of the card's own pieces become a tune (tune.ts), punched into a paper strip that runs
 * through a comb (scene.ts) under the card, while a thread reads across the card and each piece hops at its note.
 */
import { table } from '../film/film';
import { onPage } from '../film/plan';
import { handShadow } from '../film/props';
import { videoSink, type Video } from '../film/sink';
import { engine as liveEngine, type Engine } from '../engine/Engine';
import { candleOut, isBehind } from '../model/candle';
import { captureFor, withCapture } from '../model/capture';
import { groupIndex } from '../model/groups';
import { resolveLook } from '../model/look';
import { PAGE_IDS, pageLabel, type PageId } from '../model/pages';
import type { Project } from '../model/types';
import { layoutOf } from '../render/capture/caps';
import { cardSkill } from '../sound/filmSound';
import { playBox } from './comb';
import { paintBox } from './scene';
import { compose, cranking, punch, when, type Hole, type Material, type Piece } from './tune';

export interface MusicBoxOptions {
  project: Project;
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
  /** What sounds when, seconds. */
  notes: { at: number; row: number; wrong: boolean }[];
}

const W = 1280, H = 896, FPS = 30;
/** Where the card lies. */
const AREA = { x0: 160, x1: 1120, y0: 22, y1: 468 };

type Pt = [number, number];
interface Page {
  id: PageId;
  img: ImageBitmap;
  w: number;
  h: number;
  x: number;
  y: number;
  pieces: Piece[];
}

const materialOf = (paper: string): Material => (paper === 'foil' || paper === 'tissue' || paper === 'kraft' ? paper : 'card');

async function photograph(eng: Engine, project: Project, id: PageId): Promise<Page> {
  const real = onPage(project, id);
  // the card under its own lamp, without the camera effects and the table of its photograph
  const p: Project = { ...candleOut(real), finish: withCapture({ ...real.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' })) };
  const cw = p.canvas.widthPx, ch = p.canvas.heightPx;
  const k = Math.min((AREA.x1 - AREA.x0) / cw, (AREA.y1 - AREA.y0) / ch);
  const w = Math.round(cw * k), h = Math.round(ch * k);
  eng.setProject(p);
  const whole = await createImageBitmap(await eng.exportPng(k * 1.5));
  const f = layoutOf(p).frameRect;
  const img = await createImageBitmap(whole, Math.max(0, Math.round(-f[0] * k * 1.5)), Math.max(0, Math.round(-f[1] * k * 1.5)), Math.round(w * 1.5), Math.round(h * 1.5));
  whole.close();
  const groups = groupIndex(p);
  const pieces: Piece[] = [];
  for (const l of p.layers) {
    if (!groups.visible(l) || isBehind(l)) continue;
    let rings: Pt[][] = eng.outlines(l.id).filter((r) => r.length > 2);
    const box = rings.length ? null : eng.layerBounds(l.id);
    // writing, glitter and the like have no outline: the room they take is one
    if (box) rings = [[[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]]];
    const material = materialOf(resolveLook(p, l).paper.type);
    rings.forEach((r, i) => pieces.push({ id: `${l.id}:${i}`, material, ring: r.map(([x, y]): Pt => [x / cw, y / ch]) }));
  }
  return { id, img, w, h, x: Math.round((W - w) / 2), y: Math.round((AREA.y0 + AREA.y1 - h) / 2), pieces };
}

export async function makeMusicBox(o: MusicBoxOptions): Promise<MusicBoxResult> {
  const t0 = performance.now();
  const stop = (): void => {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  };
  const project = o.project;
  // front first, then inside, then the back: the order a card is read in
  const ids: PageId[] = project.opening ? [...PAGE_IDS] : ['front'];
  const EngineCtor = liveEngine.constructor as new (opts: { viewport?: boolean }) => Engine;
  const eng = new EngineCtor({ viewport: false });
  const glCanvas = document.createElement('canvas');
  const pages: Page[] = [];
  let sink: Awaited<ReturnType<typeof videoSink>> | null = null;
  try {
    eng.attach(glCanvas);
    for (const id of ids) {
      stop();
      const page = await photograph(eng, project, id);
      // an empty page inside is not turned to
      if (page.pieces.length || id === 'front') pages.push(page);
      else page.img.close();
      o.onProgress?.((0.1 * (ids.indexOf(id) + 1)) / ids.length);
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
    const hand = handShadow();
    const marks = project.opening ? pages.flatMap((p, i) => (tune.spans[i].slots ? [{ t: tune.spans[i].start, text: pageLabel(p.id, project.opening!.fold) }] : [])) : [];
    const at = (i: number): number => strip[Math.min(strip.length - 1, i)];
    const sprites = new Map<string, HTMLCanvasElement>();
    /** A piece lifted off the card: that part of the card's own photograph. */
    const sprite = (page: Page, piece: Piece) => {
      const xs = piece.ring.map((q) => q[0] * page.w), ys = piece.ring.map((q) => q[1] * page.h);
      const x = Math.floor(Math.min(...xs)) - 1, y = Math.floor(Math.min(...ys)) - 1;
      const w = Math.ceil(Math.max(...xs)) + 1 - x, h = Math.ceil(Math.max(...ys)) + 1 - y;
      let c = sprites.get(piece.id);
      if (!c) {
        c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * 1.5));
        c.height = Math.max(1, Math.round(h * 1.5));
        const cg = c.getContext('2d')!;
        cg.setTransform(1.5, 0, 0, 1.5, -x * 1.5, -y * 1.5);
        cg.beginPath();
        piece.ring.forEach(([u, v], i) => cg[i ? 'lineTo' : 'moveTo'](u * page.w, v * page.h));
        cg.closePath();
        cg.clip();
        cg.drawImage(page.img, 0, 0, page.w, page.h);
        sprites.set(piece.id, c);
      }
      return { c, x, y, w, h };
    };

    const drawCard = (page: Page, dx: number): void => {
      g.save();
      g.shadowColor = 'rgba(20,8,0,0.5)';
      g.shadowBlur = 16;
      g.shadowOffsetX = 5;
      g.shadowOffsetY = 9;
      g.drawImage(page.img, page.x + dx, page.y, page.w, page.h);
      g.restore();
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
      g.drawImage(wood, -4, -4, W + 8, H + 8);
      // the page being read; it slides in while the strip is between two pages
      let n = 0;
      for (let i = 1; i < pages.length; i++) if (tune.spans[i].slots && s >= tune.spans[i].start - 3) n = i;
      const page = pages[n], span = tune.spans[n];
      const coming = n > 0 ? Math.max(0, Math.min(1, (s - (span.start - 3)) / 2.5)) : 1;
      if (coming < 1) drawCard(pages[shown], 0);
      else shown = n;
      drawCard(page, (1 - coming) * (1 - coming) * (W - page.x));
      if (coming >= 1) {
        for (const piece of page.pieces) {
          const age = hopping.get(piece.id);
          if (age === undefined || age > 0.35) continue;
          const k = Math.exp(-age / 0.12), sp = sprite(page, piece);
          g.save();
          g.shadowColor = `rgba(20,8,0,${0.55 * k})`;
          g.shadowBlur = 8 * k;
          g.shadowOffsetX = 6 * k;
          g.shadowOffsetY = 12 * k;
          g.drawImage(sp.c, page.x + sp.x, page.y + sp.y - 11 * k, sp.w, sp.h);
          g.restore();
        }
        // the thread that reads the card
        const u = (s - span.start + 0.5) / (span.slots || 1);
        if (span.slots && u >= 0 && u <= 1) {
          const x = page.x + (span.x0 + u * (span.x1 - span.x0)) * page.w;
          g.save();
          g.shadowColor = 'rgba(20,8,0,0.5)';
          g.shadowBlur = 3;
          g.shadowOffsetX = 3;
          g.shadowOffsetY = 3;
          g.strokeStyle = g.fillStyle = '#c8283a';
          g.lineWidth = 2.5;
          g.beginPath();
          g.moveTo(x, page.y - 12);
          g.lineTo(x, page.y + page.h + 12);
          g.stroke();
          for (const y of [page.y - 12, page.y + page.h + 12]) (g.beginPath(), g.arc(x, y, 6, 0, 7), g.fill());
          g.restore();
        }
      }
      paintBox(g, { s, holes, teeth, marks }, hand);
      await sink.add(out);
      o.onPose?.(out, f);
      o.onProgress?.(0.1 + (0.88 * (f + 1)) / frames);
      if (f % 6 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const speed = Array.from({ length: Math.ceil(strip.length / 10) }, (_, i) => Math.max(0, (at(i * 10 + 10) - at(i * 10)) / 0.01) * 0.2);
    const video = await sink.finish((o.sound ?? true) ? playBox(strikes, speed, frames / FPS) : undefined);
    o.onProgress?.(1);
    return {
      ...video, frames, seconds: frames / FPS, ms: performance.now() - t0, skill, pieces: pages.reduce((m, p) => m + p.pieces.length, 0),
      notes: strikes.map((k) => ({ at: k.at, row: k.hole.row, wrong: k.hole.wrong })),
    };
  } finally {
    sink?.close();
    for (const p of pages) p.img.close();
    eng.releaseGpu();
    eng.detach();
    glCanvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
