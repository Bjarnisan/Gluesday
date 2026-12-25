/**
 * Sending a card through the post, changing how rough the trip was, and taking it out again: one undo step each. The marks are
 * a locked layer of kind 'post', the creases one sheet among those of the card (Project.crease).
 */
import { putAsset } from '../assets/assetStore';
import { createCraftLayer } from '../craftbox/model';
import { CREASE_MIME, CREASE_VERSION, MAX_SHEETS } from '../crumple/record';
import { encodeSheet } from '../crumple/format';
import { startBake } from '../crumple/maps';
import { getPaperType } from '../model/papers';
import type { AssetMeta, CraftLayer, Project } from '../model/types';
import { useStore } from '../state/store';
import { hashSeed } from '../util/random';
import { dropLayers } from './drop';
import { tripSheet } from './sheet';
import { planTrip } from './trip';

export const DEFAULT_TRIP = 0.4;

/** A folded card travels shut: its inside never meets a stamp or a sorting belt. */
export const isInside = (p: Pick<Project, 'opening'>): boolean => !!p.opening?.open.startsWith('inside');
export const INSIDE_STAYS_CLEAN = 'The inside of a folded card never meets the post. Turn to the front or the back.';

export const postLayer = (p: Pick<Project, 'layers'>): CraftLayer | undefined => p.layers.find((l): l is CraftLayer => l.kind === 'craft' && l.craft === 'post');

/** Takes the marks and their sheet off a draft. */
function unpost(d: Project): void {
  dropLayers(d, d.layers.filter((l) => l.kind === 'craft' && l.craft === 'post').map((l) => l.id));
}

/** The card and the sheet as the trip leaves them. Pure but for the given asset. */
export function applyPost(d: Project, meta: AssetMeta, seed: number, trip: number): void {
  const name = 'Through the post';
  unpost(d);
  d.assets[meta.id] = meta;
  const at = d.crease?.at ?? Object.fromEntries(d.layers.map((l) => [l.id, { ...l.transform }]));
  const sheets = [...(d.crease?.sheets ?? []), meta.id].slice(-MAX_SHEETS);
  d.crease = { ...(d.crease ?? { v: CREASE_VERSION, relief: 1 }), sheets, at };
  const layer = createCraftLayer('post', d.canvas.widthPx / 2, d.canvas.heightPx / 2, { seed, name });
  d.layers.push({ ...layer, locked: true, trip, sheet: meta.id });
}

let turn = 0;

/** Sends the card through the post, or sends it again with another roughness (the same trip, only rougher or gentler). */
export async function sendThroughPost(trip: number): Promise<void> {
  const p = useStore.getState().project;
  const mine = ++turn;
  if (isInside(p)) return void useStore.getState().setUi({ status: INSIDE_STAYS_CLEAN });
  const old = postLayer(p), seed = old?.seed ?? hashSeed(p.id, 'post');
  const { widthPx, heightPx, dpi } = p.canvas, paper = getPaperType(p.background.paper.type);
  const sheet = tripSheet(planTrip(seed, trip, (widthPx * 25.4) / dpi, (heightPx * 25.4) / dpi), paper.dyedThrough ? 0 : 1);
  const blob = new Blob([encodeSheet(sheet) as Uint8Array<ArrayBuffer>], { type: CREASE_MIME });
  const meta = await putAsset(blob, 'crease', 'creases');
  await startBake(meta.id, blob);
  // (a later press of the slider has overtaken this one, or another card was opened meanwhile)
  if (mine !== turn || useStore.getState().project.id !== p.id) return;
  // (the slider may report the same place twice: one undo step for one change)
  if (postLayer(useStore.getState().project)?.trip === trip) return;
  useStore.getState().updateProject((d) => applyPost(d as Project, meta, seed, trip), { label: old ? 'How rough the trip was' : 'Send it through the post' });
  useStore.getState().setUi({ status: 'It has been through the post. Undo takes it back.' });
}

export function takeOutOfPost(): void {
  turn++;
  useStore.getState().updateProject((d) => unpost(d as Project), { label: 'Take it out of the post' });
}
