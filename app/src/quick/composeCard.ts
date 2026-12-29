/**
 * The quick card (docs/MINIMAL_VERSION.md): occasion + skill + words + photo + take -> a finished card. A pure function:
 * the same input gives the same project, to the last seed. No screen, no engine, no network.
 *
 * Who decides what: model/occasions.ts the colours, shapes and greetings; model/compose.ts where things go at each
 * level; model/skillTasks.ts how far the hand slips; this file turns that into pieces of paper.
 */
import { compose, extent, fineWork, orientationOf, overlapArea, suggestPieces, type Piece, type Placed, type Run } from '../model/compose';
import { LEVEL_STYLE, RECIPES, type Box, type LevelId, type Orientation, type Recipe } from '../model/compositionRecipes';
import { createImageLayer, createProject, createShapeLayer, createTextLayer, startStickingOut, styleScene } from '../model/factory';
import { resolveLook } from '../model/look';
import { STOCK, type Stock } from '../model/occasions';
import { SKILL_LADDER } from '../model/skill';
import { makerTraits, taskSkill } from '../model/skillTasks';
import { colourContrast, getStyle } from '../model/styles';
import type { GroupSet } from '../model/groups';
import type { AssetMeta, CropRect, ID, Layer, LookOverrides, Project, ShapeLayer, TextLayer, Vec2 } from '../model/types';
import { getFontImpl, makeLetterEnv } from '../fonts/lettering';
import { layoutText } from '../fonts/layout';
import { hashSeed, Rng } from '../util/random';
import { appKind, DETAILS, FIXED, hasUp, MIXED, motifAspect, motifBox, motifRing, NATURAL } from './motifs';
import { HAND } from './hand';
import { measurePuffy } from './letterWidths';
import { fitOn, wordsOn, type Fit } from './onShape';
import { layoutNote, LEAST_CUT_MM, MOST_CUT_LINES, splitWords, type Note } from './noteText';
import { DAYCARE_GREETING, greetingOf, SHORT_GREETING, themeById, type GreetingLang, type QuickTheme } from './themes';

export { HAND };

export interface QuickPhoto {
  asset: AssetMeta;
  /** A cut-out that is trusted; without it the photo is a print on a mat. */
  cutout?: { mask: AssetMeta; box: CropRect } | null;
  /** The person wants the whole photo although there is a cut-out. */
  whole?: boolean;
}
/** More than this do not fit on a card of this size at a size worth looking at. */
export const MOST_PHOTOS = 3;
const photoRole = (i: number): string => (i ? `photo${i}` : 'photo');

/** What a person changed on one thing (its role is the key): kept when the card is laid out again. */
export interface QuickEdit {
  shape?: string;
  colour?: Stock;
  off?: true;
  /** Where its first piece lies (mm), and how much larger or smaller it was made. Forgotten when the layout changes. */
  at?: [number, number];
  size?: number;
}

/** One thing on the card: what a click picks. role is card, hero, photo, photo1, photo2, small0.., fine0.., words0.. or note. */
export interface QuickPart {
  role: string;
  label: string;
  ids: ID[];
  /** Decorations: which shape and paper it is now. */
  shape?: string;
  colour?: Stock;
}

export interface QuickInput {
  theme: string;
  skill: LevelId;
  /** What the person typed; undefined = the occasion's greeting, '' = no words. */
  words?: string;
  /** At most MOST_PHOTOS; the first one has the largest place. */
  photos?: readonly QuickPhoto[];
  /** 0 = the first card; every "Another one" adds one. */
  take?: number;
  lang?: GreetingLang;
  /** Tests and the grid only: the same card laid out with another seed, or with a given layout. */
  salt?: number;
  recipe?: string;
  edits?: Record<string, QuickEdit>;
  /** Counters of "Other letters" and "Other colours"; and a chosen card colour (0..2). */
  letters?: number;
  ink?: number;
  set?: number;
  /** The card's own shape, and what happens at its edge: chosen in the full program, kept here. */
  edge?: Pick<Project['background'], 'shape' | 'overEdge'>;
  /** Id and time of the project: given, so that the function stays pure. */
  id?: string;
  now?: number;
}

/** What the card was made from; kept in the project so that the quick view can open it again. */
export interface QuickMeta {
  v: 1;
  theme: string;
  skill: LevelId;
  words?: string;
  /** The occasion's own words that are, or would be, on the card. */
  greeting: string;
  take: number;
  lang: GreetingLang;
  recipe: string;
  /** Colour set 0..2 (A, B, C). */
  set: number;
  /** The set was chosen by the person. */
  setPicked?: true;
  photos?: { asset: ID; mask?: ID; box?: CropRect; whole?: true }[];
  edits?: Record<string, QuickEdit>;
  letters?: number;
  ink?: number;
  parts: QuickPart[];
  /** After a change of skill in the full program: which of the quick card's own values each piece still takes from the skill (hand.ts). */
  follows?: Record<ID, string[]>;
  /** The printed note for long words, as note.ts draws it. */
  note?: Note;
}

export type QuickProject = Omit<Project, 'quick'> & { quick: QuickMeta };

const LEVELS: LevelId[] = ['daycare', 'kindergarten', 'weekend', 'master', 'god'];
const child = (l: LevelId): boolean => l === 'daycare' || l === 'kindergarten';
const fine = (l: LevelId): boolean => l === 'master' || l === 'god';
export const skillValue = (l: LevelId): number => SKILL_LADDER.find((s) => s.id === l)?.value ?? 0.5;

export const recipeById = (id: string): Recipe => RECIPES.find((r) => r.id === id) ?? RECIPES[0];

/** Layouts that suit a photo as it is: a cut-out stands or floats, a whole print lies on a mat. */
const FOR_CUTOUT = ['words-over-hero', 'hero-over-words', 'thirds', 'corner-cluster', 'side-strip'];
const FOR_PRINT = ['framed', 'hero-over-words', 'side-strip', 'thirds', 'corner-cluster'];
const FIRST_CUTOUT: Record<LevelId, string> = { daycare: 'hero-over-words', kindergarten: 'words-over-hero', weekend: 'words-over-hero', master: 'corner-cluster', god: 'thirds' };
const FIRST_PRINT: Record<LevelId, string> = { daycare: 'hero-over-words', kindergarten: 'hero-over-words', weekend: 'framed', master: 'thirds', god: 'framed' };

/** Layouts with room for two or three photos. */
const FOR_SEVERAL = ['triangle-scatter', 'row-of-three'];
const FIRST_SEVERAL: Record<LevelId, string> = { daycare: 'triangle-scatter', kindergarten: 'row-of-three', weekend: 'triangle-scatter', master: 'triangle-scatter', god: 'row-of-three' };

/** Layouts that leave the lower part of the card to a printed note. */
const FOR_NOTE = ['words-over-hero', 'hero-over-words', 'framed', 'triangle-scatter', 'row-of-three'];

/** Seen in the pictures: God-like has no loose pieces to fill the triangle, and Master's bands are bare. */
const LEFT_OUT: Partial<Record<LevelId, string>> = { master: 'bands', god: 'triangle-scatter' };

/** The layout of take `take`: the first is chosen, the next ones go round the rest that this level uses, best first, never twice in a row. */
export function pickRecipe(theme: QuickTheme, skill: LevelId, photo: 'cutout' | 'print' | 'several' | null, take: number, only?: readonly string[]): Recipe {
  const start = photo === 'cutout' ? FIRST_CUTOUT[skill] : photo === 'print' ? FIRST_PRINT[skill] : photo === 'several' ? FIRST_SEVERAL[skill] : theme.first[skill];
  const allowed = photo === 'cutout' ? FOR_CUTOUT : photo === 'print' ? FOR_PRINT : photo === 'several' ? FOR_SEVERAL : RECIPES.map((r) => r.id);
  const rest = RECIPES.filter((r) => r.id !== start && (photo === 'several' || r.id !== LEFT_OUT[skill]) && allowed.includes(r.id) && r.weight[skill] > 0)
    .sort((a, b) => b.weight[skill] - a.weight[skill] || hashSeed(theme.occasion.id, a.id) - hashSeed(theme.occasion.id, b.id));
  const every = [start, ...rest.map((r) => r.id)], some = only ? every.filter((id) => only.includes(id)) : every;
  const all = some.length ? some : every;
  return recipeById(all[take % all.length]);
}

/** Two papers can be told apart: by lightness, or by a clearly different hue of nearly the same lightness (yellow on pale blue). */
export function shows(a: string, b: string, least: number): boolean {
  const ratio = colourContrast(a, b);
  const at = (h: string, i: number): number => parseInt(h.slice(i, i + 2), 16);
  return ratio >= least || (ratio >= 1.08 && Math.hypot(at(a, 1) - at(b, 1), at(a, 3) - at(b, 3), at(a, 5) - at(b, 5)) >= 110);
}

/** The colour a thing is cut from: its usual colour if that shows on `on`, else one of the occasion's, else the clearest. */
function colourFor(motif: string, theme: QuickTheme, on: string, turn: number, least: number, avoid?: string): Stock {
  if (FIXED[motif]) return FIXED[motif];
  const mixed = MIXED[motif];
  const own = mixed ? mixed.map((_, i) => mixed[(i + turn) % mixed.length]) : NATURAL[motif];
  const pool: Stock[] = own ? [...own, ...theme.occasion.colours] : theme.occasion.colours.map((_, i, a) => a[(i + turn) % a.length]);
  const ok = (c: Stock, k: number): boolean => shows(STOCK[c], on, k) && STOCK[c] !== avoid;
  return pool.find((c) => ok(c, least)) ?? pool.find((c) => ok(c, 1.25)) ?? (colourContrast(STOCK.cream, on) > colourContrast(STOCK.navy, on) ? 'cream' : 'navy');
}

/** The nearest lighter or darker paper that shows on `on`. */
function shade(on: string, want: 'light' | 'dark', theme: QuickTheme): Stock {
  const lum = (h: string): number => colourContrast(h, '#000000');
  const pool = [...new Set<Stock>([...theme.occasion.colours, 'cream', 'white', 'yellow', 'darkred', 'navy'])];
  const side = pool.filter((c) => (want === 'light' ? lum(STOCK[c]) > lum(on) : lum(STOCK[c]) < lum(on)) && colourContrast(STOCK[c], on) >= 1.35);
  return side.sort((a, b) => colourContrast(STOCK[a], on) - colourContrast(STOCK[b], on))[0] ?? (want === 'light' ? 'cream' : 'navy');
}

/** Size of the lettering as it will be cut (canvas px), from the font's own letters. No engine needed. */
export function measureLettering(project: Project, layer: TextLayer): { w: number; h: number } {
  if (layer.fontId === 'puffy-layered') {
    const m = measurePuffy(layer.text, layer.letterSpacing, layer.lineSpacing), cap = (layer.sizeMm * project.canvas.dpi) / 25.4;
    return { w: m.w * cap, h: m.h * cap };
  }
  const env = makeLetterEnv(layer, { project, style: getStyle(project.styleId), pxPerMm: project.canvas.dpi / 25.4, buildScale: 1, look: resolveLook(project, layer) });
  const { glyphs } = layoutText(layer, getFontImpl(layer.fontId), env);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of glyphs) {
    const k = g.box.ink, m = g.mat;
    for (const [x, y] of [[k.x0, k.y0], [k.x1, k.y0], [k.x1, k.y1], [k.x0, k.y1]]) {
      const px = m[0] * x + m[2] * y + m[4], py = m[1] * x + m[3] * y + m[5];
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
  }
  return glyphs.length ? { w: x1 - x0, h: y1 - y0 } : { w: 0, h: 0 };
}

/**
 * Letterings "Other letters" goes through, the level's own first. Master has solid letters with clean counters, raised on a
 * second paper (stencil gaps read as a stencil). No zigzag letters. All can be measured without an engine.
 */
const LETTERINGS: Record<LevelId, string[]> = {
  daycare: ['kinder-wobble', 'snip-block'],
  kindergarten: ['kinder-wobble', 'snip-block'],
  weekend: ['snip-block', 'puffy-layered', 'kinder-wobble'],
  master: ['puffy-layered', 'snip-block', 'origami-facet'],
  god: ['origami-facet', 'puffy-layered', 'snip-block'],
};

/** Photo dots per inch on paper: under the first it looks a little soft, under the second it is blurred [estimate]. */
export const SOFT_DPI = 100, BLURRED_DPI = 60;

/** Letters lower than this are too small for a greeting: a shorter one is used instead (never for words a person typed). */
const LEAST_GREETING_MM = 10;

export function composeCard(input: QuickInput): QuickProject {
  const lang = input.lang ?? 'en';
  const plain = input.skill === 'daycare' ? DAYCARE_GREETING[input.theme]?.[lang] : undefined;
  const long = makeCard(input, plain ?? greetingOf(input.theme, lang));
  if (input.words !== undefined) {
    const cut = long.layers.filter((l): l is TextLayer => l.kind === 'text');
    const lines = cut.reduce((n, l) => n + l.text.split('\n').length, 0);
    const split = splitWords(input.words), least = split.head && split.rest ? LEAST_CUT_MM.withHead : LEAST_CUT_MM.alone;
    return lines > MOST_CUT_LINES || cut.some((l) => l.sizeMm < least) ? makeCard(input, long.quick.greeting, split) : long;
  }
  const short = SHORT_GREETING[input.theme]?.[lang];
  if (!short || input.skill === 'daycare') return long;
  const least = Math.min(...long.layers.map((l) => (l.kind === 'text' ? l.sizeMm : Infinity)));
  return least < LEAST_GREETING_MM ? makeCard(input, short) : long;
}

function makeCard(input: QuickInput, greeting: string, split?: { head: string; rest: string }): QuickProject {
  const theme = themeById(input.theme);
  const o = theme.occasion;
  const { skill } = input;
  const take = Math.max(0, Math.floor(input.take ?? 0));
  const lang = input.lang ?? 'en';
  const typed = (input.words ?? greeting).trim();
  const cutOut = split?.rest ? split.head : typed;
  const words = child(skill) ? cutOut : cutOut.toLocaleUpperCase(lang === 'nb' ? 'nb' : undefined);
  const photos = (input.photos ?? []).slice(0, MOST_PHOTOS), several = photos.length > 1;
  const cuts = photos.map((p) => (p.whole ? null : (p.cutout ?? null)));
  const photo = photos[0] ?? null, cut = cuts[0] ?? null;
  const edits = input.edits ?? {};
  const seed = hashSeed('quick', o.id, take, input.salt ?? 0);
  const hand = HAND[skill];

  // --- the card ---
  const shapes = photos.map((p, i) => { const c = cuts[i]; return c ? c.box.w / c.box.h : p.asset.width / p.asset.height; });
  const natural = photo ? shapes.reduce((a, b) => a + b, 0) / shapes.length : 0;
  const project = createProject({ styleId: 'cutglue', presetId: natural > 1.25 ? '5x7-landscape' : '5x7-portrait', name: typed.split('\n')[0].slice(0, 40) || o.name });
  project.id = input.id ?? `p_quick_${seed.toString(36)}`;
  project.createdAt = project.updatedAt = input.now ?? 0;
  project.pieceDefaults = { skill: skillValue(skill) };
  project.editMode = 'dry-fit';
  project.finish = styleScene('cutglue', skillValue(skill)).finish;
  const setNo = (input.set ?? (theme.set ?? 0) + take) % o.sets.length;
  const colours = o.sets[setNo];
  const cardHex = STOCK[colours.card];
  project.background.color = cardHex;
  project.background.paper = { ...project.background.paper, type: colours.card === 'kraft' ? 'kraft' : o.cardPaper === 'kraft' || colourContrast(cardHex, '#000000') < 9 ? 'cardstock' : o.cardPaper, tint: cardHex };
  const mm = project.canvas.dpi / 25.4;
  const card = { w: project.canvas.widthPx / mm, h: project.canvas.heightPx / mm };
  // a printed note has the lowest part of the card to itself; everything else is laid out above it
  const note = split?.rest ? layoutNote(split.rest, card, skill === 'daycare' ? 6 : skill === 'kindergarten' ? 5 : 4) : null;
  const noteEdge = 10;
  const area = note ? { w: card.w, h: card.h - note.h - noteEdge - 1 } : card;

  // --- what goes on it ---
  const kind = several ? 'several' : photo ? (cut ? 'cutout' : 'print') : null;
  const recipe = input.recipe && (!several || FOR_SEVERAL.includes(input.recipe)) ? recipeById(input.recipe) : pickRecipe(theme, skill, kind, take, note ? FOR_NOTE : undefined);
  // of the room the layout gets, as compose sees it: above a note it is wider than high
  const orientation = orientationOf(area);
  const spread = several ? placesFor(recipe, orientation, photos.length, words === '', compose(recipe, skill, seed, { card: area, pieces: [] }).mirrored) : null;
  const layout = spread?.layout ?? recipe;
  const n = suggestPieces(layout, skill, seed, orientation);
  // bands are a card of words
  const ownHero = photo || (recipe.id === 'bands' && words) ? null : theme.heroes[Math.floor(take / 3) % theme.heroes.length];
  // the layout is made for the occasion's own shape; another one goes into the same place, so nothing else moves
  const hero = ownHero && (edits.hero?.shape ?? ownHero);
  const focal = layout[orientation].slots.find((s) => s.role === 'focal');
  const crops = photos.map((p, i): CropRect => {
    const c = cuts[i], b = spread?.places[i] ?? focal;
    return c ? c.box : cropFor(p.asset, b ? ((b.w / 100) * area.w) / ((b.h / 100) * area.h) : 0.8);
  });
  const crop = crops[0] ?? null;
  const pieces: Piece[] = [];
  if (n.ground) pieces.push({ id: 'ground', kind: 'ground', aspect: 1 });
  for (let i = 0; i < n.strips; i++) pieces.push({ id: `strip${i}`, kind: 'strip', aspect: 1 });
  // a whole print always lies on a mat; a shape or a cut-out only where the layout has one
  const mats = photo ? (cut ? 0 : fine(skill) ? 2 : 1) : n.mats;
  for (let i = 0; i < mats; i++) pieces.push({ id: `mat${i}`, kind: 'mat', aspect: 1 });
  if (photo && crop) pieces.push({ id: 'photo', kind: 'photo', aspect: crop.w / crop.h });
  else if (ownHero) pieces.push({ id: 'hero', kind: 'shape', aspect: motifAspect(ownHero), main: true, hasUp: hasUp(ownHero) });
  // three alike in a row: the small ones are the big one again
  const row = recipe.id === 'row-of-three' && !!ownHero;
  const smallAt = (i: number): string => (row && i < 2 ? ownHero : fine(skill) ? theme.small[i % 3] : theme.small[i % theme.small.length]);
  // Master is sparing: one cluster and one answer to it. God-like has the fine work instead (below).
  let smalls = skill === 'god' ? (row ? 2 : 0) : skill === 'master' && recipe.id !== 'wreath' ? Math.min(5, n.fillers + 1) : n.fillers;
  // two or three photos leave little room, and no card should be without its occasion
  if (several) smalls = Math.min(3, Math.max(skill === 'god' ? 0 : 2, smalls));
  for (let i = 0; i < smalls; i++) pieces.push({ id: `small${i}`, kind: 'shape', aspect: motifAspect(smallAt(i)), hasUp: hasUp(smallAt(i)) });
  // inside a ring the words go over two lines rather than wide and small
  const middle = words.indexOf(' ', Math.floor(words.length / 3) - 1);
  const ringed = skill === 'god' && recipe.id === 'wreath' && words.length > 10 && middle > 0 && !words.includes('\n') ? `${words.slice(0, middle)}\n${words.slice(middle + 1)}` : words;
  const plan = compose(layout, skill, seed, { card: area, pieces, words: ringed });
  if (spread) plan.placed.splice(plan.placed.findIndex((p) => p.id === 'photo') + 1, 0, ...otherPhotos(spread.places, crops, cuts.map((c) => (c ? 0 : fine(skill) ? 2 : 1)), skill, seed, area, extent(plan.placed.find((p) => p.id === 'mat0') ?? plan.placed.find((p) => p.id === 'photo')!)));
  const photoRooms = photos.slice(1).map((_, i) => plan.placed.find((p) => p.id === `mat0:${photoRole(i + 1)}`) ?? plan.placed.find((p) => p.id === photoRole(i + 1))!).map(extent);
  // the ground goes on under the note
  if (note) for (const p of plan.placed) if (p.id === 'ground') {
    const top = p.y - p.h / 2, end = p.y + p.h / 2 + card.h - area.h;
    p.y = (top + end) / 2;
    p.h = end - top;
  }
  // a photo with few dots gets a smaller place, so that it is not blown up more than it bears
  const dots = crops.map((c, i) => { const p = plan.placed.find((q) => q.id === photoRole(i)); return p ? 25.4 / Math.min(p.w / c.w, p.h / c.h) : Infinity; });
  for (const [i, own] of dots.entries()) {
    const spot = plan.placed.find((p) => p.id === photoRole(i));
    if (!spot || own >= SOFT_DPI) continue;
    const k = Math.max(0.75, own / SOFT_DPI), { x, y } = spot;
    for (const p of plan.placed) if (p === spot || (i ? p.id.endsWith(`:${photoRole(i)}`) : /^mat[0-9]$/.test(p.id))) Object.assign(p, { x: x + (p.x - x) * k, y: y + (p.y - y) * k, w: p.w * k, h: p.h * k });
  }
  // the ring of fine work needs room beside the words
  if (skill === 'god' && recipe.id === 'wreath') for (const run of plan.words) { run.w *= 0.86; run.h *= 0.86; }

  // --- into paper ---
  const layers: Layer[] = [];
  const groups: GroupSet = { v: 1, list: [], parent: {} };
  const place = taskSkill(skillValue(skill), 'place.piece').measures;
  const habit = makerTraits(seed).turnSign;
  const parts: QuickPart[] = [];
  /** The thing being made, and how many pieces of it are laid: seeds and ids depend on these only, so a change to one thing leaves the others alone. */
  let role = 'card', count = 0;
  let mat: Layer[] = [];
  const begin = (r: string): void => { role = r; count = 0; };
  const made = (label: string, from: number, more: Partial<QuickPart> = {}): Layer[] => {
    const own = layers.slice(from);
    const under = role === 'hero' || role.startsWith('photo') ? mat : [];
    if (own.length) parts.push({ role, label, ids: [...under, ...own].map((l) => l.id), ...more });
    return own;
  };
  const look = (more: LookOverrides = {}): LookOverrides => ({
    cut: { roughness: hand.rough, ...more.cut },
    paper: { wrinkle: hand.wrinkle, ...more.paper },
    glue: { type: child(skill) ? 'pva' : 'glue-stick', amount: hand.amount, mess: hand.mess, lift: hand.lift, ...more.glue },
  });
  /** Lays a piece down: where it was meant, plus what the hand adds (`loose`: how much of it). */
  const lay = <T extends Layer>(layer: T, name: string, x: number, y: number, rot: number, loose = 1): T => {
    const s = hashSeed(seed, role, name, count++);
    const r = new Rng(s);
    const g = (): number => Math.max(-1.8, Math.min(1.8, Math.sqrt(-2 * Math.log(1 - r.float())) * Math.cos(2 * Math.PI * r.float())));
    const slip = (place.posSdMm.value / Math.SQRT2) * loose;
    layer.id = `q_${seed.toString(36)}_${role}_${count}`;
    layer.name = name;
    layer.seed = s;
    layer.transform = { ...layer.transform, x: (x + g() * slip) * mm, y: (y + g() * slip) * mm, rotation: rot + ((habit * place.rotSdDeg.habit + g() * place.rotSdDeg.chance) * loose * Math.PI) / 180 };
    layers.push(layer);
    return layer;
  };
  const piecePaper = child(skill) ? 'construction' : o.piecePaper;
  const shape = (id: string, w: number, h: number, c: string, more: LookOverrides = {}): ShapeLayer => {
    const l = createShapeLayer(project, appKind(id), c);
    const ring = l.shape === 'polygon' ? motifRing(id) : null;
    if (ring) {
      // the box is the drawn outline's own, so the piece fills exactly what the layout gave it
      const b = motifBox(id);
      l.points = ring.map(([x, y]): Vec2 => [((x - b.x0) / b.w - 0.5) * w * mm, ((y - b.y0) / b.h - 0.5) * h * mm]);
    } else if (l.shape === 'polygon') l.shape = 'rect';
    l.width = Math.round(w * mm);
    l.height = Math.round(h * mm);
    l.look = look({ ...more, cut: { ...(fine(skill) && Math.max(w, h) < 45 ? { tool: 'knife' as const } : {}), ...more.cut }, paper: { type: piecePaper, ...more.paper } });
    return l;
  };
  const accentPaper = (c: Stock): LookOverrides => (!o.accent || child(skill) || !['amber', 'yellow', 'cream', 'white', 'red', 'sky', 'mint', 'pink', 'salmon'].includes(c) ? {} : { paper: { type: fine(skill) ? 'foil' : o.accent } });

  /** The paper a person chose, as long as it can be seen on the card it now lies on. */
  const chosen = (of: string, on: string): Stock | undefined => { const c = edits[of]?.colour; return c && shows(STOCK[c], on, 1.2) ? c : undefined; };
  const heroColour = hero ? (chosen('hero', cardHex) ?? colourFor(hero, theme, cardHex, take, 1.5)) : null;
  /** A whole thing: the shape, its backing at Master and up, and the small pieces glued on it. */
  const motif = (id: string, p: Placed, big: boolean, turn: number, under: string, own?: Stock): Stock => {
    const label = labelOf(id);
    const c = own ?? (big ? heroColour : null) ?? colourFor(id, theme, under, turn, 1.35, heroColour && id !== hero ? STOCK[heroColour] : undefined);
    const shiny = (id === 'app:star' || (p.accent === true && id === 'heart')) && !big ? accentPaper(c) : {};
    const first = layers.length;
    if (big && fine(skill) && motifRing(id)) {
      // the layered look of skilled work: the same outline once more, a little larger, in a second paper
      const grow = Math.min(p.w, p.h) * 0.1;
      const back = (['cream', ...colours.letters] as Stock[]).find((x) => colourContrast(STOCK[x], STOCK[c]) >= 1.3 && colourContrast(STOCK[x], under) >= 1.3) ?? shade(STOCK[c], 'dark', theme);
      if (STOCK[back] !== under) lay(shape(id, p.w + grow, p.h + grow, STOCK[back]), `${label} edge`, p.x, p.y, p.rot, 0.2);
    }
    const main = lay(shape(id, p.w, p.h, STOCK[c], shiny), label, p.x, p.y, p.rot, 1);
    const level = LEVELS.indexOf(skill);
    const box = motifBox(id);
    const at = main.transform;
    const cos = Math.cos(at.rotation), sin = Math.sin(at.rotation);
    for (const q of DETAILS[id] ?? []) {
      if (q.from > Math.max(0, level - 1)) continue;
      const sx = p.w / box.w / 100, sy = p.h / box.h / 100;
      const w = q.w * sx, h = q.h * sy;
      if (!q.must && Math.min(w, h) < (q.shape === 'self' ? 8 : fine(skill) ? 1.4 : 1.8)) continue;
      const lx = ((q.x / 100 - 0.5 - box.x0) / box.w - 0.5) * p.w, ly = ((q.y / 100 - 0.5 - box.y0) / box.h - 0.5) * p.h;
      const named: Stock = q.c === 'light' || q.c === 'dark' ? shade(STOCK[c], q.c, theme) : q.c;
      const dc = q.must || shows(STOCK[named], STOCK[c], 1.3) ? named : q.shape === 'self' ? (['red', 'cream', 'pink'] as Stock[]).find((x) => shows(STOCK[x], STOCK[c], 1.3)) ?? 'cream' : shade(STOCK[c], 'dark', theme);
      const piece = q.shape === 'self' ? shape(id, box.w * 100 * sx * (q.w / 100), box.h * 100 * sy * (q.h / 100), STOCK[dc]) : shape(`app:${q.shape}`, w, h, STOCK[dc], q.shiny ? accentPaper(dc) : {});
      lay(piece, `${label} detail`, at.x / mm + lx * cos - ly * sin, at.y / mm + lx * sin + ly * cos, at.rotation + (q.rot ?? 0), child(skill) ? 0.4 : 0.25);
    }
    // Master and up lift the main thing on foam pads
    if (big && fine(skill)) for (const l of layers.slice(first)) l.elevationMm = 1.2;
    if (layers.length - first > 1) {
      const gid = `qg_${seed.toString(36)}_${groups.list.length}`;
      groups.list.push({ id: gid, name: label, visible: true, locked: false });
      for (const l of layers.slice(first)) groups.parent[l.id] = gid;
    }
    return c;
  };
  /** Another shape in the place of the one the layout had. */
  const inPlace = (p: Placed, id: string, own: string): Placed => {
    if (id === own) return p;
    const a = motifAspect(id), w = Math.min(p.w, p.h * a);
    return { ...p, w, h: w / a };
  };

  const stripHex = STOCK[bandColour(theme, cardHex, colours.letters)];
  // mats: a soft paper next to the picture, and at Master and up a stronger one round it
  const heroOn = heroColour ? STOCK[heroColour] : null;
  const soft = (on: string): Stock => ([...o.colours, 'cream', 'white'] as Stock[])
    .filter((c) => colourContrast(STOCK[c], on) >= 1.2 && (!heroOn || (STOCK[c] !== heroOn && colourContrast(STOCK[c], heroOn) >= 1.5)))
    .sort((a, b) => colourContrast(STOCK[b], '#000000') - colourContrast(STOCK[a], '#000000'))[0] ?? (colourContrast(STOCK.cream, on) > 2 ? 'cream' : 'navy');
  const strong = ([...o.colours, ...colours.letters] as Stock[]).find((c) => STOCK[c] !== heroOn && colourContrast(STOCK[c], cardHex) >= 1.8) ?? 'navy';
  const matOuterHex = cuts.includes(null) || mats > 1 ? STOCK[strong] : STOCK[soft(cardHex)];
  const matInner = soft(matOuterHex);
  const rect = (p: Placed, name: string, c: string, more?: LookOverrides): void => void lay(shape('app:rect', p.w, p.h, c, more), name, p.x, p.y, p.rot, 0.5);
  // God-like: the card is a panel with a hair-thin line of a second paper round it, and everything keeps inside it
  const line = 3.2, inner = 4.1;
  if (skill === 'god') {
    const whole = (inset: number): Placed => ({ id: '', x: card.w / 2, y: card.h / 2, w: card.w - 2 * inset, h: card.h - 2 * inset, rot: 0 });
    const bright = (['amber', 'cream', 'red'] as Stock[]).find((c) => shows(STOCK[c], cardHex, 1.4) && 'paper' in accentPaper(c));
    rect(whole(line), 'Fine line', bright ? STOCK[bright] : stripHex, { cut: { tool: 'knife' }, ...(bright ? accentPaper(bright) : {}) });
    rect(whole(inner), 'Panel', cardHex, { cut: { tool: 'knife' }, paper: { type: project.background.paper.type } });
    for (const p of plan.placed) {
      if (!/^(ground|strip)/.test(p.id)) continue;
      const x0 = Math.max(inner, p.x - p.w / 2), x1 = Math.min(card.w - inner, p.x + p.w / 2), y0 = Math.max(inner, p.y - p.h / 2), y1 = Math.min(card.h - inner, p.y + p.h / 2);
      Object.assign(p, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 });
    }
  }
  /** Things that hang together, the main one first: they move as one when they lie on the words. */
  const units: Layer[][] = [], mains: Layer[][] = [];
  /** The small pieces so far: they may overlap in a cluster, but nothing touches a flag or seems to grow from its pole. */
  const heroAt = plan.placed.find((p) => p.id === 'hero');
  const laid: { room: Rect; flag: boolean }[] = heroAt && ownHero === 'flag' ? [{ room: extent({ ...heroAt, w: heroAt.w * 1.1, h: heroAt.h * 1.1 }), flag: true }] : [];
  for (const p of plan.placed) {
    const from = layers.length;
    // what lies on a mat goes with it
    if (edits[p.id.startsWith('mat') ? 'hero' : p.id]?.off) continue;
    begin(p.id);
    let part: Partial<QuickPart> = {};
    if (p.id === 'ground') rect(p, 'Ground', STOCK[groundColour(theme, cardHex)]);
    else if (p.id.startsWith('strip')) rect(p, 'Paper strip', stripHex);
    else if (p.id.startsWith('mat0')) rect(p, 'Mat', matOuterHex, fine(skill) ? { cut: { tool: 'knife' } } : {});
    else if (p.id.startsWith('mat')) rect(p, 'Inner mat', STOCK[matInner], { cut: { tool: 'knife' } });
    else if (p.id.startsWith('photo')) {
      const which = Number(p.id.slice(5) || 0), photo = photos[which], crop = crops[which], cut = cuts[which];
      // the photo is why the card is made: a child's small one is still big enough to see
      if (cut && dots[which] >= SOFT_DPI) { const k = Math.max(1, Math.min(several ? 2 : 1.5, (!several ? 66 : child(skill) ? 48 : 0) / Math.max(p.w, p.h))); p.w *= k; p.h *= k; }
      const l = createImageLayer(project, { sourceAssetId: photo.asset.id, maskAssetId: cut?.mask.id ?? null, crop });
      // the margin a hand leaves is part of the piece
      const m = cut ? hand.margin * 2 : 0;
      l.sourceScale = Math.min(((p.w - m) * mm) / crop.w, ((p.h - m) * mm) / crop.h);
      l.look = look({ cut: { marginMm: cut ? hand.margin : 0, ...(fine(skill) ? { tool: 'knife' } : {}) }, paper: { type: child(skill) ? 'printer' : 'matte-photo', printMode: child(skill) ? 'inkjet' : 'photo', wrinkle: hand.wrinkle / 2 } });
      lay(l, 'Photo', p.x, p.y, p.rot, 0.6);
    } else if (p.id === 'hero' && hero) {
      // air between the shape and the edge of its mat; and room for the fine work round it
      const k = mats ? 0.8 : skill === 'god' && recipe.id !== 'wreath' ? 0.88 : 1;
      part = { shape: hero, colour: heroColour! };
      motif(hero, inPlace({ ...p, w: p.w * k, h: p.h * k }, hero, ownHero!), true, take, mats ? (mats > 1 ? STOCK[matInner] : matOuterHex) : cardHex);
    }
    else if (p.id.startsWith('small')) {
      const i = Number(p.id.slice(5));
      if (!child(skill) && !clear(p, plan.placed, plan.words, area)) continue;
      // nor on the other photos: only the youngest put a thing over the edge of one
      if (several && !apart(p, photoRooms.concat(child(skill) ? plan.placed.filter((q) => q.id === 'photo').map(extent) : []).map((r) => (skill === 'daycare' ? { ...r, w: r.w * 0.85, h: r.h * 0.85 } : r)), plan.placed, plan.words, area, child(skill) ? 0 : 2)) continue;
      const own = smallAt(i), id = edits[p.id]?.shape ?? own;
      // the layout's own shape decides, so that another shape in its place moves nothing
      if (!child(skill)) {
        const near = laid.filter((q) => own === 'flag' || q.flag).map((q) => q.room);
        if (near.length && !apart(p, [...near, ...photoRooms], plan.placed, plan.words, area, 4)) continue;
        laid.push({ room: extent(p), flag: own === 'flag' });
      }
      part = { shape: id, colour: motif(id, inPlace(p, id, smallAt(i)), false, i + take, onStrip(p, plan.placed) ? stripHex : cardHex, chosen(p.id, onStrip(p, plan.placed) ? stripHex : cardHex)) };
    }
    const main = p.id === 'hero' || p.id.startsWith('photo');
    const own = main || p.id.startsWith('small') ? made(part.shape ? labelOf(part.shape) : several ? `Photo ${Number(p.id.slice(5) || 0) + 1}` : 'Photo', from, part) : layers.slice(from);
    if (p.id.startsWith('mat')) mat = [...mat, ...own];
    else if (main) { mains.push([...mat, ...own]); mat = []; }
    else if (p.id.startsWith('small')) units.push(own);
  }

  if (skill === 'god' && !row) {
    const piece = plan.placed.find((p) => p.id === 'mat0') ?? plan.placed.find((p) => p.id === 'hero' || p.id === 'photo');
    const taken = (x: number, y: number, size: number): boolean => photoRooms.some((r) => overlapArea({ x, y, w: size, h: size }, r) > 0);
    // well clear of a face
    const main = piece && cut ? { ...piece, w: piece.w * 1.3, h: piece.h * 1.08 } : piece;
    const kinds = [...new Set(theme.small)].slice(0, 3);
    fineWork(recipe, area, plan.words, main, mats > 0, plan.mirrored).forEach((f, i) => {
      const e = edits[`fine${i}`];
      if (e?.off || taken(f.x, f.y, f.size)) return;
      begin(`fine${i}`);
      const k = f.rank % kinds.length, id = e?.shape ?? kinds[k], a = motifAspect(id), from = layers.length;
      // a swag with flags in it needs air, or its leaves grow from the poles
      const size = f.size * (kinds.includes('flag') && recipe.id !== 'wreath' ? 0.8 : 1);
      const p: Placed = { id: 'fine', x: f.x, y: f.y, w: a > 1 ? size : size * a, h: a > 1 ? size / a : size, rot: hasUp(id) ? 0 : f.rot };
      const colour = motif(id, p, false, k + take, onStrip(p, plan.placed) ? stripHex : cardHex, chosen(role, onStrip(p, plan.placed) ? stripHex : cardHex));
      made(labelOf(id), from, { shape: id, colour });
    });
  }

  // --- the words, last and on top ---
  const least = LEVEL_STYLE[skill].wordContrast;
  const fontId = LETTERINGS[skill][(input.letters ?? 0) % LETTERINGS[skill].length];
  plan.words.forEach((run, i) => {
    begin(`words${i}`);
    const from = layers.length;
    const under = onStrip({ id: '', x: run.x, y: run.y, w: 1, h: 1, rot: 0 }, plan.placed) ? stripHex : cardHex;
    const readable = colours.letters.map((c) => STOCK[c]).filter((c) => colourContrast(c, under) >= Math.max(3, least));
    const usual = readable.length ? readable : [colourContrast(STOCK.cream, under) > colourContrast(STOCK.black, under) ? STOCK.cream : STOCK.black];
    // Other colours: all together, then one at a time, then the occasion's other papers that can be read
    const single = [...new Set([...(usual.length > 1 ? usual : []), ...o.colours.map((c) => STOCK[c]), STOCK.navy, STOCK.cream])].filter((c) => (usual.length > 1 || c !== usual[0]) && colourContrast(c, under) >= Math.max(3, least));
    const turn = (input.ink ?? 0) % (single.length + 1);
    const palette = turn ? [single[turn - 1]] : usual;
    const l = createTextLayer(project, run.lines.join('\n'), { balance: false });
    // Master: the letters stand on a rim of the card's own paper, a relief and not a second colour
    if (fontId === 'puffy-layered') l.backingColor = under;
    Object.assign(l, { fontId, lineSpacing: /[ÅÄÖÜÉÈÊÓÒÔ]/i.test(run.lines.slice(1).join('')) ? 1.5 : 1.32, letterSpacing: run.spacing, jitter: hand.jitter, palette, sizeMm: run.capMm } satisfies Partial<TextLayer>);
    l.look = look({ cut: { marginMm: 0 }, paper: { type: child(skill) ? 'construction' : 'cardstock' } });
    lay(l, i ? `Words ${i + 1}` : 'Words', run.x, run.y, run.rot, child(skill) ? 0.4 : 0.25);
    fitRun(project, l, run, area, mm, child(skill), recipe.id !== 'side-strip' && recipe.id !== 'wreath');
    made('Words', from);
  });

  if (note) {
    begin('note');
    const from = layers.length, y = card.h - noteEdge - note.h / 2;
    // white paper on a pale card needs an edge; skilled hands always give it one
    if (fine(skill) || colourContrast('#fdfcf8', cardHex) < 1.3) lay(shape('app:rect', note.w + 3, note.h + 3, STOCK[strong], fine(skill) ? { cut: { tool: 'knife' } } : {}), 'Note edge', card.w / 2, y, 0, 0.2);
    const px = 600 / 25.4, size = { w: Math.round(note.w * px), h: Math.round(note.h * px) };
    project.assets[note.asset] = { id: note.asset, kind: 'source', name: 'Printed note', mime: 'image/png', width: size.w, height: size.h, createdAt: input.now ?? 0 };
    const l = createImageLayer(project, { sourceAssetId: note.asset, maskAssetId: null, crop: { x: 0, y: 0, ...size } });
    l.sourceScale = mm / px;
    l.look = look({ cut: { marginMm: 0, ...(fine(skill) ? { tool: 'knife' } : {}) }, paper: { type: 'printer', printMode: 'inkjet', wrinkle: hand.wrinkle / 2 } });
    lay(l, 'Note', card.w / 2, y, 0, child(skill) ? 0.3 : 0.2);
    made('Note', from);
  }

  // only the youngest glue things over the words
  const gone = skill === 'kindergarten' ? keepOff(project, mains, units, layers.filter((l): l is TextLayer => l.kind === 'text'), area, mm) : [];
  for (const l of gone) delete groups.parent[l.id];
  groups.list = groups.list.filter((g) => Object.values(groups.parent).includes(g.id));

  project.layers = layers.filter((l) => !gone.includes(l));
  const live = new Set(project.layers.map((l) => l.id));
  const left = parts.filter((p) => p.ids.every((id) => live.has(id)));
  const { shape: cardShape, overEdge } = input.edge ?? {};
  // (`edge` comes with a card that is made again: its own choice stays, and none means trimmed)
  if (!input.edge) startStickingOut(project);
  else if (overEdge) project.background.overEdge = overEdge;
  if (cardShape) {
    project.background.shape = cardShape;
    const fit = fitOn(cardShape, project.canvas, plan.placed.some((p) => p.id === 'ground' || p.id.startsWith('strip')));
    if (fit.size < 1) smaller(project, fit);
    for (const l of project.layers) if (l.kind === 'text') {
      const own = measureLettering(project, l), x = l.transform.x / mm, y = l.transform.y / mm;
      const to = wordsOn(cardShape, project.canvas, { x, y, w: own.w / mm, h: own.h / mm, turn: l.transform.rotation }, fit.x);
      if (to.size < 1 || to.x !== x) movePart(project, [l.id], [to.x, to.y], to.size);
    }
  }
  // where the person put things, last: over everything the layout and the hand decided
  for (const p of left) {
    const e = edits[p.role];
    if (e?.at || e?.size) movePart(project, p.ids, e.at ?? null, e.size ?? 1);
  }
  if (groups.list.length) project.groups = groups;
  for (const p of photos) {
    project.assets[p.asset.id] = p.asset;
    if (p.cutout) project.assets[p.cutout.mask.id] = p.cutout.mask;
  }
  const meta: QuickMeta = { v: 1, theme: o.id, skill, ...(input.words !== undefined ? { words: input.words } : {}), greeting, take, lang, recipe: recipe.id, set: setNo, parts: left,
    ...(input.set !== undefined ? { setPicked: true as const } : {}),
    ...(photo ? { photos: photos.map((p) => ({ asset: p.asset.id, ...(p.cutout ? { mask: p.cutout.mask.id, box: p.cutout.box } : {}), ...(p.whole ? { whole: true as const } : {}) })) } : {}),
    ...(Object.keys(edits).length ? { edits } : {}),
    ...(input.letters ? { letters: input.letters } : {}),
    ...(input.ink ? { ink: input.ink } : {}),
    ...(note ? { note } : {}),
  };
  return Object.assign(project, { quick: meta });
}

/** The whole layout smaller, about a new middle. */
function smaller(project: Project, to: Fit): void {
  const { widthPx: W, heightPx: H, dpi } = project.canvas, mm = dpi / 25.4;
  for (const l of project.layers) movePart(project, [l.id], [to.x + ((l.transform.x - W / 2) / mm) * to.size, to.y + ((l.transform.y - H / 2) / mm) * to.size], to.size);
}

/** Moves a thing so that its first piece lies at `at` (mm; null = where it is) and makes it `size` times as large, in place. */
export function movePart(project: { layers: Layer[]; canvas: Project['canvas'] }, ids: readonly ID[], at: readonly [number, number] | null, size: number): void {
  const mm = project.canvas.dpi / 25.4;
  const own = project.layers.filter((l) => ids.includes(l.id));
  if (!own.length) return;
  const from = { x: own[0].transform.x, y: own[0].transform.y };
  const to = at ? { x: at[0] * mm, y: at[1] * mm } : from;
  for (const l of own) {
    l.transform = { ...l.transform, x: to.x + (l.transform.x - from.x) * size, y: to.y + (l.transform.y - from.y) * size };
    if (size === 1) continue;
    if (l.kind === 'shape') {
      l.width = Math.round(l.width * size);
      l.height = Math.round(l.height * size);
      if (l.points) l.points = l.points.map(([x, y]): Vec2 => [x * size, y * size]);
    } else if (l.kind === 'image') l.sourceScale *= size;
    else if (l.kind === 'text') l.sizeMm = Math.max(3, Math.round(l.sizeMm * size * 10) / 10);
  }
}

/** Real letters are wider or narrower than the layout's guess: scale them until they fill what they were given, and stay on the card. */
function fitRun(project: Project, l: TextLayer, run: Run, card: { w: number; h: number }, mm: number, loose: boolean, free: boolean): void {
  const size = measureLettering(project, l);
  if (!size.w) return;
  // one long word is small enough as it is: it may use the whole width
  const edge = loose ? 1 : 8;
  const wide = free && !loose && run.h < 10 && run.lines.length === 1 ? Math.max(run.w, card.w - 2 * edge - 1) : run.w;
  const k = Math.min((wide * mm) / size.w, loose ? 1.2 : (run.h * (wide > run.w ? 1.4 : 1.06) * mm) / size.h, 1.4);
  l.sizeMm = Math.max(3, Math.round(l.sizeMm * k * 10) / 10);
  const c = Math.abs(Math.cos(l.transform.rotation)), s = Math.abs(Math.sin(l.transform.rotation));
  const w = ((size.w * c + size.h * s) / mm) * k, h = ((size.w * s + size.h * c) / mm) * k;
  l.transform.x = Math.max((w / 2 + edge) * mm, Math.min((card.w - w / 2 - edge) * mm, l.transform.x));
  l.transform.y = Math.max((h / 2 + edge) * mm, Math.min((card.h - h / 2 - edge) * mm, l.transform.y));
}

interface Rect { x: number; y: number; w: number; h: number }

/** Room a piece takes on the card (mm), turned as it lies. */
function roomOf(l: Layer, mm: number): Rect {
  const [w, h] = l.kind === 'shape' ? [l.width, l.height] : l.kind === 'image' ? [l.crop.w * l.sourceScale + 7 * mm, l.crop.h * l.sourceScale + 7 * mm] : [0, 0];
  return extent({ x: l.transform.x / mm, y: l.transform.y / mm, w: w / mm, h: h / mm, rot: l.transform.rotation });
}

/**
 * Kindergarten: nothing lies on the words and nothing runs off the card. A thing that does moves to the nearest free
 * place, a little smaller if it must; a small one that finds none is left out (returned).
 */
function keepOff(project: Project, mains: readonly Layer[][], small: readonly Layer[][], texts: readonly TextLayer[], card: { w: number; h: number }, mm: number): Layer[] {
  const edge = 3, gap = 2;
  const words = texts.map((l): Rect => {
    const m = measureLettering(project, l);
    const e = extent({ x: l.transform.x / mm, y: l.transform.y / mm, w: m.w / mm, h: m.h / mm, rot: l.transform.rotation });
    return { ...e, w: e.w + 2 * gap, h: e.h + 2 * gap };
  });
  const gone: Layer[] = [];
  const big: Rect[] = [];
  [...mains, ...small].forEach((unit, i) => {
    const rooms = unit.map((l) => roomOf(l, mm));
    if (!rooms.length) return;
    const x0 = Math.min(...rooms.map((r) => r.x - r.w / 2)), x1 = Math.max(...rooms.map((r) => r.x + r.w / 2));
    const y0 = Math.min(...rooms.map((r) => r.y - r.h / 2)), y1 = Math.max(...rooms.map((r) => r.y + r.h / 2));
    const own: Rect = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
    const free = (r: Rect): boolean =>
      r.x - r.w / 2 >= edge && r.x + r.w / 2 <= card.w - edge && r.y - r.h / 2 >= edge && r.y + r.h / 2 <= card.h - edge &&
      !words.some((q) => overlapArea(r, q) > 0) && !big.some((m) => overlapArea(r, m) > (i < mains.length ? 0.1 : 0.15) * r.w * r.h);
    let best: Rect | null = free(own) ? own : null, scale = 1;
    for (const k of best ? [] : [1, 0.88, 0.76, 0.64, 0.52]) {
      const w = own.w * k, h = own.h * k;
      let near = Infinity;
      for (let y = edge + h / 2; y <= card.h - edge - h / 2; y += 2) for (let x = edge + w / 2; x <= card.w - edge - w / 2; x += 2) {
        const far = Math.hypot(x - own.x, y - own.y), r = { x, y, w, h };
        if (far < near && free(r)) { near = far; best = r; scale = k; }
      }
      if (best) break;
    }
    if (!best) { if (i >= mains.length) gone.push(...unit); return; }
    if (best !== own) for (const l of unit) {
      l.transform = { ...l.transform, x: (best.x + (l.transform.x / mm - own.x) * scale) * mm, y: (best.y + (l.transform.y / mm - own.y) * scale) * mm };
      if (scale < 1 && l.kind === 'shape') {
        l.width = Math.round(l.width * scale);
        l.height = Math.round(l.height * scale);
        if (l.points) l.points = l.points.map(([x, y]): Vec2 => [x * scale, y * scale]);
      } else if (scale < 1 && l.kind === 'image') l.sourceScale *= scale;
    }
    if (i < mains.length) big.push(best);
  });
  return gone;
}

/** The layout with its places for two or three photos: the big place and the next ones, or an even row in the order given. */
function placesFor(recipe: Recipe, orientation: Orientation, n: number, wordless: boolean, mirrored: boolean): { layout: Recipe; places: Box[] } {
  // without words their room is shared out among all photos
  const own = recipe[orientation], v = !wordless ? own : { ...own, slots: own.slots.flatMap((s) => (s.role === 'greeting' ? [] : [s.role === 'strip' ? s : { ...s, y: recipe.id === 'row-of-three' ? 46 : s.y * 1.12, h: s.h * 1.08 }])) };
  const focal = v.slots.find((s) => s.role === 'focal')!, fillers = v.slots.filter((s) => s.role === 'filler');
  const across = (b: Box): Box => ({ ...b, x: mirrored ? 100 - b.x : b.x });
  const row = recipe.id === 'row-of-three';
  // an upright row is lower than one of shapes would be: a little further down, or the foot of the card is empty
  const down = orientation === 'portrait' ? 4 : 0;
  const even = (x: number): Box => ({ x, y: focal.y + down, w: n === 2 ? 40 : 28, h: focal.h * (n === 2 ? 1.3 : 1.1) });
  const places = row ? (n === 2 ? [28, 72] : [19, 50, 81]).map(even) : [focal, ...fillers.slice(0, n - 1).map((s) => ({ ...s, w: Math.max(23, s.w), h: Math.max(20, s.h) + (orientation === 'landscape' && s.h < 28 ? 4 : 0) }))].map(across); // a photo needs more room than a flower
  // compose turns the layout round itself; the places above are where things end up
  const slots = v.slots.flatMap((s) => (s === focal ? [{ ...s, ...across(places[0]) }] : s.role === 'filler' && (row || fillers.indexOf(s) < n - 1) ? [] : [row && s.role === 'strip' ? { ...s, y: s.y + down * 1.6 } : s]));
  return { layout: { ...recipe, [orientation]: { ...v, slots } }, places };
}

/** The second and third photo in their places, each on its own mats, turned and shifted as the level does with the first. */
function otherPhotos(places: readonly Box[], crops: readonly CropRect[], mats: readonly number[], skill: LevelId, seed: number, card: { w: number; h: number }, first: Rect): Placed[] {
  const rooms = [first];
  const r = new Rng(hashSeed(seed, 'photos')), S = Math.min(card.w, card.h) / 100;
  const g = (): number => Math.max(-1.8, Math.min(1.8, Math.sqrt(-2 * Math.log(1 - r.float())) * Math.cos(2 * Math.PI * r.float())));
  return places.slice(1).flatMap((b, i): Placed[] => {
    const c = crops[i + 1], n = mats[i + 1], rim = !n ? [] : fine(skill) ? [3.6, 1.4] : [child(skill) ? 3.5 : 2.4];
    const w = (b.w / 100) * card.w - 2 * (rim[0] ?? 0), h = (b.h / 100) * card.h - 2 * (rim[0] ?? 0), k = Math.min(w / c.w, h / c.h);
    const loose = skill === 'daycare' ? 3 : skill === 'kindergarten' ? 1.5 : 0;
    const p: Placed = { id: photoRole(i + 1), x: (b.x / 100) * card.w + g() * loose * S, y: (b.y / 100) * card.h + g() * loose * S, w: c.w * k, h: c.h * k, rot: g() * (skill === 'daycare' ? 0.2 : skill === 'kindergarten' ? 0.07 : 0) };
    const e = extent({ ...p, w: p.w + 2 * (rim[0] ?? 0), h: p.h + 2 * (rim[0] ?? 0) });
    // the edge of one photo may lie on another at Daycare, but not half of it
    const most = skill === 'daycare' ? 0.12 : 0, air = child(skill) ? 0 : 5;
    for (let k = 0; k < 40; k++) {
      p.x = e.x = Math.max(e.w / 2 + 3, Math.min(card.w - e.w / 2 - 3, p.x));
      p.y = e.y = Math.max(e.h / 2 + 3, Math.min(card.h - e.h / 2 - 3, p.y));
      const on = rooms.find((q) => overlapArea({ ...e, w: e.w + air, h: e.h + air }, q) > most * Math.min(e.w * e.h, q.w * q.h));
      if (!on) break;
      const far = Math.hypot(e.x - on.x, e.y - on.y) || 1;
      p.x += (e.x - on.x) / far;
      p.y += (e.y - on.y) / far;
    }
    rooms.push({ ...e });
    return [...rim.map((m, j): Placed => ({ ...p, id: `mat${j}:${p.id}`, w: p.w + 2 * m, h: p.h + 2 * m, rot: p.rot + (child(skill) ? g() * 0.06 : 0) })), p];
  });
}

/** A crop near the layout's own shape without cutting more than a third of the photo; the subject usually sits a little above the middle. */
export function cropFor(asset: Pick<AssetMeta, 'width' | 'height'>, want: number): CropRect {
  const own = asset.width / asset.height;
  const a = Math.max(own * 0.67, Math.min(own / 0.67, want));
  const w = a < own ? asset.height * a : asset.width;
  const h = a < own ? asset.height : asset.width / a;
  return { x: Math.round((asset.width - w) / 2), y: Math.round((asset.height - h) * 0.35), w: Math.round(w), h: Math.round(h) };
}

/** A small piece that would hide a good part of the main thing (an ear, an eye) slides outwards; false = there is no room for it. */
function clear(p: Placed, all: readonly Placed[], words: readonly Run[], card: { w: number; h: number }): boolean {
  const main = all.find((q) => q.id === 'hero' || q.id === 'photo');
  if (!main) return true;
  const far = Math.hypot(p.x - main.x, p.y - main.y) || 1;
  const dx = (p.x - main.x) / far, dy = (p.y - main.y) / far;
  const core = { ...extent(main), w: main.w * 0.85, h: main.h * 0.92 };
  for (let i = 0; i < 40; i++) {
    const e = extent(p);
    if (e.x - e.w / 2 < 5 || e.x + e.w / 2 > card.w - 5 || e.y - e.h / 2 < 5 || e.y + e.h / 2 > card.h - 5) return false;
    if (words.some((w) => overlapArea(e, extent(w)) > 0)) return false;
    if (overlapArea(e, core) <= 0.28 * e.w * e.h) return true;
    p.x += dx * 1.5;
    p.y += dy * 1.5;
  }
  return false;
}

/** Moves a small piece clear of `near`: across to the other side of the main thing, else to the nearest free place, a little smaller if it must; false = there is none. */
function apart(p: Placed, near: readonly Rect[], all: readonly Placed[], words: readonly Run[], card: { w: number; h: number }, gap: number): boolean {
  const main = all.find((q) => q.id === 'hero' || q.id === 'photo'), hero = main && extent(main);
  const edge = 6, was = { ...p };
  const free = (): boolean => {
    const e = extent(p), wide = { ...e, w: e.w + 2 * gap, h: e.h + 2 * gap };
    if (e.x - e.w / 2 < edge || e.x + e.w / 2 > card.w - edge || e.y - e.h / 2 < edge || e.y + e.h / 2 > card.h - edge) return false;
    return !near.some((r) => overlapArea(wide, r) > 0) && !words.some((w) => overlapArea(wide, extent(w)) > 0) && (!hero || overlapArea(e, hero) <= 0.3 * e.w * e.h);
  };
  if (free()) return true;
  if (hero) {
    p.x = 2 * hero.x - was.x;
    if (free()) return true;
  }
  for (const k of [1, 0.85, 0.7]) {
    Object.assign(p, { w: was.w * k, h: was.h * k });
    const e = extent(p);
    let best: { x: number; y: number; far: number } | null = null;
    for (let y = edge + e.h / 2; y <= card.h - edge - e.h / 2; y += 1.5) for (let x = edge + e.w / 2; x <= card.w - edge - e.w / 2; x += 1.5) {
      const far = Math.hypot(x - was.x, y - was.y);
      if (best && far >= best.far) continue;
      Object.assign(p, { x, y });
      if (free()) best = { x, y, far };
    }
    if (best) { Object.assign(p, { x: best.x, y: best.y }); return true; }
  }
  return false;
}

const onStrip = (p: Placed, all: readonly Placed[]): boolean =>
  all.some((s) => s.id.startsWith('strip') && Math.abs(p.x - s.x) < s.w / 2 && Math.abs(p.y - s.y) < s.h / 2);

/** Bands and mats: one of the occasion's colours that shows on the card and lets words on it be read. */
function bandColour(theme: QuickTheme, cardHex: string, letters: readonly Stock[]): Stock {
  const pool = [...theme.occasion.colours, ...letters];
  return pool.find((c) => colourContrast(STOCK[c], cardHex) >= 1.8) ?? pool.find((c) => colourContrast(STOCK[c], cardHex) >= 1.3) ?? 'cream';
}

function groundColour(theme: QuickTheme, cardHex: string): Stock {
  return [theme.ground, ...theme.occasion.colours].find((c) => colourContrast(STOCK[c], cardHex) >= 1.4) ?? 'cream';
}

function labelOf(id: string): string {
  const s = (id.startsWith('app:') ? id.slice(4) : id).replace('-', ' ');
  return s[0].toUpperCase() + s.slice(1);
}
