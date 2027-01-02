/**
 * The folded card in the 3D paper mode: Closed, Open or Standing, the outer edge to drag, and a way to each page. Nothing
 * here is kept with the card: it is a way of looking at it. Editing stays flat; leaving the view brings it back.
 */
import { engine } from '../../../engine/Engine';
import { openPage, PAGE_IDS, pageProject, type PageId } from '../../../model/pages';
import { straightEdge } from '../../../crumple/record';
import type { Background, Project } from '../../../model/types';
import type { LightInfo, RenderInput } from '../../../render/contracts';
import { getPaperType } from '../../../model/papers';
import { lazyHands } from '../../../hands/who';
import { deskReady } from '../../../desk/ready';
import { useRenderMode } from '../../../state/renderMode';
import { useStore } from '../../../state/store';
import { follow, SceneBuilder, type Following, type Mesh3D, type Scene3D } from '../../../three/scene3d';
import { followSteps } from '../../../three/scene3d/follow';
import { finish } from '../../../util/steps';
import { panelSheet } from '../../../sheet/card';
import type { OrbitView, ScenePose } from '../../../engine/renderModes';
import type { Eye as SeenFrom } from './project';
import { showPage } from '../pageOps';
import { bareBook, edgeIn, faceMid, flatSteps, panelsSteps, poseBook, type Book, type Pose, type Turn, type V3 } from './book';
import { pageDents, type PageDent } from './dents';
import { bookFrom, nominalTarget, pageSize, opened, reachOf, STANDS, type CardPose } from './folded';
import { seenBy, useCardView } from './cardSeen';
import { carried, carryStep, swingStep, trail, type Carried, type Swing } from './motion';

export type { CardPose };
export { eyeNow, seenNow, useCardView } from './cardSeen';

interface Eye { yaw: number; tilt: number; zoom: number }

const LOOK: Record<CardPose, Eye> = {
  closed: { yaw: -18, tilt: 36, zoom: 1.2 },
  open: { yaw: -6, tilt: 24, zoom: 1.08 },
  standing: { yaw: -20, tilt: 70, zoom: 1.05 },
};
/** The page strip lies over the bottom of the view: the eye aims below the card, so that it shows above the strip. */
const ABOVE_STRIP = 0.13;
/** Straight down on one page, as it is edited. */
const FLAT: Eye = { yaw: 0, tilt: 0, zoom: 1.3 };
const MOVE_S = 0.9;

/** View > Show hands: loaded when it is on, never otherwise. */
export const cardHands = lazyHands(() => import('../../../hands/over'));

/** The book made of four page scenes (`of`: their versions), how far it opens and how it stands to the lamp. */
interface Stood { of: string; book: Book; shut: number; wide: number; turn: Turn; standYaw: number }

interface Live {
  project: Project;
  inputs: Record<PageId, RenderInput>;
  builders: Partial<Record<PageId, SceneBuilder>>;
  swing: Swing;
  stand: number;
  flip: number;
  /** Where the motor takes the panel (nominal), and the hand on the edge. */
  target: number;
  hand: number | null;
  standTo: number;
  flipTo: number;
  /** The eye on its way: from, to, how far (0..1); null: the person's to turn. */
  eye: { from: Eye; to: Eye | null; k: number } | null;
  /** A page was asked for: go there once it has arrived. */
  page: PageId | null;
  /** What was made ready for the picture of this number (watch). */
  next?: { n: number; pose: string; book: Book; posed: ReturnType<typeof poseBook> } | null;
  /** The pose's number; 0: nothing drawn yet. */
  n: number;
  raf: number;
  last: number;
  /** Until then the panel waits for the hand that swings it. */
  wait: number;
  /** A swing that was asked for with a button, on its way. */
  carry: Carried | null;
  /** Made at the first draw, when the light is known. */
  made: (Stood & { flat: Flat; pages: Partial<Record<PageId, Following>>; lightKey: string }) | null;
  /** The last picture's frame: what the grip is drawn from. */
  seen: { target: V3; widthMm: number; heightMm: number; edge: V3[]; card: Mesh3D[]; desk: readonly [number, number] } | null;
}

/** Is the open page to have a scene of its own here: the editor's ends at the fold, and something lies over it (pageProject). */
const pastOf = (v: Pick<Live, 'project' | 'inputs'>): Background['past'] => v.inputs[openPage(v.project)].project.background.past;
const withPast = (v: Pick<Live, 'project' | 'inputs'>, input: RenderInput): RenderInput => { const past = pastOf(v); return past ? { ...input, project: { ...input.project, background: { ...input.project.background, past } } } : input; };

/** The page that is open as a flat card has it (the book bends it): made again when it has changed (its hot glue comes with `open`). */
interface Flat { builder: SceneBuilder; of: string; scene: Scene3D | null; dented?: PageDent; /** of a page that is not in the picture yet (provider.ready) */ next?: { of: string; scene: Scene3D }; /** whose turn the builder is: who finds another's here stops */ turn?: object }
function* flattenedSteps(f: Flat, open: Scene3D, input: RenderInput, light: LightInfo): Generator<void, Scene3D> {
  if (f.next?.of === open.version) Object.assign(f, f.next);
  if (!f.scene || f.of !== open.version) {
    f.turn = {};
    const scene = yield* f.builder.buildSteps(input, { light, flat: true, dented: f.dented, later: () => {} });
    Object.assign(f, { of: open.version, scene });
  }
  return f.scene!;
}
const flattened = (...a: Parameters<typeof flattenedSteps>): Scene3D => finish(flattenedSteps(...a));

let live: Live | null = null;
seenBy(() => live?.seen ?? null);
/** Numbers every pose ever given to the renderer: a key is never used twice. */
let stamp = 0;
let token = 0;
const listeners = new Set<() => void>();
let unwatch: (() => void) | null = null;

/** Called after every move: the grip follows. */
export function onCardMove(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

const smooth = (k: number) => k * k * (3 - 2 * k);
const lightKeyOf = (l: LightInfo) => JSON.stringify([l.dir, l.rig?.envOn]);

const poseOf = (v: Live): Pose => {
  const m = v.made!;
  const theta = opened(m, v.swing.theta);
  const still = v.hand === null && v.swing.speed === 0 && v.swing.theta === v.target;
  return { theta, lag: v.stand > 0.02 ? 0 : trail(v.swing), stand: smooth(v.stand), flip: smooth(v.flip), still };
};

const pagesOf = (made: NonNullable<Live['made']>): Scene3D[] => Object.values(made.book.pages);
/** Nothing is on its way any more for these pages: each keeps the scene it has. */
function still(made: Live['made'] | undefined): void {
  for (const f of Object.values(made?.pages ?? {})) f.stop();
}
/** The card is made anew, or not shown any more. */
function unmake(v: Live): void {
  still(v.made);
  v.made = null;
}
function redraw(v: Live): void {
  v.n = ++stamp;
  engine.requestRender();
}

/** The four page scenes, and the card of them. In steps: it takes seconds on a full card (engine.poseSoon). */
function* makeSteps({ flat: before, ...v }: Pick<Live, 'project' | 'inputs' | 'builders'> & { /** what the open page was made flat with before */ flat?: SceneBuilder }, open: Scene3D, input: RenderInput, light: LightInfo): Generator<void, NonNullable<Live['made']>> {
  const front = v.inputs.front.project;
  const fold = v.project.opening!.fold;
  const shownPage = openPage(v.project);
  const pages = {} as Record<PageId, Scene3D>, following: NonNullable<Live['made']>['pages'] = {};
  // (there at once; more of the hot glue of a page has come: drawn again with it)
  const came = (): void => { if (live?.made?.pages === following) redraw(live); };
  const of = Object.fromEntries(PAGE_IDS.map((page) => [page, v.inputs[page].project])) as Record<PageId, Project>;
  // (a card with a crease put on it: the book bends the pages, so their scenes are made on a flat card)
  const size = pageSize(front), dents = pageDents(of, fold, size.W, size.H);
  const sheet = panelSheet(front), flat: Flat = { builder: before ? new SceneBuilder().startFrom(before) : new SceneBuilder(), of: '', scene: null, dented: dents?.[shownPage] };
  let whole = false;
  try {
    for (const page of PAGE_IDS)
      if (page === shownPage) pages[page] = sheet || dents || pastOf(v) ? yield* flattenedSteps(flat, open, withPast(v, input), light) : open;
      // (each page has a builder of its own that stays: a page that did not change is there at once)
      else pages[page] = (following[page] = yield* followSteps({ ...v.inputs[page], project: straightEdge(v.inputs[page].project) }, { light, flat: true, dented: dents?.[page] }, came, (v.builders[page] ??= new SceneBuilder()))).scene;
    yield;
    const made = { ...(yield* stoodSteps(v, pages)), flat, pages: following, lightKey: lightKeyOf(light) };
    whole = true;
    return made;
  } finally {
    // (given up on the way)
    if (!whole) for (const f of Object.values(following)) f.stop();
  }
}

const versionsOf = (pages: Record<PageId, Scene3D>): string => PAGE_IDS.map((page) => pages[page].version).join();
/** The book of these scenes. Made again when more of their hot glue has come: what is glued inside keeps a shut card open so far. */
function* stoodSteps(v: Pick<Live, 'project' | 'inputs'>, pages: Record<PageId, Scene3D>): Generator<void, Stood> {
  const front = v.inputs.front.project, fold = v.project.opening!.fold, of = Object.fromEntries(PAGE_IDS.map((page) => [page, v.inputs[page].project])) as Record<PageId, Project>;
  const book = bookFrom(of, fold, pages, panelSheet(front)), { shut, wide } = reachOf(v.project, book);
  yield* panelsSteps(book);
  yield* flatSteps(book);

  // standing, the front is turned towards the lamp (a little aside, so that it has a shaded side)
  const theta = opened({ shut, wide }, nominalTarget('standing', fold));
  const up = poseBook(bareBook(book), { theta, lag: 0, stand: 1, flip: 0 }, 'measure');
  const face = up.scene.sheets.find((s) => s.id === 'card-front')!.mesh.normal;
  const mid = 3 * faceMid(book);
  const faces = Math.atan2(face[mid + 1], face[mid]);
  const pivot: [number, number] = [(up.min[0] + up.max[0]) / 2, (up.min[1] + up.max[1]) / 2];
  const lamp = up.scene.lights.find((l) => l.position)?.position;
  const lampAt = lamp ? Math.atan2(lamp[1] - pivot[1], lamp[0] - pivot[0]) : (3 * Math.PI) / 4;
  const want = lampAt + 0.5;
  return { of: versionsOf(pages), book, shut, wide, turn: { angle: want - faces, pivot }, standYaw: ((want * 180) / Math.PI + 90 - 25) % 360 };
}

/** Where the page that was being edited lies in the closed (or open) card: what lies on the desk stays where it was beside it. */
export function deskCorner(p: Pick<Project, 'opening' | 'canvas'>): [number, number] {
  if (!p.opening || p.opening.open === 'inside-left') return [0, 0];
  return p.opening.fold === 'side' ? [(p.canvas.widthPx / p.canvas.dpi) * 25.4, 0] : [0, (-p.canvas.heightPx / p.canvas.dpi) * 25.4];
}

const provider = (v: Live): ScenePose => ({
  get desk() {
    return deskCorner(v.project);
  },
  get key() {
    return `card|${v.n}`;
  },
  get late() {
    return useStore.getState().project !== v.project;
  },
  get pages() {
    return v.inputs;
  },
  get layers() {
    const shown = openPage(v.project);
    return PAGE_IDS.filter((p) => p !== shown).flatMap((p) => v.inputs[p].layers);
  },
  *ready(scene, input, light) {
    const { made } = v;
    if (!made || !(made.book.crumple?.gentle || made.book.dents || pastOf(v)) || made.flat.of === scene.version) return;
    // (the picture goes on asking for the page as it is; if it has to make it meanwhile, this is given up)
    const { flat } = made, mine = (flat.turn = {}), steps = flat.builder.buildSteps(withPast(v, input), { light, flat: true, dented: flat.dented, later: () => {} });
    for (;;) {
      const r = steps.next();
      if (r.done) return void (flat.next = { of: scene.version, scene: r.value });
      yield;
      if (flat.turn !== mine) return void steps.return(undefined as never);
    }
  },
  apply(scene, input, light) {
    if (!v.made || v.made.lightKey !== lightKeyOf(light) || (v.project.crease && !v.made.book.crumple)) unmake(v), (v.made = finish(makeSteps(v, scene, input, light)));
    else {
      const pages = { ...v.made.book.pages };
      for (const [page, f] of Object.entries(v.made.pages)) pages[page as PageId] = f.scene;
      pages[openPage(v.project)] = v.made.book.crumple?.gentle || v.made.book.dents || pastOf(v) ? flattened(v.made.flat, scene, withPast(v, input), light) : scene;
      if (versionsOf(pages) !== v.made.of) Object.assign(v.made, finish(stoodSteps(v, pages)));
    }
    const pose = poseOf(v), { next } = v, posed = next && next.n === v.n && next.book === v.made.book && next.pose === JSON.stringify(pose) ? next.posed : poseBook(v.made.book, pose, this.key, v.made.turn);
    if (next && next.n < v.n) v.next = null;
    const [x, y, z] = posed.scene.camera.target;
    const up = smooth(v.stand), by = ABOVE_STRIP * posed.scene.heightMm;
    const target: V3 = [x, y - by * (1 - up), z - by * up];
    v.seen = { target, widthMm: posed.scene.widthMm, heightMm: posed.scene.heightMm, edge: posed.edge, card: posed.scene.sheets.filter((s) => s.kind === 'card').map((s) => s.mesh), desk: deskCorner(v.project) };
    // (the first picture can be long in coming: the grip is drawn when it is there, not when it was asked for)
    queueMicrotask(() => listeners.forEach((f) => f()));
    return { ...posed.scene, camera: { ...posed.scene.camera, target } };
  },
});

/** Where the outer edge is while the hand is at `theta` (nominal), for the drag. */
export function edgeAt(theta: number): V3[] | null {
  const v = live;
  if (!v?.made) return null;
  return edgeIn(v.made.book, { ...poseOf(v), theta: opened(v.made, theta), lag: 0 }, v.made.turn);
}
/** The line `mm` in from the free edge as it is now (with no `mm`: as far in as nearly the fold), world. Null: nothing is drawn yet. */
export function insideEdge(mm?: number): V3[] | null {
  const v = live;
  if (!v?.made) return null;
  const { book, turn } = v.made;
  return edgeIn(book, poseOf(v), turn, mm ?? 0.92 * (book.fold === 'side' ? book.W : book.H));
}
export const thetaNow = () => live?.swing.theta ?? 0;
/** Somebody swings the panel: 'aimed' with the pointer, 'shown' by a button; null: nobody does. */
export function swung(): 'aimed' | 'shown' | null {
  const v = live;
  if (!v?.seen) return null;
  if (v.hand !== null) return 'aimed';
  return performance.now() < v.wait || Math.abs(v.target - v.swing.theta) > 0.05 ? 'shown' : null;
}
/** The hand comes first, where there is one and something for it to do. */
function waitForHand(v: Live): void {
  // (no further than an end: the panel stops there, and short of its target it would never come to rest)
  v.target = Math.min(Math.PI, Math.max(0, v.target));
  const far = Math.abs(v.target - v.swing.theta) > 0.05;
  v.wait = far ? performance.now() + (cardHands()?.COME_MS ?? 0) : 0;
  v.carry = far ? carried(v.swing.theta, v.target) : null;
}
/** The outer edge can be taken hold of: the card lies, or stands; not while it is on the way between. */
export const holdable = () => !!live && live.flip < 0.05 && (live.stand < 0.05 || (live.stand > 0.95 && live.standTo === 1));

function orbitNow(): OrbitView | null {
  return useRenderMode.getState().orbit;
}

function eyeTarget(v: Live, pose: CardPose): Eye {
  return pose === 'standing' && v.made ? { ...LOOK.standing, yaw: v.made.standYaw } : LOOK[pose];
}

/** How near its target the panel comes before it is set there, rad: a fifth of a millimetre at the edge of a leaf 100 mm wide. */
const REST = 0.002;

function tick(now: number): void {
  const v = live;
  if (!v) return;
  const dt = Math.min(0.05, Math.max(0.001, (now - v.last) / 1000));
  v.last = now;
  const before = [v.swing.theta, v.stand, v.flip, v.swing.speed];
  if (v.hand === null && v.carry) {
    if (now >= v.wait && !carryStep(v.swing, v.carry, dt)) v.carry = null;
  } else swingStep(v.swing, dt, v.hand ?? (now < v.wait ? v.swing.theta : v.target));
  const toward = (a: number, b: number) => a + Math.sign(b - a) * Math.min(Math.abs(b - a), dt / MOVE_S);
  v.stand = toward(v.stand, v.standTo);
  v.flip = toward(v.flip, v.flipTo);
  let turning = false;
  if (v.eye) {
    // (standing: the lamp's side is known only once the card has been drawn; till then the eye waits, or it would end elsewhere when the
    // first picture is long in coming)
    const pose = useCardView.getState().pose;
    const to = v.eye.to ?? (pose ? eyeTarget(v, pose) : FLAT);
    if (v.eye.to || pose !== 'standing' || v.made) v.eye.k = Math.min(1, v.eye.k + dt / MOVE_S);
    const k = smooth(v.eye.k);
    const around = ((to.yaw - v.eye.from.yaw + 540) % 360) - 180;
    // (a card that opens upwards is twice as tall open: a step back)
    const back = v.project.opening!.fold === 'top' && pose === 'open' ? 0.78 : 1;
    useRenderMode.getState().setOrbit({ yawDeg: v.eye.from.yaw + around * k, tiltDeg: v.eye.from.tilt + (to.tilt - v.eye.from.tilt) * k, zoom: v.eye.from.zoom + (to.zoom * back - v.eye.from.zoom) * k });
    turning = true;
    if (v.eye.k >= 1) v.eye = null;
  }
  // (the spring goes on until the panel is within REST of where it was sent; then it is set there, still, so the same card in the same
  // pose is the same picture, whatever the frames were. If this frame changed the angle or the speed (the edge's lag), even onto the
  // target, it is drawn once more: the last picture is of the card at rest, not of the frame before. Under a hand nothing rests)
  let moving = turning || v.hand !== null || v.carry !== null || now < v.wait || Math.abs(v.swing.speed) > 0.02 || v.swing.theta !== before[0] && Math.abs(v.swing.theta - before[0]) > 2e-4 || v.stand !== before[1] || v.flip !== before[2] || Math.abs(v.target - v.swing.theta) > REST;
  if (!moving) {
    v.swing.theta = v.target;
    v.swing.speed = 0;
    moving = v.swing.theta !== before[0] || v.swing.speed !== before[3];
  }
  if (moving || v.n === 0) {
    v.n = ++stamp;
    engine.setInteracting(true);
    engine.requestRender();
    listeners.forEach((f) => f());
    v.raf = requestAnimationFrame(tick);
    return;
  }
  // at rest: one more picture in full, and the light is finished
  v.raf = 0;
  engine.setInteracting(false);
  listeners.forEach((f) => f());
  if (v.page) {
    const page = v.page;
    leaveCardView();
    showPage(page);
  }
}

function run(): void {
  const v = live;
  if (!v || v.raf) return;
  v.last = performance.now();
  v.raf = requestAnimationFrame(tick);
}

function eyeFrom(to: Eye | null): void {
  const v = live!;
  const o = orbitNow();
  v.eye = { from: o ? { yaw: o.yawDeg, tilt: o.tiltDeg, zoom: o.zoom } : FLAT, to, k: 0 };
}

/** What lies on the table is waited for no longer than this before the card is looked at, ms. */
const DESK_WAIT_MS = 2500;
const FOLDING = 'Folding the card up…', FAILED = 'The card could not be folded up. Please try again.';

/** The card could not be made: back to the flat page, and the status line says so. */
function giveUp(e: unknown): void {
  console.error('folding the card failed', e);
  leaveCardView();
  useStore.getState().setUi({ status: FAILED });
}

const inputsOf = async (project: Project): Promise<Record<PageId, RenderInput>> => {
  const list = await engine.renderInputs(PAGE_IDS.map((page) => pageProject(project, page)));
  return Object.fromEntries(PAGE_IDS.map((page, i) => [page, list[i]])) as Record<PageId, RenderInput>;
};

/** Where the card is seen from when the view opens: flat on the page being edited. */
const startOf = (page: PageId) => ({ theta: page === 'inside-left' || page === 'inside-right' ? Math.PI : 0, flip: page === 'back' ? 1 : 0 });

/** Look at the card closed, open or standing. */
export async function showCard(pose: CardPose): Promise<void> {
  let project = useStore.getState().project;
  if (!project.opening) return;
  useCardView.setState({ pose });
  if (!live) {
    const mine = ++token;
    useStore.getState().setUi({ status: FOLDING });
    let inputs: Record<PageId, RenderInput>, made: Live['made'] | undefined;
    const builders: Live['builders'] = {};
    try {
      for (;;) {
        inputs = await inputsOf(project);
        // (left again, or another button since: whoever did that has put things right)
        if (mine !== token) return;
        if (useStore.getState().project === project) {
          // (the pages are laid and bent beside the picture: the flat card stays in it meanwhile)
          const pages = { project, inputs, builders };
          // (and what lies on the table, which the straight view shows till then. Not waited for for ever: a print may never come)
          [made] = await Promise.all([engine.poseSoon((open, input, light) => makeSteps(pages, open, input, light), pagesOf), Promise.race([deskReady(), new Promise((r) => setTimeout(r, DESK_WAIT_MS))])]);
          if (mine !== token) return still(made);
        }
        const now = useStore.getState().project;
        if (now === project) break;
        still(made);
        if (!now.opening || now.id !== project.id) return leaveCardView();
        // it changed meanwhile: folded again, with what is on it now
        project = now;
      }
    } catch (e) {
      if (mine === token) giveUp(e);
      return;
    }
    const start = startOf(openPage(project));
    live = { project, inputs, builders, swing: { theta: start.theta, speed: 0 }, stand: 0, flip: start.flip, target: start.theta, hand: null, standTo: 0, flipTo: start.flip, eye: null, page: null, n: 0, raf: 0, last: 0, wait: 0, made: made ?? null, seen: null, carry: null };
    if (!orbitNow()) useRenderMode.getState().setOrbit({ yawDeg: 0, tiltDeg: 0, zoom: FLAT.zoom });
    engine.setScenePose(provider(live));
    watch();
  }
  const now = useCardView.getState().pose!;
  const v = live;
  v.page = null;
  v.hand = null;
  v.target = nominalTarget(now, v.project.opening!.fold);
  v.standTo = now === 'standing' ? 1 : 0;
  v.flipTo = 0;
  waitForHand(v);
  eyeFrom(now === 'standing' ? null : LOOK[now]);
  useStore.getState().setUi({ status: now === 'closed' ? 'The card, closed' : now === 'open' ? 'The card, open' : 'The card, standing' });
  run();
}

/** From the page strip while the card is looked at: the card goes to that page, then editing goes on flat. */
export function goToPage(page: PageId): void {
  const v = live;
  if (!v) {
    leaveCardView();
    showPage(page);
    return;
  }
  const to = startOf(page);
  useCardView.setState({ pose: to.theta ? 'open' : 'closed' });
  v.page = page;
  v.target = to.theta;
  v.hand = null;
  v.standTo = 0;
  v.flipTo = to.flip;
  waitForHand(v);
  eyeFrom(FLAT);
  run();
}

/** The hand on the outer edge: nominal angle, or null: let go. Lying it falls to the nearer side; standing it stays. */
export function holdEdge(theta: number | null): void {
  const v = live;
  if (!v) return;
  v.page = null;
  v.eye = null;
  v.carry = null;
  if (v.standTo === 1) {
    const [least, most] = STANDS[v.project.opening!.fold];
    const to = Math.min(most, Math.max(least, theta ?? v.swing.theta + 0.08 * v.swing.speed));
    v.hand = theta === null ? null : to;
    v.target = to;
  } else if (theta === null) {
    const open = v.swing.theta + 0.12 * v.swing.speed > Math.PI / 2;
    v.target = open ? Math.PI : 0;
    useCardView.setState({ pose: open ? 'open' : 'closed' });
    v.hand = null;
  } else {
    v.standTo = 0;
    v.flipTo = 0;
    v.hand = Math.min(Math.PI, Math.max(0, theta));
  }
  run();
}

/** Back to the flat view in which the card is edited. */
export function leaveCardView(): void {
  token++;
  const had = live !== null || useCardView.getState().pose !== null;
  if (live?.raf) cancelAnimationFrame(live.raf);
  if (live) unmake(live);
  live = null;
  unwatch?.();
  unwatch = null;
  if (!had) return;
  if (useStore.getState().ui.status === FOLDING) useStore.getState().setUi({ status: 'Ready' });
  useCardView.setState({ pose: null });
  engine.setScenePose(null);
  engine.setInteracting(false);
  if (orbitNow()) useRenderMode.getState().setOrbit(null);
  listeners.forEach((f) => f());
}

/** Anything else that changes what is shown ends the view; a change of the card itself folds it up anew. */
function watch(): void {
  const offMode = useRenderMode.subscribe((s) => {
    if (!s.orbit || s.status.mode !== 'three') leaveCardView();
  });
  const offProject = useStore.subscribe((s) => {
    const v = live;
    if (!v || s.project === v.project) return;
    if (!s.project.opening || s.project.id !== v.project.id) return leaveCardView();
    const project = s.project;
    const mine = ++token;
    void inputsOf(project).then(async (inputs) => {
      if (mine !== token || live !== v) return;
      // (until all of it is there the picture is of the card from before: `late`. Its glue stays as it is: the pages to come ask for the same layers' glue)
      still(v.made);
      // (the very card of the next picture is made ready, as it lies or stands now: bent, its pages are other meshes than they were flat)
      let next: Live['next'] = null;
      const posed = (made: NonNullable<Live['made']>): Scene3D[] => {
        const pose = poseOf({ ...v, made }), n = stamp + 1;
        next = { n, pose: JSON.stringify(pose), book: made.book, posed: poseBook(made.book, pose, `card|${n}`, made.turn) };
        return [next.posed.scene];
      };
      const made = await engine.poseSoon((open, input, light) => makeSteps({ project, inputs, builders: v.builders, flat: v.made?.flat.builder }, open, input, light), posed, true);
      if (mine !== token || live !== v) return still(made);
      v.project = project;
      v.inputs = inputs;
      v.made = made ?? null;
      v.next = next;
      redraw(v);
    }).catch((e) => {
      if (mine === token && live === v) giveUp(e);
    });
  });
  unwatch = () => {
    offMode();
    offProject();
  };
}
