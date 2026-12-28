/**
 * "Cut it out & place on card": turns the cutting-mat selection into a mask asset and an image
 * layer (new), or updates an existing layer's mask/crop (re-cut). OWNER: AI frontend agent.
 */
import { placeByHand } from '../../../state/placeByHand';
import { getAssetMeta, maskToPngBlob, putAsset } from '../../../assets/assetStore';
import type { AssetMeta, ImageLayer, LookOverrides, PieceLook, Project } from '../../../model/types';
import { createImageLayer } from '../../../model/factory';
import { resolveLook, type LookProjectInput } from '../../../model/look';
import { useStore } from '../../../state/store';
import { maskBBox, resampleMask, type Mask, type Rect } from '../../../ai/maskOps';
import type { MatDoc } from './MatDoc';
import { planPlacement } from './placement';

/** The quick look controls on the mat (subset of PieceLook the mat edits). */
export interface MatLook {
  tool: PieceLook['cut']['tool'];
  skill: number;
  marginMm: number;
  paper: PieceLook['paper']['type'];
}

export const MAT_LOOK_FIELDS: { section: 'cut' | 'paper'; field: string; key: keyof MatLook }[] = [
  { section: 'cut', field: 'tool', key: 'tool' },
  { section: 'cut', field: 'skill', key: 'skill' },
  { section: 'cut', field: 'marginMm', key: 'marginMm' },
  { section: 'paper', field: 'type', key: 'paper' },
];

/**
 * What a picture gets without overrides of its own: the style's look plus the project's piece defaults (skill, attachment).
 * Pass the whole project (or at least styleId and pieceDefaults) so the defaults flow; a bare style id is the older form
 * and ignores them (the cutting mat's calls are to be moved to the project: see resolveLookCallers.test.ts).
 */
export function styleImageLook(project: string | LookProjectInput, seed: number): PieceLook {
  return resolveLook(asLookProject(project), { kind: 'image', look: {}, seed });
}

function asLookProject(p: string | LookProjectInput): LookProjectInput {
  return typeof p === 'string' ? { styleId: p } : p;
}

export function matLookFrom(look: PieceLook): MatLook {
  return { tool: look.cut.tool, skill: look.cut.skill, marginMm: look.cut.marginMm, paper: look.paper.type };
}

/** Applies the mat controls onto a layer's overrides: set when different from the style, removed when equal. */
export function mergeOverrides(existing: LookOverrides, mat: MatLook, styleLook: PieceLook): LookOverrides {
  const out: LookOverrides = { cut: { ...(existing.cut ?? {}) }, paper: { ...(existing.paper ?? {}) }, glue: existing.glue ? { ...existing.glue } : undefined };
  for (const f of MAT_LOOK_FIELDS) {
    const v = mat[f.key];
    const def = (styleLook[f.section] as unknown as Record<string, unknown>)[f.field];
    const sec = out[f.section] as Record<string, unknown>;
    const same = typeof v === 'number' && typeof def === 'number' ? Math.abs(v - def) < 1e-6 : v === def;
    if (same) delete sec[f.field];
    else sec[f.field] = v;
  }
  if (out.cut && !Object.keys(out.cut).length) delete out.cut;
  if (out.paper && !Object.keys(out.paper).length) delete out.paper;
  if (!out.glue) delete out.glue;
  return out;
}

/** The look the layer will end up with (style → per-kind → project defaults → overrides). */
export function effectiveLook(project: string | LookProjectInput, overrides: LookOverrides, seed: number): PieceLook {
  return resolveLook(asLookProject(project), { kind: 'image', look: overrides, seed });
}

async function fullResMask(doc: MatDoc, mask: Mask = doc.mask): Promise<Blob> {
  const full = doc.k === 1 ? mask : resampleMask(mask, doc.srcW, doc.srcH);
  return maskToPngBlob(full);
}

export interface CommitArgs {
  doc: MatDoc;
  /** Layer being re-cut (edit mode). */
  layerId?: string | null;
  mat: MatLook;
  seed: number;
  /** The id a new piece gets (ahead.ts: it may have been made already). */
  newId?: string;
}

/** The new piece this selection makes, before it is laid down. */
export function newPiece(project: Project, { doc, mat, seed }: CommitArgs, crop: ImageLayer['crop'], sourceScale: number, maskAssetId: string | null): ImageLayer {
  const layer = createImageLayer(project, { sourceAssetId: doc.assetId, maskAssetId, crop, name: layerName(doc.name) });
  layer.sourceScale = sourceScale;
  layer.seed = seed;
  layer.look = mergeOverrides({}, mat, styleImageLook(project, seed));
  return layer;
}

/** Returns the id of the created/updated layer. */
export async function commitCutout(args: CommitArgs): Promise<string> {
  const { doc, layerId, mat, seed } = args;
  const st = useStore.getState();
  const project = st.project;
  const existing = layerId ? (project.layers.find((l) => l.id === layerId && l.kind === 'image') as ImageLayer | undefined) : undefined;
  if (layerId && !existing) throw new Error('The layer being re-cut no longer exists.');

  const bbox = maskBBox(doc.mask);
  const placement = planPlacement(project, doc, bbox, mat.marginMm, existing);
  let maskMeta: AssetMeta | null = null;
  if (bbox) {
    maskMeta = await putAsset(await fullResMask(doc), 'mask', `${baseName(doc.name)} mask.png`, { parentId: doc.assetId });
  }
  const srcMeta = getAssetMeta(doc.assetId);

  if (existing) {
    const newOverrides = mergeOverrides(existing.look, mat, styleImageLook(project, seed));
    st.updateProject(
      (d) => {
        if (maskMeta) d.assets[maskMeta.id] = maskMeta;
        if (srcMeta && !d.assets[srcMeta.id]) d.assets[srcMeta.id] = srcMeta;
        const l = d.layers.find((x) => x.id === existing.id) as ImageLayer | undefined;
        if (!l) return;
        // keep the subject where it was: the layer centre is the crop centre
        const oc = { x: l.crop.x + l.crop.w / 2, y: l.crop.y + l.crop.h / 2 };
        const nc = { x: placement.crop.x + placement.crop.w / 2, y: placement.crop.y + placement.crop.h / 2 };
        let dx = (nc.x - oc.x) * l.sourceScale * l.transform.scale * (l.transform.aspect ?? 1); // (the width carries the stretch)
        const dy = (nc.y - oc.y) * l.sourceScale * l.transform.scale;
        if (l.transform.flipX) dx = -dx;
        const c = Math.cos(l.transform.rotation), s = Math.sin(l.transform.rotation);
        l.transform.x += c * dx - s * dy;
        l.transform.y += s * dx + c * dy;
        l.sourceAssetId = doc.assetId;
        l.maskAssetId = maskMeta ? maskMeta.id : null;
        l.crop = placement.crop;
        l.look = newOverrides;
        if (seed !== (existing.look.cut?.seed ?? existing.seed)) {
          l.seed = seed;
          if (l.look.cut) delete l.look.cut.seed;
        }
      },
      { label: `Re-cut ${existing.name}` },
    );
    st.select([existing.id]);
    return existing.id;
  }

  const layer = newPiece(project, args, placement.crop, placement.sourceScale, maskMeta ? maskMeta.id : null);
  if (args.newId) layer.id = args.newId;
  placeByHand(layer, project);
  st.updateProject(
    (d) => {
      if (maskMeta) d.assets[maskMeta.id] = maskMeta;
      if (srcMeta && !d.assets[srcMeta.id]) d.assets[srcMeta.id] = srcMeta;
      d.layers.push(layer);
    },
    { label: `Cut out ${layer.name}` },
  );
  st.select([layer.id]);
  return layer.id;
}

/**
 * Several items from one photo ("Keep this, select another"): one piece each, all in ONE undo step, sharing the one stored
 * photo. They keep the places and sizes they have to each other in the photo (laid down by hand, each with its own
 * slip), the group centred where a single cut-out would land, and all are selected afterwards. Returns the new ids.
 */
export async function commitItems({ doc, masks, mat, seed }: { doc: MatDoc; masks: Uint8Array[]; mat: MatLook; seed: number }): Promise<string[]> {
  const st = useStore.getState();
  const project = st.project;
  const boxes = masks.map((data) => maskBBox({ width: doc.W, height: doc.H, data }));
  const all = boxes.reduce<Rect | null>((u, b) => (!b ? u : !u ? b : { x0: Math.min(u.x0, b.x0), y0: Math.min(u.y0, b.y0), x1: Math.max(u.x1, b.x1), y1: Math.max(u.y1, b.y1) }), null);
  // one scale for the whole group: the one a single cut-out of all of them would get
  const group = planPlacement(project, doc, all, mat.marginMm);
  const same = { sourceScale: group.sourceScale, transform: { scale: 1 } } as ImageLayer;
  const gx = group.crop.x + group.crop.w / 2, gy = group.crop.y + group.crop.h / 2;
  const srcMeta = getAssetMeta(doc.assetId);
  const styleLook = styleImageLook(project, seed);
  const name = layerName(doc.name);
  const metas: AssetMeta[] = [];
  const layers: ImageLayer[] = [];
  for (let i = 0; i < masks.length; i++) {
    const b = boxes[i];
    if (!b) continue;
    const meta = await putAsset(await fullResMask(doc, { width: doc.W, height: doc.H, data: masks[i] }), 'mask', `${baseName(doc.name)} mask ${i + 1}.png`, { parentId: doc.assetId });
    metas.push(meta);
    const pl = planPlacement(project, doc, b, mat.marginMm, same);
    const layer = createImageLayer(project, { sourceAssetId: doc.assetId, maskAssetId: meta.id, crop: pl.crop, name: `${name} ${i + 1}` });
    layer.sourceScale = group.sourceScale;
    layer.seed = (seed + i * 7919) >>> 0; // each piece its own wobble
    layer.look = mergeOverrides({}, mat, styleLook);
    layer.transform = { ...layer.transform, x: layer.transform.x + (pl.crop.x + pl.crop.w / 2 - gx) * group.sourceScale, y: layer.transform.y + (pl.crop.y + pl.crop.h / 2 - gy) * group.sourceScale };
    layers.push(placeByHand(layer, project));
  }
  st.updateProject(
    (d) => {
      for (const m of metas) d.assets[m.id] = m;
      if (srcMeta && !d.assets[srcMeta.id]) d.assets[srcMeta.id] = srcMeta;
      d.layers.push(...layers);
    },
    { label: `Cut out ${layers.length} pieces from ${name}` },
  );
  const ids = layers.map((l) => l.id);
  st.select(ids);
  return ids;
}

function baseName(n: string): string {
  return n.replace(/\.[a-z0-9]{2,5}$/i, '');
}

function layerName(n: string): string {
  const b = baseName(n).replace(/[_-]+/g, ' ').trim();
  return b ? (b.length > 28 ? b.slice(0, 27) + '…' : b) : 'Cut-out';
}
