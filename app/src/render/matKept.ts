/**
 * The mat under the card, kept as a picture (NFR-190). Its program (shaders/desk.ts) works out rubber, print, scars and shadow for every
 * pixel of the window; it used to do so again for every picture, also while only a piece on the card moved. Now:
 *
 *  - the same mat in the same view is copied, pixel for pixel;
 *  - while the view moves (pan, wheel) the kept picture is moved with it: by whole pixels, or stretched by at most KEPT_STRETCH as the card
 *    is (viewRegion.ts glideShows). It is drawn with MARGIN px to spare around the window;
 *  - when the view rests it is drawn for exactly that view (`draft` asks the engine for that picture).
 *
 * A look that changes from picture to picture (a light slider) is drawn straight onto the screen, as before.
 */
import type { GLKit, RenderTarget } from './glkit';
import type { DeskUniformValue } from './shaders/desk';

export const MARGIN = 160;
export const KEPT_STRETCH = 1.09;
/** Pictures further apart than this do not belong to one movement: the next one is drawn as it will stay. */
export const ONE_MOVE_MS = 250;

export const KEPT_MAT_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
export const KEPT_MAT_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec4 u_map; // screen px (y up) -> px of the kept picture: xy + screen * z; w = 1: whole pixels
out vec4 o_color;
void main() {
  vec2 p = u_map.xy + gl_FragCoord.xy * u_map.z;
  o_color = u_map.w > 0.5 ? texelFetch(u_tex, ivec2(floor(p)), 0) : texture(u_tex, p / vec2(textureSize(u_tex, 0)));
}`;

/** A view of the mat: device px per mm, and the device px (y from the top) of the card's corner. */
export interface MatView {
  scale: number;
  x: number;
  y: number;
}
export type MatUniforms = Record<string, DeskUniformValue>;

const xy = (v: DeskUniformValue): readonly number[] => v as readonly number[];
export function matViewOf(u: MatUniforms): MatView {
  const hi = xy(u.u_originHi), lo = xy(u.u_originLo);
  return { scale: u.u_pxPerMm as number, x: hi[0] + lo[0], y: hi[1] + lo[1] };
}
const VIEW = new Set(['u_pxPerMm', 'u_originHi', 'u_originLo']);
/** Everything the mat looks like, without where it is seen from. (The camera's noise follows the zoom: it belongs to the view.) */
export const matLook = (u: MatUniforms): string => JSON.stringify(Object.entries(u).filter(([k]) => !VIEW.has(k) && k !== 'u_capNoise'));
/** One picture of it, to the pixel. */
export const matExact = (u: MatUniforms): string => JSON.stringify([...VIEW, 'u_capNoise'].map((k) => u[k]));

/** Where the kept picture (drawn for `was`, `margin` px to spare) lies in the view `now`; null: it does not serve. */
export function keptMap(was: MatView, now: MatView, w: number, h: number, margin = MARGIN): [number, number, number, number] | null {
  const k = was.scale / now.scale;
  if (k < 1 / KEPT_STRETCH || k > KEPT_STRETCH) return null;
  // screen px, y down: q = was.xy + (p - now.xy) * k; the kept picture begins `margin` px to the left of and above the window
  let left = was.x - now.x * k, top = was.y - now.y * k;
  if (k === 1) (left = Math.round(left)), (top = Math.round(top));
  if (left < -margin || top < -margin || left + w * k > w + margin || top + h * k > h + margin) return null;
  // y up: the window's bottom row
  return [left + margin, h - (top + h * k) + margin, k, k === 1 ? 1 : 0];
}

export class MatKept {
  private at: { target: RenderTarget; look: string; exact: string; view: MatView } | null = null;
  private last: { look: string; exact: string; at: number } | null = null;
  /** The last picture was a moved one: another is due when the view rests. */
  draft = false;
  /** How often the mat's program ran (tests). */
  drawn = 0;

  constructor(private kit: GLKit) {}

  /**
   * Puts the mat on the bound screen (w x h device px). `run(margin)` draws it with its own program into what is bound, `margin` px beyond
   * the window on every side.
   */
  put(u: MatUniforms, w: number, h: number, run: (margin: number) => void, now = performance.now()): void {
    const { kit } = this, gl = kit.gl, look = matLook(u), exact = matExact(u), was = this.last;
    this.last = { look, exact, at: now };
    this.draft = false;
    const screen = (): void => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
    };
    const kept = this.at?.look === look ? this.at : null;
    if (kept?.exact === exact) return this.copy(kept.target, [MARGIN, MARGIN, 1, 1]);
    // the first picture with this look: another may follow at once
    if (was?.look !== look || !kit.isReady('mat-kept', KEPT_MAT_VS, KEPT_MAT_FS)) {
      this.drawn++;
      return run(0);
    }
    const view = matViewOf(u);
    if (kept && was.exact !== exact && now - was.at < ONE_MOVE_MS) {
      const map = keptMap(kept.view, view, w, h);
      if (map) {
        this.draft = true;
        return this.copy(kept.target, map);
      }
    }
    const W = w + 2 * MARGIN, H = h + 2 * MARGIN;
    let target = this.at?.target;
    if (target?.width !== W || target.height !== H) {
      this.free();
      target = kit.target(W, H, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR }]);
    }
    target.bind();
    this.drawn++;
    run(MARGIN);
    this.at = { target, look, exact, view };
    screen();
    this.copy(target, [MARGIN, MARGIN, 1, 1]);
  }

  private copy(t: RenderTarget, map: readonly [number, number, number, number]): void {
    this.kit.program('mat-kept', KEPT_MAT_VS, KEPT_MAT_FS).use().tex('u_tex', t.textures[0]).f('u_map', ...map);
    this.kit.drawQuad();
  }

  free(): void {
    this.at?.target.dispose();
    this.at = null;
  }
}
