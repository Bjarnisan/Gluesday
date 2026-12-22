/**
 * EXPERIMENT (lantern): turn off the lamp and the card becomes something else. Only reachable as /lantern.html.
 * ?card=village|ordinary. window.__lantern.still(name) and .film() are what scripts/lantern-shot.mjs calls.
 */
import '../fonts/loadFonts';
import { engine } from '../engine/Engine';
import { setSeededRandom } from '../util/random';
import { captureFor, withCapture } from '../model/capture';
import { scenes } from '../harness/scenes/basic';
import { village, W, type Lantern } from './scene';
import { buildMaps } from './stack';
import { makeRenderer, VIEW, type LightState } from './render';
import { writeWebm, type Chunk } from './webm';

const FPS = 24;
const smooth = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const wave = (t: number, f: number, p: number) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 2.31 + p * 1.7) * 0.3 + Math.sin(t * f * 4.7 + p * 3.1) * 0.1;

/** A candle flame: restless, now and then a deep dip, leaning about. */
function flame(t: number): { power: number; at: [number, number] } {
  const gust = Math.max(0, wave(t, 1.9, 4) - 0.35) * 1.6;
  return {
    power: 1 + 0.07 * wave(t, 17, 1) + 0.05 * wave(t, 6.1, 2) - 0.32 * gust * (0.6 + 0.4 * wave(t, 27, 5)),
    at: [0.5 + 0.022 * wave(t, 7.3, 0.4) + 0.045 * gust, 0.68 + 0.03 * wave(t, 9.1, 2.2) + 0.05 * gust],
  };
}

const LIT = 3.7, BLOWN = 11.2, END = 13.6, OFF = 1.7;
function timeline(t: number): LightState {
  const f = flame(t);
  const lamp = t < OFF ? 1 : t < OFF + 0.05 ? 0.25 : 0;
  // the match: a small blue-yellow start, a flare, then the wick settles
  let candle = 0;
  if (t > LIT) candle = f.power * (smooth(LIT, LIT + 0.12, t) * 0.25 + smooth(LIT + 0.25, LIT + 1.1, t) * 0.75 + 0.35 * smooth(LIT + 0.05, LIT + 0.15, t) * (1 - smooth(LIT + 0.15, LIT + 0.45, t)));
  if (t > BLOWN) candle *= (1 - smooth(BLOWN, BLOWN + 0.45, t)) * (0.55 + 0.45 * Math.cos((t - BLOWN) * 52));
  const inDark = Math.max(0, t - OFF);
  const sinceBlown = Math.max(0, t - BLOWN);
  const glow = lamp ? 0 : (t < LIT ? 1 / (1 + 0.22 * inDark) : t < BLOWN ? 0.25 : 0.25 + 0.5 * smooth(BLOWN, BLOWN + 0.5, t) * (1 / (1 + 0.3 * sinceBlown)));
  return { lamp, candle: Math.max(0, candle), flame: f.at, glow, seed: Math.round(t * FPS) };
}

const STILLS: Record<string, LightState> = {
  day: { lamp: 1, candle: 0, flame: [0.5, 0.68], glow: 0, seed: 1 },
  night: { lamp: 0, candle: 1, flame: [0.5, 0.68], glow: 0.25, seed: 2 },
  dark: { lamp: 0, candle: 0, flame: [0.5, 0.68], glow: 0.9, seed: 3 },
};

async function load(): Promise<Lantern & { expo: number }> {
  if (new URLSearchParams(location.search).get('card') !== 'ordinary') return { ...village(), expo: 2.1 };
  const project = (await scenes.smoke(new URLSearchParams({ style: 'cut-and-glue' }))) as Lantern['project'];
  project.finish = { ...withCapture(project.finish, captureFor('clean')), showSurface: false };
  // nothing was made for this: thick card held to a candle, so the camera has to open up
  return { project, expo: 26, cardHoles: [], pins: [], glue: [], thumbs: [], leaks: [], gapped: {}, glow: [] };
}

async function main() {
  const gl = document.createElement('canvas');
  gl.width = gl.height = 16;
  gl.style.cssText = 'position:absolute;left:-10000px;width:16px;height:16px';
  document.body.appendChild(gl);
  engine.attach(gl);
  await document.fonts.ready;
  await engine.whenWarm();
  setSeededRandom(20261222);
  const L = await load();
  engine.setProject(L.project);
  await engine.whenIdle();
  const cw = L.project.canvas.widthPx, ch = L.project.canvas.heightPx;
  const s = Math.min((VIEW.w - 110) / cw, (VIEW.h - 90) / ch);
  const bmp = await createImageBitmap(await engine.exportPng(s));
  const w = bmp.width, h = bmp.height;
  const day = new OffscreenCanvas(w, h);
  const x = day.getContext('2d')!;
  x.drawImage(bmp, 0, 0);
  // by day a pin prick is a tiny dark hole with a raised lip
  for (const [px, py, r] of L.pins) {
    x.fillStyle = 'rgba(255,255,255,0.3)';
    x.beginPath();
    x.arc(px * s + 0.6, py * s + 0.6, r * s * 1.15, 0, 7);
    x.fill();
    x.fillStyle = 'rgba(8,8,16,0.75)';
    x.beginPath();
    x.arc(px * s, py * s, r * s * 0.8, 0, 7);
    x.fill();
  }
  const maps = buildMaps(L, (s * W) / W, w, h);
  const r = makeRenderer(day, w, h, maps, L.expo);
  document.body.appendChild(r.canvas);

  const api = {
    info: `${w}x${h}`,
    still(name: string): string {
      r.draw(STILLS[name]);
      return r.canvas.toDataURL('image/png');
    },
    at(t: number): string {
      r.draw(timeline(t));
      return r.canvas.toDataURL('image/png');
    },
    async film(): Promise<string> {
      const chunks: Chunk[] = [];
      const enc = new VideoEncoder({
        output: (c) => {
          const data = new Uint8Array(c.byteLength);
          c.copyTo(data);
          chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
        },
        error: (e) => console.error(e),
      });
      enc.configure({ codec: 'vp09.00.31.08', width: VIEW.w, height: VIEW.h, bitrate: 4_200_000, framerate: FPS });
      const n = Math.round(END * FPS);
      for (let i = 0; i < n; i++) {
        r.draw(timeline(i / FPS));
        const frame = new VideoFrame(r.canvas, { timestamp: Math.round((i * 1e6) / FPS) });
        enc.encode(frame, { keyFrame: i % 48 === 0 });
        frame.close();
        while (enc.encodeQueueSize > 4) await new Promise((ok) => setTimeout(ok, 5));
      }
      await enc.flush();
      enc.close();
      const bytes = writeWebm(chunks, { width: VIEW.w, height: VIEW.h, codec: 'V_VP9', durationMs: END * 1000 });
      let out = '';
      for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(out);
    },
  };
  Object.assign(window, { __lantern: api });
  // by hand: space turns the lamp off and lights the candle
  let start = -1;
  r.draw(STILLS.day);
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.code !== 'Space') return;
    start = performance.now();
  });
  const tick = () => {
    if (start >= 0) r.draw(timeline(Math.min(BLOWN - 0.1, OFF + (performance.now() - start) / 1000)));
    requestAnimationFrame(tick);
  };
  if (!navigator.webdriver) tick();
}

main().catch((e) => {
  Object.assign(window, { __lanternError: String(e?.stack ?? e) });
  console.error(e);
});
