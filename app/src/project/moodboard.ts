/**
 * Project mood board: reference pictures saved with the project (project.referenceAssetIds,
 * assets of kind 'reference'). Pictures come from the research library or the user's own files.
 */
import type { AssetMeta, ID } from '../model/types';
import { useStore } from '../state/store';
import { putAsset } from '../assets/assetStore';
import { preparePhoto, isImageFile, photoName } from './photos';
import { toast } from '../ui/project/overlays';

/** Long side of reference pictures kept in the project (they are for looking at, not printing). */
const REF_MAX_SIDE = 2400;

export interface RefSource {
  /** Library category slug, when it came from the research library. */
  category?: string;
  file?: string;
  url?: string;
  pageUrl?: string;
  author?: string;
  license?: string;
  description?: string;
}

/** AssetMeta of a mood-board picture. `source` is an extra (optional) JSON field kept in project.json. */
export type RefAssetMeta = AssetMeta & { source?: RefSource };

export function moodBoardMetas(): RefAssetMeta[] {
  const p = useStore.getState().project;
  return p.referenceAssetIds.map((id) => p.assets[id] as RefAssetMeta).filter(Boolean);
}

function addMetas(metas: RefAssetMeta[], label: string): void {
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

/** Whether a library picture (category/file) is already on the mood board. */
export function findOnMoodBoard(category: string, file: string): ID | null {
  for (const m of moodBoardMetas()) if (m.source?.category === category && m.source?.file === file) return m.id;
  return null;
}

/** Downloads a library picture and pins it to the mood board. `urls` are tried in order. */
export async function addLibraryImageToMoodBoard(urls: string[], title: string, source: RefSource): Promise<RefAssetMeta | null> {
  if (source.category && source.file) {
    const existing = findOnMoodBoard(source.category, source.file);
    if (existing) return useStore.getState().project.assets[existing] as RefAssetMeta;
  }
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
  const meta = (await putAsset(prepared, 'reference', title || source.file || 'Reference')) as RefAssetMeta;
  const full: RefAssetMeta = { ...meta, source: { ...source, url: source.url ?? urls[0] } };
  addMetas([full], 'Pin reference');
  useStore.getState().setUi({ status: `Pinned “${full.name}” to the mood board` });
  return full;
}

/** Adds the user's own pictures to the mood board. */
export async function addFilesToMoodBoard(files: File[]): Promise<RefAssetMeta[]> {
  const out: RefAssetMeta[] = [];
  for (const f of files.filter(isImageFile)) {
    try {
      const b = await preparePhoto(f, REF_MAX_SIDE);
      out.push((await putAsset(b, 'reference', photoName(f.name, 'Reference'))) as RefAssetMeta);
    } catch (e) {
      toast(`${f.name}: ${(e as Error).message}`, 'error');
    }
  }
  if (out.length) addMetas(out, out.length > 1 ? `Pin ${out.length} references` : 'Pin reference');
  return out;
}

/** Unpins a picture. Its bytes stay in memory so undo works; it is no longer saved with the project. */
export function removeFromMoodBoard(id: ID): void {
  useStore.getState().updateProject(
    (d) => {
      d.referenceAssetIds = d.referenceAssetIds.filter((x) => x !== id);
      const usedByLayer = d.layers.some(
        (l) => (l.kind === 'image' && (l.sourceAssetId === id || l.maskAssetId === id)) || (l.kind === 'shape' && l.fill.kind === 'image' && l.fill.assetId === id),
      );
      if (!usedByLayer && d.background.imageAssetId !== id && d.assets[id]?.kind === 'reference') delete d.assets[id];
    },
    { label: 'Unpin reference' },
  );
}
