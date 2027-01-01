/**
 * The card's own burn (project.burn), drawn over the card right after it: browned, charred, curled at the rim, and
 * open where it burnt through, so the table (or the inside page of a folded card) shows.
 *
 * Painting it takes a few tenths of a second. A draw that may do without it for now (`later`) has a piece worker paint it (burn/ask.ts), shows what this
 * page of the card had until then, and says so (`wait`): the renderer draws again when it has come, and a file waits for it.
 */
import type { BurnMap } from '../model/burn';
import { bakeCardBurn, type CardBurn } from '../build/burnPiece';
import { askFire } from '../burn/ask';
import type { CardOutline } from '../cut/cardOutline';
import { rasterizeCoverage } from '../geometry/raster';
import { cardHoles, stampHoles } from '../holes/drawn';
import { openPage } from '../model/pages';
import type { Project } from '../model/types';
import type { GLKit, Mat3, RenderTarget } from './glkit';
import { HoleCardPass } from './holeCard';

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;
uniform vec2 u_size;
uniform float u_beyond;    // canvas px
out vec2 v_uv;
void main() { v_uv = a_unit + (a_unit * 2.0 - 1.0) * u_beyond / u_size; vec3 p = u_view * vec3(v_uv * u_size, 1.0); gl_Position = vec4(p.xy, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_mul, u_addT, u_under, u_table;
uniform int u_pass;          // 0 multiply, 1 add, 2 the holes
uniform float u_image;       // 1: u_under is a picture of the inside page, over the card's rectangle
uniform vec2 u_targetSize;
uniform vec2 u_shadow;       // towards the light, in uv
uniform float u_cast;        // how dark a step of it is (0: what lies under the card has that shadow already)
uniform vec2 u_rim;          // uv: the burn along the card's very rim is the one this far inside it (0: as it is)
float gone(vec2 uv) { return texture(u_mul, u_rim.x > 0.0 ? clamp(uv, u_rim, 1.0 - u_rim) : uv).a; }
layout(location=0) out vec4 o;
void main() {
  vec4 m = texture(u_mul, v_uv), s = texture(u_addT, v_uv);
  // (s.a: how much of this is paper. The table beside a card with a shape is not browned)
  if (u_pass == 0) o = vec4(mix(vec3(1.0), m.rgb, s.a), 1.0);
  else if (u_pass == 1) o = vec4(s.rgb * (1.0 - m.a) * s.a, 0.0);
  else {
    // (what the map itself has gone is gone, in that outermost strip too: else a tooth further in kept a white speck of paper beside it)
    float a = u_rim.x > 0.0 ? max(gone(v_uv), m.a) : m.a;
    if (a < 0.004) discard;
    vec4 under = vec4(texture(u_under, gl_FragCoord.xy / u_targetSize).rgb, 1.0);
    if (u_image > 0.5) under = any(greaterThan(abs(v_uv - 0.5), vec2(0.5))) ? vec4(0.0) : texture(u_under, v_uv);
    // the card above casts its shadow into the hole
    float sh = 0.0;
    for (int i = 1; i <= 4; i++) sh += 1.0 - gone(v_uv + u_shadow * float(i));
    if (u_rim.x > 0.0 && any(greaterThan(abs(v_uv - 0.5), vec2(0.5)))) sh = 0.0;   // (beside the card)
    under.rgb *= 1.0 - u_cast * sh;
    // (beside the inside page, which has the card's shape too, lies the table)
    if (u_image > 0.5) under.rgb += (1.0 - under.a) * texture(u_table, gl_FragCoord.xy / u_targetSize).rgb;
    o = u_pass == 3 ? under * a : vec4(under.rgb * a, a);
  }
}`;

interface Baked {
  map: BurnMap;
  /** The outline that the colours keep to; '' = the whole rectangle. */
  paper: string;
  mul: WebGLTexture;
  add: WebGLTexture;
  of: string;
}

/** A picture that a worker paints, or that has come and was not used yet. */
interface Coming {
  map: BurnMap;
  paper: string;
  size: string;
  stop: AbortController;
  made: CardBurn | null;
  /** It could not be painted: the next draw tries it itself, and says what is wrong. */
  failed?: true;
  wait: Promise<void>;
}
/** So many are kept: the view and a file may each want one of their own. */
const MOST_COMING = 4;

/** Where the picture of another card or page would be wrong even for a moment. */
const pageOf = (p: Project): string => `${p.id}|${p.opening ? openPage(p) : ''}|${p.canvas.widthPx}|${p.canvas.heightPx}`;

/** Name and sources: for who has it made before the first picture of a burnt card (ThreeRenderer.dress). */
export const BURN_CARD = ['render-burn-card', VS, FS] as const;

export class BurnCardPass {
  private baked: Baked | null = null;
  private under: RenderTarget | null = null;
  private image: { bmp: ImageBitmap; tex: WebGLTexture } | null = null;

  /** The holes that were poked (project.pokes): how they are drawn, and the mask with them in it. */
  private holes: HoleCardPass | null = null;
  private holed: { map: BurnMap; tex: WebGLTexture } | null = null;

  private coming: Coming[] = [];
  /** Draws may do without what is not painted yet: the renderer says so before it draws. */
  later = false;
  /** ... and then show what this page had until now. Not in a picture of one of several pages painted in turn: what was there may be another page's. */
  former = true;
  /** What the last draws did without: resolves when it is there. The renderer takes it away when it has seen it. */
  wait: Promise<void> | null = null;

  constructor(private readonly kit: GLKit) {}

  /** The picture of a map, w x h texels, painted here and now, or by a worker: then null until it has come. */
  private paint(map: BurnMap, w: number, h: number, k: number, pxPerMm: number, foil: boolean, shape: CardOutline | null, any: boolean): CardBurn | null {
    const rings = shape ? shape.rings.map((r) => r.map(([x, y]) => [x * k, y * k] as [number, number])) : null, paper = shape?.key ?? '', size = `${w}|${h}|${foil}`;
    const i = this.coming.findIndex((c) => c.map === map && c.size === size && (any || c.paper === paper)), had = this.coming[i];
    if (had?.made) return this.coming.splice(i, 1), had.made;
    if (had?.failed) this.coming.splice(i, 1);
    if (!this.later || had?.failed) return bakeCardBurn(map, w, h, k, pxPerMm * k, foil, rings ? rasterizeCoverage(rings, w, h) : undefined);
    if (had) return (this.wait = had.wait), null;
    const stop = new AbortController(), one: Coming = { map, paper, size, stop, made: null, wait: Promise.resolve() };
    one.wait = askFire<'card'>({ what: 'card', map, w, h, texelsPerPx: k, pxPerMm: pxPerMm * k, foil, shape: rings }, { signal: stop.signal, priority: 2 }).then(
      (made) => void (one.made = made),
      (e: unknown) => {
        if (stop.signal.aborted) return;
        one.failed = true;
        console.error('the burn of the card could not be painted beside the page', e);
      },
    );
    this.coming.push(one);
    while (this.coming.length > MOST_COMING) this.coming.shift()!.stop.abort();
    this.wait = one.wait;
    return null;
  }

  /** `any`: whatever outline it was painted for will do (the holes are the same for all). null: it is being painted, and this page had none before.
   *  `map` null: not even the map is there yet. */
  private bake(map: BurnMap | null, widthPx: number, heightPx: number, pxPerMm: number, foil: boolean, of: string, shape: CardOutline | null, any = false): Baked | null {
    if (!map) return this.former && this.baked?.of === of ? this.baked : null;
    if (this.baked?.map === map && (any || this.baked.paper === (shape?.key ?? ''))) return this.baked;
    const k = Math.min(6 / pxPerMm, 1400 / Math.max(widthPx, heightPx));
    const w = Math.max(2, Math.round(widthPx * k)), h = Math.max(2, Math.round(heightPx * k));
    const made = this.paint(map, w, h, k, pxPerMm, foil, shape, any);
    if (!made) return this.former && this.baked?.of === of ? this.baked : null;
    this.freeBaked();
    const tex = (data: Uint8ClampedArray) => this.kit.texture({ width: w, height: h, data: new Uint8Array(data.buffer), mipmap: true });
    this.baked = { map, paper: shape?.key ?? '', mul: tex(made.mul), add: tex(made.add), of };
    return this.baked;
  }

  /** The card's burn as the flat picture has it: rgb is what it is multiplied by, a is how much is a hole. `shape`: what `draw` is given. null: it is being painted (`later`). */
  mask(map: BurnMap | null, widthPx: number, heightPx: number, pxPerMm: number, foil: boolean, project: Project, shape: CardOutline | null): WebGLTexture | null {
    if (map?.pokes) {
      if (this.holed?.map === map) return this.holed.tex;
      const k = Math.min(6 / pxPerMm, 1400 / Math.max(widthPx, heightPx)), w = Math.max(2, Math.round(widthPx * k)), h = Math.max(2, Math.round(heightPx * k));
      const fire = map.fire ? this.paint(map.fire, w, h, k, pxPerMm, foil, null, true) : null;
      if (map.fire && !fire) return null;
      if (this.holed) this.kit.gl.deleteTexture(this.holed.tex);
      const mul = fire?.mul ?? new Uint8ClampedArray(4 * w * h).fill(255);
      if (!map.fire) for (let i = 3; i < mul.length; i += 4) mul[i] = 0;
      stampHoles(cardHoles(project, map.pokes, map.fire ?? undefined), 0, 0, k, w, h, (at, open) => (mul[4 * at + 3] = Math.max(mul[4 * at + 3], 255 * open)));
      this.holed = { map, tex: this.kit.texture({ width: w, height: h, data: new Uint8Array(mul.buffer), mipmap: true }) };
      return this.holed.tex;
    }
    return this.bake(map, widthPx, heightPx, pxPerMm, foil, pageOf(project), shape, true)?.mul ?? null;
  }

  /** Keeps what lies under the card (the table) before the card is drawn over it. */
  keepUnder(acc: RenderTarget): void {
    const gl = this.kit.gl;
    if (!this.under || this.under.width !== acc.width || this.under.height !== acc.height) {
      this.under?.dispose();
      this.under = this.kit.target(acc.width, acc.height, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, acc.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.under.fbo);
    gl.blitFramebuffer(0, 0, acc.width, acc.height, 0, 0, acc.width, acc.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    acc.bindDrawBuffers([true, false]);
  }

  /** Over the card just drawn. Leaves the blend function at premultiplied over. */
  draw(map: BurnMap | null, o: { view: Mat3; widthPx: number; heightPx: number; pxPerMm: number; foil: boolean; light: readonly number[]; inside: ImageBitmap | null; /** Canvas px the fibres of a torn edge stand out beyond the card: gone with it. */ beyondPx: number; /** Nothing lies under the card: its holes are see-through. */ open?: boolean; /** The table's shadow follows the holes already (burntShape.ts). */ cast?: boolean; /** The outline of a card with a shape: beside it nothing is browned. */ shape?: CardOutline | null; /** Asked for when holes were poked through the card. */ project: Project; /** Its outline, straight, torn or cut. */ edge?: CardOutline | null }): void {
    const gl = this.kit.gl;
    if (map?.pokes) {
      if (map.fire) this.draw(map.filled ? { ...map.fire, filled: true } : map.fire, o);
      if (o.inside) this.picture(o.inside);
      const u = this.under;
      (this.holes ??= new HoleCardPass(this.kit)).draw(map, { project: o.project, view: o.view, pxPerMm: o.pxPerMm, edge: o.edge ?? null, under: u?.textures[0] ?? null, targetSize: [u?.width ?? 1, u?.height ?? 1], inside: o.inside ? this.image!.tex : null, open: !!o.open, closed: !!map.filled });
      return;
    }
    const b = this.bake(map, o.widthPx, o.heightPx, o.pxPerMm, o.foil, pageOf(o.project), o.shape ?? null);
    if (!b) return;
    if (o.inside) this.picture(o.inside);
    const len = Math.hypot(o.light[0], o.light[1]) || 1;
    const p = this.kit.program(...BURN_CARD);
    p.use()
      .tex('u_mul', b.mul)
      .tex('u_addT', b.add)
      // (marks without a hole keep nothing of what is under the card: the hole pass then draws nothing)
      .tex('u_under', o.inside ? this.image!.tex : (this.under?.textures[0] ?? b.mul))
      .tex('u_table', this.under?.textures[0] ?? b.mul)
      .f('u_image', o.inside ? 1 : 0)
      .f('u_cast', o.cast ? 0 : 0.11)
      .mat3('u_view', o.view)
      .f('u_size', o.widthPx, o.heightPx)
      .f('u_targetSize', this.under?.width ?? 1, this.under?.height ?? 1)
      .f('u_shadow', ((o.light[0] / len) * 0.45 * o.pxPerMm) / o.widthPx, ((o.light[1] / len) * 0.45 * o.pxPerMm) / o.heightPx);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
    p.i('u_pass', 0).f('u_beyond', 0);
    this.kit.drawQuad();
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    p.i('u_pass', 1);
    this.kit.drawQuad();
    if (o.open) gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    p.i('u_pass', 2).f('u_beyond', o.beyondPx).f('u_rim', o.beyondPx > 0 ? o.pxPerMm / o.widthPx : 0, o.pxPerMm / o.heightPx);
    this.kit.drawQuad();
    if (o.open && o.inside) {
      // (nothing is around the card: the holes were emptied, now the inside page comes into them, as far as it reaches)
      gl.blendFunc(gl.ONE, gl.ONE);
      p.i('u_pass', 3);
      this.kit.drawQuad();
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private picture(bmp: ImageBitmap): void {
    if (this.image?.bmp === bmp) return;
    if (this.image) this.kit.gl.deleteTexture(this.image.tex);
    this.image = { bmp, tex: this.kit.texture({ width: bmp.width, height: bmp.height, source: bmp, mipmap: true }) };
  }

  private freeBaked(): void {
    if (!this.baked) return;
    this.kit.gl.deleteTexture(this.baked.mul);
    this.kit.gl.deleteTexture(this.baked.add);
    this.baked = null;
  }

  dispose(): void {
    this.freeBaked();
    for (const c of this.coming.splice(0)) c.stop.abort();
    if (this.holed) this.kit.gl.deleteTexture(this.holed.tex);
    this.holed = null;
    this.holes?.dispose();
    this.holes = null;
    this.under?.dispose();
    this.under = null;
    if (this.image) this.kit.gl.deleteTexture(this.image.tex);
    this.image = null;
  }
}
