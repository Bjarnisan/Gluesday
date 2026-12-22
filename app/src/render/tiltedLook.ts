/**
 * The camera look on a tilted picture, for every renderer that has one: a camera, film or phone (VHS with its screen look) is taken of the
 * card from here too. A flatbed scanner, a photocopier and a TV screen are not ways to look at a tilted card, and the old digicam and
 * computer pictures are made on their own pixel grid from above: for those this is the clean look.
 * No depth of field (the height picture is flat: the capture's focus is by height above the card, not by distance).
 */
import { legacyLook, resolveCapture, withCapture } from '../model/capture';
import type { CaptureSettings } from '../model/types';
import { renderedCapture } from './capture/caps';
import { captureUniforms } from './capture/uniforms';
import type { LightInfo, RenderInput } from './contracts';
import type { Frame, RenderResult, Renderer, ViewState } from './Renderer';
import { hash01 } from './util';

/** The capture that is taken of the tilted card: the chosen one if it is a camera, else the clean look. */
export function tiltedCapture(c: CaptureSettings): CaptureSettings {
  const camera = c.mode === 'film' || c.mode === 'phone' || (c.mode === 'camera' && c.camera.body !== 'compact');
  return camera || c.mode === 'clean' ? c : { ...c, mode: 'clean' };
}

/** Takes `f.acc` (colour, and a flat height) through the capture stage into `f.out`. */
export function photographTilted(optical: ReturnType<Renderer['optical']>, f: Frame, { project }: RenderInput, light: LightInfo, cardThick: number): CaptureSettings {
  const { w, h } = f, rig = light.rig!, c = tiltedCapture(renderedCapture(project));
  // (target px per canvas px, as if the card filled the window: what sizes grain and lens softness)
  const scale = Math.min(w / project.canvas.widthPx, h / project.canvas.heightPx);
  const all = [0, 0, w / scale, h / scale];
  // (the same seed as straight down: Renderer.ts captureSeed, which is not exported)
  const seed = c.seed > 0 ? c.seed : Math.floor(hash01(project.id, 'grain') * 65535);
  const u = captureUniforms(c, {
    scale, pxPerMm: project.canvas.dpi / 25.4, frameW: w, frameRect: all, imageRect: all, seed, legacy: legacyLook(project.finish),
    maxH: cardThick, cardH: cardThick, lampFalloff: rig.lampFalloff, finishWbS: rig.finishWbS, lightDir: light.dir,
    sceneWhite: rig.sceneWhite, mWhite: rig.mWhite, classic: rig.classic,
  });
  optical.run({ acc: f.acc, w, h, tileX: 0, tileY: 0, fullW: w, fullH: h, seed }, f.out, u, u.glowAmt > 0 ? 'own' : null);
  return c;
}

/** What to hand present() so that the picture fills the window one to one ('print': no fading margin); only VHS brings a screen look. */
export function wholeWindow(f: Frame, input: RenderInput, view: ViewState, capture: CaptureSettings): [RenderResult, ViewState, RenderInput] {
  const { project } = input, vhs = resolveCapture(project.finish).mode === 'vhs';
  const shown = vhs ? input : { ...input, project: { ...project, finish: withCapture(project.finish, capture) } };
  const whole: [number, number, number, number] = [0, 0, f.w, f.h];
  return [{ texture: f.out.textures[0], width: f.w, height: f.h, rect: whole, frameRect: whole, presentAs: 'print' }, { ...view, zoom: 1 / view.dpr, panX: 0, panY: 0, orbit: undefined }, shown];
}
