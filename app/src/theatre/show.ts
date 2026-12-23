/** Puts the show on: reads the card, casts it, writes the play, then either plays it over the app or films it. */
import { gpuReady, redoIfLost, watchGpu } from '../gpu/loss';
import { videoSink, type Video } from '../film/sink';
import type { ShowChoice } from '../model/show';
import type { Project } from '../model/types';
import { mix } from '../sound/mix';
import { loadBlades } from '../sound/scissors';
import { Renderer } from './gl';
import { readCard, stageParts, type Card } from './parts';
import { writePlay, type Force } from './play';
import { soundEvents } from './sound';
import { buildShow } from './stage';
import { stageButtons } from './ui/StageButtons';

const read = new WeakMap<Project, Promise<Card>>();

/** The card taken apart, once per state of the card (the cast list, the show and the film share it). */
export function cardOf(project: Project): Promise<Card> {
  // (who plays does not change what the pieces look like)
  let got = read.get(project);
  if (!got) {
    got = readCard(project);
    read.set(project, got);
    got.catch(() => read.delete(project));
  }
  return got;
}

export interface Options {
  skill?: number;
  maps?: number;
  force?: Force;
}

export async function prepare(project: Project, canvas: HTMLCanvasElement, choice: ShowChoice | undefined = project.show, opts: Options = {}) {
  const parts = stageParts(await cardOf(project), choice);
  const skill = opts.skill ?? parts.skill;
  const play = writePlay(parts.cuts.map((c) => c.thing), skill, parts.seed, opts.force);
  const renderer = new Renderer(canvas, opts.maps ?? 1024);
  const show = buildShow(renderer, parts, play);
  const draw = (t: number, samples: number, look = 0): void => {
    const cam = show.camera(t, canvas.width / canvas.height, look);
    const { items, lights } = show.frame(t, cam.eye);
    renderer.render(items, cam, lights, samples, (Math.round(t * 24) % 97) * 1.37);
  };
  return { play, skill, draw, dispose: () => renderer.dispose(), renderer };
}

export interface Film extends Video {
  seconds: number;
}

export interface RecordOptions extends Options {
  sound: boolean;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
  want?: 'auto' | 'webm';
  samples?: number;
  /** How the file is kept small: the sink is told the film is this many times longer. */
  lean?: number;
}

/** Begun again once if the graphics card is restarted meanwhile (gpu/loss.ts). */
export function recordShow(project: Project, choice: ShowChoice | undefined, o: RecordOptions): Promise<Film> {
  return redoIfLost('film', () => filmShow(project, choice, o), { signal: o.signal });
}

/** The whole show as a film, drawn picture by picture (slower than it plays). */
async function filmShow(project: Project, choice: ShowChoice | undefined, o: RecordOptions): Promise<Film> {
  const width = 1280, height = 720, fps = 24;
  const stop = (): void => {
    if (o.signal?.aborted) throw new DOMException('cancelled', 'AbortError');
  };
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const s = await prepare(project, canvas, choice, { ...o, maps: 2048 });
  try {
    stop();
    const seconds = s.play.duration;
    const sink = await videoSink(width, height, fps, o.want ?? 'auto', seconds * (o.lean ?? 1), o.sound);
    try {
      const frames = Math.round(seconds * fps);
      for (let i = 0; i < frames; i++) {
        stop();
        s.draw(i / fps, o.samples ?? 14);
        s.renderer.gl.finish();
        await sink.add(canvas);
        // (let the page breathe)
        if (i % 3 === 0) {
          o.onProgress?.((i / frames) * 0.97);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      const audio = o.sound ? mix(soundEvents(s.play, s.skill), seconds, await loadBlades()) : undefined;
      stop();
      return { ...(await sink.finish(audio)), seconds };
    } finally {
      sink.close();
    }
  } finally {
    s.dispose();
  }
}

export interface Hall {
  onChange?: () => void;
  onFilm?: () => void;
}

/** The show over the app, with the hall dark round it. The card is only read. Silent: the film has the sound. */
export async function putOnShow(project: Project, hallDoes: Hall = {}, opts: Options = {}): Promise<void> {
  const hall = document.createElement('div');
  hall.dataset.testid = 'theatre';
  hall.setAttribute('role', 'dialog');
  hall.setAttribute('aria-modal', 'true');
  hall.setAttribute('aria-label', 'The show');
  hall.style.cssText = 'position:fixed;inset:0;z-index:2000;background:#0b0809;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px';
  let canvas = document.createElement('canvas');
  const wide = Math.max(240, Math.min(window.innerWidth - 24, (window.innerHeight - 100) * (16 / 9)));
  canvas.style.cssText = `width:${wide}px;height:${(wide * 9) / 16}px`;
  canvas.width = Math.min(1280, Math.round(wide * Math.min(1.5, window.devicePixelRatio || 1)));
  canvas.height = Math.round((canvas.width * 9) / 16);
  const note = document.createElement('div');
  note.setAttribute('role', 'status');
  note.style.cssText = 'color:#efe7d8;font:15px system-ui';
  note.textContent = 'Building the theatre…';
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center';
  hall.append(canvas, note, bar);
  const before = document.activeElement as HTMLElement | null;
  document.body.append(hall);

  let gone = false, raf = 0, look = 0;
  let dispose = (): void => {};
  let restart = (): void => {};
  let takeDown = (): void => {};
  const leave = (): void => {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', key, true);
    dispose();
    takeDown();
    hall.remove();
    before?.focus?.();
  };
  const key = (e: KeyboardEvent): void => {
    // (nothing typed here may reach the card behind)
    e.stopPropagation();
    if (e.key === 'Escape') leave();
    if (e.key === 'Tab') {
      const all = [...bar.querySelectorAll('button')];
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
    }
  };
  window.addEventListener('keydown', key, true);
  takeDown = stageButtons(bar, {
    again: () => restart(),
    change: hallDoes.onChange && (() => (leave(), hallDoes.onChange?.())),
    film: hallDoes.onFilm && (() => (leave(), hallDoes.onFilm?.())),
    close: leave,
  });
  const raise = async (): Promise<void> => {
    canvas.onpointermove = (e) => (look = (e.offsetX / canvas.clientWidth - 0.5) * 0.7);
    canvas.onpointerleave = () => (look = 0);
    // a restarted graphics card: the theatre is built again on a new canvas and the show begins again
    const stops = watchGpu(canvas, () => {
      stops();
      cancelAnimationFrame(raf);
      dispose();
      dispose = () => {};
      const next = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(next);
      canvas = next;
      canvas.style.visibility = 'hidden';
      note.textContent = 'Building the theatre…';
      void gpuReady(undefined, 60_000).then((ok) => {
        if (!gone && ok) void raise().then(() => (canvas.style.visibility = ''));
      });
    });
    try {
      const s = await prepare(project, canvas, project.show, opts);
      if (gone) return s.dispose();
      dispose = s.dispose;
      note.textContent = 'Move the mouse to look round the stage.';
      let began = performance.now(), eased = 0, samples = 6, still = false;
      restart = () => ((began = performance.now()), (still = false));
      const tick = (): void => {
        if (gone) return;
        const t = Math.min(s.play.duration, (performance.now() - began) / 1000);
        const moved = Math.abs(look - eased) > 0.002;
        eased += (look - eased) * 0.12;
        if (!still || moved) {
          const from = performance.now();
          s.draw(t, samples, eased);
          s.renderer.gl.finish();
          // (fewer points of light where the machine is slow)
          samples = Math.max(2, Math.min(10, samples + (performance.now() - from < 28 ? 1 : performance.now() - from > 45 ? -1 : 0)));
          still = t >= s.play.duration;
          if (still) s.draw(t, 24, eased);
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      note.textContent = `The show could not start: ${e instanceof Error ? e.message : String(e)}`;
    }
  };
  await raise();
}
