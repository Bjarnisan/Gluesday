import { describe, expect, it } from 'vitest';
import { ambientColor, cameraMatrix, castShadowSoftTrim, castShadowStrength, computeLight, effectiveLighting, kelvinRgb, kelvinXYZ, legacyRig, lightColor, lightNorm, pieceTilt, withKeyBounce } from '../light';
import { createProject, DEFAULT_LIGHTING } from '../../model/factory';
import { SCENE_PRESETS, cardUnevenness, falloffCap, presetLighting } from '../../model/scene';
import type { Finish, Lighting, Project } from '../../model/types';
import { getPaperType } from '../../model/papers';

const lum = (v: ArrayLike<number>) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];

/** shaders/rig.ts shIrr */
function shIrr(sh: ArrayLike<number>, n: number[]): number[] {
  const b = [1, n[1], n[2], n[0], n[0] * n[1], n[1] * n[2], 3 * n[2] * n[2] - 1, n[0] * n[2], n[0] * n[0] - n[1] * n[1]];
  return [0, 1, 2].map((c) => {
    let e = 0;
    for (let i = 0; i < 9; i++) e += sh[i * 3 + c] * b[i];
    return Math.max(e, sh[c] * 0.05);
  });
}

function project(lighting: Lighting, mode: Finish['mode'] = 'clean', id = 'p_test'): Project {
  const p = createProject({ styleId: 'cartoon' });
  p.id = id;
  p.lighting = structuredClone(lighting);
  p.finish = { ...p.finish, mode, vignette: 0, grain: 0 };
  return p;
}

/** The flat irradiance the shader gives a horizontal sheet at P (rigLight eflat, incl. the occluder). */
function flatAt(p: Project, P: [number, number, number]): number[] {
  const r = computeLight(p, { cardThickMm: cardMm(p).T }).rig!; // (as the Renderer: the centre is on the card's top)
  const e = shIrr(r.sh, [0, 0, 1]);
  for (let i = 0; i < r.n; i++) {
    const lp = r.pos.subarray(i * 4, i * 4 + 4);
    const fa = r.fall.subarray(i * 4, i * 4 + 4);
    const d = [lp[0] - P[0] * lp[3], lp[1] - P[1] * lp[3], lp[2] - P[2] * lp[3]];
    const r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const Lz = d[2] / Math.sqrt(r2);
    const f = (Math.max(Lz, 1e-3) * fa[2] * fa[0]) / (r2 + fa[1]);
    const F = Math.pow(f, fa[3]);
    for (let c = 0; c < 3; c++) e[c] += r.col[i * 4 + c] * F;
  }
  const o = r.occ;
  const occ = 1 - o[3] * Math.exp(-((P[0] - o[0]) ** 2 + (P[1] - o[1]) ** 2) * o[2]);
  return e.map((v) => v * occ);
}

function cardMm(p: Project): { W: number; H: number; T: number } {
  const ppm = p.canvas.dpi / 25.4;
  return { W: p.canvas.widthPx / ppm, H: p.canvas.heightPx / ppm, T: p.background.paper.thicknessMm ?? getPaperType(p.background.paper.type).thicknessMm };
}

describe('kelvin colours (Krystek + Bradford, luminance 1)', () => {
  it('hits the checkpoints', () => {
    const k27 = kelvinRgb(2700);
    expect(k27[0]).toBeCloseTo(1.885, 2);
    expect(k27[1]).toBeCloseTo(0.82, 2);
    expect(k27[2]).toBeCloseTo(0.181, 2);
    const k65 = kelvinRgb(6500);
    expect(k65[0]).toBeCloseTo(1, 2);
    expect(k65[1]).toBeCloseTo(1, 2);
    expect(k65[2]).toBeCloseTo(0.999, 2);
    const k18 = kelvinRgb(1850);
    expect(k18[0]).toBeCloseTo(2.657, 2);
    expect(k18[1]).toBeCloseTo(0.61, 2);
    expect(k18[2]).toBeCloseTo(-0.012, 2);
    for (const K of [1800, 2700, 4000, 6500, 9000]) expect(lum(kelvinRgb(K))).toBeCloseTo(1, 9);
  });
  it('the camera matrix maps the scene white to neutral', () => {
    for (const K of [2000, 2700, 5000, 9000]) {
      const M = cameraMatrix(kelvinXYZ(K), 0);
      const w = kelvinRgb(K);
      const o = [0, 1, 2].map((i) => M[i * 3] * w[0] + M[i * 3 + 1] * w[1] + M[i * 3 + 2] * w[2]);
      expect(o[0] / o[1]).toBeCloseTo(1, 5);
      expect(o[2] / o[1]).toBeCloseTo(1, 5);
    }
  });
});

describe('legacyRig: the exact classic lamp', () => {
  const variants: Lighting[] = [
    { ...DEFAULT_LIGHTING },
    { azimuthDeg: 200, elevationDeg: 20, intensity: 1.1, ambient: 0.25, warmth: 1, softness: 0.3 },
    { azimuthDeg: 30, elevationDeg: 80, intensity: 0.7, ambient: 0.6, warmth: -1, softness: 0.95 },
  ];
  for (const mode of ['clean', 'photo', 'scan'] as const) {
    for (const l of variants) {
      it(`${mode} az ${l.azimuthDeg} warmth ${l.warmth}`, () => {
        const p = project(l, mode);
        const li = computeLight(p);
        const r = li.rig!;
        expect(r).toEqual(legacyRig(p));
        expect(r.classic).toBe(true);
        // the old computeLight / ambient, unchanged
        const e = effectiveLighting(p);
        const az = (e.azimuthDeg * Math.PI) / 180;
        const el = (e.elevationDeg * Math.PI) / 180;
        const L = [Math.cos(el) * Math.cos(az), -Math.cos(el) * Math.sin(az), Math.sin(el)];
        li.dir.forEach((v, i) => expect(v).toBeCloseTo(L[i], 12));
        expect(li.color).toEqual(lightColor(e.warmth));
        expect(li.ambient).toBe(e.ambient);
        expect(li.intensity).toBe(e.intensity);
        expect(li.ambientColor).toEqual(ambientColor(e.warmth));
        const ln = lightNorm(li);
        const amb = ambientColor(e.warmth);
        // old shade() diffuse at arbitrary normals == rig (sh + col * N.L / Lz)
        for (const N of [[0, 0, 1], [0.3, -0.2, 0.93], [-0.6, 0.1, 0.79], [0.1, 0.9, 0.42]]) {
          const n = Math.hypot(N[0], N[1], N[2]);
          const Nn = N.map((v) => v / n);
          const ndl = Math.max(0, Nn[0] * L[0] + Nn[1] * L[1] + Nn[2] * L[2]);
          const old = [0, 1, 2].map((c) => (amb[c] * e.ambient * (0.55 + 0.45 * Nn[2]) + li.color[c] * e.intensity * ndl) * ln);
          const sh = shIrr(r.sh, Nn);
          const neu = [0, 1, 2].map((c) => sh[c] + r.col[c] * (ndl / L[2]));
          neu.forEach((v, c) => expect(v).toBeCloseTo(old[c], 6));
        }
        // the lamp in the reflections: col.rgb * col.a == Lcol * int; highlight radius / glow
        for (let c = 0; c < 3; c++) expect(r.col[c] * r.col[3]).toBeCloseTo(li.color[c] * e.intensity, 6);
        expect(r.shape[0]).toBeCloseTo(0.1 + 0.3 * e.softness, 6);
        expect(r.shape[1]).toBeCloseTo(9 - 5 * e.softness, 5);
        expect(r.roomWin).toBe(1);
        expect(r.envGain).toBe(1);
        expect(r.occ[3]).toBe(0);
        // the old shadow tint, penumbra, finish white balance and lamp falloff
        const lz = e.intensity * L[2];
        for (let c = 0; c < 3; c++) expect(r.shadow.tint[c]).toBeCloseTo((li.color[c] * lz) / Math.max(1e-3, amb[c] * e.ambient + li.color[c] * lz), 6);
        expect(r.shadow.n).toBe(1);
        expect(r.shadow.par[0]).toBeCloseTo(0.06 + 0.26 * e.softness, 6);
        const wbK = mode === 'photo' ? 0.6 : 0;
        const wb = lightColor(e.warmth).map((c) => Math.pow(c, -wbK));
        const wl = lum(wb);
        r.finishWb.forEach((v, c) => expect(v).toBeCloseTo(wb[c] / wl, 12));
        expect(r.lampFalloff).toBe(1);
      });
    }
  }
});

describe('rig projects', () => {
  const presets = SCENE_PRESETS.map((s) => s.id);
  it('has the 9 presets', () => expect(presets.length).toBe(9));

  for (const id of presets) {
    it(`${id}: collapsed key keeps the lightNorm promise; the card centre shows its albedo`, () => {
      for (const mode of ['clean', 'photo'] as const) {
        const p = project(presetLighting(id), mode);
        const li = computeLight(p);
        expect(li.rig!.classic).toBe(false);
        expect(lightNorm(li)).toBeCloseTo(1, 4);
        const { W, H, T } = cardMm(p);
        const e = flatAt(p, [W / 2, H / 2, T]);
        expect(lum(e)).toBeCloseTo(1, 4);
        // auto white balance: the centre is neutral
        expect(e[0] / e[1]).toBeCloseTo(1, 3);
        expect(e[2] / e[1]).toBeCloseTo(1, 3);
        // collapsed key = what the shader gives the centre
        const ek = li.color.map((c, i) => c * li.intensity * li.dir[2] + li.ambientColor![i] * li.ambient);
        ek.forEach((v, c) => expect(v).toBeCloseTo(e[c], 4));
      }
    });

    it(`${id}: flat-white range within the unevenness cap, == 2 x cardUnevenness`, () => {
      for (const u of [0, 0.3, 0.6, 1]) {
        const l = presetLighting(id);
        l.rig.unevenness = u;
        const p = project(l, 'clean');
        const r = computeLight(p).rig!;
        const cap = falloffCap(p.lighting.rig!.key.kind, u); // owner U071: per kind of lamp (was 12 % for all)
        expect(r.flatRange).toBeLessThanOrEqual(cap + 1e-3);
        expect(r.flatRange).toBeLessThanOrEqual(r.physRange + 1e-6);
        // (4.2 % of the range = the old 0.005 of a 0.12 cap: a candle's seeded 4 % flicker is not in the readout)
        expect(Math.abs(r.flatRange - 2 * cardUnevenness(p.lighting, p.canvas))).toBeLessThan(Math.max(0.005, 0.042 * r.flatRange));
        // measured through the shader's own formula on a 9x9 grid (includes points between the fit grid)
        const { W, H, T } = cardMm(p);
        const ys: number[] = [];
        for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) ys.push(lum(flatAt(p, [(i / 8) * W, (j / 8) * H, T])));
        const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
        expect((Math.max(...ys) - Math.min(...ys)) / mean).toBeLessThanOrEqual(cap + 2e-3);
        // photo finish: the photographer's shade stays inside the cap
        const pp = project(l, 'photo');
        expect(computeLight(pp).rig!.flatRange).toBeLessThanOrEqual(cap + 1e-3);
      }
    });

    it(`${id}: envM * emit == col * a (the env map paints the rig lamps consistently)`, () => {
      const p = project(presetLighting(id), 'clean');
      const r = computeLight(p).rig!;
      for (let i = 0; i < r.n; i++) {
        const em = r.emit.subarray(i * 4, i * 4 + 3);
        for (let c = 0; c < 3; c++) {
          const v = r.envM[c] * em[0] + r.envM[3 + c] * em[1] + r.envM[6 + c] * em[2];
          expect(Math.max(0, v)).toBeCloseTo(r.col[i * 4 + c] * r.col[i * 4 + 3], 4);
        }
      }
    });
  }

  it('one source size sets the shadow penumbra and the highlight (RND-061), for every light kind and softness', () => {
    for (const kind of ['lamp', 'softbox', 'window', 'candle', 'fairy', 'fire', 'sun'] as const) {
      let last = 0;
      for (const soft of [0, 0.25, 0.5, 0.75, 1]) {
        const l = presetLighting('christmas-evening');
        l.rig.key.kind = kind;
        l.softness = soft;
        const r = computeLight(project(l, 'clean')).rig!;
        expect(Math.abs(Math.tan(r.shape[0]) - r.shadow.par[0])).toBeLessThan(1e-6);
        expect(r.shadow.par[0]).toBeGreaterThanOrEqual(last);
        if (kind !== 'candle' && kind !== 'fairy') expect(r.shadow.par[0]).toBeGreaterThanOrEqual(0.02 - 1e-7);
        expect(r.shadow.par[1]).toBeCloseTo(0.06 + 0.26 * soft, 6); // the edge ring keeps following the softness setting
        last = r.shadow.par[0];
      }
    }
  });

  it('the main light bounced off the walls keeps the ambient luminance and pulls its colour to the light', () => {
    const sh = Float32Array.from({ length: 27 }, (_, i) => (i < 3 ? [0.6, 1, 1.9][i] : 0.03 * ((i * 7) % 5) - 0.05));
    const out = withKeyBounce(sh, 2700);
    for (let i = 0; i < 9; i++) expect(lum([out[i * 3], out[i * 3 + 1], out[i * 3 + 2]])).toBeCloseTo(lum([sh[i * 3], sh[i * 3 + 1], sh[i * 3 + 2]]), 5);
    expect(out[2] / out[0]).toBeLessThan(sh[2] / sh[0]);
  });

  it('micro-tilt: seeded, at most 3 degrees, about 0.8 degrees on average, in every direction, none at beyond-human skill', () => {
    const deg = (t: number[]) => (Math.atan(Math.hypot(t[0], t[1])) * 180) / Math.PI;
    expect(pieceTilt(7, 'a')).toEqual(pieceTilt(7, 'a'));
    expect(deg(pieceTilt(7, 'a', 0))).toBe(0);
    const ts = Array.from({ length: 2000 }, (_, i) => pieceTilt(i, 'p' + (i % 5)));
    const d = ts.map(deg);
    expect(Math.max(...d)).toBeLessThanOrEqual(3 + 1e-9);
    expect(d.reduce((a, b) => a + b, 0) / d.length).toBeGreaterThan(0.7);
    expect(d.reduce((a, b) => a + b, 0) / d.length).toBeLessThan(0.9);
    for (const c of [0, 1]) expect(Math.abs(ts.reduce((a, t) => a + t[c], 0) / ts.length)).toBeLessThan(0.001);
  });

  it('a style only trims the shadow: +-20 % strength and softness, and 0 still turns it off', () => {
    expect(castShadowStrength(0)).toBe(0);
    expect(castShadowStrength(1)).toBe(1);
    expect(castShadowStrength(0.35)).toBeGreaterThan(0.8);
    expect(castShadowStrength(1, 0.5)).toBe(0.5);
    expect([castShadowSoftTrim(0), castShadowSoftTrim(1), castShadowSoftTrim(4)].map((v) => +v.toFixed(3))).toEqual([0.8, 1, 1.2]);
  });

  it('shadow slots: key + the first fill that casts; tints are per-channel fractions', () => {
    const p = project(presetLighting('christmas-evening'), 'clean');
    const r = computeLight(p).rig!;
    expect(r.shadow.n).toBeGreaterThanOrEqual(1);
    expect(r.shadow.n).toBeLessThanOrEqual(2);
    for (let i = 0; i < 3 * r.shadow.n; i++) {
      expect(r.shadow.tint[i]).toBeGreaterThanOrEqual(0);
      expect(r.shadow.tint[i]).toBeLessThanOrEqual(1);
    }
    // a warm key: its shadow removes more red than blue (the shadow reads cool)
    expect(r.shadow.tint[0]).toBeGreaterThan(r.shadow.tint[2]);
  });

  it('scan finish with a rig uses the scanner lamp', () => {
    const p = project(presetLighting('christmas-evening'), 'scan');
    const r = computeLight(p).rig!;
    expect(r.n).toBe(1);
    expect(r.envId).toBe('scanner');
    expect(r.occ[3]).toBe(0);
    expect(r.flatRange).toBeLessThanOrEqual(1e-3);
  });

  it('exposure rides in the colours; lightNorm stays 1', () => {
    const l = presetLighting('studio');
    l.rig.exposureEv = 1;
    const p = project(l, 'clean');
    const li = computeLight(p);
    expect(lightNorm(li)).toBeCloseTo(1, 6);
    const { W, H, T } = cardMm(p);
    expect(lum(flatAt(p, [W / 2, H / 2, T]))).toBeCloseTo(2, 4);
  });

  it('is memoised and deterministic per project id + seed', () => {
    const p = project(presetLighting('fireside'), 'photo', 'p_a');
    expect(computeLight(p)).toBe(computeLight(p));
    const q = project(presetLighting('fireside'), 'photo', 'p_b');
    expect(computeLight(q).rig!.emit).not.toEqual(computeLight(p).rig!.emit);
  });
});
