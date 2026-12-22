/** Makes the copy of the open card that is given to somebody (project/giveCopy.ts says what it holds). Browser only. */
import type { Project } from '../model/types';
import { getAssetBlob, getMaskData } from '../assets/assetStore';
import { cleanedOrSame } from '../assets/cleanImage';
import { useStore } from '../state/store';
import { giveDoc, giveSummary, packGiveCopy, type GivePacked, type GiveSummary } from './giveCopy';
import { trimForGive } from './giveTrim';
import { makeThumbnail } from './io';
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
}

/** Undo and redo steps of the open card (they stay behind). */
export const liveSteps = (): number => useStore.getState().past.length + useStore.getState().future.length;

export async function buildGiveCopy(project: Project, opts: { thumbnail?: boolean } = {}): Promise<GiveFile> {
  const summary = giveSummary(project, liveSteps());
  const { doc, assetIds } = giveDoc(project);
  const trimmed = await trimForGive(doc, getAssetBlob, getMaskData);
  const packed: GivePacked[] = [];
  let missing = 0;
  for (const id of assetIds) {
    const blob = trimmed.blobs.get(id) ?? getAssetBlob(id);
    if (!blob) {
      missing++;
      continue;
    }
    const mime = doc.assets[id].mime || blob.type || 'application/octet-stream';
    packed.push({ id, mime, bytes: cleanedOrSame(new Uint8Array(await blob.arrayBuffer()), mime) });
  }
  // the preview is a picture of the card as it is: made from the card itself, like every saved card's
  const thumb = opts.thumbnail === false ? null : await makeThumbnail(project);
  const name = sanitizeProjectName(project.name) || DEFAULT_PROJECT_NAME;
  return { bytes: packGiveCopy(doc, packed, thumb), fileName: `${name} (copy to give)${PROJECT_EXT}`, summary, trimmed: trimmed.count, missing };
}
