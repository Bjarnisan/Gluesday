/**
 * Capture planning (CAPTURE CONTRACT PART 6): the CapturePlan of a frame or export, the alignment / apron / tile
 * arithmetic of seam-free exports. Pure: no GL. OWNER: render agent.
 *
 * Coordinates: "frame px" = target px relative to the frame origin (layout.frameRect at the render scale), y down
 * (canvas orientation; GL row 0 is the frame's top row, see Renderer drawScene's view matrix).
 * Mip / pyramid levels are counted from the HALF-resolution 'lin' image: level 0 texel = 2 frame px, level L
 * texel = 2^(L+1) frame px. Every rendered origin and size is a multiple of alignPx, so every level's texel grid
 * has the same phase in every tile and in the viewport frame.
 */
import { beyondCard } from '../../model/cardShapes';
import type { CaptureProjectView, CaptureSettings, Project, TapeKind } from '../../model/types';
import { TAPE_RING_MAX_STEP_MM, edgeOcclusionTapeStepMm } from '../edgeOcclusion';
import { captureLighting, scannerBlur } from '../../model/capture';
import { captureLayout, captureRaster } from '../../model/captureLayout';
import type { CapturePlan, Tile } from '../contracts';
import { MARK_FLOATS, captureMarks } from './marks';
import { reachPx } from '../viewRegion';

// ---------------------------------------------------------------------------------------------- contract PART 6

/** [R2] alignPx = max(64, 2^(coarsest sampled level + 1)). */
export function alignFor(coarsestLevel: number): number {
  return Math.max(64, Math.pow(2, Math.max(0, Math.ceil(coarsestLevel)) + 1));
}

/**
 * [R2] apronPx = ceil(reachMm * pxPerMm * scale) + 3 * 2^(glowLevels+1) + 8, rounded UP to alignPx.
 * [RV10] `glowLevels` = the COARSEST level sampled per tile (lin mips or the fine pyramid levels; coarse glow levels
 * come from plan.globalGlow). The export ALWAYS renders the apron, even when one tile would do.
 */
export function apronFor(reachMm: number, pxPerMm: number, scale: number, glowLevels: number, alignPx: number): number {
  const a = Math.ceil(reachMm * pxPerMm * scale) + 3 * Math.pow(2, glowLevels + 1) + 8;
  return Math.ceil(a / alignPx) * alignPx;
}

/** [R2] Seam-free tiling: every rendered origin is a multiple of alignPx, so mip / pyramid phases agree across tiles. */
export function tileGrid(fullW: number, fullH: number, apronPx: number, alignPx: number, maxTile = 4096): Tile[] {
  const step = Math.floor((maxTile - 2 * apronPx) / alignPx) * alignPx;
  if (step < alignPx) throw new Error(`tileGrid: an apron of ${apronPx} px on both sides leaves no ${alignPx} px core in a ${maxTile} px tile (export scale too high for this GPU's texture size)`);
  const tiles: Tile[] = [];
  for (let y = 0; y < fullH; y += step) {
    for (let x = 0; x < fullW; x += step) {
      const w = Math.min(step, fullW - x);
      const h = Math.min(step, fullH - y);
      const rw = Math.ceil((w + 2 * apronPx) / alignPx) * alignPx;
      const rh = Math.ceil((h + 2 * apronPx) / alignPx) * alignPx;
      tiles.push({ x, y, w, h, rx: x - apronPx, ry: y - apronPx, rw, rh });
    }
  }
  return tiles;
}

// ---------------------------------------------------------------------------------------------- planning

/** Pyramid levels below the half-resolution image (P1..P5); P0 is the 'lin' image itself. */
export const GLOW_LEVELS = 5;
/** Coarsest level any optical pass samples (lin mips for the DOF gather, pyramid P5): alignPx = alignFor(5) = 64. */
export const COARSEST_LEVEL = 5;
/** Effective Gaussian sigma (frame px) of pyramid level l after the down13 / up9 chain: SIGMA_PER_TEXEL * texel. */
export const SIGMA_PER_TEXEL = 0.55;

/** [R14] Veiling glare of a camera: wide part (fraction per unit glow, sigma as a fraction of the frame width). */
export const GLOW_WIDE = { amount: 0.02, sigmaW: 0.015 } as const;
/** Near part of the glare (the lens's near-field flare around bright edges and foil). */
export const GLOW_NEAR = { amount: 0.004, sigmaW: 0.0025 } as const;
/** DOF: disc RADIUS at depthOfField 1 for a height difference >= DOF_REF_MM (2.5 % of the frame width, R10). */
export const DOF_RADIUS_W = 0.025;
export const DOF_REF_MM = 6;
/** Lens corner softness (legacy photo: smoothstep(0.85, 1.5, r) * 1.6 px at lens 0.3), px per unit lens. */
export const CORNER_SOFT_PX = 1.6 / 0.3;
/** Lateral chromatic aberration at the frame corner (fraction of the frame width per unit lens: 0.08 % at lens 1). */
export const CA_W = 0.0008;

/** Texel size (frame px) of half-res level l. */
export const levelTexel = (l: number): number => Math.pow(2, l + 1);

/** Options the Renderer passes: what kind of frame this plan is for. */
export interface PlanOptions {
  /** True for renderToPixels exports (the apron is always rendered). */
  export: boolean;
  /** True when the export is split into more than one tile (coarse glow from the whole-frame prepass). */
  tiled: boolean;
  /** Scale of the whole-frame glow prepass (tiled exports), see globalGlowScale. */
  globalScale?: number;
}

/** Frame long side of the glow prepass (RV10: <= 1024 px). */
export const GLOBAL_GLOW_LONG_PX = 1024;
export function globalGlowScale(frameLongCanvasPx: number, exportScale: number): number {
  return Math.min(exportScale, GLOBAL_GLOW_LONG_PX / Math.max(1, frameLongCanvasPx));
}

/** Sigma (frame px at scale s) of the glare parts for a frame of width frameWCanvas canvas px. */
export function glowSigmas(frameWCanvas: number, scale: number): { near: number; wide: number } {
  const w = frameWCanvas * scale;
  return { near: GLOW_NEAR.sigmaW * w, wide: GLOW_WIDE.sigmaW * w };
}

/** First pyramid level whose sigma exceeds the near glow's by enough that the near part has no weight there. */
export function nearFromLevel(sigmaNear: number): number {
  for (let l = 0; l <= GLOW_LEVELS; l++) if (SIGMA_PER_TEXEL * levelTexel(l) > 2.2 * sigmaNear) return Math.max(1, l);
  return GLOW_LEVELS + 1;
}

/**
 * [A5] Film halation (design 1.3): a red-orange skirt 1-3 % of the frame width carrying 0.04 * halation of all light,
 * no threshold; split into a near and a wide part, tinted HALATION_TINT (linear) in render-capture.
 */
export const HALATION_AMOUNT = 0.04;
export const HALATION_NEAR = { share: 0.4, sigmaW: 0.008 } as const;
export const HALATION_WIDE = { share: 0.6, sigmaW: 0.02 } as const;
export const HALATION_TINT: readonly [number, number, number] = [1, 0.35, 0.1];

/** [A6] Phone noise reduction (bilateral, design 1.2): sigma_s 0.6 mm and sigma_r 0.06 at processing 1. */
export const PHONE_NR_SIGMA_MM = 0.6;
export const PHONE_NR_SIGMA_R = 0.06;
/** [A6] Phone halos: unsharp radius 0.35 % of the frame width, amount 0.6 * processing. */
export const PHONE_SHARP_W = 0.0035;

/** [A6] Strength of the phone's noise reduction (0..1): processing, plus what a dim room forces on it. */
export function phoneNr(processing: number, lowLight: number): number {
  return Math.min(1, 0.85 * processing + 0.45 * lowLight);
}

/**
 * [A7] Photocopy (design 1.9): threshold t = 0.3 + 0.4 toner, half-width 0.12 (colour copier 0.2), a pre-threshold
 * perturbation of +-0.15 at a 0.12 mm cell (sd 0.087 = a uniform +-0.15; the grain texture's field), toner #151515
 * with +-15 % density noise, solids
 * wider than COPY_EDGE_MM losing COPY_EDGE_LOSS of their density in the middle, per generation x1.15 contrast and
 * +0.05 mm blur (sigma; applied analytically), colour copier saturation 1.25, paper white 254.
 */
export const COPY = {
  t0: 0.3, tPerToner: 0.4, w: 0.12, wColour: 0.2, noiseSd: 0.15 / Math.sqrt(3), cellMm: 0.12, coverSd: 0.15 / Math.sqrt(3),
  contrastPerGen: 1.15, satColour: 1.25,
} as const;
/**
 * R4: the colour copier's toners (sRGB 0-255, as printed on white): cyan, magenta, yellow; black is the B&W toner
 * #151515. Thresholds stay per channel (a low red lays cyan, a low green magenta, a low blue yellow) and the layers
 * filter the paper subtractively, so overlaps are toner colours (cyan + yellow a deep teal-green, cyan + magenta a
 * violet-blue), never sRGB primaries (critic R4: ref 09 early-color-copier has no C* >= 80 in the green / blue hues).
 */
export const COPY_TONERS: readonly (readonly [number, number, number])[] = [[0, 150, 215], [215, 20, 120], [250, 225, 0]];
/** A toner as a linear filter on paper white 254 (render-capture TONER_C / _M / _Y), floored (no zero to pow). */
export function copyTonerFilter(i: number): [number, number, number] {
  const w = Math.pow(254 / 255, 2.2);
  return COPY_TONERS[i].map((v) => Math.max(Math.pow(v / 255, 2.2) / w, 0.002)) as [number, number, number];
}
export const COPY_EDGE_MM = 3;
export const COPY_EDGE_LOSS = 0.15;
/** Generation blur sigma (mm): +0.05 mm per copy of a copy. */
export const copyGenBlurMm = (generations: number): number => 0.05 * Math.max(0, generations - 1);

/** Glare amount (linear fraction of all light) of a capture: 0 for modes without veiling glare. */
export function glowAmounts(c: CaptureSettings): { near: number; wide: number } {
  if (c.mode === 'camera') return { near: GLOW_NEAR.amount * c.camera.glow, wide: GLOW_WIDE.amount * c.camera.glow };
  if (c.mode === 'film') {
    const a = HALATION_AMOUNT * c.film.halation;
    return { near: HALATION_NEAR.share * a, wide: HALATION_WIDE.share * a };
  }
  return { near: 0, wide: 0 };
}

/**
 * Coarsest 'lin' mip the CoC gather samples for a blur radius of `radiusPx` target px (render-capture optics():
 * lod = clamp(log2(R / 4), 0, 5)). The apron must hold 3 texels of it beyond the reach (apronFor's level term).
 */
export function gatherLevel(radiusPx: number): number {
  return Math.min(COARSEST_LEVEL, Math.max(0, Math.ceil(Math.log2(Math.max(1, radiusPx) * 0.25))));
}

/** Largest per-tile neighbourhood (mm on the card) the optical chain reads for this capture (RV10). */
export function captureReachMm(c: CaptureSettings, frameWCanvas: number, pxPerMm: number): number {
  const wMm = frameWCanvas / pxPerMm;
  if (c.mode === 'camera') {
    const dof = DOF_RADIUS_W * wMm * c.camera.depthOfField;
    const lens = (CA_W * wMm + 2.5 / pxPerMm) * c.camera.lens; // CA + corner softness (px at scale 1 -> mm)
    const near = c.camera.glow > 0 ? 4 * GLOW_NEAR.sigmaW * wMm : 0;
    return Math.max(dof, lens, near) + 0.2;
  }
  if (c.mode === 'scanner') {
    const cap = scannerBlur(c.scanner.depthBlur).capMm; // the one scanner depth-blur formula (model/capture.ts)
    // [A7] photocopy: the generation blur and the solid-area (edge effect) box read further
    if (c.scanner.kind === 'photocopy') return Math.max(cap + 2 * copyGenBlurMm(c.scanner.generations), COPY_EDGE_MM) + 0.4;
    return cap + 0.4; // depth blur + unsharp / edge-aware taps
  }
  if (c.mode === 'phone') {
    // the bilateral's outer taps (1 sigma_s, read from a lin mip of texel ~ sigma_s / 1.5) and the halo's blur
    const nr = phoneNr(c.phone.processing, c.phone.lowLight);
    const sigma = PHONE_NR_SIGMA_MM * Math.max(nr, 0.25) * (1 + 0.5 * c.phone.lowLight);
    const halo = c.phone.processing > 0 ? 2 * PHONE_SHARP_W * wMm : 0;
    return Math.max(nr > 0 ? 2 * sigma : 0, halo) + 0.2;
  }
  // film: grain, stamp, leaks, border and vignette are per pixel (frame coordinates); halation is a pyramid level
  return 0;
}

/**
 * [W2] Reach (mm on the card) that the VIEW frame keeps round every visible pixel (docs/ZOOM_TEXTURES.md 3.2: a
 * per-scene value instead of the export's constant SCENE_REACH_MM): the capture's per-tile reach, plus the frost of a
 * translucent sheet only when the scene has one. Exports keep their conservative apron (apronFor with the constant).
 */
export function viewReachMm(captureReach: number, sceneTransmits: boolean, frostMm: number, sceneStagesMm = 0): number {
  // The scene stages (the frost of a sheet, the tape's tent over a raised piece, the edge-shadow ring) each read the scene
  // round a pixel; the export's one constant apron (SCENE_REACH_MM = 3.5 mm) covers the largest of them, not their sum, so the
  // view takes the largest too (W2c D3: an equal apron makes the view equal to the export). The capture reads on top of that.
  return Math.max(0, captureReach) + Math.max(sceneTransmits ? Math.max(0, frostMm) : 0, Math.max(0, sceneStagesMm));
}

/**
 * [U069] The tallest step of the scene for the edge-shadow ring's reach (edgeOcclusionSceneReach(hMax, soft)): the pieces' own steps,
 * and every tape strip (its kind's thickness + its largest lifted end + what it drapes over: the tallest piece) and every corner tape
 * of a piece (the style's roll, kind unknown on the CPU: the thickest, TAPE_RING_MAX_STEP_MM). The view plan and the export tile
 * apron take the ring's reach from this, so a crop edge never lacks the ring of a thick lifted tape.
 */
export function ringSceneStepMm(
  pieceStepsMm: readonly number[],
  tapes: ReadonlyArray<{ kind: TapeKind | number; liftMm: number }>,
  cornerTapeLiftsMm: readonly number[],
): number {
  let below = 0;
  for (const s of pieceStepsMm) if (s > below) below = s;
  let h = below;
  for (const t of tapes) h = Math.max(h, edgeOcclusionTapeStepMm(t.kind, t.liftMm, below));
  for (const l of cornerTapeLiftsMm) h = Math.max(h, TAPE_RING_MAX_STEP_MM + Math.max(l, 0) + below);
  return h;
}
/**
 * [W2c D3] How far (mm on the card) the tape layer's tent field (glue/gluePass.ts drawTape, a jump flood over the height steps)
 * drapes tape over a raised piece: measured at 0.84 to 1.06 mm at the view (an export apron of 158 px differed from a 1400 px one
 * by 8592 px, 200 px by the float floor, at S = 16), 1.2 mm with margin. Applies when the scene has a tape or glue layer.
 */
export const TAPE_TENT_REACH_MM = 1.2;

/**
 * [W2c D3] The view apron (target px a region keeps round the viewport) as a function of the region scale: the export's formula
 * (reach + 3 texels of the coarsest 'lin' mip the capture's gather reads + 8) without its rounding. The mip term follows the
 * blur (capture + frost) only: the tent and the edge-shadow ring read the scene at full resolution. Shared by the Renderer's
 * plan and the S_eff table of docs/ZOOM_TEXTURES.md Z18 (viewRegion.test.ts), so that the table is the plan's own numbers.
 */
export function viewApron(captureReach: number, sceneTransmits: boolean, frostMm: number, sceneStagesMm: number, pxPerMm: number): (scale: number) => number {
  const reachMm = viewReachMm(captureReach, sceneTransmits, frostMm, sceneStagesMm);
  const blurMm = viewReachMm(captureReach, sceneTransmits, frostMm);
  return (sc) => apronFor(reachMm, pxPerMm, sc, gatherLevel(reachPx(blurMm, pxPerMm, sc)), 1);
}

/**
 * [W2] The capture's reach (mm) round a pixel of a REGION whose glare comes from the whole-frame prepass (the view frame
 * and every export tile): captureReachMm without the camera's near-glare term, which that prepass serves for the whole
 * frame (the region never reads its own pyramid). Without a prepass it is captureReachMm itself.
 */
export function regionReachMm(c: CaptureSettings, frameWCanvas: number, pxPerMm: number, globalGlow: boolean): number {
  const own = globalGlow && c.mode === 'camera' && c.camera.glow > 0 ? { ...c, camera: { ...c.camera, glow: 0 } } : c;
  return captureReachMm(own, frameWCanvas, pxPerMm);
}

/**
 * The plan of one frame (viewport) or one export (all its tiles share it). `capture` is the RENDERABLE capture
 * (renderableCapture(resolveCapture(f), CAPTURE_CAPS.shipped)).
 */
export function planCapture(project: CaptureProjectView & Partial<Pick<Project, 'background' | 'layers'>>, capture: CaptureSettings, scale: number, displayScale: number, opts: PlanOptions): CapturePlan {
  const layout = captureLayout(project.canvas, project.finish, capture, beyondCard(project));
  const raster = captureRaster(layout, capture);
  const pxPerMm = project.canvas.dpi / 25.4;
  const frameW = layout.frameRect[2] - layout.frameRect[0];
  const g = glowAmounts(capture);
  const glow = g.near + g.wide > 0;
  const optical = capture.mode === 'camera' || capture.mode === 'scanner' || capture.mode === 'phone';
  const reachMm = raster ? 0 : captureReachMm(capture, frameW, pxPerMm);
  // [RV10] (as built) EVERY export with glare reads all glare levels from ONE whole-frame prepass, also when one
  // tile would do: then every tiling sees exactly the same glare (a per-tile near glare would differ between a
  // 1-tile and an n-tile export by the prepass's resampling). Tiles sample no pyramid level: glowLevels 0.
  // The viewport frame builds its own pyramid (all levels; no apron).
  const globalGlow = opts.export && glow ? { scale: opts.globalScale ?? globalGlowScale(Math.max(frameW, layout.frameRect[3] - layout.frameRect[1]), scale), fromLevel: 1 } : null;
  const alignPx = alignFor(COARSEST_LEVEL);
  const glowLevels = glow && !opts.export ? GLOW_LEVELS : 0;
  return {
    capture,
    layout,
    raster,
    linMips: optical || glow,
    glow,
    glowLevels,
    globalGlow,
    reachMm,
    alignPx,
    apronPx: raster ? 0 : apronFor(reachMm, pxPerMm, scale, Math.max(glowLevels, gatherLevel(reachMm * pxPerMm * scale)), alignPx),
    displayScale,
    lighting: captureLighting(capture),
    marks: captureMarks(capture, layout.frameRect, pxPerMm, Math.max(1, capture.seed)).length / MARK_FLOATS,
  };
}
