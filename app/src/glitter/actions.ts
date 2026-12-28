/**
 * The glitter actions (docs/GLITTER.md 1.5, "Job protocol"): pour, blow and remove. Each is ONE `updateProject` with one
 * plain label ("Pour glitter", "Blow", "Remove glitter"), committed when the simulation ends.
 *
 *  - One job at a time (`glitterBusy` in the tool prefs): a press while one runs is ignored with a plain line.
 *  - The inputs are copied at the start. The result is applied only if the glitter layer still exists with the deposit it
 *    had at the start and the project is the same; otherwise it is dropped with "The card changed, so that ... was
 *    cancelled." (an Undo, a Delete or opening another card while the job runs).
 *  - A pour goes into the topmost layer when that is a glitter layer (visible, not locked), else into a new layer on top.
 *  - A blow works on every visible, unlocked glitter layer that holds some, in ONE step.
 *  - The step of the checklist never moves by itself.
 *
 * The engine, the asset store and the clock are reached through `setGlitterEnv`, so the tests can swap them.
 */
import { GLITTER_METAL } from '../model/newMarks';
import type { Draft } from 'immer';
import { getAssetBlob, registerAsset } from '../assets/assetStore';
import { engine, layerMatrix } from '../engine/Engine';
import { groupIndex } from '../model/groups';
import { allLayers } from '../model/pages';
import type { AssetMeta, GlitterAction, GlitterLayer, Project } from '../model/types';
import type { Mat3 } from '../render/glkit';
import { effectiveDefault } from '../state/pieceDefaults';
import { useStore } from '../state/store';
import { useToolPrefs } from '../ui/panels/toolPrefs';
import { createGlitterLayer, depositMeta, GLITTER_MIME, normalizeMix, normBlowAngle, POUR_AMOUNT_MAX, POUR_AMOUNT_MIN, POUR_STREAM_MM_MAX, POUR_STREAM_MM_MIN } from './model';
import { blowDirForSkill } from './skill';
import { bakeBytes, followKey, glueTouched, isIdentity, mergeAnchors } from './follow';
import { actionSeed, simplifyPourPath, type Pt } from './pourPath';
import { buildSimScene, sceneHasGlue, type BuiltLike } from './sceneInput';
import { depositForJob, depositIdOf, looseCountOf, runPour, type SimOutcome, type SimScene } from './simPort';
import { prepareBlowLive, startBlowLive, type LiveJob } from './blowLive';
import { beginBlowShow, beginBlowStir, blowCommit, canShowBlow, stopBlowShow, type BlowShow } from './fx/blowShow';
import { depositCache } from './deposit/cache';
import type { Deposit } from './deposit/format';
import { windOf } from './sim/blowDir';
import { useMotionSettings } from '../fx/settings';
import { prefersReducedMotion } from '../ui/kit/useExit';
import { blownTo, GLITTER_TEXT, GLITTER_UNDO } from './text';

/** What a pour, blow or removal came to. */
export type GlitterResult = 'done' | 'nothing' | 'busy' | 'cancelled' | 'failed';

// ---------------------------------------------------------------------------------------------------------------------
// The environment (swapped by tests)
// ---------------------------------------------------------------------------------------------------------------------

export interface GlitterEnv {
  /** Every layer is built and no build is running (`engine.whenIdle`). */
  whenIdle(): Promise<void>;
  /** The latest build of a layer (`engine.builder.latest`). */
  latest(id: string): BuiltLike | undefined;
  /** `layerMatrix(layer, built)`. */
  matrix(layer: Parameters<typeof layerMatrix>[0], built: BuiltLike | null): Mat3;
  /** Puts a deposit's bytes in the asset store (synchronously: the commit is one step). */
  register(meta: AssetMeta, blob: Blob): void;
  /** The bytes of a stored deposit, or null when it is not there. */
  bytesOf(id: string): Promise<Uint8Array | null>;
}

const realEnv: GlitterEnv = {
  whenIdle: () => engine.whenIdle(),
  latest: (id) => engine.builder.latest(id) as unknown as BuiltLike | undefined,
  matrix: (layer, built) => layerMatrix(layer, built as never),
  register: (meta, blob) => registerAsset(meta, blob),
  bytesOf: async (id) => {
    const b = getAssetBlob(id);
    return b ? new Uint8Array(await b.arrayBuffer()) : null;
  },
};

let override: Partial<GlitterEnv> | null = null;
/** Tests: replace parts of the environment (merged over earlier calls); `null` puts everything back. */
export function setGlitterEnv(patch: Partial<GlitterEnv> | null): void {
  override = patch === null ? null : { ...(override ?? {}), ...patch };
}
const env = (): GlitterEnv => ({ ...realEnv, ...(override ?? {}) });

// ---------------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------------

const st = () => useStore.getState();
const prefs = () => useToolPrefs.getState();
const say = (status: string) => st().setUi({ status });
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

const isGlitter = (l: { kind: string }): l is GlitterLayer => l.kind === 'glitter';

/**
 * The layer a pour adds to: the topmost layer when it is glitter, visible and not locked; else none (a new layer is made).
 * Never the little sibling's: your glitter and its glitter stay apart, so that taking its things off leaves yours.
 */
export function pourTarget(project: Project): GlitterLayer | null {
  const top = project.layers[project.layers.length - 1];
  if (!top || !isGlitter(top) || top.sibling) return null;
  const gi = groupIndex(project);
  return gi.visible(top) && !gi.locked(top) ? top : null;
}

/** The glitter layers a blow works on: visible, not locked, with something poured. */
export function blowableLayers(project: Project): GlitterLayer[] {
  const gi = groupIndex(project);
  return project.layers.filter((l): l is GlitterLayer => isGlitter(l) && l.depositId !== null && gi.visible(l) && !gi.locked(l));
}

/** Another layer still points at this deposit, so its record must stay. */
const usedElsewhere = (layers: readonly { kind: string; id: string }[], keepId: string, deposit: string): boolean =>
  layers.some((l) => isGlitter(l) && l.id !== keepId && l.depositId === deposit);

const blobOf = (bytes: Uint8Array): Blob => new Blob([bytes.slice().buffer as ArrayBuffer], { type: GLITTER_MIME });

/** Starts a job: false (and a plain line) while another one runs. */
function begin(kind: 'pour' | 'blow'): boolean {
  if (prefs().glitterBusy) {
    say(GLITTER_TEXT.busyWait);
    return false;
  }
  prefs().set({ glitterBusy: kind });
  say(kind === 'pour' ? GLITTER_TEXT.busyPour : GLITTER_TEXT.busyBlow);
  return true;
}
const end = (): void => prefs().set({ glitterBusy: null });

function sceneOf(project: Project): SimScene {
  const e = env();
  return buildSimScene<BuiltLike>(project, { latest: (id) => e.latest(id), matrix: (layer, built) => e.matrix(layer, built) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Pour
// ---------------------------------------------------------------------------------------------------------------------

export interface PourRequest {
  /** The drag as card millimetres, or null for "Cover all glue". */
  path: Pt[] | null;
  /** Overrides the Amount slider (holding still pours more); clamped to the slider's range. */
  amount?: number;
  /**
   * A pour that is not yours (the little sibling's): its own new layer, its own colour; your tool settings, selection, status
   * line and 'busy' flag are left alone. Dropped without a word when `wanted()` says no by the time it is worked out.
   */
  own?: {
    ink: string;
    amount: number;
    size: 'ultrafine' | 'fine' | 'medium' | 'chunky';
    wanted(): boolean;
    add(d: Draft<Project>, layer: GlitterLayer): void;
    added(id: string): void;
  };
}

export async function pourGlitter(req: PourRequest): Promise<GlitterResult> {
  const own = req.own;
  if (!own && !begin('pour')) return 'busy';
  if (!own) stopBlowShow(); // glitter that still flies from the last blow: the card is as stored before more is poured
  const tell = (s: string) => void (own || say(s));
  const done = () => void (own || end());
  try {
    const start = st().project;
    const target = own ? null : pourTarget(start);
    const startDeposit = target?.depositId ?? null;
    const p = own ? { ...prefs(), glitterInk: own.ink, glitterAmount: own.amount, glitterSize: own.size, glitterMixShare: 0 } : prefs();
    const path = req.path === null ? null : simplifyPourPath(req.path);
    if (path !== null && path.length === 0) {
      done();
      return 'nothing';
    }
    const e = env();
    await e.whenIdle();
    const sceneProject = st().project;
    const scene = sceneOf(sceneProject);
    if (path === null && !sceneHasGlue(scene)) {
      tell(GLITTER_TEXT.noGlue);
      done();
      return 'nothing';
    }
    let bytes = startDeposit ? await e.bytesOf(startDeposit) : null;
    // glitter that followed its glue is drawn through a map: put it where it is drawn before more is poured on it
    const startFollow = target ? followKey(target) : '';
    if (bytes && target?.follow && !isIdentity(target.follow.m)) bytes = bakeBytes(bytes, target.follow.m, start.canvas.dpi);
    const layerSeed = target?.seed ?? 0;
    const seq = target?.seq ?? 0;
    const action: Extract<GlitterAction, { k: 'pour' }> = {
      k: 'pour',
      seed: 0,
      ink: p.glitterInk,
      size: p.glitterSize,
      amount: clamp(req.amount ?? p.glitterAmount, POUR_AMOUNT_MIN, POUR_AMOUNT_MAX),
      streamMm: clamp(p.glitterStreamMm, POUR_STREAM_MM_MIN, POUR_STREAM_MM_MAX),
      path,
      skill: own ? 0 : effectiveDefault(start, 'skill'),
    };
    // a second colour in the same pour (only when the Mix slider is above zero and it is another colour than the first)
    const mix = normalizeMix({ ink: p.glitterMixInk, share: p.glitterMixShare }, p.glitterInk);
    if (mix) action.mix = mix;
    // a new layer gets its seed now so the recipe is the same whenever it is replayed
    // (a new layer is made of the brighter metal; a saved one keeps its own, also when more is poured on it)
    const fresh = target ? null : { ...createGlitterLayer(start), metal: GLITTER_METAL };
    action.seed = actionSeed(target ? layerSeed : fresh!.seed, seq);
    const outcome = await runPour({ scene, deposit: bytes, inks: target?.inks ?? [], action });
    const now = st().project;
    if (now.id !== start.id || (target && !(now.layers.find((l) => l.id === target.id && isGlitter(l) && l.depositId === startDeposit && followKey(l) === startFollow)))) {
      tell(GLITTER_TEXT.changedPour);
      done();
      return 'cancelled';
    }
    if (own && !own.wanted()) return 'cancelled';
    commitPour(target, fresh, action, outcome, glueTouched(scene, sceneProject, path, action.streamMm), own);
    tell(GLITTER_TEXT.poured);
    done();
    return 'done';
  } catch (err) {
    console.error('glitter pour failed', err);
    tell(GLITTER_TEXT.failed);
    done();
    return 'failed';
  }
}

function commitPour(target: GlitterLayer | null, fresh: GlitterLayer | null, action: Extract<GlitterAction, { k: 'pour' }>, outcome: SimOutcome, touched: readonly string[], own?: PourRequest['own']): void {
  const id = depositIdOf(outcome.bytes);
  const meta = depositMeta(id);
  env().register(meta, blobOf(outcome.bytes));
  const layerId = target?.id ?? fresh!.id;
  st().updateProject(
    (d) => {
      let layer = d.layers.find((l) => l.id === layerId) as GlitterLayer | undefined;
      if (!layer) {
        if (own) own.add(d, fresh!);
        else d.layers.push(fresh as never);
        layer = d.layers.find((l) => l.id === layerId) as GlitterLayer;
      }
      const old = layer.depositId;
      layer.depositId = id;
      layer.actions.push(action);
      if (layer.actions.length > 200) layer.actions.splice(0, layer.actions.length - 200);
      layer.inks = outcome.inks.slice();
      layer.seq += 1;
      layer.stats = { ...outcome.stats };
      // the deposit is in card space again (baked above); it follows the glue it now sits on, from this moment
      const glue = mergeAnchors(layer.follow?.glue, touched);
      if (glue.length) layer.follow = { glue, m: [1, 0, 0, 1, 0, 0] };
      else delete layer.follow;
      d.assets[id] = meta;
      if (old && old !== id && !usedElsewhere(allLayers(d), layer.id, old)) delete d.assets[old];
    },
    { label: own ? 'Little sibling: glitter' : GLITTER_UNDO.pour },
  );
  if (own) own.added(layerId);
  else st().select([layerId]);
}

// ---------------------------------------------------------------------------------------------------------------------
// Blow
// ---------------------------------------------------------------------------------------------------------------------

type BlowAct = Extract<GlitterAction, { k: 'blow' }>;
type FollowM = NonNullable<GlitterLayer['follow']>['m'];
type Picked = { id: string; deposit: string; seed: number; seq: number; inks: string[]; fk: string; m: FollowM | null };

/** The breath is felt before the run is set up: a few flakes nearest the mouth stir (drawn only; fx/blowShow.ts). */
function stirBlow(start: Project): void {
  const { dir } = blowDirForSkill(normBlowAngle(prefs().glitterDir), effectiveDefault(start, 'skill'));
  const deps: Deposit[] = [];
  for (const l of blowableLayers(start)) {
    // (glitter that is drawn moved with its glue is not where its deposit says: it does not stir)
    const d = l.follow && !isIdentity(l.follow.m) ? undefined : depositCache.get(l.depositId as string);
    if (d) deps.push(d);
  }
  beginBlowStir(deps, windOf(dir), start.canvas.dpi);
}

/** All a blow needs, read off the card and the Blow settings: the same card and settings give the same thing. */
interface Gathered {
  project: Project;
  strength: BlowAct['strength'];
  dirPref: number;
  skill: number;
  dir: number;
  dirChanged: boolean;
  picked: Picked[];
  scene: SimScene;
  jobs: { id: string; deposit: string; action: BlowAct; bytes: Uint8Array }[];
  /** Set by prepareBlow: the worker's number for this job, and the copies of the deposits that the show plays on. */
  prep: number;
  showLayers: { id: string; deposit: Deposit }[] | null;
}

async function gatherBlow(start: Project): Promise<Gathered> {
  const picked: Picked[] = blowableLayers(start).map((l) => ({ id: l.id, deposit: l.depositId as string, seed: l.seed, seq: l.seq, inks: l.inks.slice(), fk: followKey(l), m: l.follow && !isIdentity(l.follow.m) ? l.follow.m : null }));
  const strength = prefs().glitterStrength;
  const dirPref = prefs().glitterDir;
  const skill = effectiveDefault(start, 'skill');
  // the direction of the pad; at Daycare a downward pick is blown sideways (the action stores what was really blown)
  const { dir, changed: dirChanged } = blowDirForSkill(normBlowAngle(dirPref), skill);
  const e = env();
  await e.whenIdle();
  const scene = sceneOf(st().project);
  const jobs: Gathered['jobs'] = [];
  for (const l of picked) {
    let bytes = await e.bytesOf(l.deposit);
    if (!bytes || looseCountOf(bytes) === 0) continue;
    if (l.m) bytes = bakeBytes(bytes, l.m, start.canvas.dpi); // blow the glitter where it is drawn now
    jobs.push({ id: l.id, deposit: l.deposit, action: { k: 'blow', seed: actionSeed(l.seed, l.seq), strength, dirDeg: dir, skill }, bytes });
  }
  return { project: start, strength, dirPref, skill, dir, dirChanged, picked, scene, jobs, prep: 0, showLayers: null };
}

const liveJobOf = (g: Gathered): LiveJob => ({ scene: g.scene, layers: g.jobs.map((j) => ({ deposit: j.bytes, seed: j.action.seed })), strength: g.strength, dirDeg: g.dir, skill: g.skill });
const wantsShow = (): boolean => canShowBlow() && !prefersReducedMotion() && useMotionSettings.getState().animate;
const stillFits = (g: Gathered): boolean => g.project === st().project && g.strength === prefs().glitterStrength && g.dirPref === prefs().glitterDir && g.skill === effectiveDefault(g.project, 'skill');

let ready: Gathered | null = null;
let readying = 0;

/**
 * The card as it is now will probably be blown soon (the glitter tool is in the hand and the card or a Blow setting
 * changed): everything the blow needs is got ready off the page, so that the blow starts the moment it is asked for.
 * Changes nothing; a blow that finds nothing ready gets it ready itself.
 */
export async function prepareBlow(): Promise<void> {
  const mine = ++readying;
  try {
    const start = st().project;
    if (prefs().glitterBusy || blowableLayers(start).length === 0) {
      ready = null;
      return;
    }
    if (ready && stillFits(ready)) return;
    ready = null;
    const g = await gatherBlow(start);
    if (mine !== readying || prefs().glitterBusy || !stillFits(g) || !g.jobs.length) return;
    g.prep = prepareBlowLive(liveJobOf(g));
    if (wantsShow()) g.showLayers = g.jobs.map((j) => ({ id: j.id, deposit: depositForJob(j.bytes, g.scene) }));
    ready = g;
  } catch {
    /* only a head start */
  }
}

/** True when the blow of the card as it is now has been got ready (tests, the film script). */
export function blowIsReady(): boolean {
  return ready !== null && stillFits(ready);
}

export async function blowGlitter(): Promise<GlitterResult> {
  const pressedAt = typeof performance !== 'undefined' ? performance.now() : 0;
  if (prefs().glitterBusy) {
    say(GLITTER_TEXT.busyWait);
    return 'busy';
  }
  const start = st().project;
  if (blowableLayers(start).length === 0) {
    // (some poured glitter that cannot change now is not "no glitter": say what to do)
    say(start.layers.some((l) => isGlitter(l) && l.depositId !== null) ? GLITTER_TEXT.glitterAside : GLITTER_TEXT.noGlitter);
    return 'nothing';
  }
  if (!begin('blow')) return 'busy';
  let show: BlowShow | null = null;
  try {
    readying++; // (a getting ready that is still on its way is not waited for)
    const had = ready && stillFits(ready) ? ready : null;
    ready = null;
    const animate = wantsShow();
    // until the first flakes of the run arrive (a moment when it was got ready, longer when not), a few flakes nearest
    // the mouth stir (they are only drawn, see fx/blowShow.ts)
    if (animate) stirBlow(start);
    else stopBlowShow();
    const g = had ?? (await gatherBlow(start));
    const { picked, scene, jobs, strength, dir, skill, dirChanged } = g;
    const e = env();
    const results: { id: string; deposit: string; action: BlowAct; outcome: SimOutcome }[] = [];
    if (jobs.length) {
      // one breath over all of them, worked out off the page; shown as it goes unless motion is not wanted (GLU-157).
      // The show only looks at the run: with or without it the card gets the same result, in the one step below.
      if (animate) show = beginBlowShow(g.showLayers ?? jobs.map((j) => ({ id: j.id, deposit: depositForJob(j.bytes, scene) })), start.canvas.dpi, pressedAt);
      else stopBlowShow();
      const watched = show;
      const run = startBlowLive(liveJobOf(g), { onStart: (_ms, setup) => watched?.started(setup), onFrame: (f) => watched?.push(f) }, { quiet: !watched, prep: g.prep || undefined });
      watched?.onEnd(() => run.quiet());
      const outcomes = await run.result;
      jobs.forEach((j, i) => results.push({ id: j.id, deposit: j.deposit, action: j.action, outcome: outcomes[i] }));
    } else stopBlowShow();
    const now = st().project;
    const same = now.id === start.id && picked.every((l) => now.layers.some((x) => x.id === l.id && isGlitter(x) && x.depositId === l.deposit && followKey(x) === l.fk));
    if (!same) {
      stopBlowShow();
      say(GLITTER_TEXT.changedBlow);
      end();
      return 'cancelled';
    }
    if (results.length === 0) {
      stopBlowShow();
      say(GLITTER_TEXT.nothingLoose);
      end();
      return 'nothing';
    }
    const made = results.map((r) => {
      const id = depositIdOf(r.outcome.bytes);
      const meta = depositMeta(id);
      e.register(meta, blobOf(r.outcome.bytes));
      return { ...r, newId: id, meta };
    });
    blowCommit(() => st().updateProject(
      (d) => {
        for (const m of made) {
          const layer = d.layers.find((l) => l.id === m.id) as GlitterLayer | undefined;
          if (!layer) continue;
          layer.depositId = m.newId;
          layer.actions.push(m.action);
          if (layer.actions.length > 200) layer.actions.splice(0, layer.actions.length - 200);
          layer.inks = m.outcome.inks.slice();
          layer.seq += 1;
          layer.stats = { ...m.outcome.stats };
          if (layer.follow) layer.follow = { glue: layer.follow.glue.slice(), m: [1, 0, 0, 1, 0, 0] }; // baked above
          d.assets[m.newId] = m.meta;
        }
        for (const m of made) if (m.deposit !== m.newId && !allLayers(d).some((l) => isGlitter(l) && l.depositId === m.deposit)) delete d.assets[m.deposit];
      },
      { label: GLITTER_UNDO.blow },
    ));
    show?.release();
    say(dirChanged ? GLITTER_TEXT.daycareSideways : blownTo(dir));
    end();
    return 'done';
  } catch (err) {
    stopBlowShow();
    console.error('glitter blow failed', err);
    say(GLITTER_TEXT.failed);
    end();
    return 'failed';
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Remove
// ---------------------------------------------------------------------------------------------------------------------

/** Takes a glitter layer and its deposit record off the card: one step, "Remove glitter". False when there is no such layer. */
export function removeGlitter(layerId: string): boolean {
  const layer = st().project.layers.find((l) => l.id === layerId);
  if (!layer || !isGlitter(layer)) return false;
  st().updateProject(
    (d) => {
      // glue that "Glitter on bright spots" laid for it goes with it: a person did not paint it
      const made = new Set(layer.follow?.glue);
      d.layers = d.layers.filter((l) => l.id !== layerId && !(l.kind === 'glue' && l.spots && made.has(l.id)));
      const dep = layer.depositId;
      if (dep && !allLayers(d).some((l) => isGlitter(l) && l.depositId === dep)) delete d.assets[dep];
    },
    { label: GLITTER_UNDO.remove },
  );
  st().select(st().selection.filter((s) => s !== layerId));
  say(GLITTER_TEXT.removed);
  return true;
}
