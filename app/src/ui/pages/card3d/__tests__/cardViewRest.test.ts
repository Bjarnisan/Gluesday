/**
 * The folded card comes to rest exactly where it was sent, whatever the frames were: the same card in the same pose is the same
 * picture. The card view's own `tick` is driven with a false clock and frames of uneven length (4 to 50 ms, many seeds); the engine
 * is a stand-in that draws as the 3D paper mode does (a new pose key: the card posed anew, the same key: the picture it had).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FoldKind, PageId } from '../../../../model/pages';
import type { Project } from '../../../../model/types';
import type { LightInfo, RenderInput } from '../../../../render/contracts';
import type { ScenePose } from '../../../../engine/renderModes';
import type { Scene3D } from '../../../../three/scene3d/types';

const fake = vi.hoisted(() => ({ pose: null as ScenePose | null, asked: false, pages: [] as string[], beyond: null as Partial<Record<string, number>> | null, make: null as ((make: (o: Scene3D, i: RenderInput, l: LightInfo) => Generator<void, unknown>) => unknown) | null, ready: [] as { scenes: Scene3D[]; shown: boolean }[] }));
vi.mock('../../../../engine/Engine', async (real) => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const { engine } = await real<typeof import('../../../../engine/Engine')>();
  engine.builder.setWorkers(false);
  return {
    engine: {
      renderInputs: async (projects: Project[]) => projects.map((p) => engine.renderInput(p)),
      // (made at the first picture then, unless `make` says how)
      poseSoon: async (make: (o: Scene3D, i: RenderInput, l: LightInfo) => Generator<void, unknown>, parts: (m: unknown) => Iterable<Scene3D>, shown?: boolean) => {
        if (!fake.make) return undefined;
        const made = fake.make(make);
        fake.ready.push({ scenes: [...parts(made)], shown: !!shown });
        return made;
      },
      setScenePose: (p: ScenePose | null) => void ((fake.pose = p), (fake.asked = true)),
      setInteracting: (on: boolean) => void (on || (fake.asked = true)),
      requestRender: () => void (fake.asked = true),
      renderInput: (p: Project) => engine.renderInput(p),
    },
  };
});
vi.mock('../../pageOps', () => ({ showPage: (page: string) => void fake.pages.push(page) }));
// (a pose's angle may be set past an end, as a later change could: `fake.beyond`)
vi.mock('../folded', async (real) => {
  const folded = await real<typeof import('../folded')>();
  return { ...folded, nominalTarget: (pose: Parameters<typeof folded.nominalTarget>[0], fold: Parameters<typeof folded.nominalTarget>[1]) => fake.beyond?.[pose] ?? folded.nominalTarget(pose, fold) };
});

const { mulberry32 } = await import('../../../../util/random');
const { createProject } = await import('../../../../model/factory');
const { computeLight } = await import('../../../../render/light');
const { buildScene3D } = await import('../../../../three/scene3d');
const { useStore } = await import('../../../../state/store');
const { useRenderMode } = await import('../../../../state/renderMode');
const { engine } = await import('../../../../engine/Engine');
const { goToPage, holdEdge, leaveCardView, onCardMove, showCard, swung, thetaNow, useCardView } = await import('../cardView');
const { nominalTarget, STANDS } = await import('../folded');

/** The false clock and its frames. */
let now = 1000;
let id = 0;
const waiting = new Map<number, FrameRequestCallback>();
const looping = () => waiting.size > 0;

/** What the stand-in engine drew last: its pose key and the posed card. */
let drawn: { key: string; scene: Scene3D } | null = null;
/** Until then nothing is drawn: the first picture can be long in coming. */
let late = 0;
let input: RenderInput, open: Scene3D, light: LightInfo;
/** Pictures it was too busy for, one after the other. */
let missed = 0;
function draw(): void {
  if (!fake.asked || !fake.pose || now < late) return;
  // (on its way nobody looks at the picture, and a busy engine misses some: it draws every fourth there, and every one from a little before the panel
  // is where it goes)
  if (looping() && drawn && swung() && ++missed % 4) return;
  fake.asked = false;
  const key = fake.pose.key;
  // (as ThreeRenderer.sceneFor: the same key, the picture it was)
  if (drawn?.key !== key) drawn = { key, scene: fake.pose.apply(open, input, light) };
}
/** One frame `dt` ms after the last: the engine draws what was asked for, then the frame's callbacks. */
function frame(dt: number): void {
  now += dt;
  draw();
  const due = [...waiting.values()];
  waiting.clear();
  for (const f of due) f(now);
}
/** Frames of 4 to 50 ms until the loop stops (or `most` frames). */
function settle(r: () => number, most = 2000): void {
  for (let i = 0; i < most && looping(); i++) frame(4 + 46 * r());
  expect(looping()).toBe(false);
  // (at rest the engine draws once more, in full)
  draw();
}
/** The whole card as drawn: every mesh, the eye and where it aims. */
interface Seen { meshes: Map<string, number[]>; eye: number[] }
function seen(): Seen {
  const s = drawn!.scene, o = useRenderMode.getState().orbit!;
  const meshes = new Map([...s.sheets, ...s.solids].map((m) => [m.id, [...m.mesh.position, ...m.mesh.normal]]));
  return { meshes, eye: [...s.camera.position, ...s.camera.target, o.yawDeg, o.tiltDeg, o.zoom] };
}
/** Where two pictures of the card differ, and by how much; '' where they are the same. */
function unlike(a: Seen, b: Seen): string {
  const most = (x: number[], y: number[]) => (x.length !== y.length ? Infinity : x.reduce((m, v, i) => Math.max(m, Math.abs(v - y[i])), 0));
  const out: string[] = [];
  if (most(a.eye, b.eye)) out.push(`eye ${a.eye.join()} / ${b.eye.join()}`);
  for (const k of new Set([...a.meshes.keys(), ...b.meshes.keys()])) {
    const d = most(a.meshes.get(k) ?? [], b.meshes.get(k) ?? []);
    if (d) out.push(`${k} by ${d}`);
  }
  return out.join('; ');
}

/** The angle the panel had each time the loop stopped. */
let stops: number[] = [];
const card = (open: PageId, fold: FoldKind = 'side'): Project => {
  const p = createProject({ dpi: 40 });
  return { ...p, id: 'fold', opening: { v: 1, fold, open, parked: {} } };
};

beforeAll(() => {
  const p = card('front');
  input = engine.renderInput(p);
  light = computeLight(p);
  open = buildScene3D(input, { light, flat: true });
}, 120_000);

let off: () => void = () => undefined;
beforeEach(() => {
  now = 1000;
  late = 0;
  waiting.clear();
  drawn = null;
  stops = [];
  fake.pages.length = 0;
  fake.beyond = null;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => (waiting.set(++id, f), id));
  vi.stubGlobal('cancelAnimationFrame', (n: number) => void waiting.delete(n));
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  useRenderMode.setState({ status: { ...useRenderMode.getState().status, mode: 'three', canOrbit: true }, orbit: null });
  useStore.setState({ project: card('front') });
  off = onCardMove(() => void (looping() || !useCardView.getState().pose || stops.push(thetaNow())));
});
afterEach(() => {
  off();
  leaveCardView();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The card folded up anew, as it is now and in the same pose: what it looks like when it was not moved there. */
async function fresh(): Promise<Seen> {
  useStore.setState({ project: { ...useStore.getState().project } });
  await new Promise((r) => setTimeout(r, 0));
  draw();
  return seen();
}

const SEEDS = Array.from({ length: 16 }, (_, i) => 7 + 31 * i);

async function shown(pose: 'closed' | 'open' | 'standing', r: () => number): Promise<void> {
  await showCard(pose);
  settle(r);
}

describe('the folded card at rest', () => {
  it.each([
    ['open, from closed', ['closed', 'open'], 'side'],
    ['closed, from open', ['open', 'closed'], 'side'],
    ['standing, from closed', ['closed', 'standing'], 'side'],
    ['open, from standing (top fold)', ['standing', 'open'], 'top'],
    ['standing, from open (top fold)', ['open', 'standing'], 'top'],
  ] as const)('%s: exactly where it was sent, the same picture whatever the frames', async (_name, poses, fold) => {
    const pictures: Seen[] = [];
    for (const seed of SEEDS) {
      leaveCardView();
      drawn = null;
      useStore.setState({ project: card('front', fold) });
      const r = mulberry32(seed);
      for (const p of poses) await shown(p, r);
      expect(thetaNow()).toBe(nominalTarget(poses[1], fold));
      expect(stops.at(-1)).toBe(thetaNow());
      const at = seen();
      expect(unlike(at, await fresh()), `seed ${seed}: the card arrived at is the card folded up there`).toBe('');
      pictures.push(at);
    }
    for (const p of pictures) expect(unlike(p, pictures[0])).toBe('');
  }, 300_000);

  it.each([
    ['inside-right', Math.PI],
    ['back', 0],
    ['front', 0],
  ] as const)('to a page (%s): the panel stops on it, then the page is edited flat', async (page, target) => {
    for (const seed of SEEDS) {
      leaveCardView();
      useStore.setState({ project: card('inside-left') });
      stops = [];
      fake.pages.length = 0;
      const r = mulberry32(seed);
      await shown('standing', r);
      goToPage(page);
      settle(r);
      expect(stops.at(-1)).toBe(target);
      expect(fake.pages).toEqual([page]);
      expect(useCardView.getState().pose).toBeNull();
    }
  }, 300_000);

  it('lying, dragged and let go: it falls to the nearer side and rests exactly there', async () => {
    const pictures: Seen[] = [];
    for (const seed of SEEDS) {
      leaveCardView();
      useStore.setState({ project: card('front') });
      const r = mulberry32(seed);
      await shown('open', r);
      for (const [to, side] of [[2.1, Math.PI], [0.9, 0], [2.4, Math.PI]] as const) {
        holdEdge(thetaNow());
        for (let a = thetaNow(), i = 0; i < 12; i++) {
          a += (to - a) / 3;
          holdEdge(a);
          frame(4 + 46 * r());
        }
        holdEdge(null);
        settle(r);
        expect(thetaNow()).toBe(side);
        expect(useCardView.getState().pose).toBe(side ? 'open' : 'closed');
      }
      const at = seen();
      expect(unlike(at, await fresh()), `seed ${seed}`).toBe('');
      pictures.push(at);
    }
    for (const p of pictures) expect(unlike(p, pictures[0])).toBe('');
  }, 300_000);

  it('standing, dragged and let go: it stays where the hand left it, at rest there exactly', async () => {
    for (const seed of SEEDS) {
      leaveCardView();
      useStore.setState({ project: card('front') });
      const r = mulberry32(seed);
      await shown('standing', r);
      for (const to of [2.2, 1.1, 1.6]) {
        holdEdge(thetaNow());
        for (let i = 0; i < 40; i++) {
          holdEdge(to);
          frame(4 + 46 * r());
        }
        holdEdge(null);
        settle(r);
        expect(Math.abs(thetaNow() - to)).toBeLessThan(0.01);
        expect(stops.at(-1)).toBe(thetaNow());
        expect(useCardView.getState().pose).toBe('standing');
      }
      const at = seen();
      expect(unlike(at, await fresh()), `seed ${seed}`).toBe('');
    }
  }, 300_000);

  it('standing, the first picture long in coming: the eye still ends turned to the lamp, as when it comes at once', async () => {
    const eyes: number[][] = [];
    for (const wait of [0, 400, 2500]) {
      for (const seed of SEEDS.slice(0, 4)) {
        leaveCardView();
        drawn = null;
        useStore.setState({ project: card('front') });
        late = now + wait;
        await shown('standing', mulberry32(seed));
        const o = useRenderMode.getState().orbit!;
        eyes.push([o.yawDeg, o.tiltDeg, o.zoom]);
      }
    }
    for (const e of eyes) expect(e).toEqual(eyes[0]);
  }, 300_000);
  it('thrown past an end, lying: it comes to rest on an end, exactly, and the loop stops', async () => {
    for (const seed of SEEDS.slice(0, 8)) {
      leaveCardView();
      useStore.setState({ project: card('front') });
      const r = mulberry32(seed);
      await shown('closed', r);
      for (const [from, past, end] of [[0.3, 6, Math.PI], [2.8, -3, 0], [1.2, 4, Math.PI]] as const) {
        holdEdge(from);
        for (let i = 0; i < 30; i++) frame(4 + 46 * r());
        // (the hand far past the end: the panel runs into it, and is let go on the way)
        holdEdge(past);
        for (let i = 0; i < 40 && Math.abs(thetaNow() - end) > 0.3; i++) frame(4 + 46 * r());
        holdEdge(null);
        settle(r);
        expect(thetaNow()).toBe(end);
        expect(stops.at(-1)).toBe(end);
        expect(useCardView.getState().pose).toBe(end ? 'open' : 'closed');
        // (a flick of two frames: it falls to whichever side it is past)
        holdEdge(thetaNow());
        holdEdge(end ? -3 : 6);
        frame(4 + 46 * r());
        frame(4 + 46 * r());
        holdEdge(null);
        settle(r);
        expect([0, Math.PI]).toContain(thetaNow());
        expect(stops.at(-1)).toBe(thetaNow());
        expect(useCardView.getState().pose).toBe(thetaNow() ? 'open' : 'closed');
      }
    }
  }, 300_000);

  it('thrown past an end, standing: it rests within the stand where it was let go, and the loop stops', async () => {
    const [least, most] = STANDS.side;
    for (const seed of SEEDS.slice(0, 8)) {
      leaveCardView();
      useStore.setState({ project: card('front') });
      const r = mulberry32(seed);
      await shown('standing', r);
      for (const [past, end] of [[6, most], [-3, least], [6, most]] as const) {
        holdEdge(thetaNow());
        holdEdge(past);
        for (let i = 0; i < 60 && Math.abs(thetaNow() - end) > 0.02; i++) frame(4 + 46 * r());
        holdEdge(null);
        settle(r);
        expect(thetaNow()).toBe(end);
        expect(stops.at(-1)).toBe(end);
        // (a flick of two frames)
        holdEdge(thetaNow());
        holdEdge(end === most ? -3 : 6);
        frame(4 + 46 * r());
        frame(4 + 46 * r());
        holdEdge(null);
        settle(r);
        expect(thetaNow()).toBeGreaterThanOrEqual(least);
        expect(thetaNow()).toBeLessThanOrEqual(most);
        expect(stops.at(-1)).toBe(thetaNow());
      }
    }
  }, 300_000);

  it.each([
    ['open', Math.PI + 0.4, Math.PI],
    ['closed', -0.3, 0],
  ] as const)('a pose whose angle lies past an end (%s): it rests on the end, and the loop stops', async (pose, past, end) => {
    for (const seed of SEEDS.slice(0, 8)) {
      leaveCardView();
      useStore.setState({ project: card('front') });
      const r = mulberry32(seed);
      await shown(pose === 'open' ? 'closed' : 'open', r);
      fake.beyond = { [pose]: past };
      await shown(pose, r);
      expect(thetaNow()).toBe(end);
      expect(stops.at(-1)).toBe(end);
      fake.beyond = null;
    }
  }, 300_000);

  it.each([
    ['inside-right', 'closed', Math.PI],
    ['front', 'open', 0],
    ['back', 'open', 0],
  ] as const)('to a page from the other end (%s): it rests on the end, and the loop stops', async (page, from, end) => {
    for (const seed of SEEDS.slice(0, 8)) {
      leaveCardView();
      useStore.setState({ project: card('front') });
      fake.pages.length = 0;
      stops = [];
      const r = mulberry32(seed);
      await shown(from, r);
      goToPage(page);
      settle(r);
      expect(stops.at(-1)).toBe(end);
      expect(fake.pages).toEqual([page]);
    }
  }, 300_000);
});

it('a card that changes while it lies open: what is made ready is the very card that is shown next', async () => {
  useStore.setState({ project: card('front') });
  await showCard('open');
  settle(() => 0.5);
  const was = drawn!.scene;
  fake.make = (make) => { const g = make(open, input, light); for (;;) { const r = g.next(); if (r.done) return r.value; } };
  fake.ready.length = 0;
  const p = useStore.getState().project;
  useStore.setState({ project: { ...p, background: { ...p.background, color: '#33aa55' } } });
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(fake.ready.map((q) => [q.scenes.length, q.shown])).toEqual([[1, true]]);
  draw();
  expect(drawn!.scene).not.toBe(was);
  // (the same meshes, not others like them: they are on the graphics card already)
  expect(drawn!.scene.sheets).toBe(fake.ready[0].scenes[0].sheets);
  // the next pose is made as ever (on its way every fourth frame is drawn: draw)
  holdEdge(1);
  for (let i = 0; i < 5; i++) frame(16);
  expect(drawn!.scene.sheets).not.toBe(fake.ready[0].scenes[0].sheets);
  fake.make = null;
});
