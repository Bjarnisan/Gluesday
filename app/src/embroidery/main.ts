/**
 * Sewing on the card, an experiment: its own page (embroidery.html), nothing in the app leads here.
 * Draw a line, pick a shape or write a word, choose the stitch and the hand, and watch the needle.
 */
import { CARD, CREAM, demo, GOLD, GREEN, BLUE, pinPicture, RED, shapeElements } from './designs';
import { DURATION, encodeFilm, filmFrames } from './film';
import { StitchRenderer, type FrameState, type View } from './gl';
import { sew, wordPaths, type Element, type P, type Plan, type Rgb, type StitchKind } from './plan';
import { done, pricking, sewing } from './sewing';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const show = $<HTMLCanvasElement>('show');
const gl = document.createElement('canvas');
const r = new StitchRenderer(gl);
const ctx = show.getContext('2d')!;

function size(w: number, h: number): void {
  show.width = w;
  show.height = h;
  gl.width = w * 2;
  gl.height = h * 2;
  ctx.imageSmoothingQuality = 'high';
}

const whole = (): View => ({ cx: CARD.w / 2, cy: CARD.h / 2, mm: 110 });

function paint(plan: Plan, f: FrameState): void {
  r.draw(plan, f);
  ctx.drawImage(gl, 0, 0, show.width, show.height);
}

/* ---------------------------------------------------------------- the little studio */

let elements: Element[] | null = null;
let plan: Plan = demo(0.5);
let side: 'front' | 'back' = 'front';
let candle = false;
let drawn: P[] = [];
let playing = 0;

const still = () => paint(plan, { ...done(plan, whole(), side), candle: candle ? 1 : 0, flame: [CARD.w / 2, CARD.h * 0.55] });

function rebuild(): void {
  const skill = +$<HTMLInputElement>('skill').value / 100;
  plan = elements ? sew(CARD.w, CARD.h, elements, { skill, seed: 7 }) : demo(skill);
  playing = 0;
  still();
}

const colour = (): Rgb => ({ red: RED, gold: GOLD, green: GREEN, blue: BLUE, cream: CREAM })[$<HTMLSelectElement>('colour').value] ?? RED;
const stitch = () => $<HTMLSelectElement>('stitch').value as StitchKind;

function pick(): void {
  const what = $<HTMLSelectElement>('what').value;
  const word = $<HTMLInputElement>('word').value;
  if (what === 'demo') elements = null;
  else if (what === 'word') elements = [{ kind: stitch() === 'running' ? 'running' : 'back', paths: wordPaths(word, CARD.w / 2, CARD.h * 0.62, Math.min(24, 100 / Math.max(3, word.length))), color: colour(), len: 3.2 }];
  else if (what === 'line') elements = drawn.length > 1 ? [{ kind: stitch() === 'running' ? 'running' : 'back', paths: [drawn], color: colour() }] : [];
  else elements = shapeElements(what, colour(), stitch());
  rebuild();
}

/** The sewing, live: holes first, then stitch after stitch. */
function play(): void {
  const me = ++playing || (playing = 1);
  const t0 = performance.now();
  side = 'front';
  const prick = 0.035, each = 0.32;
  const step = (now: number) => {
    if (playing !== me) return;
    const t = (now - t0) / 1000;
    const np = plan.holes.length * prick;
    if (t < np) paint(plan, { view: whole(), side, ...pricking(plan, Math.floor(t / prick), (t % prick) / prick) });
    else {
      const x = (t - np) / each;
      if (x >= plan.stitches.length) return still();
      paint(plan, { view: whole(), side, holes: plan.holes.length, ...sewing(plan, Math.floor(x), x % 1) });
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function studio(): void {
  size(1100, 760);
  for (const id of ['what', 'stitch', 'colour', 'word']) $(id).addEventListener('change', pick);
  $('skill').addEventListener('input', rebuild);
  $('sew').addEventListener('click', play);
  $('turn').addEventListener('click', () => {
    side = side === 'front' ? 'back' : 'front';
    playing++;
    still();
  });
  $('candle').addEventListener('click', () => {
    candle = !candle;
    playing++;
    still();
  });
  $('pins').addEventListener('click', () => {
    plan = pinPicture(+$<HTMLInputElement>('skill').value / 100);
    candle = true;
    side = 'front';
    playing++;
    still();
  });
  const at = (e: PointerEvent): P => {
    const b = show.getBoundingClientRect(), v = whole();
    const k = v.mm / b.width;
    return [v.cx + (e.clientX - b.left - b.width / 2) * k, v.cy + (e.clientY - b.top - b.height / 2) * k];
  };
  let down = false;
  show.addEventListener('pointerdown', (e) => {
    down = true;
    drawn = [at(e)];
    show.setPointerCapture(e.pointerId);
  });
  show.addEventListener('pointermove', (e) => {
    if (!down) return;
    const p = at(e), q = drawn[drawn.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.2) {
      drawn.push(p);
      ctx.fillStyle = '#555';
      const b = show.getBoundingClientRect();
      ctx.fillRect(((e.clientX - b.left) / b.width) * show.width - 1, ((e.clientY - b.top) / b.height) * show.height - 1, 3, 3);
    }
  });
  show.addEventListener('pointerup', () => {
    down = false;
    if (drawn.length < 3) return;
    $<HTMLSelectElement>('what').value = 'line';
    pick();
  });
  still();
}

/* ---------------------------------------------------------------- for the pictures and the film (scripts/embroidery-shots.mjs) */

const api = {
  /** name: front | back | closeup | pins | candle; returns a PNG data URL. */
  still(name: string, o: { skill?: number; w?: number; h?: number; view?: View; u?: number; i?: number } = {}): string {
    $('bar').style.display = 'none';
    size(o.w ?? 1600, o.h ?? 1150);
    const skill = o.skill ?? 0.5;
    if (name === 'pins' || name === 'pinsday') {
      const p = pinPicture(1);
      paint(p, { ...done(p, o.view ?? whole()), candle: name === 'pins' ? 1 : 0, flame: [CARD.w * 0.5, CARD.h * 0.56] });
    } else {
      const p = demo(skill);
      const f = done(p, o.view ?? whole(), name === 'back' ? 'back' : 'front');
      if (name === 'candle') Object.assign(f, { candle: 1, flame: [CARD.w * 0.5, CARD.h * 0.6] });
      if (name === 'needle') Object.assign(f, sewing(p, o.i ?? 3, o.u ?? 0.5));
      paint(p, f);
    }
    return show.toDataURL('image/png');
  },
  frameAt(t: number): string {
    size(1280, 720);
    filmFrames(r, demo(0.45, 11), show)(t);
    return show.toDataURL('image/png');
  },
  async film(): Promise<string> {
    $('bar').style.display = 'none';
    size(1280, 720);
    const t0 = performance.now();
    const bytes = await encodeFilm(show, filmFrames(r, demo(0.45, 11), show));
    console.log(`film ${DURATION}s in ${Math.round(performance.now() - t0)} ms`);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  },
  /** Milliseconds to draw one finished frame at 1100 x 760 (twice that inside), waiting for the GPU. */
  speed(): number {
    size(1100, 760);
    const p = demo(0.5);
    const px = new Uint8Array(4);
    r.draw(p, done(p, whole()));
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) r.draw(p, done(p, whole()));
    r.gl.readPixels(0, 0, 1, 1, r.gl.RGBA, r.gl.UNSIGNED_BYTE, px);
    return (performance.now() - t0) / 20;
  },
};
(window as unknown as { emb: typeof api }).emb = api;
studio();
