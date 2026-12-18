/**
 * CONTRACTS for the GPU side.
 *
 * Renderer (render/Renderer.ts) composites the card bottom-to-top into an accumulation
 * target at card resolution * scale:
 *   background card (+ optional table surface)
 *   for each visible layer, bottom -> top:
 *     image/text/shape layer: for each piece (in order):
 *        1. glue underlay      -> glue/gluePass.drawGlueUnderlay   (glue smear, beads, overspray on what's below)
 *        2. shadow             -> renderer (multiplies accumulation; height-aware using the height buffer)
 *        3. paper piece        -> renderer (paper shading, print model, edges, folds, lift) + writes height buffer
 *     tape layer               -> glue/gluePass.drawTapeLayer
 *     glue layer (brush)       -> glue/gluePass.drawGlueLayer
 *   finish pass (vignette, grain, scan/photo look) -> final texture
 *
 * The accumulation target has 2 colour attachments:
 *   0: RGBA8/RGBA16F colour (premultiplied alpha, opaque after the background)
 *   1: R16F/RGBA16F height (mm above the table) — written by paper pieces, read by shadows.
 * Passes that only colour must disable attachment 1 (target.bindDrawBuffers([true,false])).
 */
import type { EnvironmentId, GlueLayer, Layer, Project, ProjectStyle, TapeLayer } from '../model/types';
import type { BuiltLayer, BuiltPiece } from '../build/types';
import type { GLKit, Mat3, RenderTarget } from './glkit';

export interface RenderLayer {
  layer: Layer;
  /** Pieces (null for tape / glue layers). */
  built: BuiltLayer | null;
  /** Height (mm) of the surface this layer rests on, estimated from layers below it. */
  baseHeightMm: number;
  /** This layer's own elevation (mm) after the style's depthScale. */
  elevationMm: number;
  /** Layer-local build px -> canvas px affine. */
  layerMatrix: Mat3;
}

export interface RenderInput {
  project: Project;
  style: ProjectStyle;
  layers: RenderLayer[];
  /** Decoded background image (project.background.imageAssetId) or null. */
  backgroundImage: ImageBitmap | null;
}

/**
 * Ambient light of a room (environment), CONTRACT v1 section 6. Produced by ENVIRONMENT, consumed by
 * render/light.ts computeLight.
 */
export interface EnvAmbient {
  /**
   * 27 floats: 9 x rgb, FOLDED POLYNOMIAL SH9 of the room's irradiance/pi (no rig lamps), canvas axes (x right, y down, z up),
   * normalised so lum(E(up)) = 1:  e(n) = c0 + c1*y + c2*z + c3*x + c4*xy + c5*yz + c6*(3z^2-1) + c7*xz + c8*(x^2-y^2).
   */
  sh9: Float32Array;
  /** Raw luminance of E(up) in env units (lit white paper = 1); used for matte reflections. */
  avg: number;
  /** Radiance below the horizon (card/table), env units, linear rgb. */
  floor: [number, number, number];
}

/** GPU-ready light rig (CONTRACT v1 section 6). Built by render/light.ts (LIGHTS); ENVIRONMENT fills the env fields. */
export interface RigGpu {
  /** Active lights 1..4, key first. */
  n: number;
  /** 4 x vec4: xyz canvas mm (x right, y down, z up) if w = 1; unit direction towards the light if w = 0. */
  pos: Float32Array;
  /** 4 x vec4: rgb = flat irradiance at the card centre after camera M and exposure k; a = 1/L.z(centre). */
  col: Float32Array;
  /** 4 x vec4: D^2+a^2, a^2 (mm^2), 1/L.z(centre), tau   (directional: 1, 0, 1/L.z, 0). */
  fall: Float32Array;
  /** 4 x vec4: highlight half-angle rad, glow k, 0 disc / 1 rect, rect aspect w/h. */
  shape: Float32Array;
  /** 27: ambient SH9 (folded polynomial) x ambient x k x M. */
  sh: Float32Array;
  /** Photographer: centre mm xy, 1/(2 sigma^2) (1/mm^2), depth (0 = off). */
  occ: [number, number, number, number];
  /** 1: classic fake window panel in envRoom; 0 if the rig has a window-kind light or envOn. */
  roomWin: number;
  /** u_envGain: classic 1; rig = rig.reflection. */
  envGain: number;
  /** 4 x vec4: rgb = I*rgb(K)/lum(Ec) PRE-camera (env units); a = kind index in LIGHT_KINDS order. envM*emit.rgb == col.rgb*col.a */
  emit: Float32Array;
  /** 9, column-major mat3: env-unit radiance -> output = k*lum(Ec)*M. Identity for classic. */
  envM: Float32Array;
  /** lum of the pre-camera total flat irradiance at the centre. */
  lumEc: number;
  /** u_shRefl: LIGHTS ships 0; ENV sets lumEc*avg/ambient (0 if ambient < 1e-3). */
  shRefl: number;
  /** 0 classic/'plain' (LIGHTS ships 0 always); ENV sets 1 for rigs with a baked room. */
  envOn: number;
  /** 'plain' for classic. */
  envId: EnvironmentId;
  envYawRad: number;
  shadow: {
    n: number;
    /** 2 x vec4. */
    pos: Float32Array;
    /** 2 x vec4, x = penumbra slope. */
    par: Float32Array;
    /** 2 x vec3. */
    tint: Float32Array;
  };
  /** u_wb (photo, linear): classic lightColor(warmth)^-0.6/lum; rig 1,1,1 (the camera WB is in the light colours). */
  finishWb: [number, number, number];
  /** u_wbS (every mode, on the finished display values): classic 1,1,1; rig: gradeRgb(grade)^(1/2.2) (ENV). */
  finishWbS: [number, number, number];
  /** u_lampFalloff: classic 1, rig 0. */
  lampFalloff: number;
  /** ENV: true for scan finish with a rig (u_cam.z = 1e5); LIGHTS ships false. */
  orthoCamera: boolean;
  /** true = legacyRig (no project.lighting.rig). */
  classic: boolean;
  /** Diagnostics/tests. */
  k: number;
  tau: number;
  flatRange: number;
}

export interface LightInfo {
  /**
   * Unit vector pointing TOWARDS the light, in canvas space (x right, y down, z up out of the card).
   * For rigs this is the COLLAPSED key for single-lamp consumers (glue, present pass, envRoom,
   * glitter/scratch glints); for rigs lightNorm(li) == 1.
   */
  dir: [number, number, number];
  /** Linear RGB light colour (warmth applied). */
  color: [number, number, number];
  ambient: number;
  intensity: number;
  /** 0 hard .. 1 soft (shadow penumbra, specular spread). */
  softness: number;
  /** Fill colour for single-lamp consumers. Classic: ambientColor(warmth). */
  ambientColor?: [number, number, number];
  /** GPU light rig. Optional in the type; render/light.ts computeLight always fills it once LIGHTS lands. */
  rig?: RigGpu;
}

/** Everything a pass needs to draw into the accumulation target. */
export interface PassContext {
  gl: WebGL2RenderingContext;
  kit: GLKit;
  target: RenderTarget;
  /** Canvas px -> clip space (includes the render scale). Use: gl_Position = vec4((u_view * vec3(canvasPx,1)).xy, 0, 1). */
  view: Mat3;
  /** Render scale: target px per canvas px. */
  scale: number;
  /** Canvas px per mm. */
  pxPerMm: number;
  light: LightInfo;
  /** Height buffer texture (mm) of what has been drawn so far (read-only during colour passes). */
  heightTex: WebGLTexture;
  /** Size of the target in px. */
  targetSize: [number, number];
  style: ProjectStyle;
  project: Project;
  /** Shared 256x256 RGBA noise texture (repeat wrap): r,g,b,a independent value noise. */
  noiseTex: WebGLTexture;
  /**
   * Camera position in mm (canvas mm x, y; height z above the table) used for specular / view
   * vectors (the `u_cam` of the paper shaders). Filled by the renderer; passes should use it
   * instead of re-deriving it.
   */
  camera?: [number, number, number];
}

/** Textures of a piece, uploaded by the renderer. */
export interface PieceGpu {
  albedo: WebGLTexture;
  fields: WebGLTexture;
  glue: WebGLTexture | null;
  /** Piece texel (0..width, 0..height) -> canvas px. */
  matrix: Mat3;
  width: number;
  height: number;
}

/** Implemented by glue/gluePass.ts. */
export interface GluePassApi {
  /** Before the piece's shadow and paper: glue on the surface below (smears, beads, overspray). */
  drawGlueUnderlay(ctx: PassContext, piece: BuiltPiece, gpu: PieceGpu, layer: RenderLayer): void;
  /**
   * After the piece's paper pass: things on top of / straddling the piece edge
   * (auto tape pieces for 'tape-corners', glitter-glue beads, hot-glue blobs over the edge).
   */
  drawPieceOverlay(ctx: PassContext, piece: BuiltPiece, gpu: PieceGpu, layer: RenderLayer): void;
  drawTapeLayer(ctx: PassContext, layer: TapeLayer, rl: RenderLayer): void;
  drawGlueLayer(ctx: PassContext, layer: GlueLayer, rl: RenderLayer): void;
  /** Compile/prime the glue programs ahead of the first frame (Renderer.warmUp awaits it). */
  warmUp?(): Promise<void>;
  dispose(): void;
}
