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
  /**
   * Text prompt that found several things: candidates[0] is the union ("all of them") and
   * candidates[1..] the single instances, which can be picked one, several or all.
   */
  union?: boolean;
  /** Picked instance indices (into candidates, >= 1); empty = all (the union). */
  picked?: number[];
  /** Instance labels (same order as candidates[1..]). */
  labels?: string[];
}

/**
 * A mask kept for undo: a plain copy at first (cheap, so a click is not held up by compression),
 * deflated a moment later when the page is idle (60 steps of a 2048² mask would be 240 MB raw).
 */
interface Packed {
  raw: Uint8Array | null;
  z: Uint8Array | null;
}

const packQueue: Packed[] = [];
let packScheduled = false;

function schedulePacking(): void {
  if (packScheduled) return;
  packScheduled = true;
  const idle = (globalThis as { requestIdleCallback?: (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const run = (deadline?: { timeRemaining(): number }) => {
    packScheduled = false;
    // a few per slice (each ~10-25 ms for 2048²): stop when the idle period is used up
    let n = 0;
    while (packQueue.length && (n === 0 || (deadline ? deadline.timeRemaining() > 12 : n < 2))) {
      const p = packQueue.shift()!;
      if (p.raw) {
        p.z = deflateSync(p.raw, { level: 1 });
        p.raw = null;
      }
      n++;
    }
    if (packQueue.length) schedulePacking();
  };
  if (idle) idle(run, { timeout: 1500 });
  else setTimeout(() => run(), 250);
}

function pack(data: Uint8Array): Packed {
  const p: Packed = { raw: data.slice(), z: null };
  packQueue.push(p);
  schedulePacking();
  return p;
}

function unpack(p: Packed): Uint8Array {
  return p.raw ?? inflateSync(p.z!);
}

interface SessionSnap {
  mode: CombineMode;
  base: Packed;
  points: AiPoint[];
  box: [number, number, number, number] | null;
  text: string | null;
}

interface Step {
  label: string;
  mask: Packed;
  session: SessionSnap | null;
  /** The kept items (shared: an item's mask is never changed once kept). */
  items: Uint8Array[];
  home: number | null;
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
  /**
   * Items kept so far ("Keep this, select another"): each becomes a piece of its own on the card, next to the current
   * selection. Working-res masks, never changed once kept (undo steps share them).
   */
  items: Uint8Array[] = [];
  /**
   * Where the current selection belongs among the items: it is a kept one that was taken up again to be changed, and it goes back between the
   * others there (0 = underneath them all). null = a new one: on top.
   */
  home: number | null = null;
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
      // (a JPEG has none, so nobody needs to look)
      const alpha = getAssetBlob(assetId)?.type === 'image/jpeg' ? null : doc.alphaMask();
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
  // Items (several pieces from one photo)
  // -------------------------------------------------------------------------

  /** The items with the current selection among them, in its place; without one, the items. */
  private withSelection(mask: Uint8Array): Uint8Array[] {
    if (this.isEmpty()) return this.items;
    const at = this.home ?? this.items.length;
    return [...this.items.slice(0, at), mask, ...this.items.slice(at)];
  }

  /** Keeps the current selection as an item (one that was taken up again: in its old place) and starts the next one empty. One undo step. */
  keepItem(): boolean {
    if (this.isEmpty()) return false;
    this.checkpoint('Keep item');
    this.session = null;
    this.items = this.withSelection(this.mask.data.slice());
    this.home = null;
    this.mask.data.fill(0);
    this.changed('all');
    return true;
  }

  /** Item i becomes the selection to change; what was selected (if anything) is kept as an item where it belongs. */
  editItem(i: number): void {
    const it = this.items[i];
    if (!it) return;
    this.checkpoint('Change item');
    this.session = null;
    const all = this.withSelection(this.mask.data.slice());
    this.home = all.indexOf(it);
    this.items = all.filter((x) => x !== it);
    this.mask.data.set(it);
    this.changed('all');
  }

  /** The number of item i among all pieces, from underneath, 1 the first: a piece that is being changed keeps its number free. */
  numberOf(i: number): number {
    return i + 1 + (this.home !== null && i >= this.home && !this.isEmpty() ? 1 : 0);
  }

  removeItem(i: number): void {
    if (!this.items[i]) return;
    this.checkpoint('Remove item');
    this.items = this.items.filter((_, j) => j !== i);
    if (this.home !== null && i < this.home) this.home--;
    this.changed('all');
  }

  /** Item `from` goes to place `to` (0 = underneath; the last one lies on top). The selection is left as it is. */
  moveItem(from: number, to: number): void {
    const it = this.items[from];
    if (!it || to === from || to < 0 || to >= this.items.length) return;
    this.checkpoint('Reorder pieces');
    const items = this.items.filter((_, j) => j !== from);
    items.splice(to, 0, it);
    this.items = items;
    // (the piece that is being changed stays between the same two; one that was moved past it is past it)
    if (this.home !== null) {
      const gap = this.home - (from < this.home ? 1 : 0);
      this.home = to < gap || (to === gap && to < from) ? gap + 1 : gap;
    }
    this.changed('all');
  }

  /** What "Cut out" makes, from underneath to on top: the kept items and the current selection when there is one. */
  pieces(): Uint8Array[] {
    return this.withSelection(this.mask.data);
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
      mask: pack(this.mask.data),
      session: s ? { mode: s.mode, base: pack(s.base), points: s.points.map((p) => ({ ...p })), box: s.box ? [...s.box] : null, text: s.text } : null,
      items: this.items,
      home: this.home,
    };
  }

  private restore(step: Step): void {
    this.mask.data.set(unpack(step.mask));
    const s = step.session;
    this.session = s ? { mode: s.mode, base: unpack(s.base).slice(), points: s.points, box: s.box, text: s.text, candidates: [], scores: [], chosen: 0 } : null;
    this.items = step.items;
    this.home = step.home;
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

  setCandidates(cands: Uint8Array[], scores: number[], chosen = 0, opts: { union?: boolean; labels?: string[] } = {}): void {
    const s = this.session;
    if (!s) return;
    s.candidates = cands;
    s.scores = scores;
    s.chosen = Math.max(0, Math.min(cands.length - 1, chosen));
    s.union = !!opts.union && cands.length > 2;
    s.picked = [];
    s.labels = opts.labels;
    this.recomposite();
  }

  /**
   * Instance picking for a union session: from "all", a click picks just that one; further clicks
   * add / remove instances; removing the last one (or `i` = 0) goes back to all of them.
   */
  toggleInstance(i: number): void {
    const s = this.session;
    if (!s || !s.union || !s.candidates[i]) return;
    if (i === 0) s.picked = [];
    else {
      const p = new Set(s.picked ?? []);
      if (p.has(i)) p.delete(i);
      else p.add(i);
      // every instance picked = all of them
      s.picked = p.size >= s.candidates.length - 1 ? [] : [...p].sort((a, b) => a - b);
    }
    s.chosen = 0;
    this.recomposite();
  }

  /** Whether instance `i` is part of the current selection (union sessions). */
  isPicked(i: number): boolean {
    const s = this.session;
    if (!s?.union) return s?.chosen === i;
    const p = s.picked ?? [];
    return i === 0 ? p.length === 0 : p.length === 0 || p.includes(i);
  }

  // -------------------------------------------------------------------------
  // Subject prior (AI matting of the whole photo, fetched once and cached)
  // -------------------------------------------------------------------------

  private priorP: Promise<Uint8Array> | null = null;
  /** The subject matte once it is there (the hover preview picks with it, without waiting). */
  priorNow: Uint8Array | null = null;

  /**
   * The automatic "main subject" matte at working resolution (from the AI helper), cached per doc.
   * `fetch` performs the request; a failure is not cached.
   */
  subjectPrior(fetch: () => Promise<Uint8Array>): Promise<Uint8Array> {
    if (!this.priorP) {
      const p = (this.priorP = fetch());
      p.then((v) => this.priorP === p && (this.priorNow = v), () => this.priorP === p && (this.priorP = null));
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
    let sel = s.candidates[s.chosen];
    if (s.union && s.picked?.length) {
      // union of the picked instances
      sel = new Uint8Array(s.candidates[0].length);
      for (const i of s.picked) {
        const c = s.candidates[i];
        if (!c) continue;
        for (let k = 0; k < sel.length; k++) if (c[k] > sel[k]) sel[k] = c[k];
      }
    }
    if (sel) combine(this.mask.data, s.base, sel, s.mode);
    else this.mask.data.set(s.base);
    this.changed('all');
  }

  /**
   * Applies a whole-image selection (matting, wand...) with a combine mode, as one undo step.
   * @param selBox bounding box of `sel` (pixels >= 128) if known: adding / subtracting only touches
   * that area, so only it is redrawn (a wand click on a 2048² picture no longer repaints the whole
   * overlay); null = nothing selected, which then changes nothing (no undo step, the redo history
   * and a running AI session are kept).
   */
  applySelection(sel: Uint8Array, mode: CombineMode, label: string, selBox?: Rect | null): void {
    const local = selBox !== undefined && (mode === 'add' || mode === 'subtract');
    if (local && !selBox) return;
    this.checkpoint(label);
    this.session = null;
    combine(this.mask.data, this.mask.data, sel, mode);
    this.changed(local ? selBox! : 'all');
  }
}
