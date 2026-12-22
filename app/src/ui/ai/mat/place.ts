/**
 * "Cut it out & place on card": turns the cutting-mat selection into a mask asset and an image
 * layer (new), or updates an existing layer's mask/crop (re-cut). OWNER: AI frontend agent.
 */
import { placeByHand } from '../../../state/placeByHand';
import { getAssetMeta, maskToPngBlob, putAsset } from '../../../assets/assetStore';
import type { AssetMeta, ImageLayer, LookOverrides, PieceLook } from '../../../model/types';
import { createImageLayer } from '../../../model/factory';
import { resolveLook, type LookProjectInput } from '../../../model/look';
import { useStore } from '../../../state/store';
import { maskBBox, resampleMask } from '../../../ai/maskOps';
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

async function fullResMask(doc: MatDoc): Promise<Blob> {
  const full = doc.k === 1 ? doc.mask : resampleMask(doc.mask, doc.srcW, doc.srcH);
  return maskToPngBlob(full);
}

export interface CommitArgs {
  doc: MatDoc;
  /** Layer being re-cut (edit mode). */
  layerId?: string | null;
  mat: MatLook;
  seed: number;
}

/** Returns the id of the created/updated layer. */
export async function commitCutout({ doc, layerId, mat, seed }: CommitArgs): Promise<string> {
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
  const styleLook = styleImageLook(project, seed);

  if (existing) {
    const newOverrides = mergeOverrides(existing.look, mat, styleLook);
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

  const name = layerName(doc.name);
  const layer = createImageLayer(project, { sourceAssetId: doc.assetId, maskAssetId: maskMeta ? maskMeta.id : null, crop: placement.crop, name });
  layer.sourceScale = placement.sourceScale;
  layer.seed = seed;
  layer.look = mergeOverrides({}, mat, styleLook);
  placeByHand(layer, project);
  st.updateProject(
    (d) => {
      if (maskMeta) d.assets[maskMeta.id] = maskMeta;
      if (srcMeta && !d.assets[srcMeta.id]) d.assets[srcMeta.id] = srcMeta;
      d.layers.push(layer);
    },
    { label: `Cut out ${name}` },
  );
  st.select([layer.id]);
  return layer.id;
}

function baseName(n: string): string {
  return n.replace(/\.[a-z0-9]{2,5}$/i, '');
}

function layerName(n: string): string {
  const b = baseName(n).replace(/[_-]+/g, ' ').trim();
  return b ? (b.length > 28 ? b.slice(0, 27) + '…' : b) : 'Cut-out';
}
