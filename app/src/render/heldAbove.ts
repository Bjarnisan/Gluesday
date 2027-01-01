/**
 * A held piece in the standard view, the owner's idea (on; ?heldabove=0 in the address draws a drag the earlier way): while a piece is dragged, what
 * lies above it is drawn once and laid over every picture of the drag, instead of being drawn again each time.
 *
 * Everything above draws onto what is below it either over it (ONE, ONE_MINUS_SRC_ALPHA: pieces, tape, glue, glitter) or by multiplying
 * it (DST_COLOR, ZERO: the shadows of pieces; DST_COLOR, SRC_COLOR: some glue). Each of those makes a pixel below b into b * m + c, and so
 * do all of them one after the other: what lies above is two pictures, C (drawn onto 0) and M + C (drawn onto 1), and a picture of the
 * drag is below * M + C. That is before the capture, which runs as ever. Thin see-through paper above sends the drag the exact way. (Paper
 * that lets light through reads what is below it in linear light, render/shaders/piece.ts: laid over, such paper that is not thin is a
 * little off while the hand moves.)
 *
 * What lies above keeps, while the hand moves, what it had from the piece where it was (the owner's rule, 29 Dec): the bumps it makes in
 * paper and tape above, hot glue on or over it, the shadows from above at the heights there were. The view's glare stays as it was too.
 * At rest the exact picture is drawn again (Frame.loose), and all of it is worked out anew.
 *
 * Made when a piece is picked, in strips while the hand rests, on a small card at once while the button is down (Renderer.heldSoon), or beside the first pictures of a drag.
 *
 * The piece itself is affine in what lies under it too: drawn onto 0 and onto 1 (with its shadow) it is two small pictures, and with the
 * scene under it kept as a third, a picture of the drag is put together from pictures alone, the piece moved (move(), Renderer.heldMove):
 * nothing in it goes through the layers, so it costs the same on a crowded card as on an empty one. Not where the piece is turned or
 * sized, where the piece itself lets light through, or where anything but the piece changed: then the drag goes as above.
 */
import type { RenderLayer } from './contracts';
import type { GLKit, Program, RenderTarget } from './glkit';
import { sameLayer } from './under';

type Box = [number, number, number, number];

/** The pictures are made in so many strips: a strip draws only the layers that reach into it, so a thin one costs less. */
const STRIPS = 16;

/** The piece that is picked just now (ui/viewport/Viewport.tsx), for the pictures to be made before it is dragged. */
let pickedIds: readonly string[] = [];
const pickListeners = new Set<() => void>();
export function heldPicked(ids: readonly string[]): void {
  if (ids.length === pickedIds.length && ids.every((id, i) => id === pickedIds[i])) return;
  pickedIds = ids;
  for (const fn of pickListeners) fn();
}
export const picked = (): readonly string[] => pickedIds;
export function onHeldPicked(fn: () => void): () => void {
  pickListeners.add(fn);
  return () => void pickListeners.delete(fn);
}
/** The first move of a drag (Viewport, before the piece leaves its place): what is left of its pictures is made at once. */
const pressListeners = new Set<() => void>();
export function heldPressed(ids: readonly string[]): void {
  if (!trialOn()) return;
  pickedIds = ids;
  for (const fn of pressListeners) fn();
}
export function onHeldPressed(fn: () => void): () => void {
  pressListeners.add(fn);
  return () => void pressListeners.delete(fn);
}

/** On in the browser, off with ?heldabove=0 (and where there is no address: tests); a check script may set globalThis.__heldAboveOn to draw a moment both ways (tests/perf/heldabove.mjs). */
export const trialOn = (): boolean =>
  (globalThis as { __heldAboveOn?: boolean }).__heldAboveOn ?? (typeof location !== 'undefined' && new URLSearchParams(location.search).get('heldabove') !== '0');

/** Why a drag goes the exact way (shown for the owner's pictures; tests). */
export type Why = 'laid over' | 'peek' | 'off' | 'at rest' | 'moved apart' | 'nothing above' | 'see-through sheet above' | 'layers came or went' | 'not ready' | 'not picked' | 'fault';

/**
 * Which layers move in this picture: `was` the layers of the picture before, `now` these. One run of them, lo..hi, with something above;
 * null with the reason where not; 'still' where nothing moved since.
 */
export function movingRun(was: readonly RenderLayer[], now: readonly RenderLayer[]): { lo: number; hi: number } | 'still' | Why {
  if (was.length !== now.length) return 'layers came or went';
  let lo = -1, hi = -1;
  for (let i = 0; i < now.length; i++) {
    if (sameDrawn(was[i], now[i])) continue;
    if (now[i].layer.id !== was[i].layer.id) return 'layers came or went';
    if (lo < 0) lo = i;
    else if (hi < i - 1) return 'moved apart';
    hi = i;
  }
  if (lo < 0) return 'still';
  return hi === now.length - 1 ? 'nothing above' : { lo, hi };
}

const VS = `#version 300 es
in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
// u_add 0: the factor M (= (M + C) - C), drawn with DST_COLOR, ZERO; 1: C, drawn with ONE, ONE
const FS = `#version 300 es
precision highp float;
uniform sampler2D u_c, u_mc;
uniform float u_add;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(u_c, p, 0);
  o = u_add > 0.5 ? c : texelFetch(u_mc, p, 0) - c;
}`;
const NAME = 'held-above';
// the scene under the piece, the piece where it is now (made onto 0 and onto 1 in u_piece, frame px, `u_shift` from here), what lies above
const MOVE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_below, u_p0, u_p1, u_c, u_mc;
uniform ivec2 u_shift;
uniform ivec4 u_piece;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), q = p - u_shift;
  vec4 b = texelFetch(u_below, p, 0);
  if (all(greaterThanEqual(q, u_piece.xy)) && all(lessThan(q, u_piece.zw))) {
    vec4 a = texelFetch(u_p0, q - u_piece.xy, 0);
    b = b * (texelFetch(u_p1, q - u_piece.xy, 0) - a) + a;
  }
  vec4 c = texelFetch(u_c, p, 0);
  o = b * (texelFetch(u_mc, p, 0) - c) + c;
}`;
const MOVE = 'held-move';

/** A card as the Engine has it (its layers in its own order). */
export interface Raw {
  layers: readonly RenderLayer['layer'][];
}

/** The card but for its layers, as a picture of the drag compares it (by reference: while a hand drags, nothing else is made anew). */
export interface Around {
  project: object;
  style?: unknown;
  backgroundImage?: unknown;
  candle?: unknown;
  underImage?: unknown;
  workSurface?: unknown;
}

/** What the pictures were made for: when any of it is not the same, they are made again. */
interface Key {
  frame: object;
  /** The region and everything beside the layers (Renderer.sceneKey). */
  base: unknown[];
  above: readonly RenderLayer[];
  /** All layers when they were made: another one than the moving ones that is not the same any more needs a picture of its own (shift()). */
  all: readonly RenderLayer[];
  ids: string;
  /** The moving layers where the pictures were made with them: what lies above has its bumps from there. */
  from: readonly RenderLayer[];
  /** Where they lie, and how many layers there are. */
  lo: number;
  n: number;
  /** The rest of the card when last seen the same (move()). */
  around: Around | null;
}

export class HeldAbove {
  private program: Program | null = null;
  private asked = false;
  private key: Key | null = null;
  private c: RenderTarget | null = null;
  private mc: RenderTarget | null = null;
  /** The scene under the moving piece, and the piece onto 0 and onto 1 in `pieceBox` (frame px), where those are made (move()). */
  private below: RenderTarget | null = null;
  private p0: RenderTarget | null = null;
  private p1: RenderTarget | null = null;
  private pieceBox: Box | null = null;
  private moveProgram: Program | null = null;
  /** Where the piece was put in the last picture of the drag (frame px, from where it was made). */
  private shifted: [number, number] = [0, 0];
  /** Rows made, from the bottom of the frame. */
  private rows = 0;
  private run: { lo: number; hi: number } | null = null;
  /** The pictures were found to be for this drag (made with the moving layers where it began). */
  private forDrag = false;
  /** What this picture does: lay the pictures over above `from`, or make them (`making`). */
  use: { from: number } | null = null;
  making: { from: number; lo: number; box: Box; onto: 0 | 1 } | null = null;
  why: Why = 'off';
  /** Pictures laid over / of them put together from pictures alone (move()) / strips made (tests, the owner's pictures). */
  laid = 0;
  moved = 0;
  strips = 0;
  /** The layers that show what is under them another way (only when counted). */
  blurring: number[] = [];
  /** Why pictures were dropped (tests/perf/heldabove.mjs). */
  missed: string[] = [];
  shiftNot = '';
  /** The layer that sent it the exact way, where one did (-1: none). */
  stopAt = -1;

  // (the pictures are half floats: what lies above multiplies by more than 1 and adds less than 0, so without float targets the trial is off)
  constructor(private kit: GLKit, private on: () => boolean = () => trialOn() && kit.colorBufferFloat) {}

  /**
   * Before a picture of the view is drawn. `draft`: a hand moves something; `was`: the layers the frame shows now. `seeThrough`: a layer
   * reads what lies under it (paper that lets light through).
   */
  begin(frame: object, base: unknown[], was: readonly RenderLayer[] | null, now: readonly RenderLayer[], draft: boolean, seeThrough: (rl: RenderLayer, strict?: boolean) => boolean, around: Around | null = null): void {
    this.use = null;
    // (a check script counts what lets light through on a card: tests/perf/heldabove.mjs --count)
    if ((globalThis as { __countBlurs?: boolean }).__countBlurs) this.blurring = now.flatMap((rl, i) => (seeThrough(rl) ? [i] : []));
    if (!this.on()) return this.rest('off');
    // (a check script draws one picture the exact way and keeps all else: tests/perf/heldabove.mjs)
    if ((globalThis as { __heldAbovePeek?: boolean }).__heldAbovePeek) return void (this.why = 'peek');
    // (asked at rest: while a hand drags, no program is compiled)
    this.ask();
    if (!draft || !was) {
      // (pictures made where the piece no longer lies are not for the next drag)
      const k = this.key, by = k && new Map(now.map((rl) => [rl.layer.id, rl]));
      if (k && by && k.from.some((rl) => { const n = by.get(rl.layer.id); return !n || !samePlace(rl, n); })) this.dropPictures();
      this.why = 'at rest';
      this.run = null;
      this.forDrag = false;
      this.laid = this.moved = 0;
      this.shifted = [0, 0];
      return;
    }
    const r = movingRun(was, now);
    if (r !== 'still') {
      if (typeof r === 'string') return void ((this.why = r), (this.run = null));
      this.run = r;
    }
    const run = this.run;
    if (!run) return void (this.why = 'at rest');
    // (the first pictures of a drag may come another way, Renderer.pieceStandIn: pictures made at rest are for the drag that begins from
    // there, as begin() at rest saw; made in the drag, they are made with the piece where it is then)
    if (!this.fits(frame, base, now, run, seeThrough, this.key?.ids === now.slice(run.lo, run.hi + 1).map((rl) => rl.layer.id).join() ? this.key.from : was.slice(run.lo, run.hi + 1), around)) return;
    this.forDrag = true;
    if (this.c && this.rows >= this.c.height) {
      this.use = { from: run.hi + 1 };
      this.why = 'laid over';
      this.laid++;
    } else this.why = 'not ready';
  }

  /**
   * At rest with `ids` picked: are there pictures still to make for them (nextStrip)? They are dropped when they are not for what is
   * picked and where it lies.
   */
  ahead(frame: object, base: unknown[], now: readonly RenderLayer[], ids: readonly string[], seeThrough: (rl: RenderLayer, strict?: boolean) => boolean, around: Around | null = null): boolean {
    if (!this.on() || !ids.length) return this.dropPictures(), (this.why = 'not picked'), false;
    const at = ids.map((id) => now.findIndex((rl) => rl.layer.id === id)).sort((a, b) => a - b);
    const lo = at[0], hi = at[at.length - 1];
    if (lo < 0 || hi - lo !== at.length - 1) return this.dropPictures(), (this.why = 'moved apart'), false;
    if (hi === now.length - 1) return this.dropPictures(), (this.why = 'nothing above'), false;
    this.run = { lo, hi };
    if (!this.fits(frame, base, now, this.run, seeThrough, now.slice(lo, hi + 1), around)) return false;
    return !this.c || this.rows < this.c.height;
  }

  /** Are the pictures (made or to make) for this? When not, they go and are made anew for it, unless something above lets light through. */
  private fits(frame: object, base: unknown[], now: readonly RenderLayer[], run: { lo: number; hi: number }, seeThrough: (rl: RenderLayer, strict?: boolean) => boolean, from: readonly RenderLayer[], around: Around | null): boolean {
    const above = now.slice(run.hi + 1);
    const b = (globalThis as { __heldSeeThrough?: boolean }).__heldSeeThrough ? -1 : above.findIndex((rl) => seeThrough(rl));
    this.stopAt = b < 0 ? -1 : run.hi + 1 + b;
    if (b >= 0) return this.dropPictures(), (this.why = 'see-through sheet above'), false;
    const ids = now.slice(run.lo, run.hi + 1).map((rl) => rl.layer.id).join();
    const k = this.key;
    const miss = !k ? 'none' : k.frame !== frame ? 'frame' : k.ids !== ids ? 'ids' : k.above.length !== above.length || k.above.some((rl, i) => !sameAbove(rl, above[i])) ? 'above' : !sameBase(k.base, base) ? 'base' : k.from.length !== from.length || k.from.some((rl, i) => !samePlace(rl, from[i])) ? 'from' : '';
    if (miss) {
      if (this.c) {
        // (what of it: the first layer above or element of the base that is not the same)
        const i = miss === 'above' ? k!.above.findIndex((rl, j) => !sameAbove(rl, above[j])) : miss === 'base' ? k!.base.findIndex((v, j) => !sameBase([v], [base[j]])) : -1;
        const what = miss === 'above' && i >= 0 ? `${above[i].layer.kind} ${(['layer', 'built', 'baseHeightMm', 'elevationMm', 'ownEdge'] as const).filter((f) => k!.above[i][f] !== above[i][f]).join('+') || 'matrix'}` : miss === 'base' ? `${JSON.stringify(k!.base[i])?.slice(0, 60)} -> ${JSON.stringify(base[i])?.slice(0, 60)}` : miss === 'from' ? `${[...k!.from[0].layerMatrix].map((v) => +v.toFixed(2))} ${k!.from[0].layer.id} -> ${[...from[0].layerMatrix].map((v) => +v.toFixed(2))} ${from[0].layer.id}` : '';
        this.missed.push(`${miss} ${i} ${what}`);
      }
      this.dropPictures();
      this.key = { frame, base, above, all: now, ids, from, lo: run.lo, n: now.length, around };
      // (the piece as pictures of its own, unless it is see-through itself)
      this.pieceWanted = !(globalThis as { __heldNoPiece?: boolean }).__heldNoPiece && !from.some((rl) => seeThrough(rl, true));
    } else if (around) this.key!.around = around;
    return true;
  }

  private pieceWanted = false;

  /**
   * The next strip to make (frame px), with `w` x `h` frame; null when there is none to make now. Call made() after it. `piece`: where the
   * moving piece reaches (frame px, its shadow with it), asked when the pictures are begun. `rows`: how high the strip is.
   */
  nextStrip(w: number, h: number, piece: () => Box | null = () => null, rows = Math.ceil(h / STRIPS)): Box | null {
    if (!this.on() || !this.run || !this.key || this.use) return null;
    if (!this.program || !this.moveProgram) return this.ask(), null;
    if (!this.c) {
      const gl = this.kit.gl, cf = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
      this.c = this.kit.target(w, h, [cf]);
      this.mc = this.kit.target(w, h, [cf]);
      const pb = this.pieceWanted ? piece() : null;
      if (pb && pb[2] > pb[0] && pb[3] > pb[1]) {
        this.pieceBox = pb;
        this.below = this.kit.target(w, h, [cf]);
        this.p0 = this.kit.target(pb[2] - pb[0], pb[3] - pb[1], [cf]);
        this.p1 = this.kit.target(pb[2] - pb[0], pb[3] - pb[1], [cf]);
      }
      this.rows = 0;
    }
    if (this.rows >= h) return null;
    const box: Box = [0, this.rows, w, Math.min(h, this.rows + Math.max(1, Math.round(rows)))];
    this.making = { from: this.run.hi + 1, lo: this.p0 ? this.run.lo : -1, box, onto: 0 };
    return box;
  }

  /**
   * While a strip is made (Renderer.drawScene, `acc` the frame's colour, the strip's window set), before layer `i`: what is drawn so far is
   * kept where it is wanted (the scene under the piece; the piece), and true when the colour is to be cleared now (to making.onto).
   */
  mark(i: number, acc: RenderTarget): boolean {
    const m = this.making!, b = m.box, gl = this.kit.gl;
    if (i === m.lo) {
      if (m.onto === 0) copy(gl, acc, this.below!, b, b);
      return true;
    }
    if (i !== m.from) return false;
    const pb = this.pieceBox, q: Box | null = pb && [Math.max(b[0], pb[0]), Math.max(b[1], pb[1]), Math.min(b[2], pb[2]), Math.min(b[3], pb[3])];
    if (q && q[2] > q[0] && q[3] > q[1]) copy(gl, acc, m.onto ? this.p1! : this.p0!, q, [q[0] - pb![0], q[1] - pb![1], q[2] - pb![0], q[3] - pb![1]]);
    return true;
  }

  /**
   * Where the moving piece is now against where its pictures were made (whole frame px, `kx` and `ky` frame px per card px), when a picture
   * of the drag may be put together from them (move()): the same card, the same layers but for where the piece lies, moved and not turned.
   * `quick`: the layers come from inputFor(), which saw that no other one changed; then only the moving ones are looked at, and the card
   * around them. Null: not this way.
   */
  shift(layers: readonly RenderLayer[], around: Around, kx: number, ky: number, inside: (dx: number, dy: number) => boolean = () => true, base?: () => unknown[], quick = false): [number, number] | null {
    const k = this.key, a = k?.around, no = (why: string) => ((this.shiftNot = why), null);
    if ((globalThis as { __heldAbovePeek?: boolean }).__heldAbovePeek) return no('peek');
    if (!k || !a || !this.p0 || !this.ready() || layers.length !== k.n) return no(`key ${!!k} ${!!a} ${!!this.p0} ${this.ready()} ${layers.length} ${k?.n}`);
    let dx = 0, dy = 0;
    for (let i = 0; i < k.from.length; i++) {
      const was = k.from[i], now = layers[k.lo + i], m = was.layerMatrix, n = now?.layerMatrix;
      if (!now || now.layer.id !== was.layer.id || now.built !== was.built || n[0] !== m[0] || n[1] !== m[1] || n[3] !== m[3] || n[4] !== m[4]) return no(`layer ${i} ${now?.layer.id === was.layer.id} ${now?.built === was.built}`);
      const x = n[6] - m[6], y = n[7] - m[7];
      if (i === 0) (dx = x), (dy = y);
      else if (Math.abs(x - dx) > 1e-6 || Math.abs(y - dy) > 1e-6) return no('apart');
    }
    // (another piece than the picked one was moved or changed, with undo in the middle of a drag, say: the pictures have it as it was. A new
    // build of one that is itself the same, hot glue worked out again, waits until the hand lets go)
    if (!quick) for (let i = 0; i < layers.length; i++) if ((i < k.lo || i >= k.lo + k.from.length) && !samePiece(k.all[i], layers[i])) return no(`another layer ${i}`);
    // (it stays in the part of the card's frame that is drawn: over the edge, where nothing stuck out, it is drawn another way)
    if (!inside(dx, dy)) return no('outside');
    if (around.style !== a.style || around.backgroundImage !== a.backgroundImage || around.candle !== a.candle || around.underImage !== a.underImage || around.workSurface !== a.workSurface) return no('around');
    const p = around.project as Record<string, unknown>, q = a.project as Record<string, unknown>;
    // (the card as it draws, the scene's key without its layers (Renderer.heldBase): a field that draws nothing, the mode of moving or a
    // new name, keeps the pictures)
    if (p !== q && base) {
      if (!sameBase(k.base, base())) return no('card');
    } else if (p !== q) {
      // (a piece lifted off its glue leaves a peel when the drag begins: what lies above keeps what it had while the hand moves)
      const keys = (o: object) => Object.keys(o).filter((key) => key !== 'layers' && key !== 'peels' && key !== 'updatedAt');
      const kp = keys(p);
      if (kp.length !== keys(q).length) return no('keys');
      for (const key of kp) if (p[key] !== q[key]) return no(`project ${key}`);
    }
    return [Math.round(dx * kx), Math.round(dy * ky)];
  }

  /**
   * A picture of the drag into the frame's colour (`acc`, `w` x `h`), the piece `at` (shift()): put together where the piece was in the
   * last one and where it is now. Returns those boxes (frame px), for the capture to run there.
   */
  move(acc: RenderTarget, at: [number, number], w: number, h: number): Box[] {
    const pb = this.pieceBox!, [ox, oy] = this.shifted;
    if (at[0] === ox && at[1] === oy) return [];
    const clip = (b: Box): Box => [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(w, b[2]), Math.min(h, b[3])];
    const was = clip([pb[0] + ox, pb[1] + oy, pb[2] + ox, pb[3] + oy]), now = clip([pb[0] + at[0], pb[1] + at[1], pb[2] + at[0], pb[3] + at[1]]);
    // (one box where the two lie close: the drag moves a little each time)
    const one: Box = [Math.min(was[0], now[0]), Math.min(was[1], now[1]), Math.max(was[2], now[2]), Math.max(was[3], now[3])];
    const area = (b: Box) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
    const boxes = (area(one) <= 1.5 * (area(was) + area(now)) ? [one] : [was, now]).filter((b) => area(b) > 0);
    this.layAt(acc, at, boxes);
    this.shifted = [at[0], at[1]];
    this.why = 'laid over';
    this.laid++;
    this.moved++;
    return boxes;
  }
  /** The scene as it was made, all of it, into the frame's colour (`acc`): the pictures put together with the piece where it lay. */
  whole(acc: RenderTarget, w: number, h: number): void {
    this.layAt(acc, [0, 0], [[0, 0, w, h]]);
  }
  private layAt(acc: RenderTarget, at: [number, number], boxes: Box[]): void {
    const pb = this.pieceBox!, gl = this.kit.gl, p = this.moveProgram!;
    acc.bindDrawBuffers([true, false]);
    gl.disable(gl.BLEND);
    p.use().tex('u_below', this.below!.textures[0]).tex('u_p0', this.p0!.textures[0]).tex('u_p1', this.p1!.textures[0]).tex('u_c', this.c!.textures[0]).tex('u_mc', this.mc!.textures[0]);
    gl.uniform2i(p.loc('u_shift'), at[0], at[1]);
    gl.uniform4i(p.loc('u_piece'), pb[0], pb[1], pb[2], pb[3]);
    gl.enable(gl.SCISSOR_TEST);
    for (const b of boxes) {
      gl.scissor(b[0], b[1], b[2] - b[0], b[3] - b[1]);
      this.kit.drawQuad();
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  private ask(): void {
    if (this.asked) return;
    this.asked = true;
    void this.kit.programAsync(NAME, VS, FS).then((p) => (this.program = p), () => undefined);
    void this.kit.programAsync(MOVE, VS, MOVE_FS).then((p) => (this.moveProgram = p), () => undefined);
  }
  /** Can the frame be put together from the pictures (whole)? Not where the piece has none of its own (see-through, or not found). */
  canLay(): boolean {
    return !!(this.pieceBox && this.below && this.p0 && this.p1 && this.c && this.mc);
  }
  /** Nothing picked, or a strip went wrong while made: the pictures go at once (none half made stays behind, nor `making`). */
  forget(why: Why): void {
    this.drop(why);
  }
  /** The strip was made. */
  made(box: Box): void {
    this.making = null;
    this.rows = box[3];
    this.strips++;
  }
  /** Where the strip just drawn into the frame's colour (onto 0, then onto 1) goes. */
  into(onto: 0 | 1): RenderTarget {
    return onto ? this.mc! : this.c!;
  }

  /** Lays what lies above over the frame's colour (`acc` bound, its colour only, `w` x `h`): below * M + C. */
  lay(w: number, h: number): void {
    const gl = this.kit.gl, p = this.program!;
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    p.use().tex('u_c', this.c!.textures[0]).tex('u_mc', this.mc!.textures[0]);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    p.f('u_add', 0);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE);
    p.f('u_add', 1);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /**
   * (Engine.frame, through Renderer.heldInputFor) The render input of the next picture of the drag without going through the layers:
   * `last`, made from the card `lastRaw`, with the moving layers where `raw` has them now. Only where the pictures are made, and nothing of
   * `raw` but where the moving layers lie changed (by reference; the layers themselves only moved, not turned or sized). The rest of the
   * input, the heights the piece stands on among them, stays as it was: such a picture is put together from the pictures (move()), and the
   * card is made the whole way again at rest. Null: not this way.
   */
  inputFor(raw: Raw, lastRaw: Raw, last: { layers: readonly RenderLayer[] }, inside: (dx: number, dy: number) => boolean = () => true): RenderLayer[] | null {
    const k = this.key;
    if (!k || !this.p0 || !this.ready() || raw.layers.length !== lastRaw.layers.length || last.layers.length !== k.n) return null;
    const p = raw as unknown as Record<string, unknown>, q = lastRaw as unknown as Record<string, unknown>;
    if (p !== q) for (const key in p) if (key !== 'layers' && key !== 'updatedAt' && key !== 'peels' && p[key] !== q[key]) return null;
    // (where the moving layers are in the card's own list: found once for these pictures)
    const ids = k.from.map((rl) => rl.layer.id);
    if (this.rawAt?.key !== k || this.rawAt.at.some((j, i) => raw.layers[j]?.id !== ids[i])) this.rawAt = { key: k, at: ids.map((id) => raw.layers.findIndex((l) => l.id === id)) };
    const at = this.rawAt.at;
    if (at.some((j) => j < 0)) return null;
    // (the card's list is made anew when a layer moves; the others in it are the same, or it is not only the held piece that moved)
    for (let j = 0; j < raw.layers.length; j++) if (raw.layers[j] !== lastRaw.layers[j] && !at.includes(j)) return null;
    const t0 = raw.layers[at[0]].transform;
    if (!inside(t0.x - k.from[0].layerMatrix[6], t0.y - k.from[0].layerMatrix[7])) return null;
    const layers = last.layers.slice();
    for (let i = 0; i < at.length; i++) {
      const l = raw.layers[at[i]], rl = layers[k.lo + i], t = l.transform, u = rl.layer.transform;
      // (anything of the transform but the place: turned, resized, stretched or flipped goes the whole way)
      if (rl.layer.id !== l.id || rl.ownEdge || !sameButPlace(t, u, false)) return null;
      if (rl.layer === l) continue;
      // (moved only: the matrix is the one it had, standing elsewhere; Engine's layerMatrix puts the place last)
      const m = rl.layerMatrix.slice();
      m[6] = t.x;
      m[7] = t.y;
      layers[k.lo + i] = { ...rl, layer: l, layerMatrix: m };
    }
    return layers;
  }
  private rawAt: { key: Key; at: number[] } | null = null;

  /** How far (card px) the first moving layer of `raw` lies from where it lay for these pictures, made or to make; null: not known. */
  movedBy(raw: Raw): [number, number] | null {
    const f = this.key?.from[0], l = f && raw.layers.find((x) => x.id === f.layer.id);
    return f && l ? [l.transform.x - f.layerMatrix[6], l.transform.y - f.layerMatrix[7]] : null;
  }

  /** The moving layers the pictures are for (made at rest: ahead()). */
  runNow(): { lo: number; hi: number } | null {
    return this.run;
  }

  /** The pictures are made (for the frame they were made for). */
  ready(): boolean {
    return this.on() && !!this.c && this.rows >= this.c.height;
  }

  /** Bytes held now. */
  bytes(): number {
    return [this.c, this.mc, this.below, this.p0, this.p1].reduce((n, t) => n + (t ? t.width * t.height * 8 : 0), 0);
  }

  private drop(why: Why): void {
    this.why = why;
    this.dropPictures();
  }
  /** At rest: everything goes, the next drag begins anew. */
  private rest(why: Why): void {
    this.drop(why);
    this.run = null;
    this.forDrag = false;
    this.laid = this.strips = 0;
  }
  private dropPictures(): void {
    for (const t of [this.c, this.mc, this.below, this.p0, this.p1]) t?.dispose();
    this.c = this.mc = this.below = this.p0 = this.p1 = null;
    this.pieceBox = null;
    this.shifted = [0, 0];
    this.rows = 0;
    this.key = null;
    this.making = null;
  }

  dispose(): void {
    this.rest('off');
    this.program = this.moveProgram = null; // (the kit's own)
  }
}

/**
 * The piece in `b` moved by dx, dy reaches no further than what is drawn (`s`), or than it reached where it was picked. All card px. Where
 * it reaches further, the frame may have to grow.
 */
export function noFurther(b: readonly number[], s: readonly number[], dx: number, dy: number): boolean {
  return b[0] + dx >= Math.min(s[0], b[0]) && b[1] + dy >= Math.min(s[1], b[1]) && b[2] + dx <= Math.max(s[2], b[2]) && b[3] + dy <= Math.max(s[3], b[3]);
}

/** Two transforms the same but for x and y (and rotation, when `turn`): every other key, flips and aspect among them, alike. */
export function sameButPlace(t: object, u: object, turn: boolean): boolean {
  const a = t as Record<string, unknown>, b = u as Record<string, unknown>, ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => k === 'x' || k === 'y' || (turn && k === 'rotation') || a[k] === b[k]);
}

/**
 * A layer above is the same for the pictures where only its height changed: it lies on the moving piece, and while the hand moves it
 * keeps what it had from where the piece was (the owner's rule, 29 Dec). At rest it is drawn anew.
 */
function sameAbove(a: RenderLayer, b: RenderLayer): boolean {
  return sameDrawn({ ...a, baseHeightMm: b.baseHeightMm, elevationMm: b.elevationMm }, b);
}

/** What a layer has that draws nothing: what a strip of tape holds (a drag writes it anew), its name, its lock. */
const UNDRAWN = new Set(['holds', 'name', 'locked']);
/** The same layer as far as it draws: as sameLayer (render/under.ts), but a layer object that differs only in what draws nothing counts as the same. */
export function sameDrawn(a: RenderLayer, b: RenderLayer): boolean {
  if (a.layer === b.layer) return sameLayer(a, b);
  return sameFields(a, b) && sameLayer({ ...a, layer: b.layer }, b);
}
function sameFields(a: RenderLayer, b: RenderLayer): boolean {
  const p = a.layer as unknown as Record<string, unknown>, q = b.layer as unknown as Record<string, unknown>, drawn = (o: object) => Object.keys(o).filter((k) => !UNDRAWN.has(k));
  const kp = drawn(p);
  return kp.length === drawn(q).length && kp.every((k) => p[k] === q[k]);
}
/** A layer that no hand holds is the same one, in the same place, as the card has it (not how it was built: that may come late). */
function samePiece(a: RenderLayer | undefined, b: RenderLayer): boolean {
  return !!a && samePlace(a, b) && (a.layer === b.layer || sameFields(a, b));
}

/** The moving piece lies where it lay when the pictures were made (pressed, it may be another layer object: lifted off its glue). */
function samePlace(a: RenderLayer, b: RenderLayer): boolean {
  for (let i = 0; i < 9; i++) if (a.layerMatrix[i] !== b.layerMatrix[i]) return false;
  return a.layer.id === b.layer.id;
}

/** A copy of `a` in one target to `b` in another, whatever window the strip set (render/window.ts lets no other scissor be switched off). */
function copy(gl: WebGL2RenderingContext, from: RenderTarget, to: RenderTarget, a: Box, b: Box): void {
  if (typeof WebGL2RenderingContext !== 'undefined') WebGL2RenderingContext.prototype.disable.call(gl, gl.SCISSOR_TEST);
  else gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo);
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
  gl.blitFramebuffer(a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3], gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
}

function sameBase(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i] || (Array.isArray(v) && Array.isArray(b[i]) && sameBase(v, b[i] as unknown[])));
}
