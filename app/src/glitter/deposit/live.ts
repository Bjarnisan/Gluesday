/**
 * Glitter that is being blown right now (GLU-157): while a blow is shown, a glitter layer is drawn from a working copy of
 * its deposit that the show changes frame by frame, not from the stored one. The stored deposit and the card are not
 * touched by this: when the show ends (or is cut short) the entry is taken away and the layer draws what is stored.
 *
 * The working copy is in card space (a deposit that follows its glue was put where it is drawn before the blow), so the
 * glitter pass draws it without the layer's follow map.
 */
import { bumpGlitterEpoch, depositCache } from './cache';
import type { Deposit } from './format';
import { flakePlaces, glintsUnsure, type MmBox } from './places';

export interface LiveDeposit {
  deposit: Deposit;
  /** Counts up whenever the deposit's bytes changed (the glitter pass uploads the lattices again). */
  version: number;
}

const live = new Map<string, LiveDeposit>();
/** (never the same number twice, so a texture kept from an earlier blow of the layer is never taken for the new one) */
let serial = 0;

export function liveDepositOf(layerId: string): LiveDeposit | undefined {
  return live.size ? live.get(layerId) : undefined;
}

/** Shows `deposit` for the layer from now on (null: back to the stored one). Asks for a new frame. */
export function setLiveDeposit(layerId: string, deposit: Deposit | null): void {
  if (deposit) live.set(layerId, { deposit, version: ++serial });
  else if (!live.delete(layerId)) return;
  bumpGlitterEpoch();
}

/** The working copies of these layers changed: draw them again. */
export function liveDepositsChanged(layerIds: readonly string[]): void {
  let any = false;
  for (const id of layerIds) {
    const e = live.get(id);
    if (e) {
      e.version = ++serial;
      any = true;
    }
  }
  if (any) bumpGlitterEpoch();
}

export function hasLiveDeposits(): boolean {
  return live.size > 0;
}

/** Is it down to the last bit how the flakes of a layer glint in this picture (places.ts glintsUnsure)? */
export function unsureOf(l: { depositId?: string | null; follow?: { m: readonly number[] } }, pxPerMm: number, pic: { k: number; x: number; y: number }): boolean {
  const dep = l.depositId ? depositCache.get(l.depositId) : undefined;
  return !!dep && glintsUnsure(dep, l.follow?.m, pxPerMm, pic);
}

/** Where the flakes of a layer lie, card mm, before the move of its glue (glitter/follow.ts); null: not known (still being read, or in the air). */
export function placesOf(l: { id: string; depositId?: string | null }): MmBox[] | null {
  if (!l.depositId) return [];
  const dep = liveDepositOf(l.id) ? undefined : depositCache.get(l.depositId);
  return dep ? flakePlaces(dep) : null;
}
