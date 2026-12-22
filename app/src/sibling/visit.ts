/**
 * One visit of the little sibling (loaded the first time it comes). The arm lives on a canvas of its own over the desk view
 * that takes no pointer input, so it blocks no click and is in no export or picture of the card.
 *
 * While a thing is on its way it is only SHOWN (engine.setProject with a card that has it; the saved card does not): it is
 * added, in one undo step, when it arrives. So the moment you move, the hand goes and a thing is either wholly there or not
 * there at all. Borrowing a piece of yours is only ever shown, never written.
 */
import { engine } from '../engine/Engine';
import { useStore } from '../state/store';
import { groupIndex, newGroupId } from '../model/groups';
import { mmToPx } from '../model/units';
import { prefersReducedMotion } from '../ui/kit/useExit';
import { pourGlitter } from '../glitter/actions';
import type { Draft } from 'immer';
import type { Visit, VisitOptions } from '../cat/visit';
import type { GlueLayer, ID, Layer, Project, TextLayer, Transform, Vec2 } from '../model/types';
import { unpackStroke } from '../build/drawing';
import { SIBLING_TEXT, useSibling } from './choice';
import { borrowable, decide, newMind, remember, type Mind, type Wish } from './mind';
import { findSpot, takenBoxes, type Box } from './places';
import { copyOf, heart, place, puddle, puddlePath, scrap, SIGN_H, SIGN_W, signature, star, sun, type Thing } from './things';
import { drawArm, handSprites } from './hand';
import type { HandPose } from './handShape';
import { siblingBusy } from './install';

/** It remembers each card for as long as the program runs. */
const minds = new Map<ID, Mind>();
/** A card is looked at when the switch is first seen on it, so that only what you make afterwards is copied. */
export function mindFor(p: Project): Mind {
  let m = minds.get(p.id);
  if (!m) minds.set(p.id, (m = newMind(p)));
  return m;
}

const st = () => useStore.getState();

/** Puts new pieces on the card, in its own group, in one undo step. */
function addToCard(d: Draft<Project>, layer: Layer): void {
  const theirs = d.layers.find((l) => l.sibling === 1 && d.groups?.parent[l.id] !== undefined);
  let group = theirs ? d.groups!.parent[theirs.id] : undefined;
  if (group === undefined) {
    group = newGroupId(d as unknown as Project);
    d.groups ??= { v: 1, list: [], parent: {} };
    d.groups.list.push({ id: group, name: SIBLING_TEXT.group, visible: true, locked: false });
  }
  // above the rest of its things, else on top of the card
  let at = d.layers.length;
  for (let i = d.layers.length - 1; i >= 0; i--)
    if (d.groups!.parent[d.layers[i].id] === group) {
      at = i + 1;
      break;
    }
  d.layers.splice(at, 0, structuredClone(layer) as Draft<Layer>);
  d.groups!.parent[layer.id] = group;
}

function commit(layer: Layer): void {
  st().updateProject((d) => addToCard(d, layer), { label: `Little sibling: ${layer.name.toLowerCase()}` });
  useSibling.setState((s) => ({ fresh: [...s.fresh, layer.id] }));
}

/** Shows a card that is not the saved one (Standard view only: the other views would start over every frame). */
function show(change: ((p: Project) => Project) | null): void {
  const p = st().project;
  if (!change) engine.setProject(p);
  else if (engine.getRenderMode() === 'standard') engine.setProject(change(p));
}
const withLayer = (l: Layer) => (p: Project): Project => ({ ...p, layers: [...p.layers, l] });
const moved = (id: ID, t: Partial<Transform>, raiseMm = 0) => (p: Project): Project => ({
  ...p,
  layers: p.layers.map((l) => (l.id === id ? { ...l, elevationMm: l.elevationMm + raiseMm, transform: { ...l.transform, ...t } } : l)),
});

/** The first `u` (0..1) of the strokes. */
function partStrokes(full: GlueLayer['strokes'], u: number): { strokes: GlueLayer['strokes']; tip: Vec2 } {
  const n = full.reduce((a, s) => a + s.points.length, 0);
  let left = Math.max(2, Math.round(u * n));
  const strokes: GlueLayer['strokes'] = [];
  let tip = full[0].points[0];
  for (const s of full) {
    if (left <= 0) break;
    const points = s.points.slice(0, Math.max(2, left));
    strokes.push({ ...s, points });
    tip = points[points.length - 1];
    left -= s.points.length;
  }
  return { strokes, tip };
}

class Gone extends Error {}

interface Plan {
  wish: Wish;
  thing?: Thing;
  glue?: GlueLayer;
  name?: TextLayer;
  src?: Layer;
}

/** Chooses what to do and finds room for it, before anything is loaded or shown. */
function plan(wishes: Wish[], p: Project): Plan[] {
  const mm = (v: number) => mmToPx(v, p.canvas.dpi);
  const groups = groupIndex(p);
  const taken = takenBoxes(p, (id) => engine.layerBounds(id));
  if (!taken) return [];
  const card = { w: p.canvas.widthPx, h: p.canvas.heightPx };
  /** How much smaller than usual it makes things when there is not much room. */
  const SIZES = [1, 0.75, 0.55];
  const spot = (w: number, h: number, near: Vec2, gap: number, smaller = SIZES): { at: Vec2; k: number } | null => {
    for (const k of smaller) {
      const at = findSpot(card, taken, mm(w * k), mm(h * k), near, mm(gap));
      if (!at) continue;
      taken.push({ x0: at[0] - mm(w * k) / 2, y0: at[1] - mm(h * k) / 2, x1: at[0] + mm(w * k) / 2, y1: at[1] + mm(h * k) / 2 });
      return { at, k };
    }
    return null;
  };
  const r = Math.random;
  const anywhere = (): Vec2 => [card.w * r(), card.h * r()];
  const out: Plan[] = [];
  const put = (wish: Wish, thing: Thing | null, near: Vec2, rotation: number): void => {
    if (!thing) return;
    const found = spot(thing.w, thing.h, near, 1.5);
    if (!found) return;
    place(thing.layer, found.at, rotation, thing.layer.transform.scale * found.k);
    out.push({ wish, thing });
  };
  const one = (wish: Wish): void => {
    if (wish.kind === 'sun') put(wish, sun(p, r), [0, 0], (r() - 0.5) * 0.6);
    else if (wish.kind === 'heart') put(wish, heart(p, r), anywhere(), (r() - 0.5) * 0.9);
    else if (wish.kind === 'scrap') put(wish, scrap(p, r), anywhere(), (r() - 0.5) * 0.5);
    else if (wish.kind === 'copy' || wish.kind === 'treat') {
      const src = p.layers.find((l) => l.id === wish.of);
      const b: Box | null = src ? engine.layerBounds(src.id) : null;
      if (!src || !b) return;
      const near: Vec2 = [b.x1, b.y1];
      put(wish, wish.kind === 'treat' ? star(p, r) : copyOf(p, src, { w: (b.x1 - b.x0) / mm(1), h: (b.y1 - b.y0) / mm(1) }), near, (r() - 0.5) * 0.5);
    } else if (wish.kind === 'take') {
      const src = borrowable(p, st().selection).find((l) => l.id === wish.of);
      if (src) out.push({ wish, src });
    } else if (wish.kind === 'glitter') {
      // loose flakes fly about: well away from your things
      const found = spot(22, 17, [0, card.h], 6, [1]);
      if (found) out.push({ wish, glue: puddle(p, found.at, r) });
    } else {
      const found = spot(SIGN_W, SIGN_H, [card.w, card.h], 1.5, [1, 0.75, 0.6]);
      if (found) out.push({ wish, name: signature(p, found.at, r, found.k) });
    }
  };
  wishes.forEach(one);
  // what it wanted does not fit: something small instead
  if (wishes.length) for (const kind of ['heart', 'sun', 'scrap'] as const) if (!out.length) one({ kind });
  return out;
}
export async function visit(o: VisitOptions): Promise<Visit | null> {
  const vp = document.querySelector<HTMLElement>('[data-testid="viewport"]');
  if (!vp) return null;
  const start = st().project;
  const mind = mindFor(start);
  const forced = import.meta.env.DEV ? (window as unknown as { __siblingWish?: Wish[] }).__siblingWish : undefined;
  const plans = plan(forced ?? decide(mind, start, st().selection, Math.random), start);
  if (!plans.length) {
    if (mind.visits === 0 && decide(mind, start, st().selection, Math.random).length) st().setUi({ status: SIBLING_TEXT.noRoom });
    return null;
  }
  const sprites = await handSprites();
  if (!o.stillWanted() || st().project !== start || !vp.isConnected) return null;
  const calm = prefersReducedMotion();
  mind.visits++;

  const r = vp.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const cv = document.createElement('canvas');
  cv.width = Math.round(r.width * dpr);
  cv.height = Math.round(r.height * dpr);
  cv.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none;z-index:39`;
  cv.dataset.testid = 'sibling-hand';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const g = cv.getContext('2d')!;

  const p0 = start;
  const mm = (v: number) => mmToPx(v, p0.canvas.dpi);
  /** Its side of the table: below and to the right of the card. */
  const home = (): Vec2 => [p0.canvas.widthPx * 1.35, p0.canvas.heightPx * 1.25];
  const hand = { x: home()[0], y: home()[1], pose: 'open' as HandPose, lift: 1 };
  let says = '';
  let gone = false;
  let leaving = false;
  let raf = 0;
  /** The one motion under way. */
  let tween: { step: (dt: number) => boolean; done: () => void; fail: (e: unknown) => void } | null = null;
  const view = st().ui;
  const [zoom, panX, panY] = [view.zoom, view.panX, view.panY];

  function draw(): void {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, r.width, r.height);
    const x = panX + hand.x * zoom, y = panY + hand.y * zoom;
    const perMm = mm(1) * zoom;
    const [hx, hy] = home();
    // the arm points back to its own side of the table
    const angle = Math.atan2(hy + p0.canvas.heightPx * 0.4 - hand.y, hx - hand.x) - Math.PI / 2;
    drawArm(g, sprites, hand.pose, x, y, angle, perMm, hand.lift, dpr);
    if (says && !leaving) {
      // a torn slip of paper with what it says
      g.save();
      g.font = `bold 17px "Comic Sans MS", "Comic Neue", cursive`;
      const w = g.measureText(says).width + 20;
      g.translate(Math.max(6, Math.min(r.width - w - 6, x - w - 8 * perMm)), Math.max(30, Math.min(r.height - 10, y + 10 * perMm)));
      g.rotate(-0.07);
      g.shadowColor = 'rgba(45,28,12,0.35)';
      g.shadowBlur = 5 * dpr;
      g.shadowOffsetY = 3 * dpr;
      g.fillStyle = '#f7f1de';
      g.beginPath();
      [[0, -23], [w * 0.5, -25], [w, -22], [w - 2, 8], [w * 0.55, 6], [1, 9]].forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
      g.fill();
      g.shadowColor = 'transparent';
      g.fillStyle = '#5b2a86';
      g.fillText(says, 10, -2);
      g.restore();
    }
  }

  function vanish(): void {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(watchdog);
    cv.remove();
    listeners.forEach(([type, f]) => window.removeEventListener(type, f, true));
    off();
    show(null);
    tween?.fail(new Gone());
    tween = null;
    o.onGone();
  }

  /** You are doing something: the card is as saved at once, and the hand is off the desk in a quarter of a second. */
  function leave(): void {
    if (gone || leaving) return;
    leaving = true;
    show(null);
    const t = tween;
    tween = null;
    t?.fail(new Gone());
    if (calm) return vanish();
    void move(home(), 0.25, { lift: 1, pose: 'open', wobble: 0 }, true).then(vanish, vanish);
  }

  /** Runs `step` every frame until it says it is done. */
  const during = (step: (dt: number) => boolean): Promise<void> =>
    new Promise((done, fail) => {
      tween = { step, done, fail };
    });

  function move(to: Vec2, dur: number, how: { pose?: HandPose; lift?: number; wobble?: number; with?: (u: number) => void } = {}, exit = false): Promise<void> {
    if (gone || (leaving && !exit)) return Promise.reject(new Gone());
    if (how.pose) hand.pose = how.pose;
    const from: Vec2 = [hand.x, hand.y];
    const lift0 = hand.lift;
    let t = 0;
    // (reduced motion: the hand is simply there)
    const d = calm ? 0.001 : dur;
    return during((dt) => {
      t += dt;
      const u = Math.min(1, t / d);
      const e = u * u * (3 - 2 * u);
      // a child's aim: it wanders on the way
      const w = (how.wobble ?? 3) * Math.sin(u * Math.PI);
      hand.x = from[0] + (to[0] - from[0]) * e + Math.sin(u * 11) * mm(w);
      hand.y = from[1] + (to[1] - from[1]) * e + Math.cos(u * 9) * mm(w * 0.6);
      if (how.lift !== undefined) hand.lift = lift0 + (how.lift - lift0) * e;
      how.with?.(u);
      return u >= 1;
    });
  }
  const wait = (s: number): Promise<void> => {
    if (gone || leaving) return Promise.reject(new Gone());
    let t = 0;
    return during((dt) => (t += dt) >= s);
  };
  /** Presses it down with the flat of the hand. */
  const pat = async (at: Vec2): Promise<void> => {
    if (calm) return wait(0.6);
    for (let i = 0; i < 2; i++) {
      await move(at, 0.12, { pose: 'open', lift: 0, wobble: 0 });
      await move([at[0], at[1] - mm(8)], 0.14, { lift: 0.5, wobble: 0 });
    }
    await move(at, 0.12, { lift: 0, wobble: 0 });
  };

  let last = performance.now();
  const frame = (now: number): void => {
    if (gone) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const v = st().ui;
    if (!leaving && (siblingBusy() || !vp.isConnected || v.zoom !== zoom || v.panX !== panX || v.panY !== panY)) leave();
    if (gone) return;
    const t = tween;
    if (t?.step(dt)) {
      tween = null;
      t.done();
    }
    draw();
    raf = requestAnimationFrame(frame);
  };
  // (a hidden window draws no frames: never leave the arm or a half-shown thing behind)
  const watchdog = window.setTimeout(vanish, 45_000);

  /** True while the card is being changed by the sibling itself. */
  let mine = false;
  const off = useStore.subscribe((s, was) => {
    if (s.project === was.project) return;
    if (mine) mine = false;
    else leave(); // anything else that changes the card
  });
  const keepIt = (l: Layer): void => {
    mine = true;
    commit(l);
    mine = false;
  };
  let pointer: [number, number] | null = null;
  const onMove = (ev: Event): void => {
    const e = ev as PointerEvent;
    if (!pointer) pointer = [e.clientX, e.clientY];
    else if (Math.hypot(e.clientX - pointer[0], e.clientY - pointer[1]) >= 4) leave();
  };
  const listeners: [string, (e: Event) => void][] = [
    ['pointerdown', leave],
    ['pointermove', onMove],
    ['keydown', leave],
    ['wheel', leave],
    ['dragenter', leave],
    ['resize', vanish],
    ['beforeprint', vanish],
  ];
  listeners.forEach(([type, f]) => window.addEventListener(type, f, true));

  async function bring(thing: Thing, words: string): Promise<void> {
    const l = thing.layer;
    const to: Vec2 = [l.transform.x, l.transform.y];
    says = words;
    if (!calm) {
      const held = () => show(withLayer({ ...l, transform: { ...l.transform, x: hand.x, y: hand.y } }));
      // a new piece takes a moment to cut: have it in its fingers before it sets off (2.5 s at most)
      hand.pose = 'pinch';
      held();
      let cut = false, waited = 0;
      void engine.whenIdle().then(() => (cut = true));
      await during((dt) => (waited += dt) > 2.5 || cut);
      await move(to, 1.1, { pose: 'pinch', lift: 0.3, with: held });
      show(withLayer(l));
    } else await move(to, 0, { pose: 'open', lift: 0.3 });
    await pat(to);
    keepIt(l);
    show(null);
    await wait(0.5);
  }

  async function squeeze(glue: GlueLayer, words: string): Promise<void> {
    const full = glue.strokes;
    says = words;
    await move(full[0].points[0], 0.8, { pose: 'point', lift: 0.15 });
    if (!calm)
      await move(full[0].points[0], 1.6, {
        wobble: 0,
        lift: 0,
        with: (u) => {
          const part = partStrokes(full, u);
          show(withLayer({ ...glue, strokes: part.strokes }));
          [hand.x, hand.y] = part.tip;
        },
      });
    else await wait(0.6);
    keepIt(glue);
    show(null);
  }

  /** Writes its name with a crayon, one line after the other. */
  async function scribble(layer: TextLayer, words: string): Promise<void> {
    const all = layer.written!.strokes!;
    const marks = all.map(unpackStroke);
    const total = marks.reduce((a, m) => a + m.points.length, 0);
    const perMm = p0.canvas.dpi / 25.4;
    const tip = ([x, y]: number[]): Vec2 => [p0.canvas.widthPx / 2 + x * perMm, p0.canvas.heightPx / 2 + y * perMm];
    says = words;
    await move(tip(marks[0].points[0]), 0.8, { pose: 'point', lift: 0.15 });
    if (!calm)
      await move(tip(marks[0].points[0]), 1.8, {
        wobble: 0,
        lift: 0,
        with: (u) => {
          let left = Math.max(2, Math.round(u * total));
          const strokes: typeof all = [];
          for (let i = 0; i < all.length && left > 0; i++) {
            const n = Math.max(2, Math.min(left, marks[i].points.length));
            strokes.push({ ...all[i], p: all[i].p.slice(0, n * 2) });
            [hand.x, hand.y] = tip(marks[i].points[n - 1]);
            left -= marks[i].points.length;
          }
          show(withLayer({ ...layer, written: { ...layer.written!, strokes } }));
        },
      });
    else await wait(0.6);
    keepIt(layer);
    show(null);
  }

  async function act({ wish, thing, glue, name, src }: Plan): Promise<void> {
    if (thing) {
      const words = { sun: 'a sun!', heart: 'for you', scrap: 'a present', copy: 'me too!', treat: 'yours is nice' }[wish.kind as 'sun'];
      await bring(thing, words);
    } else if (wish.kind === 'take' && src) {
      const was = src.transform;
      await move([was.x, was.y + mm(4)], 0.9, { pose: 'open', lift: 0.3 });
      says = 'mine!';
      const held = () => show(moved(src.id, { x: hand.x, y: hand.y - mm(4), rotation: was.rotation + Math.sin(hand.x / mm(4)) * 0.2 }, 5));
      const up: Vec2 = [was.x, Math.max(mm(14), was.y - mm(18))];
      await move(up, 0.6, { pose: 'pinch', lift: 1, with: held });
      for (let i = 0; i < 3 && !calm; i++) {
        await move([up[0] - mm(6), up[1]], 0.35, { with: held, wobble: 0 });
        await move([up[0] + mm(6), up[1]], 0.35, { with: held, wobble: 0 });
      }
      says = 'all right. here';
      await move([was.x, was.y + mm(4)], 0.9, { lift: 0.2, with: held, wobble: 0 });
      show(null);
      await pat([was.x, was.y]);
    } else if (wish.kind === 'sign' && name) {
      await scribble(name, 'I DID IT');
      await wait(1);
    } else if (wish.kind === 'glitter' && glue) {
      await squeeze(glue, 'glue!');
      const path = glue.strokes[0].points;
      const over = (i: number): Vec2 => [path[i][0] + mm(5), path[i][1] - mm(4)];
      says = 'GLITTER';
      await move(over(0), 0.6, { pose: 'pinch', lift: 0.7 });
      // the pour is worked out while the hand shakes over the glue; it is added only if you have still not moved
      const pour = pourGlitter({
        path: puddlePath(st().project, glue),
        own: {
          ink: 'purple',
          amount: 1,
          size: 'chunky',
          wanted: () => !gone && !leaving,
          add: (d, layer) => {
            mine = true;
            layer.name = 'Purple glitter';
            layer.sibling = 1;
            addToCard(d, layer);
          },
          added: (id) => useSibling.setState((s) => ({ fresh: [...s.fresh, id] })),
        },
      });
      let done = false;
      void pour.then(() => {
        done = true;
      });
      for (let i = 0; !done || i < 3; i++) await move(over(i % 2 ? path.length - 1 : 0), 0.45, { wobble: calm ? 0 : 6 });
    }
  }

  void (async () => {
    try {
      for (const one of plans) {
        await act(one);
        minds.set(start.id, remember(minds.get(start.id) ?? mind, one.wish));
        says = '';
      }
      await move(home(), 0.7, { pose: 'open', lift: 1 });
    } catch (e) {
      if (!(e instanceof Gone)) console.warn('little sibling', e);
    } finally {
      if (!leaving) vanish();
    }
  })();
  raf = requestAnimationFrame(frame);
  return { leave, vanish };
}
