/**
 * Lane W1 (docs/ZOOM_TEXTURES.md 3.7, Z17): the world pass of Renderer.present(). Pure helpers (surfaceForView,
 * deskLightFor, deskFrameUniforms), the registration of render-desk (warm list, contract spec, never on the export path)
 * and the reduced card composite. No GL here: the GPU side is measured by tests/zoom (identity, compilebench, perf).
 */
import { describe, expect, it } from 'vitest';
import { RENDER_PROGRAMS } from '../Renderer';
import { WORLD_PROGRAMS } from '../contracts';
import { DESK_FLAT_LEVEL, DESK_KEY_MAX, canvasMm, deskFrameUniforms, deskLightFor, surfaceForView } from '../deskPass';
import { DESK_FS, DESK_UNIFORMS, DESK_VS, DESK_WORK_LIGHT } from '../shaders/desk';
import { PRESENT_FS } from '../shaders/finish';
import { workSurfaceForCanvas, workSurfaceFor } from '../workSurface';

const CANVAS = { widthPx: 1500, heightPx: 2100, dpi: 300 };
const flat = (l: ReturnType<typeof deskLightFor>) => {
  const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return lum(l.col) * l.dir[2] + lum(l.amb);
};

describe('surfaceForView', () => {
  it('keeps the spec made for this card size', () => {
    const spec = workSurfaceForCanvas(CANVAS, 'right', 'midnight');
    expect(surfaceForView(spec, CANVAS)).toBe(spec);
  });
  it('rebuilds (same look and hand) when the spec belongs to another card size, and falls back to Kraft without one', () => {
    const a4 = workSurfaceFor(210, 297, 'left', 'holiday');
    const s = surfaceForView(a4, CANVAS);
    expect(s).not.toBe(a4);
    expect(s.look).toBe('holiday');
    expect(s.handed).toBe('left');
    expect(s.card.w).toBeCloseTo(canvasMm(CANVAS).w, 6);
    expect(surfaceForView(undefined, CANVAS).look).toBe('kraft');
  });
});

describe('deskLightFor', () => {
  const key = { dir: [-0.287, -0.497, 0.819] as [number, number, number], color: [1, 0.96, 0.7] as [number, number, number], intensity: 1, ambient: 0.5, ambientColor: [0.95, 0.99, 1.1] as [number, number, number] };
  it('is the work light without a light, and for a degenerate direction', () => {
    expect(deskLightFor(null)).toBe(DESK_WORK_LIGHT);
    expect(deskLightFor({ ...key, dir: [0, 0, 0] })).toBe(DESK_WORK_LIGHT);
    expect(deskLightFor({ ...key, dir: [NaN, 0, 1] })).toBe(DESK_WORK_LIGHT);
  });
  it('keeps the rig direction (unit length, canvas axes) and the flat brightness of the old desk', () => {
    const l = deskLightFor(key);
    expect(Math.hypot(...l.dir)).toBeCloseTo(1, 6);
    expect(l.dir[0]).toBeLessThan(0);
    expect(l.dir[1]).toBeLessThan(0);
    expect(flat(l)).toBeCloseTo(DESK_FLAT_LEVEL, 3);
  });
  it('is independent of the exposure the rig rides in its colours (intensity + ambient scaled together)', () => {
    const a = deskLightFor(key);
    const b = deskLightFor({ ...key, intensity: key.intensity * 2, ambient: key.ambient * 2, color: [2, 1.92, 1.4], ambientColor: [1.9, 1.98, 2.2] });
    expect(flat(b)).toBeCloseTo(flat(a), 3);
    expect(b.dir).toEqual(a.dir);
  });
  it('tints the colour only half way: a warm lamp gives a warm but not orange desk, a neutral lamp a neutral one', () => {
    const warm = deskLightFor({ ...key, color: [1.2, 0.9, 0.5] });
    expect(warm.col[0]).toBeGreaterThan(warm.col[2]);
    expect(warm.col[0] / warm.col[2]).toBeLessThan(1.2 / 0.5);
    const neutral = deskLightFor({ ...key, color: [1, 1, 1], ambientColor: [1, 1, 1] });
    expect(neutral.col[0]).toBeCloseTo(neutral.col[2], 9);
    expect(neutral.amb[0]).toBeCloseTo(neutral.amb[2], 9);
  });
  it('a grazing lamp is capped and a lamp without ambient stays finite', () => {
    const g = deskLightFor({ ...key, dir: [-0.99, -0.1, 0.05] });
    expect(Math.max(...g.col)).toBeLessThanOrEqual(DESK_KEY_MAX * 1.5);
    const noAmb = deskLightFor({ ...key, ambient: 0 });
    expect(noAmb.amb).toEqual([0, 0, 0]);
    expect(noAmb.col.every(Number.isFinite)).toBe(true);
  });
  it('is deterministic', () => {
    expect(deskLightFor(key)).toEqual(deskLightFor({ ...key }));
  });
});

describe('deskFrameUniforms', () => {
  const spec = workSurfaceForCanvas(CANVAS, 'right', 'kraft');
  const base = { spec, zoom: 0.334, panX: 40.37, panY: 40.61, dpr: 1, vpW: 900, vpH: 760, canvas: CANVAS, light: DESK_WORK_LIGHT };
  const k = 300 / 25.4;
  it('carries every uniform of the shader', () => {
    const u = deskFrameUniforms({ ...base, frameRect: [0, 0, 1500, 2100], tableInRender: false });
    for (const { name } of DESK_UNIFORMS) expect(u[name], name).toBeDefined();
  });
  it('the picture is the shadow caster when it lies on the desk (frame rect in mm); the card when the render has its own table', () => {
    const fr = [-100, -50, 1700, 2300] as const;
    const on = deskFrameUniforms({ ...base, frameRect: fr, tableInRender: false });
    expect(on.u_cardRect).toEqual([fr[0] / k, fr[1] / k, fr[2] / k, fr[3] / k]);
    const tab = deskFrameUniforms({ ...base, frameRect: fr, tableInRender: true });
    expect(tab.u_cardRect).toEqual([0, 0, spec.card.w, spec.card.h]);
  });
  it('maps the view: device px per mm and the pan origin in device px, at dpr 2 too', () => {
    const u2 = deskFrameUniforms({ ...base, dpr: 2, panX: 40.25, panY: 10, frameRect: [0, 0, 1500, 2100], tableInRender: false });
    expect(u2.u_pxPerMm).toBeCloseTo(0.334 * 2 * k, 9);
    expect((u2.u_originHi as number[])[0] + (u2.u_originLo as number[])[0]).toBeCloseTo(80.5, 9);
    expect(u2.u_vp).toEqual([900, 760]);
  });
});

describe('render-desk registration (lane W1)', () => {
  const entry = RENDER_PROGRAMS.find((p) => p[0] === 'render-desk');
  it('is in the first-frame warm list with the real desk sources, after render-piece and before render-present', () => {
    expect(entry).toBeDefined();
    expect(entry![1]).toBe(DESK_VS);
    expect(entry![2]).toBe(DESK_FS);
    const names = RENDER_PROGRAMS.map((p) => p[0]);
    expect(names[0]).toBe('render-piece');
    expect(names.indexOf('render-desk')).toBeLessThan(names.indexOf('render-present'));
    expect(new Set(names).size).toBe(names.length);
  });
  it('has a world-program contract with the relaxed Z17 gates (0.50 x render-table; present + desk 1.05 x the old present)', () => {
    const s = WORLD_PROGRAMS.find((p) => p.id === 'render-desk');
    expect(s).toEqual({ id: 'render-desk', warm: 'first-frame', maxCompileVsTable: 0.5, maxWithPresentVsOldPresent: 1.05 });
    expect(WORLD_PROGRAMS.every((p) => RENDER_PROGRAMS.some((r) => r[0] === p.id))).toBe(true);
  });
  it('the export path never touches it (an export contains no desk)', () => {
    const sources = import.meta.glob<string>('../Renderer.ts', { query: '?raw', import: 'default', eager: true });
    const src = Object.values(sources)[0] as string;
    const a = src.indexOf('  renderToPixels(');
    const b = src.indexOf('  readNative(');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    const exportPath = src.slice(a, b);
    expect(exportPath).not.toMatch(/render-desk|deskFrameUniforms|DESK_/);
    expect(exportPath).not.toMatch(/render-present/);
  });
});

describe('the card composite (PRESENT_FS) after the split', () => {
  it('lost the desk: no surface table, no fixed light, no dim, no vignette, no noise texture', () => {
    for (const gone of ['u_desk', 'u_deskDim', 'u_cardShadow', 'u_shadowDir', 'u_noise', 'surface(', 'vig', '0.4, -0.5', 'smoothstep(0.4, 1.5']) expect(PRESENT_FS, gone).not.toContain(gone);
  });
  it('outputs premultiplied colour and coverage, and keeps the table-margin fade', () => {
    expect(PRESENT_FS).toContain('o = vec4(card * a, a);');
    expect(PRESENT_FS).toContain('u_tableFade');
    expect(PRESENT_FS).toContain('textureGrad(u_tex, tuv, dx, dy)');
  });
  it('is far smaller than the program it replaced (the desk code left it)', () => {
    expect(PRESENT_FS.length).toBeLessThan(2400);
  });
});
