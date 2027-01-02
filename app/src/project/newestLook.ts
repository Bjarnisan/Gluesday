/**
 * Bringing an old card up to how things are drawn today (DOC-302: "update save files to new version and accept that there
 * will be differences"). A saved card keeps its old look through marks on the card and on what lies on it; here is the one
 * table of all of them, and the one walk over a card that both says what is older (`olderLook`) and makes it new
 * (`toNewestLook`). What the person chose stays exactly: places, sizes, words, colours, skill, glue, order, seeds, photos.
 *
 * Opening a card never runs this.
 */
import { STRAIGHT_SHAPES, turnsSheet } from '../cut/roundByHand';
import { snipsClumsily } from '../cut/steered';
import { CHILD_TO } from '../fonts/handwriting/child';
import { ladderToResearch } from '../model/skill';
import { handsShow } from '../marks/amount';
import { produce, type Draft } from 'immer';
import { isTied } from '../craftbox/model';
import { printsDull } from '../build/homeInk';
import { TAPE_LAID_VERSION, tapeLaid } from '../glue/tapeSkill';
import { cardEdgeTool, snipped } from '../cut/cardOutline';
import { makerSkill } from '../cut/cardTear';
import { losesAtEdge, type PieceLines } from '../cut/overEdge';
import { canStickOut, STAMP_HOLE_USUAL, sticksOut } from '../model/cardShapes';
import { NEW_CARD_MARKS, NEW_PIECE_MARKS } from '../model/factory';
import { layoutOf } from '../render/capture/caps';
import { cardPaperOf, resolveLook } from '../model/look';
import { groupIndex } from '../model/groups';
import { dyedOf, MEASURED_GREY_BOARD } from '../model/measuredPaper';
import { hexLinear } from '../three/scene3d/linear';
import * as N from '../model/newMarks';
import { getPaperType } from '../model/papers';
import { finishingOf } from '../raytrace/photo/finish';
import { showsGrips } from '../raytrace/shape/grips';
import { dustStrength } from '../raytrace/matter/dust';
import { needsOfCard } from '../raytrace/photo/needs';
import { DEFAULT_STICKER } from '../model/sticker';
import { blankColour, overTheFold, PAGE_IDS } from '../model/pages';
import { isPage } from '../model/usedPrint';
import { colouredThrough, hasSkin } from '../model/paperSides';
import { bladesLean, rimWander } from '../model/rimWander';
import { edgeWearOf } from '../build/edgeWear';
import { isCutFoil } from '../sheet/foilEdge';
import type { CraftLayer, ID, Layer, PieceLook, Project } from '../model/types';
import type { Pokes } from '../model/pokes';

// ---------------------------------------------------------------------------------------------------------- the table

/**
 * Every field of a saved card that says how something is drawn, by where it is declared. `true`: an old card gets the newest
 * value (below, `walk`). A text: it is left as it is, and why. newestLook.test.ts fails when a mark is added and not listed.
 */
export const MARKS: Record<string, true | string> = {
  // the card
  'Project.burnedAs': true,
  'Project.edgeSeen': true,
  'Project.foldedAs': true,
  'Project.easedAs': true,
  'Project.printedAs': true,
  'Project.softFold': true,
  'Project.finishedAs': true,
  'Project.dustedAs': true,
  'Project.curledAs': true,
  'Project.rimmedAs': true,
  'Project.mirroredAs': true,
  'Project.fibredAs': true,
  'Project.measuredAs': true,
  'Project.crackedAs': true,
  'Project.rubbedAs': true,
  'Project.tracedAs': true,
  'Project.foiledAs': true,
  'Project.pokedAs': true,
  'Project.leggedAs': true,
  'Project.crossedAs': true,
  'Project.liesAs': true,
  'Project.creasedAs': true,
  'Project.snippedAs': true,
  'Project.woodAs': true,
  'Project.backedAs': true,
  'Project.sheenAs': true,
  'Project.markedAs': true,
  'Background.overEdge': true,
  'CardCrease.lit': true,
  'Pinch.across': true,
  'CardShape.hole': true,
  'VhsCapture.stampFit': true,
  // pieces
  'LayerBase.drawV': true,
  'LayerBase.handV': true,
  'LayerBase.bentV': true,
  'TextLayer.clipV': true,
  'LayerBase.coreV': true,
  'ShapeLayer.usedV': true,
  'ShapeLayer.pageV': true,
  'StickerAttr.v': true,
  'GlueParams.pressingV': true,
  'GlueParams.sewV': true,
  'GlueParams.holeV': true,
  'GlueParams.fitV': true,
  'CraftLayer.sewV': true,
  'CraftLayer.cordV': true,
  'CraftLayer.cordSim': true,
  'CraftLayer.underV': true,
  'CraftLayer.roundV': true,
  'CraftLayer.knotV': true,
  'CraftLayer.pipeV': true,
  'CraftLayer.cottonV': true,
  'CraftLayer.furV': true,
  'CraftLayer.bodyV': true,
  'CraftLayer.stemV': true,
  'PipeHandle.endsV': true,
  'CraftLayer.holeV': true,
  'CraftLayer.fitV': true,
  'TapeLayer.flakeV': true,
  'TapeLayer.edgeV': true,
  'TapeLayer.charV': true,
  'TapeLayer.laid': true,
  'TapeLayer.laid.v': true,
  'TapeLaid.v': true,
  'GlueLayer.laid': true,
  'GlueLayer.laid.over': true,
  'GlueLayer.laid.meet': true,
  'GlueLayer.laid.foot': true,
  'GlueLayer.laid.shade': true,
  'GlueLayer.laid.gel': true,
  'GlueLayer.laid.bridge': true,
  'GlueParams.threadV': 'comes with drawV 11 (model/look.ts)',
  'GlueLayer.laid.thread': true,
  'GlueLayer.laid.film': true,
  'GlitterLayer.metal': true,
  'TextLayer.written.e': true,
  'TextLayer.written.flow': true,
  'TextLayer.written.bite': true,
  'TextLayer.written.dent': true,
  'TextLayer.written.block': true,
  'AdventSettings.written.e': true,
  'AdventSettings.written.flow': true,
  'AdventSettings.written.bite': true,
  'AdventSettings.written.dent': true,
  'StoredStroke.e': true,
  'StoredStroke.dent': true,
  'StoredStroke.bite': true,
  'StoredStroke.wave': true,
  'Poke.f': true,
  'Poke.o': true,
  'Poke.onTape': true,
  'BurnMap.met': true,
  'FromDesk.folds': true,
  // left as they are
  'CardShape.foot': 'the person\'s "Flat at the bottom": off cannot be told from never asked',
  'PaperParams.folds': 'set by the Wrinkles slider on new cards too; the card mark foldedAs covers old cards',
  'CutParams.v': 'never saved: worked out from drawV',
  'CutParams.tagsFall': 'never saved: worked out from drawV',
  'CutParams.handCut': 'never saved: worked out from drawV',
  'CutParams.lips': 'never saved: worked out from drawV',
  'CutParams.steered': 'never saved: worked out from drawV',
  'CutParams.unevenRim': 'never saved: worked out from drawV',
  'CutParams.smallRound': 'never saved: worked out from drawV',
  'CutParams.snipJoins': 'never saved: worked out from drawV',
  'CutParams.clumsyJoins': 'never saved: worked out from drawV',
  'CutParams.roundByHand': 'never saved: worked out from drawV',
  'CutParams.eaten': 'never saved: worked out from burnedAs',
  'CutParams.held': 'never saved: worked out from burnedAs',
  'GlueParams.v': 'never saved: worked out from drawV',
  'PaperParams.rub': 'never saved: worked out from coreV',
  'PaperParams.splits': 'never saved: worked out from crackedAs',
  'PaperParams.edged': 'never saved: worked out from rubbedAs',
  'CutParams.leans': 'never saved: worked out from coreV',
  'PaperParams.used': 'a choice of the person; words on a piece that was plain would be something nobody chose, so old gift wrap is told that it is plain',
  'PaperParams.homeInk': 'never saved: worked out from printedAs',
  'PaperParams.template': 'never saved: worked out from drawV',
  'PaperParams.remains': 'never saved: worked out from tracedAs',
  'PaperParams.oneGrain': 'never saved: worked out from drawV',
  'BurnMap.edge': 'a map without it is given the ragged edge as it is read: drawn the same already',
  'BurnMap.v': 'the shape of the record',
  'CraftLayer.mend': 'a record of how the card broke: one tear under gold cannot become many cracks honestly',
  'GoldMend.v': 'the shape of the record',
  'CraftLayer.v': 'the shape of the record',
  'GlitterLayer.v': 'the shape of the record',
  'Project.version': 'the shape of the file',
  'PhotoAdjust.v': 'the shape of the record',
  'MoveTag.v': 'the shape of the record',
  'TextLayer.written.v': 'the shape of the record',
  'TapeHolds.v': 'the shape of the record',
  'CardCrease.v': 'the shape of the record',
  'CardShape.v': 'the shape of the record',
  'Pokes.v': 'the shape of the record',
  'FromDesk.v': 'the shape of the record',
  'Project.sheets.v': 'the shape of the record',
  'Project.popup.v': 'the shape of the record',
  'Project.quick.v': 'the shape of the record',
  'Finish.capture': 'absent: the camera of an old card, a choice of its own',
  'Lighting.rig': 'absent: the single lamp of an old card, a choice of its own',
  'Finish.handling': 'a slider: none on an old card may be what was chosen',
  'ImageLayer.printBorderMm': 'a width the person sets',
  'LayerBase.overEdge': 'a choice',
  'GlueLayer.wet': 'a choice',
  'GlueLayer.spots': 'a record of what was found on the photo',
  'Project.peels': 'a record of what was lifted',
  'LayerBase.sibling': 'who put it there',
  'Poke.b': 'which side the hole was poked from',
  'AdventSettings.written': 'whose hand it is in',
  'TextLayer.written': 'how the person chose to write',
  'Project.popup': 'the choices of what stands in a pop-up',
  'Project.editMode': 'a choice',
  'Project.desk': 'the scraps on the desk are a record of what was thrown away: they stay as they are',
};

// ---------------------------------------------------------------------------------------------------------- the walk

/** What of a card is drawn an older way, one kind of thing. */
export interface OlderItem {
  id: OlderKind;
  count: number;
  /** A whole sentence in plain words. */
  text: string;
}
export interface OlderLook {
  items: OlderItem[];
  /** Pieces that will look different. */
  pieces: number;
  /** What cannot be brought up to date, in plain words. */
  kept: string[];
}

const s = (n: number, one: string, many: string): string => (n === 1 ? one : many.replace('#', String(n)));

const SAY = {
  cut: (n: number) => s(n, '1 piece is cut and handled more like a real hand does it.', '# pieces are cut and handled more like a real hand does it.'),
  held: (n: number) => s(n, 'In 3D paper and photos 1 piece lies flat, or has a fold or a bent corner, where it was in one soft wave.', 'In 3D paper and photos # pieces lie flat, or have a fold or a bent corner, where they were in one soft wave.'),
  felt: (n: number) => s(n, 'In photos 1 piece of felt is shaded all the way round where it bends.', 'In photos # pieces of felt are shaded all the way round where they bend.'),
  clip: (n: number) => s(n, '1 line of clipped letters is cut out of print the way real scraps are.', '# lines of clipped letters are cut out of print the way real scraps are.'),
  paper: (n: number) => s(n, 'The paper of 1 thing wrinkles and creases a little differently.', 'The paper of # things wrinkles and creases a little differently.'),
  ink: (n: number) => s(n, '1 printed picture gets the colours a home printer can really print.', '# printed pictures get the colours a home printer can really print.'),
  tape: (n: number) => s(n, '1 strip of tape lies the way real tape does.', '# strips of tape lie the way real tape does.'),
  glue: (n: number) => s(n, '1 smear of glue looks more like real glue.', '# smears of glue look more like real glue.'),
  knots: (n: number) => s(n, '1 bow or button is tied with a knot.', '# bows and buttons are tied with a knot.'),
  stemRound: (n: number) => s(n, 'The film of 1 tinsel stem goes round what stands beside it.', 'The film of # tinsel stems goes round what stands beside them.'),
  sewn: (n: number) => s(n, '1 sewn or yarn thing is drawn as thread and yarn really lie.', '# sewn or yarn things are drawn as thread and yarn really lie.'),
  eyeDomes: (n: number) => s(n, 'In photos the clear domes of 1 pair of googly eyes are clean.', 'In photos the clear domes of # pairs of googly eyes are clean.'),
  eyes: (n: number) => s(n, 'In 3D paper and photos each of the 2 googly eyes lies on what is under it.', 'In 3D paper and photos each of the googly eyes of # pairs lies on what is under it.'),
  handleEnds: (n: number) => s(n, 'The twisted ends of 1 pipe cleaner handle stand outwards.', 'The twisted ends of # pipe cleaner handles stand outwards.'),
  burntStem: (n: number) => s(n, 'Of 1 burnt tinsel stem the bare wires are left, black and bent.', 'Of # burnt tinsel stems the bare wires are left, black and bent.'),
  burntBall: (n: number) => s(n, '1 burnt pom-pom is a charred ball, not a picture with a hole in it.', '# burnt pom-poms are charred balls, not pictures with a hole in them.'),
  cotton: (n: number) => s(n, '1 tuft of cotton wool is thick and soft, and nothing shows through it.', '# tufts of cotton wool are thick and soft, and nothing shows through them.'),
  sheenOfSticker: (n: number) => s(n, 'In 3D paper 1 sticker shines evenly, not in patches.', 'In 3D paper # stickers shine evenly, not in patches.'),
  sticker: (n: number) => s(n, '1 sticker gets a smooth die-cut edge.', '# stickers get a smooth die-cut edge.'),
  press: (n: number) => s(n, '1 piece shows how hard it was pressed down.', '# pieces show how hard they were pressed down.'),
  glitter: (n: number) => s(n, 'The glitter shines brighter.', 'The glitter shines brighter (# layers).'),
  pens: (n: number) => s(n, '1 handwritten or drawn thing is drawn with today’s pens.', '# handwritten or drawn things are drawn with today’s pens.'),
  tapeHoles: (n: number) => s(n, 'At 1 poked hole the upper strip of tape lies on the strip under it.', 'At # poked holes the upper strip of tape lies on the strip under it.'),
  holes: (n: number) => s(n, '1 poked hole is torn like real paper.', '# poked holes are torn like real paper.'),
  burnt: () => 'Burnt paper and Burned edges are eaten more unevenly.',
  flattened: (n: number) => s(n, '1 flattened-out piece has sharper creases.', '# flattened-out pieces have sharper creases.'),
  edge: () => 'The shape of the card’s edge shows also without a table.',
  fold: () => 'The fold of the card is softer, with less wear.',
  photo: () => 'Photos of the card are whiter and sharper, as a camera finishes them.',
  dust: () => 'Photos of the card show a trace of dust, as real paper does.',
  pageDust: () => 'In photos every page of the card has dust of its own.',
  curl: () => 'Standing up, the two sides of the card bend a little.',
  lies: () => 'Glued pieces that lap over each other lie down on the card beside the lap.',
  legs: () => 'Standing up, the card stands firmly on both its legs.',
  overFold: () => 'What lies over the fold bends with the card.',
  foldCreases: () => 'In 3D paper the creases of a crumpled card run right up to its fold and over it.',
  snips: () => 'The cuts of the decorative scissors round the card go on from each other.',
  creases: (n: number) => s(n, 'A crease goes on beyond the fold of the card.', '# creases go on beyond the fold of the card.'),
  backs: () => 'Inside, the card shows the plain back of its sheet, and its last page is like the front.',
  rims: () => 'Photos of the card show its cut edges and its fold as uneven as paper’s.',
  boardSide: () => 'In photos grey board has no pale line along its cut edges.',
  foil: () => 'Foil in photos of the card mirrors the room round it.',
  foilTape: () => 'Foil in photos of the card mirrors the room under clear tape too.',
  foilAlone: () => 'White fur on a card with foil is as light in photos of the card as without the foil.',
  pencil: () => 'Of pencil lines only short traces are left at the cut.',
  fibres: () => 'The loose fibres of coloured paper are fainter and more uneven, as on real sheets.',
  sheets: () => 'Coloured paper and grey board look as real sheets do.',
  strong: () => 'In photos strongly coloured card and paper is a little darker and less even, as real sheets are, and has no bright threads strewn over it.',
  strays: () => 'Coloured paper that is not blue has no stray orange fibres in photos.',
  flecks: () => 'In photos the pale flecks of bright yellow and orange paper are as plain as on real sheets.',
  holeRims: () => 'The rims of poked holes are bent paper in 3D paper too, as they are in photos.',
  foilEdge: () => 'The cut edge of foil is as thin and as crinkled as the foil.',
  foilGoes: () => 'The creases of foil go with the piece in photos of the card, and its cut edge is bent there as in 3D paper.',
  cracks: () => 'Print and writing break along the creases of crumpled paper.',
  coatCracks: () => 'The coat of glossy paper cracks in fine white lines along its creases.',
  rubbed: () => 'Print is rubbed off at the corners of cut pieces.',
  wood: () => 'The wooden table in photos of the card has a more natural grain.',
  woodWorn: () => 'The wooden table in photos of the card shows that it has been used for years.',
  hands: () => 'It shows that hands made it: a little dried glue, colour that rubbed off, fingerprints, worn corners.',
  sheen: () => 'Dark paper in photos of the card shows the grey sheen of its surface.',
  crumple: () => 'The creases of the crumpled card catch the light.',
  stamp: () => 'The stamp edge gets larger holes.',
  date: () => 'The date on the tape picture is sized to the picture.',
  over: () => 'Pieces that reach over the card’s edge stick out instead of being cut off there.',
} satisfies Record<string, (n: number) => string>;
export type OlderKind = keyof typeof SAY;

const KEPT = {
  mend: 'A gold mend stays as it was: it is how that card broke.',
  desk: 'Scraps on the desk stay as they are.',
} as const;

type Note = (kind: OlderKind, key: string) => void;
/** A piece, photo, lettering or shape: what the cut, the paper and the glue of the style are about. */
const isPiece = (l: Layer): l is Extract<Layer, { kind: 'image' | 'text' | 'shape' }> => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape';
const written = (l: Layer): boolean => l.kind === 'text' && !!l.written;

/** Every list of pieces of a card: the open page, the pages that wait, and what fell off a crumpled card. `page`: 0 = open. */
function lists(p: Project): { layer: Layer; on: boolean }[] {
  return [
    ...p.layers.map((layer) => ({ layer, on: true })),
    ...Object.values(p.opening?.parked ?? {}).flatMap((q) => q.layers.map((layer) => ({ layer, on: true }))),
    // (off the card: brought up to date too, so that one put back looks like the rest; not counted)
    ...(p.crease?.fell ?? []).map((f) => ({ layer: f.layer, on: false })),
  ];
}

/** Holes of the first form get today's: each sheet knows how many the tool had gone through before it (holes/make.ts). */
function newHoles(d: Draft<Project>, note: Note): void {
  const under = new Map<number, ID[]>();
  for (const pile of [d.layers, ...Object.values(d.opening?.parked ?? {}).map((q) => q.layers)])
    for (const l of pile) for (const q of l.pokes?.list ?? []) under.set(q.n, [...(under.get(q.n) ?? []), l.id]);
  const tapes = new Set(lists(d as Project).filter(({ layer }) => layer.kind === 'tape').map(({ layer }) => layer.id));
  const holes = (p: Pokes | undefined, o: (n: number) => number, id?: ID): void => {
    for (const q of p?.list ?? []) {
      if (id && tapes.has(id) && q.onTape !== N.HOLE_ON_TAPE) {
        q.onTape = N.HOLE_ON_TAPE;
        const all = under.get(q.n) ?? [];
        if (q.f === N.HOLE_FORM && all.slice(0, all.indexOf(id)).some((v) => tapes.has(v))) note('tapeHoles', String(q.n));
      }
      if (q.f === N.HOLE_FORM) continue;
      q.f = N.HOLE_FORM;
      const before = o(q.n);
      if (before) q.o = before;
      note('holes', String(q.n));
    }
  };
  for (const { layer: l } of lists(d as Project))
    holes(l.pokes, (n) => {
      const all = under.get(n) ?? [];
      return all.length - 1 - all.indexOf(l.id);
    }, l.id);
  holes(d.pokes, (n) => under.get(n)?.length ?? 0);
  for (const q of Object.values(d.opening?.parked ?? {})) holes(q.pokes, (n) => under.get(n)?.length ?? 0);
}

/** One piece (or thing) gets the marks a new one has. */
function newPiece(d: Draft<Project>, l: Draft<Layer>, on: boolean, say: Note): void {
  const note = (kind: OlderKind): void => void (on && say(kind, l.id));
  // (the marks of the kinds the factories make: craft things and glitter carry neither)
  if (l.kind !== 'craft' && l.kind !== 'glitter') {
    if ((l.handV ?? 0) < NEW_PIECE_MARKS.handV) {
      // (from handV 3 on only the folds of a hand that is not perfect are new: raytrace/shape/grips.ts)
      const folds = l.handV === 3, shows = !folds || (isPiece(l) && showsGrips(resolveLook(d as Project, l as Layer).cut));
      l.handV = NEW_PIECE_MARKS.handV;
      if (shows && isPiece(l) && !written(l)) note(folds ? 'held' : 'cut');
    }
    if (NEW_PIECE_MARKS.bentV && l.bentV !== NEW_PIECE_MARKS.bentV) {
      l.bentV = NEW_PIECE_MARKS.bentV;
      // (only felt reads it)
      if (isPiece(l) && !written(l) && resolveLook(d as Project, l as Layer).paper.type === 'felt') note('felt');
    }
  }
  if (isPiece(l) && (l.drawV ?? 0) < NEW_PIECE_MARKS.drawV) {
    // (from drawV 10 on only patterned scissors cut another way, cut/seatedJoins.ts, and the threads of hot glue are others; from 11 on only the scissors of a hand up to Kindergarten, cut/clumsyJoins.ts; from 12 on only what those of a hand below Weekend crafter cut round, cut/roundByHand.ts)
    const look = resolveLook(d as Project, l as Layer), was = l.drawV ?? 0;
    const shows = was < 10 || (was === 10 && (['pinking', 'deckle'].includes(look.cut.tool) || look.glue.type === 'hot-glue')) || (was < 12 && snipsClumsily(look.cut) && l.kind !== 'text') || (turnsSheet(look.cut) && l.kind !== 'text' && !(l.kind === 'shape' && STRAIGHT_SHAPES.includes(l.shape)));
    l.drawV = NEW_PIECE_MARKS.drawV;
    if (shows && !written(l)) note('cut');
  }
  if (isPiece(l) && NEW_PIECE_MARKS.coreV && l.coreV !== NEW_PIECE_MARKS.coreV) {
    // (to be seen where blades cut what is printed: a hand that is not perfect leans them)
    const { cut, paper } = resolveLook(d as Project, l as Layer), printed = !colouredThrough(getPaperType(paper.type), l.kind === 'image' || (l.kind === 'shape' && l.fill.kind === 'image'));
    l.coreV = NEW_PIECE_MARKS.coreV;
    if (printed && !written(l) && rimWander(cut) > 0 && bladesLean({ tool: cut.tool, leans: true })) note('cut');
  }
  if (l.kind === 'shape' && NEW_PIECE_MARKS.usedV && l.usedV !== NEW_PIECE_MARKS.usedV) {
    // (nothing to be seen: gift wrap that was plain stays so)
    const { paper } = resolveLook(d as Project, l as Layer);
    if (paper.type === 'wrapping' && paper.used === undefined) l.look.paper = { ...l.look.paper, used: 'plain' };
    l.usedV = NEW_PIECE_MARKS.usedV;
  }
  if (l.kind === 'shape' && NEW_PIECE_MARKS.pageV && l.pageV !== NEW_PIECE_MARKS.pageV) {
    // (the same of a page that was blank)
    const { paper } = resolveLook(d as Project, l as Layer);
    if (isPage(paper.type) && paper.used === undefined) l.look.paper = { ...l.look.paper, used: 'plain' };
    l.pageV = NEW_PIECE_MARKS.pageV;
  }
  if (l.kind === 'text' && l.clipV !== NEW_PIECE_MARKS.clipV) {
    l.clipV = NEW_PIECE_MARKS.clipV;
    if (!l.written && (l.fontId === 'ransom' || l.fontId === 'headline')) note('clip');
  }
  if ((l.kind === 'image' || l.kind === 'text' || l.kind === 'shape') && l.sticker && l.sticker.v !== DEFAULT_STICKER.v) {
    note(l.sticker.v === 2 ? 'sheenOfSticker' : 'sticker');
    l.sticker.v = DEFAULT_STICKER.v;
  }
  const glue = l.look?.glue;
  if (glue && glue.pressing !== undefined && glue.pressingV !== N.PRESSING_V) {
    glue.pressingV = N.PRESSING_V;
    note('press');
  }
  if (glue && glue.type === 'stitched' && (glue.sewV !== N.STITCH_MARKS.sewV || glue.holeV !== N.STITCH_MARKS.holeV || glue.fitV !== N.STITCH_MARKS.fitV)) {
    Object.assign(glue, N.STITCH_MARKS);
    note('sewn');
  }
  if (l.kind === 'craft' && (l.craft === 'thread' || l.craft === 'yarn')) {
    const want = l.craft === 'thread' ? N.STITCH_MARKS : { sewV: N.STITCH_MARKS.sewV, ...(l.yarn === 'cord' ? N.CORD_MARK : {}), ...(l.yarn === 'tinsel' ? N.TINSEL_MARK : l.yarn === 'pipe' ? N.PIPE_MARK : { ...N.REST_MARK, underV: Math.max(l.underV ?? 0, N.REST_MARK.underV) as 2 | 3 }), ...((l.yarn ?? 'wool') === 'wool' ? N.WOOL_MARK : {}) };
    if (Object.entries(want).some(([k, v]) => l[k as 'sewV' | 'holeV' | 'fitV' | 'cordV' | 'cordSim' | 'underV' | 'roundV' | 'pipeV' | 'furV' | 'stemV'] !== v)) {
      // (a stem that only lacks the last step: said as what it is)
      const only = l.yarn === 'tinsel' && Object.entries(want).every(([k, v]) => k === 'stemV' || l[k as 'pipeV' | 'furV' | 'sewV'] === v) && l.stemV === 1;
      Object.assign(l, want);
      note(only ? 'stemRound' : 'sewn');
    }
  }
  if (l.kind === 'craft' && (l.craft === 'button' || (l.craft === 'yarn' && l.yarn !== 'pipe' && l.yarn !== 'tinsel')) && N.KNOT_MARK.knotV && l.knotV !== N.KNOT_MARK.knotV) {
    Object.assign(l, N.KNOT_MARK);
    // (only what is tied looks another way)
    if (isTied(d as Project, l as CraftLayer)) note('knots');
  }
  if (l.kind === 'craft' && l.craft === 'cotton' && l.cottonV !== N.COTTON_MARK.cottonV) {
    Object.assign(l, N.COTTON_MARK);
    note('cotton');
  }
  if (l.kind === 'craft' && l.craft === 'eyes' && l.bodyV !== N.EYES_MARK.bodyV) {
    note(l.bodyV ? 'eyeDomes' : 'eyes');
    Object.assign(l, N.EYES_MARK);
  }
  if (l.kind === 'craft' && (l.craft === 'pompom' || (l.craft === 'yarn' && l.yarn === 'tinsel')) && l.bodyV !== N.BODY_MARK.bodyV) {
    Object.assign(l, N.BODY_MARK);
    // (a ball or a stem that never burnt looks as it did)
    if (l.burn && !l.handle) note(l.craft === 'pompom' ? 'burntBall' : 'burntStem');
  }
  if (l.kind === 'craft' && l.handle && l.handle.endsV !== N.ENDS_MARK.endsV) {
    l.handle = { ...l.handle, ...N.ENDS_MARK };
    if (l.handle.ends === 'twisted') note('handleEnds');
  }
  // a strip or a smear that a hand laid is laid as that hand lays one today. One without a record of a hand (a strip or smear the
  // program put there itself) stays the plain one it is today too. A strip of a moving part is as the maker of those lays it.
  if (l.kind === 'tape' && l.laid && !l.moves && l.laid.v < TAPE_LAID_VERSION) {
    l.laid = tapeLaid(l.laid.skill);
    note('tape');
  }
  // (every strip carries it, as a new one does; only glitter tape looks different for it)
  if (l.kind === 'tape' && l.flakeV !== N.TAPE_FLAKES) {
    l.flakeV = N.TAPE_FLAKES;
    if (l.tape === 'glitter') note('tape');
  }
  // (every strip carries this one too; only clear tape looks different for it)
  if (l.kind === 'tape' && l.edgeV !== N.TAPE_EDGE) {
    l.edgeV = N.TAPE_EDGE;
    if (l.tape === 'clear') note('tape');
  }
  // (nothing to be seen of it, and nothing said: it counts when the strip burns from now on. One that shrank before stays as short as it is)
  if (l.kind === 'tape' && l.charV !== NEW_PIECE_MARKS.charV) l.charV = NEW_PIECE_MARKS.charV;
  if (l.kind === 'glue' && l.laid && !l.sibling) {
    const now = { ...l.laid, ...N.glueLaid(l.glue, l.laid.skill) };
    if (Object.entries(now).some(([k, v]) => (l.laid as unknown as Record<string, unknown>)[k] !== v)) {
      l.laid = now;
      note('glue');
    }
  }
  if (l.kind === 'glitter' && l.metal !== N.GLITTER_METAL) {
    l.metal = N.GLITTER_METAL;
    if (l.depositId) note('glitter');
  }
  if (l.kind === 'text' && l.written) {
    let newer = false;
    for (const k of l.written.strokes ?? []) {
      if (k.e !== N.WRITTEN_EDGE) (k.e = N.WRITTEN_EDGE), (newer = true);
      if (k.t === 'poster' && k.wave !== N.PAINT_WAVE) (k.wave = N.PAINT_WAVE), (newer = true);
      if (N.PEN_DENT && N.dents(k.t) && (k.dent ?? 0) < N.PEN_DENT) (k.dent = N.PEN_DENT), (newer = true);
      if (N.DRAWN_BITE && N.bites(k.t) && k.bite !== N.DRAWN_BITE) (k.bite = N.DRAWN_BITE), (newer = true);
    }
    if (!l.written.strokes && l.written.e !== N.WRITTEN_EDGE) (l.written.e = N.WRITTEN_EDGE), (newer = true);
    if (!l.written.strokes && (l.written.flow ?? 0) < N.WRITTEN_FLOW) {
      // (from 2 to 3 only a child writes another way; big letters have a way of their own)
      if (l.written.flow !== 2 || (!l.written.block && ladderToResearch(resolveLook(d as Project, l as Layer).cut.skill) < ladderToResearch(CHILD_TO))) newer = true;
      l.written.flow = N.WRITTEN_FLOW;
    }
    if (!l.written.strokes && (l.written.bite ?? 0) < N.WRITTEN_BITE) {
      // (from 1 to 2 only what was burnt, punched or stained looks another way, and what lies over a hole in the card)
      if (!l.written.bite || l.burn || l.pokes || l.spill || [d, ...Object.values(d.opening?.parked ?? {})].some((q) => q.burn || q.pokes)) newer = true;
      l.written.bite = N.WRITTEN_BITE;
    }
    if (N.PEN_DENT && !l.written.strokes && (l.written.dent ?? 0) < N.PEN_DENT) { l.written.dent = N.PEN_DENT; if (N.dents(l.written.tool)) newer = true; }
    if (l.written.block && l.written.block !== N.WRITTEN_BLOCK) (l.written.block = N.WRITTEN_BLOCK), (newer = true);
    if (newer) note('pens');
  }
  if (l.fromDesk?.creased !== undefined && l.fromDesk.folds !== N.FROM_DESK_FOLDS) {
    l.fromDesk.folds = N.FROM_DESK_FOLDS;
    note('flattened');
  }
  if (l.burn && l.burn.met !== N.BURN_MET) {
    l.burn.met = N.BURN_MET;
    if (!d.burnedAs) note('burnt');
  }
}

/** What of a piece's look a card's marks change, beyond what `drawV` does (that is the cut, counted by itself). */
function rest(look: PieceLook): string {
  const { remains: _r, template: _t, oneGrain: _o, homeInk: _h, folds, ...paper } = look.paper;
  const { v: _v, ...glue } = look.glue;
  return JSON.stringify([paper, paper.wrinkle > 0 ? folds : 0, glue]);
}

/** Does this card trim its pieces only because nobody was asked when it was made? */
const trimsUnasked = (p: Project): boolean => p.background.overEdge === undefined && !p.background.imageAssetId && !p.opening;

/** Is there a piece on it that the card's edge cuts something off, and that will stick out? */
function over(p: Project, cut?: PieceLines): boolean {
  if (!trimsUnasked(p)) return false;
  const shown = groupIndex(p);
  return p.layers.some((l) => canStickOut(l) && !l.overEdge && !l.behind && !sticksOut(p, l) && shown.visible(l) && losesAtEdge(p, l, cut));
}

function walk(was: Project): { project: Project; look: OlderLook } {
  const seen = new Map<OlderKind, Set<string>>();
  const note: Note = (kind, key) => {
    let keys = seen.get(kind);
    if (!keys) seen.set(kind, (keys = new Set()));
    keys.add(key);
  };
  const changed = new Set<ID>();
  const piece: Note = (kind, key) => (changed.add(key), note(kind, key));

  const project = produce(was, (d) => {
    for (const { layer, on } of lists(d as Project)) newPiece(d, layer as Draft<Layer>, on, piece);
    newHoles(d, note);
    for (const b of [d.burn, ...Object.values(d.opening?.parked ?? {}).map((q) => q.burn)])
      if (b && b.met !== N.BURN_MET) {
        b.met = N.BURN_MET;
        if (!was.burnedAs) note('burnt', 'card');
      }

    // ---- the card itself
    const burns = d.background.edge === 'burned' || !!d.burn || lists(d as Project).some(({ layer }) => !!layer.burn || (isPiece(layer) && resolveLook(d as Project, layer).cut.tool === 'burned'));
    if (d.burnedAs !== NEW_CARD_MARKS.burnedAs) {
      d.burnedAs = NEW_CARD_MARKS.burnedAs;
      if (burns) note('burnt', 'card');
    }
    if (d.edgeSeen !== NEW_CARD_MARKS.edgeSeen) {
      d.edgeSeen = NEW_CARD_MARKS.edgeSeen;
      if (d.background.edge !== 'clean' && layoutOf(d as Project).surround !== 'table') note('edge', 'card');
    }
    if (d.foldedAs !== NEW_CARD_MARKS.foldedAs) d.foldedAs = NEW_CARD_MARKS.foldedAs;
    if (d.easedAs !== NEW_CARD_MARKS.easedAs) d.easedAs = NEW_CARD_MARKS.easedAs;
    if (d.printedAs !== NEW_CARD_MARKS.printedAs) d.printedAs = NEW_CARD_MARKS.printedAs;
    if (d.softFold !== NEW_CARD_MARKS.softFold) {
      d.softFold = NEW_CARD_MARKS.softFold;
      if (d.opening) note('fold', 'card');
    }
    if (d.finishedAs !== NEW_CARD_MARKS.finishedAs) {
      d.finishedAs = NEW_CARD_MARKS.finishedAs;
      if (finishingOf(d as Project)) note('photo', 'card');
    }
    if (d.dustedAs !== NEW_CARD_MARKS.dustedAs) {
      // (the front keeps the dust it had: only the other pages get their own)
      const had = d.dustedAs;
      d.dustedAs = NEW_CARD_MARKS.dustedAs;
      if (dustStrength(d as Project) > 0 && (!had || d.opening)) note(had ? 'pageDust' : 'dust', 'card');
    }
    if (d.curledAs !== NEW_CARD_MARKS.curledAs) {
      d.curledAs = NEW_CARD_MARKS.curledAs;
      if (d.opening) note('curl', 'card');
    }
    if (d.rimmedAs !== NEW_CARD_MARKS.rimmedAs) {
      const before = d.rimmedAs;
      d.rimmedAs = NEW_CARD_MARKS.rimmedAs;
      if (before ? lists(was).some(({ layer }) => isPiece(layer) && resolveLook(was, layer).paper.type === 'greyboard') : d.opening || lists(d as Project).some(({ layer }) => isPiece(layer))) note(before ? 'boardSide' : 'rims', 'card');
    }
    if (d.mirroredAs !== NEW_CARD_MARKS.mirroredAs) {
      const before = d.mirroredAs, tape = lists(d as Project).some(({ layer }) => layer.kind === 'tape');
      d.mirroredAs = NEW_CARD_MARKS.mirroredAs;
      if (needsOfCard(d as Project).has('foil')) {
        if (!before) note('foil', 'card');
        else if (before === 1 && tape) note('foilTape', 'card');
        note('foilAlone', 'card');
      }
    }
    if (d.fibredAs !== NEW_CARD_MARKS.fibredAs) {
      d.fibredAs = NEW_CARD_MARKS.fibredAs;
      note('fibres', 'card');
    }
    if ((d.measuredAs ?? 0) < NEW_CARD_MARKS.measuredAs) {
      // (2 and 3: only what becomes of coloured paper)
      const before: number | undefined = d.measuredAs, newest: number = NEW_CARD_MARKS.measuredAs, measured = (id: string): boolean => id === 'construction' || (!before && id === 'greyboard');
      d.measuredAs = NEW_CARD_MARKS.measuredAs;
      const g = d.background;
      const used = [[g.paper.type, g.color], ...lists(was).flatMap(({ layer }) => (isPiece(layer) ? [[resolveLook(was, layer).paper.type, layer.kind === 'shape' && layer.fill.kind === 'color' ? layer.fill.color : layer.kind === 'text' ? layer.palette[0] : undefined]] : []))] as [string, string | undefined][];
      if (before !== 3 && used.some(([id]) => measured(id))) {
        if (!before) note('sheets', 'card');
        else { if (before === 1) note('strays', 'card'); note('flecks', 'card'); }
      }
      if (newest >= 4 && used.some(([id, colour]) => dyedOf(colour ? hexLinear(colour) : [0.9, 0.9, 0.9], id))) note('strong', 'card');
      // (a card of grey board keeps its colour in itself: the board's own goes along, a chosen one stays)
      if (!before && g.paper.type === 'greyboard' && !g.paper.tint && g.color === getPaperType('greyboard').baseColor) g.color = MEASURED_GREY_BOARD;
    }
    if (NEW_CARD_MARKS.crackedAs && (d.crackedAs ?? 0) < NEW_CARD_MARKS.crackedAs) {
      const first = d.crackedAs !== undefined;
      d.crackedAs = NEW_CARD_MARKS.crackedAs;
      const sharp = (q: { wrinkle: number }): boolean => q.wrinkle > 0.35;
      if (d.crease || d.pinches || sharp(d.background.paper) || lists(was).some(({ layer }) => isPiece(layer) && !written(layer) && (layer.pinches || sharp(resolveLook(was, layer).paper)))) note(first ? 'coatCracks' : 'cracks', 'card');
    }
    if (NEW_CARD_MARKS.rubbedAs && d.rubbedAs !== NEW_CARD_MARKS.rubbedAs) {
      d.rubbedAs = NEW_CARD_MARKS.rubbedAs;
      // (a shape cut from white paper in one colour has no print either: pieceColour.ts asks its picture, here it is told all the same)
      if (lists(was).some(({ layer }) => isPiece(layer) && !written(layer) && edgeWearOf(resolveLook(was, layer), 'sticker' in layer && !!layer.sticker, was.finish.handling ?? 0))) note('rubbed', 'card');
    }
    if (d.tracedAs !== NEW_CARD_MARKS.tracedAs) {
      d.tracedAs = NEW_CARD_MARKS.tracedAs;
      note('pencil', 'card');
    }
    if (d.leggedAs !== NEW_CARD_MARKS.leggedAs) {
      // (2: only for a foot narrower than the card)
      if (d.opening && (!d.leggedAs || (d.opening.fold === 'top' && d.background.shape))) note('legs', 'card');
      d.leggedAs = NEW_CARD_MARKS.leggedAs;
    }
    if (d.snippedAs !== NEW_CARD_MARKS.snippedAs) {
      d.snippedAs = NEW_CARD_MARKS.snippedAs;
      if (d.background.shape && snipped(cardEdgeTool(d as Project)) && makerSkill(d as Project) < 1) note('snips', 'card');
    }
    if (NEW_CARD_MARKS.liesAs && d.liesAs !== NEW_CARD_MARKS.liesAs) {
      d.liesAs = NEW_CARD_MARKS.liesAs;
      // (one piece alone lies as it did)
      if (lists(d as Project).some((list, _, all) => isPiece(list.layer) && all.some((o) => o.layer !== list.layer && isPiece(o.layer)))) note('lies', 'card');
    }
    if (d.creasedAs !== NEW_CARD_MARKS.creasedAs) {
      d.creasedAs = NEW_CARD_MARKS.creasedAs;
      if (d.opening && d.crease) note('foldCreases', 'card');
    }
    if (d.crossedAs !== NEW_CARD_MARKS.crossedAs) {
      d.crossedAs = NEW_CARD_MARKS.crossedAs;
      if (d.opening && overTheFold(was)) note('overFold', 'card');
    }
    for (const q of [d.pinches, ...Object.values(d.opening?.parked ?? {}).map((c) => c.pinches)])
      for (const one of q?.list ?? []) if (one.kind === 'crease' && one.across !== N.CREASE_ACROSS) {
        one.across = N.CREASE_ACROSS;
        if (d.opening) note('creases', String(one.n));
      }
    if (d.backedAs !== NEW_CARD_MARKS.backedAs) {
      d.backedAs = NEW_CARD_MARKS.backedAs;
      if (d.opening && hasSkin(getPaperType(d.background.paper.type))) {
        // (a page with something on it had the colour written down that an empty one had: it gets the one it has now)
        const now = d as Project;
        for (const page of PAGE_IDS) {
          if (page === 'front') continue;
          const old = blankColour(was, page), face = page === d.opening.open ? d.background : d.opening.parked[page]?.face;
          if (face && !face.imageAssetId && face.color === old) face.color = blankColour(now, page);
        }
        note('backs', 'card');
      }
    }
    if (NEW_CARD_MARKS.pokedAs && d.pokedAs !== NEW_CARD_MARKS.pokedAs) {
      d.pokedAs = NEW_CARD_MARKS.pokedAs;
      const bent = (q: { pokes?: Pokes }): boolean => !!q.pokes?.list.some((h) => h.f === 2);
      if (bent(d as Project) || lists(d as Project).some(({ layer }) => bent(layer))) note('holeRims', 'card');
    }
    if (d.foiledAs !== NEW_CARD_MARKS.foiledAs) {
      if (lists(d as Project).some(({ layer }) => isPiece(layer) && isCutFoil(resolveLook(d as Project, layer), layer))) note(d.foiledAs ? 'foilGoes' : 'foilEdge', 'card');
      d.foiledAs = NEW_CARD_MARKS.foiledAs;
    }
    const w = d.advent && (d.advent.written ??= {});
    if (w && (w.e !== N.WRITTEN_EDGE || (w.flow ?? 0) < N.WRITTEN_FLOW || (w.bite ?? 0) < N.WRITTEN_BITE || (w.dent ?? 0) < N.PEN_DENT)) {
      // (nothing was burnt or punched in a slip: nothing to be seen of a bite from 1 to 2)
      const seen = w.e !== N.WRITTEN_EDGE || (w.flow ?? 0) < N.WRITTEN_FLOW || !w.bite || (w.dent ?? 0) < N.PEN_DENT;
      Object.assign(w, { e: N.WRITTEN_EDGE, flow: w.flow === 3 ? 3 : N.WRITTEN_FLOW, bite: Math.max(w.bite ?? 0, N.WRITTEN_BITE) as 1 | 2, ...((w.dent ?? 0) < N.PEN_DENT ? { dent: N.PEN_DENT as 1 | 2 } : {}) });
      if (seen) note('pens', 'advent');
    }
    if (d.woodAs !== NEW_CARD_MARKS.woodAs) {
      if (['wood', 'dark-wood', 'cutting-mat'].includes(d.background.surface)) note(d.woodAs ? 'woodWorn' : 'wood', 'card');
      d.woodAs = NEW_CARD_MARKS.woodAs;
    }
    if (NEW_CARD_MARKS.markedAs && d.markedAs !== NEW_CARD_MARKS.markedAs) {
      d.markedAs = NEW_CARD_MARKS.markedAs;
      if (handsShow(d as Project)) note('hands', 'card');
    }
    if (d.sheenAs !== NEW_CARD_MARKS.sheenAs) {
      d.sheenAs = NEW_CARD_MARKS.sheenAs;
      note('sheen', 'card');
    }
    if (d.crease && d.crease.lit !== N.CREASE_LIT) {
      d.crease.lit = N.CREASE_LIT;
      note('crumple', 'card');
    }
    // as on a card made today: not one that a photo fills, nor one that opens (those trim by design); a chosen "cut" stays
    // (whether that shows on this card: `over`, below)
    if (trimsUnasked(was)) d.background.overEdge = 'out';
    const shape = d.background.shape;
    if (shape?.kind === 'stamp' && shape.hole === undefined) {
      shape.hole = STAMP_HOLE_USUAL;
      note('stamp', 'card');
    }
    const vhs = d.finish.capture?.vhs;
    if (vhs && vhs.stampFit === false) {
      vhs.stampFit = true;
      if (d.finish.capture!.mode === 'vhs' && vhs.stamp.show) note('date', 'card');
    }
  });

  // what the card's marks for wrinkles and home printing change shows in the looks of its pieces
  const after = new Map(lists(project).map((e) => [e.layer.id, e.layer] as const));
  for (const { layer, on } of lists(was)) {
    if (!on || !isPiece(layer) || written(layer)) continue;
    const a = resolveLook(was, layer), now = after.get(layer.id)!, b = resolveLook(project, now);
    if (rest(a) !== rest(b)) piece('paper', layer.id);
    const printed = layer.kind === 'image' || (layer.kind === 'shape' && layer.fill.kind === 'image');
    if (!was.printedAs && printed && printsDull(b.paper.type, b.paper.printMode)) piece('ink', layer.id);
  }
  const front = [cardPaperOf(was), cardPaperOf(project)] as const;
  if (front[0].wrinkle > 0 && front[0].folds !== front[1].folds) note('paper', 'card');
  const bg = was.background;
  if (!was.printedAs && bg.imageAssetId && printsDull(bg.paper.type, bg.paper.printMode === 'none' ? 'photo' : bg.paper.printMode)) note('ink', 'card');

  const items = (Object.keys(SAY) as OlderKind[]).flatMap((id) => {
    const count = seen.get(id)?.size ?? 0;
    return count ? [{ id, count, text: SAY[id](count) }] : [];
  });
  const kept: string[] = [];
  if (lists(was).some(({ layer }) => layer.kind === 'craft' && layer.craft === 'gold' && !layer.mend)) kept.push(KEPT.mend);
  if (was.desk?.events.some((e) => e.k === 'discard')) kept.push(KEPT.desk);
  return { project, look: { items, pieces: changed.size, kept } };
}

// ----------------------------------------------------------------------------------------------------------- asked for

const known = new WeakMap<Project, { project: Project; look: OlderLook }>();
function walked(p: Project): { project: Project; look: OlderLook } {
  let w = known.get(p);
  if (!w) known.set(p, (w = walk(p)));
  return w;
}

/**
 * What of this card is drawn an older way; `items` empty: the card looks as one made today would. `cut`: the lines its pieces are cut
 * along, where they are known: without them a piece near the edge counts by its box.
 */
export function olderLook(p: Project, cut?: PieceLines): OlderLook {
  const { look } = walked(p);
  return over(p, cut) ? { ...look, items: [...look.items, { id: 'over', count: 1, text: SAY.over() }] } : look;
}
/** The card with everything drawn as today. The same object when there is nothing to give. */
export const toNewestLook = (p: Project): Project => walked(p).project;
/** Does anything of the card look different once it is brought up to date? */
export const hasOlderLook = (p: Project, cut?: PieceLines): boolean => olderLook(p, cut).items.length > 0;
