/**
 * One visit of the paper cat (loaded the first time it comes). It lives on a canvas of its own laid over the desk view, so it
 * is in no export, picture or film of the card. It sits only on bare desk, and where it walks past the card it walks under it.
 * Its canvas takes no pointer input: only a click squarely on the cat itself (to pet it) is its own; everything else goes where
 * it was going and sends the cat away. It never takes the keyboard or the focus.
 */
import { engine } from '../engine/Engine';
import { useStore } from '../state/store';
import { groupIndex } from '../model/groups';
import { styleDefaultOf } from '../model/pieceDefaults';
import { layoutOf } from '../render/capture/caps';
import { CAT_TEXT, setCat, useCat } from './choice';
import { blocked } from './install';
import { bodyOf, catParts, COL, propParts, rand, TOES } from './shapes';
import { makeSprites, type Sprites } from './sprites';
import { catItems, drawItems, restPose, type Pose } from './rig';
import { STAND_U, walkerOf } from './gait';
import { drawBall } from './ball';
import { findSeat, halfSeat, inside, type Rect, type Seat, type TagSize } from './seat';
import { printOnCard } from './prints';

export interface VisitOptions {
  reducedMotion: boolean;
  /** Called from the menu: someone is waiting for it. */
  invited: boolean;
  /** Asked once the pieces are cut: may it still walk in? */
  stillWanted(): boolean;
  onGone(): void;
}
export interface Visit {
  /** Walks off. */
  leave(): void;
  /** Gone at once. */
  vanish(): void;
}

const FPS = 12;
/** Walking pace, going of its own accord and shooed off, in the cat's own units a second (a step cycle takes about a second). */
const AMBLE = 100;
const SCURRY = 330;

/** One frame of sitting down (played backwards: getting up) or of turning round. */
type Beat = Partial<Pose> & { name: 'walk' | 'sit'; narrow?: number; flip?: true };
const SIT_DOWN: Beat[] = [
  { name: 'walk', settle: 0.5 }, { name: 'walk', settle: 1 }, { name: 'walk', settle: 1, down: 0.35 }, { name: 'walk', settle: 1, down: 0.7 },
  { name: 'walk', settle: 1, down: 0.95 }, { name: 'sit', lean: 0.18 }, { name: 'sit', lean: 0.07 },
];
/** A paper cut-out turns round: edge on, and there is its other side. */
const TURN: Beat[] = [
  { name: 'walk', settle: 1, narrow: 0.7 }, { name: 'walk', settle: 1, narrow: 0.25 },
  { name: 'walk', settle: 1, narrow: 0.25, flip: true }, { name: 'walk', settle: 1, narrow: 0.7 },
];

/** How long it stays by itself, and when it dozes off, s. */
const STAY_S = 45;
const DOZE_S = 14;

/** Cutting goes on a step at a time: only while the hands are still, unless someone is waiting for the cat. */
let hurry = false;
const waiting = (): boolean => hurry;
let quiet: () => boolean = () => true;
async function pause(): Promise<void> {
  while (!hurry && !quiet()) await new Promise((res) => setTimeout(res, 500));
  await new Promise<void>((res) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => res(), { timeout: hurry ? 50 : 2000 });
    else setTimeout(res, 16);
  });
}

/** Before a visit is due: cut the pieces now, so that nothing has to be done when it comes. */
export async function prepare(still: () => boolean): Promise<void> {
  quiet = still;
  await spritesFor(cardSkill());
}

/** Cut once per skill level and kept. */
const made = new Map<string, Promise<Sprites>>();
function cutOnce(key: string, make: () => Promise<Sprites>): Promise<Sprites> {
  let s = made.get(key);
  if (!s) {
    made.set(key, (s = make()));
    s.catch(() => made.delete(key));
  }
  return s;
}
async function spritesFor(skill: number): Promise<Sprites> {
  const all = new Map(await cutOnce('props', () => makeSprites(propParts(), 0.55, pause, waiting)));
  for (const part of await cutOnce(`cat${skill}`, () => makeSprites(catParts(skill), skill, pause, waiting))) all.set(...part);
  return all;
}
const cardSkill = (): number => {
  const p = useStore.getState().project;
  return Math.round((p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill')) * 4) / 4;
};

const viewportEl = (): HTMLElement | null => document.querySelector('[data-testid="viewport"]');

/** The card (first) and every piece, where they are on screen, in desk view px. */
function keepOut(): Rect[] {
  const p = useStore.getState().project;
  const { zoom, panX, panY } = engine.getView();
  const on = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0: x0 * zoom + panX - 6, y0: y0 * zoom + panY - 6, x1: x1 * zoom + panX + 8, y1: y1 * zoom + panY + 10 });
  const f = layoutOf(p).frameRect;
  const out = [on(Math.min(0, f[0]), Math.min(0, f[1]), Math.max(p.canvas.widthPx, f[2]), Math.max(p.canvas.heightPx, f[3]))];
  const groups = groupIndex(p);
  for (const l of p.layers) {
    const b = groups.visible(l) ? engine.layerBounds(l.id) : null;
    // (pieces that stick out over the edge of the card, or lie beside it)
    if (b && (b.x0 < 0 || b.y0 < 0 || b.x1 > p.canvas.widthPx || b.y1 > p.canvas.heightPx)) out.push(on(b.x0, b.y0, b.x1, b.y1));
  }
  return out;
}
const sign = (rects: Rect[]): string => rects.map((r) => `${Math.round(r.x0)},${Math.round(r.y0)},${Math.round(r.x1)},${Math.round(r.y1)}`).join(';');

/** The controls and notes that lie over the desk (view switches, the broom, hints), in desk view px. */
function controls(vp: HTMLElement): Rect[] {
  const view = vp.getBoundingClientRect();
  const out: Rect[] = [];
  const walk = (el: Element): void => {
    for (const child of el.children) {
      if (child instanceof HTMLCanvasElement || child instanceof SVGElement) continue;
      const r = child.getBoundingClientRect();
      // (a sheet over the whole desk is not an obstacle itself: what stands on it is)
      if (r.width * r.height > view.width * view.height * 0.5) walk(child);
      else if (r.width > 0 && r.height > 0 && getComputedStyle(child).visibility !== 'hidden') out.push({ x0: r.left - view.left - 4, y0: r.top - view.top - 4, x1: r.right - view.left + 4, y1: r.bottom - view.top + 4 });
      else walk(child);
    }
  };
  walk(vp);
  return out;
}

/** Is there nothing but desk at this point of the window? */
function bareAt(vp: HTMLElement, x: number, y: number): boolean {
  const el = document.elementFromPoint(x, y);
  return el === vp || (el?.tagName === 'CANVAS' && vp.contains(el));
}

export async function visit(o: VisitOptions): Promise<Visit | null> {
  const vp = viewportEl();
  if (!vp) return null;
  const skill = cardSkill();
  // somewhere to sit first (nothing is cut out if the card fills the desk)
  const look = (): { r: DOMRect; keep: Rect[]; seat: Seat | null; wide: boolean } => {
    const r = vp.getBoundingClientRect();
    const keep = keepOut();
    const taken = [...keep, ...controls(vp)];
    const find = (wide: boolean): Seat | null => findSeat({ w: r.width, h: r.height }, taken, (x, y) => bareAt(vp, r.left + x, r.top + y), (size) => tagSize(size, wide));
    // (a narrower tag where the desk is tight)
    const roomy = find(true);
    return { r, keep, seat: roomy ?? find(false), wide: !!roomy };
  };
  if (!look().seat) return null;
  hurry = o.invited;
  const sprites = await spritesFor(skill).finally(() => (hurry = false));
  if (!o.stillWanted() || !vp.isConnected) return null;
  const at = look();
  return at.seat ? play(vp, at.r, at.keep, at.seat, at.wide, sprites, skill, o) : null;
}

/** The paper tag, in the app's own typeface and note paper. `wide`: room for a line of words; otherwise no wider than the cat. */
function makeTag(size: number, wide: boolean): HTMLDivElement {
  const tag = document.createElement('div');
  tag.dataset.testid = 'paper-cat-tag';
  tag.style.cssText =
    'position:fixed;display:none;z-index:41;background:var(--ui-note,#f4eedd);color:var(--ui-note-ink,#2b2320);padding:4px 6px;font:var(--ui-font-size,13px)/1.3 var(--ui-font,sans-serif);box-shadow:2px 3px 6px rgba(0,0,0,.35);transform:rotate(-1.2deg);border-radius:2px;width:max-content;text-align:center';
  tag.style.maxWidth = `max(${Math.round(2 * halfSeat(size))}px, ${wide ? 13 : 0}em)`;
  tag.innerHTML = `<button type="button" tabindex="-1" style="font:inherit;color:inherit;background:none;border:0;padding:2px 4px;cursor:pointer;text-decoration:underline">${CAT_TEXT.stayAway}</button><label style="display:none;cursor:pointer;padding:2px 4px"><input type="checkbox" tabindex="-1"> ${CAT_TEXT.tagPrints}</label>`;
  return tag;
}

/** How much room the tag takes beside a cat of this size (it depends on the app's typeface and text size). */
function tagSize(size: number, wide: boolean): TagSize {
  const tag = makeTag(size, wide);
  tag.style.display = 'block';
  tag.style.visibility = 'hidden';
  document.body.appendChild(tag);
  const out = { w: tag.offsetWidth, h: tag.offsetHeight };
  tag.remove();
  return out;
}

type State = 'come' | 'down' | 'sit' | 'sleep' | 'up' | 'go';

function play(vp: HTMLElement, r: DOMRect, keep: Rect[], seat: Seat, wide: boolean, sprites: Sprites, skill: number, o: VisitOptions): Visit {
  const calm = o.reducedMotion;
  const W = r.width, H = r.height, size = seat.size;
  const dpr = window.devicePixelRatio || 1;
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  cv.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${W}px;height:${H}px;pointer-events:none;z-index:40`;
  cv.dataset.testid = 'paper-cat';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const g = cv.getContext('2d', { willReadFrequently: true })!;

  const body = bodyOf(skill);
  const clumsy = body.style.clumsy;
  /** It walks in facing away from the side it came from. */
  const inward = -seat.from as 1 | -1;
  const outside = seat.from === 1 ? W + 190 * size : -190 * size;
  let state: State = calm ? 'sit' : 'come';
  let swat = 0; // frames of the pat left
  let t = 0, since = 0, until = STAY_S, purr = 0, walked = 0;
  // it stops standing where its front paws will be once it has sat down
  const walker = walkerOf(body);
  const standX = seat.x - inward * walker.sitOff * size;
  let x = calm ? seat.x : outside, y = seat.y, face: 1 | -1 = inward, tx = calm ? seat.x : standX, ty = seat.y;
  /** Place in the walk, set so that it arrives with a front paw square under it. */
  let u = STAND_U - Math.abs(tx - x) / size / walker.stride;
  /** 0 striding .. 1 standing (it sets off and stops over a few frames). */
  let settle = 0;
  let dir: [number, number] = [1, 0];
  /** The frames of sitting down, getting up or turning round still to be shown, and those shown sitting down. */
  let beats: Beat[] = [];
  let sat: Beat[] = calm ? [] : [];
  // the paper ball rolls in first, and the cat pats it on
  // (short of the card: it stays in sight)
  const near = keep[0] ? (inward === 1 ? keep[0].x0 - 24 * size : keep[0].x1 + 24 * size) : seat.x + inward * 200;
  const rest = inward * Math.min(inward * (seat.x + inward * 118 * size), inward * near);
  const ball = calm ? null : { x: outside, roll: 0, to: seat.x + inward * 6 * size, patted: false };
  let steps: [number, number, number][] = [];
  /** Walking across the card leaving prints: only when it goes of its own accord, asked to, and nobody is busy. */
  let printing = false;
  let interrupted = false;
  let sig = sign(keep);
  let project = useStore.getState().project;
  let pointer: [number, number] = [W / 2, H / 2];
  let timer = 0;
  let gone = false;
  let swallow = false;

  // ---- the paper tag under it --------------------------------------------------------------------
  const tag = makeTag(size, wide);
  // (pressing on it must not take the focus from what the person was doing)
  tag.addEventListener('mousedown', (e) => e.preventDefault());
  document.body.appendChild(tag);
  const more = tag.querySelector('label')!;
  const box = tag.querySelector('input')!;
  box.checked = useCat.getState().prints;
  box.onchange = () => setCat('prints', box.checked);
  tag.querySelector('button')!.onclick = () => setCat('welcome', false);
  const placeTag = (): void => {
    tag.style.display = 'block';
    const w = tag.offsetWidth, h = tag.offsetHeight;
    tag.style.left = `${r.left + Math.max(4, Math.min(W - w - 4, x - w / 2))}px`;
    tag.style.top = `${r.top + Math.min(H - h - 2, y + 16 * size + 4)}px`;
  };

  function vanish(): void {
    if (gone) return;
    gone = true;
    window.clearTimeout(timer);
    cv.remove();
    tag.remove();
    vp.style.cursor = '';
    listeners.forEach(([type, f]) => window.removeEventListener(type, f, true));
    o.onGone();
    if (steps.length && !interrupted) {
      const prints = steps;
      let touched = false;
      const mark = (): void => void (touched = true);
      window.addEventListener('pointerdown', mark, true);
      window.addEventListener('keydown', mark, true);
      void printOnCard(prints, () => !touched && !blocked())
        .catch((e) => console.warn('paw prints', e))
        .finally(() => {
          window.removeEventListener('pointerdown', mark, true);
          window.removeEventListener('keydown', mark, true);
        });
    }
  }

  /** Gets up (the way it sat down, backwards), turns if it has to, and walks to where `to` says. */
  function setOff(to: [number, number], brisk: boolean): void {
    const getUp = [...sat].reverse();
    // (shooed off, it does not linger over getting up)
    beats = brisk ? getUp.filter((_, i) => i % 3 === 0) : getUp;
    // walking and stopping short: a paw in the air is set down first
    if (state === 'come' || state === 'go') beats = [{ name: 'walk', settle: 0.6 }];
    [tx, ty] = to;
    if ((tx - x) * face < 0) beats.push(...(brisk ? TURN.filter((_, i) => i % 2 === 0) : TURN));
    sat = [];
    state = 'up';
  }

  /** Back the way it came, briskly. */
  function retreat(): void {
    printing = false;
    steps = [];
    setOff([outside, y], true);
  }

  /** The person is doing something: off it goes, and it leaves no prints. */
  function leave(): void {
    if (gone) return;
    interrupted = true;
    if (calm) return vanish();
    if ((state !== 'go' && state !== 'up') || printing || tx !== outside) retreat();
    tag.style.display = 'none';
    vp.style.cursor = '';
  }

  /** Its own time is up. */
  function stroll(): void {
    tag.style.display = 'none';
    if (calm) return vanish();
    const card = keep[0];
    if (useCat.getState().prints && card) {
      // off across the lower part of the card to the other side, printing as it goes
      printing = true;
      setOff([seat.from === 1 ? -190 * size : W + 190 * size, Math.min(H - 10, Math.max(0, card.y1 - (card.y1 - card.y0) * 0.1))], false);
    } else setOff([outside, y], false);
  }

  /** The pixel of the cat itself (not its shadow) at a point of the window. */
  const onCat = (cx: number, cy: number): boolean => {
    if (state === 'go' || state === 'up' || !bareAt(vp, cx, cy) || keep.some((k) => inside(k, cx - r.left, cy - r.top))) return false;
    const px = Math.floor((cx - r.left) * dpr), py = Math.floor((cy - r.top) * dpr);
    if (px < 0 || py < 0 || px >= cv.width || py >= cv.height) return false;
    return g.getImageData(px, py, 1, 1).data[3] > 200;
  };

  const eat = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
  };
  const down = (ev: Event): void => {
    const e = ev as PointerEvent;
    swallow = false;
    if (tag.contains(e.target as Node)) return;
    const tool = useStore.getState().ui.tool;
    const plain = !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
    // with a drawing tool in hand a press on the desk may be the start of a stroke: that is never taken
    if (plain && (e.button === 0 || e.button === 2) && (tool === 'select' || tool === 'pan') && onCat(e.clientX, e.clientY)) {
      swallow = true;
      eat(e);
      if (e.button === 2) {
        // (opened, it grows downwards only: no wider than the room that was found for it)
        if (more.style.display === 'none') tag.style.width = getComputedStyle(tag).width;
        more.style.display = 'block';
        until = t + STAY_S;
      } else {
        purr = 2.5;
        until = Math.max(until, t + 20);
        if (state === 'sleep') (state = 'sit'), (since = t);
      }
      return;
    }
    leave();
  };
  // the rest of a press that was the cat's own goes no further either
  const after = (e: Event): void => {
    if (swallow) eat(e);
  };
  const move = (ev: Event): void => {
    const e = ev as PointerEvent;
    pointer = [e.clientX - r.left, e.clientY - r.top];
    if (e.buttons) return;
    vp.style.cursor = onCat(e.clientX, e.clientY) ? 'pointer' : '';
  };
  const listeners: [string, (e: Event) => void][] = [
    ['pointerdown', down],
    ['pointerup', after],
    ['mousedown', after],
    ['mouseup', after],
    ['click', after],
    ['dblclick', after],
    ['auxclick', after],
    ['contextmenu', after],
    ['pointermove', move],
    ['keydown', leave],
    ['wheel', leave],
    ['dragenter', leave],
    ['beforeprint', vanish],
    ['resize', vanish],
  ];
  listeners.forEach(([type, f]) => window.addEventListener(type, f, true));

  function step(speed: number): boolean {
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
    if (d > 0) dir = [Math.abs(dx) / d, dy / d];
    u += Math.min(d, speed) / size / walker.stride;
    if (d <= speed) {
      x = tx;
      y = ty;
      return true;
    }
    x += (dx / d) * speed;
    y += (dy / d) * speed;
    if (Math.abs(dx) > 4) face = dx > 0 ? 1 : -1;
    walked += speed;
    if (printing && walked > 46 * size) {
      walked = 0;
      const side = steps.length % 2 ? 9 : -9;
      const px = x + (-dy / d) * side, py = y - 6 + (dx / d) * side;
      const { zoom, panX, panY } = engine.getView();
      steps.push([(px - panX) / zoom, (py - panY) / zoom, Math.atan2(dy, dx) + Math.PI / 2]);
    }
    return false;
  }

  /** The prints as they are put down, drawn simply: the glitter itself comes with the layer, once the cat is gone. */
  function pawPrints(): void {
    const { zoom, panX, panY } = engine.getView();
    const glint = rand(7);
    for (const [cx, cy, a] of steps) {
      g.save();
      g.translate(cx * zoom + panX, cy * zoom + panY);
      g.rotate(a);
      g.scale(size * 1.2, size * 1.2);
      g.fillStyle = COL.gold;
      g.beginPath();
      g.ellipse(0, 8, 13, 10, 0, 0, Math.PI * 2);
      for (const [ox, oy] of TOES) {
        g.moveTo(ox + 5.5, oy);
        g.ellipse(ox, oy, 5.5, 7, 0, 0, Math.PI * 2);
      }
      g.fill();
      g.fillStyle = 'rgba(255,248,214,0.9)';
      for (let i = 0; i < 5; i++) g.fillRect(glint() * 11, 7 + glint() * 8, 2, 2);
      g.restore();
    }
  }

  function frame(): void {
    if (gone) return;
    // something came up, or the desk view moved away from under it
    if (blocked() || !vp.isConnected) return vanish();
    const now = vp.getBoundingClientRect();
    if (Math.abs(now.left - r.left) + Math.abs(now.top - r.top) + Math.abs(now.width - W) + Math.abs(now.height - H) > 1) return vanish();
    const p = useStore.getState().project;
    keep = keepOut();
    if (sign(keep) !== sig || p.id !== project.id) {
      sig = sign(keep);
      project = p;
      leave();
      if (gone) return;
    }

    const dt = 1 / FPS;
    t += dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
    const pose = restPose({ t: calm ? 1 : t, look: [clamp((pointer[0] - x) / 220), clamp((pointer[1] - y + 120) / 220)] });

    if (ball && !ball.patted) {
      const d = ball.to - ball.x;
      const v = Math.sign(d) * Math.min(Math.abs(d), 380 * size * dt);
      ball.x += v;
      ball.roll += v / (30 * size);
    }
    let narrow = 1;
    const show = (beat: Beat): void => {
      const { flip, narrow: thin, ...over } = beat;
      if (flip) face = -face as 1 | -1;
      narrow = thin ?? 1;
      Object.assign(pose, over);
    };
    const sitDown = (): void => {
      // the sitting drawing has its own origin: the front paws stay where they are
      if (beats[0]?.name === 'sit' && x !== seat.x) x = seat.x;
      const beat = beats.shift();
      if (!beat) return void ((state = 'sit'), (since = t), (x = seat.x));
      sat.push(beat);
      show(beat);
    };
    // (the sitting drawing's frames are drawn from the seat, the walking ones from where it stands)
    if (state === 'come') {
      const near = ball && !ball.patted && Math.abs(ball.x - x) < 130 * size;
      // (it waits a moment for the ball to go by, and stops to pat it)
      if (near && t > 0.5) {
        ball.patted = true;
        swat = 6;
      }
      pose.name = 'walk';
      if (swat > 0) {
        // (it freezes mid-step to do it, as cats do)
        pose.swat = --swat > 2 ? -0.8 : 1;
      } else if (t > 0.5) {
        settle = Math.max(0, settle - 0.34);
        if (step(AMBLE * size * dt)) {
          state = 'down';
          beats = [...SIT_DOWN];
          face = inward;
        }
      }
      pose.u = u;
      pose.dir = dir;
      pose.settle = settle;
    } else if (state === 'down') {
      pose.u = u;
      sitDown();
      if (pose.name === 'sit') x = seat.x;
    } else if (state === 'up') {
      pose.u = u;
      const beat = beats.shift();
      if (beat) {
        if (beat.name === 'walk' && x === seat.x && sat.length === 0 && beat.down !== undefined) x = seat.x - face * walker.sitOff * size;
        show(beat);
      }
      if (!beats.length) (state = 'go'), (settle = 1);
    } else if (state === 'go') {
      pose.name = 'walk';
      settle = Math.max(0, settle - 0.34);
      const done = step((interrupted ? SCURRY : AMBLE * (printing ? 1.4 : 1.2)) * size * dt);
      pose.u = u;
      pose.dir = dir;
      pose.settle = settle;
      if (done) return vanish();
    } else if (state === 'sit') {
      pose.name = 'sit';
      const near = Math.hypot(pointer[0] - x, pointer[1] - (y - 90 * size));
      pose.tilt = near < 160 ? 0.16 * Math.sign(pointer[0] - x) : 0;
      pose.eyesShut = !calm && t % 4.3 < 0.17;
      if (!calm && t - since > DOZE_S && purr <= 0) (state = 'sleep'), (since = t);
    } else {
      pose.name = 'sleep';
      pose.eyesShut = true;
    }
    if (purr > 0) {
      purr -= dt;
      pose.purr = calm ? 0 : Math.min(1, purr * 2);
      pose.eyesShut = true;
    }

    if (printing) pawPrints();
    if (ball) {
      if (ball.patted) {
        const d = rest - ball.x;
        ball.x += d * 0.14;
        ball.roll += (d * 0.14) / (30 * size);
      }
      // (it goes when the cat goes)
      if (state !== 'go') drawBall(g, ball.x, seat.y - 22 * size, 30 * size, ball.roll);
    }
    // stop motion: laid down again by hand every frame, less surely by less sure hands
    const j = () => (calm || (state !== 'come' && state !== 'go') ? 0 : (Math.random() - 0.5) * (1 + 3 * clumsy));
    const items = catItems(body, pose, { x, y, face, size, up: 0, narrow });
    if (import.meta.env.DEV) cv.dataset.paws = JSON.stringify([state, ...items.filter((it) => it.id.startsWith('paw')).map((it) => [it.x, it.y, it.stance ?? ''])]);
    drawItems(g, sprites, items.map((it) => (it.still ? it : { ...it, x: it.x + j(), y: it.y + j() })));
    if (purr > 0) drawItems(g, sprites, [{ id: 'heart', x: x + 70 * size, y: y - (205 + (2.5 - purr) * 22) * size, r: calm ? 0 : Math.sin(t * 6) * 0.2, sx: size, sy: size, z: 5 }]);
    if (state === 'sleep')
      drawItems(g, sprites, [0, 1].map((i) => ({ id: 'zed', x: x + (100 + i * 28) * size * face, y: y - (150 + i * 40 + ((t * 12) % 20)) * size, r: 0.1, sx: size * (0.7 + i * 0.3), sy: size * (0.7 + i * 0.3), z: 5 })));
    // where the card and the pieces lie, the cat is underneath
    if (!printing) {
      for (const k of keep) g.clearRect(k.x0 + 6, k.y0 + 6, k.x1 - k.x0 - 14, k.y1 - k.y0 - 16);
      for (const k of controls(vp)) g.clearRect(k.x0 + 4, k.y0 + 4, k.x1 - k.x0 - 8, k.y1 - k.y0 - 8);
    }

    if (state === 'sit' || state === 'sleep') {
      if (tag.style.display === 'none' || more.style.display !== 'none') placeTag();
      if (t > until) stroll();
    }
    if (!gone) timer = window.setTimeout(frame, 1000 / FPS);
  }

  frame();
  return { leave, vanish };
}
