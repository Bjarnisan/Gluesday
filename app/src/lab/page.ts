/** The lab page (labwild.html, dev server only): plays a wild film, and lets scripts/lab-wild.mjs record it. */
import { record, still, Stage, FPS, type Film } from './kit/film';

const FILMS: Record<string, () => Promise<Film>> = {
  kintsugi: async () => (await import('./kintsugi/film')).film,
  sprout: async () => (await import('./sprout/film')).film,
  posted: async () => (await import('./posted/film')).film,
};

const b64 = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

async function load(name: string): Promise<Film> {
  const f = FILMS[name];
  if (!f) throw new Error(`no film "${name}"`);
  return f();
}

const lab = {
  names: Object.keys(FILMS),
  async record(name: string, bitrate?: number, seconds?: number) {
    const film = await load(name);
    const r = await record(film, { bitrate, seconds, onProgress: (i, n) => i % 60 === 0 && console.log(`${name}: frame ${i} of ${n}`) });
    return { webm: b64(r.webm), stills: r.stills.map((s) => ({ t: s.t, jpeg: b64(s.jpeg) })), frames: r.frames, msPerFrame: r.msPerFrame };
  },
  async still(name: string, t: number) {
    return b64(await still(await load(name), t));
  },
};
(window as unknown as { __lab: typeof lab }).__lab = lab;

/** Opened by a person: play the film as fast as this machine draws it, looping. */
const name = new URLSearchParams(location.search).get('film');
const view = document.getElementById('view') as HTMLCanvasElement | null;
const info = document.getElementById('info');
if (name && view && !navigator.webdriver) {
  void (async () => {
    const film = await load(name);
    const stage = new Stage(film);
    await stage.prepare();
    const ctx = view.getContext('2d');
    let start = performance.now();
    const tick = () => {
      let t = (performance.now() - start) / 1000;
      if (t > film.seconds) (start = performance.now()), (t = 0);
      ctx?.drawImage(stage.frame(Math.round(t * FPS) / FPS), 0, 0);
      if (info) info.textContent = `${film.title}: ${t.toFixed(1)} s`;
      requestAnimationFrame(tick);
    };
    tick();
  })();
}
