/**
 * Research reference library client: GET /api/references (see docs/ARCHITECTURE.md), normalised
 * and cached. Image files are served by the backend at /references/<category>/<file>.
 *
 * Real versus rendered: each picture carries how it was captured (manifest "capture", passed through
 * by backend/references.py): real photos and scans may be used to calibrate realism, composites,
 * renders, illustrations, AI images and screenshots are not. A backend from before this field
 * existed sends none: `RefCategory.hasCaptureInfo` is then false and the UI hides the badges.
 */
import { useEffect, useState } from 'react';
import { create } from 'zustand';

/** Known capture kinds (manifest "capture"), in legend order. */
export const CAPTURE_KINDS = {
  photo: { label: 'Real photo', short: 'Photo', real: true, hint: 'A real photograph of real paper' },
  scan: { label: 'Scan', short: 'Scan', real: true, hint: 'A flatbed or copy-stand scan of a real object' },
  'photo-composite': { label: 'Photo composite', short: 'Comp.', real: false, hint: 'Real photos, but combined, heavily filtered or retouched: not a straight capture' },
  render: { label: 'Render', short: 'Render', real: false, hint: 'Computer-rendered (3D or the app itself), not a photo' },
  'digital-illustration': { label: 'Digital illustration', short: 'Illus.', real: false, hint: 'Drawn or designed on a computer, no physical paper' },
  'ai-generated': { label: 'AI generated', short: 'AI', real: false, hint: 'Made by an image generator, not a photo' },
  screenshot: { label: 'Screenshot', short: 'Screen', real: false, hint: 'A screen capture of software' },
} as const;
export type CaptureKind = keyof typeof CAPTURE_KINDS;
/** 'real' = photo or scan, 'other' = labelled but not a real capture, 'none' = unlabelled. */
export type CaptureGroup = 'real' | 'other' | 'none';

const CAPTURE_ALIASES: Record<string, string> = {
  photograph: 'photo', 'real-photo': 'photo', camera: 'photo', scanned: 'scan', 'flatbed-scan': 'scan',
  composite: 'photo-composite', photocomposite: 'photo-composite', 'photo-montage': 'photo-composite',
  '3d-render': 'render', cgi: 'render', cg: 'render', rendered: 'render',
  illustration: 'digital-illustration', digital: 'digital-illustration', 'digital-art': 'digital-illustration',
  ai: 'ai-generated', 'ai-image': 'ai-generated', generated: 'ai-generated',
  'screen-capture': 'screenshot', screengrab: 'screenshot',
};
const REALISM_ALIASES: Record<string, string> = { groundtruth: 'ground-truth', calibration: 'ground-truth', mood: 'mood-only' };
const slugish = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s_]+/g, '-') : '');
/** Same normalisation as backend/references.py (lower case, "-", a few synonyms). */
export const normalizeCapture = (v: unknown): string => CAPTURE_ALIASES[slugish(v)] ?? slugish(v);
export const normalizeRealism = (v: unknown): string => REALISM_ALIASES[slugish(v)] ?? slugish(v);

export const isKnownCapture = (k: string): k is CaptureKind => Object.prototype.hasOwnProperty.call(CAPTURE_KINDS, k);
export function captureGroup(k: string): CaptureGroup {
  return !k ? 'none' : isKnownCapture(k) && CAPTURE_KINDS[k].real ? 'real' : 'other';
}
export function captureLabel(k: string, short = false): string {
  if (!k) return short ? '?' : 'Unlabelled';
  if (isKnownCapture(k)) return short ? CAPTURE_KINDS[k].short : CAPTURE_KINDS[k].label;
  const t = k.replace(/-/g, ' ');
  return t[0].toUpperCase() + t.slice(1);
}
export function captureHint(k: string): string {
  if (!k) return 'No capture label in the manifest yet: not verified as a real photo';
  return isKnownCapture(k) ? CAPTURE_KINDS[k].hint : 'Labelled, but not a real photo or scan';
}
/** A real capture (photo or scan): the "Real only" filter keeps these. */
export const isRealCapture = (img: Pick<RefImage, 'capture'>) => captureGroup(img.capture) === 'real';
/** Real and not marked mood only: the only pictures to calibrate realism on. */
export const isCalibration = (img: Pick<RefImage, 'capture' | 'realismUse'>) => isRealCapture(img) && img.realismUse !== 'mood-only';

/** One sentence on what the picture may be used for. */
export function realismText(img: Pick<RefImage, 'capture' | 'realismUse'>): string {
  const real = isRealCapture(img);
  if (img.realismUse === 'mood-only') return 'Mood only: do not calibrate realism on this picture.';
  if (img.realismUse === 'ground-truth') return real ? 'Ground truth: OK to calibrate realism on this picture.' : 'Ground truth for its own look only (it is not a real photo of paper).';
  return real ? 'Realism use not labelled.' : '';
}

export interface CaptureCounts {
  total: number;
  real: number;
  other: number;
  none: number;
  calib: number;
  mood: number;
  disputed: number;
  /** count per capture kind ('' = unlabelled), legend order */
  kinds: { kind: string; n: number }[];
}

export function captureCounts(images: readonly RefImage[]): CaptureCounts {
  const c: CaptureCounts = { total: images.length, real: 0, other: 0, none: 0, calib: 0, mood: 0, disputed: 0, kinds: [] };
  const by = new Map<string, number>();
  for (const im of images) {
    c[captureGroup(im.capture)]++;
    if (isCalibration(im)) c.calib++;
    if (im.realismUse === 'mood-only') c.mood++;
    if (im.captureDisputed) c.disputed++;
    by.set(im.capture, (by.get(im.capture) ?? 0) + 1);
  }
  const order = [...(Object.keys(CAPTURE_KINDS) as string[]).filter((k) => by.has(k)), ...[...by.keys()].filter((k) => k && !isKnownCapture(k)).sort(), ...(by.has('') ? [''] : [])];
  c.kinds = order.map((kind) => ({ kind, n: by.get(kind)! }));
  return c;
}

export interface RefImage {
  file: string;
  /** Candidate URLs of the full-size photo, tried in order (dev proxy / backend layouts differ). */
  urls: string[];
  /**
   * URLs for grid previews (~320 px): the backend's resized copy (`?w=`, cached on disk under
   * references/_thumbs), then the full-size candidates (an old backend ignores `?w`).
   */
  thumbUrls: string[];
  /** Pixel size of the original (0 when the backend does not report it). */
  width: number;
  height: number;
  title: string;
  /** Group inside the category (manifest "subtopic", else the file-name prefix). */
  subtopic: string;
  description: string;
  license: string;
  author: string;
  sourcePage: string;
  /** How it was made: a CaptureKind, another label, or '' (unlabelled). */
  capture: string;
  /** 'ground-truth' | 'mood-only' | '' */
  realismUse: string;
  /** Why it was classified that way ('' if none). */
  captureNote: string;
  /** The auditors disagreed about the classification. */
  captureDisputed: boolean;
  /** The reason, when the manifest gives one as text. */
  disputedNote: string;
}

export interface RefCategory {
  slug: string;
  title: string;
  notesMd: string;
  images: RefImage[];
  /** false when the backend sends no capture fields at all (an old backend): hide the badges. */
  hasCaptureInfo: boolean;
}

export type LibraryState =
  | { status: 'loading' }
  | { status: 'ok'; categories: RefCategory[] }
  | { status: 'offline'; message: string }
  | { status: 'error'; message: string };

const s = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** "03-torn-edges" -> "Torn edges" */
export function titleFromSlug(slug: string): string {
  const t = slug.replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : slug;
}

/** "torn__deckle-edge-closeup__commons.jpg" -> "Deckle edge closeup" */
export function titleFromFile(file: string): string {
  const base = file.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '');
  const parts = base.split('__').filter(Boolean);
  const mid = parts.length >= 3 ? parts.slice(1, -1).join(' ') : parts.length === 2 ? parts[1] : base;
  const t = mid.replace(/[-_]+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : file;
}

function prettyGroup(g: string): string {
  if (!g || /\s/.test(g)) return g;
  const t = g.replace(/[-_]+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : g;
}

function imageUrls(slug: string, file: string, url: string): string[] {
  const out: string[] = [];
  const enc = `${encodeURIComponent(slug)}/${file.split('/').map(encodeURIComponent).join('/')}`;
  if (url) out.push(url);
  out.push(`/references/${enc}`);
  out.push(`/api/references/${enc}`);
  out.push(`/api/references/files/${enc}`);
  if (url.startsWith('/references/')) out.push('/api' + url);
  return [...new Set(out)];
}

/** Folders that are not reference categories (references/_thumbs previews, hidden folders). */
const isHiddenCategory = (slug: string) => slug.startsWith('_') || slug.startsWith('.');

/** Grid preview width (px) and the large width used by the lightbox. */
export const THUMB_W = 320;
export const LARGE_W = 1600;

/**
 * Candidate URLs of a resized copy (`?w=<px>`, the backend rounds up to 160/320/520/1024/1600 and
 * caches it), followed by the full-size candidates. Data/blob URLs are returned as they are.
 */
export function sizedUrls(urls: string[], w: number): string[] {
  const api = urls.find((u) => u.startsWith('/api/references/files/')) ?? urls.find((u) => u.startsWith('/references/'));
  if (!api) return urls;
  return [...new Set([`${api}${api.includes('?') ? '&' : '?'}w=${Math.round(w)}`, ...urls])];
}

export function normalizeLibrary(json: unknown): RefCategory[] {
  const root = json as Record<string, unknown> | unknown[] | null;
  const cats: unknown[] = Array.isArray(root) ? root : Array.isArray((root as Record<string, unknown>)?.categories) ? ((root as Record<string, unknown>).categories as unknown[]) : [];
  const out: RefCategory[] = [];
  for (const c of cats) {
    if (!c || typeof c !== 'object') continue;
    const o = c as Record<string, unknown>;
    const slug = s(o.slug) || s(o.id) || s(o.name);
    if (!slug || isHiddenCategory(slug)) continue;
    const imgsRaw = Array.isArray(o.images) ? o.images : [];
    const images: RefImage[] = [];
    let hasCaptureInfo = false;
    for (const im of imgsRaw) {
      if (!im || typeof im !== 'object') continue;
      const r = im as Record<string, unknown>;
      if ('capture' in r || 'realism_use' in r || 'realismUse' in r) hasCaptureInfo = true;
      const disputedRaw = r.capture_disputed ?? r.captureDisputed;
      const disputedNote = typeof disputedRaw === 'string' && !/^(|false|no|0)$/i.test(disputedRaw.trim()) ? disputedRaw.trim() : '';
      const file = s(r.file) || s(r.filename) || s(r.local_file) || s(r.path);
      const url = s(r.url);
      if (!file && !url) continue;
      const f = file || decodeURIComponent(url.split('/').pop() || '');
      let title = s(r.title) || s(r.name);
      if (!title || title === f) title = titleFromFile(f);
      else title = title.replace(/\.(jpe?g|png|webp|gif|tiff?)$/i, '').replace(/_/g, ' ');
      const urls = imageUrls(slug, f, url);
      images.push({
        file: f,
        urls,
        thumbUrls: sizedUrls(urls, THUMB_W),
        width: typeof r.width === 'number' ? r.width : 0,
        height: typeof r.height === 'number' ? r.height : 0,
        title,
        subtopic: prettyGroup(s(r.subtopic) || s(r.topic) || s(r.group) || (f.includes('__') ? f.split('__')[0] : '')),
        description: s(r.description) || s(r.caption) || s(r.notes) || s(r.why),
        license: s(r.license) || s(r.licence),
        author: s(r.author) || s(r.creator) || s(r.artist) || s(r.credit),
        sourcePage: s(r.source_page) || s(r.sourcePage) || s(r.page_url) || s(r.source_url) || s(r.source),
        capture: normalizeCapture(r.capture),
        realismUse: normalizeRealism(r.realism_use ?? r.realismUse),
        captureNote: (s(r.capture_note) || s(r.captureNote)).trim(),
        captureDisputed: disputedNote ? true : typeof disputedRaw === 'boolean' ? disputedRaw : typeof disputedRaw === 'number' ? disputedRaw !== 0 : false,
        disputedNote,
      });
    }
    out.push({ slug, title: s(o.title) || titleFromSlug(slug), notesMd: s(o.notes_md) || s(o.notesMd) || s(o.notes), images, hasCaptureInfo });
  }
  out.sort((a, b) => a.slug.localeCompare(b.slug));
  return out;
}

let cache: Promise<LibraryState> | null = null;
const listeners = new Set<(s: LibraryState) => void>();

async function load(): Promise<LibraryState> {
  let r: Response;
  try {
    r = await fetch('/api/references');
  } catch {
    return { status: 'offline', message: 'The part of Gluesday that keeps the reference photos isn’t running. Restart Gluesday to see them.' };
  }
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    if (r.status >= 500 && !txt.trim()) return { status: 'offline', message: 'The part of Gluesday that keeps the reference photos isn’t running. Restart Gluesday to see them.' };
    if (r.status === 502 || r.status === 503 || r.status === 504) return { status: 'offline', message: 'The part of Gluesday that keeps the reference photos isn’t running. Restart Gluesday to see them.' };
    if (r.status === 404) return { status: 'offline', message: 'The reference photos aren’t available in this version.' };
    return { status: 'error', message: `Backend error ${r.status}` };
  }
  try {
    return { status: 'ok', categories: normalizeLibrary(await r.json()) };
  } catch (e) {
    return { status: 'error', message: `Bad library data: ${(e as Error).message}` };
  }
}

export function loadLibrary(force = false): Promise<LibraryState> {
  if (!cache || force) {
    cache = load();
    cache.then((st) => listeners.forEach((f) => f(st)));
  }
  return cache;
}

/** React hook: the library state (loads once, shared). `reload()` refetches. */
export function useLibrary(): [LibraryState, () => void] {
  const [state, setState] = useState<LibraryState>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    const l = (st: LibraryState) => alive && setState(st);
    listeners.add(l);
    loadLibrary().then(l);
    return () => {
      alive = false;
      listeners.delete(l);
    };
  }, []);
  return [
    state,
    () => {
      setState({ status: 'loading' });
      void loadLibrary(true);
    },
  ];
}

/** True when the backend labels pictures as real or rendered (an old backend does not). */
export const hasCaptureInfo = (cats: readonly RefCategory[]) => cats.some((c) => c.hasCaptureInfo);

// ---------------------------------------------------------------------------
// "Real only" filter (shared by the References tab and the full-screen library, remembered)
// ---------------------------------------------------------------------------
const REAL_ONLY_KEY = 'gluesday-refs-real-only';
function loadRealOnly(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(REAL_ONLY_KEY) === '1';
  } catch {
    return false;
  }
}
export const useRefFilter = create<{ realOnly: boolean; setRealOnly: (v: boolean) => void }>((set) => ({
  realOnly: loadRealOnly(),
  setRealOnly: (realOnly) => {
    set({ realOnly });
    try {
      localStorage.setItem(REAL_ONLY_KEY, realOnly ? '1' : '0');
    } catch {
      /* ignore */
    }
  },
}));
/** The pictures to show: all, or only real photos and scans (never filters when the backend has no labels). */
export function filterReal<T extends Pick<RefImage, 'capture'>>(images: readonly T[], realOnly: boolean, labelled = true): T[] {
  return realOnly && labelled ? images.filter(isRealCapture) : [...images];
}

/** Absolute path of the static gallery (generated by scripts/build-reference-gallery.mjs). */
export const STATIC_GALLERY_PATH = 'C:\\Source\\ChristmasCardCreator\\references\\index.html';
