/**
 * Client for the local Python AI/project backend (see docs/ARCHITECTURE.md "Backend API").
 * OWNER: AI frontend agent.
 *
 * Every call:
 *  - goes through `/api` (Vite proxies it to 127.0.0.1:8765 in dev; the backend serves the app in prod),
 *  - has a timeout and accepts an AbortSignal,
 *  - throws an `AiError` with a readable, user-facing message (`kind` tells the UI what happened).
 *
 * When the backend is not running the Vite proxy answers 502; a direct fetch fails with a network
 * error. Both become `AiError('offline')` with AI_OFFLINE_MESSAGE.
 */
import { putAsset, type MaskData } from '../assets/assetStore';
import type { AssetMeta, ID } from '../model/types';
import { log } from '../diag/log';

export const API_BASE = '/api';
export const AI_OFFLINE_MESSAGE = "The AI helper isn't running. Restart Gluesday to start it.";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ModelStatus {
  available: boolean;
  loaded: boolean;
  name: string;
  note?: string;
  /** Optional capability flags a backend may report (e.g. text prompts for segmentation). */
  text?: boolean;
  features?: string[];
  [k: string]: unknown;
}

export interface Health {
  ok: boolean;
  device: string;
  gpu: string | null;
  /** false: the AI part is not installed on this computer (saving, opening and the rest work). Older helpers do not say. */
  ai?: boolean;
  /** Start-up warm-up progress (newer helpers). */
  warmup?: { segment?: boolean; matting?: boolean; done?: boolean; seconds?: number | null };
  models: {
    segment?: ModelStatus;
    matting?: ModelStatus;
    generate?: ModelStatus;
    [k: string]: ModelStatus | undefined;
  };
}

export type AiErrorKind =
  | 'offline' // backend not reachable
  | 'timeout'
  | 'aborted' // cancelled by the caller
  | 'unavailable' // backend up but the model isn't installed / failed to load
  | 'bad-request' // 4xx
  | 'server' // 5xx with a message
  | 'bad-response'; // unexpected payload

export class AiError extends Error {
  readonly kind: AiErrorKind;
  readonly status?: number;
  readonly detail?: string;
  constructor(kind: AiErrorKind, message: string, status?: number, detail?: string) {
    super(message);
    this.name = 'AiError';
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

export function isAbort(e: unknown): boolean {
  return e instanceof AiError ? e.kind === 'aborted' : e instanceof DOMException && e.name === 'AbortError';
}

/** Readable message for any error thrown by this module (or anything else). */
export function errorMessage(e: unknown): string {
  if (e instanceof AiError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

export interface CallOptions {
  signal?: AbortSignal;
  /** Milliseconds; 0 = no timeout. */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

/** AI request failures go to the log (not cancellations; not the polled health check). */
function logFailure(what: string, path: string, e: unknown): void {
  try {
    if (path === '/health') return;
    if (!(e instanceof AiError)) {
      log.warn('ai', `${what} failed: ${errorMessage(e)}`, { path });
      return;
    }
    if (e.kind === 'aborted') return;
    const quiet = e.kind === 'offline' || e.kind === 'unavailable' || e.kind === 'bad-request';
    (quiet ? log.info : log.warn)('ai', `${what} failed (${e.kind}${e.status ? ` ${e.status}` : ''}): ${e.message}`, { path, detail: e.detail ? e.detail.slice(0, 300) : undefined });
  } catch {
    /* logging never changes the outcome */
  }
}

function formatDetail(raw: string): string {
  if (!raw) return '';
  try {
    const j = JSON.parse(raw);
    const d = j?.detail ?? j?.error ?? j?.message;
    if (typeof d === 'string') return d;
    if (Array.isArray(d)) {
      // FastAPI validation errors: [{loc:[..], msg:'..'}]
      return d.map((x) => (x && typeof x === 'object' ? `${(x.loc ?? []).slice(1).join('.')}: ${x.msg ?? ''}` : String(x))).join('; ');
    }
    if (d != null) return JSON.stringify(d);
  } catch {
    /* not JSON */
  }
  // Strip HTML error pages down to text.
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

async function call<T>(what: string, path: string, init: RequestInit, opts: CallOptions & { parse?: 'json' | 'blob' } = {}): Promise<T> {
  const ctrl = new AbortController();
  const ext = opts.signal;
  if (ext?.aborted) throw new AiError('aborted', 'Cancelled');
  const onAbort = () => ctrl.abort();
  ext?.addEventListener('abort', onAbort, { once: true });
  let timedOut = false;
  const timer = opts.timeoutMs ? setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, opts.timeoutMs) : 0;
  const fail = (e: unknown): never => {
    if (e instanceof AiError) throw e;
    if (timedOut) throw new AiError('timeout', `${what} took too long (over ${Math.round((opts.timeoutMs ?? 0) / 1000)} s). The AI helper may still be loading its model — try again in a moment.`);
    if (ext?.aborted) throw new AiError('aborted', 'Cancelled');
    throw new AiError('offline', AI_OFFLINE_MESSAGE);
  };
  try {
    let res: Response;
    try {
      res = await fetch(API_BASE + path, { ...init, signal: ctrl.signal });
    } catch (e) {
      return fail(e);
    }
    if (!res.ok) {
      let raw = '';
      try {
        raw = await res.text();
      } catch {
        /* ignore */
      }
      const detail = formatDetail(raw);
      const isProxyDown = (res.status === 502 || res.status === 504) && !/detail/.test(raw);
      if (isProxyDown || (res.status === 500 && /ECONNREFUSED|proxy/i.test(raw))) throw new AiError('offline', AI_OFFLINE_MESSAGE, res.status);
      if (res.status === 503 || res.status === 501) throw new AiError('unavailable', detail ? `${what} isn't available: ${detail}` : `${what} isn't available on this AI helper.`, res.status, detail);
      if (res.status >= 400 && res.status < 500) throw new AiError('bad-request', detail ? `${what} failed: ${detail}` : `${what} failed (${res.status}).`, res.status, detail);
      throw new AiError('server', detail ? `${what} failed: ${detail}` : `${what} failed (server error ${res.status}).`, res.status, detail);
    }
    try {
      if (opts.parse === 'blob') return (await res.blob()) as T;
      return (await res.json()) as T;
    } catch (e) {
      if (timedOut || ext?.aborted) return fail(e);
      throw new AiError('bad-response', `${what}: the AI helper sent an unexpected answer.`);
    }
  } catch (e) {
    logFailure(what, path, e);
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
    ext?.removeEventListener('abort', onAbort);
  }
}

const jsonInit = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

function multipart(field: string, blob: Blob, filename = 'image.png'): RequestInit {
  const fd = new FormData();
  fd.append(field, blob, filename);
  return { method: 'POST', body: fd };
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

/** Health check; null when the backend is not reachable (never throws). */
export async function health(opts: CallOptions = {}): Promise<Health | null> {
  try {
    return await getHealth(opts);
  } catch {
    return null;
  }
}

/** Health check that throws AiError (offline / bad-response...). */
export async function getHealth(opts: CallOptions = {}): Promise<Health> {
  const h = await call<Health>('Health check', '/health', { method: 'GET', cache: 'no-store' }, { timeoutMs: 4000, ...opts });
  if (!h || typeof h !== 'object' || !('models' in h)) throw new AiError('bad-response', 'The AI helper sent an unexpected health report.');
  h.models = h.models ?? {};
  return h;
}

export type ModelKey = 'segment' | 'matting' | 'generate';

export function modelAvailable(h: Health | null | undefined, key: ModelKey): boolean {
  return !!h?.models?.[key]?.available;
}

/**
 * Whether the first request to a model will have to wait for it to load (helper just started and
 * still warming up, or the model was dropped from memory): the UI says so instead of looking stuck.
 */
export function modelWarming(h: Health | null | undefined, key: ModelKey): boolean {
  const m = h?.models?.[key];
  if (!m || !m.available) return false;
  return m.warming === true || m.loaded === false;
}

/** Whether the segmentation model accepts text prompts ("the red bauble"). */
export function segmentSupportsText(h: Health | null | undefined): boolean {
  const m = h?.models?.segment;
  if (!m || !m.available) return false;
  if (typeof m.text === 'boolean') return m.text;
  if (typeof m.text_prompts === 'boolean') return m.text_prompts as boolean;
  if (Array.isArray(m.features)) return m.features.some((f) => /text/i.test(String(f)));
  if (Array.isArray(m.prompts)) return (m.prompts as unknown[]).some((f) => /text/i.test(String(f)));
  return /\btext\b|grounding|sam ?3\b|clipseg|lang/i.test(`${m.name ?? ''} ${m.note ?? ''}`);
}

// ---------------------------------------------------------------------------
// Segmentation (SAM-style): prepare once per image, then prompt many times.
// ---------------------------------------------------------------------------

export interface PreparedImage {
  image_id: string;
  width: number;
  height: number;
  /** A quick first look (8-bit SAM on a processor or NPU): better answers follow, segmentRefined says when. */
  refining?: boolean;
}

const prepared = new Map<string, Promise<PreparedImage>>();

/**
 * Uploads an image so the backend can encode + cache its embeddings. Cached per `cacheKey`
 * (e.g. `${assetId}@${w}x${h}`) so re-opening the cutting mat on the same photo is instant.
 */
export function segmentPrepare(blob: Blob, opts: CallOptions & { cacheKey?: string } = {}): Promise<PreparedImage> {
  const key = opts.cacheKey;
  if (key) {
    const hit = prepared.get(key);
    if (hit) return hit;
  }
  const p = call<PreparedImage>('Preparing the photo for AI selection', '/segment/prepare', multipart('image', blob, 'image.' + extFor(blob)), {
    timeoutMs: opts.timeoutMs ?? 180_000,
    signal: opts.signal,
  }).then((r) => {
    if (!r || typeof r.image_id !== 'string') throw new AiError('bad-response', 'The AI helper did not return an image id.');
    return r;
  });
  if (key) {
    prepared.set(key, p);
    p.catch(() => {
      if (prepared.get(key) === p) prepared.delete(key);
    });
  }
  return p;
}

/** Resolves true once the photo's quick first look has been followed by the real one (false: not within `wait` s). */
export async function segmentRefined(imageId: string, opts: CallOptions & { wait?: number } = {}): Promise<boolean> {
  const wait = opts.wait ?? 30;
  const r = await call<{ refined: boolean }>('Looking closer at the photo', `/segment/refined?image_id=${encodeURIComponent(imageId)}&wait=${wait}`, { method: 'GET', cache: 'no-store' }, {
    timeoutMs: (wait + 15) * 1000,
    signal: opts.signal,
  });
  return !!r?.refined;
}

export function forgetPrepared(cacheKey?: string): void {
  if (cacheKey) prepared.delete(cacheKey);
  else prepared.clear();
}

export function isPrepared(cacheKey: string): boolean {
  return prepared.has(cacheKey);
}

/** One thing found under a click: its box in photo px and its outline as a picture of that box (base64 PNG). */
export interface AlikeThing {
  box: [number, number, number, number];
  mask: string;
}

/** The thing under `point` and, unless `only`, all the things like it, the likest first; the first `sure` are taken unasked; `all` false = this computer cannot look for likes. */
export async function segmentAlike(imageId: string, point: [number, number], only: boolean, opts: CallOptions = {}): Promise<{ things: AlikeThing[]; sure: number; all: boolean }> {
  const r = await call<{ things?: AlikeThing[]; sure?: number; all?: boolean }>('Looking for things like that one', '/segment/alike', jsonInit({ image_id: imageId, point, only }), { timeoutMs: opts.timeoutMs ?? 180_000, signal: opts.signal });
  if (!r || !Array.isArray(r.things)) throw new AiError('bad-response', 'Looking for things: no answer.');
  return { things: r.things, sure: r.sure ?? r.things.length, all: r.all !== false };
}

export interface SegmentRequest {
  image_id: string;
  points?: [number, number][];
  labels?: (0 | 1)[];
  box?: [number, number, number, number];
  text?: string;
  multimask?: boolean;
  /** A hover preview: small masks (at most 256 px), not cleaned, answered as quickly as the AI can. */
  preview?: boolean;
}

export interface SegmentResult {
  /** Base64 PNGs (single channel, full prepared-image size), best first. */
  masks: string[];
  scores: number[];
  /**
   * Text prompts that found several things ("the dogs"): masks[0] is the union of all of them and
   * masks[1..] are the single instances (best first). False for click/box prompts (alternatives).
   */
  union: boolean;
  /** Labels / boxes of the instances (text prompts via Grounding DINO), in instance order. */
  labels?: string[];
  boxes?: [number, number, number, number][];
  /** The helper's own time for this answer (ms). */
  ms?: number;
}

export async function segment(req: SegmentRequest, opts: CallOptions = {}): Promise<SegmentResult> {
  const body: SegmentRequest = { ...req, points: req.points ?? [], labels: req.labels ?? [] };
  const r = await call<Partial<SegmentResult> & { masks?: string[] }>('AI selection', '/segment', jsonInit(body), { timeoutMs: opts.timeoutMs ?? 120_000, signal: opts.signal });
  if (!r || !Array.isArray(r.masks)) throw new AiError('bad-response', 'AI selection: no masks in the answer.');
  const masks = r.masks;
  // older helpers don't send `union`: a text answer with several masks has always been union-first
  const union = typeof r.union === 'boolean' ? r.union : !!req.text && masks.length > 2;
  return {
    masks,
    scores: Array.isArray(r.scores) ? r.scores : masks.map(() => 0),
    union,
    labels: Array.isArray(r.labels) ? r.labels.map(String) : undefined,
    boxes: Array.isArray(r.boxes) ? (r.boxes as [number, number, number, number][]) : undefined,
    ms: typeof r.ms === 'number' ? r.ms : undefined,
  };
}

/**
 * Prepare (cached) + segment, transparently re-preparing once if the backend forgot the image
 * (e.g. it was restarted).
 */
export async function segmentImage(
  image: { cacheKey: string; blob: () => Promise<Blob> },
  prompt: Omit<SegmentRequest, 'image_id'> | ((prepared: PreparedImage) => Omit<SegmentRequest, 'image_id'>),
  opts: CallOptions = {},
): Promise<SegmentResult & { prepared: PreparedImage }> {
  for (let attempt = 0; ; attempt++) {
    const prep = await segmentPrepare(await image.blob(), { cacheKey: image.cacheKey, signal: opts.signal });
    try {
      const req = typeof prompt === 'function' ? prompt(prep) : prompt;
      const r = await segment({ ...req, image_id: prep.image_id }, opts);
      return { ...r, prepared: prep };
    } catch (e) {
      const stale = e instanceof AiError && (e.status === 404 || e.status === 410 || (e.kind === 'bad-request' && /image[_ ]?id|unknown|not found|expired/i.test(e.detail ?? '')));
      if (stale && attempt === 0) {
        forgetPrepared(image.cacheKey);
        continue;
      }
      throw e;
    }
  }
}

/** Everything the AI finds in a photo that could be cut out (parts/find.ts). */
export interface PhotoParts {
  width: number;
  height: number;
  /** `mask`: base64 PNG, width x height; `iou`: how sure of the outline; `name` ('' = no word for it) and how sure of that. */
  parts: { mask: string; iou: number; name: string; named: number }[];
  /** How near everything is (base64 PNG, 255 = nearest); absent when this computer has no model for it. */
  depth?: string;
}

export async function photoParts(imageId: string, opts: CallOptions = {}): Promise<PhotoParts> {
  const r = await call<PhotoParts>('Finding things to cut out', '/segment/parts', jsonInit({ image_id: imageId }), { timeoutMs: opts.timeoutMs ?? 300_000, signal: opts.signal });
  if (!r || !Array.isArray(r.parts) || !(r.width > 0) || !(r.height > 0)) throw new AiError('bad-response', 'Finding things to cut out: the AI helper sent an unexpected answer.');
  return r;
}

/** A photo taken apart from the front to the back (backend/ai/peel.py). */
export interface PeeledPhoto {
  /** What was left each time a layer was taken out, painted where it was; null: nothing is cut from it. The last is what the card shows. */
  pictures: (Blob | null)[];
  /** Per mask: the picture it is cut from (0 = the photo, n = pictures[n - 1]), and its outline there when it is larger now (base64 PNG). */
  pieces: { picture: number; mask: string | null }[];
}

/** A photo is going to be taken apart: what that needs is loaded meanwhile (the first time after a start it takes a while). */
export async function peelReady(): Promise<void> {
  await call('Getting ready', '/peel/ready', { method: 'POST' }, { timeoutMs: 10_000 });
}

/** How far peelPhoto is. `what` '': nothing is being taken apart. */
export interface PeelProgress {
  share: number;
  what: '' | 'loading' | 'layer';
  layer: number;
  of: number;
}
export async function peelProgress(): Promise<PeelProgress> {
  return call<PeelProgress>('Asking how far it is', '/peel/progress', {}, { timeoutMs: 5_000 });
}

/** `masks`: white where each piece is, the one on top first. */
export async function peelPhoto(photo: Blob, masks: readonly Blob[], opts: CallOptions = {}): Promise<PeeledPhoto> {
  const body = new FormData();
  body.append('image', photo, 'image.' + extFor(photo));
  masks.forEach((m, i) => body.append('masks', m, `mask${i}.png`));
  const r = await call<{ pictures: (string | null)[]; pieces: { picture: number; mask: string | null }[] }>('Taking the photo apart', '/peel', { method: 'POST', body }, {
    timeoutMs: opts.timeoutMs ?? 300_000,
    signal: opts.signal,
  });
  const n = r?.pictures?.length;
  if (!n || !r.pictures[n - 1] || r.pieces?.length !== masks.length || r.pieces.some((p) => !(p.picture >= 0 && p.picture <= n) || (p.picture > 0 && (!p.mask || !r.pictures[p.picture - 1])))) throw new AiError('bad-response', 'Taking the photo apart: the AI helper sent an unexpected answer.');
  return { pictures: r.pictures.map((p) => (p ? b64ToBlob(p) : null)), pieces: r.pieces };
}

// ---------------------------------------------------------------------------
// Matting ("auto subject")
// ---------------------------------------------------------------------------

export async function matting(blob: Blob, opts: CallOptions = {}): Promise<string> {
  const r = await call<{ mask: string }>('Automatic subject selection', '/matting', multipart('image', blob, 'image.' + extFor(blob)), {
    timeoutMs: opts.timeoutMs ?? 180_000,
    signal: opts.signal,
  });
  if (!r || typeof r.mask !== 'string') throw new AiError('bad-response', 'Automatic subject selection: no mask in the answer.');
  return r.mask;
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

export interface GenerateRequest {
  prompt: string;
  /**
   * Optional prompt parts (the helper puts its "isolated on white" phrase right after the subject,
   * inside the first 77-token CLIP window). `prompt` should still hold the joined text for old helpers.
   */
  subject?: string;
  style?: string;
  extra?: string;
  negative?: string;
  width?: number;
  height?: number;
  steps?: number;
  seed?: number;
  quality?: 'fast' | 'quality';
  count?: number;
  /** Ask for an isolated subject on a plain background + a cut-out mask. */
  cutout?: boolean;
}

export interface GeneratedImage {
  image: Blob;
  mask: Blob | null;
  seed: number;
  /** Subject bounding box in image px [x0, y0, x1, y1] (exclusive), when the helper reports it. */
  bbox?: [number, number, number, number] | null;
  /** Fraction of the picture the subject mask covers. */
  coverage?: number;
}

export interface GenerateResult {
  images: GeneratedImage[];
  ms: number;
  /** The prompt the helper actually used (with its cut-out template). */
  promptUsed?: string;
}

export async function generate(req: GenerateRequest, opts: CallOptions = {}): Promise<GenerateResult> {
  const t0 = performance.now();
  const r = await call<{ images: { image: string; mask?: string | null; seed: number; bbox?: number[] | null; coverage?: number }[]; prompt_used?: string }>('Generating', '/generate', jsonInit(req), {
    timeoutMs: opts.timeoutMs ?? 900_000,
    signal: opts.signal,
  });
  if (!r || !Array.isArray(r.images)) throw new AiError('bad-response', 'Generating: no images in the answer.');
  const images = r.images.map((im) => ({
    image: b64ToBlob(im.image),
    mask: im.mask ? b64ToBlob(im.mask) : null,
    seed: typeof im.seed === 'number' ? im.seed : req.seed ?? 0,
    bbox: Array.isArray(im.bbox) && im.bbox.length === 4 ? (im.bbox as [number, number, number, number]) : null,
    coverage: typeof im.coverage === 'number' ? im.coverage : undefined,
  }));
  return { images, ms: performance.now() - t0, promptUsed: typeof r.prompt_used === 'string' ? r.prompt_used : undefined };
}

// ---------------------------------------------------------------------------
// Base64 / mask helpers
// ---------------------------------------------------------------------------

function extFor(blob: Blob): string {
  if (blob.type === 'image/jpeg') return 'jpg';
  if (blob.type === 'image/webp') return 'webp';
  return 'png';
}

/** Decodes base64 (optionally a data: URL) into a Blob. */
export function b64ToBlob(b64: string, mime?: string): Blob {
  let data = b64;
  let type = mime;
  const m = /^data:([^;,]+)?(;base64)?,/.exec(b64);
  if (m) {
    data = b64.slice(m[0].length);
    type = type ?? m[1];
  }
  const bin = atob(data.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (!type) type = sniffMime(bytes);
  return new Blob([bytes], { type });
}

function sniffMime(b: Uint8Array): string {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  return 'image/png';
}

/**
 * Decodes a mask image (blob) into one byte per pixel (255 = keep), optionally resampled to
 * `width`×`height`. Uses the alpha channel if the image has transparency, else the red channel.
 */
export async function blobToMask(blob: Blob, width?: number, height?: number): Promise<MaskData> {
  const bmp = await createImageBitmap(blob);
  try {
    const w = width ?? bmp.width;
    const h = height ?? bmp.height;
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h);
    let hasAlpha = false;
    for (let i = 3; i < px.length; i += 4)
      if (px[i] < 250) {
        hasAlpha = true;
        break;
      }
    for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = hasAlpha ? px[i + 3] : px[i];
    return { width: w, height: h, data: out };
  } finally {
    bmp.close();
  }
}

/** Base64 PNG (as returned by /segment, /matting, /generate) → MaskData. */
export function b64PngToMask(b64: string, width?: number, height?: number): Promise<MaskData> {
  return blobToMask(b64ToBlob(b64, 'image/png'), width, height);
}

/** Stores a base64 mask PNG as a project asset (kind 'mask'). Caller registers the meta in project.assets. */
export function putMaskAssetFromB64(b64: string, name: string, parentId: ID): Promise<AssetMeta> {
  return putAsset(b64ToBlob(b64, 'image/png'), 'mask', name, { parentId });
}
