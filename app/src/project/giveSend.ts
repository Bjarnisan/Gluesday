/** Makes the copy of the open card that is given to somebody (project/giveCopy.ts says what it holds). Browser only. */
import type { Project } from '../model/types';
import { getAssetBlob, getMaskData } from '../assets/assetStore';
import { cleanImageBytes, drawnAgainExact } from '../assets/cleanImage';
import { useStore } from '../state/store';
import { giveDoc, giveSummary, packGiveCopy, safeSound, type GiveOptions, type GivePacked, type GiveSummary } from './giveCopy';
import { trimForGive } from './giveTrim';
import { makeThumbnail } from './io';
import * as cardFile from './zip';
import { PROJECT_EXT, sanitizeProjectName } from './zip';
import { DEFAULT_PROJECT_NAME } from '../model/factory';

export interface GiveFile {
  bytes: Uint8Array;
  fileName: string;
  summary: GiveSummary;
  /** Cut-out photos of which only the part that shows went along. */
  trimmed: number;
  /** Pictures the card names but that are not there. */
  missing: number;
  /** Pictures that were stored anew, without loss, because their file could not be read part by part. */
  redrawn: number;
  /** Pictures and sounds that could not be made free of notes and so did not go along. */
  leftOut: number;
}

/** Undo and redo steps of the open card (they stay behind). */
export const liveSteps = (): number => useStore.getState().past.length + useStore.getState().future.length;

/**
 * A picture for the copy: without its notes. A file that cannot be followed part by part is drawn again and stored
 * without loss. null: neither worked, so it does not go along. The card's own picture is never changed.
 */
export async function safePicture(bytes: Uint8Array, mime: string): Promise<{ bytes: Uint8Array; mime: string; redrawn: boolean } | null> {
  const done = cleanImageBytes(bytes);
  if (done) return { bytes: done.bytes, mime: done.format, redrawn: false };
  const again = await drawnAgainExact(bytes, mime);
  return again ? { bytes: again, mime: 'image/png', redrawn: true } : null;
}

interface TooBig {
  why: string;
  advice: string;
}

/** The card file reader's own check that a finished file opens again (project/zip.ts), where the reader has one. */
const tooBigToOpen = (bytes: Uint8Array, doc: Project): TooBig | null =>
  ((cardFile as unknown as Record<string, unknown>)['tooBigToOpen'] as ((b: Uint8Array, p: Project) => TooBig | null) | undefined)?.(bytes, doc) ?? null;

export async function buildGiveCopy(project: Project, opts: GiveOptions & { thumbnail?: boolean } = {}): Promise<GiveFile> {
  const summary = giveSummary(project, liveSteps(), opts);
  const { doc, assetIds, sound } = giveDoc(project, opts);
  const trimmed = await trimForGive(doc, getAssetBlob, getMaskData);
  const packed: GivePacked[] = [];
  let missing = 0;
  let redrawn = 0;
  let leftOut = 0;
  for (const id of assetIds) {
    const blob = trimmed.blobs.get(id) ?? getAssetBlob(id);
    if (!blob) {
      missing++;
      continue;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = doc.assets[id];
    if (meta.kind === 'audio') {
      const plain = safeSound(bytes, sound?.assetId === id ? sound.keep : undefined);
      if (plain) packed.push({ id, mime: (meta.mime = 'audio/wav'), bytes: plain });
      else leftOut++;
      continue;
    }
    const safe = await safePicture(bytes, meta.mime || blob.type);
    if (!safe) {
      leftOut++;
      continue;
    }
    if (safe.redrawn) redrawn++;
    packed.push({ id, mime: (meta.mime = safe.mime), bytes: safe.bytes });
  }
  // the preview is a picture of the card as the copy has it
  const u = summary.unseen;
  const differs = (u.torn && !opts.torn) || leftOut > 0;
  const thumb = opts.thumbnail === false ? null : await makeThumbnail(differs ? doc : project);
  const name = sanitizeProjectName(project.name) || DEFAULT_PROJECT_NAME;
  const file = packGiveCopy(doc, packed, thumb);
  const big = tooBigToOpen(file, doc);
  if (big) throw new Error(`This copy would be too big to open, so it was not made. ${big.why} ${big.advice}`);
  return { bytes: file, fileName: `${name} (copy to give)${PROJECT_EXT}`, summary, trimmed: trimmed.count, missing, redrawn, leftOut };
}
