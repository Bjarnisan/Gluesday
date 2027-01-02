/**
 * In the browser: makes a card, its scene (3D paper and photo), the sheets for the ray tracer and the tree the rays are looked up in, without
 * drawing anything. For samescene.mjs (is every number what it was?) and scenetimes.mjs (how long does it take?).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { breathe } from '../../src/raytrace/photo/heavy';
import { seenThrough } from '../../src/burn/underPage';
import { hasHoles } from '../../src/model/burn';
import * as assets from '../../src/assets/assetStore';
import { getPiecePool } from '../../src/build/worker/pool';
import { createCraftLayer } from '../../src/craftbox/model';
import { creaseMap, startBake } from '../../src/crumple/maps';
import { engine } from '../../src/engine/Engine';
import { everyKind } from '../../src/harness/scenes/everyKind';
import { holesIn, wholeInput } from '../../src/holes/whole';
import * as factory from '../../src/model/factory';
import { getPaperType } from '../../src/model/papers';
import * as io from '../../src/project/io';
import { cutFilm } from '../../src/raytrace/films';
import { fromScene3DSteps } from '../../src/raytrace/fromScene3d';
import { packSheets } from '../../src/raytrace/pack';
import { RayRenderer } from '../../src/raytrace/RayRenderer';
import { withLaced } from '../../src/raytrace/shape/laced';
import { LIFE } from '../../src/raytrace/shape/life';
import { computeLight } from '../../src/render/light';
import { paintSwell } from '../../src/spill/paintRelief';
import { useStore } from '../../src/state/store';
import { SceneBuilder } from '../../src/three/scene3d';
import { setSeededRandom } from '../../src/util/random';

const st = () => useStore.getState(), page = window as any;
page.__store = useStore;
page.__projectIO = { factory, assets, io };
page.__engine = { whenIdle: () => made(), builder: engine.builder };

/** All pieces of the card as it is now. */
async function made(): Promise<void> {
  const p = st().project;
  for (const id of p.crease?.sheets ?? []) {
    if (creaseMap(id)) continue;
    const blob = await assets.getAssetBlob(id);
    if (blob) await startBake(id, blob);
    for (let i = 0; i < 300 && !creaseMap(id); i++) await new Promise((r) => setTimeout(r, 50));
    // (or a flat card would be compared, and nobody would know)
    if (!creaseMap(id)) throw new Error(`the creases of ${id} are not there`);
  }
  await Promise.all(p.layers.map((l) => engine.builder.ensure(p, l)));
  // (the page that shows through a hole is drawn by an engine of its own, and comes when it comes: with it in one of two scenes they would differ. 13 s and more without a graphics card)
  // (asked of the card as it is drawn: poked holes are not in the burn that is saved)
  const drawn = engine.renderInput(p).project;
  if (!hasHoles(drawn.burn) || !seenThrough(drawn)) return;
  for (let i = 0; i < 2400 && !engine.renderInput(p).underImage; i++) await new Promise((r) => setTimeout(r, 50));
  if (!engine.renderInput(p).underImage) throw new Error('the page behind the hole is not there');
}

/** Puts things of the craft box, hot glue and a pipe cleaner that stands up on the card there is. */
function craft(): void {
  const p = st().project, W = p.canvas.widthPx, H = p.canvas.heightPx, k = p.canvas.dpi / 25.4;
  const put = (l: any, id: string, seed: number): void => void st().addLayer({ ...l, id, seed });
  const wave = (n: number, w: number, h: number): [number, number][] => Array.from({ length: n }, (_, i) => [w * k * (i / (n - 1) - 0.5), h * k * Math.sin((i / (n - 1)) * 6)]);
  setSeededRandom(5);
  put(createCraftLayer('yarn', W * 0.5, H * 0.3, { yarn: 'cord', path: wave(40, 70, 8) }), 'x-cord', 9001);
  put(createCraftLayer('yarn', W * 0.45, H * 0.5, { yarn: 'wool', path: wave(40, 60, 12) }), 'x-wool', 9002);
  put(createCraftLayer('yarn', W * 0.55, H * 0.66, { yarn: 'pipe', path: wave(24, 55, 5) }), 'x-pipe', 9003);
  put(createCraftLayer('cotton', W * 0.3, H * 0.8, { path: wave(12, 25, 4) }), 'x-cotton', 9004);
  put(createCraftLayer('pompom', W * 0.75, H * 0.2), 'x-pompom', 9005);
  put(createCraftLayer('button', W * 0.2, H * 0.2), 'x-button', 9006);
  put({ ...factory.createGlueLayer(p), glue: 'hot-glue', strokes: [{ widthMm: 5, points: [[W * 0.3, H * 0.6], [W * 0.3 + 24 * k, H * 0.6 - 5 * k]] }, { widthMm: 4, points: [[W * 0.7, H * 0.85]] }] }, 'x-hot', 9007);
  put(factory.createShapeLayer(p, 'heart', '#2f7d4f'), 'x-heart', 9008);
  setSeededRandom(null);
}

const film = cutFilm(new Uint8Array(4 * 64 * 64).map((_, i) => 40 + ((i * 7) % 200)), 64, 64)!;
const lightOf = (i: any): any => computeLight(i.project, { cardThickMm: i.project.background.paper.thicknessMm ?? getPaperType(i.project.background.paper.type).thicknessMm } as any);
let live = new SceneBuilder(), photo = new SceneBuilder();

export interface Told { ms: number; /** Longest stretch without a stop. */ longest: number }
/** Work in steps to its end, with how long it held the page. */
function run<T>(g: Generator<void, T>, told: Told): T {
  told.ms = told.longest = 0;
  for (;;) {
    const t = performance.now(), r = g.next(), d = performance.now() - t;
    told.ms += d;
    told.longest = Math.max(told.longest, d);
    if (r.done) return r.value;
  }
}

/** Work in steps with workers beside it, as a photo runs it (RayRenderer.ts gently): the page has its turn as often as there, and frames are waited for. */
async function stepped<T>(g: Generator<void, T>, beside: { there(): Promise<void> }, told: Told): Promise<T> {
  const t0 = performance.now();
  told.longest = 0;
  for (;;) {
    const t = performance.now(), r = g.next(), now = performance.now();
    told.longest = Math.max(told.longest, now - t);
    if (r.done) { told.ms = now - t0; return r.value; }
    await beside.there();
    await breathe();
  }
}

const K = {
  engine, made, craft, SB: SceneBuilder, wrapSteps: null as ((g: Generator<void, any>) => any) | null,
  /** What the dresses of cards.mjs draw by lot (ids, seeds) is the same each time; null: as ever. */
  seeded: (n: number | null) => setSeededRandom(n),
  layers: () => st().project.layers.map((l) => l.id),
  async open(url: string) { await io.openProjectBytes(new Uint8Array(await (await fetch(url)).arrayBuffer()), { savedName: null }); await made(); },
  async start() { const p = factory.createProject({ styleId: 'cutglue' }); st().setProject({ ...p, id: 'p_same_scene', createdAt: 0, updatedAt: 0 }, { resetHistory: true }); },
  async everyKind() { setSeededRandom(6); st().setProject({ ...(await everyKind(false)), id: 'p_every_kind' }, { resetHistory: true }); setSeededRandom(null); await made(); },
  async move(id: string, dx: number, dy: number) { st().updateLayer(id, (l) => void ((l.transform.x += dx), (l.transform.y += dy))); await made(); },
  anew() { live = new SceneBuilder(); photo = new SceneBuilder(); },
  /** 3D paper, as the view builds it: the hot glue's shapes first. */
  async live(told: Told = { ms: 0, longest: 0 }) {
    for (let n = 0; n < 40; n++) { const wait = live.hotGlue(engine.renderInput(st().project)); if (!wait) break; await wait; }
    const i = engine.renderInput(st().project);
    return run(live.buildSteps(i, { light: lightOf(i), swell: paintSwell(i.project) }), told);
  },
  photo(told: Told = { ms: 0, longest: 0 }) {
    const i = wholeInput(engine.renderInput(st().project));
    return { input: i, scene: run(photo.buildSteps(i, { light: lightOf(i), photo: LIFE }), told) };
  },
  /** The same with the sheets laid in workers (raytrace/shape/sceneBeside.ts), as a photo does it; code without them does it on the spot. `forget`: nothing is known from before. */
  async photoBeside(told: Told = { ms: 0, longest: 0 }, { count, forget = true }: { count?: number; forget?: boolean } = {}) {
    // (older code has the workers for it, and what was settled, in beside.ts)
    const of = async (files: Record<string, unknown>): Promise<any> => (Object.values(files)[0] as (() => Promise<any>) | undefined)?.();
    const S = await of(import.meta.glob('../../src/raytrace/shape/sceneBeside.ts')), B = await of(import.meta.glob('../../src/raytrace/shape/beside.ts')), kept = (await of(import.meta.glob('../../src/raytrace/shape/settled.ts'))) ?? B, workers = S?.sceneBeside ?? B?.settleBeside;
    if (!workers) return K.photo(told);
    if (forget) kept.forgetSettled();
    const glued = Object.values(import.meta.glob('../../src/three/scene3d/photoGlue.ts'))[0], G: any = await glued?.();
    // (as a photo: its hot glue is worked out in workers first, and only then the sheets are made)
    await G?.photoGlue?.([wholeInput(engine.renderInput(st().project))]);
    (getPiecePool() as any)?.goHome?.();
    const i = wholeInput(engine.renderInput(st().project)), beside = workers(count);
    const scene = await stepped(photo.buildSteps(i, { light: lightOf(i), photo: LIFE, beside } as any), beside, told);
    beside.close();
    // (as a photo: the structure of its papers comes from a worker)
    const heavy = Object.values(import.meta.glob('../../src/raytrace/photo/heavy.ts'))[0], H: any = await heavy?.();
    await H?.tilesSoon?.(scene.sheets.map((q: any) => q.material.paper.id));
    return { input: i, scene };
  },
  /** The sheets for the tracer, every painted film the same small picture. */
  raysOf({ input, scene }: { input: any; scene: any }, quality: string, beside?: any) {
    const like: any = { cardPic: null, cardPicture: (RayRenderer.prototype as any).cardPicture };
    const adapted = (RayRenderer.prototype as any).adapt.call(like, scene, input), films = new Map(scene.sheets.filter((s: any) => s.material.decal).map((s: any) => [s.id, film]));
    const steps = fromScene3DSteps(scene, { quality, ...adapted, view: { x: 0, y: 0, width: scene.widthMm, height: scene.heightMm }, films, ground: { color: [0.5, 0.5, 0.5] }, ...(beside && { beside }) } as any);
    return { steps: (K.wrapSteps ?? ((g) => g))(steps) as typeof steps, end: <T extends object>(rt: T): T => (withLaced(rt as any, holesIn(input), adapted.yarn, input.project), rt) };
  },
  rays(of: { input: any; scene: any }, told: Told = { ms: 0, longest: 0 }, quality = 'photo') {
    const { steps, end } = K.raysOf(of, quality);
    return end(run(steps, told));
  },
  /** The same for a photo, with workers beside the page as a photo has them; code without them does it on the spot. */
  async raysBeside(of: { input: any; scene: any }, told: Told = { ms: 0, longest: 0 }, count?: number) {
    const load = Object.values(import.meta.glob('../../src/raytrace/shape/sheetsBeside.ts'))[0], B: any = await load?.();
    if (!B) { const { steps, end } = K.raysOf(of, 'photo'); return end(await stepped(steps, { there: () => Promise.resolve() }, told)); }
    const beside = B.sheetsBeside(count), { steps, end } = K.raysOf(of, 'photo', beside);
    // (they load while a photo paints its films)
    beside.warm();
    await new Promise((ok) => setTimeout(ok, 1500));
    try {
      return end(await stepped(steps, beside, told));
    } finally {
      beside.close();
    }
  },
  tree: (rt: any) => packSheets(rt.meshes, rt.materials.map((_: unknown, i: number) => i % 3)),
  hash,
};
export type Kit = typeof K;
page.K = K;

/**
 * One number for all that is in a thing: every number as its 64 bits, every array with its kind, every name. A function of two numbers (how far it
 * is to fire, how high the paper lies) is asked at 900 places round the card. Left out: built pieces and pictures (they go in, they are not made
 * here) and how long something took. `numbers`: and what things are known by (a version, a key), for work that only gives them other names.
 */
async function hash(v: unknown, numbers = false): Promise<string> {
  const parts: Uint8Array<ArrayBuffer>[] = [], seen = new Map<object, number>(), text = new TextEncoder(), f8: number[] = [];
  const put = (b: Uint8Array<ArrayBuffer>): void => void parts.push(b), flush = (): void => { if (f8.length) put(new Uint8Array(Float64Array.from(f8).buffer)), (f8.length = 0); };
  const say = (s: string): void => { flush(); put(text.encode(s)); };
  const digest = async (): Promise<void> => { flush(); const all = new Uint8Array(await new Blob(parts).arrayBuffer()); parts.length = 0; put(new Uint8Array(await crypto.subtle.digest('SHA-256', all))); };
  const eat = async (x: any, name: string): Promise<void> => {
    if (typeof x === 'number') return void f8.push(x);
    if (typeof x === 'function') {
      if (x.length !== 2) return say('function');
      for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i++) { let r: any; try { r = x(-5 + i * 5.3, 5 - j * 7.1); } catch { r = 'no'; } if (typeof r === 'number') f8.push(r); else return say('function'); }
      return;
    }
    if (numbers && typeof x === 'string' && /version|key$|^name$/i.test(name)) return;
    if (x === null || typeof x !== 'object') return say(typeof x + String(x) + ';');
    if (seen.has(x)) return say('again ' + seen.get(x));
    seen.set(x, seen.size);
    if (x instanceof ImageBitmap || name === 'piece') return say('given');
    if (x instanceof ArrayBuffer) x = new Uint8Array(x);
    if (ArrayBuffer.isView(x)) { say(x.constructor.name + x.byteLength + ':'); put(new Uint8Array(x.buffer as ArrayBuffer, x.byteOffset, x.byteLength).slice()); return parts.length > 200 ? digest() : undefined; }
    if (x instanceof Map || x instanceof Set) x = [...x];
    if (Array.isArray(x)) { say('[' + x.length); for (const y of x) await eat(y, ''); return; }
    say('{');
    for (const k of Object.keys(x)) if (!/Ms$/.test(k)) say(k + ':'), await eat(x[k], k);
    say('}');
  };
  await eat(v, '');
  await digest();
  return Array.from(parts[0].subarray(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
}
