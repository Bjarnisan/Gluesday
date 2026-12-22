/** Puts the show on: reads the card, writes the play, then either plays it over the app or records it as a film. */
import { writeWebm, type Chunk } from '../film/webm';
import type { Project } from '../model/types';
import { Renderer } from './gl';
import { readParts } from './parts';
import { writePlay } from './play';
import { buildShow } from './stage';

export async function prepare(project: Project, canvas: HTMLCanvasElement, opts: { skill?: number; maps?: number } = {}) {
  const parts = await readParts(project);
  const skill = opts.skill ?? parts.skill;
  const play = writePlay(parts.cuts.map((c) => c.thing), skill, parts.seed);
  const renderer = new Renderer(canvas, opts.maps ?? 1024);
  const show = buildShow(renderer, parts, play);
  const draw = (t: number, samples: number, look = 0): void => {
    const cam = show.camera(t, canvas.width / canvas.height, look);
    const { items, lights } = show.frame(t, cam.eye);
    renderer.render(items, cam, lights, samples, (Math.round(t * 24) % 97) * 1.37);
  };
  return { play, draw, dispose: () => renderer.dispose(), renderer };
}

/** The whole show as a WebM, drawn frame by frame (slower than it plays). */
export async function recordShow(project: Project, o: { skill?: number; width?: number; height?: number; fps?: number; samples?: number; bitrate?: number } = {}): Promise<{ bytes: Uint8Array; lines: string[]; mistakes: string[] }> {
  const width = o.width ?? 1280, height = o.height ?? 720, fps = o.fps ?? 24;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const s = await prepare(project, canvas, { skill: o.skill, maps: 2048 });
  const chunks: Chunk[] = [];
  let failed: Error | null = null;
  const encoder = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  encoder.configure({ codec: 'vp09.00.31.08', width, height, bitrate: o.bitrate ?? 3_600_000, framerate: fps });
  const frames = Math.round(s.play.duration * fps);
  for (let i = 0; i < frames && !failed; i++) {
    s.draw(i / fps, o.samples ?? 16);
    s.renderer.gl.finish();
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    // (let the page breathe and the encoder catch up)
    while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    if (i % 48 === 0) console.log(`theatre: frame ${i} of ${frames}`);
  }
  await encoder.flush();
  encoder.close();
  s.dispose();
  if (failed) throw failed;
  return { bytes: writeWebm(chunks, { width, height, codec: 'V_VP9', durationMs: s.play.duration * 1000 }), lines: s.play.lines, mistakes: s.play.mistakes };
}

const button = (label: string): HTMLButtonElement => {
  const b = document.createElement('button');
  b.textContent = label;
  b.style.cssText = 'font:600 15px system-ui;padding:8px 20px;border-radius:4px;border:0;background:#efe7d8;color:#2b2118;box-shadow:0 3px 0 #8a7a5c;cursor:pointer';
  return b;
};

/** The show over the app, with the hall dark round it. The card is only read. */
export async function putOnShow(project: Project): Promise<void> {
  const hall = document.createElement('div');
  hall.dataset.testid = 'theatre';
  hall.setAttribute('role', 'dialog');
  hall.setAttribute('aria-label', 'Toy theatre');
  hall.style.cssText = 'position:fixed;inset:0;z-index:100;background:#0b0809;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px';
  const canvas = document.createElement('canvas');
  const wide = Math.min(window.innerWidth - 24, (window.innerHeight - 90) * (16 / 9));
  canvas.style.cssText = `width:${wide}px;height:${(wide * 9) / 16}px`;
  canvas.width = Math.min(1280, Math.round(wide * Math.min(1.5, window.devicePixelRatio || 1)));
  canvas.height = Math.round((canvas.width * 9) / 16);
  const note = document.createElement('div');
  note.style.cssText = 'color:#efe7d8;font:15px system-ui';
  note.textContent = 'Building the theatre…';
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:10px';
  const again = button('Again'), close = button('Close');
  bar.append(again, close);
  hall.append(canvas, note, bar);
  document.body.append(hall);

  let gone = false, raf = 0, look = 0;
  let dispose = (): void => {};
  const leave = (): void => {
    gone = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', key, true);
    dispose();
    hall.remove();
  };
  const key = (e: KeyboardEvent): void => {
    // (nothing typed here may reach the card behind)
    e.stopPropagation();
    if (e.key === 'Escape') leave();
  };
  window.addEventListener('keydown', key, true);
  close.onclick = leave;
  close.focus();
  canvas.onpointermove = (e) => (look = (e.offsetX / canvas.clientWidth - 0.5) * 0.7);
  canvas.onpointerleave = () => (look = 0);

  try {
    const s = await prepare(project, canvas);
    dispose = s.dispose;
    if (gone) return s.dispose();
    note.textContent = 'Move the mouse to look round the stage.';
    let began = performance.now(), eased = 0, samples = 6, still = false;
    again.onclick = () => ((began = performance.now()), (still = false));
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
    note.textContent = e instanceof Error ? e.message : String(e);
  }
}
