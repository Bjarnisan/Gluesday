import { PIECES } from '../../craftbox/goldBreak';
import { CLOSE_DEFAULT } from '../../craftbox/pins';
/**
 * Small UI-only preferences shared by the toolbar flyouts, the viewport tools and the properties
 * panel (things that don't belong in the project document or the global UiState contract).
 * OWNER: panels/viewport agent.
 */
import { create } from 'zustand';
import type { CraftKind, GlueTypeId, RGB, StitchKind, TapeKind } from '../../model/types';
import { DEFAULT_GLITTER_INK, GLITTER_AMOUNT_DEFAULT, GLITTER_STREAM_DEFAULT_MM, MIX_SHARE_OFF, type GlitterSize, type GlitterStrength } from '../../glitter/model';
import type { GlitterStep } from '../../glitter/text';
import type { PokeTool } from '../../model/pokes';
import { GAP_MM } from '../../holes/make';
import { TISSUE_YELLOW } from '../../model/candle';

export interface ToolPrefs {
  /** Glue type painted by the glue brush (new glue layers). */
  glueType: GlueTypeId;
  /** Colour for new shapes / lasso pieces. null = cycle through the project style palette. */
  shapeColor: RGB | null;
  /** The freehand cut makes a piece of paper, or a window in the card with this tissue behind it (null = an open hole). */
  /** ('card': the next loop is the outline of the card itself, ui/cardShape/ops.ts) */
  lassoCut: 'paper' | 'window' | 'card';
  windowTissue: RGB | null;
  /** Colour for new tape (null = the tape kind's natural colour). */
  tapeColor: RGB | null;
  /** Incremented to ask the text properties to focus (and select) their text field. */
  focusTextReq: number;
  /** Hand-made pointers that follow the skill (SKL-60, SKL-68); off = the system's. Default on; ui/craft remembers it. */
  handCursors: boolean;
  /** Layer currently being renamed in the layer list (double-click). */
  renamingId: string | null;
  /** The glitter tool (docs/GLITTER.md 1.7): the last-used values, kept for the session. Defaults: gold, Fine, 2, 10 mm, Normal. */
  glitterInk: string;
  glitterSize: GlitterSize;
  /** Amount, 0.6 to 6. */
  glitterAmount: number;
  /** Stream width in mm, 4 to 30. */
  glitterStreamMm: number;
  glitterStrength: GlitterStrength;
  /** The blow direction, degrees clockwise from the top (the pad sets one of eight, the Angle slider any whole degree); kept for the session. */
  glitterDir: number;
  /** A second colour for the next pours and how much of the pour it takes (0 = off, up to 0.5). Default: off. */
  glitterMixInk: string;
  glitterMixShare: number;
  /** The checklist step that is open. The tool never moves it by itself after a step finishes. */
  glitterStep: GlitterStep;
  /** One pour or blow runs at a time: what is running now (null = idle). */
  glitterBusy: 'pour' | 'blow' | null;
  /** The craft box tool: the thing in hand, and the size, colour and kind of yarn last used. */
  craftKind: CraftKind;
  craftSizes: Partial<Record<CraftKind | 'pipe', number>>;
  craftColors: Partial<Record<CraftKind, RGB>>;
  craftYarn: 'cord' | 'wool' | 'pipe' | 'tinsel';
  /** A new pipe cleaner stands up as a handle. */
  craftHandle: boolean;
  craftPom: 'tinsel' | 'fluffy';
  craftStitch: StitchKind;
  craftWord: string;
  /** Gold mend: in how many parts the card breaks. */
  goldPieces: number;
  /** Pin holes: how close together (0..1), round a piece or through it, and the word to prick. */
  pinClose: number;
  pinThrough: boolean;
  pinWord: string;
  /** The Holes tool: what is in hand, the size last used of each, the paper left between two holes of a row (mm), or holes are taken away. */
  holeKind: PokeTool;
  holeSizes: Partial<Record<PokeTool, number>>;
  holeGapMm: number;
  holeAway: boolean;
  set(patch: Partial<Omit<ToolPrefs, 'set'>>): void;
}

export const useToolPrefs = create<ToolPrefs>((set) => ({
  glueType: 'glue-stick',
  shapeColor: null,
  lassoCut: 'paper',
  windowTissue: TISSUE_YELLOW,
  tapeColor: null,
  focusTextReq: 0,
  renamingId: null,
  craftKind: 'button',
  craftSizes: {},
  craftColors: {},
  craftYarn: 'wool',
  craftHandle: false,
  craftPom: 'tinsel',
  craftStitch: 'back',
  craftWord: '',
  goldPieces: PIECES.start,
  pinClose: CLOSE_DEFAULT,
  pinThrough: false,
  pinWord: '',
  holeKind: 'awl',
  holeSizes: {},
  holeGapMm: GAP_MM.start,
  holeAway: false,
  handCursors: true,
  glitterInk: DEFAULT_GLITTER_INK,
  glitterSize: 'fine',
  glitterAmount: GLITTER_AMOUNT_DEFAULT,
  glitterStreamMm: GLITTER_STREAM_DEFAULT_MM,
  glitterStrength: 'normal',
  glitterDir: 0,
  glitterMixInk: 'silver',
  glitterMixShare: MIX_SHARE_OFF,
  glitterStep: 'glue',
  glitterBusy: null,
  set(patch) {
    set(patch);
  },
}));

export function requestTextFocus(): void {
  const s = useToolPrefs.getState();
  s.set({ focusTextReq: s.focusTextReq + 1 });
}

/** Natural colours / widths of the tape kinds (used when placing new tape). */
export const TAPE_KINDS: { id: TapeKind; name: string; color: RGB; widthMm: number; hint: string }[] = [
  { id: 'clear', name: 'Clear', color: '#f2ead0', widthMm: 19, hint: 'Clear sticky tape: shiny, slightly yellowed, edges catch the light.' },
  { id: 'masking', name: 'Masking', color: '#e6d3a3', widthMm: 18, hint: 'Beige crepe masking tape with torn ends.' },
  { id: 'washi', name: 'Washi', color: '#e8a0a8', widthMm: 15, hint: 'Thin translucent Japanese paper tape with a pattern.' },
  { id: 'duct', name: 'Duct', color: '#9b9b98', widthMm: 48, hint: 'Silver cloth duct tape with a woven texture and ragged torn ends.' },
  { id: 'electrical', name: 'Electrical', color: '#1d1d1f', widthMm: 19, hint: 'Glossy black vinyl tape.' },
  { id: 'glitter', name: 'Glitter', color: '#57b6cc', widthMm: 15, hint: 'Thin paper tape covered in very fine glitter that sparkles.' },
];

export function tapeKindDef(id: string) {
  return TAPE_KINDS.find((t) => t.id === id) ?? TAPE_KINDS[0];
}

/** Glue types that make sense for the free glue brush. */
export const PAINTABLE_GLUES: GlueTypeId[] = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue'];
