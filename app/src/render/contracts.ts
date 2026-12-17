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
import type { GlueLayer, Layer, Project, ProjectStyle, TapeLayer } from '../model/types';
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

export interface LightInfo {
  /** Unit vector pointing TOWARDS the light, in canvas space (x right, y down, z up out of the card). */
  dir: [number, number, number];
  /** Linear RGB light colour (warmth applied). */
  color: [number, number, number];
  ambient: number;
  intensity: number;
  /** 0 hard .. 1 soft (shadow penumbra, specular spread). */
  softness: number;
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
