import { describe, expect, it } from 'vitest';
import {
  ENV_SH_RES,
  ambientFromRoomSH,
  cardFloor,
  envDir,
  envUV,
  evalFolded,
  foldSH,
  lampsFromRig,
  packBake,
  projectSH9,
  rotateYaw,
  dirOf,
  azOf,
  elementUpIrradiance,
} from '../environment';
import { ENVIRONMENT_DEFS, environmentDef } from '../environmentDefs';
import { computeLight, envYawRad, gradeRgb, kelvinToLinear, lightNorm } from '../light';
import { createProject } from '../../model/factory';
import { presetLighting } from '../../model/scene';
import { ENVIRONMENTS } from '../../model/sceneData';
import type { EnvAmbient } from '../contracts';
import type { Finish, Lighting, Project } from '../../model/types';

const lum = (v: ArrayLike<number>) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const D = Math.PI / 180;

function project(lighting: Lighting, mode: Finish['mode'] = 'clean', id = 'p_env'): Project {
  const p = createProject({ styleId: 'cartoon' });
  p.id = id;
  p.lighting = structuredClone(lighting);
  p.finish = { ...p.finish, mode, vignette: 0, grain: 0 };
  return p;
}

/** A res^2 hemi-oct "bake" of the radiance function f (sqrt(L/64) encoded RGBA, like the GPU). */
function bake(f: (d: number[]) => number[], res = ENV_SH_RES): Float32Array {
  const px = new Float32Array(res * res * 4);
  for (let j = 0; j < res; j++)
    for (let i = 0; i < res; i++) {
      const d = envDir((i + 0.5) / res, (j + 0.5) / res);
      const L = f(d);
      for (let c = 0; c < 3; c++) px[(j * res + i) * 4 + c] = Math.sqrt(Math.max(L[c], 0) / 64);
      px[(j * res + i) * 4 + 3] = 1;
    }
  return px;
}

/** CIE Lab of linear sRGB (D65). */
function lab(lin: number[]): [number, number, number] {
  const M = [
    [0.4124, 0.3576, 0.1805],
    [0.2126, 0.7152, 0.0722],
    [0.0193, 0.1192, 0.9505],
  ];
  const X = M.map((r) => r[0] * lin[0] + r[1] * lin[1] + r[2] * lin[2]);
  const W = [0.95047, 1, 1.08883];
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f(X[0] / W[0]), fy = f(X[1] / W[1]), fz = f(X[2] / W[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Which preset each room is authored for (its linkEmit is the linked light's emission there). */
const ROOM_PRESET: Record<string, string> = {
  studio: 'studio',
  'daylight-window': 'daylight-window',
  'warm-evening': 'warm-evening',
  'christmas-evening': 'christmas-evening',
  fireside: 'cosy-fireside',
  'kitchen-morning': 'kitchen-table',
  'snowy-daylight': 'snowy-day',
  candles: 'candlelight',
  scanner: 'scanner',
};

describe('hemi-octahedral map', () => {
  it('round-trips upper-hemisphere directions', () => {
    for (let k = 0; k < 200; k++) {
      const az = (k * 37.3) % 360, el = 1 + ((k * 13.7) % 88);
      const d = dirOf(az, el);
      const [u, v] = envUV(d);
      const e = envDir(u, v);
      expect(Math.hypot(e[0] - d[0], e[1] - d[1], e[2] - d[2])).toBeLessThan(1e-4);
    }
    // straight up is the centre, the horizon the border
    expect(envUV([0, 0, 1])).toEqual([0.5, 0.5]);
    const h = envUV([1, 0, 0]);
    expect(Math.max(Math.abs(h[0] - 0.5), Math.abs(h[1] - 0.5))).toBeCloseTo(0.5, 3);
  });

  it('texel solid angles sum to 2 pi (within 1 %)', () => {
    for (const res of [64, 256]) {
      let s = 0;
      for (let j = 0; j < res; j++)
        for (let i = 0; i < res; i++) {
          const sx = ((i + 0.5) / res) * 2 - 1, sy = ((j + 0.5) / res) * 2 - 1;
          const p0 = (sx + sy) / 2, p1 = (sx - sy) / 2, vz = 1 - Math.abs(p0) - Math.abs(p1);
          s += 2 / (res * res) / Math.hypot(p0, p1, vz) ** 3;
        }
      expect(Math.abs(s / (2 * Math.PI) - 1)).toBeLessThan(0.01);
    }
  });
});

describe('SH9', () => {
  it('a constant room gives the analytic constant-hemisphere SH (within 1 %)', () => {
    const sh = projectSH9(bake(() => [2, 1, 0.5]), ENV_SH_RES);
    // L00 = L Y00 2 pi, L10 = L 0.488603 pi, the others 0
    expect(sh[0] / (2 * 0.282095 * 2 * Math.PI)).toBeCloseTo(1, 2);
    expect(sh[6] / (2 * 0.488603 * Math.PI)).toBeCloseTo(1, 2);
    for (const b of [1, 3, 4, 5, 7, 8]) expect(Math.abs(sh[b * 3])).toBeLessThan(0.01 * sh[0]);
    // folded: irradiance / pi at an upward normal of a constant hemisphere = L (within ringing)
    const up = evalFolded(foldSH(sh), [0, 0, 1]);
    expect(up[0] / 2).toBeGreaterThan(0.9);
    expect(up[0] / 2).toBeLessThan(1.1);
  });

  it('rotateYaw matches the re-projected rotated room (within 2 %)', () => {
    const lobe = (c: number[], p: number) => (d: number[]) => {
      const k = Math.max(0, d[0] * c[0] + d[1] * c[1] + d[2] * c[2]) ** p;
      return [0.2 + 3 * k, 0.2 + 2 * k, 0.3 + k];
    };
    const c = dirOf(30, 35);
    const f = lobe(c, 8);
    const room = foldSH(projectSH9(bake(f), ENV_SH_RES));
    for (const psiDeg of [25, 90, -130]) {
      const psi = psiDeg * D;
      // world d -> room frame (the bake's dR)
      const g = (d: number[]) => f([Math.cos(psi) * d[0] - Math.sin(psi) * d[1], Math.sin(psi) * d[0] + Math.cos(psi) * d[1], d[2]]);
      const want = foldSH(projectSH9(bake(g), ENV_SH_RES));
      const got = Float64Array.from(room);
      rotateYaw(got, psi);
      const scale = lum(evalFolded(want, [0, 0, 1]));
      for (const n of [[0, 0, 1], dirOf(30 + psiDeg, 30), dirOf(120, 50), dirOf(-60, 20), [0.6, 0.6, Math.sqrt(0.28)]]) {
        const a = evalFolded(got, n), b = evalFolded(want, n);
        for (let ch = 0; ch < 3; ch++) expect(Math.abs(a[ch] - b[ch]) / scale).toBeLessThan(0.02);
      }
    }
  });

  it('the floor adds nothing to E(up); ambient is normalised and capped', () => {
    const sh = projectSH9(bake((d) => [0.5 + 2 * Math.max(d[0], 0), 0.5, 0.5]), ENV_SH_RES);
    const a = ambientFromRoomSH(sh, 0.4, [0, 0, 0]);
    const b = ambientFromRoomSH(sh, 0.4, [0.8, 0.6, 0.4]);
    expect(b.avg / a.avg).toBeCloseTo(1, 6);
    for (const amb of [a, b]) {
      expect(lum(evalFolded(amb.sh9, [0, 0, 1]))).toBeCloseTo(1, 5);
      const hz = Math.hypot(lum([amb.sh9[3], amb.sh9[4], amb.sh9[5]]), lum([amb.sh9[9], amb.sh9[10], amb.sh9[11]]));
      expect(hz).toBeLessThanOrEqual(0.354 + 1e-6);
    }
    // the floor shows facing down
    expect(lum(evalFolded(b.sh9, [0, 0, -1]))).toBeGreaterThan(lum(evalFolded(a.sh9, [0, 0, -1])));
  });
});

describe('grade', () => {
  it('kelvinToLinear(6500) is neutral, warmer below', () => {
    const w = kelvinToLinear(6500);
    for (const v of w) expect(v).toBeCloseTo(1, 6);
    const t = kelvinToLinear(3000);
    expect(t[0]).toBeGreaterThan(t[2]);
    expect(lum(t)).toBeCloseTo(1, 6);
  });

  it('gives the calibrated b* of white paper (albedo .85, within 0.3)', () => {
    const table: [number, number][] = [
      [0, 0],
      [0.1, 1.9],
      [0.2, 3.9],
      [-0.15, -7.7],
      [0.5, 9.6],
      [0.55, 10.5],
      [0.75, 14.3],
      [0.85, 16.2],
      [1, 19],
    ];
    for (const [g, b] of table) {
      const L = lab(gradeRgb(g).map((v) => 0.85 * v));
      expect(Math.abs(L[2] - b)).toBeLessThan(0.3);
      expect(Math.abs(L[0] - 93.9)).toBeLessThan(0.2); // luminance-preserving
      // Planckian hue (critic light-L3): warm whites stay cream, cool ones blue, never salmon / lilac
      expect(Math.abs(L[1])).toBeLessThan(g >= 0 ? 3.2 : 1.6);
      if (g >= 0.1) expect((Math.atan2(L[2], L[1]) * 180) / Math.PI).toBeGreaterThan(78);
      if (g <= -0.15) expect(L[1]).toBeLessThan(0.5);
    }
    // bounded: beyond the cap nothing changes
    expect(gradeRgb(3)).toEqual(gradeRgb(1));
  });
});

describe('room definitions', () => {
  it('cover every non-plain environment of the model, each with sane data', () => {
    for (const m of ENVIRONMENTS) {
      if (m.id === 'plain') {
        expect(environmentDef('plain')).toBeNull();
        continue;
      }
      const d = environmentDef(m.id)!;
      expect(d, m.id).toBeTruthy();
      expect(d.elements.length).toBeLessThanOrEqual(8);
      expect(d.elements.filter((e) => e.link).length).toBe(1);
      expect(!!d.dots).toBe(m.hasFairy);
      expect(d.linkEmit).toBeGreaterThan(0);
    }
  });

  it('linkEmit matches the linked light of the room preset (within 5 %)', () => {
    for (const [room, preset] of Object.entries(ROOM_PRESET)) {
      const p = project(presetLighting(preset));
      const r = computeLight(p).rig!;
      const def = ENVIRONMENT_DEFS[room as keyof typeof ENVIRONMENT_DEFS];
      const lamps = lampsFromRig(r, [p.canvas.widthPx / 2 / (p.canvas.dpi / 25.4), p.canvas.heightPx / 2 / (p.canvas.dpi / 25.4), 0.3]);
      const u = packBake(def, { lamps, yawRad: r.envYawRad, fairyLights: 1, palette: 'warm', photographer: false, forSH: false });
      const link = u.links.find((l) => l.element >= 0)!;
      expect(link.lamp, room).toBeGreaterThanOrEqual(0);
      const le = lum(lamps[link.lamp].emit);
      expect(Math.abs(le / def.linkEmit - 1), `${room}: lum(emit) ${le.toFixed(3)} vs linkEmit ${def.linkEmit}`).toBeLessThan(0.05);
    }
  });

  it('links by kind: kitchen-table links the window to the window fill, christmas-evening the shade to the key', () => {
    const kit = project(presetLighting('kitchen-table'));
    const rk = computeLight(kit).rig!;
    const lk = lampsFromRig(rk, [100, 70, 0.3]);
    const uk = packBake(ENVIRONMENT_DEFS['kitchen-morning'], { lamps: lk, yawRad: rk.envYawRad, fairyLights: 1, palette: 'warm', photographer: false, forSH: false });
    const wl = uk.links.find((l) => l.element === 0)!;
    expect(lk[wl.lamp].kind).toBe('window');
    expect(wl.lamp).toBeGreaterThan(0);

    const ce = project(presetLighting('christmas-evening'));
    const rc = computeLight(ce).rig!;
    const lc = lampsFromRig(rc, [100, 70, 0.3]);
    const uc = packBake(ENVIRONMENT_DEFS['christmas-evening'], { lamps: lc, yawRad: rc.envYawRad, fairyLights: 1, palette: 'multi', photographer: true, forSH: false });
    expect(uc.links.find((l) => l.element === 0)!.lamp).toBe(0);
    // the tree's lights follow the fairy-light fill's azimuth; that light gets no disc of its own
    const fi = lc.findIndex((l) => l.kind === 'fairy');
    expect(fi).toBeGreaterThan(0);
    expect(uc.links.find((l) => l.element < 0)!.lamp).toBe(fi);
    const treeAz = azOf([uc.dots[0], uc.dots[1], uc.dots[2]]);
    expect(Math.abs(((treeAz - azOf(lc[fi].dir) + 540) % 360) - 180)).toBeLessThan(0.01);
    expect(uc.nLamp).toBe(lc.length - 1);
    // multicolour bulbs in christmas-evening: the palette is not all one hue
    expect(Math.abs(uc.pal[0] - uc.pal[3])).toBeGreaterThan(0.5);
    expect(uc.photo).toBe(1);
    // the SH bake has neither lamps nor linked shapes nor dots
    const us = packBake(ENVIRONMENT_DEFS['christmas-evening'], { lamps: lc, yawRad: 1, fairyLights: 1, palette: 'multi', photographer: true, forSH: true });
    expect(us.nLamp).toBe(0);
    expect(us.nEl).toBe(ENVIRONMENT_DEFS['christmas-evening'].elements.length - 1);
    expect(us.dots[3]).toBe(0);
    expect(us.photo).toBe(0);
    expect(us.yaw).toBe(0);
  });

  it('christmas-evening dusk window is about 12 % of the room ambient (cool key shadows)', () => {
    const def = ENVIRONMENT_DEFS['christmas-evening'];
    const sh = projectSH9(
      bake((d) => {
        // the room alone, no shapes: the gradient walls / ceiling (approximation of room())
        const el = Math.asin(Math.min(Math.max(d[2], 0), 1));
        const sm = (a: number, b: number, x: number) => {
          const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
          return t * t * (3 - 2 * t);
        };
        const lo = [def.room.wallLo, def.room.wallHi, def.room.ceiling].map((r) => {
          const k = r.k!;
          const c = kelvinToLinear(k); // close enough for a share estimate
          return c.map((v) => v * r.L);
        });
        const w = lo[0].map((v, i) => v + (lo[1][i] - v) * sm(0, 0.7, el));
        return w.map((v, i) => v + (lo[2][i] - v) * sm(0.6, 1.25, el));
      }),
      ENV_SH_RES,
    );
    const roomUp = lum(evalFolded(foldSH(sh), [0, 0, 1]));
    let shapes = 0;
    def.elements.forEach((e) => {
      if (!e.link) shapes += lum(elementUpIrradiance(e));
    });
    const dusk = lum(elementUpIrradiance(def.elements[3]));
    const share = dusk / (roomUp + shapes);
    expect(share).toBeGreaterThan(0.06);
    expect(share).toBeLessThan(0.2);
  });
});

describe('computeRig with a room', () => {
  const flatEnv = (avg = 0.4): EnvAmbient => {
    const sh9 = new Float32Array(27);
    sh9[0] = sh9[1] = sh9[2] = 1; // e = 1 everywhere: neutral, lum(E(up)) = 1
    return { sh9, avg, floor: [0.5, 0.5, 0.5] };
  };

  it('switches the shaders to the baked room, keeps the lightNorm promise', () => {
    const p = project(presetLighting('christmas-evening'));
    const env = flatEnv();
    const li = computeLight(p, { env });
    const r = li.rig!;
    expect(r.envOn).toBe(1);
    expect(r.roomWin).toBe(0);
    expect(r.shRefl).toBeCloseTo((r.lumEc * env.avg) / p.lighting.ambient, 6);
    expect(r.finishWb).toEqual([1, 1, 1]);
    r.finishWbS.forEach((v, i) => expect(v).toBeCloseTo(Math.pow(gradeRgb(0.5)[i], 1 / 2.2), 6));
    expect(r.orthoCamera).toBe(false);
    expect(lightNorm(li)).toBeCloseTo(1, 6);
    // the emission (map units) does not depend on the room's ambient colour
    const r0 = computeLight(p).rig!;
    for (let i = 0; i < 16; i++) expect(r.emit[i]).toBeCloseTo(r0.emit[i], 3);
  });

  it("'plain' and classic stay off; the grade still applies to a plain rig", () => {
    const pl = presetLighting('christmas-evening');
    pl.rig.environmentId = 'plain';
    const r = computeLight(project(pl), { env: flatEnv() }).rig!;
    expect(r.envOn).toBe(0);
    expect(r.shRefl).toBe(0);
    expect(r.finishWbS[0]).toBeGreaterThan(1.03); // (Planckian: less red, more yellow than the old Helland tint)
    expect(r.finishWbS[2]).toBeLessThan(0.95);
    pl.rig.grade = 0;
    const r0 = computeLight(project(pl)).rig!;
    expect(r0.finishWb).toEqual([1, 1, 1]);
    r0.finishWbS.forEach((v) => expect(v).toBeCloseTo(1, 12));

    const classic = project({ ...presetLighting('studio'), rig: undefined } as Lighting);
    const rc = computeLight(classic).rig!;
    expect(rc.classic).toBe(true);
    expect(rc.envOn).toBe(0);
    expect(rc.finishWbS).toEqual([1, 1, 1]);
  });

  it('scan finish: the scanner room, aligned with the scanner lamp, orthographic camera', () => {
    const p = project(presetLighting('christmas-evening'), 'scan');
    const r = computeLight(p, { env: flatEnv() }).rig!;
    expect(r.envId).toBe('scanner');
    expect(r.orthoCamera).toBe(true);
    expect(envYawRad(p)).toBeCloseTo(-30 * D, 6);
    // the scanner band links to the scanner lamp, which sits at az 90
    const lamps = lampsFromRig(r, [100, 70, 0.3]);
    expect(azOf(lamps[0].dir)).toBeCloseTo(90, 0);
  });

  it('cardFloor: a white card under the whole light is ~1 env unit', () => {
    const p = project(presetLighting('christmas-evening'));
    const r = computeLight(p).rig!;
    const f = cardFloor(r, [1, 1, 1]);
    expect(lum(f)).toBeCloseTo(1, 3);
    // the illuminant is warm before the camera white balance
    expect(f[0]).toBeGreaterThan(f[2]);
  });
});
