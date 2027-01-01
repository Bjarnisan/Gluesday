/**
 * A card file to give to somebody.
 *
 * There are two card files, and they are different on purpose:
 *
 *   the owner's own saved card (project/io.ts)   everything: every picture in Assets, the mood board, the undo history,
 *                                                the scraps on the desk, pieces that fell off, what the quick card was made from
 *   a copy to give to somebody (this file)       the card as it looks now and what it needs to be worked on, nothing else
 *
 * The copy is written from lists of what goes along. A part of the card that is on no list stays behind, so a part that is
 * added to the program later does not travel until somebody puts it on a list:
 *   CARRIED       every part of the card (the type check wants each one named, with 'carry' or 'leave')
 *   GIVE_TEXTS    every text inside those parts, at every depth: pieces, pages, background, finish (the test wants each
 *                 text field of the model named; a text at a place the lists do not know is not written)
 *
 * And nothing goes along that cannot be seen on the card, unless the person says so (GiveOptions): hidden pieces, pieces
 * that lie off the card, torn pieces fetched back from the desk (they still hold the part that was torn off), and sounds
 * of the pet that the card does not use.
 *
 * Left behind:
 *   - the undo history (history.json) and the pictures only it uses
 *   - pictures in Assets that nothing on the card uses, and the mood board
 *   - the desk around the card: scraps, thrown-away pieces, tape ends
 *   - pieces that fell off a crumpled card (crease.fell)
 *   - where loose pieces sat before they were moved (dryFitMoves)
 *   - what the quick card was made from (quick)
 *   - the names of the picture files, what a generated picture was asked for, where a reference came from
 *   - when the card was begun and last changed
 *   - the part of a cut-out photo that does not show (project/giveTrim.ts)
 *   - what "Glitter on bright spots" found in the photo: how light lay there, also in the part that does not show. The glue
 *     and the glitter themselves go along; only their two sliders do not
 */
import { strToU8, type Zippable } from 'fflate';
import type { AssetMeta, ID, Layer, PeelMark, Project } from '../model/types';
import { drawnShape, sticksOut } from '../model/cardShapes';
import { groupIndex, type GroupSet } from '../model/groups';
import { allLayers, PAGE_IDS } from '../model/pages';
import { SR } from '../sound/dsp';
import { PROJECT_JSON, THUMBNAIL_PATH, assetPath, referencedAssetIds, zipCard } from './zip';

/** Every part of a card: does it go along in a copy for somebody else? */
const CARRIED: Record<keyof Project, 'carry' | 'leave'> = {
  format: 'carry',
  version: 'carry',
  // the id stays: paper grain, handwriting and the bent corner are drawn from it, so another id would be another card
  id: 'carry',
  name: 'carry',
  // when the card was begun and last changed: the copy is new
  createdAt: 'leave',
  updatedAt: 'leave',
  styleId: 'carry',
  canvas: 'carry',
  background: 'carry',
  lighting: 'carry',
  finish: 'carry',
  candle: 'carry',
  layers: 'carry',
  groups: 'carry',
  opening: 'carry',
  sheets: 'carry',
  popup: 'carry',
  show: 'carry',
  puppet: 'carry',
  advent: 'carry',
  pieceDefaults: 'carry',
  // marks on the card itself: they are part of how it looks
  peels: 'carry',
  burn: 'carry',
  spill: 'carry',
  pokes: 'carry',
  pinches: 'carry',
  crease: 'carry', // without the pieces that fell off (CREASE_CARRIED)
  editMode: 'carry',
  assets: 'carry', // only the ones the card uses, and only what ASSET_CARRIED lists of each
  referenceAssetIds: 'carry', // as an empty list: the mood board stays behind
  sewnBack: 'leave',
  dryFitMoves: 'leave',
  desk: 'leave',
  quick: 'leave',
  burnedAs: 'carry',
  edgeSeen: 'carry',
  foldedAs: 'carry',
  easedAs: 'carry',
  printedAs: 'carry',
  softFold: 'carry',
  finishedAs: 'carry',
  dustedAs: 'carry',
  curledAs: 'carry',
  rimmedAs: 'carry',
  mirroredAs: 'carry',
  fibredAs: 'carry',
  measuredAs: 'carry',
  tracedAs: 'carry',
  foiledAs: 'carry',
  leggedAs: 'carry',
  creasedAs: 'carry',
  snippedAs: 'carry',
  woodAs: 'carry',
  backedAs: 'carry',
  sheenAs: 'carry',
};

/** What goes along of a crumpled card: the creases, not the pieces that came off. */
const CREASE_CARRIED = ['v', 'sheets', 'relief', 'page', 'view', 'at', 'letters'] as const;

/** What goes along of the card's shape: the line itself, in numbers. Nothing of a piece it was taken from. */
const SHAPE_CARRIED = ['v', 'kind', 'ring', 'aspect', 'box', 'hole'] as const;

/** What goes along of a picture's entry. */
const ASSET_CARRIED = ['id', 'kind', 'mime', 'width', 'height', 'parentId'] as const;

type Decision = 'carry' | 'leave';

/**
 * Every text inside a piece. Signs: `.x` a field, `[]` an entry of a list, `{}` a value under a free key.
 * Colours, ids of pictures and of other pieces, and the words that are on the card go along.
 */
const PIECE_TEXTS: Record<string, Decision> = {
  '.id': 'carry',
  '.name': 'carry', // a name taken from a picture file is made anew (giveDoc)
  '.text': 'carry',
  '.word': 'carry',
  '.fontId': 'carry',
  '.color': 'carry',
  '.backingColor': 'carry',
  '.letterColors[]': 'carry',
  '.palette[]': 'carry',
  '.inks[]': 'carry',
  '.actions[].ink': 'carry',
  '.actions[].mix.ink': 'carry',
  '.fill.color': 'carry',
  '.fill.assetId': 'carry',
  '.sourceAssetId': 'carry',
  '.maskAssetId': 'carry',
  '.paintSubject.of': 'carry',
  '.paintSubject.mask': 'carry',
  '.depositId': 'carry',
  '.sheet': 'carry', // the creases of a trip through the post
  '.snow.id': 'carry',
  '.window.tissue': 'carry',
  '.look.glue.thread': 'carry',
  '.look.paper.tint': 'carry',
  '.look.paper.sheetId': 'carry',
  '.look.paper.sheet.id': 'carry',
  '.look.paper.sheet.ground': 'carry',
  '.look.paper.sheet.flecks[].c': 'carry',
  '.look.paper.marks.strokes[].color': 'carry',
  '.written.strokes[].c': 'carry',
  '.written.strokes[].on[].id': 'carry',
  '.holds.ids[]': 'carry',
  '.follow.glue[]': 'carry',
  '.sewn': 'carry',
  '.moves.id': 'carry',
  '.moves.part': 'carry',
  '.burn.data': 'carry',
  '.spill.data': 'carry',
  // the words a torn piece of lettering was cut from
  '.fromDesk.text': 'leave',
};

/** Every text of a page that waits behind the open one (the open page's own are in CARD_TEXTS). */
const PAGE_TEXTS: Record<string, Decision> = {
  '.face.color': 'carry',
  '.face.imageAssetId': 'carry',
  '.groups.list[].id': 'carry',
  '.groups.list[].name': 'carry',
  '.groups.parent{}': 'carry',
  '.peels[].layerId': 'carry',
  '.burn.data': 'carry',
  '.spill.data': 'carry',
};

/** Every other text of a card. */
const CARD_TEXTS: Record<string, Decision> = {
  '.id': 'carry',
  '.name': 'carry',
  '.styleId': 'carry',
  '.canvas.presetId': 'carry',
  '.background.color': 'carry',
  '.background.imageAssetId': 'carry',
  '.background.paper.tint': 'carry',
  '.background.paper.sheetId': 'carry',
  '.background.paper.sheet.id': 'carry',
  '.background.paper.sheet.ground': 'carry',
  '.background.paper.sheet.flecks[].c': 'carry',
  '.background.paper.marks.strokes[].color': 'carry',
  '.lighting.rig.presetId': 'carry',
  '.lighting.rig.fills[].id': 'carry',
  // the date a camera look prints into the corner of the picture: it is on the card
  '.finish.capture.film.stamp.date': 'carry',
  '.finish.capture.film.stamp.time': 'carry',
  '.finish.capture.vhs.stamp.date': 'carry',
  '.finish.capture.vhs.stamp.time': 'carry',
  '.finish.capture.render.backdropColour': 'carry',
  '.groups.list[].id': 'carry',
  '.groups.list[].name': 'carry',
  '.groups.parent{}': 'carry',
  '.peels[].layerId': 'carry',
  '.burn.data': 'carry',
  '.spill.data': 'carry',
  '.sheets.list[].id': 'carry',
  '.sheets.list[].ground': 'carry',
  '.sheets.list[].flecks[].c': 'carry',
  '.crease.sheets[]': 'carry',
  '.crease.letters{}.text': 'carry',
  '.advent.date': 'carry',
  '.advent.behind{}.assetId': 'carry',
  '.advent.behind{}.layerId': 'carry',
  '.advent.behind{}.text': 'carry',
  '.puppet.layerId': 'carry',
  '.puppet.words': 'carry',
  '.puppet.mine.assetId': 'carry',
  '.referenceAssetIds[]': 'carry', // written as an empty list
  '.assets{}.id': 'carry',
  '.assets{}.mime': 'carry',
  '.assets{}.name': 'carry', // made anew
  '.assets{}.parentId': 'carry',
  '.assets{}.prompt': 'leave',
  '.assets{}.source.author': 'leave',
  '.assets{}.source.category': 'leave',
  '.assets{}.source.description': 'leave',
  '.assets{}.source.file': 'leave',
  '.assets{}.source.license': 'leave',
  '.assets{}.source.pageUrl': 'leave',
  '.assets{}.source.url': 'leave',
};

/** Parts that stay behind whole: no text below them is asked about. */
export const GIVE_LEFT_WHOLE: readonly string[] = [
  ...(Object.keys(CARRIED) as (keyof Project)[]).filter((k) => CARRIED[k] === 'leave').map((k) => `.${k}`),
  '.crease.fell',
  '.layers[].spots',
  ...PAGE_IDS.map((page) => `.opening.parked.${page}.layers[].spots`),
];

/** Every text of a card, by where it is: does it go along? (For the test that compares this with the model.) */
export const GIVE_TEXTS: ReadonlyMap<string, Decision> = (() => {
  const all = new Map<string, Decision>(Object.entries(CARD_TEXTS));
  const add = (at: string, list: Record<string, Decision>): void => {
    for (const [k, d] of Object.entries(list)) all.set(at + k, d);
  };
  add('.layers[]', PIECE_TEXTS);
  for (const page of PAGE_IDS) {
    add(`.opening.parked.${page}`, PAGE_TEXTS);
    add(`.opening.parked.${page}.layers[]`, PIECE_TEXTS);
  }
  return all;
})();

interface Place {
  text?: Decision;
  kids: Map<string, Place>;
}

const PLACES: Place = (() => {
  const root: Place = { kids: new Map() };
  for (const [path, d] of GIVE_TEXTS) {
    let at = root;
    for (const step of path.match(/\.[^.[{]+|\[\]|\{\}/g) ?? []) {
      let next = at.kids.get(step);
      if (!next) at.kids.set(step, (next = { kids: new Map() }));
      at = next;
    }
    at.text = d;
  }
  return root;
})();

/**
 * A fixed word of the program ("image", "inside-left", "35mm"): such fields are no text, and no list names them. So one
 * short word without a space, dot, slash or colon passes at a place the lists do not know. Anything else there (a
 * sentence, a name, a file name, an address) is not written.
 */
const FIXED_WORD = /^[A-Za-z0-9]{1,16}(-[A-Za-z0-9]{1,12}){0,2}$/;
const GONE = Symbol('gone');

function listed(v: unknown, at: Place | undefined): unknown {
  if (typeof v === 'string') return at?.text === 'carry' || (at?.text === undefined && FIXED_WORD.test(v)) ? v : GONE;
  if (Array.isArray(v)) return v.map((x) => listed(x, at?.kids.get('[]'))).filter((x) => x !== GONE);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const kept = listed(x, at?.kids.get(`.${k}`) ?? at?.kids.get('{}'));
      if (kept !== GONE) out[k] = kept;
    }
    return out;
  }
  return v;
}

const KIND_NAME: Record<string, string> = { source: 'Photo', generated: 'Picture', mask: 'Cut-out', glitter: 'Glitter', audio: 'Sound', crease: 'Creases', texture: 'Texture', thumbnail: 'Preview', reference: 'Picture' };

/** What the person may take along although it cannot be seen on the card. All off unless they say so. */
export interface GiveOptions {
  /** Pieces that are hidden (their own eye, or their group's). */
  hidden?: boolean;
  /** Photos that lie wholly off the card. */
  outside?: boolean;
  /** Torn pieces fetched back from the desk: the part that was torn off is still in them. */
  torn?: boolean;
  /** Sounds of the pet's own recording that the card does not use. */
  sounds?: boolean;
}

/** How many such things the card has. */
export interface GiveUnseen {
  hidden: number;
  outside: number;
  torn: number;
  /** Sounds of the own recording that the card does not use (not ticked, or the pet has another voice). */
  sounds: number;
  /** Sounds of the own recording that the card uses: they go along. */
  soundsUsed: number;
}

export interface GiveDoc {
  /** The card as it is written into the copy. */
  doc: Project;
  /** The pictures (and sounds, creases, glitter) that go along. */
  assetIds: ID[];
  unseen: GiveUnseen;
  /** The pet's own recording goes along with only these stretches of it, in this order (samples). Absent = whole. */
  sound?: { assetId: ID; keep: { from: number; len: number }[] };
}

function pick<T extends object>(from: T, keys: readonly string[]): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if ((from as Record<string, unknown>)[k] !== undefined) out[k] = (from as Record<string, unknown>)[k];
  return out as Partial<T>;
}

/** Is the point inside the ring? */
function inRing(ring: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * A photo of which nothing shows on the card. Other kinds of piece are never taken for it.
 *   - a card that is a rectangle: the photo lies wholly beside it, with room for its border and shadow
 *   - a card with a shape: the photo lies wholly outside the shape, although on the sheet
 *   - a photo that sticks out over the edge is seen there: it is on the card as far as the picture has room for it
 */
function offCard(doc: Project, l: Layer): boolean {
  if (l.kind !== 'image') return false;
  const t = l.transform;
  const s = Math.abs(l.sourceScale * t.scale);
  const mm = doc.canvas.dpi / 25.4;
  const hw = (l.crop.w * s * (t.aspect ?? 1)) / 2;
  const hh = (l.crop.h * s) / 2;
  const W = doc.canvas.widthPx;
  const H = doc.canvas.heightPx;
  if (![t.x, t.y, t.rotation, hw, hh].every(Number.isFinite)) return false;
  // what sticks out is drawn in a band around the card (model/cardShapes.ts): at most this wide
  const out = sticksOut(doc, l) && !l.behind;
  const room = out ? 0.45 * Math.min(W, H) : 0;
  const r = Math.hypot(hw, hh) + 15 * mm;
  if (t.x + r < -room || t.y + r < -room || t.x - r > W + room || t.y - r > H + room) return true;
  const shape = doc.background.shape;
  if (out || !shape) return false;
  // the photo's own box, a little larger for its border, against the line the card is cut along
  const rings = drawnShape(shape, W, H, mm).rings;
  if (!rings.length) return false;
  const c = Math.cos(t.rotation);
  const sn = Math.sin(t.rotation);
  const bw = hw + 3 * mm;
  const bh = hh + 3 * mm;
  const inBox = (x: number, y: number): boolean => Math.abs((x - t.x) * c + (y - t.y) * sn) <= bw && Math.abs(-(x - t.x) * sn + (y - t.y) * c) <= bh;
  const step = Math.max(1, Math.min(bw, bh) / 2);
  const corners: [number, number][] = [[0, 0], [-bw, -bh], [bw, -bh], [bw, bh], [-bw, bh]];
  for (const ring of rings) {
    // a corner or the middle of the photo inside the shape
    for (const [dx, dy] of corners) if (inRing(ring, t.x + dx * c - dy * sn, t.y + dx * sn + dy * c)) return false;
    // or the line of the shape runs through the photo
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const n = Math.max(1, Math.ceil(Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]) / step));
      for (let k = 0; k < n; k++) if (inBox(ring[j][0] + ((ring[i][0] - ring[j][0]) * k) / n, ring[j][1] + ((ring[i][1] - ring[j][1]) * k) / n)) return false;
    }
  }
  return true;
}

interface PageParts {
  layers: Layer[];
  groups?: GroupSet;
  peels?: PeelMark[];
}

/** Takes the pieces off a page that cannot be seen on it. The page is changed in place. */
function seenOnly(doc: Project, page: PageParts, opts: GiveOptions, unseen: GiveUnseen, gone: Set<ID>): void {
  const gi = groupIndex({ groups: page.groups });
  page.layers = page.layers.filter((l) => {
    // a part of a mechanism that is only taken off for a moment belongs to the card
    const why = !gi.visible(l) && !l.moves?.off ? 'hidden' : offCard(doc, l) ? 'outside' : l.fromDesk?.keep ? 'torn' : null;
    if (!why) return true;
    unseen[why]++;
    if (opts[why]) return true;
    gone.add(l.id);
    return false;
  });
  if (page.peels) page.peels = page.peels.filter((m) => !gone.has(m.layerId));
  const g = page.groups;
  if (!g) return;
  for (const id of Object.keys(g.parent)) if (gone.has(id)) delete g.parent[id];
  // a group with nothing left in it goes too, and its name with it
  for (let again = true; again; ) {
    again = false;
    const full = new Set(Object.values(g.parent));
    for (const x of g.list) {
      if (full.has(x.id)) continue;
      g.list = g.list.filter((y) => y !== x);
      delete g.parent[x.id];
      again = true;
    }
  }
  if (!g.list.length) delete page.groups;
}

/**
 * The card as a copy for somebody else carries it. Pure: the card that is passed in is not changed.
 * A piece that was named after a photo file ("IMG_2034") is named after the kind of picture it is.
 */
export function giveDoc(project: Project, opts: GiveOptions = {}): GiveDoc {
  const carried = (Object.keys(CARRIED) as (keyof Project)[]).filter((k) => CARRIED[k] === 'carry');
  let doc = structuredClone(pick(project, carried)) as Project;
  doc.format = 'gluesday';
  doc.referenceAssetIds = [];
  if (doc.crease) doc.crease = pick(doc.crease, CREASE_CARRIED) as Project['crease'];
  if (doc.background.shape) doc.background.shape = pick(doc.background.shape, SHAPE_CARRIED) as NonNullable<Project['background']['shape']>;

  // only what can be seen on the card
  const unseen: GiveUnseen = { hidden: 0, outside: 0, torn: 0, sounds: 0, soundsUsed: 0 };
  const gone = new Set<ID>();
  seenOnly(doc, doc, opts, unseen, gone);
  for (const page of Object.values(doc.opening?.parked ?? {})) if (page) seenOnly(doc, page, opts, unseen, gone);
  if (doc.puppet?.layerId && gone.has(doc.puppet.layerId)) delete doc.puppet;
  for (const l of allLayers(doc)) if (l.kind === 'glue') delete l.spots;

  // the pet's own recording: the sounds the card uses
  let sound: GiveDoc['sound'];
  const mine = doc.puppet?.mine;
  if (doc.puppet && mine) {
    const onCard = doc.puppet.voice === 'mine';
    const ticked = [...new Set(mine.used.length ? mine.used : mine.clips.map((_, i) => i))].filter((i) => mine.clips[i]).sort((a, b) => a - b);
    unseen.soundsUsed = onCard ? ticked.length : 0;
    unseen.sounds = mine.clips.length - unseen.soundsUsed;
    if (!opts.sounds && !onCard) delete doc.puppet.mine;
    else if (!opts.sounds && unseen.sounds) {
      sound = { assetId: mine.assetId, keep: ticked.map((i) => ({ from: mine.clips[i].from, len: mine.clips[i].len })) };
      let at = 0;
      const clips = ticked.map((i) => ({ ...mine.clips[i], from: (at += mine.clips[i].len) - mine.clips[i].len }));
      doc.puppet.mine = { assetId: mine.assetId, clips, used: clips.map((_, i) => i) };
    }
  }

  // only the texts the lists name
  const assetsWere = doc.assets;
  doc = listed({ ...doc, assets: {} }, PLACES) as Project;

  // which pictures the card uses, worked out on what is left
  doc.assets = assetsWere;
  const used = referencedAssetIds(doc);
  const assets: Record<ID, AssetMeta> = {};
  const newName = new Map<string, string>();
  const counts: Record<string, number> = {};
  for (const id of Object.keys(project.assets)) {
    const meta = project.assets[id];
    if (!used.has(id)) {
      // a picture that stays behind: a piece that still has its name loses it
      if (meta.name && !newName.has(meta.name)) newName.set(meta.name, KIND_NAME[meta.kind] ?? 'Picture');
      continue;
    }
    const n = (counts[meta.kind] = (counts[meta.kind] ?? 0) + 1);
    const name = `${KIND_NAME[meta.kind] ?? 'Picture'} ${n}`;
    if (meta.name) newName.set(meta.name, name);
    const kept = pick(meta, ASSET_CARRIED) as AssetMeta;
    if (kept.parentId && !used.has(kept.parentId)) delete kept.parentId;
    assets[id] = { ...kept, name, createdAt: n };
  }
  doc.assets = assets;

  // longest first, so that "IMG_1 cut-out" is not half replaced by the name of "IMG_1"
  const old = [...newName.keys()].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length);
  const rename = (l: Layer): void => {
    for (const o of old) {
      if (!l.name.includes(o)) continue;
      l.name = l.name.split(o).join(newName.get(o)!);
      return;
    }
  };
  allLayers(doc).forEach(rename);
  return { doc, assetIds: Object.keys(assets), unseen, ...(sound ? { sound } : {}) };
}

export interface GiveSummary {
  /** Pictures that go along. */
  pictures: number;
  /** Pictures in Assets that the card does not use. */
  unused: number;
  /** Pictures on the mood board. */
  references: number;
  /** Undo and redo steps. */
  steps: number;
  /** Things on the desk and pieces that fell off. */
  scraps: number;
  /** What cannot be seen on the card. */
  unseen: GiveUnseen;
  /** What of it the person takes along. */
  taken: GiveOptions;
}

const isPicture = (m: AssetMeta | undefined): boolean => !!m && (m.kind === 'source' || m.kind === 'generated');

/** What the copy holds and what stays behind, counted. */
export function giveSummary(project: Project, steps: number, opts: GiveOptions = {}): GiveSummary {
  const { assetIds, unseen } = giveDoc(project, opts);
  const going = new Set(assetIds);
  const refs = new Set(project.referenceAssetIds);
  return {
    pictures: assetIds.filter((id) => isPicture(project.assets[id])).length,
    unused: Object.values(project.assets).filter((m) => isPicture(m) && !going.has(m.id) && !refs.has(m.id)).length,
    references: project.referenceAssetIds.filter((id) => !going.has(id)).length,
    steps,
    scraps: (project.desk?.events?.length ?? 0) + (project.crease?.fell?.length ?? 0),
    unseen,
    taken: opts,
  };
}

const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
const andList = (parts: string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]);

/** The tick boxes: one for each kind of thing the card has that cannot be seen on it. */
export function giveChoices(s: GiveSummary): { key: keyof GiveOptions; label: string }[] {
  const u = s.unseen;
  const out: { key: keyof GiveOptions; label: string }[] = [];
  if (u.hidden) out.push({ key: 'hidden', label: `Take ${many(u.hidden, 'hidden piece', 'hidden pieces')} along` });
  if (u.outside) out.push({ key: 'outside', label: `Take ${many(u.outside, 'photo that lies', 'photos that lie')} off the card along` });
  if (u.torn) out.push({ key: 'torn', label: `Take ${many(u.torn, 'torn piece', 'torn pieces')} along, with the part that was torn off` });
  if (u.sounds) out.push({ key: 'sounds', label: `Take ${many(u.sounds, 'sound', 'sounds')} of your pet along that the card does not use` });
  return out;
}

/** The lines under the choice: what is in the file, and what is not. */
export function giveLine(s: GiveSummary): { inside: string; left: string } {
  const u = s.unseen;
  const t = s.taken;
  const sounds = u.soundsUsed + (t.sounds ? u.sounds : 0);
  const inside = ['the card as it is now'];
  if (s.pictures) inside.push(`the ${many(s.pictures, 'picture', 'pictures')} on it`);
  if (sounds) inside.push(`${many(sounds, 'sound', 'sounds')} of your pet`);
  const out: string[] = [];
  if (u.hidden && !t.hidden) out.push(many(u.hidden, 'hidden piece', 'hidden pieces'));
  if (u.outside && !t.outside) out.push(many(u.outside, 'photo that lies off the card', 'photos that lie off the card'));
  if (u.torn && !t.torn) out.push(many(u.torn, 'torn piece', 'torn pieces'));
  if (u.sounds && !t.sounds) out.push(`${many(u.sounds, 'sound', 'sounds')} of your pet that the card does not use`);
  if (s.steps) out.push(`your ${many(s.steps, 'undo step', 'undo steps')}`);
  if (s.unused) out.push(many(s.unused, 'picture that is not on the card', 'pictures that are not on the card'));
  if (s.references) out.push(`the mood board (${many(s.references, 'picture', 'pictures')})`);
  if (s.scraps) out.push('the scraps on your desk');
  out.push('the names of your photo files');
  return { inside: `In the file: ${andList(inside)}.`, left: `Left out: ${andList(out)}.` };
}

/**
 * The pet's own sounds for the copy: the sound itself and nothing else of the file. `keep`: only these stretches (samples),
 * one after the other. null when the file is not the plain sound file the program writes (puppet/clips.ts).
 */
export function safeSound(bytes: Uint8Array, keep?: { from: number; len: number }[]): Uint8Array | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (at: number): string => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 44 || word(0) !== 'RIFF' || word(8) !== 'WAVE' || word(12) !== 'fmt ' || word(36) !== 'data') return null;
  if (v.getUint32(16, true) !== 16 || v.getUint16(20, true) !== 1 || v.getUint16(22, true) !== 1 || v.getUint32(24, true) !== SR || v.getUint16(34, true) !== 16) return null;
  const samples = Math.min(v.getUint32(40, true), bytes.length - 44) >> 1;
  const spans = (keep ?? [{ from: 0, len: samples }]).filter((k) => Number.isInteger(k.from) && Number.isInteger(k.len) && k.from >= 0 && k.len > 0 && k.from + k.len <= samples);
  if (keep && spans.length !== keep.length) return null;
  const n = spans.reduce((sum, k) => sum + k.len, 0);
  const out = new Uint8Array(44 + n * 2);
  out.set(bytes.subarray(0, 44));
  const o = new DataView(out.buffer);
  o.setUint32(4, 36 + n * 2, true);
  o.setUint32(28, SR * 2, true);
  o.setUint16(32, 2, true);
  o.setUint32(40, n * 2, true);
  let at = 44;
  for (const k of spans) {
    out.set(bytes.subarray(44 + k.from * 2, 44 + (k.from + k.len) * 2), at);
    at += k.len * 2;
  }
  return out;
}

export interface GivePacked {
  id: ID;
  mime: string;
  bytes: Uint8Array;
}

/** A picture's id as the card file reader takes it (project/zip.ts). */
const PLAIN_ID = /^[\w-][\w.-]{0,99}$/;

/** The bytes of the copy: the card, its pictures and a small preview. Nothing else is written. */
export function packGiveCopy(doc: Project, assets: GivePacked[], thumbnail?: Uint8Array | null): Uint8Array {
  const files: Zippable = { [PROJECT_JSON]: [strToU8(JSON.stringify(doc)), { level: 6 }] };
  for (const a of assets) {
    if (!doc.assets[a.id] || !PLAIN_ID.test(a.id)) continue; // only what the card lists, under a name that is no path
    const path = assetPath(a.id, a.mime);
    files[path] = [a.bytes, { level: /\.(png|jpg|webp|gif|avif)$/.test(path) ? 0 : 6 }];
  }
  if (thumbnail?.length) files[THUMBNAIL_PATH] = [thumbnail, { level: 0 }];
  // (written so that the reader opens it again: project/zip.ts)
  return zipCard(files);
}
