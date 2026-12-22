/**
 * EXPERIMENT exp/burn: fire as a craft tool. Only reachable at /burn.html on a dev server.
 *   /burn.html            the pointer is the match (hold the button to strike it, space to blow, R for a new card)
 *   /burn.html?film=1     window.__film() records the film, window.__still(t) draws one moment
 */
import { MM_H, MM_W, OUT_H, OUT_W, TAPE, GLUE, renderCard, type CardRenders } from './scene';
import { CELL, Sim } from './sim';
import { BurnView } from './view';
import { Overlay, type Match } from './overlay';
import { BLOW, END, FPS, MASTER_END, PREROLL, preroll, story, type Beat } from './story';
import { writeWebm, type Chunk } from './webm';

const SW = Math.round(MM_W / CELL), SH = Math.round(MM_H / CELL);
const out = document.getElementById('out') as HTMLCanvasElement;
const g = out.getContext('2d')!;
const log = (s: string): void => {
  console.log(s);
  document.getElementById('log')!.textContent = s;
};

function materials(r: CardRenders): Uint8Array[] {
  return r.mat.map((m) => {
    const d = new Uint8Array(SW * SH);
    for (let y = 0; y < OUT_H; y++)
      for (let x = 0; x < OUT_W; x++) {
        const v = m[y * OUT_W + x];
        if (v) d[Math.min(SH - 1, Math.floor((y / OUT_H) * SH)) * SW + Math.min(SW - 1, Math.floor((x / OUT_W) * SW))] = v;
      }
    return d;
  });
}

class Show {
  sim!: Sim;
  readonly overlay = new Overlay();
  private tapeShrink = 0;
  private glueSoft = 0;
  private light = 0;
  private flare = 1;
  private blowing = false;
  private readonly mats: Uint8Array[];
  private readonly view: BurnView;

  constructor(r: CardRenders, ss: number) {
    this.mats = materials(r);
    this.view = new BurnView(r, SW, SH, ss);
    this.reset();
  }

  reset(): void {
    this.sim = new Sim(SW, SH, this.mats);
    this.overlay.reset();
    this.tapeShrink = this.glueSoft = this.light = 0;
    this.flare = 1;
    this.blowing = false;
  }

  step(b: Beat, time: number, dt = 1 / FPS): void {
    // the first breath fans the embers bright before they die
    if (b.wind > 0 && !this.blowing) this.flare = 3.5;
    this.blowing = b.wind > 0;
    this.flare += (1 - this.flare) * Math.min(1, 2.5 * dt);
    const n = Math.ceil(dt / (1 / 150));
    for (let i = 0; i < n; i++) this.sim.step(dt / n, b.flames, b.wind);
    this.sim.smoke(dt, time);
    this.overlay.update(this.sim, dt, b.wind, b.match);
    const heat = (x: number, y: number): number => this.sim.T[Math.round(y / CELL) * SW + Math.round(x / CELL)];
    this.tapeShrink = Math.min(1, this.tapeShrink + Math.max(0, heat(TAPE.x, TAPE.y) - 0.2) * 3 * dt);
    this.glueSoft = Math.min(1, this.glueSoft + Math.max(0, heat(GLUE.x, GLUE.y) - 0.1) * 8 * dt);
    this.light += ((b.match.lit && b.match.visible ? 1 : 0) - this.light) * Math.min(1, 9 * dt);
  }

  draw(b: Beat, time: number, cam: [number, number, number], label: string): void {
    this.view.draw(this.sim, {
      flame: [b.match.x + 1.5, b.match.y, this.light * 0.6],
      time,
      tapeShrink: this.tapeShrink,
      glueSoft: this.glueSoft,
      room: 0.86 - this.light * 0.1,
      flare: this.flare,
      view: cam,
    });
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.view.canvas, 0, 0, OUT_W, OUT_H);
    this.overlay.draw(g, b.match as Match, time, cam, label);
  }
}

const camera = (t: number): [number, number, number] => {
  // push in on Santa once the damage is done
  const u = Math.min(1, Math.max(0, (t - BLOW - 0.5) / 1.3));
  const e = u * u * (3 - 2 * u);
  return [130, 62, 1 + 0.22 * e];
};
const caption = (t: number): string => (t < MASTER_END ? 'Master' : t < BLOW ? 'Daycare' : 'Daycare: blow!');

/** Runs the story from the start up to the end of frame `last`, calling `each` for every frame. */
async function run(show: Show, last: number, each: (frame: number, t: number, b: Beat) => Promise<void> | void): Promise<void> {
  let daycare = false;
  show.reset();
  for (let t = 0; t < PREROLL; t += 1 / FPS) show.step(preroll(t), t);
  for (let i = 0; i < 20; i++) show.step({ match: { x: 300, y: 0, lit: false, visible: false }, flames: [], wind: 1 }, 0);
  show.overlay.reset();
  for (let frame = 0; frame <= last; frame++) {
    const t = frame / FPS;
    if (t >= MASTER_END && !daycare) {
      daycare = true;
      show.reset();
    }
    const b = story(t);
    show.step(b, t);
    await each(frame, t, b);
  }
}

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function film(show: Show): Promise<string> {
  const chunks: Chunk[] = [];
  let failed: Error | null = null;
  const enc = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  enc.configure({ codec: 'vp09.00.31.08', width: OUT_W, height: OUT_H, bitrate: 3_900_000, framerate: FPS });
  const frames = Math.round(END * FPS);
  await run(show, frames - 1, async (i, t, b) => {
    show.draw(b, t, camera(t), caption(t));
    const f = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    enc.encode(f, { keyFrame: i % (FPS * 2) === 0 });
    f.close();
    while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    if (i % 60 === 0) log(`frame ${i}/${frames}`);
  });
  await enc.flush();
  if (failed) throw failed;
  return base64(writeWebm(chunks, { width: OUT_W, height: OUT_H, codec: 'V_VP9', durationMs: (frames * 1000) / FPS }));
}

/** Draws the listed moments in one pass of the story and returns them as PNG data URLs. */
async function stills(show: Show, times: number[], plain: boolean): Promise<string[]> {
  const want = times.map((t) => Math.round(t * FPS));
  const got: string[] = [];
  await run(show, Math.max(...want), (i, t, b) => {
    if (!want.includes(i)) return;
    if (plain) show.draw({ ...b, match: { ...b.match, visible: false, lit: false }, flames: [] }, t, [96, 60, 1], '');
    else show.draw(b, t, camera(t), caption(t));
    got.push(out.toDataURL('image/png'));
  });
  return got;
}

function play(show: Show): void {
  const match: Match = { x: 200, y: 100, lit: false, visible: true };
  let down = false, blowing = 0, time = 0;
  const move = (e: PointerEvent): void => {
    const r = out.getBoundingClientRect();
    match.x = ((e.clientX - r.left) / r.width) * MM_W;
    match.y = ((e.clientY - r.top) / r.height) * MM_H;
  };
  out.style.cursor = 'none';
  out.onpointermove = move;
  out.onpointerdown = (e) => (move(e), (down = true));
  window.onpointerup = () => (down = false);
  window.onkeydown = (e) => {
    if (e.key === ' ') (e.preventDefault(), (blowing = 1));
    if (e.key === 'r' || e.key === 'R') show.reset();
  };
  let prev = performance.now();
  const tick = (now: number): void => {
    const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000));
    prev = now;
    time += dt;
    blowing = Math.max(0, blowing - dt);
    match.lit = down && blowing <= 0;
    const b: Beat = { match, wind: blowing > 0 ? 3.2 : 0, flames: match.lit ? [{ x: match.x, y: match.y, power: 4, radius: 3.6 }] : [] };
    show.step(b, time, dt);
    show.draw(b, time, [96, 60, 1], 'Hold to burn, space to blow, R for a new card');
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

declare global {
  interface Window {
    __ready?: boolean;
    __film?: () => Promise<string>;
    __stills?: (times: number[], plain?: boolean) => Promise<string[]>;
  }
}

async function main(): Promise<void> {
  out.width = OUT_W;
  out.height = OUT_H;
  const filming = new URLSearchParams(location.search).has('film');
  const show = new Show(await renderCard(log), filming ? 2 : 1);
  log('');
  window.__film = () => film(show);
  window.__stills = (times, plain = false) => stills(show, times, plain);
  if (filming) show.draw(story(0), 0, [96, 60, 1], '');
  else play(show);
  window.__ready = true;
}

void main().catch((e) => {
  log(String(e?.stack ?? e));
  console.error(e);
});
