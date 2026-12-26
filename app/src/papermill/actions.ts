/**
 * The commands of handmade paper: make a sheet from the scraps on the desk (they are used up), use it on pieces or the
 * card, throw it away. Each is one undo step.
 */
import type { Draft } from 'immer';
import { getAssetBitmap } from '../assets/assetStore';
import { settle } from '../desk/log';
import { deskScene } from '../desk/scene';
import { getPileUp } from '../desk/session';
import type { Desk, PlacedScrap } from '../desk/types';
import { engineOutlines } from '../desk/ui/actions';
import { allLayers } from '../model/pages';
import { getPaperType } from '../model/papers';
import { styleDefaultOf } from '../model/pieceDefaults';
import { getStyle } from '../model/styles';
import type { HandSheet, ID, Layer, PaperParams, Project, RGB } from '../model/types';
import { useStore } from '../state/store';
import { newId } from '../util/random';
import { MAX_SHEETS, pulpOf, sheetLabel, sheetsOf, toHex, type ScrapColour } from './sheets';

export const NO_SCRAPS = 'No scraps yet. Cut a shape or some letters, and their offcuts become your new paper.';
export const PILE_OFF = 'Scraps are switched off. Turn on View, Let scraps pile up, then cut something.';

/** Paper offcuts and thrown-away pieces (not tape, glue, glitter or sticker backings). */
const isPulp = (s: PlacedScrap): boolean => !s.discs && !s.tape && !s.glue && s.kind !== 'liner' && s.kind !== 'tape-end' && s.area > 0;

/** The mean colour of a photo, for scraps that carry a print. */
async function pictureColour(id: ID): Promise<RGB | null> {
  try {
    const bmp = await getAssetBitmap(id);
    const g = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < d.length; i++) if (i % 4 < 3) sum[i % 4] += d[i] / 64;
    return toHex(sum);
  } catch {
    return null;
  }
}

async function colourOf(s: PlacedScrap): Promise<ScrapColour> {
  const p = s.paper;
  const own = Array.isArray(p.c) ? p.c[s.part % p.c.length] : p.c;
  const pic = p.pic ? await pictureColour(p.pic.a) : null;
  return { c: pic ?? own ?? getPaperType(p.t).baseColor, area: s.area };
}

/**
 * One button: the scraps go in, a sheet lies where they were. Returns the sheet, or a line that says why there is none.
 */
export async function makePaper(): Promise<{ sheet: HandSheet } | { why: string }> {
  if (!getPileUp()) return { why: PILE_OFF };
  const project = useStore.getState().project;
  const scene = deskScene(project, engineOutlines(project));
  const used = scene.scraps.filter(isPulp);
  if (!used.length) return { why: NO_SCRAPS };
  if (sheetsOf(project).length >= MAX_SHEETS) return { why: `There are ${MAX_SHEETS} sheets already: throw one away first.` };
  const colours = await Promise.all(used.map(colourOf));
  const now = useStore.getState().project;
  if (now.id !== project.id) return { why: NO_SCRAPS };

  // beside the card, on the side where most of the scraps lay
  const total = used.reduce((a, s) => a + s.area, 0);
  const mx = used.reduce((a, s) => a + s.x * s.area, 0) / total, my = used.reduce((a, s) => a + s.y * s.area, 0) / total;
  const { w, h } = scene.card;
  const n = sheetsOf(now).length;
  const x = mx < w / 2 ? -scene.clearMm - 54 - n * 4 : w + scene.clearMm + 54 + n * 4;
  const sheet: HandSheet = {
    id: newId('hp_'),
    seed: (Math.floor(Math.random() * 2 ** 31) || 1) >>> 0,
    skill: now.pieceDefaults?.skill ?? styleDefaultOf(now.styleId, 'skill'),
    ...pulpOf(colours),
    x: Math.round(x),
    y: Math.round(Math.min(h - 36, Math.max(36, my)) + n * 6),
  };
  const events = new Set(used.map((s) => s.event));
  useStore.getState().updateProject((d: Draft<Project>) => {
    d.sheets = { v: 1, list: [...sheetsOf(d as Project), sheet] };
    if (d.desk) {
      const left = settle({ ...(d.desk as Desk), events: d.desk.events.filter((e) => !(events.has(e.id) && (e.k === 'cut' || e.k === 'discard'))) as Desk['events'] });
      if (left) d.desk = left as Draft<Desk>;
      else delete d.desk;
    }
  }, { label: 'Make paper from the scraps' });
  return { sheet };
}

type PaperKeys = Partial<PaperParams>;
const dressed = (sheet: HandSheet, l: Pick<Layer, 'kind'>): PaperKeys => ({ type: 'handmade', sheetId: sheet.id, tint: sheet.ground, printMode: l.kind === 'image' ? 'inkjet' : 'none' });

/** What choosing another paper must take along, so no pink is left on white card. */
export const UNDRESS: PaperKeys = { sheetId: undefined, tint: undefined, printMode: undefined };

export function stripSheet(l: Draft<Layer>): void {
  const p = l.look.paper;
  if (!p) return;
  delete p.type;
  delete p.sheetId;
  delete p.tint;
  delete p.printMode;
  if (!Object.keys(p).length) delete l.look.paper;
}

export const paperPieces = (p: Project, ids: readonly ID[]): Layer[] => p.layers.filter((l) => ids.includes(l.id) && (l.kind === 'shape' || l.kind === 'text' || l.kind === 'image'));

export function cutFrom(sheetId: ID, ids: readonly ID[]): void {
  const s = useStore.getState();
  const sheet = sheetsOf(s.project).find((h) => h.id === sheetId);
  if (!sheet || !paperPieces(s.project, ids).length) return;
  s.updateProject((d: Draft<Project>) => {
    for (const l of d.layers) {
      if (ids.includes(l.id) && (l.kind === 'shape' || l.kind === 'text' || l.kind === 'image')) l.look.paper = { ...l.look.paper, ...dressed(sheet, l) };
    }
  }, { label: `Cut from ${sheetLabel(sheet).toLowerCase()} paper` });
}

export function cardFrom(sheetId: ID): void {
  const s = useStore.getState();
  const sheet = sheetsOf(s.project).find((h) => h.id === sheetId);
  if (!sheet) return;
  s.updateProject((d: Draft<Project>) => {
    d.background.paper = { ...d.background.paper, type: 'handmade', sheetId, tint: sheet.ground, printMode: 'none' };
    d.background.color = sheet.ground;
    d.background.edge = 'torn'; // (the closest there is to a soft deckle)
    d.edgeSeen = 1;
  }, { label: `Card of ${sheetLabel(sheet).toLowerCase()} paper` });
}

/** Back to the style's own card, when the card is made of `sheetId` (or of any sheet). */
export function cardOffSheet(d: Draft<Project>, sheetId?: ID): void {
  const bg = d.background;
  if (!bg.paper.sheetId || (sheetId && bg.paper.sheetId !== sheetId)) return;
  const own = getStyle(d.styleId).background;
  delete bg.paper.sheetId;
  bg.paper.type = own.paper?.type ?? 'cardstock';
  bg.paper.tint = own.paper?.tint ?? null;
  bg.paper.printMode = own.paper?.printMode ?? 'auto';
  // (the other pages of a folded card took the sheet's colour from the front)
  for (const c of Object.values(d.opening?.parked ?? {})) if (c.face.color === bg.color) c.face.color = own.color ?? '#f6f3ea';
  bg.color = own.color ?? '#f6f3ea';
  bg.edge = own.edge ?? 'clean';
}

export function throwAway(sheetId: ID): void {
  const s = useStore.getState();
  if (!sheetsOf(s.project).some((h) => h.id === sheetId)) return;
  const used = allLayers(s.project).filter((l) => l.look.paper?.sheetId === sheetId).length + (s.project.background.paper.sheetId === sheetId ? 1 : 0);
  s.updateProject((d: Draft<Project>) => {
    const list = sheetsOf(d as Project).filter((h) => h.id !== sheetId);
    if (list.length) d.sheets = { v: 1, list };
    else delete d.sheets;
    const layers = [...d.layers, ...Object.values(d.opening?.parked ?? {}).flatMap((c) => c.layers)];
    for (const l of layers) if (l.look.paper?.sheetId === sheetId) stripSheet(l);
    cardOffSheet(d, sheetId);
  }, { label: 'Throw the sheet away' });
  s.setUi({ status: used ? 'Sheet thrown away. What was made of it is back on ordinary paper. Undo brings it back' : 'Sheet thrown away. Undo brings it back' });
}
