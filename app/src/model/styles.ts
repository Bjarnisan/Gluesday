import type { Finish, Lighting, ProjectStyle } from './types';
import { STYLE_FINISH_EXTRA, STYLE_SCENES } from './sceneData';
import { presetLighting } from './scene';
import { DEFAULT_STYLE_ID, STYLE_SKILL } from './styleIds';

// The styles' captures (CAPTURE CONTRACT PART 5) live in model/captureStyles.ts (model/scene.ts needs them and this
// file imports model/scene.ts); re-exported here so style data is found in one place.
export {
  LEGACY_STYLE_FINISH,
  STYLE_CAPTURE,
  STYLE_CAPTURE_SPEC,
  cameraSectionValue,
  isCameraFromStyle,
  legacyStyleFinish,
  styleCapture,
  styleCaptureFor,
} from './captureStyles';
import { PAPER } from './paperColours';
export { DEFAULT_STYLE_ID, STYLE_IDS, STYLE_SKILL, type StyleId } from './styleIds';

/**
 * A style's render environment (the "Render" tab): its scene preset (model/sceneData STYLE_SCENES)
 * with the style's own main light (the lamp it had before scenes existed, so shadows look as
 * before), grade and unevenness. Never shared: createProject / applyStyle deep-copy it.
 */
function styleLighting(id: string): Lighting {
  const s = STYLE_SCENES[id];
  return presetLighting(s.preset, { azimuthDeg: s.az, elevationDeg: s.el, intensity: s.int, softness: s.soft, ambient: s.amb, grade: s.grade, unevenness: s.unevenness });
}

/**
 * A style's LEGACY camera (finish fields as before capture modes; equal to LEGACY_STYLE_FINISH, checked in
 * model/__tests__/capture.test.ts) plus its paper look: paper texture strength, handling marks and edge shadow. New cards get
 * the style's capture on top (model/factory.ts createProject: finishFor(styleCapture(id))).
 */
function styleFinish(id: string, f: Pick<Finish, 'mode' | 'vignette' | 'grain' | 'showSurface'>): Partial<Finish> {
  const [paperTexture, handling, edgeOcclusion, edgeFibres] = STYLE_FINISH_EXTRA[id];
  return { ...f, paperTexture, handling, edgeOcclusion, edgeFibres };
}

/**
 * Project styles. A style is a bundle of defaults; layers only store what the user
 * explicitly changed (layer.look), so switching style at any time re-skins the card.
 *
 * Values are tuned from the research in references/10-styles-collage-art/NOTES.md (plus
 * 01-scissors-cuts, 06-glue-adhesives, 09-print-halftone). The numbers that matter most:
 *  - Effective layer gap = elevationMm x depthScale (+ foam pads 2 x max(0.5, depthScale/2) mm,
 *    see engine/Engine.ts). Shadow boxes / tunnel books use 5-6 mm gaps; glued pieces ~0.
 *  - Shadow offset ~ gap x tan(light angle) -> a 45 degree light gives offset = gap.
 *  - placementJitter is the max random rotation (radians) of newly placed pieces:
 *    kindergarten +-10-20 degrees, ransom/zine +-5-15 degrees, neat work ~0.
 *  - Cut margins: kids 2-5 mm, careful cutting < 0.5 mm, die-cut scraps keep a ~1-2 mm white border.
 * Font ids come from fonts/registry.ts, UI themes from ui/theme/themes.ts.
 * OWNER: project/IO agent.
 */
/**
 * Bright papers for the diorama's navy card (#1d3557), for any occasion: every colour reads on it with a luminance
 * contrast of at least 3.
 */
const ON_NAVY = ['#f26b5b', '#f4a23a', '#f2d33c', '#f4efe2', '#4fbfae', '#e98fc4'];

/** The default Cut & Glue card's paper (sheet and colour). Neutral white (owner, 22 Dec: "Whiter, like the photo"; was the cream #f6f3ec). */
export const CARD_WHITE = '#f5f5f5';

export const STYLES: ProjectStyle[] = [
  {
    // The basic Gluesday activity and the DEFAULT style (DEFAULT_STYLE_ID): pictures printed at home on plain
    // paper, cut out with scissors by a Weekend crafter with a modest margin and glued flat onto a cardstock card
    // with a glue stick. No foam pads, only the thin contact shadow and slight lift of glued paper. Even daylight
    // and a sharp camera with only very subtle effects: it looks good with zero adjustments.
    id: 'cutglue',
    name: 'Cut & Glue',
    description: 'Pictures printed on plain paper, cut out with scissors and glued flat onto a card with a glue stick. Even daylight, sharp photo.',
    look: {
      cut: { tool: 'scissors', skill: STYLE_SKILL.cutglue, marginMm: 1.0, marginFill: 'source', fillHoles: 'auto', roughness: 0.12, seed: 1 },
      // a plain-paper home inkjet print (print path measured as sharp as the unprinted picture)
      paper: { type: 'printer', tint: null, printMode: 'inkjet', halftoneLpi: 150, wrinkle: 0.06, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.5, mess: 0.05, lift: 0.06 },
    },
    lookByKind: {
      // letters are cut from coloured paper, shapes from card
      text: { paper: { type: 'printer', printMode: 'none' }, cut: { marginMm: 0 } },
      shape: { paper: { type: 'cardstock', printMode: 'none' }, cut: { marginMm: 0 } },
    },
    // glued flat: 0.15 mm x 0.25, thin tight contact shadows
    depthScale: 0.25,
    defaultElevationMm: 0.15,
    shadowStrength: 0.5,
    shadowSoftness: 0.45,
    // about +-1.7 degrees: placed by hand
    placementJitter: 0.03,
    background: { paper: { type: 'cardstock', tint: CARD_WHITE, printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 }, color: CARD_WHITE, edge: 'clean', surface: 'wood' },
    lighting: styleLighting('cutglue'),
    finish: styleFinish('cutglue', { mode: 'photo', vignette: 0.12, grain: 0.08, showSurface: false }),
    fontId: 'snip-block',
    // every colour reads on the warm-white card (contrast >= 2.7): new shapes cycle the palette
    palette: [PAPER.red, '#1f7a4d', '#1d4e89', '#e07b00', PAPER.black, '#e86a92'],
    uiTheme: 'kraft',
  },
  {
    // Tunnel books / layered shadow boxes: 5-6 mm between planes, knife-cut card, thin
    // background slivers round printed figures, long soft 45-degree shadows.
    id: 'diorama',
    name: '2.5D Paper Diorama',
    description: 'Deep layered shadow box: thick card cut with a craft knife, every layer raised on foam pads, long soft shadows.',
    look: {
      cut: { tool: 'knife', skill: STYLE_SKILL.diorama, marginMm: 0.8, marginFill: 'source', fillHoles: 'auto', roughness: 0.08, seed: 1 },
      paper: { type: 'cardstock', tint: null, printMode: 'auto', halftoneLpi: 150, wrinkle: 0.02, aging: 0 },
      glue: { type: 'foam-pads', amount: 0.6, mess: 0, lift: 0.05 },
    },
    // 1 mm x 3 = 3 mm + 3 mm foam pads = ~6 mm per layer (tunnel-book spacing)
    depthScale: 3,
    defaultElevationMm: 1,
    shadowStrength: 0.95,
    shadowSoftness: 1.2,
    placementJitter: 0.01,
    background: { paper: { type: 'cardstock', tint: '#1d3557', printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 }, color: '#1d3557', edge: 'clean', surface: 'wood' },
    lighting: styleLighting('diorama'),
    finish: styleFinish('diorama', { mode: 'photo', vignette: 0.3, grain: 0.12, showSurface: false }),
    fontId: 'puffy-layered',
    palette: ON_NAVY,
    uiTheme: 'midnight',
  },
  {
    // South-Park-like cut-out cartoon: 4-6 flat colours per figure, construction paper with
    // little texture, pieces glued flat with a tight 1-2 px shadow, top light. Photos (a real
    // face on a paper body, like the show's photo cut-outs) are ordinary prints cut out close,
    // leaving a hair-thin white rim; flat colour comes from the construction-paper shapes, not
    // from a posterize filter (which reads as Photoshop, not paper).
    id: 'cartoon',
    name: 'Cut-out Cartoon',
    description: 'Flat construction-paper cartoon (think early cut-out animation): simple shapes, flat colours, photo faces cut out close, scissors, almost no depth.',
    look: {
      cut: { tool: 'scissors', skill: STYLE_SKILL.cartoon, marginMm: 0.4, marginFill: 'paper', fillHoles: 'auto', roughness: 0.15, seed: 1 },
      paper: { type: 'construction', tint: null, printMode: 'auto', halftoneLpi: 150, wrinkle: 0.05, aging: 0.1 },
      glue: { type: 'glue-stick', amount: 0.5, mess: 0.05, lift: 0.05 },
    },
    lookByKind: {
      // marginFill 'paper' on (red) construction paper would draw a red rim round every photo
      image: { paper: { type: 'matte-photo', printMode: 'auto', wrinkle: 0.03, aging: 0.05 } },
      text: { cut: { marginMm: 0 } },
      shape: { cut: { marginMm: 0 }, paper: { printMode: 'none' } },
    },
    depthScale: 0.25,
    defaultElevationMm: 0.2,
    shadowStrength: 0.5,
    shadowSoftness: 0.4,
    placementJitter: 0.02,
    background: { paper: { type: 'construction', tint: '#86b7dc', printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0.05 }, color: '#86b7dc', edge: 'clean', surface: 'none' },
    lighting: styleLighting('cartoon'),
    finish: styleFinish('cartoon', { mode: 'clean', vignette: 0.03, grain: 0.03, showSurface: false }),
    fontId: 'snip-block',
    palette: [PAPER.brightRed, PAPER.brightGreen, '#f4d35e', '#ffffff', PAPER.brightBlue, '#8d5524', '#f2c9a0', PAPER.black],
    uiTheme: 'construction',
  },
  {
    // Age 4-5: faceted scissor cuts (3-10 mm runs, 2-6 mm off the line), 2-5 mm margins,
    // pieces rotated +-10-20 degrees, glue-stick streaks and white-glue blobs, construction paper.
    id: 'kindergarten',
    name: 'Kindergarten Art Time',
    description: 'Wobbly safety scissors, far too much glue, construction paper, crooked placement and big uneven margins.',
    look: {
      cut: { tool: 'scissors', skill: STYLE_SKILL.kindergarten, marginMm: 4, marginFill: 'source', fillHoles: 'auto', roughness: 0.5, seed: 1 },
      paper: { type: 'printer', tint: null, printMode: 'inkjet', halftoneLpi: 150, wrinkle: 0.28, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.9, mess: 0.75, lift: 0.4 },
    },
    lookByKind: {
      text: { paper: { type: 'construction', printMode: 'none' }, cut: { marginMm: 0 } },
      // shapes are cut from construction paper and stuck down with puddles of white school glue
      shape: { paper: { type: 'construction', printMode: 'none' }, cut: { marginMm: 0 }, glue: { type: 'pva', amount: 0.75, mess: 0.6, lift: 0.3 } },
    },
    depthScale: 0.6,
    defaultElevationMm: 0.3,
    shadowStrength: 0.8,
    shadowSoftness: 0.8,
    // +-12 degrees
    placementJitter: 0.21,
    background: { paper: { type: 'construction', tint: PAPER.darkGreen, printMode: 'none', halftoneLpi: 150, wrinkle: 0.1, aging: 0 }, color: PAPER.darkGreen, edge: 'clean', surface: 'none' },
    lighting: styleLighting('kindergarten'),
    finish: styleFinish('kindergarten', { mode: 'photo', vignette: 0.2, grain: 0.12, showSurface: false }),
    fontId: 'kinder-wobble',
    palette: [PAPER.brightRed, PAPER.marigold, '#219ebc', PAPER.lime, PAPER.pink, '#ffffff'],
    uiTheme: 'construction',
  },
  {
    // Punk zine / ransom note: magazine and newsprint clippings with 0.5-2 mm slivers, letters
    // rotated +-5-15 degrees, coarse halftone, photocopy grit, tape instead of glue.
    id: 'zine',
    name: 'Punk Zine Collage',
    description: 'Magazine and newspaper clippings, ransom-note letters, coarse halftone and photocopy grit, tape everywhere.',
    look: {
      cut: { tool: 'scissors', skill: STYLE_SKILL.zine, marginMm: 1.2, marginFill: 'source', fillHoles: 'auto', roughness: 0.3, seed: 1 },
      paper: { type: 'magazine', tint: null, printMode: 'auto', halftoneLpi: 65, wrinkle: 0.15, aging: 0.1 },
      glue: { type: 'tape-corners', amount: 0.6, mess: 0.3, lift: 0.3 },
    },
    lookByKind: {
      // ransom letters are glued flat (tape across them hides the letters); tape is for pictures
      text: { paper: { type: 'newspaper' }, glue: { type: 'glue-stick', amount: 0.7, mess: 0.2, lift: 0.25 } },
      // halftone, not photocopy: a coloured shape stays visible (the photocopy toner flattened it away)
      shape: { paper: { type: 'printer', printMode: 'halftone' }, glue: { type: 'glue-stick', amount: 0.6, mess: 0.25, lift: 0.3 } },
    },
    depthScale: 0.5,
    defaultElevationMm: 0.2,
    shadowStrength: 0.7,
    shadowSoftness: 0.6,
    placementJitter: 0.1,
    background: { paper: { type: 'newspaper', tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0.1, aging: 0.3 }, color: '#e3ddcf', edge: 'torn', surface: 'none' },
    lighting: styleLighting('zine'),
    finish: styleFinish('zine', { mode: 'scan', vignette: 0.1, grain: 0.35, showSurface: false }),
    fontId: 'ransom',
    palette: [PAPER.black, PAPER.brightRed, '#f5f5f0', PAPER.brightYellow, '#e0e0e0', PAPER.hotPink],
    uiTheme: 'newsprint',
  },
  {
    // Scrapbook page: deckle-edged prints with 2-5 mm photo-mat borders, aged and inked,
    // rubber cement; embellishments popped up on 1-3 mm foam dots.
    id: 'scrapbook',
    name: 'Vintage Scrapbook',
    description: 'Aged photos with deckle edges and photo-mat borders, rubber cement, embellishments on foam dots, warm faded tones.',
    look: {
      cut: { tool: 'deckle', skill: STYLE_SKILL.scrapbook, marginMm: 3, marginFill: 'white', fillHoles: true, roughness: 0.1, seed: 1 },
      paper: { type: 'matte-photo', tint: null, printMode: 'auto', halftoneLpi: 150, wrinkle: 0.08, aging: 0.45 },
      glue: { type: 'rubber-cement', amount: 0.6, mess: 0.2, lift: 0.25 },
    },
    lookByKind: {
      shape: { cut: { tool: 'scissors', skill: 0.6, marginMm: 0 }, paper: { type: 'cardstock', printMode: 'none' }, glue: { type: 'foam-pads', amount: 0.5, mess: 0, lift: 0.1 } },
    },
    depthScale: 0.7,
    defaultElevationMm: 0.3,
    shadowStrength: 0.8,
    shadowSoftness: 0.9,
    placementJitter: 0.06,
    background: { paper: { type: 'kraft', tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0.1, aging: 0.4 }, color: '#b58a5a', edge: 'deckle', surface: 'linen' },
    lighting: styleLighting('scrapbook'),
    finish: styleFinish('scrapbook', { mode: 'photo', vignette: 0.35, grain: 0.2, showSurface: true }),
    fontId: 'torn-strip',
    palette: ['#7a1c22', '#2f4f3a', '#c9a227', '#efe6d2', '#5b3a29', '#9c6b4e'],
    uiTheme: 'kraft',
  },
  {
    // Victorian chromolithograph scraps: steel-die cut (clean edge, thin white core), ~1-2 mm
    // white border, gelatin gloss, embossed, pasted with a faint glue halo; ribbon banners.
    id: 'victorian',
    name: 'Victorian Scraps',
    description: 'Glossy die-cut chromolithograph scraps with neat white borders, ribbon banners, gold and deep reds on cream card.',
    look: {
      cut: { tool: 'laser', skill: STYLE_SKILL.victorian, marginMm: 1.4, marginFill: 'white', fillHoles: true, roughness: 0, seed: 1 },
      paper: { type: 'glossy-photo', tint: null, printMode: 'auto', halftoneLpi: 150, wrinkle: 0, aging: 0.25 },
      glue: { type: 'pva', amount: 0.5, mess: 0.08, lift: 0.08 },
    },
    depthScale: 0.9,
    defaultElevationMm: 0.35,
    shadowStrength: 0.85,
    shadowSoftness: 0.75,
    placementJitter: 0.04,
    background: { paper: { type: 'parchment', tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0.05, aging: 0.35 }, color: '#ecd9b0', edge: 'clean', surface: 'wood' },
    lighting: styleLighting('victorian'),
    finish: styleFinish('victorian', { mode: 'photo', vignette: 0.3, grain: 0.1, showSurface: false }),
    fontId: 'folded-ribbon',
    palette: ['#7a1c22', '#c9a227', '#1f4d2e', '#f2e6cc', '#3b2a4f', '#b8860b'],
    uiTheme: 'kraft',
  },
  {
    // Burned-edge kraft and parchment, twine-and-tape feel, low warm candle light.
    id: 'rustic',
    name: 'Burnt & Rustic',
    description: 'Burned-edge parchment on kraft card, twine-and-tape feel, warm low candle light.',
    look: {
      cut: { tool: 'burned', skill: STYLE_SKILL.rustic, marginMm: 4, marginFill: 'source', fillHoles: true, roughness: 0.3, seed: 1 },
      paper: { type: 'parchment', tint: null, printMode: 'auto', halftoneLpi: 150, wrinkle: 0.15, aging: 0.5 },
      glue: { type: 'pva', amount: 0.6, mess: 0.15, lift: 0.3 },
    },
    lookByKind: {
      // small shapes (stars, snowflakes, tags) are snipped from kraft-y paper with scissors: burning
      // right on their outline eats thin arms away, so the fire is kept for photos, sheets and letters
      shape: { cut: { tool: 'scissors', skill: 0.485, roughness: 0.2 }, paper: { wrinkle: 0.1, aging: 0.35 } },
    },
    depthScale: 1.2,
    defaultElevationMm: 0.4,
    shadowStrength: 0.9,
    shadowSoftness: 0.9,
    placementJitter: 0.05,
    background: { paper: { type: 'kraft', tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0.1, aging: 0.3 }, color: '#b58a5a', edge: 'torn', surface: 'wood' },
    lighting: styleLighting('rustic'),
    finish: styleFinish('rustic', { mode: 'photo', vignette: 0.45, grain: 0.2, showSurface: true }),
    fontId: 'burnt-serif',
    palette: ['#5b3a29', '#7a1c22', '#2f4f3a', '#efe6d2', '#c9a227'],
    uiTheme: 'kraft',
  },
  {
    // After Matisse's gouache cut-outs: sheets painted first, then "drawn with scissors" in long
    // smooth curves; flat colour, no margins, edges lift a little, white ground, daylight.
    id: 'matisse',
    name: 'Painted Paper Cut-outs',
    description: 'Gouache-painted sheets cut freehand with big scissors (after Matisse): bold flat shapes, smooth curves, a white ground.',
    look: {
      cut: { tool: 'scissors', skill: STYLE_SKILL.matisse, marginMm: 0, marginFill: 'paper', fillHoles: 'auto', roughness: 0.05, seed: 1 },
      // photos print softly into the cotton paper (inkjet); the flat colour is in the painted shapes
      paper: { type: 'watercolor', tint: null, printMode: 'auto', halftoneLpi: 150, wrinkle: 0.06, aging: 0.12 },
      glue: { type: 'pva', amount: 0.4, mess: 0, lift: 0.15 },
    },
    lookByKind: {
      shape: { paper: { printMode: 'none' } },
    },
    depthScale: 0.3,
    defaultElevationMm: 0.2,
    shadowStrength: 0.55,
    shadowSoftness: 0.6,
    placementJitter: 0.06,
    background: { paper: { type: 'watercolor', tint: '#f5f1e6', printMode: 'none', halftoneLpi: 150, wrinkle: 0.03, aging: 0.1 }, color: '#f5f1e6', edge: 'clean', surface: 'none' },
    lighting: styleLighting('matisse'),
    finish: styleFinish('matisse', { mode: 'photo', vignette: 0.1, grain: 0.06, showSurface: false }),
    fontId: 'snip-block',
    palette: [PAPER.ultramarine, PAPER.matisseRed, '#f2c230', '#2e8b57', '#f08a4b', PAPER.black, '#f7a6c1'],
    uiTheme: 'construction',
  },
  {
    // Scherenschnitt / shadow-puppet silhouettes: black paper cut with a fine knife, fine
    // protrusions kept, holes cut out (paper lace), mounted flat on cream card. Anything printed
    // on black paper reads as black, so every photo cut-out becomes a crisp silhouette.
    id: 'silhouette',
    name: 'Silhouette Papercut',
    description: 'Black paper cut with a fine knife (Scherenschnitt / shadow-puppet look): every photo cut-out becomes a crisp silhouette on cream card.',
    look: {
      cut: { tool: 'knife', skill: STYLE_SKILL.silhouette, marginMm: 0, marginFill: 'paper', fillHoles: false, roughness: 0.02, seed: 1 },
      // 'silhouette' print mode: the picture is not printed at all; the piece is the plain black
      // paper cut to the subject's outline. (printMode 'none' would NOT do: for photos the renderer
      // then shows the plain photo.)
      paper: { type: 'construction', tint: PAPER.black, printMode: 'silhouette', halftoneLpi: 150, wrinkle: 0.02, aging: 0 },
      glue: { type: 'pva', amount: 0.6, mess: 0, lift: 0.03 },
    },
    lookByKind: {
      // lettering is cut from paper of its own colour (near-black by default, see the palette), so
      // a red letter still comes out red (fonts/common silhouetteLook)
      text: { paper: { printMode: 'none' } },
      // shapes are plain paper cut to the outline: 'silhouette', so a shape filled with a picture
      // shows the black paper, never the photo ('none' printed the picture onto it)
      shape: { paper: { printMode: 'silhouette' } },
    },
    depthScale: 0.25,
    defaultElevationMm: 0.15,
    shadowStrength: 0.45,
    shadowSoftness: 0.5,
    placementJitter: 0,
    background: { paper: { type: 'cardstock', tint: '#f1e9d6', printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0.15 }, color: '#f1e9d6', edge: 'clean', surface: 'none' },
    lighting: styleLighting('silhouette'),
    finish: styleFinish('silhouette', { mode: 'scan', vignette: 0.05, grain: 0.05, showSurface: false }),
    fontId: 'stencil-cut',
    // three near-blacks first (new lettering alternates them: cut from different black sheets).
    // Every colour reads on the cream card with a luminance contrast >= 3: antique gold #a07c14
    // (3.2; the bright gold was 2.0) and sepia #5b3a29 instead of cream (1.0: invisible on cream).
    palette: [PAPER.black1, PAPER.black2, PAPER.black3, '#8b1e24', '#a07c14', '#5b3a29', '#1d3557'],
    uiTheme: 'newsprint',
  },
  {
    // Picture-book tissue collage: painted tissue (17-20 gsm) is translucent, so overlaps
    // darken and mix; brushed-on paste wrinkles it; bright textured colour on white.
    id: 'tissue',
    name: 'Painted Tissue Collage',
    description: 'Hand-painted tissue paper, picture-book style: translucent layers that darken where they overlap, wet-glue wrinkles, bright textured colour.',
    look: {
      cut: { tool: 'scissors', skill: STYLE_SKILL.tissue, marginMm: 0, marginFill: 'paper', fillHoles: 'auto', roughness: 0.25, seed: 1 },
      // white tissue (the colour comes from the paint/print, not from dyed tissue)
      paper: { type: 'tissue', tint: '#f7f3ec', printMode: 'inkjet', halftoneLpi: 150, wrinkle: 0.35, aging: 0 },
      glue: { type: 'pva', amount: 0.9, mess: 0.15, lift: 0.02 },
    },
    lookByKind: {
      shape: { paper: { printMode: 'none' } },
    },
    depthScale: 0.15,
    defaultElevationMm: 0.1,
    shadowStrength: 0.35,
    shadowSoftness: 0.5,
    placementJitter: 0.05,
    // this card is scanned, and a scan clips whatever is brighter than SCAN_WHITE (render/capture/toneLut.ts): the sheet stays just
    // below it, or its tooth is lost
    background: { paper: { type: 'watercolor', tint: '#ece8de', printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 }, color: '#ece8de', edge: 'clean', surface: 'none' },
    lighting: styleLighting('tissue'),
    finish: styleFinish('tissue', { mode: 'scan', vignette: 0.04, grain: 0.1, showSurface: false }),
    fontId: 'torn-strip',
    palette: [PAPER.tissueRed, '#f49d37', '#1b98e0', PAPER.tissueGreen, '#f6d55c', '#6a4c93'],
    uiTheme: 'construction',
  },
];

/** The style with this id; unknown ids give the default style (DEFAULT_STYLE_ID, first in STYLES). */
export function getStyle(id: string): ProjectStyle {
  return STYLES.find((s) => s.id === id) ?? STYLES.find((s) => s.id === DEFAULT_STYLE_ID) ?? STYLES[0];
}

const sameColors = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((c, i) => c.toLowerCase() === b[i]?.toLowerCase());

/** WCAG relative luminance of a #rrggbb colour (as model/__tests__/scene.test.ts). */
function relLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return 0;
  const lin = (x: string) => {
    const c = parseInt(x, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]);
}
/** WCAG contrast ratio of two #rrggbb colours (1..21). */
export function colourContrast(a: string, b: string): number {
  const x = relLuminance(a);
  const y = relLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** How many colours the Letter colours panel's "Style" preset takes (letteringPalette(style, 4)). */
export const LETTERING_PRESET_COLOURS = 4;

/**
 * The colours new lettering takes (createTextLayer): palette colours with contrast >= 3 against the card, in palette
 * order; then >= 2; then the rest by contrast. WCAG relative luminance, as scene.test.ts. The palette ORDER itself is
 * left alone (thumbnails, the style gallery and tape colours pick colours by index).
 */
export function letteringPalette(style: Pick<ProjectStyle, 'palette' | 'background'>, n = 3): string[] {
  const card = style.background.color ?? '#ffffff';
  const pal = style.palette;
  const out: string[] = [];
  for (const min of [3, 2]) {
    for (const c of pal) if (out.length < n && !out.includes(c) && colourContrast(c, card) >= min) out.push(c);
  }
  const rest = pal.filter((c) => !out.includes(c)).sort((a, b) => colourContrast(b, card) - colourContrast(a, card));
  while (out.length < n && rest.length) out.push(rest.shift()!);
  return out;
}

/**
 * Palettes styles had before their colours were raised for contrast (2.5D Diorama, Silhouette).
 * Lettering of cards made then still carries them; it is the style's palette all the same, so it
 * follows a style switch exactly as it did (critic light-L2).
 */
export const LEGACY_PALETTES: Record<string, readonly string[][]> = {
  diorama: [['#b3202a', '#1f6b3a', '#e8b23a', '#f4efe2', '#2a4d8f', '#7a1c22']],
  silhouette: [['#171514', '#1f1b19', '#2a2421', '#8b1e24', '#c9a227', '#f1e9d6', '#1d3557']],
};

/**
 * What a lettering layer should change when the project switches from style `fromId` to `toId`.
 * Text layers copy the style's font and palette when they are created; lettering that still
 * uses the OLD style's font / palette follows the new style, anything picked by hand is kept.
 * Per-letter colours (letterColors) are always kept. Returns null when nothing changes.
 * Used by project/styleFollow.ts (and usable by any style-switch action).
 */
export function letteringRestylePatch(layer: { fontId: string; palette: readonly string[] }, fromId: string, toId: string): { fontId?: string; palette?: string[] } | null {
  if (fromId === toId) return null;
  const from = getStyle(fromId);
  const to = getStyle(toId);
  if (from.id === to.id) return null;
  const patch: { fontId?: string; palette?: string[] } = {};
  if (layer.fontId === from.fontId && to.fontId !== from.fontId) patch.fontId = to.fontId;
  const n = layer.palette.length;
  // Candidates in order: (1) the colours new lettering takes (letteringPalette, all of them: createTextLayer, or the
  // Letter colours panel's 4-colour "Style" preset) follow as the new style's lettering colours; (2) the style's
  // palette now, or one it had before (old cards), mapped slot by slot; (3) a shorter prefix of the lettering colours
  // (a colour removed by hand) follows as lettering colours. (2) before (3): a prefix both of the lettering colours
  // and of a palette keeps the slot-by-slot mapping.
  const lettering = letteringPalette(from, n > 3 && n <= LETTERING_PRESET_COLOURS ? n : 3);
  const isPrefix = (pal: readonly string[]) => n > 0 && n <= pal.length && sameColors(layer.palette, pal.slice(0, n));
  let next: string[] | null = null;
  if (n === lettering.length && isPrefix(lettering)) next = letteringPalette(to, n);
  else {
    const pal = [from.palette, ...(LEGACY_PALETTES[from.id] ?? [])].find(isPrefix);
    if (pal) next = n === pal.length ? to.palette.slice() : to.palette.slice(0, Math.min(n, to.palette.length));
    else if (isPrefix(lettering)) next = letteringPalette(to).slice(0, n);
  }
  if (next && !sameColors(next, layer.palette)) patch.palette = next;
  return patch.fontId || patch.palette ? patch : null;
}
