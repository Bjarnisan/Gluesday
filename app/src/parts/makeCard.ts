/**
 * "Make a card from a photo", the making part (docs/AUTO_CARD.md): a new card of the photo's shape with the photo printed on it,
 * and the chosen parts cut from a second print of the same photo and glued back where they were, the farthest first.
 */
import { resampleMask, maskBBox } from '../ai/maskOps';
import { maskToPngBlob, putAsset } from '../assets/assetStore';
import { framingOf, pictureRect } from '../model/cardFraming';
import { createImageLayer } from '../model/factory';
import { WHOLE_PHOTO } from '../model/photoCard';
import { DEFAULT_STYLE_ID } from '../model/styles';
import type { AssetMeta, ImageLayer, Project } from '../model/types';
import { photoName } from '../project/photos';
import { placeByHand } from '../state/placeByHand';
import { useStore } from '../state/store';
import { planPlacement } from '../ui/ai/mat/placement';
import type { MatDoc } from '../ui/ai/mat/MatDoc';
import { startNewCard } from '../ui/dialogs/NewProjectDialog';
import type { Found, FoundPart } from './find';
import { backToFront } from './order';

/**
 * Two prints of one photo, from the same printer: the card and the pieces are the same paper and printed equally well, or the
 * pieces come out paler (or, at Daycare, striped) on a card that is not.
 */
const PRINT_PAPER = 'matte-photo';

/**
 * Cut just inside the outline, so no strip of the background comes along (owner: "cut closer to the subjects"); where the scissors stray
 * outside all the same, the subject's own colours are printed instead of what was behind it ("replace the boarder").
 */
const CLOSE_CUT = { marginMm: -0.2, marginFill: 'subject' } as const;

/** The parts from the first glued on to the one on top. */
export function gluedInOrder(found: Found, parts: readonly FoundPart[]): FoundPart[] {
  return backToFront({ ...found.small, masks: parts.map((p) => p.small) }).map((i) => parts[i]);
}

/** Where a piece with this outline lies on the card so that it covers the very same place in the photo. */
export function placedAsInPhoto(project: Project, photo: AssetMeta, maskId: string, box: { x0: number; y0: number; x1: number; y1: number }, name: string): ImageLayer {
  const { widthPx: W, heightPx: H } = project.canvas;
  const r = pictureRect(photo.width, photo.height, W, H, framingOf(project.background));
  const sourceScale = r.w / photo.width;
  const doc = { k: 1, srcW: photo.width, srcH: photo.height } as MatDoc;
  const { crop } = planPlacement(project, doc, box, 0, { sourceScale, transform: { scale: 1 } } as ImageLayer);
  const layer = createImageLayer(project, { sourceAssetId: photo.id, maskAssetId: maskId, crop, name });
  layer.look = { ...layer.look, cut: { ...layer.look.cut, ...CLOSE_CUT }, paper: { ...layer.look.paper, type: PRINT_PAPER, printMode: 'photo', printFaults: 0 } };
  layer.sourceScale = sourceScale;
  // (straight: how crooked it is glued is the skill's, placeByHand)
  layer.transform = { ...layer.transform, rotation: 0, x: r.x + (crop.x + crop.w / 2) * sourceScale, y: r.y + (crop.y + crop.h / 2) * sourceScale };
  return layer;
}

/** False: the person kept the card they had. */
export async function makeCard(found: Found, chosen: readonly FoundPart[], skill: number, longSideMm: number): Promise<boolean> {
  const parts = gluedInOrder(found, chosen);
  const name = photoName(found.file.name, 'Card from a photo');
  // (the outlines first: once the new card is there the pieces follow at once)
  const cut = [];
  for (const p of parts) {
    const mask = resampleMask(p.fine(), found.width, found.height), box = maskBBox(mask);
    if (box) cut.push({ name: p.name, box, png: await maskToPngBlob(mask) });
  }
  const photo = { file: found.file, imgW: found.width, imgH: found.height, crop: { ...WHOLE_PHOTO }, longSideMm };
  if (!(await startNewCard({ name, styleId: DEFAULT_STYLE_ID, presetId: '5x7-portrait', themeId: null, paperId: PRINT_PAPER, photo }))) return false;
  const st = useStore.getState();
  const id = st.project.background.imageAssetId, meta = id ? st.project.assets[id] : null;
  if (!meta) return true; // (the photo could not be printed: startNewCard has said so)
  // (glued on, not laid down loose as on other new cards: this one is finished)
  const { dryStart: _, ...defaults } = st.project.pieceDefaults ?? {};
  const project: Project = { ...st.project, pieceDefaults: { ...defaults, skill: Math.round(skill * 100) / 100 } };
  const masks: AssetMeta[] = [], layers: ImageLayer[] = [];
  for (const c of cut) {
    const m = await putAsset(c.png, 'mask', `${name} ${c.name}.png`, { parentId: meta.id });
    masks.push(m);
    layers.push(placeByHand(placedAsInPhoto(project, meta, m.id, c.box, c.name), project));
  }
  st.updateProject(
    (d) => {
      d.pieceDefaults = project.pieceDefaults;
      d.background.paper.printMode = 'photo';
      for (const m of masks) d.assets[m.id] = m;
      d.layers.push(...layers);
    },
    { label: 'Make a card from a photo' },
  );
  // the card starts here
  useStore.setState({ past: [], future: [] });
  useStore.getState().setUi({ status: `Your card is ready: ${layers.length} ${layers.length === 1 ? 'piece' : 'pieces'} cut from the photo and glued back on. Move, change or remove any of them.` });
  return true;
}
