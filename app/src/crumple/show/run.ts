/**
 * "Crumple the card": the user watches their own card being squeezed into a ball, thrown across the desk, fetched again, opened and
 * smoothed out. The film is the calculation itself (story.ts, in a worker), played as it comes in; only the throw waits until it is
 * worked out as a whole, so that it never falters. The view leans back for the throw and comes in again afterwards. The card changes
 * only at the very end, in one undo step, and by then the film has turned into the very picture of it
 * (Finish), so nothing jumps; stopping (Esc, the button, any other change to the card) leaves it exactly as it was.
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
import { asStraight } from '../../model/cardShapes';
import { handsWanted, useHands } from '../../hands/settings';
import { getPaperType } from '../../model/papers';
import { cardSides } from '../../model/paperSides';
import type { ID, Project } from '../../model/types';
import { computeLight } from '../../render/light';
import { hexToRgb } from '../../render/util';
import { letGo } from '../../state/letGo';
import { effectiveDefault } from '../../state/pieceDefaults';
import { useRenderMode } from '../../state/renderMode';
import { endCoalesce, useStore } from '../../state/store';
import { prefersReducedMotion } from '../../ui/kit/useExit';
import { toast } from '../../ui/project/overlays';
import { zoomToFit } from '../../ui/viewport/viewActions';
import { newId, randomSeed } from '../../util/random';
import { applyCrumple, creaseMeta, outcomeOf, type Outcome } from '../apply';
import { keepPinned } from '../../mech/pinned';
import { bendField, loosen, type Fate } from '../loosen';
import { creaseEdge, creaseEdgeSoon } from '../edge';
import { startBake } from '../maps';
import { CREASE_MIME } from '../record';
import { eyeOver, oneMoreStroke, THROW_MM, type Marks, type StoryFrame } from '../story';
import { keyParts, pieceKey, surveyCard, type Survey } from '../survey';
import type { HurryJob, StoryJob, StoryMessage } from '../worker';
import { flutter, planOff, whenOff, type Flutter } from './bits';
import { FilmClock } from './clock';
import type { FilmHands } from './hands';
import { punchHoles } from './holes';
import { between, Stage, type StageView, type V3 } from './stage';

const st = () => useStore.getState();
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));
const frame = () => new Promise<number>((ok) => requestAnimationFrame(ok));

const FADE_S = 0.35;
/** Picture of the card on the sheet: px along its longest side. */
const CARD_PX = 1600;

let running: { stop: () => void } | null = null;
export const isCrumpling = (): boolean => !!running;

class Stopped extends Error {}

// ---- a head start: the calculation needs seconds, and most people look at a menu item for one before they click it
interface Ready { project: Project; worker: Worker; story: Story; survey: Survey; timer: number }
let ahead: Ready | null = null;
/** Not asked for within this time: forgotten. */
const AHEAD_MS = 20_000;
let asked = 0;

function begin(project: Project, seed: number, hurry: boolean): Omit<Ready, 'timer'> {
  const worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
  void engine.creasesSoon();
  const survey = surveyCard(project, engine.renderInput(project).layers, !!project.background.imageAssetId, Date.now());
  return { project, worker, survey, story: follow(worker, survey, seed, project, hurry) };
}
function forget(): void {
  if (!ahead) return;
  clearTimeout(ahead.timer);
  ahead.worker.terminate();
  ahead = null;
}
/** Somebody is about to crumple the card as it is now. */
export async function getReady(): Promise<void> {
  const project = st().project;
  if (running || ahead?.project === project) return;
  forget();
  const mine = ++asked;
  await engine.whenIdle();
  if (mine !== asked || running || ahead || st().project !== project) return;
  ahead = { ...begin(project, randomSeed(), prefersReducedMotion()), timer: window.setTimeout(forget, AHEAD_MS) };
}
function takeReady(project: Project): Omit<Ready, 'timer'> | null {
  asked++;
  const a = ahead;
  if (!a || a.project !== project || a.story.failed) return forget(), null;
  clearTimeout(a.timer);
  ahead = null;
  return a;
}

/** The longest that the film waits for the picture of the crumpled card, ms. */
const LANDS_MS = { three: 12_000, other: 2500 };

/** `seed`: always the same film (tests). */
export async function crumpleShow(seed?: number): Promise<Outcome | null> {
  if (running) return null;
  endCoalesce();
  const project = st().project;
  const reduced = prefersReducedMotion();
  let stopped = false;
  let begun = seed === undefined ? takeReady(project) : (forget(), null);
  let skipped = false;
  const box = panel(!reduced, () => stop(), () => {
    skipped = true;
    begun?.worker.postMessage({ do: 'hurry' } satisfies HurryJob);
  });
  let stage: Stage | null = null;
  const stop = () => {
    stopped = true;
    begun?.worker.terminate();
  };
  running = { stop };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || escIsFor(e.target)) return;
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
    begun ??= begin(project, seed ?? randomSeed(), reduced || skipped);
    const { survey, story } = begun;
    if (reduced) {
      box.say('Crumpling the card and smoothing it out again…');
      await worked(story, box, () => stopped);
      check();
    } else {
      const seen = candleOut(st().ui.renderOn ? project : workingView(project));
      await until(() => !!story.sheet || !!story.failed || stopped);
      check();
      if (!story.sheet) throw story.failed ?? new Error('no sheet');
      const picture = await cardPicture(seen);
      check();
      stage = new Stage(story.sheet.mat, story.sheet.tris, survey, lookOf(seen));
      await stage.ready();
      // (the graphics card may hold up a picture when it is done compiling: now nothing moves yet)
      await Promise.race([engine.creasesSoon(), new Promise((r) => setTimeout(r, 1800))]);
      check();
      stage.setCard(picture);
      picture.close();
      await play(stage, story, survey, project, box, () => stopped, () => skipped);
      check();
    }
    if (story.failed || !story.bytes) throw story.failed ?? new Error('no creases');

    // ---- the card itself, in one step
    const blob = blobOf(story);
    const meta = creaseMeta(story.id, Date.now());
    registerAsset(meta, blob);
    await startBake(story.id, blob);
    check();
    const outcome = outcomeOf(story.fates!);
    done = true;
    letGo(outcome.letters, () => st().updateProject((d) => applyCrumple(d as Project, meta, story.fates!), { label: 'Crumple the card' }));
    // (3D paper is put together in steps: until then it shows the card as it was, and the film must not give way to that)
    await Promise.race([engine.whenShown(), new Promise((r) => setTimeout(r, engine.getRenderMode() === 'three' ? LANDS_MS.three : LANDS_MS.other))]);
    engine.liftCard(false);
    stage?.land();
    if (stage) await box.fade(skipped ? 0.15 : FADE_S);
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
    begun?.worker.terminate();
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
  frames: StoryFrame[];
  /** What would have become of the pieces after each press. */
  pressed: Map<string, Fate>[];
  /** Known as soon as the ball is made: at this moment of the film, and with these folds. */
  fates: Map<string, Fate> | null;
  ball: { time: number; bend: Uint32Array; peak: Float32Array } | null;
  lines: { width: number; height: number; data: Uint8Array } | null;
  marks: Marks | null;
  blob: Blob | null;
  bytes: Uint8Array | null;
  failed: Error | null;
  /** So much of it is worked out, 0..1. */
  far: number;
}

/** The creases, stored as they will be with the card. */
const blobOf = (s: Story): Blob => (s.blob ??= new Blob([s.bytes as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }));

function follow(worker: Worker, survey: Survey, seed: number, project: Project, hurry: boolean): Story {
  const s: Story = { id: newId('cr_'), sheet: null, frames: [], pressed: [], fates: null, ball: null, lines: null, marks: null, bytes: null, blob: null, failed: null, far: 0 };
  worker.onmessage = ({ data: m }: MessageEvent<StoryMessage>) => {
    if (m.is === 'sheet') s.sheet = m;
    else if (m.is === 'frame') s.frames.push(m.frame);
    else if (m.is === 'pressed') {
      s.pressed.push(keepPinned(project.layers, loosen(survey.pieces, bendField({ w: survey.w, h: survey.h, mat: s.sheet!.mat, bend: m.bend, peak: m.peak }), seed ^ project.layers.length)));
      if (!m.ball) return;
      s.fates = s.pressed[s.pressed.length - 1];
      s.ball = { time: s.frames[s.frames.length - 1]?.time ?? 0, bend: m.bend, peak: m.peak };
    } else if (m.is === 'far') s.far = m.share;
    else if (m.is === 'lines') s.lines = m.lines;
    else if (m.is === 'marks') s.marks = m.marks;
    else s.bytes = m.bytes;
  };
  worker.onerror = (e) => (s.failed = new Error(e.message || 'the crumple worker stopped'));
  const { w, h, solid, sight, core } = survey;
  const { paper } = project.background;
  worker.postMessage({ do: 'story', w, h, seed, thicknessMm: paper.thicknessMm ?? getPaperType(paper.type).thicknessMm, stiffness: getPaperType(paper.type).stiffness, solid, sight, core, hurry } satisfies StoryJob);
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// The picture
// ---------------------------------------------------------------------------------------------------------------------

/** The card as it is lit now, without camera and table. */
async function cardPicture(p: Project): Promise<ImageBitmap> {
  const scale = Math.min(1, CARD_PX / Math.max(p.canvas.widthPx, p.canvas.heightPx));
  const as = { ...asStraight(p), finish: { ...p.finish, mode: 'clean', capture: undefined, vignette: 0, grain: 0, showSurface: false } as Project['finish'] };
  return punchHoles(await engine.exportCard(scale, as, engine.getModeStatus().mode === 'raytrace' ? 'preview' : 'final'), p);
}

/** Lamp and back of the paper, from the card's own light. */
function lookOf(p: Project): { sun: V3; share: number; back: V3; core: V3 } {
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
  const back = hexToRgb(cardSides(p.background).back), core = hexToRgb(paper.coreColor);
  return { sun: [li.dir[0], -li.dir[1], Math.max(0.25, li.dir[2])], share: Math.min(0.8, Math.max(0.35, share)), back: [back[0], back[1], back[2]], core: [core[0], core[1], core[2]] };
}

async function play(stage: Stage, story: Story, survey: Survey, project: Project, box: Panel, stopped: () => boolean, skipped: () => boolean): Promise<void> {
  const { w, h } = survey;
  const perMm = project.canvas.dpi / 25.4;
  // ---- the view: fitted to the card, and leaning back as far as the throw needs
  const fit = { zoom: st().ui.zoom, panX: st().ui.panX, panY: st().ui.panY };
  const big = Math.sqrt((w * h) / (127 * 177.8));
  const mid = { x: fit.panX + (w / 2) * fit.zoom * perMm, y: fit.panY + (h / 2) * fit.zoom * perMm };
  const farthest = Math.min(1, box.size().w / 2 / (THROW_MM.x * big * fit.zoom * perMm), box.size().h / 2 / (THROW_MM.y * big * fit.zoom * perMm));
  let leant = 1;
  const lean = (k: number): void => {
    if (k === leant) return;
    leant = k;
    st().setUi(k === 1 ? fit : { zoom: fit.zoom * k, panX: mid.x + (fit.panX - mid.x) * k, panY: mid.y + (fit.panY - mid.y) * k });
  };
  const view = (): StageView => {
    const { ui } = st();
    const k = ui.zoom * perMm;
    const { w: W, h: H } = box.size();
    return { width: W, height: H, dpr: Math.min(2, window.devicePixelRatio || 1), x: ui.panX + (w / 2) * k, y: ui.panY + (h / 2) * k, k };
  };

  const { frames } = story;
  await until(() => frames[frames.length - 1]?.time > AHEAD_S || !!story.failed || stopped() || skipped());
  if (skipped() && frames.length < 2) return void (await finishUnseen(story, box, stopped));
  box.show(stage.canvas);
  stage.canvas.style.opacity = '0';
  let finish: Finish | null = null, finishing = false, sinceSkip = 0, leantThen = 1;
  const clock = new FilmClock();
  let now = 0, idle = 0, at = 0, shown = false, folded = false, lined = false;
  let loose: Loose | null = null, asked = false, sorted = false;
  const cutouts = await cutHands(stage, project, big);
  // (crumpled before: it starts with the outline it has)
  const was = placesOf(project, story, survey);
  let last = performance.now();
  try {
    for (;;) {
      const t = await frame();
      if (stopped()) throw new Stopped();
      if (story.failed) throw story.failed;
      const ms = t - last;
      last = t;
      stage.pace(ms);
      // as far as it is worked out; the throw only as a whole
      const { marks, ball } = story;
      const ready = frames[frames.length - 1].time;
      const { bytes } = story;
      if (bytes && !finishing && !skipped()) {
        finishing = true;
        finishOf(story, survey, project).then((f) => ((finish = { ...f, from: Math.max(now, f.picture ? ready - TURNS_S - 0.1 : 0) }), f.picture && (stage.setAfter(f.picture), f.picture.close())), (e) => ((finish = { from: 0, picture: null, plan: null }), console.warn('crumple: no picture of the end', e)));
      }
      const end = finish as Finish | null;
      const over = end ? Math.max(ready, end.plan ? end.from + TURNS_S : 0) : ready;
      const dt = skipped() ? Math.min(0.1, ms / 1000) : clock.tick(ms, { ready, ball: ball?.time ?? null, still: marks?.still ?? null, sorted, end: bytes ? over : null });
      const { seen } = clock;
      now = clock.now;
      // (the picture of the card that stays is not there yet: the palm goes over it once more)
      if (idle || (bytes && !end && now >= ready - 1e-3)) idle += dt;
      const more = idle && cutouts ? oneMoreStroke(idle, w, h) : null;
      if (idle && !more) idle = 0;
      if (!skipped() && bytes && end && now >= over - 1e-3 && !more) break;
      if (skipped()) {
        // (the creases have to be worked out all the same: the view comes back, then the picture stands still and the machine is theirs)
        if (!sinceSkip) leantThen = leant;
        sinceSkip += dt;
        if (sinceSkip > 0.4) return void (await finishUnseen(story, box, stopped));
      }
      while (at > 0 && frames[at].time > seen) at--;
      while (at + 2 < frames.length && frames[at + 1].time <= seen) at++;
      const a = frames[at], b = frames[Math.min(frames.length - 1, at + 1)];
      const pose = between(a, b, b.time > a.time ? clamp((seen - a.time) / (b.time - a.time)) : 1);
      // ---- what is known by now
      if (ball && !folded && now >= ball.time - 0.1) (folded = true), stage.setFolds(ball.bend, ball.peak);
      if (story.lines && !lined && folded) (lined = true), stage.setLines(story.lines);
      if (story.fates && marks && !asked) {
        asked = true;
        loosePieces(stage, story, survey, project, box, () => now, stopped).then((l) => ((loose = l), (sorted = true)), (e) => ((sorted = true), console.warn('crumple: no loose pieces', e)));
      }
      if (!skipped()) box.say(SAYS[a.phase]);
      if (skipped()) lean(1 - (1 - leantThen) * (1 - ease(sinceSkip / 0.35)));
      else if (marks) lean(1 - (1 - farthest) * ease((now - 0.3) / 2) * (1 - ease((now - marks.taken - 0.15) / 1.2)));
      else lean(1 - (1 - farthest) * ease((now - 0.3) / 2));
      const v = view();
      const bits = (loose as Loose | null)?.fly(now, pose.pos, v) ?? [];
      if (was && now < WAS_S) settle(pose.pos, was, 1 - ease((now - PULLED_S) / (WAS_S - PULLED_S)), eyeOver(w, h));
      const turned = end?.plan ? ease((now - end.from) / TURNS_S) : 0;
      if (turned) settle(pose.pos, end!.plan!, turned, eyeOver(w, h));
      const hands = cutouts?.at({ phase: a.phase, time: more ? ready + idle : seen, pos: pose.pos, hands: more ?? pose.hands, marks, again: !!more });
      stage.draw({ pos: pose.pos, hands, bits, now: loose ? now : 0, after: turned }, v);
      // (it comes up over the real card, which goes when the paper starts to move: its shadow with it)
      stage.canvas.style.opacity = String(clamp(now / 0.2));
      if (!shown && now >= PULLED_S) {
        shown = true;
        engine.liftCard(true);
      }
    }
    const pos = Float32Array.from(frames[frames.length - 1].pos);
    const { plan } = finish as unknown as Finish;
    if (plan) settle(pos, plan, 1, eyeOver(w, h));
    lean(1);
    (loose as Loose | null)?.fly(1e8, pos, view());
    stage.draw({ pos, now: loose ? 1e8 : 0, after: plan ? 1 : 0 }, view());
  } finally {
    lean(1);
  }
}

/** View > Show hands. If they cannot be made the film goes without them. */
async function cutHands(stage: Stage, project: Project, big: number): Promise<FilmHands | null> {
  if (!handsWanted()) return null;
  try {
    const { FilmHands } = await import('./hands');
    const h = new FilmHands(project, effectiveDefault(project, 'skill'), useHands.getState().card, big, !!project.desk?.left);
    stage.setHands(h.pictures.map((q) => q.picture));
    return h;
  } catch (e) {
    console.warn('crumple: no hands', e);
    return null;
  }
}

/** This much of the film is there before it starts, s. */
const AHEAD_S = 0.55;
/** The hands take hold of the sheet: until then it lies as it lay. */
const PULLED_S = 0.42;
/** By then nothing is left of the outline it had before. */
const WAS_S = 0.8;

// ---------------------------------------------------------------------------------------------------------------------
// The end: the sheet of the film becomes the card that stays
// ---------------------------------------------------------------------------------------------------------------------

/** Over the last strokes of the palm, s. */
const TURNS_S = 1.5;
interface Finish {
  /** When it starts. */
  from: number;
  /** The card as it will be drawn from now on. */
  picture: ImageBitmap | null;
  /** Where every point of the paper is in that drawing (x, y; mm from the middle, y up). */
  plan: Float32Array | null;
}

async function finishOf(story: Story, survey: Survey, project: Project): Promise<Finish> {
  // (the film goes on meanwhile: never two of these in one picture)
  await startBake(story.id, blobOf(story));
  await engine.creasesSoon();
  await frame();
  const next = produce(project, (d) => applyCrumple(d as Project, creaseMeta(story.id, 0), story.fates!));
  await creaseEdgeSoon(next, frame);
  const plan = placesOf(next, story, survey) ?? Float32Array.from(story.sheet!.mat);
  await frame();
  const picture = await cardPicture(candleOut(st().ui.renderOn ? next : workingView(next)));
  return { from: 0, picture, plan };
}
/** Where the card is drawn with its wavy edge; null = its edge is straight. */
function placesOf(p: Project, story: Story, survey: Survey): Float32Array | null {
  const edge = creaseEdge(p);
  if (!edge) return null;
  const { mat } = story.sheet!;
  const plan = Float32Array.from(mat);
  for (let i = 0; i < plan.length; i += 2) {
    const [dx, dy] = edge.shift(survey.w / 2 + mat[i], survey.h / 2 - mat[i + 1]);
    plan[i] += dx;
    plan[i + 1] -= dy;
  }
  return plan;
}
/** Moves the points `k` of the way to where the card has them (seen from the eye of the film). */
function settle(pos: Float32Array, plan: Float32Array, k: number, eye: number): void {
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
    const s = 1 - pos[i + 2] / eye;
    pos[i] += (plan[j] * s - pos[i]) * k;
    pos[i + 1] += (plan[j + 1] * s - pos[i + 1]) * k;
  }
}

async function finishUnseen(story: Story, box: Panel, stopped: () => boolean): Promise<void> {
  box.say('Working out the last creases…');
  await worked(story, box, stopped);
}
/** Until the creases are there: some seconds, and the note shows how far it is. */
async function worked(story: Story, box: Panel, stopped: () => boolean): Promise<void> {
  await until(() => (box.far(story.far), !!story.bytes || !!story.failed || stopped()));
}

const SAYS: Record<StoryFrame['phase'], string> = {
  squeeze: 'Crumpling the card…', throw: '…and away with it!', lie: 'Oh. That was a nice card…', fetch: 'Oh. That was a nice card…', open: 'Opening it again…', smooth: 'Smoothing it out…',
};

// ---------------------------------------------------------------------------------------------------------------------
// What comes off
// ---------------------------------------------------------------------------------------------------------------------

interface Loose {
  /** The pieces in the air at this moment of the film. Those that lie still already are drawn on the desk, under the sheet. */
  fly(now: number, pos: Float32Array, v: StageView): { i: number; at: V3; m: readonly number[] }[];
}
/** The same grid as the glue was read on (survey.ts). */
const CELL_MM = 1.25;

async function loosePieces(stage: Stage, story: Story, survey: Survey, prev: Project, box: Panel, now: () => number, stopped: () => boolean): Promise<Loose | null> {
  const fates = story.fates!, marks = story.marks!;
  const next = produce(prev, (d) => applyCrumple(d as Project, creaseMeta(story.id, 0), fates));
  const bare: Project = { ...next, crease: next.crease && { ...next.crease, sheets: [] } };
  await frame();
  const picture = await cardPicture(candleOut(st().ui.renderOn ? bare : workingView(bare)));
  await frame();
  if (stopped()) return picture.close(), null;
  stage.setLater(picture);
  picture.close();

  // ---- where they will lie: the desk of the card as it will be (one thing a picture: the hands are kneading the ball meanwhile)
  await frame();
  const withScraps = letGo(outcomeOf(fates).letters, () => withDesk(prev, next));
  const had = new Set(prev.desk?.events);
  const of = new Map((withScraps.desk?.events ?? []).filter((e) => !had.has(e)).map((e) => [e.id, 'of' in e ? (e.of as string) : ''] as const));
  const full = deskScene(withScraps, engineOutlines(withScraps));
  await frame();
  const mine = full.scraps.filter((x) => of.has(x.event));
  const pictures = new Map<ID, ImageBitmap | null>();
  const load = async (id: ID) => pictures.set(id, await getAssetBitmap(id).catch(() => null));
  await Promise.race([Promise.all(mine.flatMap((x) => (x.paper.pic ? [load(x.paper.pic.a)] : []))), new Promise((r) => setTimeout(r, 400))]);
  const { ui } = st();
  const light = deskViewOf(prev, ui, box.size(), 1, ui.renderOn);
  const k = (CARD_PX / Math.max(survey.w, survey.h)) * 0.75;
  const sheets: { picture: HTMLCanvasElement; half: number }[] = [];
  for (const x of mine) {
    await frame();
    const half = Math.max(4, ...x.rings.flat().map(([a, b]) => Math.hypot(a, b))) + 2.5;
    const px = Math.min(2048, Math.ceil(half * k) * 2);
    const canvas = document.createElement('canvas');
    // (lying unturned in the middle of a desk of its own)
    new DeskPaint2D(canvas, (id) => pictures.get(id) ?? null).paint({ ...full, card: { w: 0, h: 0 }, scraps: [{ ...x, x: 0, y: 0, rot: 0 }] }, { ...light, x: px / 2, y: px / 2, pxPerMm: px / 2 / half, width: px, height: px, dpr: 1, keepOut: null });
    sheets.push({ picture: canvas, half });
  }
  await frame();
  if (stopped()) return null;
  stage.setBits(sheets);

  // ---- when each of them goes, and from which spot of the paper
  const seed = mine.length + Math.round(survey.w);
  const when = planOff(whenOff(story.pressed), marks.presses, marks.hits, now() + 0.05, seed);
  const pieces = new Map(survey.pieces.map((p) => [p.key, p] as const));
  const W = Math.ceil(survey.w / CELL_MM), H = Math.ceil(survey.h / CELL_MM);
  // (everything else that has changed, a letter that hangs, an edge that has lifted, changes when the ball hits the desk)
  const gone = new Float32Array(W * H).fill(marks.hits[0] ?? marks.still);
  const reach = 2;
  for (const [key, t] of when)
    for (const s of pieces.get(key)?.spots ?? []) {
      const cx = Math.floor(s.x / CELL_MM), cy = Math.floor(s.y / CELL_MM);
      for (let y = Math.max(0, cy - reach); y <= Math.min(H - 1, cy + reach); y++) for (let x = Math.max(0, cx - reach); x <= Math.min(W - 1, cx + reach); x++) gone[y * W + x] = t;
    }
  stage.setGone(W, H, gone);
  const { mat, tris } = story.sheet!;
  const bits = mine.map((x, i) => {
    const id = of.get(x.event)!;
    // (a word that came off as a whole is one entry on the desk, a letter a piece)
    const all = [...when.keys()].filter((key) => key === id || (keyParts(key).layer === id && keyParts(key).letter !== undefined));
    const key = all.length > 1 ? all[x.part % all.length] : all[0] ?? pieceKey(id);
    const spots = pieces.get(key)?.spots ?? [];
    const mx = spots.reduce((s, q) => s + q.x, 0) / Math.max(1, spots.length) - survey.w / 2, my = survey.h / 2 - spots.reduce((s, q) => s + q.y, 0) / Math.max(1, spots.length);
    let tri = 0, near = Infinity;
    for (let t = 0; t < tris.length; t += 3) {
      const d = Math.hypot(mat[tris[t] * 2] - mx, mat[tris[t] * 2 + 1] - my);
      if (d < near) (near = d), (tri = t);
    }
    const from = when.get(key) ?? marks.hits[0] ?? marks.still;
    return { i, x, tri, from, size: Math.sqrt(x.area), shaken: from >= marks.release, way: null as Flutter | null };
  });

  const painter = new DeskPaint2D(box.under(), (id) => pictures.get(id) ?? null);
  let painted = '';
  return {
    fly(t, pos, v) {
      const flying: ReturnType<Loose['fly']> = [];
      const lying: PlacedScrap[] = [];
      for (const b of bits) {
        if (t < b.from) continue;
        if (!b.way) {
          const [p, q, r] = [0, 1, 2].map((e) => tris[b.tri + e] * 3);
          const u = [0, 1, 2].map((e) => pos[q + e] - pos[p + e]), s = [0, 1, 2].map((e) => pos[r + e] - pos[p + e]);
          let n: V3 = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]];
          const l = (Math.hypot(...n) || 1) * (b.x.faceDown ? -1 : 1);
          n = n.map((e) => e / l) as V3;
          // (from the outside of the ball, not from in between its folds)
          const c = [0, 1, 2].map((e) => pos.reduce((sum, value, i) => (i % 3 === e ? sum + value : sum), 0) / (pos.length / 3));
          const d = [0, 1, 2].map((e) => pos[p + e] - c[e]), out = Math.max(1, 26 / (Math.hypot(...d) || 1));
          const start: V3 = [c[0] + d[0] * out, c[1] + d[1] * out, Math.max(2, c[2] + d[2] * out)];
          b.way = flutter(b.from, start, n, [b.x.x - survey.w / 2, survey.h / 2 - b.x.y], b.x.rot, (b.shaken ? 620 : 260) + (b.i % 5) * 60, b.size / 2, seed + b.i * 7);
        }
        if (t - b.from >= b.way.all) lying.push(b.x);
        else flying.push({ i: b.i, ...b.way.at(t - b.from) });
      }
      const key = [lying.length, v.x, v.y, v.k, v.width, v.height].join();
      if (key !== painted) {
        const moving = !!painted && painted.split(',')[3] !== String(v.k);
        painted = key;
        painter.paint({ ...full, scraps: lying }, { ...light, x: v.x - (survey.w / 2) * v.k, y: v.y - (survey.h / 2) * v.k, pxPerMm: v.k, width: v.width, height: v.height, dpr: v.dpr, draft: moving });
      }
      return flying;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The window over the viewport
// ---------------------------------------------------------------------------------------------------------------------

interface Panel {
  say(text: string): void;
  /** How far the work is, 0..1: a line under the words. */
  far(share: number): void;
  show(canvas: HTMLCanvasElement): void;
  /** A canvas under the sheet. */
  under(): HTMLCanvasElement;
  size(): { w: number; h: number };
  fade(seconds: number): Promise<void>;
  close(): void;
}

/** The rest of the app goes on while a card is crumpled: Esc closes a menu or a window that is open, or leaves a field, before it stops this. */
const escIsFor = (at: EventTarget | null): boolean =>
  !!document.querySelector('[role="menu"], [aria-modal="true"], [role="alertdialog"]') || (at instanceof Element && !!at.closest('input, textarea, select, [contenteditable="true"], [role="listbox"]'));

/** `film`: there is something to see, so it can be skipped. */
function panel(film: boolean, onStop: () => void, onSkip: () => void): Panel {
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
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.textContent = 'Skip';
  skip.hidden = !film;
  skip.title = 'Go straight to the crumpled card';
  skip.dataset.testid = 'crumple-skip';
  skip.addEventListener('click', () => {
    skip.disabled = true;
    onSkip();
  });
  const bar = document.createElement('i');
  bar.className = 'crumple-far';
  bar.setAttribute('aria-hidden', 'true');
  note.append(text, skip, stop, bar);
  el.append(note);
  host.append(el);
  return {
    say: (s) => void (text.textContent = s),
    far: (share) => void (bar.style.transform = `scaleX(${share.toFixed(2)})`),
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
