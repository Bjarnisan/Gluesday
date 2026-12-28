/**
 * The crumpled card as a document: from what the simulation and the glue decided (loosen.ts) to the edit of the project. Pure; works
 * on a plain project and on an immer draft.
 */
import { CREASE_LIT } from '../model/newMarks';
import { allLayers, PAGE_IDS, pageContent, type PageId } from '../model/pages';
import { resolveLook } from '../model/look';
import type { AssetMeta, ID, Layer, Project } from '../model/types';
import type { FallenLetters } from '../state/letGo';
import { letterOf } from '../state/letGo';
import type { Fate } from './loosen';
import { CREASE_MIME, CREASE_VERSION, MAX_SHEETS, type CardCrease, type LetterPose } from './record';
import { keyParts } from './survey';

export const creaseMeta = (id: ID, createdAt: number): AssetMeta => ({ id, kind: 'crease', name: 'creases', mime: CREASE_MIME, width: 0, height: 0, createdAt });

export interface Outcome {
  /** Whole layers and letters that lie beside the card now. */
  fell: number;
  /** Pieces that hang by a little glue. */
  hangs: number;
  letters: FallenLetters;
}

interface Move { px: number; py: number; turn: number; dx: number; dy: number }

/** What becomes of each piece in the end: a piece that goes along with another gets that one's move, or falls with it. */
function settled(fates: ReadonlyMap<string, Fate>): Map<string, { falls: boolean; move?: Move; lost: number }> {
  const out = new Map<string, { falls: boolean; move?: Move; lost: number }>();
  for (const [key, f] of fates) {
    const lead = f.is === 'goes along' ? out.get(f.with) : undefined;
    out.set(key, f.is === 'goes along' ? { falls: !!lead?.falls, move: lead?.move, lost: f.lost } : { falls: f.is === 'falls', move: f.is === 'hangs' ? f : undefined, lost: f.lost });
  }
  return out;
}

export function outcomeOf(fates: ReadonlyMap<string, Fate>): Outcome {
  const o = { fell: 0, hangs: 0, letters: {} as Record<ID, string[]> };
  for (const [key, s] of settled(fates)) {
    const { layer, letter } = keyParts(key);
    if (s.falls) {
      o.fell++;
      if (letter !== undefined) (o.letters[layer] ??= []).push(letter);
    } else if (s.move) o.hangs++;
  }
  return o;
}

/** Edges that lost this much of their glue stand up a little. */
const LIFTS_FROM = 0.12;

export function applyCrumple(d: Project, sheet: AssetMeta, fates: ReadonlyMap<string, Fate>): void {
  const perMm = d.canvas.dpi / 25.4;
  const was = d.crease;
  const page = d.opening?.open;
  const c: CardCrease = {
    v: CREASE_VERSION,
    lit: CREASE_LIT,
    // (creases made from the other side of the paper would lie mirrored among the new ones: they are lost in them)
    sheets: [...(was && was.page === page && !was.view ? was.sheets : []), sheet.id].slice(-MAX_SHEETS),
    relief: 1,
    at: {},
  };
  if (page) c.page = page;
  for (const l of allLayers(d)) c.at[l.id] = { ...l.transform };
  const fell: NonNullable<CardCrease['fell']> = [...(was?.fell ?? [])];
  const letters: NonNullable<CardCrease['letters']> = { ...(was?.letters ?? {}) };
  const all = settled(fates);
  const gone = new Set<ID>();
  const byLayer = new Map<ID, { letter?: string; falls: boolean; move?: Move; lost: number }[]>();
  for (const [key, s] of all) {
    const { layer, letter } = keyParts(key);
    byLayer.set(layer, [...(byLayer.get(layer) ?? []), { letter, ...s }]);
  }
  d.layers.forEach((l, index) => {
    const mine = byLayer.get(l.id);
    if (!mine) return;
    if (mine.every((m) => m.falls)) {
      gone.add(l.id);
      fell.push({ layer: plain(l), index, ...(page ? { page } : {}) });
      return;
    }
    const lost = mine.reduce((n, m) => n + m.lost, 0) / mine.length;
    if (lost > LIFTS_FROM && resolveLook(d, l).glue.type !== 'none') {
      const lift = Math.min(1, Math.round((resolveLook(d, l).glue.lift + 0.7 * lost) * 100) / 100);
      l.look = { ...l.look, glue: { ...l.look.glue, lift } };
    }
    if (mine[0].letter === undefined) {
      const m = mine[0].move;
      if (m) l.transform = moved(l, m, perMm);
      return;
    }
    const at: Record<string, LetterPose> = {};
    for (const m of mine) {
      if (m.falls) at[m.letter!] = { turn: 0, dx: 0, dy: 0, gone: true };
      else if (m.move) at[m.letter!] = { turn: m.move.turn, dx: m.move.dx * perMm, dy: m.move.dy * perMm };
    }
    if (Object.keys(at).length && l.kind === 'text') {
      const old = letters[l.id];
      letters[l.id] = { text: l.text, at: { ...(old?.text === l.text ? old.at : {}), ...at } };
    }
  });
  if (gone.size) d.layers = d.layers.filter((l) => !gone.has(l.id));
  if (Object.keys(letters).length) c.letters = letters;
  if (fell.length) c.fell = fell;
  d.assets[sheet.id] = sheet;
  if (was) for (const id of was.sheets) if (!c.sheets.includes(id)) delete d.assets[id];
  d.crease = c;
}

const plain = (l: Layer): Layer => JSON.parse(JSON.stringify(l)) as Layer;

function moved(l: Layer, m: Move, perMm: number): Layer['transform'] {
  const t = l.transform;
  const px = m.px * perMm, py = m.py * perMm;
  const c = Math.cos(m.turn), s = Math.sin(m.turn);
  const x = t.x - px, y = t.y - py;
  return { ...t, x: px + x * c - y * s + m.dx * perMm, y: py + x * s + y * c + m.dy * perMm, rotation: t.rotation + m.turn };
}

/** Is there anything that came off and can be glued on again? */
export const hasLoose = (p: Pick<Project, 'crease'>): boolean => !!p.crease && (!!p.crease.fell?.length || !!p.crease.letters);

/** Everything that came off, and every letter that hangs, back where it was, glued again. Returns the pages the pieces went back on. */
export function putBack(d: Project, now: number): PageId[] {
  const c = d.crease;
  if (!c) return [];
  const here = new Set(allLayers(d).map((l) => l.id));
  const o = d.opening, pages = new Set<PageId>();
  for (const f of [...(c.fell ?? [])].sort((a, b) => a.index - b.index)) {
    if (here.has(f.layer.id)) continue;
    // (on its own page, also when another one is open; without one, the page that was crumpled; a card folded after it was crumpled had it as its front)
    const page = f.page ?? c.page ?? 'front';
    const onto = o && o.open !== page ? (o.parked[page] ??= pageContent(d, page)) : d;
    if (o) pages.add(page);
    onto.layers.splice(Math.min(f.index, onto.layers.length), 0, { ...f.layer, gluedAt: now });
  }
  if (d.desk && c.letters) {
    const of = new Set(Object.entries(c.letters).flatMap(([id, l]) => Object.keys(l.at).map((k) => letterOf(id, k))));
    const events = d.desk.events.filter((e) => !('of' in e && of.has(e.of)));
    if (events.length !== d.desk.events.length) d.desk.events = events;
  }
  delete c.fell;
  delete c.letters;
  return PAGE_IDS.filter((p) => pages.has(p));
}
