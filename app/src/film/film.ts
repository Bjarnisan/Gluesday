/**
 * EXPERIMENT (making-of film): the undo history played back as stop motion and encoded to WebM in the browser. Nothing in the
 * app calls this yet. The card states are photographed by an offscreen Engine (the real renderer), the offcuts are the desk's
 * own painter, and the motion between states is composed on a 2D canvas, one held pose per frame, offline.
 */
import { deskScene } from '../desk/scene';
import { DeskPaint2D } from '../desk/ui/paint2d';
import { deskViewOf } from '../desk/ui/DeskLayer';
import { getAssetBitmap } from '../assets/assetStore';
import { engine as liveEngine, type Engine } from '../engine/Engine';
import type { ID, Layer, Project } from '../model/types';
import { layoutOf } from '../render/capture/caps';
import { filmSteps, type FilmStep } from './steps';
import { writeWebm, type Chunk } from './webm';

export interface FilmOptions {
  /** Oldest first, the finished card last (past snapshots + the current project). */
  states: readonly Project[];
  fps?: number;
  width?: number;
  height?: number;
  onPose?: (canvas: HTMLCanvasElement, index: number, label: string) => void;
}
export interface FilmResult {
  webm: Uint8Array;
  frames: number;
  seconds: number;
  /** Time spent photographing card states / composing and encoding, ms. */
  renderMs: number;
  composeMs: number;
  steps: string[];
}

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;
interface Photo {
  img: ImageBitmap;
  outlines: Map<ID, Pt[][]>;
}
interface Sprite {
  img: HTMLCanvasElement;
  /** Top left in film px, and the outline in film px. */
  x: number;
  y: number;
  rings: Pt[][];
  cx: number;
  cy: number;
  colour: string;
}

const canvasOf = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')!];
};
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const trace = (g: Ctx, rings: readonly Pt[][], dx = 0, dy = 0): void => {
  g.beginPath();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)));
    g.closePath();
  }
};

/** A plain wooden table top, drawn once. */
function table(W: number, H: number): HTMLCanvasElement {
  const [c, g] = canvasOf(W, H);
  const rnd = mulberry(7);
  g.fillStyle = '#8a6343';
  g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; ) {
    const h = 130 + rnd() * 70;
    g.fillStyle = `rgba(${rnd() < 0.5 ? '40,20,8' : '190,140,90'},${0.05 + rnd() * 0.09})`;
    g.fillRect(0, y, W, h);
    g.fillStyle = 'rgba(30,14,5,0.35)';
    g.fillRect(0, y, W, 1.5);
    y += h;
  }
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * W, y = rnd() * H, len = 30 + rnd() * 240;
    g.strokeStyle = `rgba(${rnd() < 0.6 ? '45,22,8' : '205,160,110'},${0.04 + rnd() * 0.12})`;
    g.lineWidth = 0.5 + rnd() * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + len * 0.3, y + rnd() * 5 - 2.5, x + len * 0.6, y + rnd() * 5 - 2.5, x + len, y + rnd() * 4 - 2);
    g.stroke();
  }
  const v = g.createRadialGradient(W * 0.42, H * 0.38, H * 0.2, W * 0.5, H * 0.5, W * 0.75);
  v.addColorStop(0, 'rgba(255,235,200,0.10)');
  v.addColorStop(1, 'rgba(20,8,0,0.38)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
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

export async function makeFilm(o: FilmOptions): Promise<FilmResult> {
  const fps = o.fps ?? 10, W = o.width ?? 1280, H = o.height ?? 896;
  const final = o.states[o.states.length - 1];
  const steps = filmSteps(o.states);
  const t0 = performance.now();

  // ---- photograph every card state with an engine of its own --------------------------------------------------------------
  const EngineCtor = liveEngine.constructor as new (opts: { viewport?: boolean }) => Engine;
  const eng = new EngineCtor({ viewport: false });
  eng.attach(document.createElement('canvas'));
  const mm = 25.4 / final.canvas.dpi;
  let cardW = Math.round(W * 0.6), cardH = Math.round((cardW * final.canvas.heightPx) / final.canvas.widthPx);
  if (cardH > H * 0.85) (cardH = Math.round(H * 0.85)), (cardW = Math.round((cardH * final.canvas.widthPx) / final.canvas.heightPx));
  const cardX = Math.round((W - cardW) / 2), cardY = Math.round((H - cardH) / 2);
  const k = cardW / final.canvas.widthPx; // film px per canvas px

  const photos = new Map<Project, Photo>();
  const photo = async (p: Project): Promise<Photo> => {
    const hit = photos.get(p);
    if (hit) return hit;
    eng.setProject(p);
    const blob = await eng.exportPng(k);
    const whole = await createImageBitmap(blob);
    const f = layoutOf(p).frameRect;
    // only the card itself: any table margin of the photograph is cut off, the film has its own table
    const img = await createImageBitmap(whole, Math.max(0, Math.round(-f[0] * k)), Math.max(0, Math.round(-f[1] * k)), cardW, cardH);
    const outlines = new Map<ID, Pt[][]>(p.layers.map((l) => [l.id, eng.outlines(l.id).map((r) => r.map(([x, y]): Pt => [cardX + x * k, cardY + y * k]))]));
    const made = { img, outlines };
    photos.set(p, made);
    return made;
  };
  const empty: Project = { ...o.states[0], layers: o.states[0].layers };
  await photo(empty);
  for (const s of steps) (await photo(s.before), await photo(s.after));
  await photo(final);
  const renderMs = performance.now() - t0;

  // ---- the desk -----------------------------------------------------------------------------------------------------------
  const wood = table(W, H);
  const pics = new Map<ID, ImageBitmap>();
  for (const id of Object.keys(final.assets)) await getAssetBitmap(id).then((b) => void pics.set(id, b), () => undefined);
  const layersEver = new Map<ID, Layer>(o.states.flatMap((s) => s.layers.map((l) => [l.id, l] as const)));
  const desks = new Map<Project, { img: HTMLCanvasElement; scene: ReturnType<typeof deskScene> }>();
  const desk = (p: Project) => {
    let d = desks.get(p);
    if (!d) {
      const [c] = canvasOf(W, H);
      const scene = deskScene(p, (l) => eng.builder.latest(l.id));
      new DeskPaint2D(c, (id) => pics.get(id) ?? null).paint(scene, { ...deskViewOf(p, { zoom: k, panX: cardX, panY: cardY }, { w: W, h: H }, 1, true), keepOut: null });
      desks.set(p, (d = { img: c, scene }));
    }
    return d;
  };

  // ---- frames -------------------------------------------------------------------------------------------------------------
  const [stage, g] = canvasOf(W, H);
  const [out, og] = canvasOf(W, H);
  const rnd = mulberry(1224);
  const chunks: Chunk[] = [];
  let failed: unknown = null;
  const encoder = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  encoder.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: 5_000_000, framerate: fps });
  let frames = 0;
  const emit = async (label: string, still = false): Promise<void> => {
    og.setTransform(1, 0, 0, 1, 0, 0);
    og.drawImage(wood, 0, 0);
    // the camera and the table were touched: the whole picture sits a hair differently, and the lamp flickers
    const j = still ? 0.25 : 1;
    og.translate(W / 2 + (rnd() - 0.5) * 3.2 * j, H / 2 + (rnd() - 0.5) * 3.2 * j);
    og.rotate((rnd() - 0.5) * 0.004 * j);
    og.scale(1.006, 1.006);
    og.drawImage(stage, -W / 2, -H / 2);
    og.setTransform(1, 0, 0, 1, 0, 0);
    const flick = (rnd() - 0.5) * 0.05 * j;
    og.fillStyle = flick > 0 ? `rgba(255,244,220,${flick})` : `rgba(20,10,0,${-flick})`;
    og.fillRect(0, 0, W, H);
    const f = new VideoFrame(out, { timestamp: (frames * 1e6) / fps, duration: 1e6 / fps });
    encoder.encode(f, { keyFrame: frames % 30 === 0 });
    f.close();
    o.onPose?.(out, frames, label);
    frames++;
    while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
  };

  /** Table (transparent here: the wood is under the stage), scraps, the card with its shadow. */
  const base = (scraps: Project, card: Photo | null, cardDx = 0, cardDy = 0): void => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(desk(scraps).img, 0, 0);
    if (!card) return;
    g.save();
    g.shadowColor = 'rgba(20,8,0,0.5)';
    g.shadowBlur = 16;
    g.shadowOffsetX = 5;
    g.shadowOffsetY = 8;
    g.drawImage(card.img, cardX + cardDx, cardY + cardDy);
    g.restore();
  };

  const spriteOf = (id: ID, on: Photo, without: Photo): Sprite | null => {
    let rings = (on.outlines.get(id) ?? []).filter((r) => r.length > 2);
    let mask: HTMLCanvasElement | null = null;
    if (!rings.length) {
      // tape and brushed glue have no outline: whatever differs between the two photographs is the thing
      const [a, ag] = canvasOf(cardW, cardH);
      ag.drawImage(without.img, 0, 0);
      ag.globalCompositeOperation = 'difference';
      ag.drawImage(on.img, 0, 0);
      const d = ag.getImageData(0, 0, cardW, cardH);
      let x0 = cardW, y0 = cardH, x1 = -1, y1 = -1;
      for (let i = 0; i < d.data.length; i += 4) {
        const hit = d.data[i] + d.data[i + 1] + d.data[i + 2] > 36;
        d.data[i + 3] = hit ? 255 : 0;
        if (hit) {
          const x = (i / 4) % cardW, y = (i / 4 / cardW) | 0;
          (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
        }
      }
      if (x1 < 0) return null;
      ag.globalCompositeOperation = 'source-over';
      ag.putImageData(d, 0, 0);
      mask = a;
      rings = [[[cardX + x0, cardY + y0], [cardX + x1, cardY + y0], [cardX + x1, cardY + y1], [cardX + x0, cardY + y1]]];
    }
    const xs = rings.flatMap((r) => r.map((p) => p[0])), ys = rings.flatMap((r) => r.map((p) => p[1]));
    const x = Math.floor(Math.min(...xs)) - 4, y = Math.floor(Math.min(...ys)) - 4;
    const w = Math.ceil(Math.max(...xs)) + 4 - x, h = Math.ceil(Math.max(...ys)) + 4 - y;
    const [c, cg] = canvasOf(w, h);
    if (mask) cg.drawImage(mask, cardX - x, cardY - y);
    else {
      trace(cg, rings, -x, -y);
      cg.fill('nonzero');
      cg.lineWidth = 3;
      cg.lineJoin = 'round';
      cg.stroke();
    }
    cg.globalCompositeOperation = 'source-in';
    cg.drawImage(on.img, cardX - x, cardY - y);
    return { img: c, x, y, rings, cx: x + w / 2, cy: y + h / 2, colour: averageColour(c) };
  };

  /** A piece held above the table: the higher, the further and softer its shadow. */
  const held = (s: Sprite, dx: number, dy: number, lift: number, rot: number): void => {
    g.save();
    g.translate(s.cx + dx - lift * 0.25, s.cy + dy - lift * 0.55);
    g.rotate(rot);
    g.scale(1 + lift * 0.0022, 1 + lift * 0.0022);
    g.shadowColor = `rgba(20,8,0,${0.55 - lift * 0.004})`;
    g.shadowBlur = 2 + lift * 0.7;
    g.shadowOffsetX = 1 + lift * 0.55;
    g.shadowOffsetY = 2 + lift * 1.1;
    g.drawImage(s.img, -s.img.width / 2, -s.img.height / 2);
    g.restore();
  };

  /** A finger pressing: never a drawn hand, only the soft shadow one casts, reaching in from the bottom right. */
  const touch = (x: number, y: number, a = 1): void => {
    g.save();
    g.translate(x, y);
    g.rotate(-0.7);
    // palm, two curled fingers and the pressing one, all out of focus: a hand above the lamp's light
    g.filter = 'blur(16px)';
    g.fillStyle = `rgba(35,16,2,${0.19 * a})`;
    g.beginPath();
    g.ellipse(34, 205, 92, 112, -0.2, 0, Math.PI * 2);
    g.roundRect(-30, -14, 58, 190, 29);
    g.roundRect(26, 62, 52, 110, 26);
    g.roundRect(72, 92, 46, 100, 23);
    g.roundRect(-20, 260, 130, 800, 60);
    g.fill('nonzero');
    g.filter = 'blur(4px)';
    g.fillStyle = `rgba(35,16,2,${0.14 * a})`;
    g.beginPath();
    g.ellipse(0, 4, 17, 21, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };

  /** The tip of the glue bottle. */
  const nozzle = (x: number, y: number): void => {
    g.save();
    g.translate(x, y);
    g.rotate(-0.7);
    g.shadowColor = 'rgba(20,8,0,0.4)';
    g.shadowBlur = 9;
    g.shadowOffsetX = 12;
    g.shadowOffsetY = 16;
    g.fillStyle = '#d5531f';
    g.beginPath();
    g.moveTo(-2, 0);
    g.lineTo(2, 0);
    g.lineTo(11, -34);
    g.lineTo(-11, -34);
    g.closePath();
    g.fill();
    g.fillStyle = '#efe9da';
    g.beginPath();
    g.roundRect(-30, -150, 60, 117, 14);
    g.fill();
    g.restore();
  };

  const glue = (s: Sprite, amount: number): void => {
    const w = s.img.width, h = s.img.height, r = mulberry(Math.round(s.cx * 31 + s.cy));
    g.save();
    trace(g, s.rings);
    g.clip('nonzero');
    g.lineCap = g.lineJoin = 'round';
    const rows = Math.max(2, Math.min(7, Math.round(h / 45)));
    const pts: Pt[] = [];
    for (let i = 0; i <= rows; i++) {
      const y = s.y + 8 + ((h - 16) * i) / rows;
      const a: Pt = [s.x + w * 0.14 + r() * 8, y + r() * 8 - 4], b: Pt = [s.x + w * 0.86 - r() * 8, y + r() * 8 - 4];
      pts.push(...(i % 2 ? [b, a] : [a, b]));
    }
    const n = Math.max(2, Math.round(pts.length * amount));
    for (const [width, style, off] of [[11, 'rgba(70,52,20,0.30)', 2.5], [8.5, 'rgba(226,210,160,0.85)', 0], [2.2, 'rgba(255,255,250,0.95)', -2]] as const) {
      g.lineWidth = width;
      g.strokeStyle = style;
      g.beginPath();
      pts.slice(0, n).forEach(([x, y], i) => (i ? g.lineTo(x + off, y + off) : g.moveTo(x + off, y + off)));
      g.stroke();
    }
    g.restore();
  };

  const scissors = (x: number, y: number, a: number, open: number): void => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.scale(1.7, 1.7);
    g.translate(-4, 0);
    g.shadowColor = 'rgba(20,8,0,0.45)';
    g.shadowBlur = 6;
    g.shadowOffsetX = 8;
    g.shadowOffsetY = 12;
    for (const side of [-1, 1]) {
      g.save();
      g.rotate(side * open);
      g.fillStyle = '#9a9fa8';
      g.strokeStyle = '#4d515a';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(16, 0);
      g.lineTo(-26, side * 8);
      g.lineTo(-28, side * 1);
      g.closePath();
      g.fill();
      g.stroke();
      g.strokeStyle = '#b4372c';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-28, side * 4);
      g.lineTo(-46, side * 10);
      g.stroke();
      g.beginPath();
      g.ellipse(-60, side * 17, 17, 12, side * 0.35, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    g.fillStyle = '#6d7077';
    g.beginPath();
    g.arc(-27, 0, 3.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };

  /** The outline cut as far as `t` (0..1) of its whole length, with the scissors at the end of the cut. */
  const cutting = (s: Sprite, dx: number, dy: number, t: number): void => {
    const lens = s.rings.map((r) => r.reduce((n, p, i) => n + Math.hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]), 0));
    let left = lens.reduce((a, b) => a + b, 0) * t;
    let tip: [number, number, number] | null = null;
    g.save();
    g.strokeStyle = 'rgba(30,18,8,0.85)';
    g.lineWidth = 2.6;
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
    if (tip && t < 1) scissors(tip[0], tip[1], tip[2], 0.08 + 0.22 * rnd());
  };

  /** Where the coloured sheet lies while the piece is cut from it: on the side away from the scrap pile. */
  const benchFor = (s: Sprite): { dx: number; dy: number; w: number; h: number } => {
    const w = Math.max(170, s.img.width + 56), h = Math.max(140, s.img.height + 48);
    const mid = Math.max(w / 2 + 14, cardX / 2);
    const bx = final.desk?.left ? W - mid : mid;
    const by = Math.min(H - h / 2 - 14, Math.max(h / 2 + 14, H * 0.5 + (s.cy - H / 2) * 0.5));
    return { dx: bx - s.cx, dy: by - s.cy, w, h };
  };

  const sheet = (s: Sprite, layer: Layer, b: { dx: number; dy: number; w: number; h: number }, slide: number, hole: boolean): void => {
    const x = s.cx + b.dx - b.w / 2 + slide, y = s.cy + b.dy - b.h / 2;
    const [c, cg] = canvasOf(b.w, b.h);
    cg.fillStyle = layer.kind === 'image' || layer.kind === 'text' ? '#f3efe4' : s.colour;
    cg.fillRect(0, 0, b.w, b.h);
    const r = mulberry(Math.round(s.cx + s.cy * 3));
    for (let i = 0; i < (b.w * b.h) / 90; i++) {
      cg.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(30,20,10,0.08)';
      cg.fillRect(r() * b.w, r() * b.h, 1 + r() * 2.5, 1);
    }
    if (hole) {
      cg.globalCompositeOperation = 'destination-out';
      trace(cg, s.rings, b.w / 2 - s.cx, b.h / 2 - s.cy);
      cg.fill('evenodd');
    }
    g.save();
    g.shadowColor = 'rgba(20,8,0,0.45)';
    g.shadowBlur = 8;
    g.shadowOffsetX = 3;
    g.shadowOffsetY = 5;
    g.drawImage(c, x, y);
    g.restore();
    if (!hole) {
      g.drawImage(s.img, s.x + b.dx + slide, s.y + b.dy);
      g.save();
      g.setLineDash([5, 4]);
      g.strokeStyle = 'rgba(40,30,20,0.55)';
      trace(g, s.rings, b.dx + slide, b.dy);
      g.stroke();
      g.restore();
    }
  };

  const playAdd = async (step: Extract<FilmStep, { kind: 'add' }>): Promise<void> => {
    const layer = step.layer, label = `add ${layer.name}`;
    const before = await photo(step.before), after = await photo(step.after);
    const s = spriteOf(layer.id, after, before);
    if (!s) {
      base(step.after, after);
      await emit(label);
      await emit(label);
      return;
    }
    if (layer.kind === 'glue' || layer.kind === 'glitter') {
      for (const u of [0.25, 0.5, 0.75, 1]) {
        base(step.before, before);
        g.save();
        g.beginPath();
        g.rect(s.x, s.y, s.img.width * u, s.img.height);
        g.clip();
        g.drawImage(after.img, cardX, cardY);
        g.restore();
        nozzle(s.x + s.img.width * u, s.cy + (u === 0.25 || u === 0.75 ? -0.22 : 0.22) * s.img.height);
        await emit(label);
      }
      base(step.after, after);
      await emit(label);
      return;
    }
    if (layer.kind === 'tape') {
      // nothing to cut: it comes down from above and is pressed
      for (const [dx, dy, lift] of [[150, -120, 60], [40, -30, 40], [4, -4, 16]] as const) {
        base(step.before, before);
        held(s, dx, dy, lift, dx * 0.0006);
        await emit(label);
      }
      for (const u of [0.25, 0.75]) {
        base(step.after, after);
        touch(s.x + s.img.width * u, s.cy);
        await emit(label);
      }
      return;
    }
    const b = benchFor(s);
    const from = b.dx > 0 ? 1 : -1;
    for (const slide of [260 * from, 70 * from]) {
      base(step.before, before);
      sheet(s, layer, b, slide, false);
      await emit(label);
    }
    for (const t of [0.22, 0.5, 0.78, 1]) {
      base(step.before, before);
      sheet(s, layer, b, 0, false);
      cutting(s, b.dx, b.dy, t);
      await emit(label);
    }
    base(step.before, before);
    sheet(s, layer, b, 0, true);
    held(s, b.dx - 6 * from, b.dy - 4, 26, -0.03 * from);
    await emit(label);
    // the sheet goes away (its offcuts stay on the desk) and glue goes on
    for (const amount of [0.45, 1]) {
      base(step.after, before);
      glue(s, amount);
      held(s, b.dx, b.dy, 8, -0.02 * from);
      await emit(label);
    }
    for (const [u, lift, rot] of [[0.62, 46, -0.05], [0.22, 34, -0.035], [0.03, 16, 0.02], [0, 5, 0.012]] as const) {
      base(step.after, before);
      glue(s, 1);
      held(s, b.dx * u + (rnd() - 0.5) * 3, b.dy * u + (rnd() - 0.5) * 3, lift, rot * from);
      await emit(label);
    }
    for (const [u, v] of [[0.36, 0.42], [0.66, 0.6]] as const) {
      base(step.after, after);
      touch(s.x + s.img.width * u, s.y + s.img.height * v);
      await emit(label);
    }
    base(step.after, after);
    await emit(label);
  };

  const playRemove = async (step: Extract<FilmStep, { kind: 'remove' }>): Promise<void> => {
    const label = `peel off ${step.layer.name}`;
    const before = await photo(step.before), after = await photo(step.after);
    const s = spriteOf(step.layer.id, before, after);
    if (!s) return;
    // a moment of doubt before it comes off
    for (const u of [0, 0, 1]) {
      base(step.before, before);
      if (u) touch(s.x + 14, s.y + 14);
      await emit(label);
    }
    const w = s.img.width, h = s.img.height, len = Math.hypot(w, h);
    const dx = w / len, dy = h / len; // the fold moves from the top left corner to the bottom right
    const [back, bg] = canvasOf(w, h);
    bg.drawImage(s.img, 0, 0);
    bg.globalCompositeOperation = 'source-atop';
    bg.fillStyle = 'rgba(244,238,224,0.93)';
    bg.fillRect(0, 0, w, h);
    const span = w * dx + h * dy;
    for (const t of [0.14, 0.28, 0.42, 0.56, 0.7, 0.84]) {
      base(step.before, after);
      const c = span * t; // the fold: points p with p . d = c, in the sprite's own frame
      const half = (keep: 1 | -1): void => {
        const px = dx * c, py = dy * c, R = len * 2;
        g.beginPath();
        g.moveTo(px - dy * R, py + dx * R);
        g.lineTo(px + dy * R, py - dx * R);
        g.lineTo(px + dy * R + dx * R * keep, py - dx * R + dy * R * keep);
        g.lineTo(px - dy * R + dx * R * keep, py + dx * R + dy * R * keep);
        g.closePath();
        g.clip();
      };
      g.save();
      g.translate(s.x, s.y);
      half(1);
      g.drawImage(s.img, 0, 0);
      g.restore();
      g.save();
      g.translate(s.x, s.y);
      half(1);
      g.shadowColor = 'rgba(20,8,0,0.5)';
      g.shadowBlur = 14;
      g.shadowOffsetX = 8;
      g.shadowOffsetY = 12;
      // mirrored across the fold
      g.transform(1 - 2 * dx * dx, -2 * dx * dy, -2 * dx * dy, 1 - 2 * dy * dy, 2 * c * dx, 2 * c * dy);
      g.drawImage(back, 0, 0);
      g.restore();
      touch(s.x + 2 * c * dx, s.y + 2 * c * dy, 0.8);
      await emit(label);
    }
    // it is carried to where the desk has it from now on
    const mine = desk(step.after).scene.scraps.filter((p) => !p.discs && !desk(step.before).scene.scraps.some((q) => q.key === p.key));
    const to = mine.length ? [cardX + (mine[0].x / mm) * k, cardY + (mine[0].y / mm) * k] : [W + 120, s.cy];
    for (const [u, lift] of [[0.3, 50], [0.7, 44], [0.95, 14]] as const) {
      base(step.before, after);
      held(s, (to[0] - s.cx) * u, (to[1] - s.cy) * u, lift, u * 0.5);
      await emit(label);
    }
    for (let i = 0; i < 3; i++) {
      base(step.after, after);
      await emit(label);
    }
  };

  const playMove = async (step: Extract<FilmStep, { kind: 'move' }>): Promise<void> => {
    const label = `move ${step.layer.name}`;
    const before = await photo(step.before), after = await photo(step.after);
    // the card with the piece away, so it does not show twice while it is carried
    const gone: Project = { ...step.after, layers: step.after.layers.filter((l) => l.id !== step.layer.id) };
    const bare = await photo(gone);
    const a = spriteOf(step.layer.id, before, bare), b = spriteOf(step.layer.id, after, bare);
    if (!a || !b) return;
    base(step.before, before);
    touch(a.cx, a.cy);
    await emit(label);
    for (const [u, lift] of [[0, 14], [0.3, 30], [0.68, 28], [0.95, 10]] as const) {
      base(step.after, bare);
      held(u < 0.5 ? a : b, (b.cx - a.cx) * (u < 0.5 ? u : u - 1), (b.cy - a.cy) * (u < 0.5 ? u : u - 1), lift, 0.02 - u * 0.03);
      await emit(label);
    }
    for (const u of [1, 0]) {
      base(step.after, after);
      if (u) touch(b.cx, b.cy);
      await emit(label);
    }
  };

  // the card sheet is put on the table
  const first = await photo(empty);
  for (const [dx, dy] of [[520, 260], [170, 80], [30, 14], [0, 0], [0, 0], [0, 0]] as const) {
    base(empty, first, dx, dy);
    await emit('the card');
  }
  for (const step of steps) {
    if (step.kind === 'add') await playAdd(step);
    else if (step.kind === 'remove') await playRemove(step);
    else if (step.kind === 'move') await playMove(step);
    else {
      base(step.before, await photo(step.before));
      touch(W / 2, H / 2);
      await emit('change');
      base(step.after, await photo(step.after));
      for (let i = 0; i < 3; i++) await emit('change');
    }
  }
  // the finished card stays
  base(final, await photo(final));
  for (let i = 0; i < Math.round(fps * 2.5); i++) await emit('finished', true);

  await encoder.flush();
  encoder.close();
  if (failed) throw failed;
  eng.releaseGpu();
  eng.detach();
  const webm = writeWebm(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: (frames * 1000) / fps });
  return {
    webm, frames, seconds: frames / fps, renderMs, composeMs: performance.now() - t0 - renderMs,
    steps: steps.map((s) => `${s.kind} ${'layer' in s ? s.layer.name : ''}`.trim()),
  };
}
