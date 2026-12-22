/**
 * The singing-pet film: the card lies on the table, scissors cut the jaw out of one of its pictures, a split pin goes in,
 * the pet sings while a letter jumps for every note, and (unless the maker is God-like) the jaw falls off. The card is
 * photographed by an offscreen Engine (the real renderer), the extra bits are paper cut by the same engine under the same
 * lamp, and each picture is composed on a 2D canvas. The project itself is never changed.
 */
import { getAssetBlob } from '../assets/assetStore';
import { engine as liveEngine, layerMatrix, type Engine } from '../engine/Engine';
import { table } from '../film/film';
import { FPS } from '../film/plan';
import { handShadow, makeProps, type Prop } from '../film/props';
import { videoSink, type Video } from '../film/sink';
import { captureFor, withCapture } from '../model/capture';
import { createProject, createShapeLayer, createTextLayer, fitLetteringSize } from '../model/factory';
import type { Layer, PaperTypeId, Project, ShapeLayer, TextLayer, Vec2 } from '../model/types';
import { seeded } from '../motion/handMotion';
import { layoutOf } from '../render/capture/caps';
import { mat3Apply } from '../render/glkit';
import { effectiveDefault } from '../state/pieceDefaults';
import { wavSamples } from './clips';
import type { Face, P } from './face';
import { jawShape, turnAbout, type Jaw } from './jaw';
import type { PuppetSettings } from './model';
import { mouthOpen, timing, TUNES, type Timing } from './score';
import { letterings, sitters } from './sitters';
import { measure, soundTrack, type Singer, type SoundReport } from './sound';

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
}

const W = 1280, H = 896, RES = 1.5;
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

/** A sheet of paper bits, each photographed on its own under the card's lamp. Outline px = film px. */
interface Bit {
  pts: Vec2[];
  colour: string;
  paper: PaperTypeId;
}
const round = (rx: number, ry: number, n = 48): Vec2[] => Array.from({ length: n }, (_, i): Vec2 => [rx * Math.cos((i / n) * Math.PI * 2), ry * Math.sin((i / n) * Math.PI * 2)]);
const bar = (w: number, h: number): Vec2[] => [[-w, -h * 0.4], [-w + h, -h], [w - h, -h], [w, -h * 0.4], [w, h * 0.4], [w - h, h], [-w + h, h], [-w, h * 0.4]];
const BITS = {
  mouth: { pts: [[-220, -220], [220, -220], [220, 220], [-220, 220]] as Vec2[], colour: '#8c2230', paper: 'construction' },
  tongue: { pts: round(90, 70), colour: '#e8808f', paper: 'construction' },
  white: { pts: round(80, 80), colour: '#f6f2e6', paper: 'cardstock' },
  pupil: { pts: round(80, 80), colour: '#171311', paper: 'construction' },
  brad: { pts: round(60, 60), colour: '#d5a640', paper: 'foil' },
  leg: { pts: bar(46, 8), colour: '#b98a2c', paper: 'foil' },
} satisfies Record<string, Bit>;
type BitName = keyof typeof BITS;

async function makeBits(eng: Engine, like: Project): Promise<Record<BitName, Prop>> {
  const SIZE = 600;
  const sheet = createProject({ name: 'bits', styleId: like.styleId, sizeMm: { w: (SIZE * 25.4) / like.canvas.dpi, h: (SIZE * 25.4) / like.canvas.dpi } });
  const out = {} as Record<BitName, Prop>;
  for (const name of Object.keys(BITS) as BitName[]) {
    const bit: Bit = BITS[name];
    const l: ShapeLayer = {
      ...createShapeLayer(sheet, 'polygon', bit.colour),
      id: `bit_${name}`,
      points: bit.pts,
      width: 200,
      height: 200,
      seed: 31,
      elevationMm: 0.2,
      transform: { x: SIZE / 2, y: SIZE / 2, rotation: 0, scale: 1, flipX: false },
      look: { paper: { type: bit.paper }, cut: { marginMm: 0, skill: 0.95 } } as ShapeLayer['look'],
    };
    eng.setProject({ ...sheet, layers: [l], lighting: like.lighting, finish: like.finish });
    const photo = await createImageBitmap(await eng.exportPng(1));
    const rings = eng.outlines(l.id).filter((r) => r.length > 2);
    const xs = rings.flatMap((r) => r.map((p) => p[0])), ys = rings.flatMap((r) => r.map((p) => p[1]));
    const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys));
    const w = Math.ceil(Math.max(...xs)) - x0, h = Math.ceil(Math.max(...ys)) - y0;
    const [img, g] = canvasOf(w, h);
    g.translate(-x0, -y0);
    trace(g, rings);
    g.fill();
    g.globalCompositeOperation = 'source-in';
    g.drawImage(photo, 0, 0);
    photo.close();
    out[name] = { img, ox: w / 2, oy: h / 2, w, h };
  }
  return out;
}

/** The person's barks out of the project, ready to be tuned. */
export async function singerOf(s: PuppetSettings): Promise<Singer> {
  if (s.voice !== 'mine' || !s.mine) return { kind: 'computer', animal: s.voice === 'cat' ? 'cat' : 'dog' };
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

export async function makePuppetFilm(o: PuppetOptions): Promise<PuppetResult> {
  const t0 = performance.now();
  const s = o.settings;
  const lens = withCapture({ ...o.project.finish, showSurface: false }, captureFor('clean', { clean: { vignette: 0, grain: 0 }, whiteBalance: 'mood' }));
  const card: Project = { ...o.project, finish: lens };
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

  // the words: the card's own lettering, or words put there for the film
  let lettering: TextLayer[] = s.words.trim() ? [] : letterings(card);
  const filmCard: Project = { ...card, layers: card.layers };
  if (!lettering.length) {
    const words = (s.words.trim() || TUNES[s.tune].words).toUpperCase();
    const lines = words.length > 9 ? words.replace(/\s+/g, '\n') : words;
    const l = createTextLayer(card, lines);
    l.id = 'puppet_words';
    l.seed = 4711;
    l.sizeMm = fitLetteringSize(card, lines, l.letterSpacing, undefined, 0.8);
    const low = (chin[1] - cardY) / cardH < 0.62;
    l.transform = { ...l.transform, x: card.canvas.widthPx / 2, y: card.canvas.heightPx * (low ? 0.84 : 0.16), rotation: 0 };
    l.elevationMm = 0.3;
    filmCard.layers = [...card.layers, l];
    lettering = [l];
  }

  const sink = await videoSink(W, H, FPS, o.format, t.end / FPS, o.sound);
  const EngineCtor = liveEngine.constructor as new (opts: { viewport?: boolean }) => Engine;
  const eng = new EngineCtor({ viewport: false });
  const gl = document.createElement('canvas');
  const stop = (): void => {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  };

  try {
    eng.attach(gl);
    const props = await makeProps(eng, card, [], RES);
    const bits = await makeBits(eng, card);
    const hand = handShadow();
    const wood = table();

    /** The card region of a photograph of these layers. */
    const photo = async (layers: Layer[]): Promise<HTMLCanvasElement> => {
      stop();
      const p: Project = { ...filmCard, layers };
      eng.setProject(p);
      const whole = await createImageBitmap(await eng.exportPng(k * RES));
      const fr = layoutOf(p).frameRect;
      const [c, g] = canvasOf(cardW * RES, cardH * RES);
      g.drawImage(whole, Math.max(0, Math.round(-fr[0] * k * RES)), Math.max(0, Math.round(-fr[1] * k * RES)), c.width, c.height, 0, 0, c.width, c.height);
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
    const under = upTo.length < still.length ? await photo(upTo) : base;
    let above: HTMLCanvasElement | null = null;
    if (under !== base) {
      const [c, g] = canvasOf(base.width, base.height);
      g.drawImage(under, 0, 0);
      g.globalCompositeOperation = 'difference';
      g.drawImage(base, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height);
      const top = base.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) top.data[i + 3] = d.data[i] + d.data[i + 1] + d.data[i + 2] > 30 ? 255 : 0;
      g.globalCompositeOperation = 'source-over';
      g.putImageData(top, 0, 0);
      above = c;
    }

    /** The part of `from` (a card photograph) inside every one of the outlines, in film px. */
    const cut = (from: HTMLCanvasElement, clips: P[][][]): { img: HTMLCanvasElement; x: number; y: number; w: number; h: number } => {
      const pts = clips[0].flat();
      const x = Math.floor(Math.min(...pts.map((p) => p[0]))) - 2, y = Math.floor(Math.min(...pts.map((p) => p[1]))) - 2;
      const w = Math.ceil(Math.max(...pts.map((p) => p[0]))) + 2 - x, h = Math.ceil(Math.max(...pts.map((p) => p[1]))) + 2 - y;
      const [c, g] = canvasOf(w * RES, h * RES);
      g.setTransform(RES, 0, 0, RES, -x * RES, -y * RES);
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
    const rnd = seeded(1224);
    const cam = { x: W / 2, y: H / 2, z: 1 };
    const faceX = (eyes[0][0] + eyes[1][0] + chin[0] * 2) / 4;
    const faceY = ((eyes[0][1] + eyes[1][1]) / 2 + chin[1]) / 2;
    const tall = Math.max(chin[1] - Math.min(eyes[0][1], eyes[1][1]), jaw.width, 40);
    const close = clamp((H * 0.4) / tall, 1, 2.8);
    // while it sings: as near as keeps the face, every letter and the place the jaw falls in the picture
    // (the top of the head is about as far above the eyes as they are apart)
    const head = Math.min(eyes[0][1], eyes[1][1]) - Math.hypot(eyes[1][0] - eyes[0][0], eyes[1][1] - eyes[0][1]) * 1.3;
    const seen: P[] = [[faceX, Math.max(cardY, head)], ...eyes, chin, [jaw.centre[0] - jaw.width, jaw.centre[1] + jaw.height], [jaw.centre[0] + jaw.width, jaw.centre[1]], ...letterArt.flatMap((a): P[] => [[a.x, a.y - 30], [a.x + a.w, a.y + a.h]])];
    if (falls) seen.push([jaw.centre[0] - jaw.width, Math.min(H - 20, Math.max(cardY + cardH + jaw.height, jaw.centre[1] + jaw.height * 2.3))]);
    const xs = seen.map((p) => p[0]), ys = seen.map((p) => p[1]);
    const singing = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, z: clamp(Math.min((W * 0.86) / (Math.max(...xs) - Math.min(...xs)), (H * 0.86) / (Math.max(...ys) - Math.min(...ys))), 1, 1.9) };

    const shade = (alpha: number, blur: number, dx: number, dy: number): void => {
      g.shadowColor = `rgba(20,8,0,${alpha})`;
      g.shadowBlur = blur * cam.z;
      g.shadowOffsetX = dx * cam.z;
      g.shadowOffsetY = dy * cam.z;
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
    // (in proportion to the mouth: the camera is closest on the smallest ones)
    const sc = clamp(jaw.width / 130, 0.45, 2.2);
    const scissors = (tip: P, a: number, open: number): void => {
      g.save();
      g.translate(tip[0], tip[1]);
      g.rotate(a);
      g.scale(sc, sc);
      g.translate(-30, 0);
      for (const [i, side] of [[0, -1], [1, 1]] as const) {
        const p = props.scissors[i];
        g.save();
        g.rotate(side * open);
        shade(0.4, 6, 6, 10);
        g.drawImage(p.img, -p.ox, -p.oy, p.w, p.h);
        g.restore();
      }
      bit(bits.brad, 0, 0, 9, 0, 1);
      g.restore();
    };
    const finger = (x: number, y: number, a = 1): void => {
      g.save();
      g.globalAlpha = 0.27 * a;
      g.drawImage(hand.img, x - hand.ox * 0.9, y - hand.oy * 0.9, hand.w * 0.9, hand.h * 0.9);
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
      for (const [off, style, width] of [[1.1, `rgba(255,250,238,${0.9 * strength})`, 2.2], [0, `rgba(35,18,8,${0.85 * strength})`, 1.6]] as const) {
        g.translate(off, off);
        g.strokeStyle = style;
        g.lineWidth = width;
        strokePath(g, pts);
        g.translate(-off, -off);
      }
      g.restore();
    };

    // eyes
    const apart = Math.max(8, Math.hypot(eyes[1][0] - eyes[0][0], eyes[1][1] - eyes[0][1]));
    const white = [1, 1].map((v, i) => clamp(apart * 0.2 * s.eyeSize * (v + (i ? rough * 0.5 : -rough * 0.15)), 4, 90));
    const brad = clamp(jaw.width * 0.11, 10, 44);

    /** The jaw at picture n: how far turned, where its rest point `jaw.pin` is, and how high it floats. */
    const jawAt = (n: number): { rot: number; at: P; lift: number } => {
      const open = n < t.cutDone ? 0 : n === t.cutDone ? 0.45 : n === t.cutDone + 1 ? 0.6 : n === t.cutDone + 2 ? 0.2 : mouthOpen(t, n);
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
      g.lineWidth = 2.4;
      shade(0.55, 7, 2, 6);
      strokePath(g, jaw.line);
      g.restore();
      g.restore();
    };

    const sound = o.sound ? soundTrack(t, await singerOf(s)) : null;
    const snipsDone = (n: number): number => {
      const count = t.snips.filter((q) => n >= q).length;
      return clamp((count - 1 + Math.min(1, (n - (t.snips[count - 1] ?? n)) / 2 + 0.55)) / t.snips.length);
    };

    for (let n = 0; n < t.end; n++) {
      stop();
      // camera
      const near = n >= 4 && n < t.sing - 5;
      // the whole card first, then close for the cutting, then as close as the song allows
      const aim = n < 4 ? { x: W / 2, y: H / 2, z: 1 } : near ? { x: faceX, y: faceY, z: close } : singing;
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
      if (isCut) {
        fillHole();
        if (above) g.drawImage(above, cardX, cardY, cardW, cardH);
        // the jaw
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
      } else if (n >= t.snips[0] - 2) {
        const at = along(snipsDone(n));
        slit(at.done, 1);
      }

      // the eyes are glued on after the pin, and look at what happens
      if (s.eyes && n >= t.pinIn + 4) {
        const late = n - (t.pinIn + 4);
        eyes.forEach((e, i) => {
          if (late < i * 2) return;
          const drop = late - i * 2 === 0 ? 14 : 0;
          const r = white[i];
          bit(bits.white, e[0], e[1] - drop, r * 2, 0, 3 + drop * 0.5);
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
          bit(bits.pupil, e[0] + look[0] * reach + wander, e[1] - drop + look[1] * reach, r * 1.05, 0, 1);
        });
      }

      // the split pin
      if (n >= t.pinIn - 2) {
        const press = n === t.pinIn - 2 ? 1 : n === t.pinIn - 1 ? 0.5 : 0;
        let at: P = isCut && n < t.snap ? onJaw(jaw.pin, n) : jaw.pin;
        let rot = 0.5 + (isCut ? j.rot * 2 : 0), lift = 2 + press * 12;
        if (n >= t.snap) {
          const i = n - t.snap, u = Math.min(1, i / (t.pinLands - t.snap));
          const rest: P = [clamp(jaw.pin[0] + jaw.width * 0.8, brad, W - brad), Math.min(H - brad, cardY + cardH + brad * 1.6)];
          const hop = i < 2 ? -38 * (i + 1) : i === t.pinLands - t.snap + 2 ? -22 : 0;
          at = [lerp(jaw.pin[0], rest[0], u) + (i > t.pinLands - t.snap + 2 ? 14 : 0), lerp(jaw.pin[1], rest[1], u * u) + hop];
          rot = 0.5 + Math.min(i, 9) * 1.9;
          lift = i < 6 ? 14 - i * 2 : 2;
        }
        const size = brad * (1 + press * 0.3);
        bit(bits.brad, at[0], at[1], size, 0, lift);
        bit(bits.leg, at[0], at[1], size * 0.62, rot, 1);
        if (press) finger(at[0] + size * 0.3, at[1] + size * 0.3);
      }

      // the letters, one jumping for every note
      const noteNow = t.notes.findIndex((q) => n >= q.start && n < q.start + q.frames);
      letterArt.forEach((a, i) => {
        let dy = 0, rot = 0, lift = 1.5;
        if (noteNow >= 0 && n < t.snap && noteNow % letterArt.length === i) {
          const m = n - t.notes[noteNow].start;
          if (m < 3) {
            const high = Math.min(52, Math.max(18, a.h * 0.6));
            dy = -high * [1, 0.45, -0.06][m];
            rot = [0.13, -0.07, 0][m] * (i % 2 ? 1 : -1);
            lift = [14, 7, 1.5][m];
          }
        } else if (n >= t.jawLands && n < t.jawLands + 2) dy = n === t.jawLands ? -9 : 2;
        g.save();
        g.translate(a.x + a.w / 2, a.y + a.h / 2 + dy);
        g.rotate(rot);
        shade(0.4, 1.5 + lift, lift * 0.55, lift * 0.8);
        g.drawImage(a.img, -a.w / 2, -a.h / 2, a.w, a.h);
        g.restore();
      });

      // the scissors at work
      if (!isCut && n >= t.snips[0] - 4) {
        const at = along(n < t.snips[0] - 2 ? 0 : snipsDone(n));
        const open = t.snips.includes(n) ? 0.05 : 0.28;
        scissors(at.tip, at.dir, open);
        finger(at.tip[0] - Math.cos(at.dir) * 80 * sc + 6, at.tip[1] - Math.sin(at.dir) * 80 * sc + 14);
      }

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
    return { ...video, frames: t.end, seconds: t.end / FPS, ms: performance.now() - t0, report: sound ? measure(t, sound) : { notes: [], peakDb: -Infinity, clipped: 0, edgeStep: 0 } };
  } finally {
    sink.close();
    eng.releaseGpu();
    eng.detach();
    gl.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
