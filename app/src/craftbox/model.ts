/**
 * The craft box: things glued on that are not paper (cotton wool, buttons, googly eyes, yarn). Pure: what a craft
 * layer is made of, what has to be rebuilt when it changes (craftSpec) and where it is (for picking and outlines).
 * A layer's place, turn and flip are NOT part of the build: moving or turning a thing never builds it again.
 */
import type { BurnMap } from '../model/burn';
import { BODY_MARK, CORD_MARK, COTTON_MARK, ENDS_MARK, EYES_MARK, KNOT_MARK, PIPE_MARK, REST_MARK, STITCH_MARKS, TINSEL_MARK, WOOL_MARK } from '../model/newMarks';
import { cardOutline } from '../cut/cardOutline';
import { glueLocalBox, layerScaleXY, strokeOutline, type LocalBox } from '../engine/layerGeometry';
import { marchingSquares } from '../geometry/contour';
import { area, pointInRings, rdp } from '../geometry/polygon';
import { groupIndex } from '../model/groups';
import { getPaperType } from '../model/papers';
import { resolveLook } from '../model/look';
import type { CraftKind, CraftLayer, GoldMend, Layer, PipeHandle, Project, StitchKind, Vec2 } from '../model/types';
import { tiesBows, tiesOnTop } from './knot';
import { wordLines, threadMm } from './stitches';
import { NEEDLE_DEFAULT } from './pins';
import { HANDLE_MM, handleForm, handleTopMm, ROUND_EDGE_MM, STEP, type HandleLook } from './handle';
import { pomTopMm } from './pompom';
import type { CottonLook } from './cotton';
import { newId, randomSeed } from '../util/random';

export const CRAFT_KINDS: readonly CraftKind[] = ['cotton', 'button', 'eyes', 'yarn', 'pin', 'thread', 'pins', 'gold', 'post', 'pompom'];
/** What the craft box flyout offers: a card goes through the post from its own menu. */
export const CRAFT_OFFERED: readonly CraftKind[] = ['cotton', 'button', 'eyes', 'yarn', 'pompom', 'pin', 'thread', 'pins', 'gold'];

/** Capital height of a sewn word (mm at scale 1). */
export const WORD_CAP_MM = 14;
/** Letters are small and curved: shorter stitches (mm). */
export const WORD_STITCH_MM = 2.2;
export const STITCH_KINDS: readonly { value: StitchKind; label: string; hint: string }[] = [
  { value: 'running', label: 'Running', hint: 'Running stitch: in and out, a dashed line.' },
  { value: 'back', label: 'Back', hint: 'Back stitch: an unbroken line.' },
  { value: 'cross', label: 'Cross', hint: 'Cross stitch: a row of little crosses.' },
];


export const CRAFT_DEFAULTS: Record<CraftKind, { name: string; sizeMm: number; color: string; minMm: number; maxMm: number }> = {
  cotton: { name: 'Cotton wool', sizeMm: 26, color: '#f6f5f2', minMm: 8, maxMm: 60 },
  button: { name: 'Button', sizeMm: 13, color: '#c23b33', minMm: 6, maxMm: 30 },
  eyes: { name: 'Googly eyes', sizeMm: 10, color: '#ffffff', minMm: 5, maxMm: 24 },
  yarn: { name: 'Yarn', sizeMm: 3, color: '#b3262c', minMm: 1, maxMm: 5 },
  pin: { name: 'Split pin', sizeMm: 5.5, color: '#c99a3c', minMm: 4, maxMm: 12 },
  thread: { name: 'Needle and thread', sizeMm: 0.85, color: '#b3262c', minMm: 0.5, maxMm: 1.6 },
  /** sizeMm is how wide a hole the needle makes. */
  pins: { name: 'Pin holes', sizeMm: NEEDLE_DEFAULT, color: '#3a332c', minMm: 0.4, maxMm: 2.6 },
  /** sizeMm is how wide the seam of gold is. */
  gold: { name: 'Gold mend', sizeMm: 1.6, color: '#d6a948', minMm: 0.8, maxMm: 4.5 },
  post: { name: 'Through the post', sizeMm: 1, color: '#2b2a33', minMm: 1, maxMm: 1 },
  /** sizeMm is how wide the ball is, to where most of its fibres end. */
  pompom: { name: 'Pom-pom', sizeMm: 20, color: '#c4161c', minMm: 6, maxMm: 50 },
};

/** A pipe cleaner, fuzzy or of tinsel. */
export const isPipe = (yarn?: CraftLayer['yarn']): boolean => yarn === 'pipe' || yarn === 'tinsel';

/** How big a new one is, mm. Knitting wool lies about a tenth thicker than its number: 3.4 mm, as measured on a real card. Cord is thinner. */
export const newSizeMm = (craft: CraftKind, yarn?: CraftLayer['yarn']): number => (craft === 'yarn' && yarn === 'cord' ? 2.4 : craft === 'yarn' && isPipe(yarn) ? 6 : CRAFT_DEFAULTS[craft].sizeMm);
/** The thicknesses offered for it, mm. */
export const sizeRange = (craft: CraftKind, yarn?: CraftLayer['yarn']): [number, number] => (craft === 'yarn' && isPipe(yarn) ? [4, 8] : [CRAFT_DEFAULTS[craft].minMm, CRAFT_DEFAULTS[craft].maxMm]);
/** A pipe cleaner is a kind of yarn that keeps a thickness of its own in the tool. */
export const sizeKey = (craft: CraftKind, yarn?: CraftLayer['yarn']): CraftKind | 'pipe' => (craft === 'yarn' && isPipe(yarn) ? 'pipe' : craft);

/** The lines a needle and thread layer is sewn along, layer-local canvas px. */
export function threadStrokes(layer: CraftLayer, pxPerMm: number): Vec2[][] {
  if (layer.word) return wordLines(layer.word, WORD_CAP_MM * pxPerMm);
  return layer.path?.length ? [layer.path] : [];
}

/** How thick its thread is, mm: a thickness of its own if it has one, else what a hand of this skill sews with (version 2). */
export const threadSizeMm = (layer: CraftLayer, skill: number): number => (layer.sewV === 2 && layer.sizeMm === CRAFT_DEFAULTS.thread.sizeMm ? threadMm(skill) : layer.sizeMm);

/** A new craft layer at (x, y) canvas px. `path` is relative to (x, y). */
export function createCraftLayer(craft: CraftKind, x: number, y: number, opts: Partial<Pick<CraftLayer, 'sizeMm' | 'color' | 'yarn' | 'pom' | 'path' | 'name' | 'seed' | 'stitch' | 'word' | 'sewn' | 'holes' | 'mend' | 'overEdge' | 'handle'>> = {}): CraftLayer {
  const d = CRAFT_DEFAULTS[craft];
  return {
    id: newId('l_'),
    kind: 'craft',
    v: 1,
    craft,
    name: opts.name ?? (craft === 'yarn' && isPipe(opts.yarn) ? 'Pipe cleaner' : d.name),
    visible: true,
    locked: false,
    transform: { x, y, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: {},
    seed: opts.seed ?? randomSeed(),
    sizeMm: opts.sizeMm ?? newSizeMm(craft, opts.yarn),
    color: opts.color ?? d.color,
    ...(craft === 'yarn' ? { yarn: opts.yarn ?? 'wool', sewV: STITCH_MARKS.sewV, ...(opts.yarn === 'cord' ? CORD_MARK : {}), ...(opts.yarn === 'tinsel' ? TINSEL_MARK : isPipe(opts.yarn) ? PIPE_MARK : REST_MARK), ...((opts.yarn ?? 'wool') === 'wool' ? WOOL_MARK : {}) } : {}),
    ...(craft === 'pompom' ? { pom: opts.pom ?? 'tinsel' } : {}),
    ...(craft === 'cotton' ? COTTON_MARK : {}),
    ...(craft === 'button' || (craft === 'yarn' && !isPipe(opts.yarn)) ? KNOT_MARK : {}),
    ...(craft === 'eyes' ? EYES_MARK : craft === 'pompom' || (craft === 'yarn' && opts.yarn === 'tinsel') ? BODY_MARK : {}),
    ...(opts.path ? { path: opts.path } : {}),
    ...(craft === 'thread' ? { stitch: opts.stitch ?? 'back', ...STITCH_MARKS } : {}),
    ...(opts.word ? { word: opts.word } : {}),
    ...(opts.sewn ? { sewn: opts.sewn } : {}),
    ...(opts.holes ? { holes: opts.holes } : {}),
    ...(opts.mend ? { mend: opts.mend } : {}),
    ...(opts.overEdge ? { overEdge: opts.overEdge } : {}),
    ...(opts.handle && isPipe(opts.yarn) ? { handle: opts.handle } : {}),
  };
}

/** How carefully it was stuck on: the piece's own skill, else the card's, else the style's. */
export function craftSkill(project: Project, layer: CraftLayer): number {
  return layer.look.cut?.skill ?? project.pieceDefaults?.skill ?? resolveLook(project, layer).cut.skill;
}

/** So far (canvas px) round its middle a rigid thing looks for the highest paper to rest on. */
export const restReach = (l: Pick<CraftLayer, 'craft' | 'sizeMm' | 'transform'>, pxPerMm: number): number => (l.craft === 'eyes' ? l.sizeMm : l.sizeMm * 0.25) * Math.abs(l.transform.scale) * pxPerMm;

/** How high a thing stands above what it is glued on (mm at scale 1; an upper bound, for shadows). */
export function craftTopMm(craft: CraftKind, sizeMm: number, handle?: PipeHandle): number {
  switch (craft) {
    case 'cotton':
      return Math.min(9, sizeMm * 0.3 + 1);
    case 'button':
      return sizeMm * 0.3 + 0.5;
    case 'eyes':
      return sizeMm * 0.45;
    case 'yarn':
      return handle ? handleTopMm(sizeMm, handle.heightMm, handle.lean) : sizeMm * 2.4;
    case 'pin':
      return sizeMm * 0.14 + 0.2;
    case 'thread':
      return sizeMm * 1.8;
    case 'pins':
      return 0.4;
    case 'gold':
      return sizeMm * 0.6 + 0.1;
    case 'post':
      return 0.05;
    case 'pompom':
      return pomTopMm(sizeMm);
  }
}

/** Everything a sprite is made from. */
export interface CraftSpec {
  kind: CraftKind;
  /** Always 0, 0: a sprite is built around its layer's own origin. */
  x: number;
  y: number;
  sizeMm: number;
  color: string;
  seed: number;
  skill: number;
  yarn?: 'cord' | 'wool' | 'pipe' | 'tinsel';
  /** Cord as it is made today (CraftLayer.cordV). */
  cord?: 2;
  /** It comes to rest as a bundle of strands does (CraftLayer.cordSim, rest.ts); `held`: the strips of tape over it, build px. */
  rests?: 1;
  /** Where it is tied there is a knot (CraftLayer.knotV, knot.ts). */
  knot?: 1;
  held?: Vec2[][];
  /** Needle and thread: the holes fit (CraftLayer.fitV). */
  fitV?: 1;
  /** Pipe cleaner or tinsel as made today (CraftLayer.pipeV). */
  pipeV?: 2;
  /** Cotton wool as made today (CraftLayer.cottonV). */
  cottonV?: 2;
  /** Its fur stands dense in a photo (CraftLayer.furV). */
  furV?: 1;
  /** Build px around the origin. */
  path?: [number, number][];
  /** A pipe cleaner that stands up. */
  handle?: HandleLook;
  /** Needle and thread: the lines (build px), the stitch, and how big the smallest readable thing is (mm). */
  strokes?: [number, number][][];
  stitch?: StitchKind;
  room?: number;
  /** Stitch length (mm; absent: the usual). */
  len?: number;
  /** Needle and thread, version 2 (stitches.ts): flat, its thickness by the hand. */
  v?: 2;
  /** Needle and thread: the new laced holes (thread.ts). */
  holeV?: 2;
  /** A seam round a piece (no knots hang out at corners), its holes alone, or its reverse. */
  seam?: boolean;
  show?: 'holes' | 'back' | 'backHoles';
  /** Button: the colour of the thread it is sewn on with. */
  sewn?: string;
  /** Pin holes: flat x, y, radius in build px. */
  holes?: number[];
  /** Gold mend: the pale inside of the card's paper, and the card's outline (build px around the origin). */
  core?: string;
  clip?: [number, number][][];
  mend?: GoldMend;
  /** Through the post: the trip, and the card (build px around the origin: x0, y0, width, height). */
  trip?: number;
  card?: [number, number, number, number];
  /** Through the post: beads that take no ink (hot glue): their lines and half widths, build px around the origin. */
  bare?: { r: number; line: Vec2[] }[];
  /** Pom-pom: with strips of film, or plain. */
  pom?: 'tinsel' | 'fluffy';
  /** ... and what fire left of it, where that is a ball still, or a stem of bare wire (CraftLayer.bodyV); `pxPerMm`: of the map. */
  fire?: { map: BurnMap; pxPerMm: number };
  /** Eyes: the way "down" lies in the sprite (radians), for the loose pupils. */
  down?: number;
}

/** What a tear shows of the card: board printed on top is pale inside; dyed paper is its own colour, paler. */
function paleCore(hex: string, dyed: boolean): string {
  const n = parseInt(hex.slice(1), 16), t = dyed ? 0.4 : 0;
  return '#' + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - t) + 255 * t).toString(16).padStart(2, '0')).join('');
}

/** The strips of tape laid over a line of yarn later, in its own build px (to half a millimetre, so that a nudge builds nothing). */
function tapeOver(project: Project, layer: CraftLayer, buildScale: number): Vec2[][] {
  const t = layer.transform, mm = project.canvas.dpi / 25.4, [kx, ky] = layerScaleXY(t, 1), c = Math.cos(t.rotation), s = Math.sin(t.rotation), groups = groupIndex(project), path = layer.path ?? [], from = project.layers.findIndex((l) => l.id === layer.id), room = layer.sizeMm * mm;
  const xs = path.map((p) => p[0]), ys = path.map((p) => p[1]), round = (v: number): number => Math.round((v / mm) * 2) * 0.5 * mm;
  return from < 0 || !path.length ? [] : project.layers.slice(from + 1).flatMap((l) => {
    if (l.kind !== 'tape' || !groups.visible(l)) return [];
    const q = l.transform, [hx, hy] = [(l.lengthMm / 2) * mm * Math.abs(q.scale), (l.widthMm / 2) * mm * Math.abs(q.scale)], a = Math.cos(q.rotation), b = Math.sin(q.rotation);
    const quad = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([x, y]): Vec2 => {
      const X = q.x + a * x - b * y - t.x, Y = q.y + b * x + a * y - t.y, u = (c * X + s * Y) / (kx || 1), v = (c * Y - s * X) / (ky || 1);
      return [round(t.flipX ? -u : u), round(v)];
    });
    const X = quad.map((p) => p[0]), Y = quad.map((p) => p[1]);
    if (Math.max(...X) < Math.min(...xs) - room || Math.min(...X) > Math.max(...xs) + room || Math.max(...Y) < Math.min(...ys) - room || Math.min(...Y) > Math.max(...ys) + room) return [];
    return [quad.map(([x, y]): Vec2 => [x * buildScale, y * buildScale])];
  });
}

/** Of a pom-pom or a lying tinsel stem (CraftLayer.bodyV) something stays wherever it burnt: a charred lump, or its wires. */
export const staysBurnt = (l: Layer): l is CraftLayer => l.kind === 'craft' && l.bodyV === 1 && (l.craft === 'pompom' || (l.craft === 'yarn' && l.yarn === 'tinsel' && !l.handle));

export function craftSpec(project: Project, layer: CraftLayer, buildScale: number): CraftSpec {
  const t = layer.transform;
  const spec: CraftSpec = { kind: layer.craft, x: 0, y: 0, sizeMm: layer.sizeMm, color: layer.color, seed: layer.seed >>> 0, skill: craftSkill(project, layer) };
  if (layer.craft === 'yarn') spec.yarn = layer.yarn ?? 'wool';
  if (layer.knotV === 1 && (layer.craft === 'button' || (layer.craft === 'yarn' && !isPipe(layer.yarn)))) spec.knot = 1;
  if (layer.craft === 'pompom') spec.pom = layer.pom ?? 'tinsel';
  if (layer.burn && staysBurnt(layer)) spec.fire = { map: layer.burn, pxPerMm: project.canvas.dpi / 25.4 };
  if (layer.craft === 'cotton' && layer.cottonV === 2) spec.cottonV = 2;
  if (layer.craft === 'yarn' && layer.sewV === 2) spec.v = 2;
  if (spec.yarn === 'cord' && layer.craft === 'yarn' && layer.cordV === 2) spec.cord = 2;
  if (isPipe(spec.yarn) && layer.pipeV === 2) spec.pipeV = 2;
  if (spec.yarn === 'pipe' && layer.furV === 1) spec.furV = 1;
  if (layer.craft === 'yarn' && layer.cordSim === 1 && !isPipe(spec.yarn)) { spec.rests = 1; const held = tapeOver(project, layer, buildScale); if (held.length) spec.held = held; }
  if (layer.craft === 'post') {
    const { widthPx: W, heightPx: H } = project.canvas;
    spec.trip = layer.trip ?? 0.5;
    // (hot glue takes no ink and holds no dirt: its beads are left clean)
    const groups = groupIndex(project);
    spec.bare = project.layers.flatMap((l) => {
      if (l.kind !== 'glue' || l.glue !== 'hot-glue' || !groups.visible(l)) return [];
      const g = l.transform, [kx, ky] = layerScaleXY(g, 1), c = Math.cos(g.rotation), s = Math.sin(g.rotation);
      return l.strokes.map((q) => ({
        r: (q.widthMm / 2) * (project.canvas.dpi / 25.4) * Math.abs(kx) * buildScale,
        line: q.points.map(([x, y]) => {
          const X = x * (g.flipX ? -kx : kx), Y = y * ky;
          return [(g.x + c * X - s * Y - t.x) * buildScale, (g.y + s * X + c * Y - t.y) * buildScale] as Vec2;
        }),
      }));
    });
    spec.card = [-t.x * buildScale, -t.y * buildScale, W * buildScale, H * buildScale];
    return spec;
  }
  if (layer.craft === 'gold') {
    const local = ([x, y]: readonly number[]): [number, number] => [Math.round((x - t.x) * buildScale * 10) / 10, Math.round((y - t.y) * buildScale * 10) / 10];
    const { widthPx: W, heightPx: H } = project.canvas, paper = getPaperType(project.background.paper.type);
    spec.path = (layer.path ?? []).map(([x, y]) => [x * buildScale, y * buildScale]);
    if (layer.mend) {
      const by = (l: readonly Vec2[]): Vec2[] => l.map(([x, y]) => [x * buildScale, y * buildScale]);
      spec.mend = { ...layer.mend, from: [], cracks: layer.mend.cracks.map((c) => ({ ...c, line: by(c.line) })), chips: layer.mend.chips.map(by) };
    }
    spec.core = paleCore(paper.dyedThrough ? project.background.color : paper.coreColor, paper.dyedThrough);
    spec.clip = (cardOutline(project)?.rings ?? [[[0, 0], [W, 0], [W, H], [0, H]]]).map((r) => r.map(local));
    return spec;
  }
  if (layer.craft === 'thread') {
    const px = project.canvas.dpi / 25.4;
    spec.strokes = threadStrokes(layer, px).map((l) => l.map(([x, y]) => [x * buildScale, y * buildScale]));
    spec.stitch = layer.stitch ?? 'back';
    spec.room = layer.word ? WORD_CAP_MM : 40;
    if (layer.sewV === 2) {
      spec.v = 2;
      spec.sizeMm = threadSizeMm(layer, spec.skill);
      if (layer.holeV === 2) spec.holeV = 2;
      if (layer.fitV === 1) spec.fitV = 1;
    }
    if (layer.word) spec.len = WORD_STITCH_MM;
  } else if (layer.craft === 'pins') // (the far side of the leaf sees them left for right; where they were pricked is the layer's own transform)
    spec.holes = (layer.holes ?? []).map((v, i) => Math.round(v * buildScale * (layer.reverse && i % 3 === 0 ? -100 : 100)) / 100);
  else if (layer.handle && layer.path?.length) spec.handle = handleLook(project, layer);
  else if (layer.path?.length) spec.path = layer.path.map(([x, y]) => [x * buildScale, y * buildScale]);
  if (layer.craft === 'button' && layer.sewn) spec.sewn = layer.sewn;
  if (layer.reverse) {
    if (layer.craft === 'thread') spec.show = 'back';
    else if (layer.craft === 'button' && layer.sewn) {
      // behind a button: the thread from hole to hole, and the knot
      const d = layer.sizeMm * 0.16 * (project.canvas.dpi / 25.4) * buildScale;
      return { ...spec, kind: 'thread', sizeMm: 0.6, color: layer.sewn, strokes: [[[-d, -d], [d, d]], [[d, -d], [-d, d]]], stitch: 'back', room: 8, show: 'back', sewn: undefined };
    }
  }
  if (layer.craft === 'eyes') {
    // (in steps of 15 degrees: turning a pair of eyes builds it again now and then, so the pupils still hang down)
    const step = Math.PI / 12;
    const a = Math.PI / 2 - t.rotation;
    spec.down = Math.round((t.flipX ? Math.PI - a : a) / step) * step;
  }
  return spec;
}

/** The two feet of a handle, layer-local canvas px. */
export const feetOf = (l: CraftLayer): [Vec2, Vec2] => (l.path && l.path.length > 1 ? [l.path[0], l.path[l.path.length - 1]] : [[-1, 0], [1, 0]]);
/** A point of a layer on the card, canvas px. */
export function onCardPx(l: CraftLayer, [x, y]: Vec2): Vec2 {
  const t = l.transform, [kx, ky] = layerScaleXY(t, 1), c = Math.cos(t.rotation), s = Math.sin(t.rotation), X = x * (t.flipX ? -kx : kx), Y = y * ky;
  return [t.x + c * X - s * Y, t.y + s * X + c * Y];
}

/** And the other way. */
export function offCardPx(l: CraftLayer, [x, y]: Vec2): Vec2 {
  const t = l.transform, [kx, ky] = layerScaleXY(t, 1), c = Math.cos(t.rotation), s = Math.sin(t.rotation), X = c * (x - t.x) + s * (y - t.y), Y = c * (y - t.y) - s * (x - t.x);
  return [X / (t.flipX ? -kx : kx), Y / ky];
}

/** How a handle is bent: from where its feet are, and how far the edge of the card is on the side it leans to. */
export function handleLook(project: Project, layer: CraftLayer): HandleLook {
  const h = layer.handle!, k = project.canvas.dpi / 25.4, feet = feetOf(layer), size = Math.abs(layer.transform.scale) || 1, mm = (p: Vec2): [number, number] => [p[0] / k, p[1] / k];
  const { widthPx: W, heightPx: H } = project.canvas, rings = cardOutline(project)?.rings ?? [[[0, 0], [W, 0], [W, H], [0, H]]] as Vec2[][];
  const on = feet.map((p) => onCardPx(layer, p)), dx = feet[1][0] - feet[0][0], dy = feet[1][1] - feet[0][1], l = Math.hypot(dx, dy) || 1, side = h.lean < 0 ? -1 : 1, far = 1000;
  const way = onCardPx(layer, [feet[0][0] + (side * dy * far) / l, feet[0][1] - (side * dx * far) / l]), vx = way[0] - on[0][0], vy = way[1] - on[0][1], long = Math.hypot(vx, vy) || 1;
  const inside = on.map(([x, y]) => pointInRings(x, y, rings));
  // (in half millimetres: a small move then does not bend it anew)
  const edge = on.map((p, i) => {
    const d = inside[i] ? toRim(p, [vx / long, vy / long], rings) / k / size : Infinity;
    return d <= ROUND_EDGE_MM ? Math.max(0.5, Math.round(2 * d) / 2) : null;
  });
  return { ...(layer.yarn === 'pipe' && layer.furV === 1 && { dense: true as const }), a: mm(feet[0]), b: mm(feet[1]), sizeMm: layer.sizeMm, seed: layer.seed >>> 0, slop: 1 - craftSkill(project, layer), heightMm: h.heightMm, lean: h.lean, ends: h.ends, ...(h.endsV === 1 && { endsOut: true as const }), edge: [edge[0], edge[1]], through: [inside[0], inside[1]] };
}

/** What a wad of cotton wool is made from. `ppm`: px of its path to a mm. */
export const cottonLookOf = (it: CraftSpec, ppm: number): CottonLook => ({ sizeMm: it.sizeMm, seed: it.seed, slop: 1 - it.skill, ...(it.path && it.path.length > 1 ? { path: it.path.map(([x, y]) => [x / ppm, y / ppm] as const) } : {}) });
/** ... by its layer; null for one of before (its picture only), and for a burnt one: what the fire left is in its picture. */
export const cottonLook = (project: Project, layer: CraftLayer): CottonLook | null => (layer.craft !== 'cotton' || layer.cottonV !== 2 || layer.burn ? null : cottonLookOf(craftSpec(project, layer, 1), project.canvas.dpi / 25.4));

/** A pipe cleaner made to stand up: an arch in proportion to its span, leaning out over the nearer edge of the card, as one does that hangs on its holes. */
export function newHandle(project: Project, layer: CraftLayer): PipeHandle {
  const k = project.canvas.dpi / 25.4, [a, b] = feetOf(layer), span = Math.hypot(b[0] - a[0], b[1] - a[1]) / k, { widthPx: W, heightPx: H } = project.canvas;
  const rings = cardOutline(project)?.rings ?? [[[0, 0], [W, 0], [W, H], [0, H]]] as Vec2[][], p = onCardPx(layer, a), q = onCardPx(layer, b), mid: Vec2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  // (to the left of the way from a to b as the card shows it; a mirrored layer has them the other way round)
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, v: Vec2 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], left = toRim(mid, v, rings), right = toRim(mid, [-v[0], -v[1]], rings), side = (left <= right ? 1 : -1) * (layer.transform.flipX ? -1 : 1);
  return { heightMm: Math.round(Math.min(90, Math.max(HANDLE_MM.min, 0.72 * span))), lean: 45 * side, ends: 'twisted', ...ENDS_MARK };
}

/**
 * Something worked out from how a handle is bent, kept with its layer for as long as all of that is the same. The layer alone does not say
 * it: the card's outline, its size, its resolution and its skill go into `handleLook` too, and they change without the layer.
 */
function keptOfHandle<T>(): (project: Project, layer: CraftLayer, pxPerMm: number, make: (look: HandleLook) => T) => T {
  const kept = new WeakMap<CraftLayer, { key: string; made: T }>();
  return (project, layer, pxPerMm, make) => {
    const look = handleLook(project, layer), key = JSON.stringify([look, pxPerMm]), had = kept.get(layer);
    if (had?.key === key) return had.made;
    const made = make(look);
    kept.set(layer, { key, made });
    return made;
  };
}

const above = keptOfHandle<Vec2[]>();
/** The line a drawn thing covers, layer-local canvas px: as it was drawn, or for a handle its arch as it is seen from above. */
function lineOf(project: Project, layer: CraftLayer, pxPerMm: number): Vec2[] {
  if (!layer.handle) return layer.path!;
  return above(project, layer, pxPerMm, (look) => {
    const at = handleForm(look).strands[0].at;
    return at.filter((_, i) => i % 5 === 0 || i === at.length - 1).map((p): Vec2 => [p[0] * pxPerMm, p[1] * pxPerMm]);
  });
}

/** How far from `p` the outline is, going `v` (a unit). */
function toRim(p: Vec2, v: Vec2, rings: readonly (readonly (readonly number[])[])[]): number {
  let best = Infinity;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ex = r[i][0] - r[j][0], ey = r[i][1] - r[j][1], det = v[0] * ey - v[1] * ex;
    if (Math.abs(det) < 1e-9) continue;
    const qx = r[j][0] - p[0], qy = r[j][1] - p[1], t = (qx * ey - qy * ex) / det, u = (qx * v[1] - qy * v[0]) / det;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}

/** Where the two eyes of a pair sit and how big they are (mm, around the layer's origin). */
export function eyePair(sizeMm: number, skill: number, seed: number): { x: number; y: number; r: number; fell?: { x: number; y: number } }[] {
  let s = (seed * 2654435761) >>> 0 || 1;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const slop = 1 - skill;
  const R = sizeMm / 2;
  // a master's pair is exactly level and evenly spaced
  const neat = slop <= 0.15;
  const a = neat ? 0 : (rand() - 0.5) * 0.5 * slop;
  const dist = R * (2.25 + rand() * 1.1 * slop);
  const off = neat ? 0 : (rand() - 0.5) * 1.6 * R * slop;
  const second = neat ? 1 : 1 + (rand() - 0.5) * 0.22 * slop;
  const pair = [-1, 1].map((side, k) => ({
    x: (Math.cos(a) * side * dist) / 2 - (Math.sin(a) * side * off) / 2,
    y: (Math.sin(a) * side * dist) / 2 + (Math.cos(a) * side * off) / 2,
    r: R * (k ? second : 1),
  }));
  // at Daycare one eye often drops off before the glue holds: it lies below, its glue spot stays
  if (slop > 0.84 && seed % 10 < 7) {
    const e = pair[1];
    return [pair[0], { x: e.x + R * (0.4 + rand() * 1.2), y: e.y + R * (2.6 + rand() * 1.2), r: e.r, fell: { x: e.x, y: e.y } }];
  }
  return pair;
}

const circle = (cx: number, cy: number, r: number, n = 32): Vec2[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 2 * Math.PI) * r, cy + Math.sin((i / n) * 2 * Math.PI) * r]);

/** Every line of a mend. */
const goldLines = (l: CraftLayer): Vec2[][] => l.mend?.cracks.map((c) => c.line) ?? [l.path!];

/** It is tied somewhere one sees it: it has bows, or the ends of its thread on top (knot.ts). */
export function isTied(project: Project, l: CraftLayer): boolean {
  const slop = 1 - craftSkill(project, l), mm = project.canvas.dpi / 25.4;
  return l.craft === 'button' ? tiesOnTop(slop) : l.craft === 'yarn' && !isPipe(l.yarn) && tiesBows(slop, l.path && l.path.length > 1 ? l.path.reduce((a, [x, y], i) => (i ? a + Math.hypot(x - l.path![i - 1][0], y - l.path![i - 1][1]) / mm : 0), 0) : 50);
}

/** Half width (mm) of the band a drawn thing covers. */
const bandMm = (l: CraftLayer): number => (l.craft === 'cotton' ? l.sizeMm * 0.3 : l.sizeMm * 0.6);

/** Outline rings in layer-local canvas px (scale 1). */
export function craftRings(project: Project, layer: CraftLayer, pxPerMm: number): Vec2[][] {
  const S = layer.sizeMm * pxPerMm;
  if (layer.craft === 'thread') return threadStrokes(layer, pxPerMm).map((l) => strokeOutline(l, 1.4 * pxPerMm));
  if (layer.craft === 'pins') {
    const b = craftLocalBox(project, layer, pxPerMm);
    return [[[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]];
  }
  if (layer.craft === 'button' || layer.craft === 'pin' || layer.craft === 'pompom') return [circle(0, 0, S / 2)];
  if (layer.craft === 'gold' && layer.path?.length) return goldLines(layer).map((l) => strokeOutline(l, (layer.sizeMm + 1) * pxPerMm));
  if (layer.craft === 'post') return [];
  if (layer.craft === 'eyes') return eyePair(layer.sizeMm, craftSkill(project, layer), layer.seed >>> 0).map((e) => circle(e.x * pxPerMm, e.y * pxPerMm, e.r * pxPerMm));
  if (layer.path?.length) return [strokeOutline(lineOf(project, layer, pxPerMm), bandMm(layer) * pxPerMm)];
  return [circle(0, 0, S * 0.45)];
}

const round = keptOfHandle<Vec2[][]>();
/**
 * One line round everything one sees of a handle: the arch and its twisted ends, wherever they lie over each other. (Two lines beside its
 * wire, as `craftRings` has them, cross each other in every tight bend, and leave out the ends.)
 */
const roundHandle = (project: Project, layer: CraftLayer, pxPerMm: number): Vec2[][] => round(project, layer, pxPerMm, (look) => {
  const r = 0.6 * look.sizeMm + 0.4, cell = Math.min(1, look.sizeMm / 8);
  // (a point every millimetre of what is not under the card)
  const at = handleForm(look).strands.flatMap((s) => s.at.filter((p, i) => p[2] > -0.5 * look.sizeMm && (i % Math.ceil(1 / STEP) === 0 || i === s.at.length - 1)));
  const x0 = Math.min(...at.map((p) => p[0])) - r - 2 * cell, y0 = Math.min(...at.map((p) => p[1])) - r - 2 * cell;
  const w = Math.ceil((Math.max(...at.map((p) => p[0])) + r - x0) / cell) + 3, h = Math.ceil((Math.max(...at.map((p) => p[1])) + r - y0) / cell) + 3;
  // how far inside the line each spot of a grid is, near the wire
  const field = new Float32Array(w * h).fill(-r), n = Math.ceil(r / cell) + 2;
  for (const [px, py] of at) {
    const i0 = Math.round((px - x0) / cell), j0 = Math.round((py - y0) / cell);
    for (let j = Math.max(0, j0 - n); j <= Math.min(h - 1, j0 + n); j++) for (let i = Math.max(0, i0 - n); i <= Math.min(w - 1, i0 + n); i++) {
      const d = r - Math.hypot(x0 + i * cell - px, y0 + j * cell - py);
      if (d > field[j * w + i]) field[j * w + i] = d;
    }
  }
  return marchingSquares(field, w, h, 0, { ox: x0, oy: y0, cell }).filter((q) => area(q) > r * r).map((q) => rdp(q, 0.08).map(([x, y]): Vec2 => [x * pxPerMm, y * pxPerMm]));
});

/** How far the fur of a pom-pom stands out, share of its size from the middle: all but a few long hairs (pompom.ts `far`). */
const FUR = 0.56;

/** What is drawn round a picked thing: a sewn word (many short strokes) gets one simple box round all of it; what has fur is drawn round outside it. */
export function craftSelectionRings(project: Project, layer: CraftLayer, pxPerMm: number): Vec2[][] {
  if (layer.craft === 'pompom') return [circle(0, 0, (layer.sizeMm * FUR + 0.6) * pxPerMm, 48)];
  if (layer.handle && layer.path?.length) return roundHandle(project, layer, pxPerMm);
  if (layer.craft !== 'thread' || !layer.word) return craftRings(project, layer, pxPerMm);
  const b = craftLocalBox(project, layer, pxPerMm);
  const c = 1.5 * pxPerMm;
  return [[[b.x0 + c, b.y0], [b.x1 - c, b.y0], [b.x1, b.y0 + c], [b.x1, b.y1 - c], [b.x1 - c, b.y1], [b.x0 + c, b.y1], [b.x0, b.y1 - c], [b.x0, b.y0 + c]]];
}

/** Box of a craft layer in its own coordinates. */
export function craftLocalBox(project: Project, layer: CraftLayer, pxPerMm: number): LocalBox {
  if (layer.craft === 'pins') {
    const h = layer.holes ?? [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < h.length; i += 3) (x0 = Math.min(x0, h[i] - h[i + 2])), (y0 = Math.min(y0, h[i + 1] - h[i + 2])), (x1 = Math.max(x1, h[i] + h[i + 2])), (y1 = Math.max(y1, h[i + 1] + h[i + 2]));
    const c = pxPerMm;
    return h.length ? { x0: x0 - c, y0: y0 - c, x1: x1 + c, y1: y1 + c } : { x0: -1, y0: -1, x1: 1, y1: 1 };
  }
  if (layer.craft === 'post') return { x0: -1, y0: -1, x1: 1, y1: 1 };
  if (layer.craft === 'gold' && layer.path?.length) return glueLocalBox(goldLines(layer).map((points) => ({ points, widthMm: layer.sizeMm + 2 })), pxPerMm)!;
  if (layer.craft === 'thread') {
    const lines = threadStrokes(layer, pxPerMm);
    if (lines.length) return glueLocalBox(lines.map((points) => ({ points, widthMm: 3 })), pxPerMm)!;
    return { x0: -1, y0: -1, x1: 1, y1: 1 };
  }
  if (layer.path?.length) return glueLocalBox([{ points: lineOf(project, layer, pxPerMm), widthMm: bandMm(layer) * 2 }], pxPerMm)!;
  const pts = craftRings(project, layer, pxPerMm).flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Is the layer-local point on the thing (with `tol` px to spare)? */
export function hitCraft(project: Project, layer: CraftLayer, pxPerMm: number, x: number, y: number, tol = 0): boolean {
  const near = (ax: number, ay: number, bx: number, by: number, r: number) => {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    return Math.hypot(ax + dx * t - x, ay + dy * t - y) <= r;
  };
  const path = layer.path;
  if (layer.craft === 'pins') {
    const h = layer.holes ?? [];
    for (let i = 0; i < h.length; i += 3) if (Math.hypot(h[i] - x, h[i + 1] - y) <= h[i + 2] + 1.2 * pxPerMm + tol) return true;
    return false;
  }
  if (layer.craft === 'thread') {
    const r = 1.8 * pxPerMm + tol;
    return threadStrokes(layer, pxPerMm).some((l) => l.some((p, i) => near(p[0], p[1], (l[i + 1] ?? p)[0], (l[i + 1] ?? p)[1], r)));
  }
  if (layer.craft === 'post') return false;
  if (path?.length && (layer.craft === 'yarn' || layer.craft === 'cotton' || layer.craft === 'gold')) {
    const r = (layer.craft === 'gold' ? layer.sizeMm : bandMm(layer)) * pxPerMm + tol;
    return (layer.craft === 'gold' ? goldLines(layer) : [lineOf(project, layer, pxPerMm)]).some((path) => path.some((p, i) => near(p[0], p[1], (path[i + 1] ?? p)[0], (path[i + 1] ?? p)[1], r)));
  }
  const S = layer.sizeMm * pxPerMm;
  if (layer.craft === 'eyes') {
    // the pair is one thing: the little gap between the two eyes is part of it (an eye that fell off is on its own)
    const [a, b] = eyePair(layer.sizeMm, craftSkill(project, layer), layer.seed >>> 0);
    const at = (e: typeof a) => [e.x * pxPerMm, e.y * pxPerMm] as const;
    if (b.fell) return [a, b].some((e) => near(...at(e), ...at(e), e.r * pxPerMm + tol));
    return near(...at(a), ...at(b), Math.min(a.r, b.r) * pxPerMm + tol) || [a, b].some((e) => near(...at(e), ...at(e), e.r * pxPerMm + tol));
  }
  return Math.hypot(x, y) <= S * (layer.craft === 'button' || layer.craft === 'pin' || layer.craft === 'pompom' ? 0.5 : 0.45) + tol;
}
