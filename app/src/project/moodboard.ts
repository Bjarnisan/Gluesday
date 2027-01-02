/**
 * Pictures of the reference library kept with the card (project.referenceAssetIds, assets of kind 'reference'). They lie with the
 * other pictures in the Assets tab. Cards of versions before 1.1 can also hold own pictures here: there was a mood board then.
 */
import { allLayers } from '../model/pages';
import type { AssetMeta, AssetSource, ID } from '../model/types';
import { sameCard, useStore } from '../state/store';
import { putAsset } from '../assets/assetStore';
import { preparePhoto } from './photos';
import { toast } from '../ui/project/overlays';

/** Long side of reference pictures kept in the project (they are for looking at, not printing). */
const REF_MAX_SIDE = 2400;

/** @deprecated AssetMeta.source (model/types.ts AssetSource) now carries this; kept as an alias for old imports. */
export type RefSource = AssetSource;
/** @deprecated mood-board pictures are plain AssetMeta now (with the optional `source`); alias for old imports. */
export type RefAssetMeta = AssetMeta;

export function moodBoardMetas(): AssetMeta[] {
  const p = useStore.getState().project;
  return p.referenceAssetIds.map((id) => p.assets[id]).filter(Boolean);
}

/** The pictures belong to the card they were meant for, and that card is gone. */
function cardChanged(): void {
  toast('The picture was not kept: another card was opened before they were ready.', 'warn', 9000);
}

function addMetas(metas: AssetMeta[], label: string): void {
  useStore.getState().updateProject(
    (d) => {
      for (const m of metas) {
        d.assets[m.id] = m;
        if (!d.referenceAssetIds.includes(m.id)) d.referenceAssetIds.push(m.id);
      }
    },
    { label },
  );
}

/** Whether a library picture (category/file) is already kept with the card. */
export function findOnMoodBoard(category: string, file: string): ID | null {
  for (const m of moodBoardMetas()) if (m.source?.category === category && m.source?.file === file) return m.id;
  return null;
}

/** Downloads a library picture and keeps it with the card. `urls` are tried in order. */
export async function addLibraryImageToMoodBoard(urls: string[], title: string, source: AssetSource): Promise<AssetMeta | null> {
  if (source.category && source.file) {
    const existing = findOnMoodBoard(source.category, source.file);
    if (existing) return useStore.getState().project.assets[existing];
  }
  const still = sameCard();
  let blob: Blob | null = null;
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      const b = await r.blob();
      if (b.size && (b.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(u))) {
        blob = b;
        break;
      }
    } catch {
      /* try next */
    }
  }
  if (!blob) {
    toast('Could not download that picture from the reference library.', 'error');
    return null;
  }
  const prepared = await preparePhoto(Object.assign(blob, { name: source.file }), REF_MAX_SIDE);
  const meta = await putAsset(prepared, 'reference', title || source.file || 'Reference');
  if (!still()) {
    cardChanged();
    return null;
  }
  const full: AssetMeta = { ...meta, source: { ...source, url: source.url ?? urls[0] } };
  addMetas([full], 'Keep reference picture');
  useStore.getState().setUi({ status: `“${full.name}” is now with your pictures, in the Assets tab` });
  return full;
}

/** Takes a kept picture out again. Its bytes stay in memory so undo works; it is no longer saved with the project. */
export function removeFromMoodBoard(id: ID): void {
  useStore.getState().updateProject(
    (d) => {
      d.referenceAssetIds = d.referenceAssetIds.filter((x) => x !== id);
      const usedByLayer = allLayers(d).some(
        (l) => (l.kind === 'image' && (l.sourceAssetId === id || l.maskAssetId === id)) || (l.kind === 'shape' && l.fill.kind === 'image' && l.fill.assetId === id),
      );
      const onFace = d.background.imageAssetId === id || Object.values(d.opening?.parked ?? {}).some((page) => page.face.imageAssetId === id);
      if (!usedByLayer && !onFace && d.assets[id]?.kind === 'reference') delete d.assets[id];
    },
    { label: 'Remove reference picture' },
  );
}
