/**
 * Room environment scenes (render/environment.ts). OWNER: ENVIRONMENT.
 *   env-map    the baked hemi-octahedral map of each room (straight up in the centre, the horizon on
 *              the border; tone-mapped), as the renderer bakes it for the room's preset: rig lamps
 *              painted in, fairy lights, photographer (photo=1). Params: rooms=<id,..>|all, level=<mip>,
 *              yaw=<deg> (default: the preset's), fairy=<0..1.5>, palette=warm|multi|cool, photo=0|1.
 *              Logs `ENVSTATS <room> ...` (SH ambient, directionality, cool share of the dusk window).
 *   env-perf   bake cost: N texture bakes per room (gl.finish), the SH bake + readback, VRAM.
 *              Logs `ENVPERF {...}`.
 *   env-rooms  a small card (glossy photo, foil, glitter, magazine, matte cardstock) in every room
 *              preset; finish=<clean|photo|scan> (default photo), presets=<id,..>.
 */
import type { SceneFn } from '../main';
import type { EnvironmentId, FairyPalette, PaperTypeId, Project } from '../../model/types';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { presetLighting, SCENE_PRESETS } from '../../model/scene';
import { ENVIRONMENTS } from '../../model/sceneData';
import { GLKit } from '../../render/glkit';
import { FULLSCREEN_VS } from '../../render/shaders/finish';
import { ENV_BAKE_FS, ENV_FILTER_FS } from '../../render/shaders/environment';
import { ENV_LEVELS, ENV_RES, ENV_SH_RES, EnvironmentMaps, elementUpIrradiance, evalFolded, foldSH, lampsFromRig } from '../../render/environment';
import { ENVIRONMENT_DEFS } from '../../render/environmentDefs';
import { computeLight, envYawRad } from '../../render/light';
import { ornamentPhoto, treePhoto } from '../testImages';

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
const lum = (v: ArrayLike<number>) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
/** CIE Lab (D65) of linear sRGB. */
function labOf(lin: number[]): number[] {
  const X = (0.4124 * lin[0] + 0.3576 * lin[1] + 0.1805 * lin[2]) / 0.95047;
  const Y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const Z = (0.0193 * lin[0] + 0.1192 * lin[1] + 0.9505 * lin[2]) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const log = (s: string) => {
  const el = document.getElementById('log');
  if (el) el.textContent += s + '\n';
  console.log(s);
};

function roomsOf(params: URLSearchParams): string[] {
  const r = params.get('rooms');
  const all: string[] = ENVIRONMENTS.map((e) => e.id).filter((id) => id !== 'plain');
  return !r || r === 'all' ? all : r.split(',').filter((id) => all.includes(id));
}

/** A private GL context with the two environment programs (the engine's context stays untouched). */
function envKit(): { kit: GLKit; env: EnvironmentMaps; canvas: HTMLCanvasElement } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false })!;
  const kit = new GLKit(gl);
  const env = new EnvironmentMaps(kit, (n) => kit.program(n, FULLSCREEN_VS, n === 'render-env-bake' ? ENV_BAKE_FS : ENV_FILTER_FS));
  return { kit, env, canvas };
}

/** The preset project of a room (the renderer's lamps / yaw for it). */
function roomProject(room: string, mode: Project['finish']['mode'] = 'photo'): Project {
  const p = createProject({ styleId: 'cartoon' });
  p.id = 'p0';
  const l = presetLighting(ROOM_PRESET[room] ?? 'christmas-evening');
  l.rig.environmentId = room as EnvironmentId;
  p.lighting = l;
  p.finish = { ...p.finish, mode, vignette: 0, grain: 0 };
  return p;
}

/** Reads one mip level of the env texture as decoded radiance (RGBA floats, env units). */
function readLevel(kit: GLKit, tex: WebGLTexture, level: number): { w: number; px: Float32Array } {
  const gl = kit.gl;
  const w = ENV_RES >> level;
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, level);
  let px: Float32Array;
  if (kit.colorBufferFloat) {
    px = new Float32Array(w * w * 4);
    gl.readPixels(0, 0, w, w, gl.RGBA, gl.FLOAT, px);
  } else {
    const u = new Uint8Array(w * w * 4);
    gl.readPixels(0, 0, w, w, gl.RGBA, gl.UNSIGNED_BYTE, u);
    px = Float32Array.from(u, (v) => v / 255);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  for (let i = 0; i < px.length; i++) if (i % 4 !== 3) px[i] = px[i] * px[i] * 64;
  return { w, px };
}

/** Tone-mapped picture of a decoded map (Reinhard on exposure 1.6: lit white paper ~ 0.6). */
async function mapFigure(label: string, w: number, px: Float32Array, size = 256): Promise<void> {
  const c = document.createElement('canvas');
  c.width = c.height = w;
  const g = c.getContext('2d')!;
  const im = g.createImageData(w, w);
  for (let j = 0; j < w; j++)
    for (let i = 0; i < w; i++) {
      const s = ((w - 1 - j) * w + i) * 4; // GL rows bottom-up
      const d = (j * w + i) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const x = px[s + ch] * 1.6;
        im.data[d + ch] = Math.round(255 * Math.pow(x / (1 + x), 1 / 2.2));
      }
      im.data[d + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  const big = document.createElement('canvas');
  big.width = big.height = size;
  const bg = big.getContext('2d')!;
  bg.imageSmoothingEnabled = w < size;
  bg.drawImage(c, 0, 0, size, size);
  const blob: Blob = await new Promise((res) => big.toBlob((b) => res(b!), 'image/png'));
  const fig = document.createElement('figure');
  fig.style.cssText = 'margin:0;color:#fff;font:13px sans-serif;display:inline-block;padding:6px';
  const img = document.createElement('img');
  img.src = URL.createObjectURL(blob);
  await img.decode();
  img.style.display = 'block';
  fig.appendChild(img);
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  fig.appendChild(cap);
  document.getElementById('stage')!.appendChild(fig);
}

/** Cool share: irradiance (up) of the room's dusk / night window over the room ambient's (SH, room alone). */
function coolShare(env: EnvironmentMaps, room: string): number {
  const def = ENVIRONMENT_DEFS[room as keyof typeof ENVIRONMENT_DEFS];
  const win = def.elements.find((e) => !e.link && e.kind === 'rect' && 'top' in e && (e.top.k ?? 0) >= 8000);
  if (!win) return 0;
  const up = lum(evalFolded(foldSH(env.roomSHOf(room as EnvironmentId)), [0, 0, 1]));
  return lum(elementUpIrradiance(win)) / Math.max(up, 1e-6);
}

export const scenes: Record<string, SceneFn> = {
  async 'env-map'(params) {
    const { kit, env } = envKit();
    const level = Math.max(0, Math.min(ENV_LEVELS - 1, parseInt(params.get('level') ?? '0', 10) || 0));
    for (const room of roomsOf(params)) {
      const p = roomProject(room, params.get('photo') === '0' ? 'clean' : 'photo');
      const r = computeLight(p).rig!;
      const rig = p.lighting.rig!;
      const yaw = params.has('yaw') ? (parseFloat(params.get('yaw')!) * Math.PI) / 180 : envYawRad(p);
      const C = [p.canvas.widthPx / 2 / (p.canvas.dpi / 25.4), p.canvas.heightPx / 2 / (p.canvas.dpi / 25.4), 0.3];
      env.update(
        room as EnvironmentId,
        lampsFromRig(r, C),
        yaw,
        params.has('fairy') ? parseFloat(params.get('fairy')!) : rig.fairyLights,
        (params.get('palette') as FairyPalette) ?? rig.fairyPalette,
        params.get('photo') !== '0' && rig.photographer,
      );
      const amb = env.ambient(room as EnvironmentId, yaw, [0.5, 0.5, 0.5]);
      const s = amb.sh9;
      const dirn = Math.hypot(lum([s[3], s[4], s[5]]), lum([s[9], s[10], s[11]]));
      const upC = evalFolded(s, [0, 0, 1]);
      // white paper (.85) lit vs in the key's umbra (ambient + fills), after the camera and the grade
      const rr = computeLight(p, { env: amb }).rig!;
      const sh = rr.sh;
      const ambOut = [sh[0] + sh[6] + 2 * sh[18], sh[1] + sh[7] + 2 * sh[19], sh[2] + sh[8] + 2 * sh[20]];
      const fills = [0, 1, 2].map((c) => {
        let e = 0;
        for (let i = 1; i < rr.n; i++) e += rr.col[i * 4 + c];
        return e;
      });
      const g = rr.finishWbS.map((v) => Math.pow(v, 2.2));
      const litE = [0, 1, 2].map((c) => (ambOut[c] + fills[c] + rr.col[c]) * g[c] * 0.85);
      const umbE = [0, 1, 2].map((c) => (ambOut[c] + fills[c]) * g[c] * 0.85);
      const ambE = [0, 1, 2].map((c) => ambOut[c] * g[c] * 0.85);
      const f3 = (v: number[]) => labOf(v).map((x) => x.toFixed(1)).join(',');
      log(
        `ENVSTATS ${room} avg ${amb.avg.toFixed(3)} up rgb ${upC.map((v) => v.toFixed(3)).join(',')} horiz-gradient ${(dirn * 100).toFixed(1)} % coolShare ${(coolShare(env, room) * 100).toFixed(1)} % bake ${env.stats.lastTexMs.toFixed(2)} ms (cpu) sh ${env.stats.lastShMs.toFixed(2)} ms` +
          ` | white Lab lit ${f3(litE)} key-umbra ${f3(umbE)} ambient-only ${f3(ambE)} (Y ${(lum(umbE) / lum(litE)).toFixed(2)})`,
      );
      const { w, px } = readLevel(kit, env.texture()!, level);
      await mapFigure(`${room} (preset ${ROOM_PRESET[room]}, mip ${level})`, w, px);
    }
    env.dispose();
    return [];
  },

  async 'env-perf'(params) {
    const { kit, env } = envKit();
    const gl = kit.gl;
    const n = Math.max(1, parseInt(params.get('n') ?? '12', 10) || 12);
    // compile both programs first (not part of the bake cost)
    kit.program('render-env-bake', FULLSCREEN_VS, ENV_BAKE_FS);
    kit.program('render-env-filter', FULLSCREEN_VS, ENV_FILTER_FS);
    const px = new Uint8Array(4);
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const out: Record<string, unknown> = {};
    for (const room of roomsOf(params)) {
      const p = roomProject(room);
      const r = computeLight(p).rig!;
      const lamps = lampsFromRig(r, [64, 89, 0.3]);
      // SH: bake + synchronous readback (once per room id)
      const t0 = performance.now();
      env.roomSHOf(room as EnvironmentId);
      const shMs = performance.now() - t0;
      const times: number[] = [];
      for (let i = 0; i < n; i++) {
        finish();
        const t1 = performance.now();
        env.update(room as EnvironmentId, lamps, envYawRad(p) + i * 1e-3, 1, 'multi', true); // new yaw: a real re-bake
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        finish();
        times.push(performance.now() - t1);
      }
      times.sort((a, b) => a - b);
      // per-frame cost with nothing changed: the key check only
      const t2 = performance.now();
      for (let i = 0; i < 100; i++) env.update(room as EnvironmentId, lamps, envYawRad(p) + (n - 1) * 1e-3, 1, 'multi', true);
      const idleMs = (performance.now() - t2) / 100;
      out[room] = { bakeMedianMs: +times[n >> 1].toFixed(2), bakeMinMs: +times[0].toFixed(2), shBakeReadMs: +shMs.toFixed(2), unchangedUpdateMs: +idleMs.toFixed(4) };
    }
    let bytes = 0;
    for (let i = 0; i < ENV_LEVELS; i++) bytes += (ENV_RES >> i) ** 2 * (kit.colorBufferFloat ? 8 : 4);
    const shBytes = ENV_SH_RES * ENV_SH_RES * (kit.colorBufferFloat ? 8 : 4);
    out.vramMB = +((bytes + shBytes) / (1024 * 1024)).toFixed(3);
    out.float = kit.colorBufferFloat;
    out.renderer = (() => {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/a';
    })();
    log('ENVPERF ' + JSON.stringify(out));
    env.dispose();
    return [];
  },

  async 'env-rooms'(params) {
    const out: { label: string; project: Project }[] = [];
    const want = params.get('presets')?.split(',') ?? SCENE_PRESETS.map((s) => s.id);
    const mode = (params.get('finish') as Project['finish']['mode'] | null) ?? 'photo';
    const tree = await treePhoto();
    const orn = await ornamentPhoto();
    for (const pre of SCENE_PRESETS) {
      if (!want.includes(pre.id)) continue;
      const p = createProject({ styleId: 'cartoon' });
      const DPI = 300;
      const mm = (v: number) => Math.round((v * DPI) / 25.4);
      p.canvas = { widthPx: mm(80), heightPx: mm(100), dpi: DPI, presetId: 'custom' };
      p.id = 'p0';
      for (const a of [tree.image, tree.mask, orn.image, orn.mask]) p.assets[a.id] = a;
      p.background = { ...p.background, color: params.get('bg') ?? '#f1ede4', paper: { ...p.background.paper, type: 'cardstock', tint: null } };
      const lighting = presetLighting(pre.id);
      p.lighting = lighting;
      p.finish = { ...p.finish, mode, vignette: 0.15, grain: 0.05, showSurface: false };
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      const put = (paper: PaperTypeId, shape: 'star' | 'circle' | 'heart' | 'rect', color: string, x: number, y: number, s: number, rot = 0) => {
        const l = createShapeLayer(p, shape, color);
        l.width = l.height = mm(s);
        l.transform = { ...l.transform, x: W * x, y: H * y, rotation: rot };
        l.look = { ...l.look, paper: { ...l.look.paper, type: paper, printMode: 'auto', wrinkle: paper === 'foil' ? 0.35 : 0.1 }, cut: { ...l.look.cut, tool: 'scissors', skill: 0.7, marginMm: 0 } };
        l.elevationMm = 0.3;
        p.layers.push(l);
      };
      const photo = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: null, crop: { x: 120, y: 120, w: 660, h: 660 }, fitFraction: 0.5 });
      photo.transform = { ...photo.transform, x: W * 0.3, y: H * 0.3, rotation: -0.04 };
      photo.look = { ...photo.look, paper: { ...photo.look.paper, type: 'glossy-photo', printMode: 'auto', wrinkle: 0.05 }, cut: { ...photo.look.cut, tool: 'knife', skill: 0.9, marginMm: 0 } };
      p.layers.push(photo);
      const mag = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.36, name: 'Bauble' });
      mag.transform = { ...mag.transform, x: W * 0.73, y: H * 0.3, rotation: 0.15 };
      mag.look = { ...mag.look, paper: { ...mag.look.paper, type: 'magazine', printMode: 'auto', wrinkle: 0.1 } };
      p.layers.push(mag);
      put('foil', 'star', '#d8d8d8', 0.24, 0.7, 30, 0.2);
      put('foil', 'circle', '#d6b25a', 0.5, 0.72, 20);
      put('glitter', 'heart', '#c8302c', 0.77, 0.7, 26, -0.15);
      put('cardstock', 'rect', '#f7f7f4', 0.5, 0.92, 14);
      const t = createTextLayer(p, pre.name.toUpperCase().slice(0, 12));
      t.sizeMm = 7;
      t.transform = { ...t.transform, x: W * 0.5, y: H * 0.53, rotation: 0 };
      p.layers.push(t);
      p.layers.forEach((l, i) => {
        l.id = `l${i}`;
        l.seed = i;
      });
      out.push({ label: `${pre.name} (${lighting.rig.environmentId}, grade ${lighting.rig.grade})`, project: p });
    }
    return out;
  },
};
