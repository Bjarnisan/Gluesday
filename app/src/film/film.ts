/**
 * The making-of film: the script (plan.ts) acted out as stop motion and encoded in the browser. The card states are
 * photographed by an offscreen Engine (the real renderer), the offcuts are the desk's own painter, the tools are paper cut by
 * the same engine (props.ts), the motion is motion/handMotion.ts, and each held pose is composed on a 2D canvas, offline.
 */
import { redoIfLost, releaseGpu } from '../gpu/loss';
import { getAssetBitmap } from '../assets/assetStore';
import { unpackStroke } from '../build/drawing';
import { layWrite } from '../build/inkRun';
import { writeJob } from '../build/written';
import { threadStrokes } from '../craftbox/model';
import { seamLines, SEAM_INSET_MM, SEAM_THREAD } from '../craftbox/stitches';
import { drawNeedle, needleHeld } from '../fx/overlay/needle';
import { cardSkill, eventsFrom, type Cue, type TimedCue } from '../sound/filmSound';
import { mix, type SoundEvent } from '../sound/mix';
import { loadBlades } from '../sound/scissors';
import { deskScene, placedRings } from '../desk/scene';
import type { DeskScene, PlacedScrap } from '../desk/types';
import { deskViewOf } from '../desk/ui/DeskLayer';
import { DeskPaint2D } from '../desk/ui/paint2d';
import { engine as liveEngine, layerMatrix, type Engine } from '../engine/Engine';
import { cutOut as wavy } from '../crumple/record';
import { candleOut } from '../model/candle';
import { captureFor, withCapture } from '../model/capture';
import { resolveLook } from '../model/look';
import { allLayers, type PageId } from '../model/pages';
import type { ID, Layer, Project } from '../model/types';
import { carryPose, easeInOut, glueZigzag, liftShadow, liftView, lineUpTo, peelFold, pressPose, seeded, type Pt } from '../motion/handMotion';
import { penOf, type ToolId } from '../hands/tools';
import { getPaperType } from '../model/papers';
import { asCut, asStraight } from '../model/cardShapes';
import { layoutOf } from '../render/capture/caps';
import { mat3Apply } from '../render/glkit';
import { postMarks, END_POSES, FPS, filmScript, filmSeconds, inLetters, INTRO_POSES, LAND, motionOf, onPage, PAGE_HOLD, penFrames, poseCost, rowPlan, traced, traceFrames, type Beat, type ScriptOptions } from './plan';
import { filmHands } from './hands';
import { changing, picturesOf, turnsOf } from './pens';
import { benchY, boxOf, cardPlace, frameFor, H, handPx, holdIn, mustSee, PAD, seenBy, union, W, withHand, type Box, type Cam } from './camera';
import { handShadow, makeProps, type Prop } from './props';
import { videoSink, type Video } from './sink';

export interface FilmOptions extends ScriptOptions {
  /** Oldest first, the finished card last (past snapshots + the current project). */
  history: readonly Project[];
  signal?: AbortSignal;
  /** 0..1. */
  onProgress?: (done: number) => void;
  onPose?: (canvas: HTMLCanvasElement, index: number, label: string, seen: PoseSeen) => void;
  format?: 'auto' | 'webm';
  /** Snip, tear, glue and the rest, each at the picture it happens in. */
  sound?: boolean;
}
/** Of one picture, table px: what the camera has, where the card lies and what is worked on (fingers and tool included). */
export interface PoseSeen {
  view: Box;
  card: Box;
  work: Box[];
}
export interface FilmResult extends Video {
  frames: number;
  seconds: number;
  ms: number;
  beats: string[];
  /** What is heard and when (empty in a silent film). */
  events: SoundEvent[];
}

/** Photographs and the desk are made this much finer than the film, so the camera may come closer. */
const RES = 1.5;
/** How much closer the camera comes for writing and the like, and for the finished card. */
const CLOSER = 1.06, END_CLOSER = 1.14;

type Ctx = CanvasRenderingContext2D;
interface Photo {
  img: ImageBitmap;
  outlines: Map<ID, Pt[][]>;
  /** Each layer's pieces of paper (a letter and its backing are two), each with its outline and counters. */
  paper: Map<ID, Pt[][][]>;
  /** Lettering: every letter's paper (glyph and backing), in reading order. */
  letters: Map<ID, Letter[]>;
  /** Writing and drawing: the strokes in the order they were made. */
  ways: Map<ID, Way[]>;
  scene: DeskScene;
  project: Project;
}
/** A stroke: its line (more than one where it runs over pieces) and how wide the hand's mark is, film px. */
interface Way {
  /** A sewn stroke: the needle shows at its tip, in this colour. */
  thread?: string;
  lines: Pt[][];
  w: number;
  /** Writing: the colour of its ink. */
  ink?: string;
}
interface Letter {
  key: string;
  /** Outline of each paper the letter is made of, film px. */
  parts: Pt[][][];
}
/** One thing of a row: a letter, or a whole piece. */
interface Unit {
  id: ID;
  key: string | null;
  s: Sprite;
}
interface Sprite {
  img: HTMLCanvasElement;
  /** Box and outline in film px. */
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  rings: Pt[][];
  /** The outlines piece by piece, so that the middle of an A stays on the sheet it was cut from. */
  parts: Pt[][][];
  colour: string;
}
interface Bench {
  dx: number;
  dy: number;
  w: number;
  h: number;
}

/** Letters come as 'g3' with, for some styles, a backing 'chip3': together they are one piece of paper. */
const letterKey = (key: string): string => /\d+$/.exec(key)?.[0] ?? key;

const canvasOf = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')!];
};
const trace = (g: Ctx, rings: readonly Pt[][], dx = 0, dy = 0): void => {
  g.beginPath();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)));
    g.closePath();
  }
};

/** A plain wooden table top. */
export function table(pad = 0): HTMLCanvasElement {
  const tw = W + 2 * pad, th = H + 2 * pad;
  const [c, g] = canvasOf(tw * RES, th * RES);
  g.scale(RES, RES);
  const rnd = seeded(7);
  g.fillStyle = '#8a6343';
  g.fillRect(0, 0, tw, th);
  for (let y = 0; y < th; ) {
    const h = 130 + rnd() * 70;
    g.fillStyle = `rgba(${rnd() < 0.5 ? '40,20,8' : '190,140,90'},${0.05 + rnd() * 0.09})`;
    g.fillRect(0, y, tw, h);
    g.fillStyle = 'rgba(30,14,5,0.35)';
    g.fillRect(0, y, tw, 1.5);
    y += h;
  }
  const grain = Math.round((2600 * tw * th) / (W * H));
  for (let i = 0; i < grain; i++) {
    const x = rnd() * tw, y = rnd() * th, len = 30 + rnd() * 240;
    g.strokeStyle = `rgba(${rnd() < 0.6 ? '45,22,8' : '205,160,110'},${0.04 + rnd() * 0.12})`;
    g.lineWidth = 0.5 + rnd() * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + len * 0.3, y + rnd() * 5 - 2.5, x + len * 0.6, y + rnd() * 5 - 2.5, x + len, y + rnd() * 4 - 2);
    g.stroke();
  }
  const v = g.createRadialGradient(pad + W * 0.42, pad + H * 0.38, H * 0.2, pad + W * 0.5, pad + H * 0.5, W * 0.75);
  v.addColorStop(0, 'rgba(255,235,200,0.10)');
  v.addColorStop(1, 'rgba(20,8,0,0.38)');
  g.fillStyle = v;
  g.fillRect(0, 0, tw, th);
  return c;
}

function averageColour(img: HTMLCanvasElement): string {
  const [, g] = canvasOf(24, 24);
  g.drawImage(img, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) (r += d[i]), (gg += d[i + 1]), (b += d[i + 2]), n++;
  return n ? `rgb(${Math.round(r / n)},${Math.round(gg / n)},${Math.round(b / n)})` : 'rgb(230,224,210)';
}

/** Mean difference of two pictures, 0..255. */
function differ(a: HTMLCanvasElement, b: HTMLCanvasElement): number {
  const small = (c: HTMLCanvasElement): Uint8ClampedArray => {
    const [, g] = canvasOf(16, 16);
    g.drawImage(c, 0, 0, 16, 16);
    return g.getImageData(0, 0, 16, 16).data;
  };
  const x = small(a), y = small(b);
  return x.reduce((n, v, i) => n + Math.abs(v - y[i]), 0) / x.length;
}

/** No scrap hangs over the edge of the picture, and no offcut shows the printed picture (it may show what was cut away). */
function tidyScene(scene: DeskScene, cardX: number, cardY: number, cardW: number, pxPerMm: number): DeskScene {
  const inside = (lo: number, hi: number, size: number): number => (lo < 30 ? 30 - lo : hi > size - 30 ? size - 30 - hi : 0);
  const scraps = scene.scraps.map((s): PlacedScrap => {
    const out: PlacedScrap = { ...s, paper: { ...s.paper, pic: undefined } };
    const ring = s.discs ? undefined : placedRings(s)[0];
    if (ring?.length) {
      const xs = ring.map((p) => cardX + p[0] * pxPerMm), ys = ring.map((p) => cardY + p[1] * pxPerMm);
      out.x += inside(Math.min(...xs), Math.max(...xs), W) / pxPerMm;
      out.y += inside(Math.min(...ys), Math.max(...ys), H) / pxPerMm;
      // above or below the card there is no room: slide it out to the nearer side
      const x0 = Math.min(...xs) + (out.x - s.x) * pxPerMm, x1 = Math.max(...xs) + (out.x - s.x) * pxPerMm;
      if (x1 > cardX && x0 < cardX + cardW) {
        const left = (x0 + x1) / 2 < cardX + cardW / 2;
        const to = left ? Math.max(30 - x0, cardX - 10 - x1) : Math.min(W - 30 - x1, cardX + cardW + 10 - x0);
        out.x += to / pxPerMm;
      }
    }
    return out;
  });
  return { ...scene, scraps };
}

/** A cut at least this long round (mm) is one slow closing of the scissors, not two snips. */
const LONG_CUT_MM = 220;

export function makeFilm(o: FilmOptions): Promise<FilmResult> {
  return redoIfLost('film', () => filmOnce(o), { signal: o.signal });
}

async function filmOnce(o: FilmOptions): Promise<FilmResult> {
  const t0 = performance.now();
  const real = onPage(o.history[o.history.length - 1], 'front');
  const whole = filmScript(o.history, o);
  const parts = whole.pages ?? [whole];
  let script = parts[0];
  // the card under its own lamp, without the camera effects and the table of its photograph
  const lens = withCapture({ ...real.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' }));
  // (each picture is the card and nothing beside it: with a shape it is see-through there, and what would stick out is cut off)
  const final: Project = { ...candleOut(asStraight(asCut(real))), finish: lens }, shaped = !!final.background.shape;
  const mm = 25.4 / final.canvas.dpi;
  const { x: cardX, y: cardY, w: cardW, h: cardH } = cardPlace(final.canvas.widthPx, final.canvas.heightPx);
  const cardArea = boxOf(cardX, cardY, cardW, cardH), handMm = handPx(cardW / final.canvas.widthPx / mm);
  const k = cardW / final.canvas.widthPx; // film px per canvas px
  const benchRight = !!final.desk?.left;

  const sink = await videoSink(W, H, FPS, o.format, filmSeconds(whole), o.sound);
  const EngineCtor = liveEngine.constructor as new (opts: { viewport?: boolean }) => Engine;
  const eng = new EngineCtor({ viewport: false });
  const glCanvas = document.createElement('canvas');
  const stop = (): void => {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  };

  try {
    eng.attach(glCanvas);
    const tapes = o.history.flatMap((p) => allLayers(p).flatMap((l) => (l.kind === 'tape' ? [l.color] : [])));
    const props = await makeProps(eng, final, tapes, RES);
    const hand = handShadow();
    const wood = table(PAD);
    const pics = new Map<ID, ImageBitmap>();
    for (const id of Object.keys(final.assets)) await getAssetBitmap(id).then((b) => void pics.set(id, b), () => undefined);

    // ---- the card at one point of the story ------------------------------------------------------------------------------
    /** Sewn pieces that lie there but are not sewn on yet. */
    const bare = new Set<ID>();
    const present = new Set<ID>(script.startWith), unmoved = new Set<ID>(script.movers), binned = new Set<ID>();
    /** Drawings not yet finished: how many strokes are there. */
    const shown = new Map<ID, number>();
    const photos = new Map<string, Photo>();
    const stale = new Set<ID>(script.rewrites);
    /** The end of the story: the card was crumpled after it was made. */
    let crumpled = false;
    /** The offcuts of the pages already made: they lie on the table, not on the card, so they stay. */
    const lying: PlacedScrap[] = [];
    /** `only`: of these lettering layers, just the letters named are on the card yet. */
    const photo = async (on: ReadonlySet<ID> = present, only?: ReadonlyMap<ID, ReadonlySet<string>>): Promise<Photo> => {
      stop();
      const key = [[...on], [...unmoved].filter((id) => on.has(id)), [...binned], [...stale].filter((id) => on.has(id)), [...(only ?? [])].map(([id, keep]) => `${id}:${[...keep].sort()}`), [...shown].map(([id, n]) => `${id}=${n}`), [...bare]].map((a) => a.sort().join()).join('|') + (crumpled ? '|crumpled' : '');
      const hit = photos.get(key);
      if (hit) return (photos.delete(key), photos.set(key, hit), hit);
      let p: Project = { ...candleOut(asStraight(asCut(script.state(on, unmoved, binned, stale, shown)))), finish: lens };
      if (bare.size) p = { ...p, layers: p.layers.map((l) => (bare.has(l.id) ? { ...l, look: { ...l.look, glue: { ...l.look.glue, type: 'none' as const, lift: 0 } } } : l)) };
      if (crumpled) p = wavy({ ...p, crease: real.crease });
      eng.setProject(p);
      if (only) {
        // built whole first, then photographed with only those letters: their places, shadows and glue are the final ones
        await eng.whenIdle();
        const built = eng.builder.latest.bind(eng.builder);
        eng.builder.latest = (id) => {
          const b = built(id), keep = only.get(id);
          return b && keep ? { ...b, pieces: b.pieces.filter((pc) => keep.has(letterKey(pc.key))) } : b;
        };
      }
      let png: Blob;
      try {
        png = await eng.exportPng(k * RES);
      } finally {
        if (only) delete (eng.builder as { latest?: unknown }).latest; // the class's own again
      }
      const whole = await createImageBitmap(png);
      const f = layoutOf(p).frameRect;
      const img = await createImageBitmap(whole, Math.max(0, Math.round(-f[0] * k * RES)), Math.max(0, Math.round(-f[1] * k * RES)), Math.round(cardW * RES), Math.round(cardH * RES));
      whole.close();
      const outlines = new Map<ID, Pt[][]>(p.layers.map((l) => [l.id, eng.outlines(l.id).map((r) => r.map(([x, y]): Pt => [cardX + x * k, cardY + y * k]))]));
      const own = tidyScene(deskScene(p, (l) => eng.builder.latest(l.id)), cardX, cardY, cardW, k / mm);
      const scene: DeskScene = lying.length ? { ...own, scraps: [...lying, ...own.scraps] } : own;
      const letters = new Map<ID, Letter[]>();
      const paper = new Map<ID, Pt[][][]>();
      for (const l of p.layers) {
        const built = l.kind === 'image' || l.kind === 'shape' || l.kind === 'text' ? eng.builder.latest(l.id) : undefined;
        if (!built) continue;
        const m = layerMatrix(l, built);
        const by = new Map<string, Pt[][][]>();
        for (const pc of built.pieces) {
          const rings = pc.rings.map((r) => r.map(([x, y]): Pt => {
            const [px, py] = mat3Apply(m, x, y);
            return [cardX + px * k, cardY + py * k];
          })).filter((r) => r.length > 2);
          by.set(letterKey(pc.key), [...(by.get(letterKey(pc.key)) ?? []), rings]);
        }
        paper.set(l.id, [...by.values()].flat());
        if (inLetters(l)) letters.set(l.id, [...by].sort((a, b) => Number(a[0]) - Number(b[0])).map(([key, parts]) => ({ key, parts })));
      }
      const ways = new Map<ID, Way[]>();
      const perMm = p.canvas.dpi / 25.4;
      for (const l of p.layers) {
        const built = l.kind === 'text' && l.written ? eng.builder.latest(l.id) : undefined;
        if (!built || l.kind !== 'text' || !l.written) continue;
        const m = layerMatrix(l, built);
        const film = ([x, y]: readonly number[]): Pt => [cardX + x * k, cardY + y * k];
        const wide = (mm: number): number => mm * perMm * Math.hypot(m[0], m[1]) * k * 1.5 + 3;
        const onCard = (pts: readonly number[][]): Pt[] => pts.map(([x, y]) => film(mat3Apply(m, x * perMm, y * perMm)));
        if (!l.written.strokes) {
          const { strokes } = layWrite(writeJob(p, l, resolveLook(p, l).cut.skill, perMm));
          ways.set(l.id, strokes.map((s) => ({ lines: [onCard(s.points)], w: wide(s.widthMm), ink: s.color })));
          continue;
        }
        ways.set(l.id, l.written.strokes.map((stored) => {
          const s = unpackStroke(stored);
          const lines = [onCard(s.points)];
          // the parts that run over a piece are drawn with that piece, wherever it lies now
          for (const h of stored.on ?? []) {
            const host = p.layers.find((q) => q.id === h.id), made = host && eng.builder.latest(h.id);
            if (!host || !made) continue;
            const hm = layerMatrix(host, made), to = Float32Array.from(h.m);
            lines.push(s.points.map(([x, y]) => {
              const [u, v] = mat3Apply(to, x * perMm, y * perMm);
              return film(mat3Apply(hm, u * made.buildScale, v * made.buildScale));
            }));
          }
          return { lines, w: wide(s.widthMm) };
        }));
      }
      const made = { img, outlines, paper, letters, ways, scene, project: p };
      photos.set(key, made);
      if (photos.size > 10) {
        const oldest = photos.keys().next().value!;
        photos.get(oldest)!.img.close();
        photos.delete(oldest);
      }
      return made;
    };

    const [deskCanvas] = canvasOf(W * RES, H * RES);
    const painter = new DeskPaint2D(deskCanvas, (id) => pics.get(id) ?? null);
    let painted: DeskScene | null = null;
    const paintDesk = (ph: Photo): void => {
      if (painted === ph.scene) return;
      painted = ph.scene;
      painter.paint(ph.scene, { ...deskViewOf(ph.project, { zoom: k, panX: cardX, panY: cardY }, { w: W, h: H }, RES, true), keepOut: null });
    };

    // ---- camera and frames -------------------------------------------------------------------------------------------------
    const [out, g] = canvasOf(W, H);
    const hands = await filmHands(g, final, cardSkill(final), k / mm);
    const rnd = seeded(1224);
    // (as the camera stands it already holds a hand at work anywhere on the card: it has seldom to move)
    const rest = withHand(cardArea, handMm, 'tool');
    const home = frameFor(cardArea, [rest]);
    const cam: Cam = { ...home };
    let aim: Cam = { ...home }, work: Box[] = [];
    /** A new job: what it works on (with room for the hands), and whether it is worth coming a little closer. */
    const look = (boxes: Box[], want = 1): void => {
      work = boxes;
      aim = frameFor(cardArea, want > 1 ? boxes : [rest, ...boxes], want);
    };
    const boxAt = (s: Sprite, dx = 0, dy = 0): Box => boxOf(s.x + dx, s.y + dy, s.w, s.h);
    const layWood = (): void => g.drawImage(wood, -PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
    const shade = (colour: string, blur: number, dx: number, dy: number): void => {
      g.shadowColor = colour;
      g.shadowBlur = blur * cam.z;
      g.shadowOffsetX = dx * cam.z;
      g.shadowOffsetY = dy * cam.z;
    };

    /** A new pose: the camera moves a little, the table is laid, then the offcuts and the card. */
    const pose = (desk: Photo, card: Photo | null, cardDx = 0, cardDy = 0): void => {
      cam.x += (aim.x - cam.x) * 0.3;
      cam.y += (aim.y - cam.y) * 0.3;
      cam.z += (aim.z - cam.z) * 0.3;
      // (on the way there nothing that is worked on is left outside)
      if (work.length) Object.assign(cam, holdIn(cam, mustSee(cardArea, work)));
      // the camera and the table were touched: the whole picture sits a hair differently
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.translate(W / 2 + (rnd() - 0.5) * 2.6, H / 2 + (rnd() - 0.5) * 2.6);
      g.rotate((rnd() - 0.5) * 0.0032);
      g.scale(cam.z * 1.008, cam.z * 1.008);
      g.translate(-cam.x, -cam.y);
      layWood();
      paintDesk(desk);
      g.drawImage(deskCanvas, 0, 0, W, H);
      if (!card) return;
      g.save();
      shade('rgba(20,8,0,0.5)', 16, 5, 8);
      g.drawImage(card.img, cardX + cardDx, cardY + cardDy, cardW, cardH);
      g.restore();
    };

    let frames = 0;
    const cues: TimedCue[] = [];
    const cue = (c: Cue): void => void cues.push({ ...c, frame: frames });
    let planned = INTRO_POSES + END_POSES + parts.reduce((n, part) => n + part.beats.reduce((m, b) => m + poseCost(b, part.layer(b.ids[0])), PAGE_HOLD + 3), 0);
    const emit = async (label: string): Promise<void> => {
      stop();
      hands?.done();
      const flick = (rnd() - 0.5) * 0.045;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = flick > 0 ? `rgba(255,244,220,${flick})` : `rgba(20,10,0,${-flick})`;
      g.fillRect(0, 0, W, H);
      await sink.add(out);
      o.onPose?.(out, frames, label, { view: seenBy(cam), card: cardArea, work });
      frames++;
      o.onProgress?.(Math.min(0.99, frames / planned));
      if (frames % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    };

    // ---- things ------------------------------------------------------------------------------------------------------------
    const spriteOf = (id: ID, on: Photo, without: Photo): Sprite | null => {
      let rings = (on.outlines.get(id) ?? []).filter((r) => r.length > 2);
      let mask: HTMLCanvasElement | null = null;
      const pw = on.img.width, ph = on.img.height;
      if (!rings.length) {
        // tape, brushed glue and glitter have no outline: whatever differs between the two photographs is the thing
        const [a, ag] = canvasOf(pw, ph);
        ag.drawImage(without.img, 0, 0);
        ag.globalCompositeOperation = 'difference';
        ag.drawImage(on.img, 0, 0);
        const d = ag.getImageData(0, 0, pw, ph);
        let x0 = pw, y0 = ph, x1 = -1, y1 = -1;
        for (let i = 0; i < d.data.length; i += 4) {
          const hit = d.data[i] + d.data[i + 1] + d.data[i + 2] > 24;
          d.data[i + 3] = hit ? 255 : 0;
          if (hit) {
            const x = (i / 4) % pw, y = (i / 4 / pw) | 0;
            (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
          }
        }
        if (x1 < 0) return null;
        ag.globalCompositeOperation = 'source-over';
        ag.putImageData(d, 0, 0);
        mask = a;
        const u = cardX + x0 / RES, v = cardY + y0 / RES, s = cardX + x1 / RES, t = cardY + y1 / RES;
        rings = [[[u, v], [s, v], [s, t], [u, t]]];
      }
      const s = cutOut(on, rings, [rings], 'nonzero', mask);
      const paper = on.paper.get(id);
      return paper?.length && !mask ? { ...s, parts: paper } : s;
    };

    /** The part of a photograph inside the outlines (each of `parts` on its own, so a letter on a backing stays whole). */
    const cutOut = (on: Photo, rings: Pt[][], parts: Pt[][][], rule: CanvasFillRule, mask: HTMLCanvasElement | null = null): Sprite => {
      const xs = rings.flatMap((r) => r.map((p) => p[0])), ys = rings.flatMap((r) => r.map((p) => p[1]));
      const x = Math.floor(Math.min(...xs)) - 4, y = Math.floor(Math.min(...ys)) - 4;
      const w = Math.ceil(Math.max(...xs)) + 4 - x, h = Math.ceil(Math.max(...ys)) + 4 - y;
      const [c, cg] = canvasOf(w * RES, h * RES);
      cg.setTransform(RES, 0, 0, RES, -x * RES, -y * RES);
      if (mask) cg.drawImage(mask, cardX, cardY, cardW, cardH);
      else
        for (const part of parts) {
          trace(cg, part);
          cg.fill(rule);
          cg.lineWidth = 3;
          cg.lineJoin = 'round';
          cg.stroke();
        }
      cg.globalCompositeOperation = 'source-in';
      cg.drawImage(on.img, cardX, cardY, cardW, cardH);
      return { img: c, x, y, w, h, rings, parts, cx: x + w / 2, cy: y + h / 2, colour: averageColour(c) };
    };

    /** A layer as the things of a row: its letters, or the whole piece. */
    const unitsOf = async (id: ID, on: Photo): Promise<Unit[]> => {
      const word = on.letters.get(id);
      if (word?.length) return word.map((l) => ({ id, key: l.key, s: cutOut(on, l.parts.flat(), l.parts, 'evenodd') }));
      // (tape, glue and glitter are found by what the card looks like without them)
      const s = spriteOf(id, on, on.outlines.get(id)?.length ? on : await photo(new Set([...present].filter((x) => x !== id))));
      return s ? [{ id, key: null, s }] : [];
    };

    /** The last piece that was drawn above the table: where it is. */
    let inHand: { s: Sprite; x: number; y: number; rot: number; scale: number } | null = null;
    /** A piece held above the table. */
    const held = (s: Sprite, dx: number, dy: number, lift: number, rot: number): void => {
      const view = liftView(lift), sh = liftShadow(lift);
      inHand = { s, x: s.cx + dx + view.dx, y: s.cy + dy + view.dy, rot, scale: view.scale };
      g.save();
      g.translate(s.cx + dx + view.dx, s.cy + dy + view.dy);
      g.rotate(rot);
      g.scale(view.scale, view.scale);
      shade(`rgba(20,8,0,${sh.alpha})`, sh.blur, sh.dx, sh.dy);
      g.drawImage(s.img, -s.w / 2, -s.h / 2, s.w, s.h);
      g.restore();
    };
    const prop = (p: Prop, x: number, y: number, rot = 0, scale = 1, lift = 10): void => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.scale(scale, scale);
      shade('rgba(20,8,0,0.42)', 4 + lift * 0.4, lift * 0.6, lift);
      g.drawImage(p.img, -p.ox, -p.oy, p.w, p.h);
      g.restore();
    };
    /** The hand's shadow, forefinger tip at (x, y). */
    const finger = (x: number, y: number, a = 1): void => {
      if (hands) return hands.hand('point', x, y);
      g.save();
      g.globalAlpha = 0.27 * a;
      g.drawImage(hand.img, x - hand.ox * 0.9, y - hand.oy * 0.9, hand.w * 0.9, hand.h * 0.9);
      g.restore();
    };
    /** Pinching the lower right of a held piece. */
    const pinch = (s: Sprite, dx: number, dy: number, lift = 0): void => {
      if (!hands || inHand?.s !== s) return finger(s.x + dx + s.w * 0.74 - lift * 0.2, s.y + dy + s.h * 0.72 - 22 - lift * 0.4);
      const { x, y, rot, scale } = inHand, c = Math.cos(rot) * scale, n = Math.sin(rot) * scale;
      hands.hold(s.rings.map((r) => r.map(([u, v]): Pt => [x + (u - s.cx) * c - (v - s.cy) * n, y + (u - s.cx) * n + (v - s.cy) * c])), { lift });
    };

    const scissors = (x: number, y: number, a: number, open: number): void => {
      if (hands) return hands.cutter(x, y, open);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.translate(-30, 0);
      for (const [i, side] of [[0, -1], [1, 1]] as const) prop(props.scissors[i], 0, 0, side * open, 1.45, 9);
      g.fillStyle = '#5b5f68';
      g.beginPath();
      g.arc(0, 0, 4, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };

    /** The outline cut as far as `t` (0..1) of its whole length, with the scissors at the end of the cut. `torn`: how wide and high the sheet is that it is torn out of. */
    const cutting = (s: Sprite, dx: number, dy: number, t: number, open?: number, torn: readonly [number, number] | null = null): void => {
      const lens = s.rings.map((r) => r.reduce((n, p, i) => n + Math.hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]), 0));
      let left = lens.reduce((a, b) => a + b, 0) * t;
      let tip: [number, number, number] | null = null;
      g.save();
      g.strokeStyle = 'rgba(30,18,8,0.8)';
      g.lineWidth = 2.2;
      for (const r of s.rings) {
        if (left <= 0) break;
        g.beginPath();
        g.moveTo(r[0][0] + dx, r[0][1] + dy);
        for (let i = 1; i <= r.length && left > 0; i++) {
          const [ax, ay] = r[i - 1], [bx, by] = r[i % r.length];
          const len = Math.hypot(bx - ax, by - ay), q = Math.min(1, left / (len || 1));
          const x = ax + (bx - ax) * q + dx, y = ay + (by - ay) * q + dy;
          g.lineTo(x, y);
          if (len > 0.5) tip = [x, y, Math.atan2(by - ay, bx - ax)];
          left -= len;
        }
        g.stroke();
      }
      g.restore();
      if (tip && torn && hands) {
        // torn between two hands: each has the sheet by its outer edge, from its own side, and goes a little with the tear
        const m = hands.left ? -1 : 1, x = s.cx + dx, mid = s.cy + dy, y = mid + (tip[1] - mid) * 0.25, [w, h] = [torn[0] / 2, torn[1] / 2];
        const under = [[[x - w, mid - h], [x + w, mid - h], [x + w, mid + h], [x - w, mid + h]] as Pt[]];
        hands.hand('tips', x + m * (w - 5), y, { turn: m * 1.2, under });
        hands.hand('tips', x - m * (w - 5), y, { turn: -m * 1.2, other: true, under });
      } else if (tip && torn) finger(tip[0], tip[1]);
      else if (tip && t < 1) scissors(tip[0], tip[1], tip[2], open ?? 0.07 + 0.2 * rnd());
    };

    const gluing = (s: Sprite, amount: number, bottle: boolean): void => {
      const line = lineUpTo(glueZigzag(s, Math.round(s.cx * 31 + s.cy)), amount);
      if (!line.length) return;
      g.save();
      trace(g, s.rings);
      g.clip('nonzero');
      g.lineCap = g.lineJoin = 'round';
      for (const [width, style, off] of [[11, 'rgba(70,52,20,0.30)', 2.5], [8.5, 'rgba(226,210,160,0.85)', 0], [2.2, 'rgba(255,255,250,0.95)', -2]] as const) {
        g.lineWidth = width;
        g.strokeStyle = style;
        g.beginPath();
        // (a squeezed line rounds its turns: through the middle of each stretch, bent at each corner)
        line.forEach(([x, y], i) => {
          if (!i) return g.moveTo(x + off, y + off);
          const next = line[i + 1];
          if (next) g.quadraticCurveTo(x + off, y + off, (x + next[0]) / 2 + off, (y + next[1]) / 2 + off);
          else g.lineTo(x + off, y + off);
        });
        g.stroke();
      }
      g.restore();
      const end = line[line.length - 1];
      if (bottle) cue({ kind: 'squeeze', key: 'glue', x: end[0] });
      if (bottle && hands) hands.tool('glue', '', end[0], end[1]);
      else if (bottle) prop(props.bottle, end[0], end[1], 0.7, 0.9, 14);
    };

    /** The paper a piece is cut from (or the backing a sticker comes off). */
    const sheet = (s: Sprite, layer: Layer, b: Bench, slide: number, hole: boolean, sticker = false): void => {
      const x = s.cx + b.dx - b.w / 2 + slide, y = s.cy + b.dy - b.h / 2;
      const [c, cg] = canvasOf(b.w * RES, b.h * RES);
      cg.scale(RES, RES);
      cg.fillStyle = sticker ? '#fbfaf7' : layer.kind === 'image' || layer.kind === 'text' ? '#f3efe4' : s.colour;
      cg.fillRect(0, 0, b.w, b.h);
      const r = seeded(Math.round(s.cx + s.cy * 3));
      for (let i = 0; i < (b.w * b.h) / 90; i++) {
        cg.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(30,20,10,0.08)';
        cg.fillRect(r() * b.w, r() * b.h, 1 + r() * 2.5, 1);
      }
      if (sticker) {
        const shine = cg.createLinearGradient(0, 0, b.w, b.h);
        shine.addColorStop(0.3, 'rgba(120,130,150,0)');
        shine.addColorStop(0.5, 'rgba(120,130,150,0.14)');
        shine.addColorStop(0.7, 'rgba(120,130,150,0)');
        cg.fillStyle = shine;
        cg.fillRect(0, 0, b.w, b.h);
      }
      /** The pieces that are gone, as one shape: an A leaves its middle behind; a letter and its backing are one hole. */
      const gone = (ox: number, oy: number, colour: string): HTMLCanvasElement => {
        const [m, mg] = canvasOf(b.w * RES, b.h * RES);
        mg.scale(RES, RES);
        mg.fillStyle = colour;
        for (const part of s.parts) {
          trace(mg, part, ox, oy);
          mg.fill('evenodd');
        }
        return m;
      };
      if (hole && sticker) {
        cg.drawImage(gone(b.w / 2 - s.cx, b.h / 2 - s.cy, 'rgba(110,120,140,0.10)'), 0, 0, b.w, b.h);
      } else if (hole) {
        // through the hole: the table, in the shade of the sheet
        g.save();
        trace(g, s.rings, b.dx + slide, b.dy);
        g.clip('nonzero');
        layWood();
        g.fillStyle = 'rgba(20,8,0,0.3)';
        g.fillRect(x, y, b.w, b.h);
        g.restore();
        // the cut edge, so an empty hole does not read as faint print (the half of the line inside the hole goes with it)
        cg.strokeStyle = 'rgba(50,35,20,0.5)';
        cg.lineWidth = 2;
        trace(cg, s.rings, b.w / 2 - s.cx, b.h / 2 - s.cy);
        cg.stroke();
        cg.globalCompositeOperation = 'destination-out';
        cg.drawImage(gone(b.w / 2 - s.cx, b.h / 2 - s.cy, '#000'), 0, 0, b.w, b.h);
      }
      g.save();
      shade('rgba(20,8,0,0.45)', 8, 3, 5);
      g.drawImage(c, x, y, b.w, b.h);
      g.restore();
      if (hole) return;
      g.drawImage(s.img, s.x + b.dx + slide, s.y + b.dy, s.w, s.h);
      if (sticker) return;
      g.save();
      g.setLineDash([5, 4]);
      g.strokeStyle = 'rgba(40,30,20,0.5)';
      trace(g, s.rings, b.dx + slide, b.dy);
      g.stroke();
      g.restore();
    };

    /** Where a piece is cut out: beside the card, on the side away from the scrap pile. */
    const benchFor = (s: Sprite): Bench => {
      const w = Math.max(170, s.w + 56), h = Math.max(140, s.h + 48);
      const mid = Math.max(w / 2 + 12, cardX / 2);
      const bx = benchRight ? W - mid : mid;
      const by = benchY(h, s.h, s.cy, handMm);
      return { dx: bx - s.cx, dy: by - s.cy, w, h };
    };
    const big = (s: Sprite): number => Math.max(s.w, s.h);
    /** The sheet of a piece, where it lies on the bench. */
    const sheetBox = (s: Sprite, b: Bench): Box => boxOf(s.cx + b.dx - b.w / 2, s.cy + b.dy - b.h / 2, b.w, b.h);
    const boxOfWays = (ways: readonly Way[]): Box | null => {
      const all = ways.flatMap((w) => w.lines[0] ?? []);
      if (!all.length) return null;
      const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    };
    /** The sheet must not lie on the spot its letters go to. */
    const clearOf = (s: Sprite, b: Bench): Bench => {
      if (Math.abs(b.dx) >= (b.w + s.w) / 2 || Math.abs(b.dy) >= (b.h + s.h) / 2) return b;
      const above = s.y - b.h / 2 - 8;
      return { ...b, dy: (above > b.h / 2 ? above : s.y + s.h + b.h / 2 + 8) - s.cy };
    };

    /** The piece with its top left corner peeled back as far as `t`; gives back where the fingers hold it. */
    const peeled = (s: Sprite, t: number): Pt => {
      const p = peelFold(s.w, s.h, t);
      cue({ kind: 'peel', key: 'peel', x: s.cx });
      const clip = (): void => {
        trace(g, [p.keep]);
        g.clip();
      };
      const [back, bg] = canvasOf(s.img.width, s.img.height);
      bg.drawImage(s.img, 0, 0);
      bg.globalCompositeOperation = 'source-atop';
      bg.fillStyle = 'rgba(244,238,224,0.93)';
      bg.fillRect(0, 0, back.width, back.height);
      g.save();
      g.translate(s.x, s.y);
      clip();
      g.drawImage(s.img, 0, 0, s.w, s.h);
      g.restore();
      g.save();
      g.translate(s.x, s.y);
      clip();
      shade('rgba(20,8,0,0.5)', 14, 8, 12);
      g.transform(...p.mirror);
      g.drawImage(back, 0, 0, s.w, s.h);
      g.restore();
      return [s.x + p.corner[0], s.y + p.corner[1]];
    };

    // ---- rows: letters (and pieces that came in one step) one after another ------------------------------------------------
    /** The card with what has landed so far. */
    const landed = (units: readonly Unit[], down: (u: Unit) => boolean): Promise<Photo> => {
      const on = new Set(present);
      const only = new Map<ID, Set<string>>();
      for (const id of new Set(units.map((u) => u.id))) {
        const of = units.filter((u) => u.id === id);
        const there = of.filter(down);
        if (!there.length) on.delete(id);
        else if (there.length < of.length) only.set(id, new Set(there.flatMap((u) => u.key ?? [])));
      }
      return photo(on, only.size ? only : undefined);
    };
    /** A small thing on the sheet or in the air, always with its own shadow. */
    const loose = (s: Sprite, dx: number, dy: number, lift: number, rot: number): void => held(s, dx, dy, Math.max(1.5, lift), rot);

    interface RowOf {
      label: string;
      /** The card when all have landed (its desk is shown meanwhile). */
      after: Photo;
      /** Where the pieces come from, as an offset from their spots. */
      from: { dx: number; dy: number };
      quick: boolean;
      /** The sheet the letters are cut from, lying at `from`. */
      sheetOf?: { s: Sprite; layer: Layer; b: Bench };
      /** Pieces that are on the card already and stay. */
      kept?: readonly Unit[];
    }

    /**
     * The hand takes one piece after the other, faster and faster: it drops onto its spot with a slight turn and only then
     * shows its glue. A hand that is not a master's puts one of them down crooked and nudges it straight.
     */
    const layRow = async (units: readonly Unit[], r: RowOf): Promise<void> => {
      if (!units.length) return;
      const plan = rowPlan(units.length, r.quick, !!r.sheetOf);
      const first = script.layer(units[0].id);
      const rnd = seeded(first.seed * 31 + units.length);
      const turns = units.map(() => (rnd() < 0.5 ? -1 : 1) * (0.07 + rnd() * 0.11));
      const last = plan.frames - 1;
      const clumsy = resolveLook(final, first).cut.skill < 0.75;
      const able = units.map((_, i) => i).filter((i) => i > 0 && i < 6 && plan.starts[i] + LAND + 2 <= last);
      const crooked = clumsy && able.length ? able[Math.floor(rnd() * able.length)] : -1;
      const done = units.map((_, i) => plan.starts[i] + LAND + (i === crooked ? 2 : 0));
      const kept = r.kept ?? [];
      const sheetOf = r.sheetOf;
      const sticker = !!sheetOf && !!(sheetOf.layer as { sticker?: unknown }).sticker;

      if (sheetOf) {
        const { s, layer, b } = sheetOf;
        const before = await landed([...kept, ...units], (u) => kept.includes(u));
        for (let f = 0; f < plan.lead; f++) {
          pose(before, before);
          sheet(s, layer, b, f ? 0 : Math.sign(b.dx) * 200, false, sticker);
          if (!f) cue({ kind: 'paper', x: s.cx + b.dx });
          else if (!sticker) {
            cutting(s, b.dx, b.dy, f / plan.lead + 0.1, f % 2 ? 0.27 : 0.05);
            if (f % 2) cue({ kind: 'snip', x: s.cx + b.dx, mm: 14, frames: 2 });
          }
          await emit(r.label);
        }
      }

      for (let f = 0; f <= last; f++) {
        const card = await landed([...kept, ...units], (u) => kept.includes(u) || f >= done[units.indexOf(u)]);
        pose(r.after, card);
        if (sheetOf) {
          // the letters still to be taken lie on their sheet, which is pulled away when it is empty
          const gone = f - plan.starts[units.length - 1];
          if (gone <= 2) sheet(sheetOf.s, sheetOf.layer, sheetOf.b, Math.max(0, gone) * 150 * Math.sign(sheetOf.b.dx), true, sticker);
          units.forEach((u, i) => void (f < plan.starts[i] && loose(u.s, r.from.dx, r.from.dy, 0, 0)));
        }
        let hand: [Sprite, number, number, number] | null = null;
        let nudge: Sprite | null = null;
        units.forEach((u, i) => {
          const at = f - plan.starts[i];
          if (at < 0 || f >= done[i]) return;
          const s = u.s, turn = turns[i];
          const askew = i === crooked ? 0.22 * Math.sign(turn) : 0;
          if (at === LAND) cue({ kind: 'press', x: s.cx });
          if (at < LAND) {
            const [way, lift, rot] = ([[0.42, 34, 1], [0.07, 17, 0.8], [0, 3, 0.5]] as const)[at];
            const off = at === 2 && askew ? 1 : 0;
            const dx = r.from.dx * way + 6 * off, dy = r.from.dy * way + 4 * off;
            loose(s, dx, dy, lift, turn * rot + askew);
            hand = [s, dx, dy, lift];
          } else {
            // lies crooked; a picture later a finger pushes it round
            const half = at === LAND ? 1 : 0.4;
            loose(s, 6 * half, 4 * half, 1.5, (turn * 0.5 + askew) * half);
            if (at === LAND + 1) nudge = s;
          }
        });
        const push = nudge as Sprite | null, take = hand as [Sprite, number, number, number] | null;
        if (push) finger(push.x + push.w, push.y + push.h, 0.85);
        else if (take && hands) pinch(...take);
        else if (take) finger(take[0].x + take[1] + take[0].w + 5, take[0].y + take[2] + take[0].h - 4 - take[3] * 0.4, 0.85);
        await emit(r.label);
      }
    };

    /** The words change: what is different is picked up (or all of it swept away), the new letters are laid. */
    const playRetext = async (beat: Beat): Promise<void> => {
      const id = beat.ids[0];
      const label = `change the words of ${script.layer(id).name || 'the lettering'}`;
      const before = await photo();
      const layer = script.layer(id);
      if (motionOf(layer) === 'write') {
        const were = waysOf(layer, before, null);
        present.delete(id);
        const bare = await photo();
        const span = (ways: readonly Way[]): void => {
          const at = boxOfWays(ways);
          if (at) look([withHand(at, handMm, 'tool')], CLOSER);
        };
        span(were);
        // (the desk stays as it is meanwhile: the lettering is not gone from it)
        await trail(before, bare, were, 7, label, undefined, before);
        stale.delete(id);
        present.add(id);
        const after = await photo();
        const now = waysOf(script.layer(id), after, null);
        span(now);
        await trail(bare, after, now, traceFrames(layer), label, undefined, after);
        return;
      }
      const old = await unitsOf(id, before);
      stale.delete(id);
      const after = await photo();
      const now = await unitsOf(id, after);
      // the same paper letter, where it was or pushed along a little (centred words move when one letter is wider)
      const same = (o: Unit, n: Unit): boolean => Math.abs(o.s.w - n.s.w) <= 2 && Math.abs(o.s.h - n.s.h) <= 2 && Math.abs(o.s.y - n.s.y) <= 2 && Math.abs(o.s.x - n.s.x) <= n.s.w * 0.9 && differ(o.s.img, n.s.img) < 14;
      const was = new Map<Unit, Unit>(); // letter that stays -> what it was
      const used = new Set<Unit>();
      for (const n of now) {
        const o = old.find((q) => !used.has(q) && same(q, n));
        if (o) (was.set(n, o), used.add(o));
      }
      const kept = now.filter((n) => was.has(n));
      const out = old.filter((o) => !used.has(o));
      const added = now.filter((n) => !was.has(n));
      const side = benchRight ? 1 : -1;
      const all = [...old, ...now];
      if (!all.length) return;
      look([withHand(union(all.map((u) => boxAt(u.s))), handMm, 'hand')]);
      if (out.length) {
        stale.add(id);
        // a few letters are picked up one by one; with nothing to keep, one sweep of the hand takes the whole word
        const sweep = !kept.length;
        const takes = sweep ? out.map(() => 1) : rowPlan(out.length, true).starts.map((v) => v + 1);
        const last = takes[takes.length - 1] + 3;
        for (let f = 0; f <= last; f++) {
          const card = await landed(old, (u) => f < takes[out.indexOf(u)] || !out.includes(u));
          pose(before, card);
          if (takes.includes(f)) cue({ kind: 'paper', x: out[takes.indexOf(f)].s.cx });
          let hand: (() => void) | null = f ? null : () => finger(out[0].s.cx, out[0].s.cy + 6);
          out.forEach((u, i) => {
            const at = f - takes[i];
            if (at < 0 || at > 2) return;
            const s = u.s;
            const [far, lift] = sweep ? ([[0.08, 5], [0.35, 9], [0.8, 12]] as const)[at] : ([[0.01, 12], [0.1, 30], [0.45, 38]] as const)[at];
            const dx = side * cardW * far, dy = sweep ? far * (20 + (i % 3) * 34) : far * 120;
            loose(s, dx, dy, lift, side * far * (sweep ? 1.6 + (i % 4) * 0.5 : 0.8));
            if (!sweep) hand = () => pinch(s, dx, dy, lift);
            else if (i === 0) hand = () => finger(s.cx + dx - side * 26, s.cy + dy);
          });
          (hand as (() => void) | null)?.();
          await emit(label);
        }
        stale.delete(id);
      }
      // the letters that stay are pushed to their new places
      const shifted = kept.filter((n) => Math.abs(was.get(n)!.s.x - n.s.x) > 1.5);
      if (shifted.length) {
        const card = await landed(now, (u) => kept.includes(u) && !shifted.includes(u));
        for (const left of [0.6, 0.15]) {
          pose(before, card);
          for (const n of shifted) held(n.s, (was.get(n)!.s.x - n.s.x) * left, 0, 1.5, 0);
          const n = shifted[0];
          finger(n.s.cx + (was.get(n)!.s.x - n.s.x) * left, n.s.cy + n.s.h * 0.3);
          await emit(label);
        }
      }
      await layRow(added, { label, after, from: { dx: side * cardW * 0.45, dy: 60 }, quick: false, kept });
    };

    // ---- along a line: writing, drawing, yarn, glitter --------------------------------------------------------------------
    const lengthOf = (l: readonly Pt[]): number => l.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
    /**
     * From `base` to `top` along the strokes, one after the other, the hand's shadow at the tip. Only what lies under the
     * line so far is taken from `top`; the last frames show all of it. `change`: frames in which a pen is put away and the next one fetched, in all.
     */
    const trail = async (base: Photo, top: Photo, ways: readonly Way[], frames: number, label: string, flecks?: string, desk?: Photo, change = 0): Promise<void> => {
      const lengths = ways.map((w) => Math.max(4, lengthOf(w.lines[0] ?? [])));
      const [mask, mg] = canvasOf(cardW * RES, cardH * RES);
      const [part, pg] = canvasOf(cardW * RES, cardH * RES);
      let tip: Pt = [cardX + cardW / 2, cardY + cardH / 2];
      const sewn: { needle: { line: readonly Pt[]; share: number; colour: string } | null } = { needle: null };
      /** Takes what lies under so much of the line (film px) out of `top`, into `part`. */
      const written = (left: number): void => {
        sewn.needle = null;
        mg.setTransform(RES, 0, 0, RES, -cardX * RES, -cardY * RES);
        mg.clearRect(cardX, cardY, cardW, cardH);
        mg.lineCap = mg.lineJoin = 'round';
        for (let i = 0; i < ways.length && left > 1e-6; i++) {
          const share = Math.min(1, left / lengths[i]);
          left -= lengths[i];
          const colour = ways[i].thread;
          if (colour) sewn.needle = { line: ways[i].lines[0], share, colour };
          mg.lineWidth = ways[i].w;
          ways[i].lines.forEach((line, n) => {
            const upTo = lineUpTo(line, share);
            if (!upTo.length) return;
            mg.beginPath();
            mg.moveTo(upTo[0][0], upTo[0][1]);
            for (const p of upTo) mg.lineTo(p[0] + 0.01, p[1]);
            mg.stroke();
            if (!n) tip = upTo[upTo.length - 1];
          });
        }
        pg.globalCompositeOperation = 'copy';
        pg.drawImage(top.img, 0, 0);
        pg.globalCompositeOperation = 'destination-in';
        pg.drawImage(mask, 0, 0);
      };
      let f = 0;
      for (const at of picturesOf(lengths, ways.map((w) => w.ink), frames, pen ? change : 0)) {
        written(at.left);
        if ('to' in at) {
          // one pen is put away, the next one fetched: the hand leaves with the one and comes back with the other
          const { next, away } = changing(at.j, at.of), colour = ways[next ? at.to : at.to - 1].ink ?? pen!.colour, [x, y] = next ? (ways[at.to].lines[0]?.[0] ?? tip) : tip;
          pose(desk ?? base, base);
          g.drawImage(part, cardX, cardY, cardW, cardH);
          if (hands) hands.tool(pen!.tool, colour, x, y, { away });
          else finger(x, y, 1 - away);
          await emit(label);
          continue;
        }
        f++;
        const { needle } = sewn;
        if (pen) pen = { ...pen, colour: ways[at.on].ink ?? pen.colour };
        cue({ kind: flecks ? 'glitter' : tracing, key: label, x: tip[0] });
        pose(desk ?? base, base);
        g.drawImage(part, cardX, cardY, cardW, cardH);
        if (flecks) {
          g.fillStyle = flecks;
          for (let i = 0; i < 40; i++) g.fillRect(tip[0] + (rnd() - 0.5) * 34, tip[1] - rnd() * 46, 2, 2);
          if (hands) hands.tool('shaker', flecks, tip[0], tip[1] - 46, { lift: f % 2 ? 6 : 0 });
          else finger(tip[0] + 8, tip[1] - 40, 0.8);
        } else if (needle) {
          // (drawn in card mm, as on screen; never quite at an end, or there would be no needle to see)
          const s = k / mm;
          const line = needle.line.map(([x, y]): Pt => [x / s, y / s]), share = Math.min(0.99, Math.max(0.01, needle.share));
          g.save();
          g.scale(s, s);
          drawNeedle(g, line, share, needle.colour, !!hands);
          g.restore();
          if (hands) {
            const [x, y] = needleHeld(line, share, needle.colour);
            hands.hand('tips', x * s, y * s, { tips: true });
          }
        } else if (hands && pen) hands.tool(pen.tool, pen.colour, tip[0], tip[1]);
        else if (hands && laid) hands.hand('tips', tip[0], tip[1], { tips: true });
        else finger(tip[0], tip[1]);
        await emit(label);
      }
      for (let i = 0; i < 2; i++) {
        pose(desk ?? top, top);
        // (a card hand is seen leaving by itself)
        if (!i && ways.length && !hands) finger(tip[0] + 46, tip[1] + 34, 0.6);
        await emit(label);
      }
    };

    let tracing: Cue['kind'] = 'paper';
    /** With hands: what the hand writes with, and whether it lays down yarn. */
    let pen: { tool: ToolId; colour: string } | null = null, laid = false;
    /** The line a yarn or a poured glitter follows. */
    const waysOf = (layer: Layer, on: Photo, s: Sprite | null): Way[] => {
      const mine = on.ways.get(layer.id);
      if (mine) return mine;
      const perMm = 1 / mm;
      if (layer.kind === 'craft' && layer.craft === 'thread') {
        // one way per stroke: the needle goes from letter to letter
        const m = layerMatrix(layer, null);
        return threadStrokes(layer, perMm).map((l) => ({ lines: [l.map(([x, y]): Pt => { const [u, v] = mat3Apply(m, x, y); return [cardX + u * k, cardY + v * k]; })], w: 4.5 * perMm * k, thread: layer.color }));
      }
      if (layer.kind === 'craft' && layer.craft === 'pins') {
        // one way through the holes in the order they were pricked: a needle without thread
        const m = layerMatrix(layer, null);
        const line: Pt[] = [];
        const h = layer.holes ?? [];
        for (let i = 0; i < h.length; i += 3) {
          const [u, v] = mat3Apply(m, h[i], h[i + 1]);
          line.push([cardX + u * k, cardY + v * k]);
        }
        return line.length ? [{ lines: [line], w: 4 * perMm * k, thread: 'none' }] : [];
      }
      if (layer.kind === 'craft' && layer.path) {
        const m = layerMatrix(layer, null);
        // (a card mended with gold: one crack after the other)
        return (layer.mend?.cracks.map((c) => c.line) ?? [layer.path]).map((path) => ({ lines: [path.map(([x, y]): Pt => {
          const [u, v] = mat3Apply(m, x, y);
          return [cardX + u * k, cardY + v * k];
        })], w: layer.sizeMm * perMm * k * Math.abs(layer.transform.scale) * (layer.craft === 'cotton' ? 1.4 : 4) + 6 }));
      }
      if (layer.kind !== 'glitter') return [];
      const poured = layer.actions.flatMap((a) => (a.k === 'pour' && a.path ? [{ lines: [a.path.map(([x, y]): Pt => [cardX + x * perMm * k, cardY + y * perMm * k])], w: a.streamMm * perMm * k * 2.4 + 8 }] : []));
      if (poured.length || !s) return poured;
      // poured all over the glue: back and forth across wherever it landed
      const rows = Math.max(2, Math.ceil(s.h / 40));
      const line = Array.from({ length: rows }, (_, i): Pt[] => {
        const y = s.y + (s.h * (i + 0.5)) / rows, ends: Pt[] = [[s.x, y], [s.x + s.w, y]];
        return i % 2 ? ends.reverse() : ends;
      }).flat();
      return [{ lines: [line], w: (s.h / rows) * 1.4 }];
    };

    const nameOf = (l: Layer): string => l.name || 'piece';
    /** Writing, drawing, yarn or glitter arrives along its line. Without a line to follow it is simply laid on the card. */
    const playTrace = async (beat: Beat, layer: Layer): Promise<void> => {
      const id = layer.id;
      const label = `${motionOf(layer)} ${nameOf(layer)}`;
      const tool = layer.kind === 'text' ? layer.written?.tool : undefined;
      tracing = tool === 'crayon' ? 'crayon' : tool === 'pencil' || tool === 'ballpoint' ? 'pencil' : layer.kind === 'text' ? 'felt' : 'paper';
      const strokes = motionOf(layer) === 'strokes';
      if (strokes) shown.set(id, beat.from ?? 0);
      if (strokes && !beat.from) present.delete(id);
      const before = await photo();
      present.add(id);
      if (strokes) shown.set(id, beat.upto ?? Infinity);
      const after = await photo();
      const s = layer.kind === 'glitter' || layer.kind === 'craft' ? spriteOf(id, after, before) : null;
      let ways = waysOf(layer, after, s);
      if (strokes) ways = ways.slice(beat.from ?? 0, beat.upto);
      // (writing in several colours: one pen after the other)
      const writes = motionOf(layer) === 'write', turns = writes ? turnsOf(ways.map((w) => ({ color: w.ink ?? '' }))) : [];
      if (turns.length > 1) ways = turns.flatMap((t) => t.strokes.map((i) => ways[i]));
      const at = boxOfWays(ways);
      // (a sewing hand has only the very ends of its fingers there)
      if (at) look([withHand(at, handMm, layer.kind === 'craft' && (layer.craft === 'thread' || layer.craft === 'yarn') ? 'hand' : 'tool')], CLOSER);
      const frames = beat.style === 'short' ? 5 : traceFrames(layer, strokes ? ways.length : undefined);
      if (layer.kind === 'text' && layer.written) pen = { tool: penOf(layer.written.tool), colour: layer.written.strokes?.[beat.from ?? 0]?.c ?? turns[0]?.colour ?? '#3a3a3a' };
      laid = layer.kind === 'craft';
      await trail(before, after, ways, frames, label, s && layer.kind === 'glitter' ? s.colour : undefined, undefined, beat.style === 'short' ? 0 : penFrames(layer));
      pen = null;
      laid = false;
    };

    /** A thing from the craft box: taken in the fingers, set down and pressed. */
    const playThing = async (beat: Beat, layer: Layer): Promise<void> => {
      const label = `add ${nameOf(layer)}`;
      const before = await photo();
      present.add(layer.id);
      const after = await photo();
      const s = spriteOf(layer.id, after, before);
      if (s) {
        look([withHand(boxAt(s), handMm, 'hand')]);
        const off = { dx: (benchRight ? 1 : -1) * cardW * 0.55, dy: 90 };
        for (const u of [0.35, 0.62, 0.86]) {
          const p = carryPose(u, off, 54);
          pose(before, before);
          held(s, p.dx, p.dy, p.lift, p.rot);
          pinch(s, p.dx, p.dy, p.lift);
          await emit(label);
        }
        for (let i = 0; i < 2; i++) {
          pose(after, after);
          if (!i) cue({ kind: layer.kind === 'craft' && layer.craft === 'button' ? 'button' : 'press', x: s.cx });
          // (a card hand presses nearer the rim: it covers what a shadow does not)
          finger(s.cx + s.w * 0.15, s.cy + s.h * (hands ? 0.4 : 0.2));
          await emit(label);
        }
      }
      for (let i = 0; i < 2; i++) {
        pose(after, after);
        await emit(label);
      }
    };

    // ---- the beats ---------------------------------------------------------------------------------------------------------
    const playAdd = async (beat: Beat): Promise<void> => {
      const layer = script.layer(beat.ids[0]);
      const motion = motionOf(layer);
      // (the card comes back from the post: no hand brings the marks, they are simply there)
      if (postMarks(layer)) {
        present.add(layer.id);
        const after = await photo();
        cue({ kind: 'press', x: cardX + cardW / 2 });
        for (let i = 0; i < 8; i++) {
          pose(after, after);
          await emit('through the post');
        }
        return;
      }
      // only pieces of paper and craft box things can be laid in one row: the others arrive each in its own way
      if (beat.ids.length > 1 && !beat.ids.every((id) => ['letters', 'cut', 'craft'].includes(motionOf(script.layer(id))))) {
        for (const id of beat.ids) await playAdd({ ...beat, ids: [id] });
        return;
      }
      if (traced(motion)) return playTrace(beat, layer);
      if (motion === 'craft' && beat.ids.length === 1 && beat.style === 'full') return playThing(beat, layer);
      const label = `add ${beat.ids.length > 1 ? `${beat.ids.length} pieces` : layer.name}`;
      const before = await photo();
      for (const id of beat.ids) present.add(id);
      const after = await photo();
      const from = benchRight ? 1 : -1;
      // lettering arrives letter by letter; so do pieces that came in one step and get the full treatment
      if (inLetters(layer) || (beat.ids.length > 1 && beat.style === 'full')) {
        const units: Unit[] = [];
        for (const id of beat.ids) units.push(...(await unitsOf(id, after)));
        const whole = beat.ids.length === 1 ? spriteOf(beat.ids[0], after, before) : null;
        if (beat.style === 'full' && whole) {
          if (inLetters(layer)) whole.parts = units.flatMap((u) => u.s.parts);
          const b = clearOf(whole, benchFor(whole));
          look([withHand(sheetBox(whole, b), handMm, 'cut'), withHand(boxAt(whole), handMm, 'hand')]);
          await layRow(units, { label, after, from: b, quick: false, sheetOf: { s: whole, layer, b } });
        } else {
          look(units.map((u) => withHand(boxAt(u.s), handMm, 'hand')));
          await layRow(units, { label, after, from: { dx: from * cardW * 0.45, dy: 60 }, quick: beat.style === 'short' });
        }
        return;
      }
      const sprites = beat.ids.flatMap((id) => spriteOf(id, after, before) ?? []);
      const s = sprites[0];
      if (!s) {
        pose(after, after);
        await emit(label);
        return;
      }
      // a sticker in a hurry still comes off its sheet: the same way, with fewer pictures
      const quick = beat.style === 'short';
      if (quick && motion === 'glue') {
        look([withHand(boxAt(s), handMm, 'tool')]);
        for (const t of [0.5, 1]) {
          pose(before, before);
          g.save();
          g.beginPath();
          g.rect(s.x, s.y, s.w * t, s.h);
          g.clip();
          g.drawImage(after.img, cardX, cardY, cardW, cardH);
          g.restore();
          gluing(s, t, true);
          await emit(label);
        }
        pose(after, after);
        cue({ kind: 'press', x: s.cx, wet: true });
        await emit(label);
        return;
      }
      if (quick && motion !== 'sticker') {
        look([withHand(union(sprites.map((one) => boxAt(one))), handMm, 'hand')]);
        const off = { dx: from * cardW * 0.8, dy: 40 };
        for (const u of [0.3, 0.55, 0.82]) {
          const p = carryPose(u, off, 40);
          pose(before, before);
          for (const one of sprites) held(one, p.dx, p.dy, p.lift, p.rot * from);
          // a lighter shadow: many of these follow each other
          finger(s.x + p.dx + s.w * 0.74, s.y + p.dy + s.h * 0.72 - 22, 0.55);
          await emit(label);
        }
        for (let i = 0; i < 2; i++) {
          pose(after, after);
          if (!i) cue({ kind: 'press', x: s.cx });
          await emit(label);
        }
        return;
      }

      const press = async (): Promise<void> => {
        for (const u of [0.475, 0.825]) {
          const p = pressPose(u);
          pose(after, after);
          if (u < 0.5) cue({ kind: 'press', x: s.cx, wet: layer.kind !== 'tape' });
          finger(s.x + s.w * p.at[0], s.y + s.h * p.at[1]);
          await emit(label);
        }
        for (let i = 0; i < (quick ? 0 : 3); i++) {
          pose(after, after);
          await emit(label);
        }
      };

      if (layer.kind === 'glue') {
        look([withHand(boxAt(s), handMm, 'tool')]);
        for (const t of [0.2, 0.4, 0.6, 0.8, 1]) {
          // what is squeezed out so far is the card's own glue
          pose(before, before);
          g.save();
          g.beginPath();
          g.rect(s.x, s.y, s.w * t, s.h);
          g.clip();
          g.drawImage(after.img, cardX, cardY, cardW, cardH);
          g.restore();
          gluing(s, t, true);
          await emit(label);
        }
        for (let i = 0; i < 4; i++) {
          pose(after, after);
          await emit(label);
        }
        return;
      }
      if (layer.kind === 'tape') {
        // pulled off the roll along the strip, torn, pressed
        const cx = cardX + layer.transform.x * k, cy = cardY + layer.transform.y * k;
        const len = (layer.lengthMm / mm) * k * layer.transform.scale, wide = (layer.widthMm / mm) * k * layer.transform.scale;
        const c = Math.cos(layer.transform.rotation), n = Math.sin(layer.transform.rotation);
        const end = (t: number): Pt => [cx + c * len * (t - 0.5), cy + n * len * (t - 0.5)];
        const roll = props.roll(layer.color);
        const size = Math.max(0.6, Math.min(1.1, (wide * 2.2) / 108));
        look([withHand(boxAt(s), handMm, 'tool')]);
        /** The hand has the roll by its rim. */
        const rolled = (x: number, y: number): void => hands?.hold([Array.from({ length: 24 }, (_, i): Pt => [x + 50 * size * Math.cos(i * 0.2618), y + 50 * size * Math.sin(i * 0.2618)])]);
        const strip = (t: number): void => {
          g.save();
          g.translate(cx, cy);
          g.rotate(layer.transform.rotation);
          g.beginPath();
          g.rect(-len / 2 - 30, -wide, len * t + 30, wide * 2);
          g.rotate(-layer.transform.rotation);
          g.translate(-cx, -cy);
          g.clip();
          held(s, 0, 0, 3, 0);
          g.restore();
        };
        pose(before, before);
        prop(roll, ...end(-0.5), 0.3, size, 22);
        rolled(...end(-0.5));
        await emit(label);
        for (const t of [0.06, 0.4, 0.72, 1]) {
          const [x, y] = end(t);
          pose(before, before);
          cue({ kind: 'tapePull', key: 'tape', x: x });
          strip(t);
          prop(roll, x + c * 54 * size, y + n * 54 * size, t * 5, size, 12);
          rolled(x + c * 54 * size, y + n * 54 * size);
          await emit(label);
        }
        const [x, y] = end(1);
        pose(before, before);
        strip(1);
        prop(roll, x + c * 130, y + n * 130 - 30, 6, size, 34);
        rolled(x + c * 130, y + n * 130 - 30);
        cue({ kind: 'tapeRip', x });
        await emit(label);
        await press();
        return;
      }

      const b = benchFor(s);
      const sticker = 'sticker' in layer && !!layer.sticker;
      // one framing for the whole job, from the sheet to the pressing: the sheet and its scissors, the glue and the spot
      look([withHand(sheetBox(s, b), handMm, sticker ? 'hand' : 'cut'), withHand(boxAt(s), handMm, 'tool')]);
      for (const slide of quick ? [0] : [260 * from, 60 * from]) {
        pose(before, before);
        sheet(s, layer, b, slide, false, sticker);
        if (slide) cue({ kind: 'paper', key: 'sheet', x: s.cx + b.dx });
        await emit(label);
      }
      if (sticker) {
        // die cut already: a corner is picked up and it comes off its backing
        for (const t of quick ? [0.35] : [0.12, 0.3, 0.5]) {
          pose(before, before);
          sheet(s, layer, b, 0, true, true);
          finger(...peeled({ ...s, x: s.x + b.dx, y: s.y + b.dy }, t));
          await emit(label);
        }
      } else {
        const look = resolveLook(final, layer);
        const torn = look.cut.tool === 'torn';
        const thick = getPaperType(look.paper.type).thicknessMm ?? 0.1;
        const along = s.rings.reduce((n, r) => n + lengthOf(r), 0) * (mm / k);
        // two snips in four pictures: open, shut, open, shut; a long cut is one slow closing over all four. A torn edge is
        // pulled apart the whole way.
        const long = !torn && along >= LONG_CUT_MM;
        for (const [i, t] of [0.2, 0.46, 0.73, 0.96].entries()) {
          pose(before, before);
          sheet(s, layer, b, 0, false);
          cutting(s, b.dx, b.dy, t, long ? 0.27 - (0.22 * i) / 3 : i % 2 ? 0.05 : 0.27, torn ? [b.w, b.h] : null);
          if (torn) cue({ kind: 'tear', key: layer.id, x: s.cx + b.dx, mm: along / 4, thick });
          else if (long ? !i : !(i % 2)) cue({ kind: 'snip', x: s.cx + b.dx, mm: long ? along : along / 2, thick, frames: long ? 4 : 2 });
          await emit(label);
        }
      }
      if (!quick) {
        pose(before, before);
        sheet(s, layer, b, 0, true, sticker);
        held(s, b.dx, b.dy, 24, -0.03 * from);
        pinch(s, b.dx, b.dy, 24);
        await emit(label);
      }
      // the sheet goes away (its offcuts stay on the desk), glue goes on where the piece will lie
      // (a sewn piece gets no glue)
      const dry = sticker || resolveLook(final, layer).glue.type === 'stitched';
      if (!dry)
        for (const amount of [0.45, 1]) {
          pose(after, before);
          gluing(s, amount, true);
          held(s, b.dx, b.dy, 6, -0.02 * from);
          await emit(label);
        }
      for (const u of quick ? [0.66] : [0.34, 0.58, 0.82]) {
        const p = carryPose(u, b, 46);
        pose(after, before);
        if (!dry) gluing(s, 1, false);
        held(s, p.dx, p.dy, p.lift, p.rot * from);
        pinch(s, p.dx, p.dy, p.lift);
        await emit(label);
      }
      await press();
    };

    const playRemove = async (beat: Beat): Promise<void> => {
      const id = beat.ids[0];
      const layer = script.layer(id);
      const label = `peel off ${layer.name}`;
      const before = await photo();
      present.delete(id);
      binned.add(id);
      const after = await photo();
      if (traced(motionOf(layer))) {
        // ink, yarn and glitter are not peeled: they are rubbed or brushed away along their line
        const ink = spriteOf(id, before, after);
        tracing = 'paper';
        await trail(before, after, waysOf(layer, before, ink), beat.style === 'full' ? 7 : 4, `take away ${layer.name}`);
        return;
      }
      const s = spriteOf(id, before, after);
      if (!s) return;
      look([withHand(boxAt(s), handMm, 'hand')]);
      // a moment of doubt before it comes off
      for (const near of beat.style === 'full' ? [60, 14, 0] : [0]) {
        pose(before, before);
        finger(s.x + 10 + near, s.y + 10 + near);
        await emit(label);
      }
      for (const t of layer.kind === 'craft' ? [] : beat.style === 'full' ? [0.14, 0.3, 0.46, 0.62, 0.8] : [0.3, 0.7]) {
        pose(before, after);
        finger(...peeled(s, t));
        await emit(label);
      }
      // carried to where the desk has it from now on
      const had = new Set(before.scene.scraps.map((p) => p.key));
      const mine = after.scene.scraps.find((p) => !p.discs && !had.has(p.key));
      const tx = mine ? cardX + (mine.x / mm) * k : W + 140, ty = mine ? cardY + (mine.y / mm) * k : s.cy;
      // (to the scraps: as far as they are on the table in the picture)
      if (tx > 0 && tx < W) look([withHand(boxAt(s), handMm, 'hand'), withHand(boxOf(tx - s.w / 2, ty - s.h / 2, s.w, s.h), handMm, 'hand')]);
      for (const [u, lift] of [[0.35, 48], [0.75, 42], [0.97, 10]] as const) {
        const dx = (tx - s.cx) * u, dy = (ty - s.cy) * u;
        pose(before, after);
        held(s, dx, dy, lift, u * 0.5);
        pinch(s, dx, dy, lift);
        await emit(label);
      }
      for (let i = 0; i < 2; i++) {
        pose(after, after);
        await emit(label);
      }
    };

    const playMove = async (beat: Beat): Promise<void> => {
      const id = beat.ids[0];
      const label = `move ${script.layer(id).name}`;
      const before = await photo();
      // the card with the piece away, so it does not show twice while it is carried
      const bare = await photo(new Set([...present].filter((x) => x !== id)));
      unmoved.delete(id);
      const after = await photo();
      const a = spriteOf(id, before, bare), b = spriteOf(id, after, bare);
      if (!a || !b) return;
      look([withHand(boxAt(a), handMm, 'hand'), withHand(boxAt(b), handMm, 'hand')]);
      pose(before, before);
      finger(a.x + a.w * 0.74, a.y + a.h * 0.6);
      await emit(label);
      for (const [u, lift] of [[0, 14], [0.3, 30], [0.7, 28], [0.96, 8]] as const) {
        const one = u < 0.5 ? a : b, q = u < 0.5 ? u : u - 1;
        const dx = (b.cx - a.cx) * q, dy = (b.cy - a.cy) * q;
        pose(after, bare);
        if (!u) cue({ kind: 'paper', x: one.cx });
        held(one, dx, dy, lift, 0.02 - u * 0.03);
        pinch(one, dx, dy, lift);
        await emit(label);
      }
      pose(after, after);
      cue({ kind: 'press', x: b.cx });
      finger(b.cx, b.cy);
      await emit(label);
      pose(after, after);
      await emit(label);
    };

    const playBeat = async (beat: Beat): Promise<void> => {
      if (beat.kind === 'add') {
        // a sewn piece is laid down first, then the needle goes round it
        const l = beat.ids.length === 1 && beat.style === 'full' ? script.layer(beat.ids[0]) : undefined;
        const sewn = !!l && (l.kind === 'image' || l.kind === 'shape') && resolveLook(final, l).glue.type === 'stitched';
        if (sewn) bare.add(l.id);
        await playAdd(beat);
        if (sewn) await sewRound(l);
      } else if (beat.kind === 'draw') await playTrace(beat, script.layer(beat.ids[0]));
      else if (beat.kind === 'remove') await playRemove(beat);
      else if (beat.kind === 'retext') await playRetext(beat);
      else await playMove(beat);
    };
    const sewRound = async (layer: Layer): Promise<void> => {
      const before = await photo();
      bare.delete(layer.id);
      const after = await photo();
      const s = k / mm; // film px per card mm
      const rings = (after.outlines.get(layer.id) ?? []).map((r) => r.map(([x, y]): Pt => [x / s, y / s]));
      const colour = resolveLook(final, layer).glue.thread ?? SEAM_THREAD;
      const ways = seamLines(rings, SEAM_INSET_MM).map((l) => ({ lines: [l.map(([x, y]): Pt => [x * s, y * s])], w: 5 * s, thread: colour }));
      tracing = 'paper';
      await trail(before, after, ways, 22, `sew ${nameOf(layer)}`);
    };

    /** Everything of the page is on it, also whatever was left out of the story. */
    const complete = async (): Promise<Photo> => {
      for (const it of script.items) if (!it.mistake) for (const id of it.ids) present.add(id);
      stale.clear();
      shown.clear();
      unmoved.clear();
      return photo();
    };
    /** The plain other side of a page with a shape: its paper alone. */
    const blank = (face: Photo, paper: string): HTMLCanvasElement => {
      const [c, cg] = canvasOf(face.img.width, face.img.height);
      cg.drawImage(face.img, 0, 0);
      cg.globalCompositeOperation = 'source-in';
      cg.fillStyle = paper;
      cg.fillRect(0, 0, c.width, c.height);
      return c;
    };
    /**
     * The card's leaf swinging on its fold, seen at `angle` from lying closed (0) to lying open (180), with a little
     * perspective: the free edge comes towards the camera. It shows `face`, past upright the plain back of its paper.
     */
    const leaf = (face: Photo, angle: number, paper: string): void => {
      const top = final.opening?.fold === 'top';
      const long = top ? cardH : cardW, across = top ? cardW : cardH;
      const hinge = top ? cardY : cardX;
      const middle = top ? cardX + cardW / 2 : cardY + cardH / 2;
      const c = Math.cos(angle), up = Math.sin(angle);
      /** Where the leaf is at `u` (0 the fold, 1 the free edge): along the card, and half its width there. */
      const at = (u: number): [number, number] => {
        const z = u * long * up, p = (long * 5) / (long * 5 - z);
        const mid = hinge + long / 2;
        return [mid + (hinge + u * long * c - mid) * p, (across / 2) * p];
      };
      const put = (a: number, half: number): Pt => (top ? [middle + half, a] : [a, middle + half]);
      // its shadow on whatever lies under it: further off the higher the leaf is
      const lift = long * up;
      const [far, half] = at(1);
      // (a leaf with a shape is put together beside the picture first: its shadow and the shade on it are the shape's)
      const apart = shaped ? canvasOf(W * RES, H * RES) : null, on = apart ? apart[1] : g;
      if (apart) on.scale(RES, RES);
      else g.save();
      if (!apart) {
      g.filter = `blur(${Math.round(4 + lift * 0.03)}px)`;
      g.fillStyle = 'rgba(20,8,0,0.34)';
      trace(g, [[put(hinge, -across / 2), put(far, -half), put(far, half), put(hinge, across / 2)].map(([x, y], i): Pt => (i === 1 || i === 2 ? [x + lift * 0.22, y + lift * 0.14] : [x, y]))]);
      g.fill();
      g.restore();
      }
      // the leaf, slice by slice from the fold
      const n = 90;
      const img = apart && c <= 0.05 ? blank(face, paper) : face.img;
      for (let i = 0; i < n; i++) {
        const [a0, h0] = at(i / n), [a1] = at((i + 1) / n);
        const from = Math.min(a0, a1), size = Math.abs(a1 - a0) + 0.8;
        if (c <= 0.05 && !apart) {
          g.fillStyle = paper;
          if (top) g.fillRect(middle - h0, from, 2 * h0, size);
          else g.fillRect(from, middle - h0, size, 2 * h0);
        } else if (top) on.drawImage(img, 0, (i / n) * img.height, img.width, img.height / n, middle - h0, from, 2 * h0, size);
        else on.drawImage(img, (i / n) * img.width, 0, img.width / n, img.height, from, middle - h0, size, 2 * h0);
      }
      const outline: Pt[] = [put(hinge, -across / 2), put(far, -half), put(far, half), put(hinge, across / 2)];
      on.save();
      if (apart) on.globalCompositeOperation = 'source-atop';
      trace(on, [outline]);
      on.fillStyle = `rgba(20,8,0,${0.04 + 0.22 * up})`;
      on.fill();
      on.restore();
      g.save();
      if (apart) {
        shade('rgba(20,8,0,0.4)', 6 + lift * 0.05, lift * 0.22, lift * 0.14);
        g.drawImage(apart[0], 0, 0, W, H);
      }
      // the thickness of the paper along the free edge, and the crease it swings on
      g.lineCap = 'round';
      if (!apart) for (const [width, style, ends] of [[5, '#d9d0bd', [put(far, -half), put(far, half)]], [2, 'rgba(60,40,20,0.55)', [put(hinge, -across / 2), put(hinge, across / 2)]]] as const) {
        g.lineWidth = width;
        g.strokeStyle = style;
        g.beginPath();
        g.moveTo(...ends[0]);
        g.lineTo(...ends[1]);
        g.stroke();
      }
      g.restore();
      const tip = put(far, half * 0.55);
      if (hands) hands.hand('pinch', tip[0], tip[1], { under: [outline] });
      else finger(tip[0] + 4, tip[1], 0.9);
    };
    /** To the front or the back the card closes over its fold (the new page is on the leaf); else it opens (the old one is). */
    const turnPage = async (from: Photo, to: Photo, page: PageId): Promise<void> => {
      const closes = page === 'front' || page === 'back';
      look([]);
      const paper = averageColour((() => {
        const [c, cg] = canvasOf(cardW, cardH);
        cg.drawImage(from.img, 0, 0, cardW, cardH);
        return c;
      })());
      for (const degrees of closes ? [135, 93, 40] : [40, 93, 135]) {
        pose(to, closes ? from : to);
        leaf(closes ? to : from, (degrees * Math.PI) / 180, paper);
        cue({ kind: 'paper', key: 'leaf', x: W / 2, thick: 0.3 });
        await emit('turn the page');
      }
      if (closes) {
        // and down it goes: the page lies where the old one did
        pose(to, to);
        await emit('turn the page');
      }
    };

    let ended: Photo | null = null;
    for (const [i, part] of parts.entries()) {
      script = part;
      present.clear();
      binned.clear();
      shown.clear();
      unmoved.clear();
      stale.clear();
      for (const id of part.startWith) present.add(id);
      for (const id of part.movers) unmoved.add(id);
      for (const id of part.rewrites) stale.add(id);
      // (a drawing is not there before its first stroke)
      for (const b of part.beats) if (b.kind === 'add' && b.upto !== undefined) shown.set(b.ids[0], 0);
      // what was cut off so far stays on the table
      if (ended) lying.splice(0, lying.length, ...ended.scene.scraps);
      // another page is another card to the camera: nothing kept from the last one
      for (const p of photos.values()) if (p !== ended) p.img.close();
      photos.clear();
      painted = null;
      const first = await photo();
      if (!ended) {
        // the card is put on the table
        for (const u of [0.05, 0.45, 0.8, 1, 1, 1]) {
          const q = 1 - easeInOut(u);
          pose(first, first, 560 * q, 260 * q);
          // (by the edge on its own side, where the camera can see it)
          const x = cardX + 560 * q, y = cardY + 260 * q;
          if (hands && u < 1) hands.hand('pinch', hands.left ? x + 12 : x + cardW - 12, Math.min(H * 0.72, y + cardH * 0.7), { lift: 12 * q, under: [[[x, y], [x + cardW, y], [x + cardW, y + cardH], [x, y + cardH]]] });
          if (u === 0.8) cue({ kind: 'paper', x: W / 2, thick: 0.3 });
          await emit('the card');
        }
      } else {
        await turnPage(ended, first, part.page!);
        ended.img.close();
      }
      for (const beat of part.beats) await playBeat(beat);
      if (i === parts.length - 1) break;
      // the page as it ended, seen whole, before it is turned
      ended = await complete();
      look([]);
      for (let n = 0; n < PAGE_HOLD; n++) {
        if (n === PAGE_HOLD - 1) Object.assign(cam, home);
        pose(ended, ended);
        await emit(`page done ${part.page}`);
      }
    }
    // the finished card stays, seen whole (with whatever was left out of the story but is on the card)
    let last = await complete();
    // the finished card, a little closer, with the table round it
    work = [];
    aim = frameFor(cardArea, [], END_CLOSER, cardArea);
    planned = frames + END_POSES;
    for (let i = 0; i < END_POSES; i++) {
      if (real.crease && i === Math.round(END_POSES / 3)) {
        crumpled = true;
        last = await complete();
        cue({ kind: 'paper', x: W / 2, thick: 0.3 });
      }
      pose(last, last);
      await emit('finished');
    }

    const events = o.sound ? eventsFrom(cues, { skill: cardSkill(final) }) : [];
    const video = await sink.finish(o.sound ? mix(events, frames / FPS, await loadBlades()) : undefined);
    o.onProgress?.(1);
    painter.dispose();
    for (const p of photos.values()) p.img.close();
    return { ...video, events, frames, seconds: frames / FPS, ms: performance.now() - t0, beats: whole.beats.map((b) => `${b.kind} ${b.style} ${b.ids.map((i) => whole.layer(i).name).join('+')}`) };
  } finally {
    sink.close();
    eng.releaseGpu();
    eng.detach();
    releaseGpu(glCanvas);
  }
}
