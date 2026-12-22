/**
 * The paper wave when skill changes (UI-34, UI-35, UI-36, UI-39, SKL-67). `planWave` is pure: who moves when. `playWave`
 * plays a plan with the browser's own animations and puts nothing in the page.
 *
 * Only the PAPER moves: the face drawn behind a label (`::before`, `.pk-sheet-paper`, `.pk-tape-face`), through the
 * `translate` and `rotate` properties, which add to whatever the kit already does with `transform`. Boxes, labels and hit
 * areas stay where they are. The app root wears the new look from the start; every piece holds on to the OLD amounts until the
 * wave reaches it, so stopping a wave at any moment simply leaves the new look: there is no state to clean up.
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
  /** When the pointer changes, once (SKL-67). */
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
  /** Puts the new look on the app root. Called once, after everything has been measured (so the page is laid out only once). */
  wear: () => void;
  /** Called once, half way: the pointer changes (SKL-67). Not called when the wave is stopped before that. */
  onMidpoint: () => void;
  onEnd: () => void;
}

/** Plays one wave. Returns the way to stop it at once, at its end look. */
export function playWave(o: WaveOptions): () => void {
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
  const order = found.map((_, i) => i).sort((a, b) => plan.pieces[a].delay - plan.pieces[b].delay).slice(0, MAX_PIECES);
  const change = craftShapeChange(o.from, o.to) as Keyframe[];
  o.wear();
  const running: Animation[] = [];
  // Two short steps instead of one long one. First every piece holds its old amounts, then (next frame) the paper starts to
  // move: starting both kinds in turn makes the browser work out the styles again for every single piece.
  // (both ways filled and all dropped together at the end, so a piece inside another never sees the outer one's old look)
  const cut = plan.direction === 'down' ? 'steps(3, end)' : 'cubic-bezier(0.2, 0.8, 0.3, 1)';
  for (const i of order) running.push(found[i].el.animate(change, { ...plan.pieces[i], fill: 'both', easing: cut }));
  const move = requestAnimationFrame(() => {
    for (const i of order) {
      const { face, box } = found[i];
      if (face.el) running.push(face.el.animate(pieceFrames(box.kind, plan.direction, Math.max(box.w, box.h), i % 2 ? 1 : -1), { ...plan.pieces[i], pseudoElement: face.pseudo, easing: 'ease-out' }));
    }
  });
  let over = false;
  const stop = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(move);
    clearTimeout(mid);
    clearTimeout(end);
    for (const a of running) a.cancel();
  };
  const mid = setTimeout(o.onMidpoint, plan.midpoint);
  const end = setTimeout(() => {
    stop();
    o.onEnd();
  }, plan.duration + 40);
  return stop;
}
