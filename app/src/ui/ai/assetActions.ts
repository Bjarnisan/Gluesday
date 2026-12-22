/** Project-level asset actions shared by the generator and the assets panel. OWNER: AI frontend agent. */
import { getAssetMeta, putAsset } from '../../assets/assetStore';
import type { AssetMeta, Background, ID, PaperTypeId, RGB } from '../../model/types';
import { getPaperType } from '../../model/papers';
import { DEFAULT_FRAMING, writeFraming } from '../../model/cardFraming';
import { getStyle } from '../../model/styles';
import { useStore } from '../../state/store';
import type { GeneratedImage } from '../../ai/client';
import { layersUsing } from './sources';

/** Stores a generated picture (+ its cut-out mask) and registers both in the project. */
export async function addGeneratedAsset(img: GeneratedImage, name: string, prompt: string): Promise<{ image: AssetMeta; mask: AssetMeta | null }> {
  const image = await putAsset(img.image, 'generated', `${name}.png`, { prompt });
  const mask = img.mask ? await putAsset(img.mask, 'mask', `${name} mask.png`, { parentId: image.id }) : null;
  useStore.getState().updateProject(
    (d) => {
      d.assets[image.id] = image;
      if (mask) d.assets[mask.id] = mask;
    },
    { label: `Add ${name}` },
  );
  return { image, mask };
}

/**
 * The cut-out mask the generator made for an AI picture (the oldest mask stored with it; later ones
 * are the masks of pieces cut from it), so "Cut out" in the Assets panel starts from the AI's
 * selection instead of an empty mat. Null for photos (they get cut in different ways each time).
 */
export function aiMaskOf(project: { assets: Record<ID, AssetMeta> }, assetId: ID): ID | null {
  const a = project.assets[assetId];
  if (!a || a.kind !== 'generated') return null;
  let best: AssetMeta | null = null;
  for (const m of Object.values(project.assets)) {
    if (m.kind !== 'mask' || m.parentId !== assetId) continue;
    if (!best || (m.createdAt ?? 0) < (best.createdAt ?? 0)) best = m;
  }
  return best?.id ?? null;
}

/** Coloured, dyed-through papers nobody would run through a printer for a full-bleed picture. */
const UNPRINTABLE: ReadonlySet<PaperTypeId> = new Set<PaperTypeId>(['construction', 'tissue', 'crepe', 'wrapping', 'glitter', 'foil']);

function lightness(hex: RGB): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return 1;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

interface PaperRef {
  type: PaperTypeId;
  tint: RGB | null;
}
/** The card paper before a background picture made us switch it to printable white card. */
export interface PaperSwap {
  from: PaperRef;
  to: PaperRef;
}

/**
 * The swap is remembered IN the project (`background.paperBeforePicture`), so it follows undo/redo
 * and survives save + reopen (the project loader keeps unknown keys). Not in model/types.ts yet:
 * typed locally until the model owner adds `paperBeforePicture?: PaperSwap | null` to Background.
 */
type BackgroundWithSwap = Background & { paperBeforePicture?: PaperSwap | null };

const samePaper = (a: PaperRef, b: PaperRef): boolean => a.type === b.type && (a.tint ?? null) === (b.tint ?? null);

function validSwap(v: unknown): PaperSwap | null {
  const s = v as PaperSwap | null | undefined;
  const ok = (p: PaperRef | undefined) => !!p && typeof p.type === 'string' && (p.tint === null || typeof p.tint === 'string');
  return s && ok(s.from) && ok(s.to) ? { from: { type: s.from.type, tint: s.from.tint ?? null }, to: { type: s.to.type, tint: s.to.tint ?? null } } : null;
}

/** Whether a picture printed on this paper would come out too dark (and which way we'd fix it). */
function needsSwap(paper: PaperRef): { swapType: boolean; darkTint: boolean } {
  return { swapType: UNPRINTABLE.has(paper.type), darkTint: !!paper.tint && lightness(paper.tint) < 0.72 };
}

/** The paper the swap would turn `paper` into. */
function swappedTo(paper: PaperRef): PaperRef {
  return { type: UNPRINTABLE.has(paper.type) ? 'cardstock' : paper.type, tint: null };
}

/**
 * Remembered swap for this background — or, for projects from before it was remembered, the
 * style's own card paper when that is exactly what a swap would have replaced with the current one.
 */
export function paperSwapOf(bg: Background, styleId?: string): PaperSwap | null {
  const memo = (bg as BackgroundWithSwap).paperBeforePicture;
  // null = known: the picture went on the card's own paper (nothing to put back)
  if (memo !== undefined) return validSwap(memo);
  if (!styleId || !bg.imageAssetId) return null;
  try {
    const sp = getStyle(styleId).background?.paper;
    if (!sp) return null;
    const from = { type: sp.type, tint: sp.tint ?? null };
    const n = needsSwap(from);
    if ((n.swapType || n.darkTint) && samePaper(swappedTo(from), bg.paper)) return { from, to: swappedTo(from) };
  } catch {
    /* unknown style */
  }
  return null;
}

/** Puts back the card paper a background picture made us replace (if nobody changed it since). */
function restoreSwappedPaper(bg: BackgroundWithSwap, styleId: string | undefined): boolean {
  const s = paperSwapOf(bg, styleId); // before imageAssetId is cleared (the style fallback needs it)
  delete bg.paperBeforePicture;
  if (!s || !samePaper(bg.paper, s.to)) return false;
  bg.paper.type = s.from.type;
  bg.paper.tint = s.from.tint;
  return true;
}

/**
 * Prints a picture full-bleed on the card base (or clears it with null).
 *
 * A picture printed on dark-blue or green construction card comes out almost black (the renderer
 * multiplies the print with the paper, as real ink does), so when the card is a dark tint or a
 * dyed-through coloured paper it is switched to plain white card — as a person would print it.
 * Clearing the picture again restores the previous card. Returns a short note for the UI (or null).
 */
export function setCardBackground(assetId: ID | null): string | null {
  const st = useStore.getState();
  const p = st.project;
  const bp = p.background.paper;
  let note: string | null = null;
  st.updateProject(
    (d) => {
      const bg = d.background as BackgroundWithSwap;
      const paper = bg.paper;
      if (assetId) {
        const { swapType, darkTint } = needsSwap(paper);
        if (swapType || darkTint) {
          const from = { type: bp.type, tint: bp.tint ?? null };
          const to = swappedTo(from);
          paper.tint = to.tint;
          paper.type = to.type;
          bg.paperBeforePicture = { from, to };
          note = `Printed on white ${getPaperType(paper.type).name.toLowerCase()} — a picture on ${swapType ? getPaperType(bp.type).name.toLowerCase() : 'dark card'} would come out nearly black.`;
        } else {
          // another picture on the already-swapped card keeps the memory; on any other paper
          // (the card's own, or one the user picked since) there is nothing to put back later
          const prev = bg.imageAssetId ? paperSwapOf(bg, d.styleId) : null;
          bg.paperBeforePicture = prev && samePaper(prev.to, paper) ? prev : null;
        }
        if (bg.imageAssetId !== assetId) writeFraming(bg, DEFAULT_FRAMING); // a new picture starts centred and just covering
        bg.imageAssetId = assetId;
      } else {
        if (restoreSwappedPaper(bg, d.styleId)) note = 'The card is back to its own colour.';
        bg.imageAssetId = null;
        writeFraming(bg, DEFAULT_FRAMING);
      }
    },
    { label: assetId ? 'Picture as card background' : 'Remove card background picture' },
  );
  const name = assetId ? (getAssetMeta(assetId)?.name ?? p.assets[assetId]?.name ?? 'The picture').replace(/\.(png|jpe?g|webp)$/i, '') : '';
  st.setUi({ status: assetId ? `“${name}” is now printed on the card.${note ? ' ' + note : ''}` : `Card background picture removed.${note ? ' ' + note : ''}` });
  return note;
}

/**
 * Removes a picture from the project's library together with its masks; also deletes the
 * layers that use it when `withLayers` is set. One undo step; the bytes stay in memory so undo works.
 */
export function removePictureAsset(assetId: ID, withLayers: boolean): void {
  const st = useStore.getState();
  const using = layersUsing(st.project, assetId);
  if (using.length && !withLayers) return;
  st.updateProject(
    (d) => {
      if (withLayers) d.layers = d.layers.filter((l) => !using.includes(l.id));
      // the other pages of a card that opens: their pieces and printed pictures go with it too
      for (const page of Object.values(d.opening?.parked ?? {})) {
        if (withLayers) page.layers = page.layers.filter((l) => !using.includes(l.id));
        if (page.face.imageAssetId === assetId) page.face.imageAssetId = null;
      }
      for (const [id, a] of Object.entries(d.assets)) if (id === assetId || a.parentId === assetId) delete d.assets[id];
      if (d.background.imageAssetId === assetId) {
        restoreSwappedPaper(d.background as BackgroundWithSwap, d.styleId);
        d.background.imageAssetId = null;
        writeFraming(d.background, DEFAULT_FRAMING);
      }
      d.referenceAssetIds = d.referenceAssetIds.filter((x) => x !== assetId);
    },
    { label: using.length ? `Remove picture and ${using.length} cut-out${using.length > 1 ? 's' : ''}` : 'Remove picture' },
  );
  if (using.length) st.select(st.selection.filter((s) => !using.includes(s)));
}
