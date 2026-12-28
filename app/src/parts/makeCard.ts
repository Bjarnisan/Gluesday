/**
 * "Make a card from a photo", the making part (docs/AUTO_CARD.md): a new card of the photo's shape with the photo printed on it,
 * and the chosen parts ripped from a second print of it and glued back where they were, the farthest first. Where the photo could be
 * taken apart (apart.ts), what lies under another piece is whole, and the card shows what was behind them all.
 */
import { resampleMask, maskBBox } from '../ai/maskOps';
import { imageSize, maskToPngBlob, putAsset } from '../assets/assetStore';
import { framingOf, pictureRect } from '../model/cardFraming';
import { CUT_TOOLS } from '../model/cutTools';
import { createImageLayer } from '../model/factory';
import { WHOLE_PHOTO } from '../model/photoCard';
import { DEFAULT_STYLE_ID } from '../model/styles';
import type { AssetMeta, CutToolId, ImageLayer, Project } from '../model/types';
import { photoName } from '../project/photos';
import { placeByHand } from '../state/placeByHand';
import { useStore } from '../state/store';
import { planPlacement } from '../ui/ai/mat/placement';
import type { MatDoc } from '../ui/ai/mat/MatDoc';
import { startNewCard } from '../ui/dialogs/NewProjectDialog';
import { hashSeed, Rng } from '../util/random';
import type { Apart } from './apart';
import type { Found, FoundPart } from './find';
import { gluedInOrder } from './order';

/**
 * Two prints of one photo, from the same printer: the card and the pieces are the same paper and printed equally well, or the
 * pieces come out paler (or, at Daycare, striped) on a card that is not.
 */
const PRINT_PAPER = 'matte-photo';

/**
 * How far outside the outline (mm) each tool goes. Where a hand strays outside, the subject's own colours are printed (owner, 26 Dec: "replace
 * the boarder"), never what was behind it. Ripped is what a card starts with ("it's better to rip than cut out since rip boarder makes it
 * clearer that it's a cutout"), right along the outline: an even white border of 1.2 mm looks like a sticker, and 1.6 mm further out the
 * colours become a smear. Scissors and knives go just inside the line ("cut closer to the subjects"); what eats into the paper, or folds
 * it back, needs some of it.
 */
const OUTSIDE_MM: Record<CutToolId, number> = { torn: 0, scissors: -0.2, knife: -0.2, laser: -0.2, pinking: 0.8, deckle: 0.8, burned: 2.5, folded: 0.6 };
export const START_TOOL: CutToolId = 'torn';

/**
 * Paper left round each piece, and how far each is glued from where it was (mm, on the card). The owner, 27 Dec: "Can you give the cut outs
 * some margin/boarder? And offset them randomly a tiny bit from original position". The margin is white paper: "When the boarder is the
 * background it doesn't [look] like something cut out from a different photo".
 */
export interface Loose {
  marginMm: number;
  asideMm: number;
}
export const START_LOOSE: Loose = { marginMm: 0.75, asideMm: 1.5 };
export const MOST_MARGIN_MM = 4;
export const MOST_ASIDE_MM = 5;

const KEPT = 'gluesday:photo-card';
/** How the last card was made: the next one starts the same way. */
export function rememberMade(tool: CutToolId, loose: Loose): void {
  try {
    localStorage.setItem(KEPT, JSON.stringify({ tool, ...loose }));
  } catch {
    /* storage blocked: the next one starts as usual */
  }
}
export function lastMade(): { tool: CutToolId; loose: Loose } {
  let k: Record<string, unknown> = {};
  try {
    k = (JSON.parse(localStorage.getItem(KEPT) ?? '{}') as typeof k | null) ?? {};
  } catch {
    /* blocked, or not ours */
  }
  const mm = (v: unknown, most: number, usual: number): number => (typeof v === 'number' && v >= 0 && v <= most ? v : usual);
  return {
    tool: CUT_TOOLS.find((t) => t.id === k.tool)?.id ?? START_TOOL,
    loose: { marginMm: mm(k.marginMm, MOST_MARGIN_MM, START_LOOSE.marginMm), asideMm: mm(k.asideMm, MOST_ASIDE_MM, START_LOOSE.asideMm) },
  };
}

/** Where the i-th piece lands beside its place (mm): any way, never so near that it could be taken for in place. The window shows the same. */
export function asideOf(i: number, mm: number): { x: number; y: number } {
  const rng = new Rng(hashSeed(i, 'aside')), way = 2 * Math.PI * rng.float(), far = mm * (0.6 + 0.4 * rng.float());
  return { x: far * Math.cos(way), y: far * Math.sin(way) };
}

/** Where a piece with this outline lies on the card so that it covers the very same place in the photo. */
export function placedAsInPhoto(project: Project, photo: AssetMeta, maskId: string, box: { x0: number; y0: number; x1: number; y1: number }, name: string, tool: CutToolId = START_TOOL, marginMm = 0): ImageLayer {
  const { widthPx: W, heightPx: H } = project.canvas;
  const r = pictureRect(photo.width, photo.height, W, H, framingOf(project.background));
  const sourceScale = r.w / photo.width;
  const doc = { k: 1, srcW: photo.width, srcH: photo.height } as MatDoc;
  const { crop } = planPlacement(project, doc, box, marginMm, { sourceScale, transform: { scale: 1 } } as ImageLayer);
  const layer = createImageLayer(project, { sourceAssetId: photo.id, maskAssetId: maskId, crop, name });
  layer.look = { ...layer.look, cut: { ...layer.look.cut, tool, marginMm: OUTSIDE_MM[tool] + marginMm, marginFill: marginMm > 0 ? 'white' : 'subject' }, paper: { ...layer.look.paper, type: PRINT_PAPER, printMode: 'photo', printFaults: 0 } };
  layer.sourceScale = sourceScale;
  // (straight: how crooked it is glued is the skill's, placeByHand)
  layer.transform = { ...layer.transform, rotation: 0, x: r.x + (crop.x + crop.w / 2) * sourceScale, y: r.y + (crop.y + crop.h / 2) * sourceScale };
  return layer;
}

/** False: the person kept the card they had. `apart` null: this computer cannot take a photo apart, so the photo itself is behind the pieces. */
export async function makeCard(found: Found, chosen: readonly FoundPart[], skill: number, longSideMm: number, apart: Apart | null = null, tool: CutToolId = START_TOOL, loose: Loose = START_LOOSE): Promise<boolean> {
  const parts = gluedInOrder(found, chosen);
  const name = photoName(found.file.name, 'Card from a photo');
  // (the outlines first: once the new card is there the pieces follow at once)
  const cut = [];
  const sizes = new Map<Blob, { width: number; height: number }>([[found.file, found]]);
  const sizeOf = async (b: Blob) => {
    if (!sizes.has(b)) sizes.set(b, await imageSize(b));
    return sizes.get(b)!;
  };
  for (const [i, p] of parts.entries()) {
    const { from, mask: m } = apart?.whole.get(p) ?? { from: found.file, mask: p.fine() };
    const { width, height } = await sizeOf(from), mask = resampleMask(m, width, height), box = maskBBox(mask);
    if (box) cut.push({ aside: asideOf(i, loose.asideMm), name: p.name, box, from, png: await maskToPngBlob(mask) });
  }
  const back = apart ? await sizeOf(apart.behind) : found;
  const photo = { file: apart ? new File([apart.behind], `${name} without the pieces.jpg`, { type: apart.behind.type }) : found.file, imgW: back.width, imgH: back.height, crop: { ...WHOLE_PHOTO }, longSideMm };
  if (!(await startNewCard({ name, styleId: DEFAULT_STYLE_ID, presetId: '5x7-portrait', themeId: null, paperId: PRINT_PAPER, photo }))) return false;
  const st = useStore.getState();
  const id = st.project.background.imageAssetId, meta = id ? st.project.assets[id] : null;
  if (!meta) return true; // (the photo could not be printed: startNewCard has said so)
  // (glued on, not laid down loose as on other new cards: this one is finished)
  const { dryStart: _, ...defaults } = st.project.pieceDefaults ?? {};
  const project: Project = { ...st.project, pieceDefaults: { ...defaults, skill: Math.round(skill * 100) / 100 } };
  const added: AssetMeta[] = [], layers: ImageLayer[] = [];
  const prints = new Map<Blob, AssetMeta>(apart ? [] : [[found.file, meta]]);
  for (const c of cut) {
    let print = prints.get(c.from);
    if (!print) {
      print = await putAsset(c.from, 'source', c.from === found.file ? found.file.name : `${name} ${prints.size + 1}.jpg`);
      prints.set(c.from, print);
      added.push(print);
    }
    const m = await putAsset(c.png, 'mask', `${name} ${c.name}.png`, { parentId: print.id });
    added.push(m);
    const layer = placedAsInPhoto(project, print, m.id, c.box, c.name, tool, loose.marginMm), k = project.canvas.dpi / 25.4;
    layer.transform = { ...layer.transform, x: layer.transform.x + c.aside.x * k, y: layer.transform.y + c.aside.y * k };
    layers.push(placeByHand(layer, project));
  }
  st.updateProject(
    (d) => {
      d.pieceDefaults = project.pieceDefaults;
      d.background.paper.printMode = 'photo';
      for (const m of added) d.assets[m.id] = m;
      d.layers.push(...layers);
    },
    { label: 'Make a card from a photo' },
  );
  // the card starts here
  useStore.setState({ past: [], future: [] });
  useStore.getState().setUi({ status: `Your card is ready: ${layers.length} ${layers.length === 1 ? 'piece' : 'pieces'} ${tool === 'torn' ? 'ripped' : 'cut'} from the photo and glued back on. Move, change or remove any of them.` });
  return true;
}
