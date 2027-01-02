/**
 * Which matter a body is made of (photo quality). One small table: whoever makes a body names its matter (RtMaterial.matter), and
 * everything about how light meets it stands here.
 */
import { AGE_FLOATS } from './age';
import { CREASE_FLOATS } from './crease';
import { feltOf } from './felt';
import { GRIP_TOOLS } from './grip';
import { NATURE_FLOATS, natureRow } from './nature';
import type { RtMaterial } from '../scene';
import { MATS } from './fibres';

export interface PaperMatter {
  kind: 'paper';
  /** Fibre mat (fibres.ts MATS). */
  mat: 'coarse' | 'fine';
  /** Its relief, times what the loose fibres have before the sheet is pressed. */
  relief: number;
  /** How unevenly single fibres take up dye: exponent of the colour, per unit of a fibre's tone. */
  dye: number;
  /** Mean way of light between two fibres, mm, in a sheet nothing is known about (no transmittance). */
  freeMm: number;
  /** GGX alpha of a single fibre's own surface, and its reflectance: well under the 0.04 of cellulose, since most of what one
   *  fibre mirrors goes into the next (photos of deeply dyed card keep 0.01 to 0.02 in their darkest channel). */
  gloss: number;
  f0: number;
  /** The pattern of the felt it was pressed on (felt.ts): its slope (root mean square) and the size of its ridges, mm. ESTIMATES, set so that white
   *  squares have the contrast of photos of real cards (0.13 to 0.8 %, half of them over 0.25 %, at 0.7 to 1.4 mm). */
  felt: readonly [number, number];
  /** Pressed smooth: no tooth, only the slow unevenness of plain paper (felt.ts smoothSlope). */
  smooth?: true;
  /** Watercolour paper: its tooth is a dense pebble, and there is little in it that is broad (felt.ts toothSlope). */
  pebble?: true;
  /** Of a pebble: its bumps are round, the light rolls over them (rough paper). */
  round?: true;
}
/** Glue and tape: what lets light through. */
export interface ClearMatter {
  /** clear: a body that says how thick it is (uv.x mm, uv.y mm to its outline). film: a strip with the app's picture on it. */
  kind: 'clear' | 'film' | 'dye' | 'wax' | 'chips' | 'gel' | 'wool';
  ior: number;
  /** Lost per mm, by colour. */
  eat: [number, number, number];
  /** clear: scattering stuff in it, per mm. film: share of its colour that is stain in clear paper, not something that covers. */
  milk: number;
  /** GGX alpha of its skin. */
  rough: number;
  /** Share of it that touches what is below; the rest has air under it. */
  touch: number;
  /** Film: how much of the painted relief is real, how far it spreads what is seen through it (slope), how thick it is, mm. */
  relief: number;
  spread: number;
  thick: number;
  /** Film: how high its own crepe wrinkles are; 0 = it has none. */
  crepe: number;
}
export type PaperId = 'woolly' | 'felted' | 'plain' | 'card' | 'cotton' | 'coldpress' | 'pressed' | 'rough' | 'silky' | 'mixed' | 'pulp' | 'coated' | 'evened' | 'board';
export type ClearId = 'glue-seep' | 'glue-dry' | 'glue-film' | 'glue-smear' | 'glue-wet' | 'glue-hot' | 'glue-hot-set' | 'glue-hot-foot' | 'glue-hot-shade' | 'glue-air' | 'tape-clear' | 'tape-flat' | 'tape-masking' | 'tape-washi' | 'tape-glitter' | 'tape-glitter-2' | 'ink-felt' | 'ink-wax' | 'glitter' | 'glue-glitter' | 'wool';
export type MatterId = PaperId | ClearId;

export const CLEAR: Record<ClearId, ClearMatter> = {
  /** White glue dried: a thin film that sank in, clear, with hardly a trace of milk. (The paler look on deep red is the ceiling in its skin: gleamRoof.) */
  'glue-dry': { kind: 'clear', ior: 1.47, eat: [0.008, 0.011, 0.02], milk: 0.006, rough: 0.05, touch: 0.25, relief: 0.03, spread: 0, thick: 0, crepe: 0 },
  /** The same brushed out thin: a smooth film that lets a little of the fibres through (rough), on card that drank the water and went
   *  wavy (relief: slope of its waves). It is seen by its sheen, and by the wetted card below, which is a little darker. */
  'glue-smear': { kind: 'clear', ior: 1.47, eat: [0.01, 0.014, 0.025], milk: 0.012, rough: 0.1, touch: 0.25, relief: 0.05, spread: 0, thick: 0, crepe: 0 },
  /** White glue laid since it dries to a thin film (GlueLayer.laid.film; thick: 1 says which it is): no milk at all, glossy all over, its skin
   *  lying on the waves the water left in the card (relief), so the shine breaks into patches and the rim catches it. */
  'glue-film': { kind: 'clear', ior: 1.47, eat: [0.005, 0.007, 0.012], milk: 0, rough: 0.03, touch: 0.2, relief: 0.035, spread: 0, thick: 1, crepe: 0 },
  'glue-wet': { kind: 'clear', ior: 1.4, eat: [0.005, 0.006, 0.01], milk: 14, rough: 0.03, touch: 1, relief: 0, spread: 0, thick: 0, crepe: 0 },
  /** Hot glue: hazy, not white. A photo of a real blob some 4 mm high shows two fifths of the contrast of what lies below it and hardly 0.06 more light, and on wood it is
   *  darker than the wood: its haze sends most of the light on, a little aside (HOT_HAZE in clear.ts), and only little back (milk).
   *  Up to 2 mm it is clear (HOT_CLEAR): on video fibres and specks of brown paper are seen right through it, and pale board is 3 % darker under it. */
  'glue-hot': { kind: 'clear', ior: 1.49, eat: [0.006, 0.012, 0.028], milk: 0.04, rough: 0.025, touch: 0.25, relief: 0, spread: 0.02, thick: 0, crepe: 0 },
  /** Hot glue on glue that takes up its paper (GlueLayer.laid.meet; thick: 1 says which it is, clear.ts HOT_SET_CLEAR): clear and a little warm,
   *  with a light veil only where it is really thick. Photos of set blobs across the edge of a board: both colours show, deeper, the edge is soft and
   *  shifted, and the outline and the shine run on over it. (With 0.17 of milk and a satin skin it was frosted plastic, grey on dark card.) */
  'glue-hot-set': { kind: 'clear', ior: 1.49, eat: [0.006, 0.016, 0.045], milk: 0.05, rough: 0.028, touch: 0.25, relief: 0, spread: 0.06, thick: 1, crepe: 0 },
  /** The same where its foot goes by the paper too (GlueLayer.laid.foot; thick: 2 says so): it ends in a narrow rim, clear.ts footTone and skinCaught. */
  'glue-hot-foot': { kind: 'clear', ior: 1.49, eat: [0.006, 0.016, 0.045], milk: 0.05, rough: 0.028, touch: 0.25, relief: 0, spread: 0.06, thick: 2, crepe: 0 },
  /** The same where a thick bead throws a soft shadow too (GlueLayer.laid.shade; thick: 3 says so): clear.ts CLEAR_DIMS. */
  'glue-hot-shade': { kind: 'clear', ior: 1.49, eat: [0.006, 0.016, 0.045], milk: 0.05, rough: 0.028, touch: 0.25, relief: 0, spread: 0.06, thick: 3, crepe: 0 },
  /** A bubble in it. (Seen from the glue: air bends light the other way, and its rim mirrors all of it. rough: seen through haze; smooth, each was a grain of hard points) */
  'glue-air': { kind: 'clear', ior: 1 / 1.49, eat: [0, 0, 0], milk: 0, rough: 0.3, touch: 0, relief: 0, spread: 0, thick: 0, crepe: 0 },
  'tape-clear': { kind: 'film', ior: 1.49, eat: [0.03, 0.05, 0.14], milk: 0, rough: 0.035, touch: 0.12, relief: 0.4, spread: 0, thick: 0.05, crepe: 0 },
  /** Clear tape laid since TapeLaid version 4: its air is in the painted film, flat (glue/shaders.ts). crepe below 0 says so: the small
   *  bubbles the clear body finds under it are flat too, leaning only at their rim (clear.ts). */
  'tape-flat': { kind: 'film', ior: 1.49, eat: [0.03, 0.05, 0.14], milk: 0, rough: 0.035, touch: 0.12, relief: 0.4, spread: 0, thick: 0.05, crepe: -1 },
  /** Creped paper soaked in gum: it scatters, so nothing below is sharp, and no skin throws light back. */
  'tape-masking': { kind: 'film', ior: 1.45, eat: [0, 0, 0], milk: 0.22, rough: 0.36, touch: 0, relief: 0, spread: 0.9, thick: 0.1, crepe: 0.45 },
  'tape-washi': { kind: 'film', ior: 1.45, eat: [0, 0, 0], milk: 0.6, rough: 0.34, touch: 0, relief: 1, spread: 0.35, thick: 0.08, crepe: 0.05 },
  /** Paper tape covered in very fine glitter (TAP-004). milk above 0 tells it from loose glitter in the shader; thick: how wide a flake is, mm. */
  'tape-glitter': { kind: 'chips', ior: 1, eat: [0, 0, 0], milk: 1, rough: 0, touch: 0, relief: 0, spread: 0, thick: 0.15, crepe: 0 },
  /** The same since 31 Dec 2026 (TapeLayer.flakeV): milk 2 tells the shader. */
  'tape-glitter-2': { kind: 'chips', ior: 1, eat: [0, 0, 0], milk: 2, rough: 0, touch: 0, relief: 0, spread: 0, thick: 0.13, crepe: 0 },
  /** Drawn on the paper. Felt tip soaks in. Crayon, pencil and paint lie on top (their picture and skin say how thick and how shiny). */
  'ink-felt': { kind: 'dye', ior: 1, eat: [0, 0, 0], milk: 0, rough: 1, touch: 0, relief: 0, spread: 0, thick: 0.01, crepe: 0 },
  'ink-wax': { kind: 'wax', ior: 1.45, eat: [0, 0, 0], milk: 0, rough: 0.2, touch: 0, relief: 1, spread: 0, thick: 0.02, crepe: 0 },
  /** Poured glitter (thick: how wide a flake is), and flakes in clear glue. */
  glitter: { kind: 'chips', ior: 1, eat: [0, 0, 0], milk: 0, rough: 0, touch: 0, relief: 0, spread: 0, thick: 0.36, crepe: 0 },
  'glue-glitter': { kind: 'gel', ior: 1.47, eat: [0.05, 0.05, 0.05], milk: 1, rough: 0.05, touch: 1, relief: 0, spread: 0, thick: 0, crepe: 0 },
  /** Cotton wool: wool.ts knows the rest. */
  wool: { kind: 'wool', ior: 1, eat: [0, 0, 0], milk: 0, rough: 1, touch: 0, relief: 0, spread: 0, thick: 0, crepe: 0 },
  /** White glue that came out beside yarn and dried: clear, but the paper under it is seen a little darker and warmer, as wetted and
   *  smoothed paper is, and it has a soft shine. */
  'glue-seep': { kind: 'clear', ior: 1.49, eat: [0.2, 0.25, 0.36], milk: 0.02, rough: 0.09, touch: 0.25, relief: 0.03, spread: 0, thick: 0, crepe: 0 },
};
const isClear = (m: MatterId): m is ClearId => m in CLEAR;
/** Of a layer of tape. Duct and electrical tape: only their surface is known. */
export const tapeMatter = (tape: string | undefined, real?: unknown): ClearId | undefined => (tape === 'clear' ? (real === true ? 'tape-flat' : 'tape-clear') : tape === 'masking' || tape === 'washi' || tape === 'glitter' ? `tape-${tape}` : undefined);
/** Of a body of glue (three/scene3d/glueMesh.ts GlueMesh.look). */
export const glueMatter = (look: string, brushed = false): ClearId | undefined => (look === 'pva' ? (brushed ? 'glue-smear' : 'glue-dry') : look === 'milk' ? 'glue-wet' : look === 'hot' ? 'glue-hot' : look === 'glitter' ? 'glue-glitter' : undefined);

export const MATTER: Record<PaperId, PaperMatter> = {
  /** Construction paper: long, barely pressed, unevenly dyed groundwood. */
  woolly: { kind: 'paper', mat: 'coarse', relief: 0.3, dye: 0.1, freeMm: 0.022, gloss: 0.34, f0: 0.015, felt: [0.042, 0.5] },
  /** Construction paper as measured (cards with the mark measuredAs): the same dyed pulp, its grain fine and nearly even. */
  evened: { kind: 'paper', mat: 'fine', relief: 0.1, dye: 0.035, freeMm: 0.022, gloss: 0.34, f0: 0.015, felt: [0.008, 0.42], smooth: true },
  /** Grey board as measured: pressed hard, its recycled fibres all but one grey. */
  board: { kind: 'paper', mat: 'fine', relief: 0.07, dye: 0.015, freeMm: 0.02, gloss: 0.36, f0: 0.016, felt: [0.008, 0.42], smooth: true },
  /** Felt: no sheet of paper but a pressed mat of fibres lying every way, deep, unevenly dense, with no shine of its own to speak of. What one sees of the
   *  mat is its tile (three/material/feltTile.ts); pile.ts has the loose fibres on top. */
  felted: { kind: 'paper', mat: 'coarse', relief: 0.22, dye: 0.14, freeMm: 0.06, gloss: 0.7, f0: 0.002, felt: [0.006, 0.7] },
  /** Printer paper: short fibres, chalk between them, pressed smooth (smoother than card, as in three/material/params.ts SMOOTH_TOOTH). */
  plain: { kind: 'paper', mat: 'fine', relief: 0.16, dye: 0.05, freeMm: 0.018, gloss: 0.36, f0: 0.019, felt: [0.0115, 0.4], smooth: true },
  /** Card: the same, denser. */
  card: { kind: 'paper', mat: 'fine', relief: 0.2, dye: 0.07, freeMm: 0.018, gloss: 0.34, f0: 0.017, felt: [0.0115, 0.42], smooth: true },
  /** Watercolour and handmade paper. */
  cotton: { kind: 'paper', mat: 'coarse', relief: 0.42, dye: 0.06, freeMm: 0.024, gloss: 0.4, f0: 0.016, felt: [0.048, 0.6] },
  /** Watercolour paper as it comes from the felt (cold press). */
  coldpress: { kind: 'paper', mat: 'coarse', relief: 0.42, dye: 0.06, freeMm: 0.024, gloss: 0.4, f0: 0.016, felt: [0.085, 0.6], pebble: true },
  /** Smooth watercolour paper: the same, pressed hot between plates. */
  pressed: { kind: 'paper', mat: 'coarse', relief: 0.3, dye: 0.06, freeMm: 0.024, gloss: 0.38, f0: 0.016, felt: [0.032, 0.42], pebble: true },
  /** Rough watercolour paper: the same, dried on a coarse felt. */
  rough: { kind: 'paper', mat: 'coarse', relief: 0.3, dye: 0.06, freeMm: 0.024, gloss: 0.4, f0: 0.016, felt: [0.062, 0.75], pebble: true, round: true },
  /** Washi: long soft bark fibres (the strands one sees are its own structure, three/material/paperTiles.ts), loose, with a faint silk. */
  silky: { kind: 'paper', mat: 'coarse', relief: 0.24, dye: 0.05, freeMm: 0.028, gloss: 0.32, f0: 0.018, felt: [0.02, 0.6] },
  /** Recycled: short, worn fibres of many papers. */
  mixed: { kind: 'paper', mat: 'fine', relief: 0.3, dye: 0.12, freeMm: 0.02, gloss: 0.38, f0: 0.016, felt: [0.04, 0.45] },
  /** Kraft, cardboard, newsprint: undyed wood, every fibre its own brown. */
  pulp: { kind: 'paper', mat: 'coarse', relief: 0.45, dye: 0.2, freeMm: 0.022, gloss: 0.36, f0: 0.018, felt: [0.035, 0.5] },
  /** Under a coating: chalk, no fibres to see. */
  coated: { kind: 'paper', mat: 'fine', relief: 0.05, dye: 0, freeMm: 0.014, gloss: 0.3, f0: 0.04, felt: [0, 1] },
};

const PAPERS: Partial<Record<string, PaperId>> = {
  construction: 'woolly', felt: 'felted', printer: 'plain', tissue: 'plain', crepe: 'plain', cardstock: 'card', 'cardstock-ribbed': 'card', 'cardstock-canvas': 'card', washi: 'silky', recycled: 'mixed', laid: 'plain', linen: 'card', greyboard: 'mixed', 'watercolor-smooth': 'pressed', 'watercolor-rough': 'rough', watercolor: 'coldpress', handmade: 'cotton', parchment: 'cotton',
  kraft: 'pulp', cardboard: 'pulp', newspaper: 'pulp', 'glossy-photo': 'coated', 'matte-photo': 'coated', magazine: 'coated', wrapping: 'coated', vellum: 'coated',
};
/** Of a sheet of this paper type. Undefined: not paper to the eye (foil, glitter). A cut edge and a bare back are always paper. */
export function matterOf(paper: string, side: 'front' | 'back' | 'wall'): PaperId | undefined {
  const m = PAPERS[paper];
  if (side !== 'front') return m === undefined || m === 'coated' ? 'plain' : m;
  return m;
}

/** How much denser a sheet is where its strands or flecks lie (three/material/index.ts STRAND_BLOCKS says the same as light held back). */
const DENSER: Partial<Record<string, number>> = { washi: 1.3, recycled: 0.7, laid: 0.35 };

/** Measured flecks: per cm2, paler, darker (and over the point, on a card with measuredAs 4, 1 + the thousandths it is uneven by), and the share of the paler in whole hundredths with the orange share after the point. */
const FLECK_FLOATS = 4;
/** Floats per material in the photo shader's own table (body.ts Matter). */
export const MATTER_FLOATS = 12 + NATURE_FLOATS + AGE_FLOATS + FLECK_FLOATS + 4 + CREASE_FLOATS;
/**
 * Dyed construction paper: how much of its felt a photo shows. It is seen by its dye, hardly by its ridges (reference 08 kids-cutout-collage-flowers beside the
 * same card of ours, both 2.7 dots a mm: with all of the felt our green, red and orange were 1.2 to 1.8 times as rough as the real sheets from 0.35 to 2.4 mm, without it 0.9 to 1.25;
 * the board of craft-rough__construction-paper-shapes, reference 24, asks for a little more in brown and yellow, so half).
 */
const DYED_FELT = 0.5;
/** One row per material: kind, optical depth, free way mm, layer of the mat; relief, dye, gloss, f0; offset of the mat, wall, spread of its heights, how much denser strands are; then nature.ts (its second number: how old)
 *  and the sheet for age.ts. Then the place of a print (scene.ts RtPrint.place, print.ts). At the end crease.ts: where the picture of its creases is in the atlas, the colour of the core, page + 1 (0 = none).
 *  Clear matter: kind 2 to 8, index, milk per mm, roughness; absorption per mm, share that touches; relief, spread, thickness, crepe. */
export function matterRows(materials: readonly RtMaterial[], layers: readonly PaperMatter['mat'][], at?: (texture: number) => readonly number[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, materials.length) * MATTER_FLOATS);
  materials.forEach((m, k) => {
    if (m.creases && at) {
      const [x, y, w, h, page] = at(m.creases.texture), [u0, du, v0, dv] = m.creases.uv ?? [0, 1, 0, 1];
      out.set([x + u0 * w, y + v0 * h, du * w, dv * h, ...m.creases.core, page + 1], (k + 1) * MATTER_FLOATS - CREASE_FLOATS);
    }
    if (m.print?.place) out.set(m.print.place, (k + 1) * MATTER_FLOATS - CREASE_FLOATS - 4);
    if (!m.matter) return;
    if (isClear(m.matter)) {
      const c = CLEAR[m.matter];
      out.set([{ clear: 2, film: 3, dye: 4, wax: 5, chips: 6, gel: 7, wool: 8 }[c.kind], c.ior, c.milk, c.rough, ...c.eat, c.touch, c.relief, c.spread, c.thick, c.crepe], k * MATTER_FLOATS);
      if (m.grip) out.set([m.grip.on + 1, m.grip.rough, GRIP_TOOLS.indexOf(m.grip.tool)], k * MATTER_FLOATS + 12);
      if (m.dent) out[k * MATTER_FLOATS + 15] = 1;
      return;
    }
    const q = MATTER[m.matter];
    // what a white sheet lets through fixes how many times light is turned inside it (two-stream: T = 1 / (1 + 3/4 depth))
    const depth = m.transmit > 0.01 ? Math.min(24, Math.max(0.6, (1 / m.transmit - 1) / 0.75)) : 24;
    const free = m.transmit > 0.01 ? m.thicknessMm / depth : q.freeMm;
    const wall = !m.paper, nature = m.paper?.nature, white = m.paper?.white, sheen = white?.sheen ?? 0, dyed = m.matter === 'woolly' && !white && !!nature, felted = m.matter === 'felted';
    out.set([1, depth, free, layers.indexOf(q.mat), wall ? 0 : q.relief * (nature?.grain ?? 1), q.dye * (nature?.dye ?? 1) ** 0.5, q.gloss * (1 - 0.3 * sheen), q.f0 * (1 + 0.35 * sheen) + (m.sheen ?? 0) * Math.max(0, DARK_F0 - q.f0), m.paper?.seed ?? 0, wall ? 1 : 0, MATS[q.mat].sd, DENSER[m.paper?.own ?? ''] ?? 0, ...natureRow(nature, m.paper?.marks, white, wall ? undefined : [q.felt[0] * Math.sqrt(nature?.grain ?? 0.5) * feltOf(m.paper?.seed ?? 0, q.smooth) * (m.paper?.own ? 0.6 : 1) * (dyed ? DYED_FELT : 1), q.felt[1] * (nature?.size ?? 1), q.smooth ? 1 : q.round ? -2 : q.pebble ? -1 : 0, felted ? (m.bentFace ? 3 : 2) : dyed ? 1 : 0])], k * MATTER_FLOATS);
    if (m.age) (out[k * MATTER_FLOATS + 13] = m.age.much), out.set(m.age.at, k * MATTER_FLOATS + 12 + NATURE_FLOATS);
    const f = m.paper?.flecks;
    if (f) out.set([f.perCm2, f.paler + (f.full ? 1 : 0), f.darker + (f.lumps === undefined ? 0 : 1 + Math.round(1000 * f.lumps)), Math.round(100 * f.share) + Math.min(0.99, f.orange)], k * MATTER_FLOATS + 12 + NATURE_FLOATS + AGE_FLOATS);
  });
  return out;
}

/** What the surface of dark paper sends back, head on (measured on a black sheet by a lamp: 0.05 of white away from the lamp's mirror angle, 0.13 towards it). */
const DARK_F0 = 0.06;

/** Light spreads inside the sheet and evens its clouds out by itself, but here they lie on real relief: a little weaker than in 3D paper is as much as Standard shows (measured: 1 to 2 % over 3 to 8 mm). */
const CLOUDS = 0.8;
/** Of a paper with a structure of its own, how much of its relief shows (a photo's lamp is harder than 3D paper's: washi looked like bark). */
const OWN_RELIEF: Partial<Record<string, number>> = { washi: 0.5, linen: 0.5, laid: 0.75, felt: 0.8, 'cardstock-ribbed': 0.4, 'cardstock-canvas': 0.4 };
/** A material in photo quality: what the fibre mat shows in truth is not painted on top as well. */
export function photoMaterial(m: RtMaterial): RtMaterial {
  if (!m.matter || !m.paper) return m;
  const p = m.paper;
  return { ...m, paper: { ...p, cavity: 0, fibre: { ...p.fibre, slope: 0, cv: 0 }, tooth: { ...p.tooth, slope: p.tooth.slope * (p.own ? OWN_RELIEF[p.own] ?? 1 : isClear(m.matter) ? 1 : m.matter === 'coated' ? 0.35 : 0), diffuse: 1 }, form: { ...p.form, mottleCv: p.form.mottleCv * (p.own ? 0.4 : CLOUDS) * (p.nature?.clouds ?? 1) }, lightFibres: p.own ? p.lightFibres : 0 } };
}