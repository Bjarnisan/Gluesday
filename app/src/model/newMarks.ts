/**
 * The newest value of every mark that says how a thing is drawn, where a factory does not set it by itself. The places that
 * make things and the table that brings an old card up to date (project/newestLook.ts) read these, so that the two cannot
 * drift apart. A new mark: put its value here (or in a factory) AND in the table of newestLook.ts; newestLook.test.ts asks.
 */
import type { GlueLayer, GlueTypeId } from './types';

// ---- Looks the owner said yes to on 2 Jan, one line each. What the comment of a line calls "off" is what new cards had before; cards that have the look keep it. ----
/** Strongly coloured card and paper darker, less even and without bright threads in photos (Project.measuredAs, PAP-077). Off: 3. */
export const STRONG_COLOURS: 3 | 4 = 4;
/**
 * Writing and drawing that presses a groove into its sheet (build/marks/dent.ts): 1 the groove alone, 2 and on thin paper it is felt and faintly seen on the
 * page behind (craftbox/backSide.ts). What is made from now on gets this (TXT-22, TXT-26). Off: 1 takes away only the page behind, 0 both.
 */
export const PEN_DENT: 0 | 1 | 2 = 2;
/** Whether card stock is offered with ribs or a weave pressed in (papers.ts CARDSTOCKS). A card that has such a sheet shows it all the same (PAP-079). Off: false. */
export const CARD_SURFACES: boolean = true;
/** Glued pieces that lap lie down on the card beside the lap (Project.liesAs). Off: undefined. */
export const LIES_DOWN: 1 | undefined = 1;
/** Paper and felt glued over cord or wool are pressed close beside it (CraftLayer.underV 3, craftbox/pressClose.ts). Off: 2. */
export const CLOSE_OVER_STRAND: 2 | 3 = 3;
/** Crayon, pencil, felt-tip and ballpoint drawings take hold of the paper as writing does (StoredStroke.bite, build/settle.ts). Off: 0. */
export const DRAWN_BITE: 0 | 1 = 1;
/** A card made at a low skill shows that hands made it: a little dried glue, colour that rubbed off, fingerprints, worn corners (Project.markedAs, RND-240). Off: undefined. */
export const HAND_MARKS: 1 | undefined = 1;
/** Writing that takes hold of the sheet it is on: it catches on its bumps and breaks at its edge (build/marks/bite.ts, build/settle.ts); 2: and is gone where a hole was
 * punched or burnt (marks/gripParts.ts) or was there already (build/overHoles.ts), and stained where cocoa ran. Off: 1. */
export const WRITTEN_BITE: 1 | 2 = 2;
/** Cord and wool are tied in real knots and bows, and so is the thread of a button (CraftLayer.knotV, craftbox/knot.ts). Off: undefined. */
export const TIED_KNOTS: 1 | undefined = 1;
/** In photos felt that bends over a high edge is shaded as a bent face (LayerBase.bentV, raytrace/matter/pile.ts). Off: undefined. */
export const BENT_FELT: 1 | undefined = 1;
/** Paper that a small hand held has given way in a fold here and there, and lies flat beside it, with no even wave (LayerBase.handV 4, CUT-242). Off: 3. */
export const HELD_PAPER: 3 | 4 = 4;
/** Print, writing and drawing that were on a sheet when it was crumpled, wrinkled or creased by hand are broken along those creases (Project.crackedAs, CUT-245);
 * 2: a glossy coat cracks white all over there, and a pressed fold breaks the print in a crisp line, no longer in a row of flakes (CUT-248). Off: 1 takes away only that, undefined both. */
export const WORN_PRINT: 1 | 2 | undefined = 2;
/** Print is rubbed off at the sharp corners of a piece and round the holes it had before it was glued (Project.rubbedAs, CUT-247); in place of the corners of PRINTED_CORE. Off: undefined, as long as
 * the owner was not asked; on: 1. */
export const RUBBED_CORNERS: 1 | undefined = undefined;
/** Gift wrap with a print on it (ShapeLayer.usedV, PAP-078). Off: undefined. */
export const USED_PRINT: 1 | undefined = 1;
/** A shape cut from a newspaper or a magazine has its page on it (ShapeLayer.pageV, PAP-080). Off: undefined. */
export const CUT_PAGE: 1 | undefined = 1;
/** The white core of printed paper shows where the blades leaned, and worn print is lost at corners and folds (LayerBase.coreV, CUT-243). Off: undefined, as long as the owner was not asked; on: 1. */
export const PRINTED_CORE: 1 | undefined = undefined;
/**
 * 12: up to Kindergarten scissors leave no saw steps and tabs (CUT-241). 13: and below Weekend crafter they go round a curve as a child does (a few soft
 * sweeps, at Kindergarten short snips with small blunt corners), not in straight sides (CUT-246). Off: 12 takes away only the round cuts, 11 both.
 */
export const CLUMSY_CUTS: 11 | 12 | 13 = 13;
/** Written text laid out by the hand that does not look like a font (fonts/handwriting/flow.ts); 2: each hand joins the letters it would join (joins.ts);
 * 3: and a child writes as children do (child.ts), from Weekend crafter up as with 2 (TXT-25). Off: 2. */
export const WRITTEN_FLOW: 2 | 3 = 3;
/** In 3D paper the rim of a poked hole is the paper itself, bent and torn, as in a photo (Project.pokedAs, three/scene3d/bentRims.ts, CUT-249). Off: undefined. */
export const BENT_RIMS: 1 | undefined = 1;
// ----

/** An explicit Pressing also presses the edges down (glue/contact.ts). */
export const PRESSING_V = 2 as const;
/** Sewn flat, with thread as good as the hand; a careless hand's holes are torn; a sure hand's are filled by the thread (craftbox/thread.ts). */
export const STITCH_MARKS = { sewV: 2, holeV: 2, fitV: 1 } as const;
/** Yarn, of which only cord reads it: matt cotton string with fur and undone ends (CraftLayer.cordV). */
export const CORD_MARK = { cordV: 2 } as const;
/** Cord and wool: laid down they come to rest as a bundle of strands does, over themselves where they cross (CraftLayer.cordSim, craftbox/rest.ts); paper glued on over them presses them flat, here more and there less (underV, craftbox/underPaper.ts, pressOver.ts), and in 3D paper they are round (roundV, three/scene3d/strand.ts). */
export const REST_MARK = { cordSim: 1, underV: CLOSE_OVER_STRAND, roundV: 1 } as const;
/** Where cord or wool is tied in a bow, or the thread of a button on top of it, there is a knot (CraftLayer.knotV, craftbox/knot.ts). */
export const KNOT_MARK = { knotV: TIED_KNOTS } as const;
/** ... and wool, over those: full cut ends, and down that lies along it (roundV 2; cord keeps its 1). */
export const WOOL_MARK = { roundV: 2 } as const;
/** A pipe cleaner or tinsel stem: crisp bundles, and a dyed film that flashes in its dye (CraftLayer.pipeV); the fur of one that stands as dense as a real one (furV); one that lies is round in 3D paper (stemV). */
export const PIPE_MARK = { pipeV: 2, furV: 1, stemV: 1 } as const;
/** The same of tinsel, whose strips also go round what stands beside the stem (craftbox/aside.ts). */
export const TINSEL_MARK = { ...PIPE_MARK, stemV: 2 } as const;
/** Cotton wool that nothing shows through: a wad with a skin of fine fibres (CraftLayer.cottonV). */
export const COTTON_MARK = { cottonV: 2 } as const;
/** Googly eyes that each lie on what is under them, a pom-pom that fire leaves as a ball, and a tinsel stem of which it leaves the bent wires (CraftLayer.bodyV). */
export const BODY_MARK = { bodyV: 1 } as const;
/** The same of googly eyes, which are also seen in photos as a white card under a clear dome. */
export const EYES_MARK = { bodyV: 2 } as const;
/** What is left of the ends of a pipe cleaner handle stands outwards (PipeHandle.endsV). */
export const ENDS_MARK = { endsV: 1 } as const;
/** Glitter tape: flakes that differ from one another, so that a silver one is grey with grain and not white (TapeLayer.flakeV). */
export const TAPE_FLAKES = 2 as const;
/** Clear tape: where it leaves the card it shows, by its cut edges and the light on its bow (TapeLayer.edgeV, TAP-006). */
export const TAPE_EDGE = 1 as const;
/** The brighter metal of poured glitter (glitter/render/look.ts). */
export const GLITTER_METAL = 2 as const;
/** How hand-written and drawn lines are made (MarkStroke.edge). */
export const WRITTEN_EDGE = 4 as const;
/** Each stroke of a drawing that does so (DRAWN_BITE above), from the start with the holes (StoredStroke.bite). Paint covers its sheet and has none. */
export const bites = (tool: string | undefined): boolean => tool === 'crayon' || tool === 'pencil' || tool === 'felt' || tool === 'ballpoint';
/** The pens that do: a hard small tip. (Felt is soft, wax and paint lie on top.) */
export const dents = (tool: string | undefined): boolean => tool === 'ballpoint' || tool === 'pencil';
/** Big letters drawn round and coloured in (fonts/handwriting/blocks.ts). */
export const WRITTEN_BLOCK = 1 as const;
/** Poster paint that wets its sheet, so that thin paper waves (spill/paintRelief.ts). */
export const PAINT_WAVE = 1 as const;
/** A poked hole: the paper itself bent and torn (holes/form.ts). */
export const HOLE_FORM = 2 as const;
/** A hole in tape: the strip lies on the strip under it (holes/tapeForm.ts). */
export const HOLE_ON_TAPE = 1 as const;
/** A card shape that comes to a point is cut flat at the bottom (cut/hinge.ts). */
export const FLAT_FOOT = 1 as const;
/** Glued paper that burned with the card under it has a narrow brown round a hole (build/burnPiece.ts). */
export const BURN_MET = 1 as const;
/** A strip of paper tape (masking, washi) browns, chars and burns through like the thin paper it is (TapeLayer.charV, burn/tape.ts). */
export const TAPE_CHARS = 1 as const;
/** Creases of a crumpled card that throw shadows and catch the light (crumple/record.ts). */
export const CREASE_LIT = 1 as const;
/** A crease on a folding card that goes on beyond its fold (model/foldCreases.ts). */
export const CREASE_ACROSS = 1 as const;
/** A flattened-out piece from the desk: short ridges and uneven faces (build/crumpledPiece.ts). */
export const FROM_DESK_FOLDS = 2 as const;

/** What is kept with a smear of glue as it is squeezed or brushed now, by a hand of this skill. */
export function glueLaid(glue: GlueTypeId, skill: number): NonNullable<GlueLayer['laid']> {
  return {
    v: 1,
    skill,
    ...(glue === 'hot-glue' ? { over: 1 as const, meet: 1 as const, foot: 1 as const, shade: 1 as const, bridge: 1 as const, thread: 1 as const } : {}),
    ...(glue === 'glitter-glue' ? { gel: 2 as const } : {}),
    ...(glue === 'pva' || glue === 'glue-stick' ? { film: 1 as const } : {}),
  };
}
