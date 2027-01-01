/**
 * Picture sources for the cutting mat / assets panel: import (via project/io importPhotos, with a
 * local fallback), paste, library listing and cached thumbnails. OWNER: AI frontend agent.
 */
import { allLayers } from '../../model/pages';
import { useEffect, useState } from 'react';
import { getAssetBlob, getAssetMeta, onAssetsChanged, putAsset } from '../../assets/assetStore';
import type { AssetMeta, Project } from '../../model/types';
import { importPhotos } from '../../project/io';
import { useStore } from '../../state/store';
import { shrunkFile } from './mat/shrink';

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|tiff?)$/i;

export function isImageFile(f: File): boolean {
  return f.type.startsWith('image/') || IMAGE_EXT.test(f.name);
}

/** Imports picture files as 'source' assets and registers them in the project. Errors per file are collected. */
export async function importImages(files: File[]): Promise<{ metas: AssetMeta[]; errors: string[] }> {
  const images = files.filter(isImageFile);
  const errors: string[] = files.filter((f) => !isImageFile(f)).map((f) => `${f.name || 'That file'} is not a picture.`);
  if (!images.length) return { metas: [], errors };
  let metas: AssetMeta[] = [];
  try {
    metas = (await importPhotos(images)) ?? [];
  } catch (e) {
    console.warn('importPhotos failed, using local import', e);
  }
  if (!metas.length) {
    for (const f of images) {
      try {
        const name = f.name && f.name !== 'image.png' ? f.name : `Pasted picture ${new Date().toLocaleTimeString()}.png`;
        metas.push(await putAsset(f, 'source', name));
      } catch {
        errors.push(`Couldn't read ${f.name || 'the picture'} (unsupported format?).`);
      }
    }
  }
  const st = useStore.getState();
  const missing = metas.filter((m) => !st.project.assets[m.id]);
  if (missing.length) {
    st.updateProject(
      (d) => {
        for (const m of missing) d.assets[m.id] = m;
      },
      { label: missing.length > 1 ? `Import ${missing.length} photos` : `Import ${missing[0].name}` },
    );
  }
  return { metas, errors };
}

/** Picture files from a paste or drop event. */
export function filesFromDataTransfer(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  const out: File[] = [];
  if (dt.files?.length) for (const f of Array.from(dt.files)) out.push(f);
  else
    for (const it of Array.from(dt.items ?? [])) {
      if (it.kind === 'file') {
        const f = it.getAsFile();
        if (f) out.push(f);
      }
    }
  return out.filter(isImageFile);
}

/**
 * Pictures from a paste: image files, or images embedded as data: URLs in copied HTML / text
 * (e.g. "Copy" in some apps). Web addresses are not downloaded (the app stays offline); `note`
 * then explains what to do instead.
 */
export function picturesFromClipboard(dt: DataTransfer | null): { files: File[]; note: string | null } {
  const files = filesFromDataTransfer(dt);
  if (files.length || !dt) return { files, note: null };
  const html = dt.getData('text/html') || '';
  const text = (dt.getData('text/plain') || '').trim();
  const dataUrls = [...html.matchAll(/src\s*=\s*["'](data:image\/[a-z+.-]+;base64,[^"']+)["']/gi)].map((m) => m[1]);
  if (/^data:image\/[a-z+.-]+;base64,/i.test(text)) dataUrls.push(text);
  for (const [i, u] of dataUrls.entries()) {
    try {
      const blob = dataUrlToBlob(u);
      files.push(new File([blob], `Pasted picture ${new Date().toLocaleTimeString().replace(/:/g, '.')}${i ? ` ${i + 1}` : ''}.${blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'}`, { type: blob.type }));
    } catch {
      /* not decodable */
    }
  }
  if (files.length) return { files, note: null };
  const hasWebImage = /<img\b[^>]*\bsrc\s*=\s*["']https?:/i.test(html) || /^https?:\/\/\S+\.(png|jpe?g|webp|gif|avif)(\?\S*)?$/i.test(text);
  return { files, note: hasWebImage ? 'That was a link to a picture, not the picture itself. Right-click the picture → “Copy image”, then paste again — or save it and drop the file here.' : null };
}

function dataUrlToBlob(u: string): Blob {
  const comma = u.indexOf(',');
  const mime = /^data:([^;,]+)/.exec(u)?.[1] ?? 'image/png';
  const bin = atob(u.slice(comma + 1).replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Opens the OS file picker for pictures. */
export function pickImageFiles(multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.multiple = multiple;
    inp.style.display = 'none';
    inp.onchange = () => {
      resolve(Array.from(inp.files ?? []));
      inp.remove();
    };
    // resolve with nothing if the picker is dismissed
    window.addEventListener('focus', () => setTimeout(() => !inp.files?.length && resolve([]), 800), { once: true });
    document.body.appendChild(inp);
    inp.click();
  });
}

/** The pictures of the project (newest first): imported, made with AI, kept from the reference library (or pinned in an earlier version). */
export function pictureAssets(project: Project): AssetMeta[] {
  return Object.values(project.assets)
    .filter((a) => a.kind === 'source' || a.kind === 'generated' || a.kind === 'reference')
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Layers that use an asset (as their source). */
export function layersUsing(project: Project, assetId: string): string[] {
  return allLayers(project).filter((l) => (l.kind === 'image' && l.sourceAssetId === assetId) || (l.kind === 'shape' && l.fill.kind === 'image' && l.fill.assetId === assetId)).map((l) => l.id);
}

// ---------------------------------------------------------------------------
// Thumbnails
// ---------------------------------------------------------------------------

const thumbs = new Map<string, Promise<string>>();

export function thumbUrl(id: string, maxDim = 240): Promise<string> | null {
  const key = `${id}@${maxDim}`;
  const hit = thumbs.get(key);
  if (hit) return hit;
  const blob = getAssetBlob(id);
  if (!blob) return null;
  const p = (async () => {
    const meta = getAssetMeta(id);
    const made = await shrunkFile(id, blob, meta?.width ?? 0, meta?.height ?? 0, maxDim).catch(() => null);
    if (made) return URL.createObjectURL(made);
    const bmp0 = await createImageBitmap(blob);
    const w0 = meta?.width || bmp0.width, h0 = meta?.height || bmp0.height;
    const s = Math.min(1, maxDim / Math.max(w0, h0));
    const w = Math.max(1, Math.round(bmp0.width * s)), h = Math.max(1, Math.round(bmp0.height * s));
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp0, 0, 0, w, h);
    bmp0.close();
    const out = await c.convertToBlob({ type: 'image/webp', quality: 0.86 });
    return URL.createObjectURL(out);
  })();
  thumbs.set(key, p);
  p.catch(() => thumbs.delete(key));
  return p;
}

/** Thumbnail URL for an asset (null while loading / if its bytes aren't loaded yet). */
export function useThumb(id: string | null | undefined, maxDim = 240): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => onAssetsChanged(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    let live = true;
    const p = id ? thumbUrl(id, maxDim) : null;
    if (p) p.then((u) => live && setUrl(u), () => live && setUrl(null));
    else setUrl(null);
    return () => {
      live = false;
    };
  }, [id, maxDim, tick]);
  return url;
}
