/**
 * EXPERIMENT (sound of paper): the making-of film with its sounds, and after it the card playing a tune. Only reached from the
 * page sound.html and from scripts/sound-film.mjs.
 */
import { engine as liveEngine, type Engine } from '../engine/Engine';
import { makeFilm } from '../film/film';
import { FPS } from '../film/plan';
import { handShadow, makeProps, type Part, type Prop } from '../film/props';
import type { Project, Vec2 } from '../model/types';
import { seeded } from '../motion/handMotion';
import { SR } from './dsp';
import { eventsFrom, recorder } from './filmSound';
import { integrated } from './loudness';
import { limit, mix, type SoundEvent } from './mix';
import { tune, type Note, type Tune } from './tune';
import { writeWebmAv, type AvChunk } from './webmAv';

const W = 1280, H = 896, BITRATE = 2_100_000;

/** Stage two: the whole mix at one loudness. */
function master(events: readonly SoundEvent[], seconds: number): [Float32Array, Float32Array] {
  const [L, R] = mix(events, seconds);
  const g = Math.min(4, 10 ** ((-20 - integrated(L, R)) / 20));
  for (let i = 0; i < L.length; i++) (L[i] *= g), (R[i] *= g);
  limit(L, R);
  return [L, R];
}

/** Pictures (drawn one at a time by `draw`) and stereo sound into one WebM. */
async function encode(frames: number, draw: (i: number) => Promise<HTMLCanvasElement>, audio: [Float32Array, Float32Array]): Promise<Uint8Array> {
  const chunks: AvChunk[] = [];
  let head: Uint8Array | null = null, failed: Error | null = null;
  const bytes = (c: EncodedVideoChunk | EncodedAudioChunk): Uint8Array => {
    const d = new Uint8Array(c.byteLength);
    c.copyTo(d);
    return d;
  };
  const video = new VideoEncoder({ output: (c) => void chunks.push({ data: bytes(c), timeMs: c.timestamp / 1000, key: c.type === 'key', track: 1 }), error: (e) => (failed = e) });
  video.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: BITRATE, framerate: FPS });
  for (let i = 0; i < frames; i++) {
    const f = new VideoFrame(await draw(i), { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    video.encode(f, { keyFrame: i % (FPS * 4) === 0 });
    f.close();
    while (video.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
  }
  await video.flush();
  video.close();

  const sound = new AudioEncoder({
    output: (c, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d) head = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : (d as ArrayBuffer).slice(0));
      chunks.push({ data: bytes(c), timeMs: c.timestamp / 1000, key: true, track: 2 });
    },
    error: (e) => (failed = e),
  });
  sound.configure({ codec: 'opus', sampleRate: SR, numberOfChannels: 2, bitrate: 112_000 });
  const [L, R] = audio, step = 4800;
  for (let at = 0; at < L.length; at += step) {
    const n = Math.min(step, L.length - at);
    const data = new Float32Array(2 * n);
    data.set(L.subarray(at, at + n), 0);
    data.set(R.subarray(at, at + n), n);
    const a = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at * 1e6) / SR), data });
    sound.encode(a);
    a.close();
  }
  await sound.flush();
  sound.close();
  if (failed) throw failed;
  if (!head) throw new Error('the audio encoder gave no Opus header');
  return writeWebmAv(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: (frames * 1000) / FPS, opusHead: head, sampleRate: SR, channels: 2 });
}

// ---- the band -----------------------------------------------------------------------------------------------------------

const disc = (cx: number, cy: number, r: number, n = 30): Vec2[] => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 6.2832), cy + r * Math.sin((i / n) * 6.2832)]);
const tornHalf = (side: 1 | -1): Vec2[] => {
  const r = seeded(5);
  const edge = Array.from({ length: 13 }, (_, i): Vec2 => [(r() - 0.5) * 13 + (i % 2 ? 3 : -3), -42 + i * 7]);
  return side < 0 ? [[-92, -42], ...edge, [-92, 42]] : [[92, 42], ...[...edge].reverse(), [92, -42]];
};
const BAND: Record<string, Part[]> = {
  bigButton: [{ pts: disc(0, 0, 66), colour: '#c5402f', paper: 'cardstock' }, { pts: disc(0, 0, 46), colour: '#d8563f', paper: 'construction' }, ...[[-15, -13], [15, -13], [-15, 13], [15, 13]].map(([x, y]): Part => ({ pts: disc(x, y, 8, 14), colour: '#4a2318', paper: 'kraft' }))],
  pencil: [
    { pts: [[-78, -15], [58, -15], [58, 15], [-78, 15]], colour: '#e9b42c', paper: 'cardstock' },
    { pts: [[58, -15], [98, 0], [58, 15]], colour: '#d9b98c', paper: 'kraft' },
    { pts: [[86, -5], [100, 0], [86, 5]], colour: '#35353a', paper: 'construction' },
    { pts: [[-92, -15], [-76, -15], [-76, 15], [-92, 15]], colour: '#c8ccd4', paper: 'foil' },
    { pts: [[-112, -13], [-92, -15], [-92, 15], [-112, 13]], colour: '#e28a92', paper: 'construction' },
  ],
  tornL: [{ pts: tornHalf(-1), colour: '#2f6b8f', paper: 'construction' }],
  tornR: [{ pts: tornHalf(1), colour: '#2f6b8f', paper: 'construction' }],
};

interface Band {
  props: Record<string, Prop>;
  scissors: [Prop, Prop];
  bottle: Prop;
  hand: Prop;
}

async function makeBand(like: Project): Promise<Band> {
  const eng = new (liveEngine.constructor as new (o: { viewport?: boolean }) => Engine)({ viewport: false });
  const gl = document.createElement('canvas');
  try {
    eng.attach(gl);
    const p = await makeProps(eng, like, [], 1.5, BAND);
    return { props: p.all, scissors: p.scissors, bottle: p.bottle, hand: handShadow() };
  } finally {
    eng.releaseGpu();
    eng.detach();
    gl.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** The finished picture, with the band on the table around the card, at picture `i` of the tune. */
function playing(g: CanvasRenderingContext2D, still: CanvasImageSource, band: Band, t: Tune, pieces: Vec2[][], card: { x: number; y: number; w: number; h: number }, i: number): void {
  const now = (i + 0.5) / FPS;
  const rnd = seeded(i * 31 + 5);
  /** The note of `who` sounding in this picture or the one before: 0 fresh, 1 settling, null at rest. */
  const hit = (who: Note['who']): { age: number; note: Note; count: number } | null => {
    let count = 0, last: Note | null = null;
    for (const n of t.notes) if (n.who === who && n.t <= now + 0.02) (last = n), count++;
    if (!last) return null;
    return { age: Math.max(0, Math.floor((now - last.t) * FPS)), note: last, count };
  };
  const laughing = hit('laugh');
  const shake = laughing && laughing.age < 11 ? (i % 2 ? 6 : -6) : 0;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(still, 0, 0);
  // the lamp stays on the card: the table around it, offcuts and all, sinks back so that the players stand out
  g.fillStyle = `rgba(24,12,2,${0.34 * Math.min(1, i / 8)})`;
  g.beginPath();
  g.rect(0, 0, W, H);
  g.rect(card.x, card.y, card.w, card.h);
  g.fill('evenodd');
  const prop = (p: Prop, x: number, y: number, rot: number, scale: number, lift: number, sy = 1): void => {
    g.save();
    g.translate(x + shake, y);
    g.rotate(rot);
    g.scale(scale, scale * sy);
    g.shadowColor = 'rgba(20,8,0,0.5)';
    g.shadowBlur = 5 + lift * 0.5;
    g.shadowOffsetX = 3 + lift * 0.5;
    g.shadowOffsetY = 4 + lift * 0.8;
    g.drawImage(p.img, -p.ox, -p.oy, p.w, p.h);
    g.restore();
  };

  // scissors: open, and shut on the beat
  const hat = hit('hat');
  const open = !hat ? 0.3 : hat.age === 0 ? 0.03 : 0.34;
  for (const [k, side] of [-1, 1].entries()) prop(band.scissors[k], 205 + (hat?.age === 0 ? 14 : 0), 230, 0.35 + side * open + (shake ? 0.5 : 0), 2.3, 12);
  g.fillStyle = '#5b5f68';
  g.beginPath();
  g.arc(205 + (hat?.age === 0 ? 14 : 0) + shake, 230, 7, 0, 6.3);
  g.fill();

  // the button drum: jumps, lands a little askew
  const drum = hit('drum');
  const up = !drum ? 0 : drum.age === 0 ? 30 : drum.age === 1 ? 8 : 0;
  prop(band.props.bigButton, 190, 660 - up, drum ? (drum.count % 2 ? 0.22 : -0.14) : 0, 1.3 + up / 300, 6 + up);

  // the glue bottle squeezes the bass
  const bass = hit('bass');
  const squash = bass && bass.age === 0 ? 0.78 : bass && bass.age === 1 ? 0.92 : 1;
  prop(band.bottle, 330, 848, -0.08, 1.05, 8, squash);

  // the snare: a strip torn apart and back
  const snare = hit('snare');
  const gap = !snare ? 0 : snare.age === 0 ? 34 : snare.age === 1 ? 16 : 0;
  prop(band.props.tornL, 1085 - gap, 230 + gap * 0.3, -0.12 - gap / 260, 1.15, 7 + gap / 2);
  prop(band.props.tornR, 1085 + gap, 230 - gap * 0.3, -0.12 + gap / 260, 1.15, 7 + gap / 2);

  // the pencil shaker
  const shaker = hit('shaker');
  const push = !shaker || shaker.age > 0 ? 0 : shaker.count % 2 ? 26 : -26;
  prop(band.props.pencil, 1085 + push, 650 - Math.abs(push) * 0.5, -0.75 + push / 260, 1.35, 8 + Math.abs(push));

  // the melody: a finger taps a piece of the card, and it hops
  const tap = hit('tap');
  if (tap && tap.age < 2 && pieces.length) {
    const ring = pieces[(tap.note.piece ?? 0) % pieces.length];
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const lift = tap.age ? 6 : 17;
    const outline = new Path2D();
    ring.forEach(([x, y], k) => (k ? outline.lineTo(x, y) : outline.moveTo(x, y)));
    outline.closePath();
    g.save();
    g.translate(cx + shake, cy - lift);
    g.scale(1 + lift / 320, 1 + lift / 320);
    g.rotate((rnd() - 0.5) * 0.04);
    g.translate(-cx, -cy);
    g.save();
    g.shadowColor = 'rgba(20,8,0,0.55)';
    g.shadowBlur = 6 + lift;
    g.shadowOffsetY = lift;
    g.fillStyle = '#7a6a55';
    g.fill(outline);
    g.restore();
    g.clip(outline);
    g.drawImage(still, 0, 0);
    g.restore();
    g.save();
    g.globalAlpha = 0.22;
    g.drawImage(band.hand.img, cx - band.hand.ox * 0.9, cy - lift - band.hand.oy * 0.9 + (tap.age ? -16 : 0), band.hand.w * 0.9, band.hand.h * 0.9);
    g.restore();
  }
}

// ---- the films ----------------------------------------------------------------------------------------------------------

const load = (url: string): Promise<HTMLImageElement> =>
  new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = bad;
    img.src = url;
  });

export interface SoundFilms {
  film: Uint8Array;
  daycare: Uint8Array;
  seconds: number;
  filmSeconds: number;
  stills: { name: string; url: string }[];
  cuts: { key: string; snips: number; lengthMm: number; torn: boolean }[];
  events: number;
  peakDb: number;
  lufs: number;
  ms: number;
}

/** The pieces the melody is tapped on: those that are not tiny and not most of the card. */
const tappable = (rings: (readonly (readonly [number, number])[])[]): Vec2[][] =>
  rings
    .map((r) => r.map(([x, y]): Vec2 => [x, y]))
    .filter((r) => {
      const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]);
      const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      return size > 45 && size < 420;
    })
    .sort((a, b) => Math.min(...b.map((p) => p[1])) - Math.min(...a.map((p) => p[1])));

export async function soundFilms(history: readonly Project[], o: { skill: number; seconds: number }): Promise<SoundFilms> {
  const t0 = performance.now();
  const rec = recorder();
  const urls: string[] = [], labels: string[] = [];
  await makeFilm({ history, seconds: o.seconds, format: 'webm', sound: rec, onPose: (c, _i, label) => (urls.push(c.toDataURL('image/jpeg', 0.93)), labels.push(label)) });
  const made = urls.length;
  // (the film holds the finished card for two seconds: half a second is enough before the band starts)
  const n = made - 18;
  const filmS = n / FPS;
  const band = await makeBand(history[history.length - 1]);
  const still = await load(urls[made - 1]);
  const seen = new Set<string>();
  const pieces = tappable(
    rec.cues.flatMap((c) => {
      if (!c.ring || c.ring.length < 3) return [];
      const key = c.ring[0].map(Math.round).join();
      return seen.has(key) ? [] : (seen.add(key), [c.ring]);
    }),
  );
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;

  // where the card lies in the film's last picture (film.ts)
  const size = history[history.length - 1].canvas;
  const ch = Math.round(H * 0.84), cw = Math.round((ch * size.widthPx) / size.heightPx);
  const card = { x: (W - cw * 1.008) / 2, y: (H - ch * 1.008) / 2, w: cw * 1.008, h: ch * 1.008 };
  const best = tune(o.skill);
  const events = [...eventsFrom(rec.cues.filter((c) => c.frame < n), { skill: o.skill }), ...best.events.map((e) => ({ ...e, t: e.t + filmS }))];
  const total = n + Math.ceil(best.seconds * FPS);
  const audio = master(events, total / FPS);
  const stills: SoundFilms['stills'] = [];
  const want = new Map<number, string>();
  for (const [i, label] of labels.entries()) if (i < n && i % 24 === 8) want.set(i, `film ${i} ${label}`);
  for (const s of [1.05, 3.1, 4.55, 7.1]) want.set(n + Math.round(s * FPS), `tune ${s}`);
  const film = await encode(
    total,
    async (i) => {
      if (i < n) g.drawImage(await load(urls[i]), 0, 0);
      else playing(g, still, band, best, pieces, card, i - n);
      const name = want.get(i);
      if (name) stills.push({ name, url: canvas.toDataURL('image/jpeg', 0.9) });
      return canvas;
    },
    audio,
  );

  // the same band, the card played by a small child
  const small = tune(0);
  const daycare = await encode(
    Math.ceil(small.seconds * FPS),
    async (i) => {
      playing(g, still, band, small, pieces, card, i);
      return canvas;
    },
    master(small.events, small.seconds),
  );

  let peak = 0;
  for (const c of audio) for (const v of c) peak = Math.max(peak, Math.abs(v));
  return { film, daycare, seconds: total / FPS, filmSeconds: filmS, stills, cuts: rec.cuts, events: events.length, peakDb: 20 * Math.log10(peak), lufs: integrated(...audio), ms: performance.now() - t0 };
}
