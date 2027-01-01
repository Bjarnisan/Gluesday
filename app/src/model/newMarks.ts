/**
 * The newest value of every mark that says how a thing is drawn, where a factory does not set it by itself. The places that
 * make things and the table that brings an old card up to date (project/newestLook.ts) read these, so that the two cannot
 * drift apart. A new mark: put its value here (or in a factory) AND in the table of newestLook.ts; newestLook.test.ts asks.
 */
import { TEST_SWITCHES } from '../testSwitches';
import type { GlueLayer, GlueTypeId } from './types';

/** An explicit Pressing also presses the edges down (glue/contact.ts). */
export const PRESSING_V = 2 as const;
/** Sewn flat, with thread as good as the hand; a careless hand's holes are torn; a sure hand's are filled by the thread (craftbox/thread.ts). */
export const STITCH_MARKS = { sewV: 2, holeV: 2, fitV: 1 } as const;
/** Yarn, of which only cord reads it: matt cotton string with fur and undone ends (CraftLayer.cordV). */
export const CORD_MARK = { cordV: 2 } as const;
/** A pipe cleaner or tinsel stem: crisp bundles, and a dyed film that flashes in its dye (CraftLayer.pipeV). */
export const PIPE_MARK = { pipeV: 2 } as const;
/** Cotton wool that nothing shows through: a wad with a skin of fine fibres (CraftLayer.cottonV). */
export const COTTON_MARK = { cottonV: 2 } as const;
/** The brighter metal of poured glitter (glitter/render/look.ts). */
export const GLITTER_METAL = 2 as const;
/** How hand-written and drawn lines are made (MarkStroke.edge). */
export const WRITTEN_EDGE = 4 as const;
/** Written text laid out by the hand that does not look like a font (fonts/handwriting/flow.ts). */
export const WRITTEN_FLOW = 1 as const;
/** Writing that takes hold of the sheet it is on: it catches on its bumps and breaks at its edge (build/marks/bite.ts, build/settle.ts). */
export const WRITTEN_BITE = 1 as const;
/** Poster paint that wets its sheet, so that thin paper waves (spill/paintRelief.ts). */
export const PAINT_WAVE = 1 as const;
/** A poked hole: the paper itself bent and torn (holes/form.ts). */
export const HOLE_FORM = 2 as const;
/** A card shape that comes to a point is cut flat at the bottom (cut/hinge.ts). */
export const FLAT_FOOT = 1 as const;
/** Glued paper that burned with the card under it has a narrow brown round a hole (build/burnPiece.ts). */
export const BURN_MET = 1 as const;
/** Creases of a crumpled card that throw shadows and catch the light (crumple/record.ts). */
export const CREASE_LIT = 1 as const;
/** A flattened-out piece from the desk: short ridges and uneven faces (build/crumpledPiece.ts). */
export const FROM_DESK_FOLDS = 2 as const;

/** `?threads=1` in a test build: hot glue laid from now on has threads as the melt draws them out (glue/strings/). Off: the owner has not decided yet. */
export const DRAWN_THREADS = TEST_SWITCHES && typeof location !== 'undefined' && /[?&]threads=1(&|$)/.test(location.search);

/** `?cordsim=1` in a test build: cord and wool laid from now on come to rest as a bundle of strands does (craftbox/rest.ts). Off: the owner has not decided yet. */
export const CORD_RESTS = TEST_SWITCHES && typeof location !== 'undefined' && /[?&]cordsim=1(&|$)/.test(location.search);

/** What is kept with a smear of glue as it is squeezed or brushed now, by a hand of this skill. */
export function glueLaid(glue: GlueTypeId, skill: number): NonNullable<GlueLayer['laid']> {
  return {
    v: 1,
    skill,
    ...(glue === 'hot-glue' ? { over: 1 as const, meet: 1 as const, foot: 1 as const, shade: 1 as const, bridge: 1 as const, ...(DRAWN_THREADS ? { thread: 1 as const } : {}) } : {}),
    ...(glue === 'glitter-glue' ? { gel: 2 as const } : {}),
    ...(glue === 'pva' || glue === 'glue-stick' ? { film: 1 as const } : {}),
  };
}
