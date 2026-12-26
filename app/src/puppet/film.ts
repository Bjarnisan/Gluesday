/**
 * The singing-pet film: the card lies on the table, scissors cut the jaw out of one of its pictures, a split pin goes in,
 * the pet sings while a letter jumps for every note, and (unless the maker is God-like) the jaw falls off. The card is
 * photographed by an offscreen Engine (the real renderer), the extra bits are paper cut by the same engine under the same
 * lamp, and each picture is composed on a 2D canvas. The project itself is never changed.
 */
import { redoIfLost, releaseGpu } from '../gpu/loss';
import { getAssetBlob } from '../assets/assetStore';
import { engine as liveEngine, layerMatrix, type Engine } from '../engine/Engine';
import { table } from '../film/film';
import { FPS } from '../film/plan';
import { filmHands } from '../film/hands';
import { handShadow, type Prop } from '../film/props';
import { videoSink, type Video } from '../film/sink';
import { cutOut } from '../crumple/record';
import { candleOut } from '../model/candle';
import { captureFor, withCapture } from '../model/capture';
import { createProject, createShapeLayer, createTextLayer, fitLetteringSize } from '../model/factory';
import type { Layer, PaperTypeId, Project, ShapeLayer, TextLayer, Vec2 } from '../model/types';
import { seeded } from '../motion/handMotion';
import { asCut, asStraight } from '../model/cardShapes';
import { layoutOf } from '../render/capture/caps';
import { mat3Apply } from '../render/glkit';
import { effectiveDefault } from '../state/pieceDefaults';
import { wavSamples } from './clips';
import type { Face, P } from './face';
import { jawShape, turnAbout, type Jaw } from './jaw';
import type { PuppetSettings } from './model';
import { CENTRE, loadRecorded } from './recordings';
import { loadBlades } from '../sound/scissors';
import { mouthOpen, timing, TUNES, type Timing } from './score';
import { letterings, sitters } from './sitters';
import { measure, sounding, soundTrack, type Singer, type SoundReport } from './sound';

export interface PuppetOptions {
  project: Project;
  settings: PuppetSettings;
  sound?: boolean;
  signal?: AbortSignal;
  onProgress?: (done: number) => void;
  onPose?: (canvas: HTMLCanvasElement, index: number) => void;
  format?: 'auto' | 'webm';
}
export interface PuppetResult extends Video {
  frames: number;
  seconds: number;
  ms: number;
  /** Measured on the sound that went into the film. */
  report: SoundReport;
  /** The recordings could not be read, so the computer sang. */
  standIn: boolean;
}

const W = 1280, H = 896;
/** A split pin's head at card size. */
const PIN_MM = 4.2;
type Ctx = CanvasRenderingContext2D;

const canvasOf = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')!];
};
const trace = (g: Ctx, rings: readonly (readonly P[])[]): void => {
  g.beginPath();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }
};
const strokePath = (g: Ctx, pts: readonly P[]): void => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
};
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
const ease = (u: number): number => clamp(u) * clamp(u) * (3 - 2 * clamp(u));

/** Paper bits, each photographed on its own under the card's lamp. Outline px = film px, (0, 0) = the bit's own middle. */
interface Part {
  pts: Vec2[];
  colour: string;
  paper: PaperTypeId;
}
const round = (rx: number, ry: number, n = 48, cx = 0, cy = 0): Vec2[] => Array.from({ length: n }, (_, i): Vec2 => [cx + rx * Math.cos((i / n) * Math.PI * 2), cy + ry * Math.sin((i / n) * Math.PI * 2)]);
/** A ring as one outline: round the outside, a hair-thin slit in, round the inside the other way. */
const ring = (cx: number, cy: number, rx: number, ry: number, ix: number, iy: number): Vec2[] => [...round(rx, ry, 40, cx, cy), [cx + rx, cy], [cx + ix, cy], ...round(ix, iy, 40, cx, cy).reverse(), [cx + ix, cy]];
const flip = (pts: Vec2[]): Vec2[] => pts.map(([x, y]) => [x, -y] as Vec2).reverse();
/** One half of a pair of paper scissors, pivot at (0, 0): a long pointed blade ahead, the shank crossing to a finger ring behind. */
const BLADE: Vec2[] = [[104, 1], [70, -5], [30, -10], [6, -11], [-9, -7], [-11, 2], [2, 6], [40, 4], [80, 3]];
const SHANK: Vec2[] = [[-2, -7], [-12, 3], [-46, 24], [-53, 15], [-13, -7]];
const FINGER: Vec2[] = ring(-70, 27, 27, 19, 17, 11);
const STEEL = '#c9ced6', GRIP = '#b4372c';
const half = (turn: (p: Vec2[]) => Vec2[]): Part[] => [
  { pts: turn(SHANK), colour: STEEL, paper: 'foil' },
  { pts: turn(BLADE), colour: STEEL, paper: 'foil' },
  { pts: turn(FINGER), colour: GRIP, paper: 'cardstock' },
];
const BITS = {
  mouth: [{ pts: [[-220, -220], [220, -220], [220, 220], [-220, 220]] as Vec2[], colour: '#8c2230', paper: 'construction' }],
  tongue: [{ pts: round(90, 70), colour: '#e8808f', paper: 'construction' }],
  white: [{ pts: round(80, 80), colour: '#f6f2e6', paper: 'cardstock' }],
  pupil: [{ pts: round(80, 80), colour: '#171311', paper: 'construction' }],
  brass: [{ pts: round(60, 60), colour: '#d5a640', paper: 'foil' }],
  bladeA: half((p) => p),
  bladeB: half(flip),
} satisfies Record<string, Part[]>;
type BitName = keyof typeof BITS;

async function makeBits(eng: Engine, like: Project, res: number): Promise<Record<BitName, Prop>> {
  const SIZE = 600;
  const sheet = createProject({ name: 'bits', styleId: like.styleId, sizeMm: { w: (SIZE * 25.4) / like.canvas.dpi, h: (SIZE * 25.4) / like.canvas.dpi } });
  const out = {} as Record<BitName, Prop>;
  for (const name of Object.keys(BITS) as BitName[]) {
    const layers: ShapeLayer[] = (BITS[name] as Part[]).map((part, i) => ({
      ...createShapeLayer(sheet, 'polygon', part.colour),
      id: `bit_${name}_${i}`,
      points: part.pts,
      width: 200,
      height: 200,
      seed: 31 + i,
      elevationMm: 0.2,
      transform: { x: SIZE / 2, y: SIZE / 2, rotation: 0, scale: 1, flipX: false },
      look: { paper: { type: part.paper }, cut: { marginMm: 0, skill: 0.95 } } as ShapeLayer['look'],
    }));
    eng.setProject({ ...sheet, layers, lighting: like.lighting, finish: like.finish });
    const photo = await createImageBitmap(await eng.exportPng(res));
    const rings = layers.flatMap((l) => eng.outlines(l.id)).filter((r) => r.length > 2);
    const xs = rings.flatMap((r) => r.map((p) => p[0])), ys = rings.flatMap((r) => r.map((p) => p[1]));
    const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys));
    const w = Math.ceil(Math.max(...xs)) - x0, h = Math.ceil(Math.max(...ys)) - y0;
    const [img, g] = canvasOf(w * res, h * res);
    g.scale(res, res);
    g.translate(-x0, -y0);
    for (const l of layers) {
      trace(g, eng.outlines(l.id));
      g.fill();
    }
    g.globalCompositeOperation = 'source-in';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(photo, x0 * res, y0 * res, img.width, img.height, 0, 0, img.width, img.height);
    photo.close();
    out[name] = { img, ox: SIZE / 2 - x0, oy: SIZE / 2 - y0, w, h };
  }
  return out;
}

const SCALE = { small: 1.35, middle: 1, big: 0.75 } as const;

/** Who sings: the recordings that come along, the computer, or the person's barks out of the project, ready to be tuned. */
export async function singerOf(s: PuppetSettings): Promise<Singer> {
  if (s.voice === 'dog' || s.voice === 'cat') {
    try {
      return { kind: 'barks', barks: await loadRecorded(s.voice, s.size), centre: CENTRE[s.voice][s.size] };
    } catch {
      // never a reason to lose the film
      return { kind: 'computer', animal: s.voice, scale: SCALE[s.size], standIn: true };
    }
  }
  if (s.voice !== 'mine' || !s.mine) return { kind: 'computer', animal: 'dog', scale: SCALE[s.size] };
  const blob = getAssetBlob(s.mine.assetId);
  const all = blob ? wavSamples(await blob.arrayBuffer()) : new Float32Array(0);
  const used = s.mine.used.length ? s.mine.used : s.mine.clips.map((_, i) => i);
  const barks = used.flatMap((i) => {
    const c = s.mine!.clips[i];
    return c && c.from + c.len <= all.length ? [{ x: all.subarray(c.from, c.from + c.len), hz: c.hz }] : [];
  });
  if (!barks.length) throw new Error('The recorded barks could not be read. Record or pick the sound again.');
  return { kind: 'barks', barks };
}

export function makePuppetFilm(o: PuppetOptions): Promise<PuppetResult> {
  return redoIfLost('film', () => puppetOnce(o), { signal: o.signal });
}

async function puppetOnce(o: PuppetOptions): Promise<PuppetResult> {
  const t0 = performance.now();
  const s = o.settings;
  const lens = withCapture({ ...o.project.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' }));
  const card: Project = cutOut({ ...candleOut(asStraight(asCut(o.project))), finish: lens });
  const pet = sitters(card).find((q) => q.id === s.layerId);
  if (!pet) throw new Error('The picture that was to sing is no longer on the card.');

  const skill = effectiveDefault(card, 'skill');
  const falls = s.falls ?? skill < 1;
  const t: Timing = timing(s.tune, falls);
  const rough = skill >= 1 ? 0 : (1 - skill) ** 2;

  let cardH = Math.round(H * 0.74), cardW = Math.round((cardH * card.canvas.widthPx) / card.canvas.heightPx);
  if (cardW > W * 0.72) (cardW = Math.round(W * 0.72)), (cardH = Math.round((cardW * card.canvas.heightPx) / card.canvas.widthPx));
  const cardX = Math.round((W - cardW) / 2), cardY = Math.round((H - cardH) * 0.22);
  const k = cardW / card.canvas.widthPx;
  const film = ([x, y]: P): P => [cardX + x * k, cardY + y * k];
  const facePt = (p: P): P => film(pet.onCanvas(p));
  const f: Face = s.face;
  const eyes = [facePt(f.eyeA), facePt(f.eyeB)].sort((a, b) => a[0] - b[0]);
  let left = facePt(f.left), right = facePt(f.right);
  if (left[0] > right[0]) [left, right] = [right, left]; // a mirrored picture
  const chin = facePt(f.chin);
  const bare = jawShape(left, right, chin);
  const jaw: Jaw = jawShape(left, right, chin, rough * bare.height * 0.12, (card.layers.find((l) => l.id === pet.id)?.seed ?? 5) % 97);

  // while it sings the face fills the picture: the box round the head, and the lettering that fits with it
  const apart = Math.max(8, Math.hypot(eyes[1][0] - eyes[0][0], eyes[1][1] - eyes[0][1]));
  const faceX = (eyes[0][0] + eyes[1][0] + chin[0] * 2) / 4;
  const eyeY = (eyes[0][1] + eyes[1][1]) / 2;
  const chinY = chin[1] + jaw.height * 0.45;
  const halfW = Math.max(apart * 1.5, jaw.width * 1.1, 30);
  let top = eyeY - apart * 1.25, bottom = chinY;
  const pxPerMm = cardW / ((card.canvas.widthPx * 25.4) / card.canvas.dpi);

  // the words: the card's own lettering when it is by the face, else words put under the chin for the film
  const tall0 = bottom - top;
  let lettering: TextLayer[] = s.words.trim()
    ? []
    : letterings(card).filter((l) => {
        const y = cardY + l.transform.y * k;
        return y > top - tall0 * 0.25 && y < bottom + tall0 * 0.45 && Math.abs(cardX + l.transform.x * k - faceX) < halfW * 1.2;
      });
  const filmCard: Project = { ...card, layers: card.layers };
  for (const l of lettering) {
    const y = cardY + l.transform.y * k, tallL = l.sizeMm * pxPerMm * l.transform.scale * l.text.split('\n').length;
    (top = Math.min(top, y - tallL * 0.7)), (bottom = Math.max(bottom, y + tallL * 0.7));
  }
  if (!lettering.length) {
    const words = (s.words.trim() || TUNES[s.tune].words).toUpperCase();
    const lines = words.length > 16 ? words.replace(/\s+/g, '\n') : words;
    const l = createTextLayer(card, lines);
    l.id = 'puppet_words';
    l.seed = 4711;
    // small words must still be read: a stencil letter keeps the holes of a B, a hand-cut one this small loses them
    l.fontId = 'stencil-cut';
    const share = clamp((halfW * 1.9) / cardW, 0.18, 0.8);
    l.sizeMm = fitLetteringSize(card, lines, l.letterSpacing, undefined, share);
    const tallL = l.sizeMm * pxPerMm * lines.split('\n').length * 1.15;
    const y = clamp(chinY + tallL * 0.65, cardY + tallL * 0.6, cardY + cardH - tallL * 0.6);
    const x = clamp(faceX, cardX + (share * cardW) / 2, cardX + cardW - (share * cardW) / 2);
    l.sizeMm *= 3; // cut larger and printed small
    l.transform = { ...l.transform, x: (x - cardX) / k, y: (y - cardY) / k, rotation: 0, scale: 1 / 3 };
    l.elevationMm = 0.3;
    filmCard.layers = [...card.layers, l];
    lettering = [l];
    bottom = Math.max(bottom, y + tallL * 0.55);
  }
  const zoom = clamp(Math.min((W * 0.94) / (halfW * 2), (H * 0.94) / (bottom - top)), 1, 3.6);
  const singing = { x: faceX, y: (top + bottom) / 2, z: zoom };
  // the card is photographed as finely as the camera comes near it
  const res = clamp(zoom, 1.5, 3.2);

  const sink = await videoSink(W, H, FPS, o.format, t.end / FPS, o.sound);
  const EngineCtor = liveEngine.constructor as new (opts: { viewport?: boolean }) => Engine;
  const eng = new EngineCtor({ viewport: false });
  const gl = document.createElement('canvas');
  const stop = (): void => {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  };

  try {
    eng.attach(gl);
    const bits = await makeBits(eng, card, res);
    const hand = handShadow();
    const wood = table();

    /** The card region of a photograph of these layers. */
    const photo = async (layers: Layer[]): Promise<HTMLCanvasElement> => {
      stop();
      const p: Project = { ...filmCard, layers };
      eng.setProject(p);
      const whole = await createImageBitmap(await eng.exportPng(k * res));
      const fr = layoutOf(p).frameRect;
      const [c, g] = canvasOf(cardW * res, cardH * res);
      g.drawImage(whole, Math.max(0, Math.round(-fr[0] * k * res)), Math.max(0, Math.round(-fr[1] * k * res)), c.width, c.height, 0, 0, c.width, c.height);
      whole.close();
      return c;
    };

    const full = await photo(filmCard.layers);
    const outline = (pet.id ? eng.outlines(pet.id) : []).map((r) => r.map((q) => film(q))).filter((r) => r.length > 2);
    // each letter: the outlines of its paper (glyph and backing), in reading order
    const letters: P[][][] = [];
    for (const l of [...lettering].sort((a, b) => a.transform.y - b.transform.y)) {
      const built = eng.builder.latest(l.id);
      if (!built) continue;
      const m = layerMatrix(l, built);
      const by = new Map<string, P[][]>();
      for (const pc of built.pieces) {
        const key = /\d+$/.exec(pc.key)?.[0] ?? pc.key;
        const rings = pc.rings.map((r) => r.map(([x, y]) => film(mat3Apply(m, x, y)))).filter((r) => r.length > 2);
        if (rings.length) by.set(key, [...(by.get(key) ?? []), ...rings]);
      }
      letters.push(...[...by].sort((a, b) => Number(a[0]) - Number(b[0])).map(([, v]) => v));
    }
    const jumping = new Set(lettering.map((l) => l.id));
    const still = filmCard.layers.filter((l) => !jumping.has(l.id));
    const base = await photo(still);
    // what lies above the singing picture stays above its mouth
    // (the card's own photo lies under everything)
    const upTo = still.slice(0, pet.id ? still.findIndex((l) => l.id === pet.id) + 1 : 0);
    // (asked of the engine while it still holds the whole card)
    const overRings = still.slice(upTo.length).map((l) => eng.outlines(l.id).map((r) => r.map((q) => film(q))).filter((r) => r.length > 2));
    const under = upTo.length < still.length ? await photo(upTo) : base;
    let above: HTMLCanvasElement | null = null;
    if (under !== base) {
      // where a piece above changes the picture (soft shadows too), and all of its paper, whatever its colour
      const [m, mg] = canvasOf(base.width, base.height);
      mg.drawImage(under, 0, 0);
      mg.globalCompositeOperation = 'difference';
      mg.drawImage(base, 0, 0);
      const d = mg.getImageData(0, 0, m.width, m.height);
      for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i] + d.data[i + 1] + d.data[i + 2] > 30 ? 255 : 0;
      mg.globalCompositeOperation = 'source-over';
      mg.putImageData(d, 0, 0);
      mg.setTransform(res, 0, 0, res, -cardX * res, -cardY * res);
      for (const rings of overRings) {
        trace(mg, rings);
        mg.fill('nonzero');
      }
      const [c, g] = canvasOf(base.width, base.height);
      g.drawImage(base, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(m, 0, 0);
      above = c;
    }

    /** The part of `from` (a card photograph) inside every one of the outlines, in film px. */
    const cut = (from: HTMLCanvasElement, clips: P[][][]): { img: HTMLCanvasElement; x: number; y: number; w: number; h: number } => {
      const pts = clips[0].flat();
      const x = Math.floor(Math.min(...pts.map((p) => p[0]))) - 2, y = Math.floor(Math.min(...pts.map((p) => p[1]))) - 2;
      const w = Math.ceil(Math.max(...pts.map((p) => p[0]))) + 2 - x, h = Math.ceil(Math.max(...pts.map((p) => p[1]))) + 2 - y;
      const [c, g] = canvasOf(w * res, h * res);
      g.setTransform(res, 0, 0, res, -x * res, -y * res);
      for (const rings of clips) {
        trace(g, rings);
        g.clip('nonzero');
      }
      g.drawImage(from, cardX, cardY, cardW, cardH);
      return { img: c, x, y, w, h };
    };
    // the card's own photo ends at the card's edge
    if (!pet.id) outline.push([[cardX, cardY], [cardX + cardW, cardY], [cardX + cardW, cardY + cardH], [cardX, cardY + cardH]]);
    const jawArt = cut(under, [[jaw.outline], ...(outline.length ? [outline] : [])]);
    const letterArt = letters.map((rings) => cut(full, [rings]));

    const [out, g] = canvasOf(W, H);
    const hands = await filmHands(g, card, skill, pxPerMm);
    const rnd = seeded(1224);
    const cam = { x: W / 2, y: H / 2, z: 1 };
    // line widths meant for a whole card would be coarse close up
    const fine = 1 / Math.max(1, zoom * 0.55);

    /** A shadow given in film px. Small paper bits keep theirs modest when the camera is close (`near`). */
    const shade = (alpha: number, blur: number, dx: number, dy: number, near = Math.min(cam.z, 2)): void => {
      g.shadowColor = `rgba(20,8,0,${alpha})`;
      g.shadowBlur = blur * near;
      g.shadowOffsetX = dx * near;
      g.shadowOffsetY = dy * near;
    };
    /** A bit of paper, `wide` film px across. */
    const bit = (p: Prop, x: number, y: number, wide: number, rot = 0, lift = 2): void => {
      const k2 = wide / p.w;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      shade(0.42, 1.5 + lift, lift * 0.6, lift);
      g.drawImage(p.img, -p.ox * k2, -p.oy * k2, p.w * k2, p.h * k2);
      g.restore();
    };
    // the scissors, in proportion to the mouth; their shadow lies on the photo, a little way off
    const sc = clamp(jaw.width / 80, 0.3, 2.4);
    const scissors = (tip: P, a: number, open: number): void => {
      if (hands) return hands.cutter(tip[0], tip[1], open);
      g.save();
      g.translate(tip[0], tip[1]);
      g.rotate(a);
      g.scale(sc, sc);
      g.translate(-52, 0); // the paper is cut about half way along the blades
      for (const [p, side] of [[bits.bladeA, -1], [bits.bladeB, 1]] as const) {
        g.save();
        g.rotate(side * open);
        shade(0.5, 5 * sc, 9 * sc, 13 * sc, cam.z);
        g.drawImage(p.img, -p.ox, -p.oy, p.w, p.h);
        g.restore();
      }
      shade(0.4, 2 * sc, sc, 2 * sc, cam.z);
      g.drawImage(bits.brass.img, -6, -6, 12, 12);
      g.restore();
    };
    const finger = (x: number, y: number, size: number): void => {
      if (hands) return hands.hand('point', x, y);
      g.save();
      g.globalAlpha = 0.27;
      g.drawImage(hand.img, x - hand.ox * size, y - hand.oy * size, hand.w * size, hand.h * size);
      g.restore();
    };
    /** A split pin: a domed brass head `d` across, and (while it is not through the paper) its two flat legs. */
    const pin = (x: number, y: number, d: number, lift: number, legs: number, rot: number, splay: number): void => {
      g.save();
      g.translate(x, y);
      if (legs > 0) {
        g.save();
        g.rotate(rot);
        for (const side of [-1, 1]) {
          g.save();
          g.rotate(side * splay);
          shade(0.4, lift * 0.5, lift * 0.3, lift * 0.5);
          const w = d * 0.3, long = d * 1.7 * legs;
          const metal = g.createLinearGradient(side < 0 ? -w : 0, 0, side < 0 ? 0 : w, 0);
          metal.addColorStop(0, '#8a6420');
          metal.addColorStop(0.45, '#f0d37a');
          metal.addColorStop(1, '#a97c2a');
          g.fillStyle = metal;
          g.beginPath();
          g.moveTo(side < 0 ? -w : 0, 0);
          g.lineTo(side < 0 ? 0 : w, 0);
          g.lineTo(side < 0 ? 0 : w * 0.7, long);
          g.lineTo(side < 0 ? -w * 0.7 : 0, long);
          g.fill();
          g.restore();
        }
        g.restore();
      }
      const r = d / 2;
      shade(0.55, 1 + lift * 0.6, lift * 0.35 + r * 0.15, lift * 0.55 + r * 0.25);
      g.fillStyle = '#9a7128';
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.shadowColor = 'transparent';
      g.clip();
      g.drawImage(bits.brass.img, -r, -r, d, d);
      const dome = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r);
      dome.addColorStop(0, 'rgba(255,250,220,0.95)');
      dome.addColorStop(0.3, 'rgba(255,220,130,0.3)');
      dome.addColorStop(0.75, 'rgba(120,80,20,0.15)');
      dome.addColorStop(1, 'rgba(60,35,5,0.7)');
      g.fillStyle = dome;
      g.fillRect(-r, -r, d, d);
      g.restore();
    };

    // the cut: along the mouth, then round the chin and back
    const way: P[] = [...jaw.outline, jaw.outline[0]];
    const lengths = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1]));
    const total = lengths.reduce((a, b) => a + b, 0);
    const along = (u: number): { done: P[]; tip: P; dir: number } => {
      let rest = total * clamp(u);
      const done: P[] = [way[0]];
      let tip = way[0], i = 0;
      for (; i < lengths.length && rest > 0; i++) {
        const q = Math.min(1, rest / (lengths[i] || 1));
        tip = [lerp(way[i][0], way[i + 1][0], q), lerp(way[i][1], way[i + 1][1], q)];
        done.push(tip);
        rest -= lengths[i];
      }
      const j = Math.min(Math.max(0, i - 1), way.length - 2), ahead = way[Math.min(way.length - 1, j + 4)];
      return { done, tip, dir: Math.atan2(ahead[1] - way[j][1], ahead[0] - way[j][0]) };
    };
    const slit = (pts: readonly P[], strength: number): void => {
      g.save();
      g.lineJoin = g.lineCap = 'round';
      for (const [off, style, width] of [[1.1 * fine, `rgba(255,250,238,${0.9 * strength})`, 2.2 * fine], [0, `rgba(35,18,8,${0.85 * strength})`, 1.6 * fine]] as const) {
        g.translate(off, off);
        g.strokeStyle = style;
        g.lineWidth = width;
        strokePath(g, pts);
        g.translate(-off, -off);
      }
      g.restore();
    };

    // eyes
    const white = [1, 1].map((v, i) => clamp(apart * 0.2 * s.eyeSize * (v + (i ? rough * 0.5 : -rough * 0.15)), 4, 90));
    const brad = PIN_MM * pxPerMm;

    /** The jaw at picture n: how far turned, where its rest point `jaw.pin` is, and how high it floats. */
    const who = o.sound ? await singerOf(s) : null;
    const sound = who ? soundTrack(t, who, await loadBlades()) : null;
    // with real barks the mouth is shut while nothing is heard: it opens again for the second one
    const heard = (n: number): number => (who?.kind === 'barks' && sound ? (sounding(sound.notes, n) ? 1 : 0) : 1);
    const jawAt = (n: number): { rot: number; at: P; lift: number } => {
      const open = n < t.cutDone ? 0 : n === t.cutDone ? 0.45 : n === t.cutDone + 1 ? 0.6 : n === t.cutDone + 2 ? 0.2 : mouthOpen(t, n) * heard(n);
      // a young hand does not get it quite shut
      const shut = n >= t.cutDone ? rough * 0.06 : 0;
      const a = jaw.turn * (open + shut);
      const drop = jaw.height * 0.14 * open;
      const at: P = [jaw.pin[0] + jaw.down[0] * drop, jaw.pin[1] + jaw.down[1] * drop];
      if (n < t.snap - 2) return { rot: a, at, lift: 0 };
      // the pin gives: the jaw hangs by it, drops, turns and lands on the table
      const hang = Math.sign(jaw.turn) * (n === t.snap - 2 ? 0.55 : 0.8);
      if (n < t.snap) return { rot: hang, at: [jaw.pin[0], jaw.pin[1] + jaw.height * 0.1], lift: 3 };
      const i = n - t.snap;
      const u = Math.min(1, i / (t.jawLands - t.snap));
      const fall = [0.04, 0.17, 0.4, 0.68, 1, 0.95, 1][Math.min(i, 6)];
      // where its middle comes to rest, relative to the pin, after turning
      const rot = lerp(hang, Math.sign(jaw.turn) * (0.55 + Math.PI * 0.06), u) + (i === 6 ? -0.07 : 0);
      const mid = turnAbout(jaw.centre, jaw.pin, rot);
      const floor = Math.min(H - jaw.height * 0.55 - 8, Math.max(cardY + cardH + jaw.height * 0.2, jaw.centre[1] + jaw.height * 1.6));
      const land: P = [clamp(jaw.centre[0] - jaw.width * 0.45, jaw.width * 0.6, W - jaw.width * 0.6), floor];
      const to: P = [jaw.pin[0] + (land[0] - mid[0]) * u, jaw.pin[1] + (land[1] - mid[1]) * fall];
      return { rot, at: to, lift: i < 4 ? 14 + i * 3 : i === 5 ? 4 : 2 };
    };
    const onJaw = (p: P, n: number): P => {
      const j = jawAt(n);
      const q = turnAbout(p, jaw.pin, j.rot);
      return [q[0] + j.at[0] - jaw.pin[0], q[1] + j.at[1] - jaw.pin[1]];
    };

    const fillHole = (): void => {
      g.save();
      trace(g, [jaw.outline]);
      g.clip('nonzero');
      if (outline.length) {
        trace(g, outline);
        g.clip('nonzero');
      }
      const m = bits.mouth;
      const big = Math.max(jaw.width, jaw.height) * 1.7;
      g.drawImage(m.img, jaw.centre[0] - big / 2, jaw.centre[1] - big / 2, big, big);
      // darker towards the back of the throat
      const throat = g.createRadialGradient(jaw.centre[0], jaw.centre[1] - jaw.height * 0.2, jaw.height * 0.05, jaw.centre[0], jaw.centre[1], jaw.width * 0.65);
      throat.addColorStop(0, 'rgba(20,0,4,0.55)');
      throat.addColorStop(1, 'rgba(20,0,4,0.05)');
      g.fillStyle = throat;
      g.fillRect(jaw.centre[0] - big / 2, jaw.centre[1] - big / 2, big, big);
      if (s.tongue) bit(bits.tongue, jaw.centre[0], jaw.centre[1] + jaw.height * 0.18, jaw.width * 0.55, 0, 2);
      // the shadow of the upper lip, and the white core of the cut paper
      g.save();
      g.strokeStyle = '#f4efe2';
      g.lineWidth = 2.4 * fine;
      shade(0.55, 7 * fine, 2 * fine, 6 * fine, cam.z);
      strokePath(g, jaw.line);
      g.restore();
      g.restore();
    };
    const snipsDone = (n: number): number => {
      const count = t.snips.filter((q) => n >= q).length;
      return clamp((count - 1 + Math.min(1, (n - (t.snips[count - 1] ?? n)) / 2 + 0.55)) / t.snips.length);
    };

    for (let n = 0; n < t.end; n++) {
      stop();
      // camera: the face large from the first snip to the end of the song, the whole card to begin with and to end with
      const wide = n < 4 || n >= (falls ? t.snap - 2 : t.songEnd + 4);
      const aim = wide ? { x: W / 2, y: H / 2, z: 1 } : singing;
      cam.z += (aim.z - cam.z) * 0.3;
      cam.x += (clamp(aim.x, W / 2 / aim.z, W - W / 2 / aim.z) - cam.x) * 0.3;
      cam.y += (clamp(aim.y, H / 2 / aim.z, H - H / 2 / aim.z) - cam.y) * 0.3;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#6d4c34';
      g.fillRect(0, 0, W, H);
      g.translate(W / 2 + (rnd() - 0.5) * 2.2, H / 2 + (rnd() - 0.5) * 2.2);
      g.rotate((rnd() - 0.5) * 0.0026);
      g.scale(cam.z * 1.008, cam.z * 1.008);
      g.translate(-clamp(cam.x, W / 2 / cam.z, W - W / 2 / cam.z), -clamp(cam.y, H / 2 / cam.z, H - H / 2 / cam.z));
      g.drawImage(wood, -4, -4, W + 8, H + 8);

      g.save();
      shade(0.5, 16, 5, 8);
      g.drawImage(base, cardX, cardY, cardW, cardH);
      g.restore();

      const isCut = n >= t.cutDone;
      const j = jawAt(n);
      const loose = n >= t.snap;
      const drawJaw = (): void => {
        g.save();
        g.translate(j.at[0], j.at[1]);
        g.rotate(j.rot);
        g.translate(-jaw.pin[0], -jaw.pin[1]);
        const moved = Math.abs(j.rot) > 0.01 || j.lift > 0;
        if (moved) shade(0.45, 3 + j.lift * 0.6, 2 + j.lift * 0.5, 3 + j.lift * 0.8);
        g.drawImage(jawArt.img, jawArt.x, jawArt.y, jawArt.w, jawArt.h);
        g.shadowColor = 'transparent';
        g.save();
        if (outline.length) {
          trace(g, outline);
          g.clip('nonzero');
        }
        // the cut edge of the jaw shows while it is apart from the face
        if (moved) slit(way, 0.55);
        g.restore();
        g.restore();
        if (!moved) slit(way, 0.7);
      };
      const drawPin = (): void => {
        if (n < t.pinIn - 2) return;
        const press = n === t.pinIn - 2 ? 1 : n === t.pinIn - 1 ? 0.5 : 0;
        let at: P = isCut && !loose ? onJaw(jaw.pin, n) : jaw.pin;
        // the legs go through the paper and are folded back behind it; they show again when the pin falls out
        let legs = press, rot = -0.35, lift = 1 + press * 12, splay = 0.06;
        if (loose) {
          const i = n - t.snap, u = Math.min(1, i / (t.pinLands - t.snap));
          const rest: P = [clamp(jaw.pin[0] + jaw.width * 0.8, brad, W - brad), Math.min(H - brad * 2, cardY + cardH + brad * 1.6)];
          const hop = i < 2 ? -38 * (i + 1) : i === t.pinLands - t.snap + 2 ? -22 : 0;
          at = [lerp(jaw.pin[0], rest[0], u) + (i > t.pinLands - t.snap + 2 ? 14 : 0), lerp(jaw.pin[1], rest[1], u * u) + hop];
          (legs = 1), (rot = 0.9 + Math.min(i, 9) * 1.9), (splay = 0.45);
          lift = i < 6 ? 14 - i * 2 : 1.5;
        }
        pin(at[0], at[1], brad * (1 + press * 0.15), lift, legs, rot, splay);
        if (press) finger(at[0] + brad * 0.3, at[1] + brad * 0.3, brad / 40);
      };

      // what is on the picture itself; pieces lying over the picture are over all of it
      if (isCut) {
        fillHole();
        if (!loose) drawJaw();
      } else if (n >= t.snips[0] - 2) {
        slit(along(snipsDone(n)).done, 1);
      }

      // the eyes are glued on after the pin, and look at what happens
      if (s.eyes && n >= t.pinIn + 4) {
        const late = n - (t.pinIn + 4);
        eyes.forEach((e, i) => {
          if (late < i * 2) return;
          const r = white[i];
          const drop = late - i * 2 === 0 ? r : 0;
          bit(bits.white, e[0], e[1] - drop, r * 2, 0, (3 + drop * 0.5) * fine);
          let look: P = [0, 0.1];
          if (n >= t.glance && n < t.sing - 1) look = n < t.glance + 4 ? [0.9, 0.1] : [-0.6, 0.1];
          if (n >= t.snap && n < t.lookDown) look = [0, -0.45];
          if (n >= t.lookDown) {
            const to = onJaw(jaw.centre, n);
            const dx = to[0] - e[0], dy = to[1] - e[1], d = Math.hypot(dx, dy) || 1;
            const u = n === t.lookDown ? 0.5 : 1;
            look = [(dx / d) * u, (dy / d) * u];
          }
          const reach = r * 0.45;
          const wander = skill >= 1 ? 0 : rough * r * 0.35 * (i ? -1 : 1);
          bit(bits.pupil, e[0] + look[0] * reach + wander, e[1] - drop + look[1] * reach, r * 1.05, 0, fine);
        });
        const [on] = eyes.filter((_, i) => hands && late - i * 2 === 1);
        if (on) finger(on[0], on[1], 1);
      }

      if (!loose) drawPin();
      if (above) g.drawImage(above, cardX, cardY, cardW, cardH);

      // the letters, one jumping for every note
      const noteNow = t.notes.findIndex((q) => n >= q.start && n < q.start + q.frames);
      letterArt.forEach((a, i) => {
        let dy = 0, rot = 0, lift = 1.5;
        if (noteNow >= 0 && !loose && noteNow % letterArt.length === i) {
          const m = n - t.notes[noteNow].start;
          if (m < 3) {
            const high = clamp(a.h * 0.6, 6, 52);
            dy = -high * [1, 0.45, -0.06][m];
            rot = [0.13, -0.07, 0][m] * (i % 2 ? 1 : -1);
            lift = [14, 7, 1.5][m] * fine;
          }
        } else if (n >= t.jawLands && n < t.jawLands + 2) dy = n === t.jawLands ? -9 : 2;
        g.save();
        g.translate(a.x + a.w / 2, a.y + a.h / 2 + dy);
        g.rotate(rot);
        shade(0.4, 1.5 * fine + lift, lift * 0.55, lift * 0.8);
        g.drawImage(a.img, -a.w / 2, -a.h / 2, a.w, a.h);
        g.restore();
      });

      // what has come off lies on top of everything
      if (loose) {
        drawJaw();
        drawPin();
      }

      // the scissors at work
      if (!isCut && n >= t.snips[0] - 4) {
        const at = along(n < t.snips[0] - 2 ? 0 : snipsDone(n));
        const open = t.snips.includes(n) ? 0.05 : 0.3;
        scissors(at.tip, at.dir, open);
        if (!hands) finger(at.tip[0] - Math.cos(at.dir) * 122 * sc, at.tip[1] - Math.sin(at.dir) * 122 * sc, 0.4 * sc);
      }

      hands?.done();
      g.setTransform(1, 0, 0, 1, 0, 0);
      const flick = (rnd() - 0.5) * 0.045;
      g.fillStyle = flick > 0 ? `rgba(255,244,220,${flick})` : `rgba(20,10,0,${-flick})`;
      g.fillRect(0, 0, W, H);
      await sink.add(out);
      o.onPose?.(out, n);
      o.onProgress?.(Math.min(0.99, (n + 1) / t.end));
      if (n % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    const video = await sink.finish(sound?.track);
    o.onProgress?.(1);
    return { ...video, frames: t.end, seconds: t.end / FPS, ms: performance.now() - t0, report: sound ? measure(t, sound) : { notes: [], peakDb: -Infinity, clipped: 0, edgeStep: 0 }, standIn: who?.kind === 'computer' && !!who.standIn };
  } finally {
    sink.close();
    eng.releaseGpu();
    eng.detach();
    releaseGpu(gl);
  }
}
