/**
 * Pure parts of pasting a picture from the SYSTEM clipboard (no store, no DOM needed: tests pass fakes).
 * The window paste event (ui/viewport/shortcuts.ts) and Edit > "Paste photo from clipboard" (menus/actions.ts) both
 * use these, then route the file through the same importPhotos + cutting-mat path as "Import photos…".
 * Remote (http/https) picture links are never fetched: only data: URIs and real image files count.
 */

const PASTE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];

/** The bits of a DataTransfer that are read (a fake is enough in tests). */
export interface DataTransferLike {
  files?: ArrayLike<File> | null;
  items?: ArrayLike<{ kind: string; type: string; getAsFile(): File | null }> | null;
  getData?(type: string): string;
}

function isPasteImage(type: string): boolean {
  return PASTE_TYPES.includes(type.toLowerCase()) || /^image\/[a-z0-9.+-]+$/i.test(type);
}

function dataUriFile(uri: string): File | null {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(uri.trim());
  if (!m) return null;
  try {
    const bin = atob(m[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = m[1].split('/')[1].replace('jpeg', 'jpg').replace(/\+.*/, '');
    return new File([bytes], `Pasted picture.${ext}`, { type: m[1].toLowerCase() });
  } catch {
    return null;
  }
}

/** The first picture on the clipboard: an image file, else a data: URI in copied HTML / text; null when there is none. */
export function pickClipboardImage(dt: DataTransferLike | null | undefined): File | null {
  if (!dt) return null;
  for (const f of Array.from(dt.files ?? [])) if (f && isPasteImage(f.type)) return f;
  for (const it of Array.from(dt.items ?? [])) {
    if (it.kind === 'file' && isPasteImage(it.type)) {
      const f = it.getAsFile();
      if (f) return f;
    }
  }
  let html = '';
  let text = '';
  try {
    html = dt.getData?.('text/html') ?? '';
    text = dt.getData?.('text/plain') ?? '';
  } catch {
    /* unreadable */
  }
  for (const m of html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["'](data:image\/[^"']+)["']/gi)) {
    const f = dataUriFile(m[1]);
    if (f) return f;
  }
  return dataUriFile(text);
}

/** True when the clipboard carries only a link to a web picture (which is not fetched). */
export function isRemoteImageOnly(dt: DataTransferLike | null | undefined): boolean {
  if (!dt || pickClipboardImage(dt)) return false;
  try {
    return /<img\b[^>]*\bsrc\s*=\s*["']https?:/i.test(dt.getData?.('text/html') ?? '');
  } catch {
    return false;
  }
}

/** Focus guard: the paste event is ours only when nobody typed into a field, the event is not taken and no dialog is open. */
export function shouldHandlePaste(o: { defaultPrevented: boolean; typingTarget: boolean; dialogOpen: boolean }): boolean {
  return !o.defaultPrevented && !o.typingTarget && !o.dialogOpen;
}

/** Rule order: a clipboard picture wins; else the internal piece clipboard; else nothing. */
export function pasteDecision(image: File | null, hasInternal: boolean): 'image' | 'internal' | 'none' {
  return image ? 'image' : hasInternal ? 'internal' : 'none';
}

/** Reads a picture with navigator.clipboard.read() (user gesture needed). Never throws. */
export async function readClipboardImage(
  clip: Pick<Clipboard, 'read'> | undefined = typeof navigator !== 'undefined' ? navigator.clipboard : undefined,
): Promise<{ file: File | null; denied: boolean }> {
  if (!clip || typeof clip.read !== 'function') return { file: null, denied: true };
  try {
    const items = await clip.read();
    for (const item of items) {
      const type = item.types.find((t) => isPasteImage(t));
      if (type) {
        const blob = await item.getType(type);
        return { file: new File([blob], `Pasted picture.${type.split('/')[1].replace('jpeg', 'jpg')}`, { type }), denied: false };
      }
    }
    return { file: null, denied: false };
  } catch {
    return { file: null, denied: true };
  }
}
