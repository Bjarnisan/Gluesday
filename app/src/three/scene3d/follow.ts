/**
 * A part of a card that stands open (a page of a folded card, the wall of a pop-up) as a flat scene that is there at once, its hot glue
 * following: worked out in the workers as for the card that is edited (GlueSite.later), the part built again in steps behind the picture
 * when it has come, and once more when it has settled onto its slow shape. The end is what a build on the page makes, bit for bit.
 * (The 0.4 s in which glue settles are not shown here step by step: each would build the part anew.)
 */
import { sameHands } from '../../marks/among';
import { forgetSettle, hotOwner, hotSettleKey, onHotGlueReady, slowShapePending } from '../../glue/hotSim/cache';
import type { RenderInput } from '../../render/contracts';
import { runInSteps, SOON, type StepJob } from '../../util/stepRunner';
import { finish } from '../../util/steps';
import { SceneBuilder, type SceneOptions } from './build';
import type { Scene3D } from './types';

export interface Following {
  /** As it is now. */
  readonly scene: Scene3D;
  /** The same part of the card as it is by now: built again at once if anything of it is another. */
  at(input: RenderInput): Scene3D;
  /** Is there any hot glue on it? */
  readonly glued: boolean;
  /** Resolves when all its glue is there and settled, or it was put away. */
  settled(): Promise<void>;
  /** It is not shown any more: nothing more is worked out for it. */
  stop(): void;
}

/** Nothing that a scene is built from is another (each picture has an input of its own). */
function sameCard(a: RenderInput, b: RenderInput): boolean {
  if (a === b) return true;
  const x = a as unknown as Record<string, unknown>, y = b as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== 'layers' && k !== 'hands' && x[k] !== y[k]) return false;
  if (!sameHands(a.hands, b.hands)) return false;
  return a.layers.length === b.layers.length && a.layers.every((p, i) => {
    const q = b.layers[i];
    return p.layer === q.layer && p.built === q.built && p.baseHeightMm === q.baseHeightMm && p.elevationMm === q.elevationMm && p.layerMatrix.every((v, k) => v === q.layerMatrix[k]);
  });
}

/** `came`: there is a newer scene. */
export function follow(input: RenderInput, opts: Omit<SceneOptions, 'later' | 'photo'>, came: () => void): Following {
  return finish(followSteps(input, opts, came));
}
/** The same with the first scene built in steps, by `builder`: nothing else may be built with that until stop(). Given up on the way, it is as if stopped. */
export function* followSteps(input: RenderInput, opts: Omit<SceneOptions, 'later' | 'photo'>, came: () => void, builder = new SceneBuilder()): Generator<void, Following> {
  const ownersOf = (of: RenderInput): string[] => of.layers.filter(({ layer: l }) => l.kind === 'glue' && l.glue === 'hot-glue').map((rl) => hotOwner(rl.layer.id, opts.whose));
  let owners = ownersOf(input);
  const settle = (): string => owners.map(hotSettleKey).join('/');
  let wait: Promise<unknown> | null = null, job: StepJob<Scene3D> | null = null, over = false, made = '', begun = '', tell: (() => void)[] = [];
  const later = (until: Promise<unknown>): void => { wait = until; };
  /** How far that is, whatever glue it says it of: a build may be the first to tell which glue there is. */
  const far = (key: string): string => key.replace(/[,/]/g, '');
  /** After a build: what it still waits for. */
  const next = (): void => {
    // (glue that went on settling while this was being built may be in it as it was at the beginning: then that is what was made, and it is
    // built once more. Taken for what it is now, a card on a busy computer kept its glue half settled)
    const now = settle();
    made = far(now) === far(begun) ? now : begun;
    const of = wait, go = (): void => { if (wait === of) again(); };
    if (of) void of.then(go, go);
    else look();
  };
  const again = (): void => {
    if (over || job) return;
    wait = null;
    begun = settle();
    const mine = (job = runInSteps(builder.buildSteps(input, { ...opts, later }), { urgency: SOON }));
    void mine.done.then((built) => {
      if (job !== mine) return;
      job = null;
      if (over || !built) return;
      const other = built.version !== scene.version;
      scene = built;
      next();
      if (other) came();
    }, (e: unknown) => {
      if (job !== mine) return;
      job = null;
      console.error('[three] building a part of the card again', e);
      done();
    });
  };
  const done = (): void => { const t = tell; tell = []; for (const f of t) f(); };
  /** Something has come somewhere: ours, once it lies still? */
  const look = (): void => {
    if (over || job || wait || slowShapePending(owners)) return;
    if (settle() !== made) again(); else done();
  };
  /** (it is on screen nowhere else: a page that is opened to be edited asks for itself) */
  const letGo = (): void => {
    builder.dropHotGlue(input, opts.whose);
    const mine = new Set(owners);
    forgetSettle((o) => mine.has(o));
  };
  begun = settle();
  let first: Scene3D | null = null;
  try {
    first = yield* builder.buildSteps(input, { ...opts, later });
  } finally {
    if (!first) letGo();
  }
  let scene = first;
  const off = onHotGlueReady(look);
  next();
  return {
    get scene() { return scene; },
    get glued() { return owners.length > 0; },
    at: (now) => {
      if (over || sameCard(input, now)) return scene;
      job?.cancel();
      job = wait = null;
      input = now;
      owners = ownersOf(now);
      begun = settle();
      scene = builder.build(input, { ...opts, later });
      next();
      return scene;
    },
    settled: () => new Promise((res) => { if (over) return res(); tell.push(res); look(); }),
    stop: () => {
      if (over) return;
      over = true;
      off();
      job?.cancel();
      letGo();
      done();
    },
  };
}
