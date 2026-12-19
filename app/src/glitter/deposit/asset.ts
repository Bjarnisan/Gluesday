/**
 * The deposit as an asset (docs/GLITTER.md 1.4): the content-hash id and the synchronous registration.
 *
 * The id is two FNV-1a 32 passes over the GLS1 bytes (the second seeded with the first and the length), written as
 * 'gd' + 16 hex digits. It is computed synchronously, because WebCrypto is async and the commit of a pour must be ONE
 * `updateProject`. Equal deposits give equal ids (one shared asset), so a history snapshot only points at an id.
 */
import { registerAsset } from '../../assets/assetStore';
import type { AssetMeta } from '../../model/types';
import { depositMeta, DEPOSIT_ID_RE, GLITTER_MIME } from '../model';
import { depositCache, startDecode } from './cache';
import { decodeDeposit, encodeDeposit, type Deposit } from './format';
import { depositIdOf } from './hash';

export { depositIdOf };

export interface EncodedDeposit {
  id: string;
  bytes: Uint8Array;
  meta: AssetMeta;
}

/** Encodes a deposit and names it. Does not register anything. */
export function encodeDepositAsset(d: Deposit, createdAt: number = Date.now()): EncodedDeposit {
  const bytes = encodeDeposit(d);
  const id = depositIdOf(bytes);
  return { id, bytes, meta: depositMeta(id, createdAt) };
}

/**
 * Registers the bytes in the asset store (synchronously) and puts the decoded deposit in the cache, so the first frame
 * that draws it needs no decode. The caller adds `meta` to `project.assets` in the same `updateProject` as the layer.
 * An id that is already registered keeps its blob (the same bytes by construction).
 */
export function registerDeposit(enc: EncodedDeposit, decoded: Deposit): void {
  depositCache.put(enc.id, decoded);
  registerAsset(enc.meta, new Blob([enc.bytes.slice().buffer as ArrayBuffer], { type: GLITTER_MIME }));
}

/** True for a well-formed deposit id. */
export const isDepositId = (id: unknown): id is string => typeof id === 'string' && DEPOSIT_ID_RE.test(id);

/** The decoded deposit of an id: from the cache, else decoded from the asset blob; null when missing or bad. */
export async function loadDeposit(id: string, getBlob: (id: string) => Blob | undefined): Promise<Deposit | null> {
  const hit = depositCache.get(id);
  if (hit) return hit;
  const blob = getBlob(id);
  if (!blob) return null;
  return startDecode(id, blob);
}

/** Decode helper for tests and scripts that hold the bytes. */
export function decodeDepositBytes(bytes: Uint8Array): Deposit {
  return decodeDeposit(bytes);
}
