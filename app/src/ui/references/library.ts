/**
 * Research reference library client: GET /api/references (see docs/ARCHITECTURE.md), normalised
 * and cached. Image files are served by the backend at /references/<category>/<file>.
 */
import { useEffect, useState } from 'react';

export interface RefImage {
  file: string;
  /** Candidate URLs of the full-size photo, tried in order (dev proxy / backend layouts differ). */
  urls: string[];
  /**
   * URLs for small previews (grids, panel rows): the 520 px thumbnail made by
   * scripts/build-reference-gallery.mjs when it exists, then the full-size candidates.
   */
  thumbUrls: string[];
  title: string;
  /** Group inside the category (manifest "subtopic", else the file-name prefix). */
  subtopic: string;
  description: string;
  license: string;
  author: string;
  sourcePage: string;
}

export interface RefCategory {
  slug: string;
  title: string;
  notesMd: string;
  images: RefImage[];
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

/** Folder of generated thumbnails (references/_thumbs/<category>__<file>.jpg), listed by the backend like a category. */
export const THUMB_DIR = '_thumbs';
export const thumbName = (slug: string, file: string) => `${slug}__${file}.jpg`;

/** Folders that are not reference categories (thumbnails, hidden folders). */
const isHiddenCategory = (slug: string) => slug.startsWith('_') || slug.startsWith('.');

function imageFileOf(im: unknown): string {
  if (!im || typeof im !== 'object') return '';
  const r = im as Record<string, unknown>;
  return s(r.file) || s(r.filename) || decodeURIComponent(s(r.url).split('/').pop() || '');
}

export function normalizeLibrary(json: unknown): RefCategory[] {
  const root = json as Record<string, unknown> | unknown[] | null;
  const cats: unknown[] = Array.isArray(root) ? root : Array.isArray((root as Record<string, unknown>)?.categories) ? ((root as Record<string, unknown>).categories as unknown[]) : [];
  // thumbnails that exist (the backend lists references/_thumbs like any other folder)
  const thumbs = new Set<string>();
  for (const c of cats) {
    const o = c as Record<string, unknown> | null;
    if (!o || typeof o !== 'object' || (s(o.slug) || s(o.id) || s(o.name)) !== THUMB_DIR || !Array.isArray(o.images)) continue;
    for (const im of o.images) {
      const f = imageFileOf(im);
      if (f) thumbs.add(f);
    }
  }
  const out: RefCategory[] = [];
  for (const c of cats) {
    if (!c || typeof c !== 'object') continue;
    const o = c as Record<string, unknown>;
    const slug = s(o.slug) || s(o.id) || s(o.name);
    if (!slug || isHiddenCategory(slug)) continue;
    const imgsRaw = Array.isArray(o.images) ? o.images : [];
    const images: RefImage[] = [];
    for (const im of imgsRaw) {
      if (!im || typeof im !== 'object') continue;
      const r = im as Record<string, unknown>;
      const file = s(r.file) || s(r.filename) || s(r.local_file) || s(r.path);
      const url = s(r.url);
      if (!file && !url) continue;
      const f = file || decodeURIComponent(url.split('/').pop() || '');
      let title = s(r.title) || s(r.name);
      if (!title || title === f) title = titleFromFile(f);
      else title = title.replace(/\.(jpe?g|png|webp|gif|tiff?)$/i, '').replace(/_/g, ' ');
      const urls = imageUrls(slug, f, url);
      const tn = thumbName(slug, f);
      images.push({
        file: f,
        urls,
        thumbUrls: thumbs.has(tn) ? [`/api/references/files/${THUMB_DIR}/${encodeURIComponent(tn)}`, ...urls] : urls,
        title,
        subtopic: prettyGroup(s(r.subtopic) || s(r.topic) || s(r.group) || (f.includes('__') ? f.split('__')[0] : '')),
        description: s(r.description) || s(r.caption) || s(r.notes) || s(r.why),
        license: s(r.license) || s(r.licence),
        author: s(r.author) || s(r.creator) || s(r.artist) || s(r.credit),
        sourcePage: s(r.source_page) || s(r.sourcePage) || s(r.page_url) || s(r.source_url) || s(r.source),
      });
    }
    out.push({ slug, title: s(o.title) || titleFromSlug(slug), notesMd: s(o.notes_md) || s(o.notesMd) || s(o.notes), images });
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
    return { status: 'offline', message: 'The local backend is not running.' };
  }
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    if (r.status >= 500 && !txt.trim()) return { status: 'offline', message: 'The local backend is not running.' };
    if (r.status === 502 || r.status === 503 || r.status === 504) return { status: 'offline', message: 'The local backend is not running.' };
    if (r.status === 404) return { status: 'offline', message: 'The backend does not serve the reference library (yet).' };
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

/** Absolute path of the static gallery (generated by scripts/build-reference-gallery.mjs). */
export const STATIC_GALLERY_PATH = 'C:\\Source\\ChristmasCardCreator\\references\\index.html';
