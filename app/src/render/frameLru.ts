/**
 * The viewport's frame targets, as pure rules (unit-tested without GL, __tests__/frameLru.test.ts).
 *
 * WHOLE frames (S <= 1): a two-entry least-recently-used cache (touchLru). `item` is marked most recently used BEFORE
 * anything is evicted: the frame just created or requested is never the one disposed (it was: a new frame has used 0, so
 * it sorted last and was freed while it was being drawn into).
 *
 * The VIEW frame (S > 1, lane W2 of docs/ZOOM_TEXTURES.md): ONE persistent frame outside that cache. Its size comes from
 * viewFrameDims: bucketed to VIEW_FRAME_BUCKET px (so a resize or a zoom does not reallocate it every frame), grown at
 * once, shrunk only after VIEW_FRAME_SHRINK_MS of being too big, never above the pixel budget. Leaving view mode keeps the
 * view frame VIEW_FRAME_LINGER_MS (a zoom back above S = 1 finds it), then disposes it (viewFrameExpired); entering it keeps
 * the whole frames as long, the other way round. Both together only while there is room (Renderer.makeRoom).
 */
export function touchLru<T extends { used: number }>(list: T[], item: T, stamp: number, max: number): T[] {
  item.used = stamp;
  if (!list.includes(item)) list.push(item);
  if (list.length <= max) return [];
  list.sort((a, b) => b.used - a.used);
  return list.splice(max);
}

/** View frame sizes are rounded up to this (design 3.2: "size bucketed to 256 px"). */
export const VIEW_FRAME_BUCKET = 256;
/** A view frame bigger than its bucketed need is shrunk after it has been too big for this long (ms). */
export const VIEW_FRAME_SHRINK_MS = 5000;
/** After the last view-mode frame the view frame is disposed this much later (ms) unless view mode came back. */
export const VIEW_FRAME_LINGER_MS = 3000;

export interface FrameDims {
  w: number;
  h: number;
}

/**
 * The size to allocate for a need (multiples of `align`, area <= budget): the 256 px bucket when it fits the budget, per
 * axis falling back to the need itself rounded to `align` (the need is within the budget by construction, viewPlan).
 */
export function bucketDims(need: FrameDims, budgetPx: number, bucket = VIEW_FRAME_BUCKET, align = 64): FrameDims {
  const up = (v: number, a: number) => Math.ceil(v / a) * a;
  const bw = up(need.w, bucket);
  const bh = up(need.h, bucket);
  if (bw * bh <= budgetPx) return { w: bw, h: bh };
  const aw = up(need.w, align);
  const ah = up(need.h, align);
  if (bw * ah <= budgetPx) return { w: bw, h: ah };
  if (aw * bh <= budgetPx) return { w: aw, h: bh };
  return { w: aw, h: ah };
}

export interface ViewFrameDecision {
  /** The size the view frame must have now. */
  dims: FrameDims;
  /** True when the current frame (if any) must be replaced by one of `dims`. */
  realloc: boolean;
  /** Since when (ms) the frame has been bigger than needed (null: it is not), to carry into the next call. */
  oversizeSince: number | null;
}

/**
 * Keep, grow or shrink the view frame: keep it while it holds `need` (a pan or a small zoom never reallocates); grow at
 * once to the bucket of the need; shrink to that bucket only after it has been oversized for VIEW_FRAME_SHRINK_MS.
 */
export function viewFrameDims(cur: FrameDims | null, need: FrameDims, budgetPx: number, now: number, oversizeSince: number | null): ViewFrameDecision {
  const want = bucketDims(need, budgetPx);
  if (!cur || cur.w < need.w || cur.h < need.h || cur.w * cur.h > budgetPx) return { dims: want, realloc: true, oversizeSince: null };
  if (cur.w > want.w || cur.h > want.h) {
    const since = oversizeSince ?? now;
    if (now - since >= VIEW_FRAME_SHRINK_MS) return { dims: want, realloc: true, oversizeSince: null };
    return { dims: cur, realloc: false, oversizeSince: since };
  }
  return { dims: cur, realloc: false, oversizeSince: null };
}

/** True when the view frame, last used in view mode at `lastViewAt` (ms), is to be disposed at `now` (out of view mode). */
export function viewFrameExpired(lastViewAt: number, now: number, inViewMode: boolean): boolean {
  return !inViewMode && now - lastViewAt >= VIEW_FRAME_LINGER_MS;
}
