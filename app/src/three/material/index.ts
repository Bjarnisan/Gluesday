/**
 * Paper materials for the 3D render modes (three.js r188, WebGLRenderer).
 *
 *   const m = createPaperMaterials({ paper, seed, sheetColor, albedo });
 *   mesh = new Mesh(geometry, [m.front, m.back, m.wall]);        // geometry groups 0, 1, 2
 *   if (m.shadow) mesh.customDepthMaterial = m.shadow;            // thin sheets cast a partial shadow
 *   m.dispose();                                                 // the textures you passed in stay yours
 *
 * Geometry attributes: position, normal, uv (0..1 into the albedo), aPaperMm (vec2: mm on the flat sheet, x along the grain;
 * walls: x along the cut, y depth from the front face), and aEdgeMm (float) only for torn edges (tornBandMm > 0). World unit = mm.
 *
 * COLOUR: colours and textures go in as sRGB (textures with colorSpace = SRGBColorSpace), shading is linear. A flat matte sheet
 * under uniform white light of radiance 1 comes out at its own colour. Tone mapping is the renderer's business.
 */
import { Color, FrontSide, MeshDepthMaterial, MeshPhysicalMaterial, NoColorSpace, SRGBColorSpace, Vector2, Vector3, Vector4 } from 'three';
import type { ColorRepresentation, IUniform, Texture } from 'three';
import type { PaperType, PrintModeId } from '../../model/types';
import { patchShader, tiles } from './glsl';
import { mulberry32 } from './noise';
import { paperPbr, type PaperPbr, type PaperPrint, type PaperSide } from './params';
import { disposePaperTextures, paperTextures } from './textures';

export { disposePaperTextures, paperPbr };
export type { PaperPbr, PaperPrint, PaperSide };

export interface PaperMaterialOptions {
  paper: PaperType;
  /** Offsets of the procedural detail, so two sheets never show the same patch. */
  seed: number;
  /** Colour of the unprinted sheet, cut core and back; default: the paper type's. three.js Color values are linear. */
  sheetColor?: ColorRepresentation;
  coreColor?: ColorRepresentation;
  backColor?: ColorRepresentation;
  /**
   * Printed face (alpha is ignored). SRGBColorSpace, flipY to match your uv. Meaning as in the flat renderer: with a print model
   * the picture is multiplied onto the sheet's colour (white = bare paper); with print 'none' it IS the colour of the sheet.
   */
  albedo?: Texture | null;
  /** Print on the back. It also ghosts through thin sheets. */
  backAlbedo?: Texture | null;
  /** resolvePrintMode(...) of the piece; default: the paper type's own. riso is drawn as a coarse halftone, posterize as 'none'. */
  print?: Exclude<PrintModeId, 'auto'>;
  thicknessMm?: number;
  /** Darkness of creases and slits, 0..1 in the red channel (BuiltPiece.fields B). */
  fields?: Texture | null;
  /** Width of the core-coloured band along a torn edge. */
  tornBandMm?: number;
  /** 0..1: how freely ambient light reaches the back of a thin sheet (0 = lying on something, 1 = held up). */
  backLight?: number;
  /** false: the environment map lights the gloss only (the renderer adds the soft light itself). Default true. */
  envDiffuse?: boolean;
  /** Air gap to what lies below a tissue or vellum sheet: it blurs what is seen through. */
  gapMm?: number;
}

export interface PaperMaterials {
  front: MeshPhysicalMaterial;
  back: MeshPhysicalMaterial;
  wall: MeshPhysicalMaterial;
  /** customDepthMaterial of thin sheets, null for opaque ones. */
  shadow: MeshDepthMaterial | null;
  dispose(): void;
}

function build(o: PaperMaterialOptions, side: PaperSide): MeshPhysicalMaterial {
  const p = paperPbr(o.paper, side, { thicknessMm: o.thicknessMm, print: side === 'front' ? o.print : undefined });
  const t = paperTextures();
  const color = (side === 'front' ? o.sheetColor : side === 'back' ? o.backColor : o.coreColor) ?? p.colorHex;
  const albedo = side === 'front' && o.print !== 'silhouette' ? o.albedo : side === 'back' ? o.backAlbedo : null;
  const other = side === 'front' ? o.backAlbedo : side === 'back' ? o.albedo : null;
  const r = mulberry32((o.seed ^ (side === 'front' ? 0 : side === 'back' ? 0x5bd1 : 0x2f0b)) >>> 0);
  const defines: Record<string, string> = {};
  const uniforms: Record<string, IUniform> = {
    pFibreTex: { value: t.fibre },
    pToothTex: { value: t.tooth },
    pFormTex: { value: t.form },
    pOffset: { value: new Vector4(r(), r(), r(), r()) },
    pFibre: { value: new Vector4(tiles.fibre(p.fibreScale), p.fibreSlope, p.fibreDiffuse, p.fibreCv) },
    pTooth: { value: new Vector4(tiles.tooth(p.toothMm), p.toothSlope, p.toothDiffuse, p.cavity) },
    pForm: { value: new Vector4(tiles.form(p.formMm), p.mottleCv, p.blotchCv, p.glossMottle) },
    pInclude: { value: new Vector4(p.lightFibres * 0.5, p.darkFlecks, p.grazing, p.coatSigmaUm > 0 && p.coatSigmaUm < 0.3 ? 0 : p.specular) },
    pFleckTint: { value: new Vector3(...p.fleckTint) },
    pCoat: { value: new Vector4(p.coatSigmaUm, p.peelSlope, tiles.tooth(p.peelMm), p.showThrough) },
    pSheetCol: { value: new Color(color) },
  };
  if (albedo) {
    defines.P_ALBEDO = '';
    uniforms.pAlbedo = { value: albedo };
    uniforms.pAlbedoUv = { value: new Vector4(albedo.offset.x, albedo.offset.y, albedo.repeat.x, albedo.repeat.y) };
    if (p.print !== 'none') {
      defines[p.print === 'halftone' || p.print === 'newsprint' ? 'P_SCREEN' : 'P_INK'] = '';
      if (p.print === 'photocopy') defines.P_COPY = '';
      uniforms.pInk = { value: new Vector4(p.inkAbsorption, p.inkFloor, 25.4 / p.lpi, p.dotGain) };
    }
  }
  if (other && p.transmittance > 0) {
    defines.P_BACKINK = '';
    uniforms.pBackAlbedo = { value: other };
  }
  if (p.transmittance > 0) {
    defines.P_THIN = '';
    uniforms.pThin = { value: new Vector4(p.transmittance, p.dyePower, p.transmissionCv, o.backLight ?? 0) };
    uniforms.pThickMm = { value: p.thicknessMm };
  }
  const see = p.seeThrough > 0 && side === 'front';
  if (see) {
    defines.P_SEE = '';
    // the partial shadow of the sheet (`shadow`) already dims the direct light below by T: do not count it twice
    uniforms.pSee = { value: new Vector2(p.seeThrough / (0.6 * p.transmittance + 0.4), p.thicknessMm + 0.3 * (o.gapMm ?? 0.1) + (o.paper.id === 'vellum' ? 0.15 : 0)) };
  }
  if (p.crumpleSlope > 0) {
    defines.P_CRUMPLE = '';
    uniforms.pCrumpleTex = { value: t.crumple };
    uniforms.pCrumple = { value: new Vector2(tiles.crumple(p.crumpleMm), p.crumpleSlope) };
  }
  if (p.flakeMm > 0) {
    defines.P_FLAKES = '';
    uniforms.pFlake = { value: new Vector2(p.flakeMm, 0.42) };
    uniforms.pFlakeCol = { value: new Color(color) };
  }
  if (o.envDiffuse === false) defines.P_NO_ENV_DIFFUSE = '';
  if (side === 'wall') {
    defines.P_WALL = '';
    uniforms.pWall = { value: new Vector2(p.thicknessMm, p.darkCore) };
  } else {
    if (o.fields) {
      defines.P_FIELDS = '';
      uniforms.pFields = { value: o.fields };
    }
    if (o.tornBandMm) {
      defines.P_TORN = '';
      const c = new Color(o.coreColor ?? o.paper.coreColor);
      uniforms.pTorn = { value: new Vector4(c.r, c.g, c.b, o.tornBandMm) };
    }
  }

  const m = new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: p.roughness,
    metalness: p.metalness,
    specularIntensity: p.specular,
    clearcoat: p.coatSigmaUm > 0 ? 1 : 0,
    clearcoatRoughness: p.coatRoughness,
    // three's transmission pass supplies what lies below; the mix itself is ours (glsl.ts FRAG_SEE)
    transmission: see ? 1 : 0,
    side: FrontSide,
  });
  m.name = `paper-${o.paper.id}-${side}`;
  m.defines = { ...m.defines, ...defines };
  m.userData.paperPbr = p;
  m.userData.paperUniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    patchShader(shader);
  };
  m.customProgramCacheKey = () => 'gluesday-paper-1';
  return m;
}

/** Depth material that lets a share T of the shadow map's texels through: with filtered shadows that is a shadow of density 1 - T. */
function shadowMaterial(T: number): MeshDepthMaterial {
  const m = new MeshDepthMaterial();
  m.name = 'paper-thin-shadow';
  m.onBeforeCompile = (s) => {
    s.uniforms.pT = { value: T };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float pT;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) < pT ) discard;');
  };
  m.customProgramCacheKey = () => 'gluesday-paper-shadow-1';
  return m;
}

export function createPaperMaterials(o: PaperMaterialOptions): PaperMaterials {
  if (o.albedo && o.albedo.colorSpace === NoColorSpace) o.albedo.colorSpace = SRGBColorSpace;
  if (o.backAlbedo && o.backAlbedo.colorSpace === NoColorSpace) o.backAlbedo.colorSpace = SRGBColorSpace;
  const front = build(o, 'front');
  const back = build(o, 'back');
  const wall = build(o, 'wall');
  const T = (front.userData.paperPbr as PaperPbr).transmittance;
  const shadow = T >= 0.3 ? shadowMaterial(T) : null;
  return {
    front,
    back,
    wall,
    shadow,
    dispose() {
      front.dispose();
      back.dispose();
      wall.dispose();
      shadow?.dispose();
    },
  };
}
