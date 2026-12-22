/**
 * A card file to give to somebody.
 *
 * There are two card files, and they are different on purpose:
 *
 *   the owner's own saved card (project/io.ts)   everything: every picture in Assets, the mood board, the undo history,
 *                                                the scraps on the desk, pieces that fell off, what the quick card was made from
 *   a copy to give to somebody (this file)       the card as it looks now and what it needs to be worked on, nothing else
 *
 * The copy is written from a list of what goes along (CARRIED below). A part of the card that is not on the list
 * stays behind, so a part that is added to the program later does not travel until somebody puts it on the list.
 * The type check makes that a decision: every part of Project must be named in CARRIED, with 'carry' or 'leave'.
 *
 * Left behind:
 *   - the undo history (history.json) and the pictures only it uses
 *   - pictures in Assets that nothing on the card uses, and the mood board
 *   - the desk around the card: scraps, thrown-away pieces, tape ends
 *   - pieces that fell off a crumpled card (crease.fell)
 *   - where loose pieces sat before they were moved (dryFitMoves)
 *   - what the quick card was made from (quick)
 *   - the names of the picture files, what a generated picture was asked for, where a reference came from
 *   - the part of a cut-out photo that does not show (project/giveTrim.ts)
 */
import { strToU8, zipSync, type Zippable } from 'fflate';
import type { AssetMeta, ID, Layer, Project } from '../model/types';
import { allLayers } from '../model/pages';
import { PROJECT_JSON, THUMBNAIL_PATH, assetPath, referencedAssetIds } from './zip';

/** Every part of a card: does it go along in a copy for somebody else? */
const CARRIED: Record<keyof Project, 'carry' | 'leave'> = {
  format: 'carry',
  version: 'carry',
  // the id stays: paper grain, handwriting and the bent corner are drawn from it, so another id would be another card
  id: 'carry',
  name: 'carry',
  createdAt: 'carry',
  updatedAt: 'carry',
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
  crease: 'carry', // without the pieces that fell off (CREASE_CARRIED)
  editMode: 'carry',
  assets: 'carry', // only the ones the card uses, and only what ASSET_CARRIED lists of each
  referenceAssetIds: 'carry', // as an empty list: the mood board stays behind
  sewnBack: 'leave',
  dryFitMoves: 'leave',
  desk: 'leave',
  quick: 'leave',
};

/** What goes along of a crumpled card: the creases, not the pieces that came off. */
const CREASE_CARRIED = ['v', 'sheets', 'relief', 'page', 'view', 'at', 'letters'] as const;

/** What goes along of a picture's entry. */
const ASSET_CARRIED = ['id', 'kind', 'mime', 'width', 'height', 'parentId'] as const;

const KIND_NAME: Record<string, string> = { source: 'Photo', generated: 'Picture', mask: 'Cut-out', glitter: 'Glitter', audio: 'Sound', crease: 'Creases', texture: 'Texture', thumbnail: 'Preview', reference: 'Picture' };

export interface GiveDoc {
  /** The card as it is written into the copy. */
  doc: Project;
  /** The pictures (and sounds, creases, glitter) that go along. */
  assetIds: ID[];
}

function pick<T extends object>(from: T, keys: readonly string[]): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if ((from as Record<string, unknown>)[k] !== undefined) out[k] = (from as Record<string, unknown>)[k];
  return out as Partial<T>;
}

/**
 * The card as a copy for somebody else carries it. Pure: the card that is passed in is not changed.
 * A piece that was named after its photo file ("IMG_2034") is named after the kind of picture it is.
 */
export function giveDoc(project: Project): GiveDoc {
  const carried = (Object.keys(CARRIED) as (keyof Project)[]).filter((k) => CARRIED[k] === 'carry');
  const doc = structuredClone(pick(project, carried)) as Project;
  doc.format = 'gluesday';
  doc.referenceAssetIds = [];
  if (doc.crease) doc.crease = pick(doc.crease, CREASE_CARRIED) as Project['crease'];

  // which pictures the card uses, worked out on what is left
  const used = referencedAssetIds(doc);
  const assets: Record<ID, AssetMeta> = {};
  const newName = new Map<string, string>();
  const counts: Record<string, number> = {};
  for (const id of Object.keys(project.assets)) {
    if (!used.has(id)) continue;
    const meta = project.assets[id];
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
  return { doc, assetIds: Object.keys(assets) };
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
}

const isPicture = (m: AssetMeta | undefined): boolean => !!m && (m.kind === 'source' || m.kind === 'generated');

/** What the copy holds and what stays behind, counted. */
export function giveSummary(project: Project, steps: number): GiveSummary {
  const { assetIds } = giveDoc(project);
  const going = new Set(assetIds);
  const refs = new Set(project.referenceAssetIds);
  return {
    pictures: assetIds.filter((id) => isPicture(project.assets[id])).length,
    unused: Object.values(project.assets).filter((m) => isPicture(m) && !going.has(m.id) && !refs.has(m.id)).length,
    references: project.referenceAssetIds.filter((id) => !going.has(id)).length,
    steps,
    scraps: (project.desk?.events?.length ?? 0) + (project.crease?.fell?.length ?? 0),
  };
}

const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;

/** The line under the choice: what is in the file, and what is not. */
export function giveLine(s: GiveSummary): { inside: string; left: string } {
  const inside = `In the file: the card as it is now${s.pictures ? ` and the ${many(s.pictures, 'picture', 'pictures')} on it` : ''}.`;
  const out: string[] = [];
  if (s.steps) out.push(`your ${many(s.steps, 'undo step', 'undo steps')}`);
  if (s.unused) out.push(many(s.unused, 'picture that is not on the card', 'pictures that are not on the card'));
  if (s.references) out.push(`the mood board (${many(s.references, 'picture', 'pictures')})`);
  if (s.scraps) out.push('the scraps on your desk');
  out.push('the names of your photo files');
  const list = out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}` : out[0];
  return { inside, left: `Left out: ${list}.` };
}

export interface GivePacked {
  id: ID;
  mime: string;
  bytes: Uint8Array;
}

/** The bytes of the copy: the card, its pictures and a small preview. Nothing else is written. */
export function packGiveCopy(doc: Project, assets: GivePacked[], thumbnail?: Uint8Array | null): Uint8Array {
  const files: Zippable = { [PROJECT_JSON]: [strToU8(JSON.stringify(doc)), { level: 6 }] };
  for (const a of assets) {
    if (!doc.assets[a.id]) continue; // only what the card lists
    const path = assetPath(a.id, a.mime);
    files[path] = [a.bytes, { level: /\.(png|jpg|webp|gif|avif)$/.test(path) ? 0 : 6 }];
  }
  if (thumbnail?.length) files[THUMBNAIL_PATH] = [thumbnail, { level: 0 }];
  return zipSync(files);
}
