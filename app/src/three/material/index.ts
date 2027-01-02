/**
 * Paper materials for the 3D render modes (three.js r188, WebGLRenderer).
 *
 *   const m = createPaperMaterials({ paper, seed, sheetColor, albedo });
 *   mesh = new Mesh(geometry, [m.front, m.back, m.wall]);        // geometry groups 0, 1, 2
 *   if (m.shadow) mesh.customDepthMaterial = m.shadow;            // thin sheets cast a partial shadow
 *   m.dispose();                                                 // the textures you passed in stay yours
 *
 * Geometry attributes: position, normal, uv (0..1 into the albedo), aPaperMm (vec2: mm on the flat sheet, x along the grain;
 * walls: x along the cut, y depth from the front face), and aEdgeMm (float, mm to the cut edge) for torn or aged sheets. World unit = mm.
 *
 * SEE-THROUGH sheets (tissue, vellum) are drawn in the transparent queue: set renderOrder to the stacking order.
 *
 * COLOUR: colours and textures go in as sRGB (textures with colorSpace = SRGBColorSpace), shading is linear. A flat matte sheet
 * under uniform white light of radiance 1 comes out at its own colour. Tone mapping is the renderer's business.
 */
import { Color, FrontSide, MeshDepthMaterial, MeshPhysicalMaterial, NoBlending, NoColorSpace, SRGBColorSpace, Vector2, Vector3, Vector4 } from 'three';
import type { ColorRepresentation, IUniform, Texture } from 'three';
import type { PaperType, PrintModeId } from '../../model/types';
import type { SheetFolds } from '../../sheet/folds';
import { behindUniforms, copyBehind, disposeBehind } from './behind';
import { CHAR_SIDE } from './charSide';
import { patchShader, tiles } from './glsl';
export { CHAR_FACE_MM, CHAR_SIDE, charredSide } from './charSide';
import { mulberry32 } from './noise';
import { paperPbr, undyedPulp, type PaperPbr, type PaperPrint, type PaperSide } from './params';
import { FACES } from '../../sheet/foilRelief';
import { disposePaperTextures as disposeTextures, facesTexture, facetTexture, foldsTexture, ownTextures, paperTextures } from './textures';
import { drawnOnce, feltTone, paler3d, tileTone, warmSpecks } from './paperTiles';
import { FLOC_SUM, flocAmounts, flocTileMm } from '../../sheet/flocs';
import type { SheetNature } from '../../sheet/nature';
import { gainOf, getPaperSurface, paleness, whiteness } from '../../model/papers';

export { paperPbr };

/** Frees what all paper materials share. */
export function disposePaperTextures(): void {
  disposeTextures();
  disposeBehind();
}
let users = 0;
/**
 * A renderer that draws paper is there: the shared textures stay until the last of them is gone. (The one that makes the small pictures of the pages comes and
 * goes, and the card on screen had them made again each time, 1.4 s on the page.) Call what it returns when it goes.
 */
export function usePaperTextures(): () => void {
  let on = true;
  users++;
  return () => {
    if (on && !--users) disposePaperTextures();
    on = false;
  };
}
export type { PaperPbr, PaperPrint, PaperSide };

export interface PaperMaterialOptions {
  paper: PaperType;
  /** Offsets of the procedural detail, so two sheets never show the same patch. */
  seed: number;
  /** Stuck down flat all over, as a sticker is: it has none of the waves of a loose print, and shines evenly. */
  stuck?: true;
  /** Colour of the unprinted sheet, cut core and back; default: the paper type's. three.js Color values are linear. */
  sheetColor?: ColorRepresentation;
  coreColor?: ColorRepresentation;
  backColor?: ColorRepresentation;
  /** The sheet has its colour all through (default: the paper type's dyedThrough). */
  dyed?: boolean;
  /**
   * Printed face (alpha is ignored). SRGBColorSpace, flipY to match your uv. Meaning as in the flat renderer: with a print model
   * the picture is multiplied onto the sheet's colour (white = bare paper); with print 'none' it IS the colour of the sheet.
   */
  albedo?: Texture | null;
  /** Print on the back. It also ghosts through thin sheets. */
  backAlbedo?: Texture | null;
  /** resolvePrintMode(...) of the piece; default: the paper type's own. riso is drawn as a coarse halftone, posterize as 'none'. */
  print?: Exclude<PrintModeId, 'auto'>;
  /** Screen of the halftone-like print modes, lines per inch. */
  lpi?: number;
  /** 0..1: crumpled and flattened again; yellowed and faded (PaperParams). */
  wrinkle?: number;
  /** Foil with few large faces: how hard it was crumpled, 0..1 (SheetMaterial.faces). */
  faces?: number;
  /** Wrinkles that are folds (sheet/folds.ts); `wrinkle` is then 0. */
  folds?: SheetFolds;
  aging?: number;
  thicknessMm?: number;
  /** Darkness of creases and slits, 0..1 in the red channel (BuiltPiece.fields B). With `rawMm`: BuiltPiece.fields as they are. */
  fields?: Texture | null;
  /** `fields` holds all four channels, with distances in texels of this many mm. */
  rawMm?: number;
  /** Width of the core-coloured band along a torn edge. */
  tornBandMm?: number;
  /** 0..1: lip of a dull blade, its top face pushed down along the cut. */
  lip?: number;
  /** The drawn template line beside the cut (needs `rawMm`). */
  trace?: { widthMm: number; wanderMm: number; bias: number; marker: boolean } | null;
  burned?: boolean;
  /** 0..1: how freely ambient light reaches the back of a thin sheet (0 = lying on something, 1 = held up). */
  backLight?: number;
  /** false: the environment map lights the gloss only (the renderer adds the soft light itself). Default true. */
  envDiffuse?: boolean;
  /** What this sheet is like among others of its kind (sheet/nature.ts). */
  nature?: SheetNature;
  /** Finish.paperTexture: how strongly every paper shows its fibres and grain, 1 = like real paper. */
  texture?: number;
  /** Where its clouds lie (SheetMaterial.clouds). */
  clouds?: readonly [number, number, number];
  /** It is the card itself: nothing is seen through it, however thin it is. */
  whole?: boolean;
  /** Fire has eaten into it: its sides that lie inside its own outline (aEdgeMm, sidesFrom) are char. */
  charred?: boolean;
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

/** How much of the light that comes through a sheet its strands or flecks hold back. */
const STRAND_BLOCKS: Partial<Record<string, number>> = { washi: 0.45, recycled: 0.35, laid: 0.3 };

/** How a sticker that is stuck down leans on the whole, and the grain of the paper that comes through its film: how wide, mm, and how steep. By eye, beside our photos. */
const STUCK_LEAN = [85, 0.03] as const, STUCK_GRAIN = [0.32, 0.007] as const;

/** One tile of the large faces of foil, mm: smooth, and crumpled hard. */
const FACES_MM = [46, 32] as const;

function build(o: PaperMaterialOptions, side: PaperSide): MeshPhysicalMaterial {
  const own = new Color((o.dyed ? o.coreColor : o.sheetColor) ?? o.paper.baseColor);
  const pale = side === 'front' ? paleness(own.r, own.g, own.b) : undefined;
  const lum = 0.2126 * own.r + 0.7152 * own.g + 0.0722 * own.b;
  const p = paperPbr(o.paper, side, { thicknessMm: o.thicknessMm, print: side === 'front' ? o.print : undefined, lpi: o.lpi, wrinkle: o.wrinkle, pale, lum, nature: o.nature, texture: o.texture });
  const dyed = pale === undefined ? 0 : 1 - whiteness(pale);
  const t = paperTextures();
  // washi, crepe and recycled paper: their own strands, ridges and flecks
  // (the cut side of felt is the same mat as its face)
  const mat = o.paper.id === 'felt', ownTex = side === 'wall' && !mat ? null : ownTextures(o.paper.id, p.formMm);
  const color = (side === 'front' ? o.sheetColor : side === 'back' ? o.backColor : o.coreColor) ?? p.colorHex;
  const albedo = side === 'front' && o.print !== 'silhouette' ? o.albedo : side === 'back' ? o.backAlbedo : null;
  const other = side === 'front' ? o.backAlbedo : side === 'back' ? o.albedo : null;
  const r = mulberry32((o.seed ^ (side === 'front' ? 0 : side === 'back' ? 0x5bd1 : 0x2f0b)) >>> 0);
  // (a sheet of no known nature: as uneven as its kind, params.ts; the field's standard deviation is 0.36)
  const cloud = flocAmounts(o.nature && side !== 'wall' && p.metalness === 0 ? Math.max(FLOC_SUM * o.nature.share * (o.texture ?? 1), p.mottleCv / 0.36) : (p.mottleCv / 0.36) * (0.3 + 0.7 * dyed), [own.r, own.g, own.b], dyed);
  // (a felt has its fibres in its tile: the crossing ones of the shared texture lay over kraft like a net)
  const felt = ownTex ? feltTone(o.paper.id) * Math.min(2, Math.max(0, o.texture ?? 1)) : 0;
  const defines: Record<string, string> = {};
  const uniforms: Record<string, IUniform> = {
    pFibreTex: { value: t.fibre },
    pToothTex: { value: ownTex?.tooth ?? t.tooth },
    pFormTex: { value: ownTex?.form ?? t.form },
    pOffset: { value: new Vector4(r(), r(), r(), r()) },
    pFibre: { value: new Vector4(tiles.fibre(p.fibreScale), p.fibreSlope, p.fibreDiffuse, felt && undyedPulp(o.paper.id) ? 0 : p.fibreCv) },
    pTooth: { value: new Vector4(ownTex?.mm ?? tiles.tooth(p.toothMm), ownTex ? p.ownSlope : p.toothSlope, p.toothDiffuse, p.cavity) },
    pForm: { value: new Vector4(ownTex?.mm ?? tiles.form(p.formMm), felt, p.blotchCv, p.glossMottle) },
    pFloc: { value: new Vector4(flocTileMm(o.nature, getPaperSurface(o.paper.id).formMm), cloud.light, cloud.dye, o.clouds?.[0] ?? 1) },
    pFlocAt: { value: new Vector2(o.clouds?.[1] ?? 400 * r(), o.clouds?.[2] ?? 400 * r()) },
    pInclude: { value: new Vector4(p.lightFibres * 0.5, p.darkFlecks, p.grazing, p.coatSigmaUm > 0 && p.coatSigmaUm < 0.3 ? 0 : p.specular) },
    pFleckTint: { value: new Vector3(...p.fleckTint) },
    pCoat: { value: new Vector4(p.coatSigmaUm, p.peelSlope, tiles.tooth(p.peelMm), p.showThrough) },
    pSheetCol: { value: new Color(color) },
    // no two pieces are quite the same shade (as Renderer.setPaper)
    pShade: { value: new Vector2(1 + (r() - 0.5) * 0.036 * (pale === undefined ? 1 : gainOf(getPaperSurface(o.paper.id), lum, pale)) * dyed, p.specks) },
  };
  if (ownTex) {
    defines.P_OWN = (STRAND_BLOCKS[o.paper.id] ?? 0).toFixed(2);
    if (mat) defines.P_MAT = (1.4 * felt).toFixed(3);
    if (warmSpecks(o.paper.id)) defines.P_WARM = '';
    if (drawnOnce(o.paper.id)) defines.P_ONCE = '';
    const c = new Color(color);
    (uniforms.pShade.value as Vector2).x /= tileTone(o.paper.id, [c.r, c.g, c.b], p.fleckTint, 0.5 * p.lightFibres, p.darkFlecks, [0, 0], paler3d);
  }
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
  // (the card itself lies on a table: like the flat renderer, it shows its own colour, not the table's)
  const see = p.seeThrough && !o.whole;
  if (see) {
    defines.P_SEE = '';
    // the sheet's own shadow leaves T of the lamps and the sky, and the light bounced between the papers
    Object.assign(uniforms, behindUniforms);
    uniforms.pSee = { value: new Vector2(0.8 * p.transmittance + 0.2, p.thicknessMm + 0.3 * (o.gapMm ?? 0.1) + (o.paper.id === 'vellum' ? 0.15 : 0)) };
  }
  if (p.crumpleSlope > 0) {
    defines.P_CRUMPLE = '';
    uniforms.pCrumpleTex = { value: p.facets ? facetTexture(p.metalness > 0) : t.crumple };
    if (p.facets && p.metalness > 0) defines.P_FOIL = '';
    if (o.faces !== undefined && p.facets && p.metalness > 0) {
      // (the same program with another relief: few large faces, more and steeper ones where it was crumpled hard)
      const much = Math.min(1, Math.max(0, o.faces)), slope = paperPbr(o.paper, side).crumpleSlope;
      uniforms.pCrumpleTex = { value: facesTexture() };
      uniforms.pCrumple = { value: new Vector2(FACES_MM[0] + (FACES_MM[1] - FACES_MM[0]) * much, slope * (FACES.deep[0] + (FACES.deep[1] - FACES.deep[0]) * much)) };
    } else uniforms.pCrumple = { value: new Vector2(p.facets ? tiles.facets(p.crumpleMm) : tiles.crumple(p.crumpleMm), p.crumpleSlope) };
  }
  if (o.folds && side !== 'wall') {
    const f = o.folds;
    defines.P_FOLDS = '';
    if (f.marked) defines.P_FOLD_MARKS = '';
    uniforms.pFoldTex = { value: foldsTexture() };
    uniforms.pFoldAt = { value: new Vector4(...f.at) };
    uniforms.pFoldAmt = { value: new Vector3(f.slope, f.fine, f.torn) };
    uniforms.pFoldFrame = { value: new Vector4(f.centre[0], f.centre[1], Math.cos(f.grain), Math.sin(f.grain)) };
    uniforms.pFoldCore = { value: new Color(o.coreColor ?? o.paper.coreColor) };
  }
  if (p.waveSlope > 0 && o.stuck) {
    // (a sticker lies flat all over: one slow lean from side to side, and the grain of the paper it is stuck to)
    defines.P_STUCK = '';
    uniforms.pWave = { value: new Vector2(tiles.tooth(STUCK_LEAN[0]), STUCK_LEAN[1]) };
    uniforms.pGrain = { value: new Vector2(tiles.tooth(STUCK_GRAIN[0]), STUCK_GRAIN[1]) };
  } else if (p.waveSlope > 0) {
    defines.P_WAVE = '';
    uniforms.pWave = { value: new Vector2(tiles.tooth(18), p.waveSlope) };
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
  }
  if (o.charred) {
    // a side fire made is char, and so is all paper close to the fire (both faces, and the sides of it that fire did not make)
    defines.P_FIRE = '';
    if (side === 'wall') defines.P_CHAR = defines.P_EDGE = '';
    uniforms.pChar = { value: new Color(...CHAR_SIDE.colour) };
  }
  if (side !== 'wall') {
    if (o.fields) {
      defines.P_FIELDS = '';
      uniforms.pFields = { value: o.fields };
      if (o.rawMm) {
        defines.P_RAW = '';
        uniforms.pRawMm = { value: o.rawMm };
      }
      if (o.burned) defines.P_BURNED = '';
      if (o.rawMm && o.trace && side === 'front') {
        defines.P_TRACE = '';
        uniforms.pTrace = { value: new Vector4(o.trace.widthMm, o.trace.wanderMm, o.trace.bias, o.trace.marker ? 1 : 0) };
      }
    }
    const aging = Math.min(1, Math.max(0, o.aging ?? 0));
    const wrinkle = Math.min(1, Math.max(0, o.wrinkle ?? 0));
    const core = new Color(o.coreColor ?? o.paper.coreColor);
    if (aging > 0.001 || wrinkle > 0.001) {
      defines.P_WEAR = '';
      uniforms.pWear = { value: new Vector2(wrinkle, aging) };
      uniforms.pCoreCol = { value: core };
      if (aging > 0.001) defines.P_EDGE = '';
    }
    if (o.lip && side === 'front') {
      defines.P_LIP = defines.P_EDGE = '';
      uniforms.pLip = { value: new Vector2(Math.min(0.3, Math.max(0.1, 1.5 * p.thicknessMm)), o.lip) };
    }
    if (o.tornBandMm) {
      defines.P_TORN = defines.P_EDGE = '';
      if (o.dyed ?? o.paper.dyedThrough) defines.P_DYED = '';
      const c = core.clone();
      // dyed fibres pulled apart scatter more: a slightly paler fringe (dark paper stays dark)
      if (o.dyed ?? o.paper.dyedThrough) c.lerp(new Color(1, 1, 1), 0.16 * (0.45 + 0.55 * Math.min(1, (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 0.2)));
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
    side: FrontSide,
  });
  if (see) {
    // drawn after everything opaque, bottom to top, over a copy of what is there (behind.ts); it replaces the pixel, no blending
    m.transparent = true;
    m.blending = NoBlending;
    m.onBeforeRender = (gl) => copyBehind(gl);
  }
  m.name = `paper-${o.paper.id}-${side}`;
  m.defines = { ...m.defines, ...defines };
  m.userData.paperPbr = p;
  m.userData.paperUniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    patchShader(shader);
  };
  m.customProgramCacheKey = () => 'gluesday-paper-3';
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
