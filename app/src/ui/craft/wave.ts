/**
 * The paper wave when skill changes (UI-34, UI-35, UI-36, UI-39, SKL-67). `planWave` is pure: who moves when. `playWave`
 * plays a plan with the browser's own animations and puts nothing in the page.
 *
 * Only the PAPER moves: the face drawn behind a label (`::before`, `.pk-sheet-paper`, `.pk-tape-face`), through the
 * `translate` and `rotate` properties, which add to whatever the kit already does with `transform`. Boxes, labels and hit
 * areas stay where they are.
 *
 * It is spread out. A few pieces begin in each picture: they lift, and take the new amounts on themselves, which the kit's own transition
 * turns them to. Half way, in a task of its own, the app root takes the new look and the pointers with it, while the pieces that the wave has not
 * reached hold on to the old amounts; from then on a piece that begins only lets go of them. (Until 31 Dec the root changed at the start and
 * the pointers half way, and the amounts themselves were animated: the browser worked out the style of the whole page twice and of every piece
 * again for every picture, and with the card's own drawing the page stood still for up to 135 ms after a slider was let go.)
 */
import { FIXED_GEOMETRY_SELECTOR, craftShapeChange } from './craft';

export interface Point {
  x: number;
  y: number;
}
export type PieceKind = 'chip' | 'sheet' | 'tape';
export interface PieceBox extends Point {
  w: number;
  h: number;
  kind: PieceKind;
}
export interface PiecePlan {
  delay: number;
  duration: number;
}
export interface WavePlan {
  duration: number;
  /** When the root takes the new look, and the pointer changes, once (SKL-67). */
  midpoint: number;
  /** 'up': better made (a knife: one clean pass). 'down': worse (scissors: a few snips). */
  direction: 'up' | 'down';
  pieces: PiecePlan[];
}

/** 220 to 700 ms: a bigger change takes a little longer (UI-36). */
export const waveDuration = (change: number): number => Math.round(Math.min(700, Math.max(220, 220 + 520 * Math.abs(change))));
/** The longest any one piece moves: no "in" animation in the app is longer than 260 ms (UI-32). */
export const PIECE_MAX_MS = 260;

/** Spreads the wave out from where the change was made: the nearest piece starts at once, the farthest ends with the wave. */
export function planWave(o: { from: number; to: number; origin: Point; pieces: readonly PieceBox[] }): WavePlan {
  const duration = waveDuration(o.to - o.from);
  const each = Math.min(PIECE_MAX_MS, Math.round(duration * 0.6));
  // (to the nearest point of the piece, so a big sheet starts when the wave touches it)
  const far = o.pieces.map((p) => Math.hypot(Math.max(p.x - o.origin.x, 0, o.origin.x - p.x - p.w), Math.max(p.y - o.origin.y, 0, o.origin.y - p.y - p.h)));
  const max = Math.max(1, ...far);
  return {
    duration,
    midpoint: Math.round(duration / 2),
    direction: o.to >= o.from ? 'up' : 'down',
    pieces: far.map((d) => ({ delay: Math.round((d / max) * (duration - each)), duration: each })),
  };
}

/**
 * One piece's move: it lifts, is cut again, straightens and settles. It starts and ends exactly at rest. `size` keeps the turn of a
 * big sheet small: its far edge moves about as much as a button's.
 */
export function pieceFrames(kind: PieceKind, direction: 'up' | 'down', size: number, side: 1 | -1): Keyframe[] {
  const rest: Keyframe = { translate: '0px 0px', rotate: '0deg' };
  if (kind === 'tape') {
    // peeled off and pressed back on
    return [{ ...rest, opacity: 1 }, { offset: 0.4, translate: `${side * 2}px -5px`, rotate: `${side * -7}deg`, opacity: 0.35 }, { offset: 0.8, translate: '0px 0.5px', rotate: '0deg', opacity: 1 }, { ...rest, opacity: 1 }];
  }
  const px = kind === 'sheet' ? 1.6 : 1.4;
  const deg = Math.min(1.8, Math.round(((px * 2 * 180) / Math.PI / Math.max(40, size)) * 100) / 100) * side;
  if (direction === 'up') {
    // the knife goes round once, then the piece is squared up and pressed flat
    return [rest, { offset: 0.35, translate: `0px ${-px}px`, rotate: `${deg}deg` }, { offset: 0.75, translate: `0px ${-px * 0.6}px`, rotate: '0deg' }, rest];
  }
  // scissors: snip, snip, snip, each a small jerk the other way
  return [
    rest,
    { offset: 0.2, translate: `0px ${-px}px`, rotate: `${deg}deg` },
    { offset: 0.45, translate: `${side * 0.6}px ${-px * 0.7}px`, rotate: `${-deg}deg` },
    { offset: 0.7, translate: `${side * -0.6}px ${-px * 0.9}px`, rotate: `${deg * 0.7}deg` },
    rest,
  ];
}

// ---------------------------------------------------------------------------
// Playing it
// ---------------------------------------------------------------------------

/**
 * What takes part. A new kit piece whose paper is its `::before` joins by carrying `data-craft-piece`; other pieces simply have the
 * new look from the start.
 */
const PIECES: readonly { kind: PieceKind; select: string; face: (el: HTMLElement) => { el: Element | null; pseudo?: string } }[] = [
  { kind: 'chip', select: '.pk-btn, .pk-iconbtn, .pk-chip, .pk-tab, .pk-panel-title, .pk-psel-btn, .pk-cutout-strip, .pk-projname-tag, .pk-dialog-close, [data-craft-piece]', face: (el) => ({ el, pseudo: '::before' }) },
  { kind: 'sheet', select: '.pk-sheet', face: (el) => ({ el: el.querySelector(':scope > .pk-sheet-paper') }) },
  { kind: 'tape', select: '.pk-tape', face: (el) => ({ el: el.querySelector(':scope > .pk-tape-face') }) },
];
/** More pieces than this on screen at once: the farthest just change. */
const MAX_PIECES = 240;

export interface WaveOptions {
  from: number;
  to: number;
  origin: Point;
  /** Puts the new look and the pointers (SKL-67) on the app root. Called once: half way, or when the wave is stopped before that (unless another follows). */
  wear: () => void;
  onEnd: () => void;
}

/** So many pieces begin in one picture, at most. */
export const BEGIN_AT_ONCE = 12;
/** A piece that begins later than this after its time leaves out what it missed. */
const LATE_MS = 60;
/** The name of a piece's movement (tests/ui/craft.mjs counts them). */
export const WAVE_ID = 'craft-wave';

/** Plays one wave. Returns the way to stop it at once, at its end look; `another`: a new one follows, and the root stays as it is. */
export function playWave(o: WaveOptions): (another?: boolean) => void {
  const focus = document.activeElement;
  const found: { el: HTMLElement; box: PieceBox; face: { el: Element | null; pseudo?: string } }[] = [];
  for (const p of PIECES)
    for (const el of document.querySelectorAll<HTMLElement>(p.select)) {
      // the control in use never moves (UI-37), precise parts never do (SKL-58), closing ones are on their way out
      if (el === focus || el.closest(`${FIXED_GEOMETRY_SELECTOR}, [data-state='closing']`)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.bottom < 0 || r.right < 0 || r.top > window.innerHeight || r.left > window.innerWidth) continue;
      found.push({ el, face: p.face(el), box: { x: r.left, y: r.top, w: r.width, h: r.height, kind: p.kind } });
    }
  const plan = planWave({ from: o.from, to: o.to, origin: o.origin, pieces: found.map((f) => f.box) });
  const waiting = found.map((_, i) => i).sort((a, b) => plan.pieces[a].delay - plan.pieces[b].delay).slice(0, MAX_PIECES);
  /** Pieces that have the new amounts on themselves although the root has them by now. */
  const early: number[] = [];
  const [before, after] = craftShapeChange(o.from, o.to).map((c) => Object.entries(c));
  const hold = (i: number, look: [string, string][]): void => { for (const [k, v] of look) found[i].el.style.setProperty(k, v); };
  const letGo = (i: number): void => { for (const [k] of before) found[i].el.style.removeProperty(k); };
  const running: Animation[] = [];
  const t0 = performance.now();
  let over = false, worn = false, last = plan.duration;
  let next = 0, timer: ReturnType<typeof setTimeout> | undefined;
  const wear = () => {
    worn = true;
    // (each piece holds its own, so one inside another changes at its own time)
    for (const i of waiting) hold(i, before);
    o.wear();
    void getComputedStyle(document.body).color; // (the style of the whole page: worked out now, not in the next picture beside the card's own drawing)
  };
  // (by the clock, not by the pictures: the root is right in time also where they are rare)
  const half = setTimeout(wear, plan.midpoint);
  const stop = (another = false) => {
    if (over) return;
    over = true;
    cancelAnimationFrame(next);
    clearTimeout(timer);
    clearTimeout(hidden);
    clearTimeout(half);
    for (const a of running) a.cancel();
    if (!worn && !another) (worn = true), o.wear();
    [...early, ...waiting].forEach(letGo);
  };
  const end = () => {
    stop();
    o.onEnd();
  };
  const step = () => {
    const t = performance.now() - t0;
    const now: number[] = [];
    // (where pictures are rare the wave still ends in time: all that is left begins in one, and what is late begins part of the way)
    while ((now.length < BEGIN_AT_ONCE || t > plan.duration - PIECE_MAX_MS / 2) && waiting.length && plan.pieces[waiting[0]].delay <= t) now.push(waiting.shift()!);
    // (first all movements, then all changes: a movement asks for the page's style as it is, and would have each change worked out alone)
    for (const i of now) {
      const { face, box } = found[i], { delay, duration } = plan.pieces[i], late = t - delay > LATE_MS ? t - delay : 0;
      last = Math.max(last, t + duration - late);
      if (!face.el || late >= duration) continue;
      const a = face.el.animate(pieceFrames(box.kind, plan.direction, Math.max(box.w, box.h), i % 2 ? 1 : -1), { id: WAVE_ID, duration, pseudoElement: face.pseudo, easing: 'ease-out' });
      if (late) a.currentTime = late;
      running.push(a);
    }
    if (worn) [...now, ...early.splice(0, BEGIN_AT_ONCE - now.length)].forEach(letGo);
    else for (const i of now) hold(i, after), early.push(i);
    if (waiting.length || early.length || !worn) next = requestAnimationFrame(step);
    else timer = setTimeout(end, last + 40 - (performance.now() - t0));
  };
  next = requestAnimationFrame(step);
  // (a page that is not shown draws no pictures: nothing is left half changed there)
  const hidden = setTimeout(end, plan.duration + 2000);
  return stop;
}
