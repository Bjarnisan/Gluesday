/** The groove a pen pressed (build/marks/dent.ts) reaches all three views from the map of its ink; ink from before it is drawn as it was. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DENT } from '../../build/marks/dent';
import type { BuiltPiece } from '../../build/types';
import { inkFilm } from '../../raytrace/films';
import { needsOf } from '../../raytrace/photo/needs';
import { FLAT, PRESSED_MOST } from '../../raytrace/skin';
import { srgbToLinear, type Ink3D } from '../../three/scene3d';
import { inkMaterial } from '../../three/render/inks';
import type { LightInfo } from '../contracts';
import type { GLKit } from '../glkit';
import { InkPass } from '../inkPass';

/** 9 x 9 dots at 18 a mm: four columns as the sheet was, then down to the right, 0.02 mm a dot. Ink only from the sixth column on. */
const W = 9;
const piece = (dent: boolean, multiply: boolean, grip = false): BuiltPiece => {
  const map = new Uint8ClampedArray(W * W * 4), data = new Uint8ClampedArray(W * W * 4);
  for (let i = 0; i < W * W; i++) {
    map.set([0, 0, dent ? DENT.rest - 25 * Math.max(0, (i % W) - 3) : 0, dent ? 0 : 255], 4 * i);
    data.set(i % W > 4 ? [60, 60, 60, 200] : multiply ? [255, 255, 255, 0] : [0, 0, 0, 0], 4 * i);
  }
  const press = new Uint8ClampedArray(W * W).map((_, i) => (i % W > 4 ? 200 : 0));
  return { width: W, height: W, version: `${dent}${multiply}${grip}`, albedo: { width: W, height: W, data }, ink: { multiply, map, ...(multiply ? {} : { dry: true }), ...(dent ? { dent: true } : {}), ...(grip ? { grip: { tool: multiply ? 'felt' : 'pencil', rgba: data, press } } : {}) } } as unknown as BuiltPiece;
};
/** 0.5 mm square, its lower left corner in the middle of the world. */
const on = (p: BuiltPiece): Ink3D => ({ id: 'a', layerId: 'a', sheet: 's', above: 1, piece: p, toUv: [2, 0, 0, -2, 0, 1], opacity: 1, under: [0.6, 0.6, 0.6] });

describe('Standard', () => {
  const asked = (p: BuiltPiece): number => {
    let dent = -1;
    const program = new Proxy({}, { get: (_, k) => (...a: unknown[]) => { if (k === 'f' && a[0] === 'u_dent') dent = a[1] as number; return program; } });
    const gl = new Proxy({}, { get: () => () => 0 });
    new InkPass({ gl, texture: () => ({}), program: () => program, drawQuad: () => {} } as unknown as GLKit).draw(p, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), new Float32Array(9), { dir: [0.6, 0, 0.8] } as unknown as LightInfo, 10, 1);
    return dent;
  };
  it('lights the groove of pressed ink, and asks no other for one', () => {
    for (const multiply of [true, false]) {
      expect(asked(piece(true, multiply))).toBeCloseTo(255 * DENT.mm, 6);
      expect(asked(piece(false, multiply))).toBe(0);
    }
  });
});

describe('3D paper', () => {
  const tex = { ink: new THREE.DataTexture(), map: new THREE.DataTexture() };
  const shader = (m: THREE.Material): string => { const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(s as never, null as never); return s.fragmentShader; };
  it('ballpoint takes the light of the lamps in its groove; ink from before only filters', () => {
    const now = inkMaterial(on(piece(true, true)), tex, false), was = inkMaterial(on(piece(false, true)), tex, false);
    expect(now.lit).toBe(true);
    expect((now.material as THREE.MeshPhysicalMaterial).defines!.GD_DENT).toBe('');
    expect(shader(now.material)).toContain('gdPressed / max(gdFlat');
    expect(shader(now.material)).toMatch(/texture2D\(ikMap, vIk \+ vec2\(e\.x, 0\.0\)\)\.b/);
    expect(was.lit).toBe(false);
  });
  it('a pencil line leans with its groove, one from before does not', () => {
    const now = inkMaterial(on(piece(true, false)), tex, false).material, was = inkMaterial(on(piece(false, false)), tex, false).material;
    expect(shader(now)).toMatch(/ikMap, vIk \+ vec2\(e\.x, 0\.0\)\)\.b/);
    expect(shader(was)).not.toMatch(/ikMap[^;]*\)\.b/);
    expect(now.customProgramCacheKey()).not.toBe(was.customProgramCacheKey());
  });
  // (its line lies on top and is drawn only where there is graphite: the paper round it had none of the shade it has round a ballpoint line)
  it('the sheet beside a pencil line is pressed too: by a layer of its own under the graphite, and only where the line has the mark', () => {
    const now = inkMaterial(on(piece(true, false)), tex, false), text = shader(now.groove!);
    expect((now.groove as THREE.MeshPhysicalMaterial).defines!.GD_DENT).toBe('');
    expect(text).toContain('gdPressed / max(gdFlat');
    expect(text).toMatch(/ikMap, vIk \+ vec2\(e\.x, 0\.0\)\)\.b/);
    // (no colour in it, and none of its work where the sheet is flat)
    expect(text).not.toContain('texture2D(ikInk, vIk)');
    expect(text).toContain('if (dot(g, g) < 1e-7) discard;');
    expect(now.groove!.customProgramCacheKey()).not.toBe(inkMaterial(on(piece(true, true)), tex, false).material.customProgramCacheKey());
    expect(inkMaterial(on(piece(false, false)), tex, false).groove).toBeUndefined();
    for (const dent of [true, false]) expect(inkMaterial(on(piece(dent, true)), tex, false).groove).toBeUndefined();
  });
  it('on the card it is drawn right before its graphite, over what lay there before, and goes with it', async () => {
    const { SheetSet } = await import('../../three/render/sheets'), { SampledLights } = await import('../../three/render/lighting');
    const set = new SheetSet(new SampledLights().u), host = { mesh: new THREE.Mesh(new THREE.PlaneGeometry(40, 40)) };
    const own = set as unknown as { entries: Map<string, unknown>; syncInks: (s: unknown) => boolean };
    own.entries.set('s', host);
    const lines = [piece(true, false), piece(false, false), piece(true, false, true)].map((p, i) => ({ ...on(p), id: `${i}` }));
    own.syncInks({ inks: lines });
    const meshes = set.group.children as THREE.Mesh[];
    expect(meshes.map((m) => m.children.length)).toEqual([1, 0, 1]);
    for (const m of meshes) for (const g of m.children as THREE.Mesh[]) {
      expect(g.renderOrder).toBeLessThan(m.renderOrder);
      for (const other of meshes) if (other !== m) expect(g.renderOrder > other.renderOrder).toBe(m.renderOrder > other.renderOrder);
      expect(g.geometry).toBe(m.geometry);
    }
    const before = meshes[0].geometry;
    host.mesh.geometry = new THREE.PlaneGeometry(40, 40);
    own.syncInks({ inks: lines });
    // (both on the triangles of the new sheet that the line reaches)
    expect(meshes[0].geometry).not.toBe(before);
    expect(meshes[0].geometry.getAttribute('position')).toBe(host.mesh.geometry.getAttribute('position'));
    expect((meshes[0].children[0] as THREE.Mesh).geometry).toBe(meshes[0].geometry);
    let freed = 0;
    ((meshes[0].children[0] as THREE.Mesh).material as THREE.Material[])[0].addEventListener('dispose', () => freed++);
    own.syncInks({ inks: [] });
    expect([set.group.children.length, freed]).toEqual([0, 1]);
  });
});

describe('a photo', () => {
  /** Slope at a dot with ink round it as the shader reads it: x right, y down. */
  const lean = (p: BuiltPiece): number[] => {
    const film = inkFilm(on(p), true)!, { width, data } = film.skin!, x = 6 - Math.round(film.crop[0] * W), y = 4 - Math.round(film.crop[1] * W);
    return [1, 2].map((c) => ((srgbToLinear(data[4 * (y * width + x) + c] / 255) / FLAT - 1) / 0.98) * PRESSED_MOST);
  };
  it('the skin of the ink keeps the slope of the groove, for writing and for drawing', () => {
    for (const p of [piece(true, true, true), piece(true, false, true), piece(true, false)]) {
      expect(inkFilm(on(p), true)!.dent).toBe(true);
      expect(lean(p)[0]).toBeCloseTo(-25 * DENT.mm * 18, 1);
      expect(lean(p)[1]).toBeCloseTo(0, 2);
    }
  });
  it('the groove goes on where there is no ink, and the film no further than the groove', () => {
    // (one clear dot round it)
    for (const p of [piece(true, true, true), piece(true, false, true), piece(true, false)]) expect(inkFilm(on(p), true)!.crop[0] * W).toBeCloseTo(3, 6);
    expect(inkFilm(on(piece(false, true, true)), true)!.crop[0] * W).toBeCloseTo(4, 6);
  });
  it('ink from before has none', () => {
    for (const p of [piece(false, true, true), piece(false, false, true), piece(false, false)]) expect(inkFilm(on(p), true)!.dent).toBeUndefined();
  });
  it('the shader has the lines for it where a card has such ink', () => {
    const m = { color: [1, 1, 1] as [number, number, number], transmit: 0, thicknessMm: 0.1, roughness: 1, f0: 0, tooth: 0, matter: 'ink-wax' as const };
    expect(needsOf([{ ...m, dent: true }]).has('grip')).toBe(true);
    expect(needsOf([m]).has('grip')).toBe(false);
  });
});
