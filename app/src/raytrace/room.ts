/**
 * The room that shiny things mirror: a picture of the upper hemisphere, for the sharp lobes only (shaders.ts). Matte paper is lit by the
 * nine smooth numbers as before. It is the room of the Light tab baked as the standard renderer bakes it (render/environment.ts), with
 * the card's lamps in it: a window where the main lamp is, in its colour and strength. 'Plain grey' has no room there, so it gets a
 * photographer's desk: window, ceiling lamp, walls and a dark side.
 */
import type { Project } from '../model/types';
import { AUTHOR_KEY_AZ } from '../model/sceneData';
import type { RigGpu } from '../render/contracts';
import { cameraFor } from '../render/Renderer';
import { ENV_MAX, lampsFromRig, packBake, type BakeInput } from '../render/environment';
import { environmentDef, type EnvironmentDef } from '../render/environmentDefs';
import type { GLKit, Program } from '../render/glkit';
import type { RtRoom } from './scene';

/** Side of the picture (hemi-octahedral, as render/environment.ts). */
const RES = 256;

/** The room of 'Plain grey'. Radiance in env units (lit white paper = 1); k = the colour of the walls under the main lamp. */
export function deskRoom(k: number): EnvironmentDef {
  return {
    id: 'studio',
    room: { ceiling: { k, L: 0.8 }, wallHi: { k, L: 0.5 }, wallLo: { k, L: 0.2 }, bounce: 0.6, clutter: 0.7 },
    elements: [
      // the window stands for the main lamp: its direction, colour and strength
      { kind: 'rect', link: ['lamp', 'softbox', 'window', 'sun', 'candle', 'fire', 'fairy'], az: 0, el: 45, w: 56, h: 44, round: 0.06, bars: [2, 2, 1.8], top: { k: 6500, L: 9 }, bottom: { k: 5800, L: 6 } },
      // a ceiling lamp beyond the card, off the vertical
      { kind: 'disc', az: 150, el: 68, r: 8, core: { k: 3800, L: 3.5 }, halo: 0.15, haloR: 14 },
      // the dark side: a doorway, a bookshelf
      { kind: 'rect', az: 180, el: 24, w: 90, h: 50, round: 0.1, top: { k, L: 0.04 }, bottom: { k, L: 0.02 } },
      { kind: 'rect', az: 95, el: 14, w: 50, h: 28, top: { k, L: 0.06 }, bottom: { k, L: 0.03 } },
    ],
    photographer: 0,
    lampGlow: 0.2,
    linkEmit: 0.8,
    linkK: 5000,
  };
}

/** The colour of the walls under a lamp of K kelvin (the standard renderer's 'plain' dome, render/light.ts). */
const wallKelvin = (K: number): number => Math.min(12000, Math.max(1800, 1e6 / (154 - 0.35 * (1e6 / Math.min(15000, Math.max(1000, K)) - 154))));

/** Env units -> the tracer's output: the camera's white balance and exposure (rig.envM, column-major), times the Reflections slider. */
export function toOutput(px: Float32Array, envM: ArrayLike<number>, gain: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(px.length);
  for (let i = 0; i < px.length; i += 4) {
    const x = px[i] * px[i] * ENV_MAX, y = px[i + 1] * px[i + 1] * ENV_MAX, z = px[i + 2] * px[i + 2] * ENV_MAX;
    for (let c = 0; c < 3; c++) out[i + c] = Math.max(0, envM[c] * x + envM[3 + c] * y + envM[6 + c] * z) * gain;
    out[i + 3] = 1;
  }
  return out;
}

export class RoomBaker {
  private key = '';
  private room: RtRoom | null = null;

  constructor(private kit: GLKit, private program: () => Program) {}

  get(project: Project, rig: RigGpu, cardThickMm: number): RtRoom {
    const s = project.lighting.rig;
    const dpmm = project.canvas.dpi / 25.4;
    const lamps = lampsFromRig(rig, [project.canvas.widthPx / dpmm / 2, project.canvas.heightPx / dpmm / 2, cardThickMm]);
    const def = (rig.envId !== 'plain' ? environmentDef(rig.envId) : null) ?? deskRoom(wallKelvin(s?.key.kelvin ?? 6500));
    // (classic cards have no room yaw: the desk's window still follows the lamp, it is linked to it)
    const yaw = rig.envId !== 'plain' || !lamps.length ? rig.envYawRad : Math.atan2(-lamps[0].dir[1], lamps[0].dir[0]) - (AUTHOR_KEY_AZ * Math.PI) / 180;
    // (no photographer: the straight-down picture is traced with parallel rays, so every flat mirror on the card would show the one
    // spot straight above, the phone)
    const inp = { lamps, yawRad: yaw, fairyLights: s?.fairyLights ?? 0, palette: s?.fairyPalette ?? 'warm', photographer: false, forSH: false } as const;
    // (a flatbed looks straight down everywhere)
    const eye: RtRoom['eye'] = rig.orthoCamera ? [0, 0, 0] : cameraFor(project);
    const key = JSON.stringify([def, inp, Array.from(rig.envM), rig.envGain, eye]);
    if (this.room && key === this.key) return this.room;
    const px = this.bake(def, inp);
    this.key = key;
    return (this.room = { size: RES, data: toOutput(px, rig.envM, rig.envGain), eye });
  }

  /** Only the room, without the lamps that light the card: for a photo, whose lamps are things of their own (photo/light.ts). */
  bare(project: Project, rig: RigGpu, yawRad: number, fallback: EnvironmentDef): RtRoom {
    const s = project.lighting.rig;
    const def = (rig.envId !== 'plain' ? environmentDef(rig.envId) : null) ?? fallback;
    const px = this.bake({ ...def, lampGlow: 0 }, { lamps: [], yawRad, fairyLights: s?.fairyLights ?? 0, palette: s?.fairyPalette ?? 'warm', photographer: false, forSH: false });
    return { size: RES, data: toOutput(px, rig.envM, 1), eye: [0, 0, 0] };
  }

  private bake(def: EnvironmentDef, inp: BakeInput): Float32Array {
    const u = packBake(def, inp);
    const { kit } = this, { gl } = kit;
    const float = kit.colorBufferFloat;
    const t = kit.target(RES, RES, [float ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    let px: Float32Array;
    try {
      t.bind();
      for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
      gl.colorMask(true, true, true, true);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      this.program().use()
        .f4v('u_el', u.el).i('u_nEl', u.nEl).f4v('u_dots', u.dots).f3v('u_pal', u.pal).f4v('u_lamp', u.lamp).i('u_nLamp', u.nLamp)
        .f('u_ceil', ...u.ceil).f('u_wallHi', ...u.wallHi).f('u_wallLo', ...u.wallLo).f('u_bounce', ...u.bounce)
        .f('u_clutter', u.clutter).f('u_yaw', u.yaw).f('u_photo', u.photo).f('u_res', RES);
      kit.drawQuad();
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      if (float) {
        px = new Float32Array(RES * RES * 4);
        gl.readPixels(0, 0, RES, RES, gl.RGBA, gl.FLOAT, px);
      } else {
        const b = new Uint8Array(RES * RES * 4);
        gl.readPixels(0, 0, RES, RES, gl.RGBA, gl.UNSIGNED_BYTE, b);
        px = Float32Array.from(b, (v) => v / 255);
      }
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      t.dispose();
    }
    return px;
  }
}
