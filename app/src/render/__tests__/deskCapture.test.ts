/**
 * Owner answer zoom-desk-capture ("Desk gets the camera look"): the desk of the Render view gets the capture's noise, tone and
 * white balance; the working view (Render off) stays plain; exports never contain the desk; lens parts stay off the desk.
 * Pure helpers and the GLSL text only: the GPU side was not looked at in a browser (see docs/REQUIREMENTS.md RND-171).
 */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { captureFor, legacyLook, withCapture } from '../../model/capture';
import type { Lighting, Project } from '../../model/types';
import { WORK_CAPTURE, WORK_LIGHTING, isWorkingView, workingView } from '../../engine/workingView';
import { renderedCapture } from '../capture/caps';
import { WHITE_EXPOSURE } from '../capture/toneLut';
import { captureUniforms } from '../capture/uniforms';
import { computeLight } from '../light';
import { deskCaptureFor, deskCaptureFromUniforms, deskFrameUniforms, deskToneFit, type DeskCaptureArgs } from '../deskPass';
import { DESK_CAPTURE_OFF, DESK_FS, DESK_UNIFORMS, DESK_WORK_LIGHT, deskUniforms } from '../shaders/desk';
import { workSurfaceForCanvas } from '../workSurface';

const withCap = (p: Project, mode: Parameters<typeof captureFor>[0], over: Parameters<typeof captureFor>[1] = {}): Project => ({ ...p, finish: withCapture(p.finish, captureFor(mode, over)) });

function argsFor(p: Project, view = { zoom: 1, dpr: 1 }, working = isWorkingView(p)): DeskCaptureArgs {
  const li = computeLight(p);
  return { capture: renderedCapture(p), rig: li.rig, lightDir: li.dir, working, ...view, canvas: p.canvas, legacy: legacyLook(p.finish) };
}

const base = createProject({ styleId: 'diorama' });
/** Neutral light (no mood grade): a Clean capture is then exactly the identity. */
const neutral: Project = { ...base, lighting: WORK_LIGHTING as Lighting };

/** A Clean capture under a neutral light: the exposure of the white shoulder (the card and its table get it too), nothing else. */
const EXPOSED = { ...DESK_CAPTURE_OFF, misc: [1, 1, 0, 0], wb: [WHITE_EXPOSURE, WHITE_EXPOSURE, WHITE_EXPOSURE] };

describe('desk capture: off where the desk must stay plain', () => {
  it('the working view (Render off) is the plain desk, even when the source project has a heavy capture', () => {
    const src = withCap(base, 'film', { film: { stock: 'highspeed', grain: 1 } });
    const w = workingView(src);
    expect(isWorkingView(w)).toBe(true);
    expect(isWorkingView(src)).toBe(false);
    expect(deskCaptureFor(argsFor(w))).toBe(DESK_CAPTURE_OFF);
    // and its capture really is plain (only the exposure), so the guard is not the only thing keeping it clean
    expect(deskCaptureFor({ ...argsFor(w), working: false })).toEqual(EXPOSED);
    expect(WORK_CAPTURE.mode).toBe('clean');
  });

  it('render off = the uniforms of the desk without any capture, value for value', () => {
    const spec = workSurfaceForCanvas(base.canvas, 'right', 'kraft');
    const common = { spec, zoom: 0.5, panX: 10, panY: 12, dpr: 1, vpW: 800, vpH: 600, canvas: base.canvas, frameRect: [0, 0, base.canvas.widthPx, base.canvas.heightPx] as [number, number, number, number], tableInRender: false, light: DESK_WORK_LIGHT };
    const before = deskFrameUniforms(common);
    const off = deskFrameUniforms({ ...common, capture: deskCaptureFor(argsFor(workingView(withCap(base, 'camera', { camera: { noise: 1 } })))) });
    expect(off).toEqual(before);
    expect(before.u_capMisc).toEqual([0, 1, 0, 0]);
    expect(Object.keys(deskUniforms(spec, { zoom: 1, dpr: 1, panX: 0, panY: 0, pxPerMm: 300 / 25.4, vpW: 10, vpH: 10 })).sort()).toEqual(DESK_UNIFORMS.map((d) => d.name).sort());
  });

  it('a Clean capture without grain under a neutral light leaves the desk as it was, but for the exposure (a mood grade does reach it, like the card)', () => {
    expect(deskCaptureFor(argsFor(withCap(base, 'clean', { clean: { vignette: 0, grain: 0 } }))).grade[0]).not.toBe(1);
    const p = withCap(neutral, 'clean', { clean: { vignette: 0, grain: 0 } });
    expect(deskCaptureFor(argsFor(p))).toEqual(EXPOSED);
  });

  it('a rig-less light, or lens parts alone (a Clean vignette), do not finish the desk', () => {
    expect(deskCaptureFor({ ...argsFor(neutral), rig: undefined })).toBe(DESK_CAPTURE_OFF);
    const vig = withCap(neutral, 'clean', { clean: { vignette: 1, grain: 0 } });
    expect(deskCaptureFor(argsFor(vig))).toEqual(EXPOSED);
  });
});

describe('desk capture: on in the Render view', () => {
  const cam = withCap(base, 'camera', { camera: { noise: 0.8, vignette: 0.6, glow: 0.5, lens: 0.5, depthOfField: 0.3 } });

  it('camera noise reaches the desk with the card amplitudes; tone is the camera curve', () => {
    const d = deskCaptureFor(argsFor(cam));
    const u = captureUniforms(renderedCapture(cam), { scale: 1, pxPerMm: cam.canvas.dpi / 25.4, frameW: cam.canvas.widthPx, maxH: 0, cardH: 0, lampFalloff: 0, finishWbS: [1, 1, 1], lightDir: [0, 0, 1], sceneWhite: [1, 1, 1], mWhite: [1, 1, 1], classic: false, seed: 0, legacy: legacyLook(cam.finish) });
    expect(d.misc[0]).toBe(1);
    expect(d.noise[1]).toBeGreaterThan(0);
    expect(d.noise[1]).toBeCloseTo(u.noise[1], 9);
    expect(d.noise[2]).toBeCloseTo(u.noise[2], 9);
    expect(d.tone).toEqual([0.18, 0.012, 0.975, 2]);
  });

  it('lens parts stay off the desk: nothing of vignette, glow, lens or depth of field is in the uniforms', () => {
    const d = deskCaptureFor(argsFor(cam));
    const noLens = deskCaptureFor(argsFor(withCap(base, 'camera', { camera: { noise: 0.8, vignette: 0, glow: 0, lens: 0, depthOfField: 0 } })));
    expect(d).toEqual(noLens);
    expect(DESK_FS).not.toMatch(/u_vig|u_glow|u_coc|u_leak|u_stamp/);
  });

  it('is deterministic: the same inputs give the same finishing, and the noise hash is a function of the device pixel only', () => {
    expect(deskCaptureFor(argsFor(cam))).toEqual(deskCaptureFor(argsFor(cam)));
    expect(DESK_FS).toContain('hash42(p + vec2(61.3, 17.9))');
    expect(DESK_FS).toContain('vec2 p = floor(fd);');
    expect(DESK_FS).not.toMatch(/sin\(\s*dot\(/);
  });

  it('noise keeps the card law: constant sd per output pixel from zoom x dpr = 1 upward (fine at high zoom), sqrt below', () => {
    const at = (zoom: number, dpr = 1) => deskCaptureFor(argsFor(cam, { zoom, dpr })).noise[1];
    expect(at(1)).toBeCloseTo(at(8), 12);
    expect(at(4, 2)).toBeCloseTo(at(1), 12);
    expect(at(0.25)).toBeCloseTo(at(1) * 0.5, 9);
  });

  it('film grain and phone noise become fine per-pixel noise of the same sd at mid-grey (a texture on the card)', () => {
    const film = deskCaptureFor(argsFor(withCap(base, 'film', { film: { stock: 'highspeed', grain: 0.8 } })));
    expect(film.misc[0]).toBe(1);
    expect(film.noise[1]).toBeGreaterThan(0);
    expect(film.shape).toEqual([1, 0, 1, 0.5]);
    const phone = deskCaptureFor(argsFor(withCap(base, 'phone', { phone: { lowLight: 1 } })));
    expect(phone.noise[1]).toBeGreaterThan(0);
  });

  it('the mood grade and a device white balance move the desk colour', () => {
    const p = withCap(base, 'camera', { camera: { noise: 0 } });
    const a = argsFor(p);
    const graded = deskCaptureFor({ ...a, rig: { ...a.rig!, finishWbS: [1.2, 1, 0.8] } });
    expect(graded.misc[0]).toBe(1);
    expect(graded.grade[0]).toBeGreaterThan(1);
    expect(graded.grade[2]).toBeLessThan(1);
    const dev = deskCaptureFor({ ...a, capture: captureFor('camera', { camera: { noise: 0 }, whiteBalance: 'device' }), rig: { ...a.rig!, sceneWhite: [1.3, 1, 0.6], mWhite: [1.3, 1, 0.6], classic: false } });
    expect(dev.wb.some((v) => Math.abs(v - 1) > 1e-3)).toBe(true);
  });

  it('packs into the uniforms of the shader (every name, arity and finite)', () => {
    const spec = workSurfaceForCanvas(cam.canvas, 'right', 'kraft');
    const u = deskFrameUniforms({ spec, zoom: 1, panX: 0, panY: 0, dpr: 1, vpW: 100, vpH: 100, canvas: cam.canvas, frameRect: [0, 0, 10, 10], tableInRender: false, light: DESK_WORK_LIGHT, capture: deskCaptureFor(argsFor(cam)) });
    const arity: Record<string, number> = { float: 1, int: 1, vec2: 2, vec3: 3, vec4: 4 };
    for (const d of DESK_UNIFORMS) {
      const v = u[d.name];
      expect(Array.isArray(v) ? v.length : 1, d.name).toBe(arity[d.type]);
      for (const x of Array.isArray(v) ? v : [v]) expect(Number.isFinite(x as number), d.name).toBe(true);
    }
    expect(u.u_capMisc).toEqual([1, 1, 0, 0]);
  });
});

describe('desk capture: tone fit', () => {
  it('is the identity for clean, and the card curves for camera, film and phone', () => {
    expect(deskToneFit('clean', { s: 0, black: 0, push: 0, fade: 0, cross: 0, lift: 0 })).toEqual({ tone: [0, 0, 1, 0], tone2: [0, 1, 0], contrast: 1 });
    const f = deskToneFit('film', { s: 0.2, black: 0.012, push: 2, fade: 0.5, cross: 0, lift: 0 });
    expect(f.tone).toEqual([0.2, 0.012, 0.988, 1]);
    expect(f.contrast).toBeCloseTo(1.24, 9);
    expect(f.tone2[0]).toBeCloseTo(0.05, 9);
    expect(f.tone2[1]).toBeCloseTo(0.91, 9);
    expect(deskToneFit('phone', { s: 0.1, black: 0.004, push: 0, fade: 0, cross: 0, lift: 0.6 }).tone2[2]).toBe(0.6);
  });

  it('a mono film stock desaturates, a colour one does not', () => {
    const mono = deskCaptureFromUniforms(captureUniforms(renderedCapture(withCap(base, 'film', { film: { stock: 'bw' } })), { scale: 1, pxPerMm: 12, frameW: 1000, maxH: 0, cardH: 0, lampFalloff: 0, finishWbS: [1, 1, 1], lightDir: [0, 0, 1], sceneWhite: [1, 1, 1], mWhite: [1, 1, 1], classic: false, seed: 0 }));
    expect(mono.tone2[2]).toBe(0);
  });
});

describe('desk capture: the export never has a desk', () => {
  it('the shader finishing exists only in render-desk and the export path never reaches it', () => {
    const sources = import.meta.glob<string>('../Renderer.ts', { query: '?raw', import: 'default', eager: true });
    const src = Object.values(sources)[0] as string;
    const a = src.indexOf('  renderToPixels(');
    const b = src.indexOf('  readNative(');
    expect(b).toBeGreaterThan(a);
    expect(src.slice(a, b)).not.toMatch(/deskCaptureFor|isWorkingView|u_cap/);
    expect(src.indexOf('deskCaptureFor({')).toBeGreaterThan(src.indexOf('  present('));
    expect(src.indexOf('deskCaptureFor({')).toBeLessThan(a);
  });
});
