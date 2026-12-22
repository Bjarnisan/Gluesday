/**
 * EXPERIMENT (music box card), its own page only: /musicbox.html. Turn the crank (drag it), punch holes (click the
 * strip), pick who punched. window.__musicbox makes the film and the sound files (scripts/musicbox.mjs).
 */
import '../fonts/loadFonts';
import { engine } from '../engine/Engine';
import type { Project } from '../model/types';
import { comb, SR, wav, type Comb } from './comb';
import { BOX, buildTable, CRANK, EIGHTH_MM, PLUCK_X, pose, rowY, SINGERS, W_MM, type Motion, type Table } from './card';
import { compose, jingleBells, pluckHoles, punch, rng, type Hole, type Note, type Pluck } from './tune';
import { writeWebm, type Chunk } from './webm';

const W = 1280, H = 720, FPS = 25;
const EIGHTH_S = 0.17;
const SCALE = W / ((W_MM * 300) / 25.4);

const view = document.getElementById('view') as HTMLCanvasElement;
const g2d = view.getContext('2d')!;
const glCanvas = document.createElement('canvas');
const ready = (async () => {
  engine.attach(glCanvas);
  await document.fonts.ready;
  await engine.whenWarm();
})();

async function frame(p: Project): Promise<void> {
  engine.setProject(p);
  await engine.whenIdle();
  // the engine's own offscreen render (what exportPng uses), without the PNG round trip
  const e = engine as unknown as { renderer: { renderToPixels(i: unknown, s: number): { width: number; height: number; data: Uint8Array } }; renderInput(p: Project): unknown };
  const px = e.renderer.renderToPixels(e.renderInput(p), SCALE);
  g2d.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
}

interface Half {
  skill: number;
  label: string;
  holes: Hole[];
  plucks: Pluck[];
  /** Strip position (eighths) every millisecond. */
  s: Float32Array;
}

const START = -4.6;

/** A hand on a crank: it gets going, a young one surges and stalls, a practised one eases off at the end. */
function cranking(seconds: number, skill: number, end: number): Float32Array {
  const s = new Float32Array(Math.ceil(seconds * 1000));
  const wobble = Math.max(0, 0.75 - skill) / 0.75;
  let at = START;
  for (let i = 0; i < s.length; i++) {
    const t = i / 1000;
    let v = Math.min(1, 0.25 + t / 0.5) / EIGHTH_S;
    v *= 1 + wobble * (0.26 * Math.sin(t * 4.7) + 0.14 * Math.sin(t * 11.3 + 1));
    if (skill >= 0.75) v *= 1 - 0.55 * Math.max(0, Math.min(1, (at - (end - 6)) / 6));
    if (at > end + 1) v *= Math.max(0, 1 - (at - end - 1) / 2);
    at += v / 1000;
    s[i] = at;
  }
  return s;
}

function half(notes: Note[], skill: number, label: string, seconds: number, seed: number): Half {
  const holes = punch(notes, skill, seed);
  return { skill, label, holes, plucks: pluckHoles(holes, seed + 1), s: cranking(seconds, skill, notes[notes.length - 1].t) };
}

/** When the hole reaches the teeth, in seconds; Infinity if the crank stops first. */
function when(s: Float32Array, t: number): number {
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (s[m] < t) lo = m + 1;
    else hi = m;
  }
  return lo < s.length ? lo / 1000 : Infinity;
}

function score(c: Comb, h: Half, offset: number): void {
  for (const p of h.plucks) {
    const t = when(h.s, p.t);
    if (t < Infinity) c.pluck(p, offset + t);
  }
  const r = rng(9);
  let click = Math.ceil(h.s[0] / 0.75) * 0.75;
  for (let i = 10; i < h.s.length; i += 10) {
    const speed = ((h.s[i] - h.s[i - 10]) / 0.01) * EIGHTH_S;
    c.rustle.gain.setValueAtTime(Math.max(0, speed), offset + i / 1000);
    if (h.s[i] >= click) {
      c.click(offset + i / 1000, 0.05 + 0.03 * r());
      click += 0.75;
    }
  }
  c.rustle.gain.setValueAtTime(0, offset + h.s.length / 1000);
}

async function sound(halves: Half[], lengths: number[]): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, Math.ceil(lengths.reduce((a, b) => a + b, 0) * SR), SR);
  const c = comb(ctx);
  let at = 0;
  halves.forEach((h, i) => {
    score(c, h, at);
    at += lengths[i];
  });
  return (await ctx.startRendering()).getChannelData(0);
}

function motion(h: Half, t: number): Motion {
  const s = h.s[Math.min(h.s.length - 1, Math.round(t * 1000))];
  const teeth = new Map<number, number>(), pieces = new Map<string, number>();
  for (const p of h.plucks) {
    const age = t - when(h.s, p.t);
    if (age < 0 || age > 0.4) continue;
    teeth.set(p.row, Math.min(age, teeth.get(p.row) ?? 9));
    if (p.piece) pieces.set(p.piece, Math.min(age, pieces.get(p.piece) ?? 9));
  }
  return { s, teeth, pieces };
}

const b64 = (data: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
};

async function film(seconds = 7.25, only?: number[]): Promise<{ webm: string; wav: string; stills: string[]; info: unknown }> {
  await ready;
  const notes = compose(SINGERS, BOX);
  const halves = [half(notes, 0, 'Daycare', seconds, 4), half(notes, 0.75, 'Master', seconds, 8)];
  const lengths = [seconds, seconds];
  const audio = await sound(halves, lengths);
  const video: Chunk[] = [], opus: Chunk[] = [];
  const stills: string[] = [];
  let opusHead: Uint8Array | null = null;
  const ve = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      video.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => console.error(e),
  });
  ve.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: 3_800_000, framerate: FPS });
  const perHalf = Math.round(seconds * FPS);
  const tables: Table[] = [];
  for (const h of halves) tables.push(await buildTable(h.holes, h.skill, h.label));
  for (let i = 0; i < perHalf * 2; i++) {
    if (only && !only.includes(i)) continue;
    const k = i < perHalf ? 0 : 1;
    const t0 = performance.now();
    await frame(pose(tables[k], motion(halves[k], (i - k * perHalf) / FPS)));
    if (only || i % 50 === 0) console.warn(`frame ${i}: ${Math.round(performance.now() - t0)} ms`);
    if (only) {
      stills.push(view.toDataURL('image/png').split(',')[1]);
      continue;
    }
    const f = new VideoFrame(view, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    ve.encode(f, { keyFrame: i % (FPS * 2) === 0 || i === perHalf });
    f.close();
    if (ve.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
  }
  if (only) return { webm: '', wav: '', stills, info: { notes: notes.length } };
  await ve.flush();
  const ae = new AudioEncoder({
    output: (c, meta) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      opus.push({ data, timeMs: c.timestamp / 1000, key: true });
      const d = meta?.decoderConfig?.description;
      if (d && !opusHead) opusHead = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
    },
    error: (e) => console.error(e),
  });
  ae.configure({ codec: 'opus', sampleRate: SR, numberOfChannels: 1, bitrate: 128_000 });
  const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: audio.length, numberOfChannels: 1, timestamp: 0, data: audio.slice() });
  ae.encode(ad);
  ad.close();
  await ae.flush();
  if (!opusHead) throw new Error('no Opus header');
  const webm = writeWebm(video, opus, { width: W, height: H, durationMs: seconds * 2000, opusHead, rate: SR });
  const info = {
    bytes: webm.length, notes: notes.length,
    halves: halves.map((h) => ({ label: h.label, holes: h.holes.length, plucks: h.plucks.length, offLine: h.holes.filter((x) => Math.abs(x.row - Math.round(x.row)) > 0.34).length })),
  };
  return { webm: b64(webm), wav: b64(wav(audio)), stills, info };
}

/** Listening samples: a tune at three skills, or one bare tooth. */
async function sample(tune: 'jingle' | 'card', skill: number): Promise<string> {
  const notes = tune === 'jingle' ? jingleBells() : compose(SINGERS, BOX);
  const seconds = (notes[notes.length - 1].t - START) * EIGHTH_S * 1.15 + 2.5;
  return b64(wav(await sound([half(notes, skill, '', seconds, 4)], [seconds])));
}
async function tooth(row: number): Promise<string> {
  const ctx = new OfflineAudioContext(1, SR * 3, SR);
  comb(ctx).pluck({ row, vel: 1, material: 'card', buzz: 0 }, 0.05);
  return b64(wav((await ctx.startRendering()).getChannelData(0)));
}

// ---------------------------------------------------------------------------------------------- the toy on the page
async function play(): Promise<void> {
  await ready;
  const skillSel = document.getElementById('skill') as HTMLSelectElement;
  const tuneSel = document.getElementById('tune') as HTMLSelectElement;
  let holes: Hole[] = [], table: Table, s = START, live: Comb | null = null, ctx: AudioContext | null = null;
  let busy = false, dirty = true;
  const ringing = new Map<number, number>(), twitching = new Map<string, number>();
  const rebuild = async (): Promise<void> => {
    table = await buildTable(holes, +skillSel.value, skillSel.selectedOptions[0].text);
    dirty = true;
  };
  const load = async (): Promise<void> => {
    const notes = tuneSel.value === 'jingle' ? jingleBells() : tuneSel.value === 'card' ? compose(SINGERS, BOX) : [];
    holes = punch(notes, +skillSel.value, 4);
    s = START;
    await rebuild();
  };
  skillSel.onchange = tuneSel.onchange = () => void load();
  await load();
  let plucks = pluckHoles(holes, 5);

  const audio = (): Comb => {
    ctx ??= new AudioContext({ sampleRate: SR });
    void ctx.resume();
    return (live ??= comb(ctx));
  };
  const turn = (ds: number): void => {
    const c = audio(), now = performance.now() / 1000;
    plucks = pluckHoles(holes, 5);
    for (const p of plucks) {
      if (p.t <= s || p.t > s + ds) continue;
      c.pluck(p, ctx!.currentTime + 0.01);
      ringing.set(p.row, now);
      if (p.piece) twitching.set(p.piece, now);
    }
    if (Math.floor(s / 0.75) !== Math.floor((s + ds) / 0.75)) c.click(ctx!.currentTime, 0.06);
    c.rustle.gain.cancelScheduledValues(0);
    c.rustle.gain.setValueAtTime(Math.min(1.5, ds * 8), ctx!.currentTime);
    c.rustle.gain.setTargetAtTime(0, ctx!.currentTime + 0.05, 0.05);
    s += ds;
    dirty = true;
  };

  const mm = (e: PointerEvent): [number, number] => {
    const r = view.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W_MM, ((e.clientY - r.top) / r.height) * W_MM * (H / W)];
  };
  let angle: number | null = null;
  view.onpointerdown = (e) => {
    const [x, y] = mm(e);
    if (Math.hypot(x - CRANK.x, y - CRANK.y) < CRANK.arm + 8) {
      audio();
      angle = Math.atan2(y - CRANK.y, x - CRANK.x);
      view.setPointerCapture(e.pointerId);
    } else if (x > PLUCK_X + 2 && y > rowY(14) - 2 && y < rowY(0) + 2) {
      // the hole punch: click a line to punch, click a hole to take the tape off it again
      const t = Math.round((s + (x - PLUCK_X) / EIGHTH_MM) * 2) / 2, row = (rowY(0) - y) / 4;
      const skill = +skillSel.value;
      const hit = holes.findIndex((h) => Math.abs(h.t - t) < 0.5 && Math.abs(h.row - row) < 0.6);
      if (hit >= 0) holes.splice(hit, 1);
      else holes.push(...punch([{ t, row: Math.round(row), vel: 0.85, material: 'card' }], skill, Math.floor(Math.random() * 1e6)));
      void rebuild();
    }
  };
  view.onpointermove = (e) => {
    if (angle === null) return;
    const [x, y] = mm(e), a = Math.atan2(y - CRANK.y, x - CRANK.x);
    const d = Math.atan2(Math.sin(a - angle), Math.cos(a - angle));
    angle = a;
    // a ratchet: the crank only goes forward
    if (d > 0) turn((d / (2 * Math.PI)) * 6);
  };
  view.onpointerup = () => (angle = null);

  const tick = (): void => {
    requestAnimationFrame(tick);
    const now = performance.now() / 1000;
    const moving = [...ringing.values(), ...twitching.values()].some((t) => now - t < 0.45);
    if (busy || (!dirty && !moving)) return;
    busy = true;
    dirty = false;
    const age = <K>(m: Map<K, number>): Map<K, number> => new Map([...m].map(([k, t]) => [k, now - t]));
    void frame(pose(table, { s, teeth: age(ringing), pieces: age(twitching) })).finally(() => (busy = false));
  };
  tick();
}

(window as unknown as { __musicbox: unknown }).__musicbox = { film, sample, tooth };
if (!new URLSearchParams(location.search).has('headless')) void play();
