/**
 * "Crumple the card": the user watches their own card being squeezed into a ball, thrown across the desk, fetched again, opened and
 * smoothed out. The film of the squeezing is the calculation itself (story.ts, in a worker): every picture is drawn as soon as it is
 * worked out, and while the ball flies the rest is worked out. The card changes only at the very end, in one undo step; stopping
 * (Esc, the button, any other change to the card) leaves it exactly as it was.
 *
 * Loaded only when somebody asks for it.
 */
import { produce } from 'immer';
import './show.css';
import { getAssetBitmap, registerAsset } from '../../assets/assetStore';
import { deskScene } from '../../desk/scene';
import { withDesk } from '../../desk/session';
import { deskViewOf } from '../../desk/ui/DeskLayer';
import { engineOutlines } from '../../desk/ui/actions';
import { DeskPaint2D } from '../../desk/ui/paint2d';
import type { DeskScene, PlacedScrap } from '../../desk/types';
import { engine } from '../../engine/Engine';
import { workingView } from '../../engine/workingView';
import { candleOut } from '../../model/candle';
import { getPaperType } from '../../model/papers';
import type { ID, Project } from '../../model/types';
import { computeLight } from '../../render/light';
import { hexToRgb } from '../../render/util';
import { letGo } from '../../state/letGo';
import { useRenderMode } from '../../state/renderMode';
import { endCoalesce, useStore } from '../../state/store';
import { prefersReducedMotion } from '../../ui/kit/useExit';
import { toast } from '../../ui/project/overlays';
import { zoomToFit } from '../../ui/viewport/viewActions';
import { newId, randomSeed } from '../../util/random';
import { applyCrumple, creaseMeta, outcomeOf, type Outcome } from '../apply';
import { keepPinned } from '../../mech/pinned';
import { bendField, loosen, type Fate } from '../loosen';
import { startBake } from '../maps';
import { CREASE_MIME } from '../record';
import { ballRadius, type StoryFrame } from '../story';
import { surveyCard, type Survey } from '../survey';
import type { StoryJob, StoryMessage } from '../worker';
import { punchHoles } from './holes';
import { between, Stage, type StageView, type V3 } from './stage';

const st = () => useStore.getState();
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const frame = () => new Promise<number>((ok) => requestAnimationFrame(ok));

/** Shortest time each part takes on the screen, s (it takes longer when the calculation does). */
const SQUEEZE_S = 3.6, OPEN_S = 1.9, SMOOTH_S = 2.5, FADE_S = 0.35;
/** Picture of the card on the sheet: px along its longest side. */
const CARD_PX = 1600;

let running: { stop: () => void } | null = null;
export const isCrumpling = (): boolean => !!running;

class Stopped extends Error {}

export async function crumpleShow(seed = randomSeed()): Promise<Outcome | null> {
  if (running) return null;
  endCoalesce();
  const project = st().project;
  const reduced = prefersReducedMotion();
  let stopped = false;
  const worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
  const box = panel(() => stop());
  let stage: Stage | null = null;
  const stop = () => {
    stopped = true;
    worker.terminate();
  };
  running = { stop };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    stop();
  };
  window.addEventListener('keydown', key, true);
  let done = false;
  let other = false;
  const offStore = useStore.subscribe((s) => {
    if (done || s.project === project) return;
    other = true; // (the card was changed in the meantime: what is being shown is not that card any more)
    stop();
  });
  const check = () => {
    if (stopped) throw new Stopped();
  };

  // nobody crumples paper over a flame: it is put aside, and the lamp is on until the card lies there again
  st().setUi({ behindView: false, byLamp: true });
  try {
    if (!reduced) {
      // (the film is seen from straight above)
      useRenderMode.getState().setOrbit(null);
      zoomToFit();
    }
    await engine.whenIdle();
    check();
    // ---- what is there: glue, print, pieces
    const input = engine.renderInput(project);
    const survey = surveyCard(project, input.layers, !!project.background.imageAssetId, Date.now());
    const story = follow(worker, survey, seed, project);
    if (reduced) {
      box.say('Crumpling the card and smoothing it out again…');
      await until(() => !!story.bytes || !!story.failed || stopped);
      check();
    } else {
      const seen = candleOut(st().ui.renderOn ? project : workingView(project));
      const picture = await cardPicture(seen);
      check();
      await until(() => !!story.sheet || !!story.failed || stopped);
      check();
      if (!story.sheet) throw story.failed ?? new Error('no sheet');
      stage = new Stage(story.sheet.mat, story.sheet.tris, survey, lookOf(seen));
      await stage.ready();
      check();
      stage.setCard(picture);
      picture.close();
      box.show(stage.canvas);
      await play(stage, story, survey, project, box, () => stopped);
      check();
    }
    if (story.failed || !story.bytes) throw story.failed ?? new Error('no creases');

    // ---- the card itself, in one step
    const blob = new Blob([story.bytes as Uint8Array<ArrayBuffer>], { type: CREASE_MIME });
    const meta = creaseMeta(story.id, Date.now());
    registerAsset(meta, blob);
    await startBake(story.id, blob);
    check();
    const outcome = outcomeOf(story.fates!);
    done = true;
    letGo(outcome.letters, () => st().updateProject((d) => applyCrumple(d as Project, meta, story.fates!), { label: 'Crumple the card' }));
    await Promise.race([engine.whenIdle(), new Promise((r) => setTimeout(r, 2500))]);
    engine.liftCard(false);
    if (stage) await box.fade(FADE_S);
    say(outcome);
    return outcome;
  } catch (e) {
    if (!(e instanceof Stopped)) {
      console.error('crumpling failed', e);
      toast('That did not work, so your card is just as it was.', 'warn');
    } else if (other) toast('You changed the card while it was being crumpled, so it was left flat.', 'ok');
    else st().setUi({ status: 'Stopped. Your card is just as it was.' });
    return null;
  } finally {
    worker.terminate();
    offStore();
    window.removeEventListener('keydown', key, true);
    engine.liftCard(false);
    st().setUi({ byLamp: false });
    stage?.dispose();
    box.close();
    running = null;
  }
}

function say(o: Outcome): void {
  const parts = [o.fell ? `${o.fell} ${o.fell === 1 ? 'piece' : 'pieces'} came off` : '', o.hangs ? (o.fell ? `${o.hangs} hanging loose` : `${o.hangs} ${o.hangs === 1 ? 'piece hangs' : 'pieces hang'} loose`) : ''].filter(Boolean);
  st().setUi({ status: parts.length ? `${parts.join(', ')}. Undo brings it all back.` : 'Crumpled and smoothed out. The glue held everything. Undo brings the card back.' });
}

async function until(ok: () => boolean): Promise<void> {
  while (!ok()) await new Promise((r) => setTimeout(r, 15));
}

// ---------------------------------------------------------------------------------------------------------------------
// The calculation
// ---------------------------------------------------------------------------------------------------------------------

interface Story {
  id: ID;
  sheet: { mat: Float32Array; tris: Uint32Array } | null;
  squeeze: StoryFrame[];
  open: StoryFrame[];
  smooth: StoryFrame[];
  /** Known as soon as the ball is made. */
  fates: Map<string, Fate> | null;
  bytes: Uint8Array | null;
  failed: Error | null;
}

function follow(worker: Worker, survey: Survey, seed: number, project: Project): Story {
  const s: Story = { id: newId('cr_'), sheet: null, squeeze: [], open: [], smooth: [], fates: null, bytes: null, failed: null };
  worker.onmessage = ({ data: m }: MessageEvent<StoryMessage>) => {
    if (m.is === 'sheet') s.sheet = m;
    else if (m.is === 'frame') s[m.frame.phase].push(m.frame);
    else if (m.is === 'ball') s.fates = keepPinned(project.layers, loosen(survey.pieces, bendField({ w: survey.w, h: survey.h, mat: s.sheet!.mat, bend: m.bend, peak: m.peak }), seed ^ project.layers.length));
    else s.bytes = m.bytes;
  };
  worker.onerror = (e) => (s.failed = new Error(e.message || 'the crumple worker stopped'));
  const { w, h, solid, core } = survey;
  worker.postMessage({ do: 'story', w, h, seed, solid, core } satisfies StoryJob);
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// The picture
// ---------------------------------------------------------------------------------------------------------------------

/** The card as it is lit now, without camera and table. */
async function cardPicture(p: Project): Promise<ImageBitmap> {
  const scale = Math.min(1, CARD_PX / Math.max(p.canvas.widthPx, p.canvas.heightPx));
  const blob = await engine.exportPng(scale, engine.getModeStatus().mode === 'raytrace' ? 'preview' : 'final', { ...p, finish: { ...p.finish, mode: 'clean', capture: undefined, vignette: 0, grain: 0, showSurface: false } as Project['finish'] });
  return punchHoles(await createImageBitmap(blob), p);
}

/** Lamp and back of the paper, from the card's own light. */
function lookOf(p: Project): { sun: V3; share: number; back: V3 } {
  const li = computeLight(p);
  const r = li.rig;
  const lum = (c: ArrayLike<number>, o: number) => 0.2126 * c[o] + 0.7152 * c[o + 1] + 0.0722 * c[o + 2];
  let share = 0.6;
  if (r) {
    let lamps = 0;
    for (let i = 0; i < r.n; i++) lamps += lum(r.col, i * 4);
    share = lum(r.col, 0) / Math.max(1e-3, lamps + lum(r.sh, 0) + lum(r.sh, 6) + 2 * lum(r.sh, 18));
  }
  const paper = getPaperType(p.background.paper.type);
  const back = hexToRgb(paper.dyedThrough ? p.background.color : paper.backColor);
  return { sun: [li.dir[0], -li.dir[1], Math.max(0.25, li.dir[2])], share: Math.min(0.8, Math.max(0.35, share)), back: [back[0], back[1], back[2]] };
}

type M3 = readonly number[];
function turn(axis: V3, a: number): M3 {
  const l = Math.hypot(...axis) || 1;
  const [x, y, z] = axis.map((v) => v / l);
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
function centre(p: Float32Array): V3 {
  const c: V3 = [0, 0, 0];
  for (let i = 0; i < p.length; i += 3) (c[0] += p[i]), (c[1] += p[i + 1]), (c[2] += p[i + 2]);
  return c.map((v) => v / (p.length / 3)) as V3;
}
/** `pos` turned about its middle, with that middle at `to`, never through the table. */
function put(pos: Float32Array, m: M3, to: V3): Float32Array {
  const [mx, my, mz] = centre(pos);
  const out = new Float32Array(pos.length);
  let low = Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i] - mx, y = pos[i + 1] - my, z = pos[i + 2] - mz;
    out[i] = m[0] * x + m[1] * y + m[2] * z + to[0];
    out[i + 1] = m[3] * x + m[4] * y + m[5] * z + to[1];
    low = Math.min(low, (out[i + 2] = m[6] * x + m[7] * y + m[8] * z + to[2]));
  }
  if (low < 0.2) for (let i = 2; i < out.length; i += 3) out[i] += 0.2 - low;
  return out;
}

async function play(stage: Stage, story: Story, survey: Survey, project: Project, box: Panel, stopped: () => boolean): Promise<void> {
  const { w, h } = survey;
  const perMm = project.canvas.dpi / 25.4;
  const view = (): StageView => {
    const { ui } = st();
    const k = ui.zoom * perMm;
    const { w: W, h: H } = box.size();
    return { width: W, height: H, dpr: Math.min(2, window.devicePixelRatio || 1), x: ui.panX + (w / 2) * k, y: ui.panY + (h / 2) * k, k };
  };
  let last = performance.now();
  const begun = last;
  const tick = async (): Promise<number> => {
    const now = await frame();
    if (stopped()) throw new Stopped();
    if (story.failed) throw story.failed;
    const ms = now - last;
    last = now;
    stage.pace(ms);
    return Math.min(0.1, Math.max(0, ms / 1000));
  };
  const at = (list: StoryFrame[], f: number): Float32Array => {
    const i = Math.min(list.length - 1, Math.floor(f));
    return i + 1 < list.length ? between(list[i], list[i + 1], f - i) : list[i].pos;
  };
  /** Runs through frames as they arrive, never faster than `seconds` for `count` of them; `show` gets 0..1 and the place. */
  const run = async (list: StoryFrame[], ended: () => boolean, count: number, seconds: number, show: (u: number, f: number) => void): Promise<void> => {
    let f = 0;
    for (;;) {
      const dt = await tick();
      const ready = list.length - 1;
      // (follows the calculation smoothly when that is the slower one)
      f = Math.min(ready, f + dt * Math.min(count / seconds, ended() ? Infinity : Math.max(2, (ready - f) * 5)));
      if (list.length) show(clamp(f / (count - 1)), f);
      if (ended() && f >= ready) return;
    }
  };

  // ---- squeezed, in the air
  const R = ballRadius(w, h);
  const HELD = 62;
  box.say('Crumpling the card…');
  const lifted = (pos: Float32Array, up: number): Float32Array => {
    let low = Infinity;
    for (let i = 2; i < pos.length; i += 3) low = Math.min(low, pos[i]);
    const out = Float32Array.from(pos);
    for (let i = 2; i < out.length; i += 3) out[i] += Math.max(0, 0.2 - low) + up;
    return out;
  };
  await until(() => story.squeeze.length > 1 || !!story.failed || stopped());
  let shown = false;
  await run(story.squeeze, () => !!story.fates, 126, SQUEEZE_S, (u, f) => {
    stage.draw({ pos: lifted(at(story.squeeze, f), HELD * ease((u - 0.1) / 0.8)), hand: null, alpha: 1 }, view());
    if (!shown) {
      // (the picture of the card lies over the card now: the card itself can go)
      shown = true;
      engine.liftCard(true);
    }
  });
  const ball = story.squeeze[story.squeeze.length - 1].pos;
  const held = centre(lifted(ball, HELD));

  // ---- thrown. Meanwhile: the picture of the card as it will be, and where the pieces that came off will lie
  const next = produce(project, (d) => applyCrumple(d as Project, creaseMeta(story.id, 0), story.fates!));
  const bare: Project = { ...next, crease: next.crease && { ...next.crease, sheets: [] } };
  const later = cardPicture(candleOut(st().ui.renderOn ? bare : workingView(bare))).then(
    (b) => (stopped() ? b.close() : (stage.setCard(b), b.close())),
    (e) => console.warn('crumple: no second picture', e),
  );
  const scraps = scrapsOf(project, next, story);
  const v = view();
  const left = v.x / v.k - w / 2, right = (v.width - v.x) / v.k - w / 2;
  const side = right >= left ? 1 : -1;
  const room = Math.max(left, right);
  const far: V3 = [side * (room > R * 1.6 ? w / 2 + Math.min(room - R * 1.15, R + 30) : w * 0.24), -h * 0.16, R];
  const hop1: V3 = [far[0] * 0.62, h * 0.12, R];
  const hop2: V3 = [far[0] * 0.86, -h * 0.05, R];
  const axis: V3 = [far[1] - held[1], held[0] - far[0], 0.35 * R];
  // seconds, from, to, how high
  const legs: [number, V3, V3, number][] = [[0.26, held, [held[0] - side * 12, held[1] - 8, held[2] + 8], 0], [0.6, [held[0] - side * 12, held[1] - 8, held[2] + 8], hop1, 95], [0.36, hop1, hop2, 30], [0.24, hop2, [mix(hop2[0], far[0], 0.6), mix(hop2[1], far[1], 0.6), R], 8], [0.4, [mix(hop2[0], far[0], 0.6), mix(hop2[1], far[1], 0.6), R], far, 0]];
  box.say('…and away with it!');
  const total = legs.reduce((s, l) => s + l[0], 0);
  // (lands on the side it opened to, so its closed back is what one sees lying there)
  const spins = Math.PI * 3.1 * side;
  let landed = 0;
  for (let t = 0; t < total; ) {
    t += await tick();
    let s = Math.min(t, total - 1e-4), i = 0;
    while (s >= legs[i][0]) s -= legs[i++][0];
    const [d, a, b, up] = legs[i];
    const u = i === 0 ? ease(s / d) : i === legs.length - 1 ? 1 - (1 - s / d) ** 2 : s / d;
    const p: V3 = [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u) + 4 * up * u * (1 - u)];
    const r = clamp((t - 0.26) / (total - 0.26));
    stage.draw({ pos: put(ball, turn(axis, spins * (1 - (1 - r) ** 2)), p), hand: null, alpha: 1 }, view());
    if (i >= 2) scraps?.draw((landed += 1 / 60), hop1);
  }
  // ---- regretted: it lies there for a moment, and is fetched
  box.say('Oh. That was a nice card…');
  const home = centre(story.open[0]?.pos ?? put(ball, turn([1, 0, 0], 0), [0, 0, R]));
  for (let t = 0; t < 1.15 || story.open.length < 2; ) {
    const dt = await tick();
    t += dt;
    const u = ease((t - 0.5) / 0.65);
    const goal = story.open.length ? centre(story.open[0].pos) : home;
    stage.draw({ pos: put(ball, turn(axis, spins * (1 - u)), [mix(far[0], goal[0], u), mix(far[1], goal[1], u), mix(far[2], goal[2], u) + 150 * u * (1 - u)]), hand: null, alpha: 1 }, view());
    scraps?.draw((landed += dt), hop1);
  }
  await Promise.race([later, new Promise((r) => setTimeout(r, 700))]);
  // ---- opened, smoothed
  box.say('Opening it again…');
  // (a slow squeezing is made up for: the rest was worked out while the ball flew)
  const brisk = Math.min(1, Math.max(0.6, (13.6 - (performance.now() - begun) / 1000) / (OPEN_S + SMOOTH_S)));
  await run(story.open, () => story.smooth.length > 0, 50, OPEN_S * brisk, (_u, f) => {
    stage.draw({ pos: at(story.open, f), hand: null, alpha: 1 }, view());
    scraps?.draw((landed += 1 / 60), hop1);
  });
  box.say('Smoothing it out…');
  await run(story.smooth, () => !!story.bytes, 58, SMOOTH_S * brisk, (_u, f) => {
    const [px, py, down] = story.smooth[Math.min(story.smooth.length - 1, Math.round(f))].palm;
    stage.draw({ pos: at(story.smooth, f), hand: down > 0 ? [px, py, 90 - 66 * down] : null, alpha: 1 }, view());
    scraps?.draw(9, hop1);
  });

  function scrapsOf(prev: Project, after: Project, s: Story): { draw(t: number, from: V3): void } | null {
    const withScraps = letGo(outcomeOf(s.fates!).letters, () => withDesk(prev, after));
    const had = new Set(prev.desk?.events);
    const events = (withScraps.desk?.events ?? []).filter((e) => !had.has(e));
    if (!events.length) return null;
    const ids = new Set(events.map((e) => e.id));
    const full = deskScene(withScraps, engineOutlines(withScraps));
    const mine = full.scraps.filter((x) => ids.has(x.event));
    if (!mine.length) return null;
    const pictures = new Map<ID, ImageBitmap | null>();
    const picture = (id: ID) => {
      if (!pictures.has(id)) {
        pictures.set(id, null);
        getAssetBitmap(id).then((b) => pictures.set(id, b), () => undefined);
      }
      return pictures.get(id) ?? null;
    };
    const canvas = box.under();
    const painter = new DeskPaint2D(canvas, picture);
    let rested = false;
    return {
      draw(t, from) {
        if (rested) return;
        const scraps = mine.map((x, i): PlacedScrap => {
          // out of the ball where it hits the desk, each a little later than the one before
          const u = clamp((t - i * 0.05) / 0.75), k = 1 - (1 - u) ** 3;
          return { ...x, x: mix(from[0] + w / 2, x.x, k), y: mix(h / 2 - from[1], x.y, k), rot: x.rot + (1 - k) * (i % 2 ? 4 : -4), alpha: u > 0 ? 1 : 0 };
        });
        rested = t > 1 + mine.length * 0.05;
        const scene: DeskScene = { ...full, scraps };
        const { ui } = st();
        painter.paint(scene, { ...deskViewOf(prev, ui, box.size(), Math.min(2, window.devicePixelRatio || 1), ui.renderOn), draft: !rested });
      },
    };
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The window over the viewport
// ---------------------------------------------------------------------------------------------------------------------

interface Panel {
  say(text: string): void;
  show(canvas: HTMLCanvasElement): void;
  /** A canvas under the sheet. */
  under(): HTMLCanvasElement;
  size(): { w: number; h: number };
  fade(seconds: number): Promise<void>;
  close(): void;
}

function panel(onStop: () => void): Panel {
  const host = document.querySelector<HTMLElement>('[data-testid="viewport"]') ?? document.body;
  const el = document.createElement('div');
  el.className = 'crumple-show';
  el.dataset.testid = 'crumple-show';
  // (the viewport under it must not take a click for one on the card)
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'dblclick', 'contextmenu'] as const) el.addEventListener(t, (e) => e.stopPropagation());
  const note = document.createElement('div');
  note.className = 'crumple-note';
  note.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = 'Taking hold of the card…';
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.textContent = 'Stop';
  stop.title = 'Leave the card as it was (Esc)';
  stop.dataset.testid = 'crumple-stop';
  stop.addEventListener('click', onStop);
  note.append(text, stop);
  el.append(note);
  host.append(el);
  return {
    say: (s) => void (text.textContent = s),
    show: (c) => el.prepend(c),
    under: () => {
      const c = document.createElement('canvas');
      el.prepend(c);
      return c;
    },
    size: () => ({ w: el.clientWidth || 1, h: el.clientHeight || 1 }),
    fade: async (seconds) => {
      note.remove();
      el.style.transition = `opacity ${seconds}s linear`;
      await frame();
      await frame();
      el.style.opacity = '0';
      await new Promise((r) => setTimeout(r, seconds * 1000 + 40));
    },
    close: () => el.remove(),
  };
}
