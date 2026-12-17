/**
 * Working state of the cutting mat: the photo, the selection mask (at a capped working
 * resolution), the current AI prompt session and the undo history of selection steps.
 * Plain class (not React state) so brush strokes can mutate the mask in place cheaply.
 * OWNER: AI frontend agent.
 */
import { deflateSync, inflateSync } from 'fflate';
import { getAssetBitmap, getAssetBlob, getAssetMeta, getMaskData } from '../../../assets/assetStore';
import type { CropRect, ID } from '../../../model/types';
import { combine, createMask, isEmpty, resampleMask, type CombineMode, type Mask, type Rect } from '../../../ai/maskOps';

/** Longest side of the working image/mask. Final masks are upscaled to the source size. */
export const MAX_WORK_DIM = 2048;

export interface AiPoint {
  x: number;
  y: number;
  label: 0 | 1;
}

export interface AiSession {
  mode: CombineMode;
  /** Mask before the session started (the AI result is combined onto it). */
  base: Uint8Array;
  points: AiPoint[];
  box: [number, number, number, number] | null;
  text: string | null;
  /** Candidate AI masks (working res), best first. */
  candidates: Uint8Array[];
  scores: number[];
  chosen: number;
}

interface SessionSnap {
  mode: CombineMode;
  base: Uint8Array; // deflated
  points: AiPoint[];
  box: [number, number, number, number] | null;
  text: string | null;
}

interface Step {
  label: string;
  mask: Uint8Array; // deflated
  session: SessionSnap | null;
}

const MAX_UNDO = 60;

export type DirtyRect = Rect | 'all';

export class MatDoc {
  readonly assetId: ID;
  readonly name: string;
  readonly bitmap: ImageBitmap;
  readonly srcW: number;
  readonly srcH: number;
  readonly W: number;
  readonly H: number;
  /** Working px per source px. */
  readonly k: number;
  readonly mask: Mask;
  session: AiSession | null = null;
  /** True once the user changed anything. */
  edited = false;
  /** Set when the initial mask came from the image's own transparency. */
  initialFromAlpha = false;
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];
  private listeners = new Set<(r: DirtyRect | null) => void>();
  private rgbaCache: Uint8ClampedArray | null = null;
  private workBlob: Promise<Blob> | null = null;
  /** Increments whenever the mask changes. */
  version = 0;

  private constructor(assetId: ID, name: string, bitmap: ImageBitmap) {
    this.assetId = assetId;
    this.name = name;
    this.bitmap = bitmap;
    this.srcW = bitmap.width;
    this.srcH = bitmap.height;
    this.k = Math.min(1, MAX_WORK_DIM / Math.max(this.srcW, this.srcH));
    this.W = Math.max(1, Math.round(this.srcW * this.k));
    this.H = Math.max(1, Math.round(this.srcH * this.k));
    this.mask = createMask(this.W, this.H);
  }

  static async load(assetId: ID, opts: { maskAssetId?: ID | null; crop?: CropRect | null } = {}): Promise<MatDoc> {
    if (!getAssetBlob(assetId)) throw new Error('That picture is missing from the project (its file was not loaded).');
    const bmp = await getAssetBitmap(assetId);
    const meta = getAssetMeta(assetId);
    const doc = new MatDoc(assetId, meta?.name ?? 'Photo', bmp);
    if (opts.maskAssetId) {
      try {
        const md = await getMaskData(opts.maskAssetId);
        const r = resampleMask(md, doc.W, doc.H);
        doc.mask.data.set(r.data);
      } catch (e) {
        console.warn('cutting mat: could not load mask', e);
      }
    } else if (opts.crop) {
      // existing layer without a mask = whole crop rectangle
      const c = opts.crop;
      const x0 = Math.max(0, Math.floor(c.x * doc.k)), y0 = Math.max(0, Math.floor(c.y * doc.k));
      const x1 = Math.min(doc.W, Math.ceil((c.x + c.w) * doc.k)), y1 = Math.min(doc.H, Math.ceil((c.y + c.h) * doc.k));
      for (let y = y0; y < y1; y++) doc.mask.data.fill(255, y * doc.W + x0, y * doc.W + x1);
    } else {
      // A picture with a transparent background (PNG cut-outs, stickers) selects itself.
      const alpha = doc.alphaMask();
      if (alpha) {
        doc.mask.data.set(alpha);
        doc.initialFromAlpha = true;
      }
    }
    return doc;
  }

  // -------------------------------------------------------------------------
  // Pixels
  // -------------------------------------------------------------------------

  /** Working-resolution RGBA of the photo (composited on white). */
  rgba(): Uint8ClampedArray {
    if (this.rgbaCache) return this.rgbaCache;
    const c = new OffscreenCanvas(this.W, this.H);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, this.W, this.H);
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.bitmap, 0, 0, this.W, this.H);
    this.rgbaCache = g.getImageData(0, 0, this.W, this.H).data;
    return this.rgbaCache;
  }

  private alphaMask(): Uint8Array | null {
    const c = new OffscreenCanvas(this.W, this.H);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(this.bitmap, 0, 0, this.W, this.H);
    const px = g.getImageData(0, 0, this.W, this.H).data;
    let transparent = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 200) transparent++;
    const n = this.W * this.H;
    if (transparent < n * 0.02 || transparent > n * 0.98) return null;
    const out = new Uint8Array(n);
    for (let i = 0, j = 3; i < n; i++, j += 4) out[i] = px[j];
    return out;
  }

  /** The working image as an encoded blob (what the AI helper sees). */
  workingBlob(): Promise<Blob> {
    if (!this.workBlob) {
      const c = new OffscreenCanvas(this.W, this.H);
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, this.W, this.H);
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.bitmap, 0, 0, this.W, this.H);
      this.workBlob = c.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
      this.workBlob.catch(() => (this.workBlob = null));
    }
    return this.workBlob;
  }

  get aiCacheKey(): string {
    return `${this.assetId}@${this.W}x${this.H}`;
  }

  isEmpty(): boolean {
    return isEmpty(this.mask);
  }

  // -------------------------------------------------------------------------
  // Change notification
  // -------------------------------------------------------------------------

  subscribe(fn: (r: DirtyRect | null) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Call after mutating the mask (rect = touched area, or 'all'); null = non-mask change. */
  changed(r: DirtyRect | null = 'all'): void {
    if (r) {
      this.version++;
      this.edited = true;
    }
    this.listeners.forEach((f) => f(r));
  }

  // -------------------------------------------------------------------------
  // Undo
  // -------------------------------------------------------------------------

  private snap(label: string): Step {
    const s = this.session;
    return {
      label,
      mask: deflateSync(this.mask.data, { level: 1 }),
      session: s ? { mode: s.mode, base: deflateSync(s.base, { level: 1 }), points: s.points.map((p) => ({ ...p })), box: s.box ? [...s.box] : null, text: s.text } : null,
    };
  }

  private restore(step: Step): void {
    this.mask.data.set(inflateSync(step.mask));
    const s = step.session;
    this.session = s ? { mode: s.mode, base: inflateSync(s.base), points: s.points, box: s.box, text: s.text, candidates: [], scores: [], chosen: 0 } : null;
    this.changed('all');
  }

  /** Records the current state as an undo step (call BEFORE modifying). */
  checkpoint(label: string): void {
    this.undoStack.push(this.snap(label));
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Drops the most recent checkpoint without restoring (e.g. a no-op stroke). */
  dropCheckpoint(): void {
    this.undoStack.pop();
  }

  /** Restores the most recent checkpoint and forgets it (failed AI call). */
  revertCheckpoint(): void {
    const s = this.undoStack.pop();
    if (s) this.restore(s);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  get undoLabel(): string | null {
    return this.undoStack[this.undoStack.length - 1]?.label ?? null;
  }
  get redoLabel(): string | null {
    return this.redoStack[this.redoStack.length - 1]?.label ?? null;
  }

  undo(): boolean {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.redoStack.push(this.snap(s.label));
    this.restore(s);
    return true;
  }

  redo(): boolean {
    const s = this.redoStack.pop();
    if (!s) return false;
    this.undoStack.push(this.snap(s.label));
    this.restore(s);
    return true;
  }

  // -------------------------------------------------------------------------
  // AI session
  // -------------------------------------------------------------------------

  startSession(mode: CombineMode): AiSession {
    this.session = { mode, base: this.mask.data.slice(), points: [], box: null, text: null, candidates: [], scores: [], chosen: 0 };
    return this.session;
  }

  endSession(): void {
    if (this.session) {
      this.session = null;
      this.changed(null);
    }
  }

  setCandidates(cands: Uint8Array[], scores: number[], chosen = 0): void {
    const s = this.session;
    if (!s) return;
    s.candidates = cands;
    s.scores = scores;
    s.chosen = Math.max(0, Math.min(cands.length - 1, chosen));
    this.recomposite();
  }

  // -------------------------------------------------------------------------
  // Subject prior (AI matting of the whole photo, fetched once and cached)
  // -------------------------------------------------------------------------

  private priorP: Promise<Uint8Array> | null = null;

  /**
   * The automatic "main subject" matte at working resolution (from the AI helper), cached per doc.
   * `fetch` performs the request; a failure is not cached.
   */
  subjectPrior(fetch: () => Promise<Uint8Array>): Promise<Uint8Array> {
    if (!this.priorP) {
      this.priorP = fetch();
      this.priorP.catch(() => (this.priorP = null));
    }
    return this.priorP;
  }

  choose(i: number): void {
    const s = this.session;
    if (!s || !s.candidates[i]) return;
    s.chosen = i;
    this.recomposite();
  }

  setSessionMode(mode: CombineMode): void {
    const s = this.session;
    if (!s) return;
    s.mode = mode;
    if (s.candidates.length) this.recomposite();
  }

  private recomposite(): void {
    const s = this.session;
    if (!s) return;
    const sel = s.candidates[s.chosen];
    if (sel) combine(this.mask.data, s.base, sel, s.mode);
    else this.mask.data.set(s.base);
    this.changed('all');
  }

  /** Applies a whole-image selection (matting, wand...) with a combine mode, as one undo step. */
  applySelection(sel: Uint8Array, mode: CombineMode, label: string): void {
    this.checkpoint(label);
    this.session = null;
    combine(this.mask.data, this.mask.data, sel, mode);
    this.changed('all');
  }
}
