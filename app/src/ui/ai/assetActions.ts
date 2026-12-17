/** Project-level asset actions shared by the generator and the assets panel. OWNER: AI frontend agent. */
import { getAssetMeta, putAsset } from '../../assets/assetStore';
import type { AssetMeta, ID, PaperTypeId, RGB } from '../../model/types';
import { getPaperType } from '../../model/papers';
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

/** Coloured, dyed-through papers nobody would run through a printer for a full-bleed picture. */
const UNPRINTABLE: ReadonlySet<PaperTypeId> = new Set<PaperTypeId>(['construction', 'tissue', 'wrapping', 'glitter', 'foil']);

function lightness(hex: RGB): number {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return 1;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** What the card paper was before a picture made us switch it to printable card (per project, this session). */
const swappedPaper = new Map<ID, { from: { type: PaperTypeId; tint: RGB | null }; to: { type: PaperTypeId; tint: RGB | null } }>();

/** Puts back the card paper a background picture made us replace (if nobody changed it since). */
function restoreSwappedPaper(paper: { type: PaperTypeId; tint: RGB | null }, projectId: ID): boolean {
  const s = swappedPaper.get(projectId);
  swappedPaper.delete(projectId);
  if (!s || paper.type !== s.to.type || paper.tint !== s.to.tint) return false;
  paper.type = s.from.type;
  paper.tint = s.from.tint;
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
      d.background.imageAssetId = assetId;
      const paper = d.background.paper;
      if (assetId) {
        const swapType = UNPRINTABLE.has(paper.type);
        const darkTint = !!paper.tint && lightness(paper.tint) < 0.72;
        if (swapType || darkTint) {
          const prev = swappedPaper.get(p.id);
          const from = prev && prev.to.type === paper.type && prev.to.tint === paper.tint ? prev.from : { type: bp.type, tint: bp.tint };
          paper.tint = null;
          if (swapType) paper.type = 'cardstock';
          swappedPaper.set(p.id, { from, to: { type: paper.type, tint: null } });
          note = `Printed on white ${getPaperType(paper.type).name.toLowerCase()} — a picture on ${swapType ? getPaperType(bp.type).name.toLowerCase() : 'dark card'} would come out nearly black.`;
        }
      } else if (restoreSwappedPaper(paper, p.id)) {
        note = 'The card is back to its own colour.';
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
      for (const [id, a] of Object.entries(d.assets)) if (id === assetId || a.parentId === assetId) delete d.assets[id];
      if (d.background.imageAssetId === assetId) {
        d.background.imageAssetId = null;
        restoreSwappedPaper(d.background.paper, d.id);
      }
      d.referenceAssetIds = d.referenceAssetIds.filter((x) => x !== assetId);
    },
    { label: using.length ? `Remove picture and ${using.length} cut-out${using.length > 1 ? 's' : ''}` : 'Remove picture' },
  );
  if (using.length) st.select(st.selection.filter((s) => !using.includes(s)));
}
