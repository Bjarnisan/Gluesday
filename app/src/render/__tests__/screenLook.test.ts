import { describe, expect, it } from 'vitest';
import { DEFAULT_CAPTURE } from '../../model/capture';
import type { CaptureMode, CaptureSettings } from '../../model/types';
import { CAPTURE_MODES } from '../../model/types';
import { NO_LOOK, screenLookFor } from '../capture/screenLook';
import { PRESENT_FS, PRESENT_VIEW_FS } from '../shaders/finish';
import { LOOK_EXPORT_FS, PRESENT_LOOK_FS, PRESENT_LOOK_VIEW_FS, SCREEN_LOOK_UNIFORMS } from '../shaders/screenLook';

const mode = (m: CaptureMode, patch: Partial<CaptureSettings> = {}): CaptureSettings => ({ ...DEFAULT_CAPTURE, mode: m, ...patch });

describe('screen look uniforms per capture variant', () => {
  it('the camera-like modes and Clean are NO_LOOK; VHS 1, CRT 2, 90s art 3, render 4, old photo 5', () => {
    const KINDS: Partial<Record<CaptureMode, number>> = { vhs: 1, crt: 2, retro: 3, render: 4, antique: 5 };
    for (const m of CAPTURE_MODES) {
      const k = screenLookFor(mode(m)).kind;
      expect(k, m).toBe(KINDS[m] ?? 0);
    }
    expect(screenLookFor(mode('film'))).toEqual(NO_LOOK);
  });

  it('VHS carries bleed, wear, tracking, a slight desaturation and the system line count', () => {
    const l = screenLookFor(mode('vhs'));
    expect(l.a.slice(0, 3)).toEqual([DEFAULT_CAPTURE.vhs.colourBleed, DEFAULT_CAPTURE.vhs.wear, DEFAULT_CAPTURE.vhs.tracking]);
    expect(l.a[3]).toBeGreaterThan(0.05);
    expect(l.a[3]).toBeLessThan(0.3);
    expect(l.lines).toBe(480);
    expect(screenLookFor(mode('vhs', { vhs: { ...DEFAULT_CAPTURE.vhs, system: 'pal' } })).lines).toBe(576);
  });

  it('CRT carries scanlines, mask, curvature, glow, vignette, reflections and the raster of the screen', () => {
    const l = screenLookFor(mode('crt'));
    expect(l.a).toEqual([0.55, 0.45, 0.35, 0.25]);
    expect(l.b[0]).toBeGreaterThan(0.2);
    expect(l.b[1]).toBe(0.25);
    expect(l.lines).toBe(240);
    expect(screenLookFor(mode('crt', { crt: { ...DEFAULT_CAPTURE.crt, screen: 'monitor' } })).lines).toBe(600);
  });

  it('clamps strengths to 0..1 and survives NaN', () => {
    const l = screenLookFor(mode('crt', { crt: { ...DEFAULT_CAPTURE.crt, scanlines: 4, glow: Number.NaN, mask: -1 } }));
    expect(l.a[0]).toBe(1);
    expect(l.a[1]).toBe(0);
    expect(l.a[3]).toBe(0);
  });
});

describe('look composites are separate programs: the plain present shaders are untouched', () => {
  it('the plain programs carry no look code', () => {
    for (const s of [PRESENT_FS, PRESENT_VIEW_FS]) for (const u of ['u_look', 'screenLook', 'lookTap']) expect(s).not.toContain(u);
  });
  for (const [name, fs] of [['PRESENT_LOOK_FS', PRESENT_LOOK_FS], ['PRESENT_LOOK_VIEW_FS', PRESENT_LOOK_VIEW_FS]] as const) {
    it(`${name} gates VHS and CRT by u_look and keeps the premultiplied output`, () => {
      for (const u of SCREEN_LOOK_UNIFORMS) expect(fs, u).toContain(`uniform`);
      for (const u of SCREEN_LOOK_UNIFORMS) expect(fs, u).toContain(u);
      expect(fs).toContain('u_look > 1.5 ? lookCrt(f, px) : lookVhs(f)');
      expect(fs).toContain('o = vec4(card * a, a);');
      expect(fs).toContain('u_tableFade');
    });
    it(`${name} stays within 8 texture taps per look`, () => {
      const vhs = /vec3 lookVhs[\s\S]*?\n}\n/.exec(fs)![0];
      const crt = /vec3 lookCrt[\s\S]*?\n}\n/.exec(fs)![0];
      expect((vhs.match(/lookTap\(/g) ?? []).length).toBeLessThanOrEqual(8);
      expect((crt.match(/lookTap\(/g) ?? []).length).toBeLessThanOrEqual(8);
      expect(crt).toContain('cos(');
      expect(crt).toContain('curv');
      expect(vhs).toContain('lkHash');
    });
  }
  it('the plain composite fetch is replaced in the look shaders, not duplicated', () => {
    expect(PRESENT_LOOK_FS).not.toContain('vec3 card = textureGrad(u_tex, tuv, dx, dy).rgb;');
    expect(PRESENT_LOOK_VIEW_FS).not.toContain('texelFetch(');
  });
});

describe('export look pass and the tracking bar', () => {
  it('LOOK_EXPORT_FS shares the screenLook code of the viewport and keeps the frame alpha', () => {
    for (const u of SCREEN_LOOK_UNIFORMS) expect(LOOK_EXPORT_FS, u).toContain(u);
    expect(LOOK_EXPORT_FS).toContain('u_look > 1.5 ? lookCrt(f, px) : lookVhs(f)');
    expect(LOOK_EXPORT_FS).toContain('texture(u_tex, f).a');
    expect(LOOK_EXPORT_FS.startsWith('#version 300 es')).toBe(true);
  });
  it('the tracking bar scales with tracking: faint at the default, strong when asked', () => {
    expect(PRESENT_LOOK_FS).toContain('smoothstep(0.0, 0.6, trk)');
    const s = (t: number): number => { const x = Math.min(1, Math.max(0, t / 0.6)); return x * x * (3 - 2 * x); };
    expect(s(DEFAULT_CAPTURE.vhs.tracking)).toBeGreaterThan(0.15); // readable at the default (look check round 2)
    expect(s(DEFAULT_CAPTURE.vhs.tracking)).toBeLessThan(0.45);    // but not heavy
    expect(s(0.5)).toBeGreaterThan(0.8);
  });
});
