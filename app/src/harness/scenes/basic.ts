/** Basic scenes used to smoke-test the whole pipeline. */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { ornamentPhoto, treePhoto } from '../testImages';
import { STYLES } from '../../model/styles';
import type { CutToolId, PaperTypeId, GlueTypeId, Project } from '../../model/types';

/** Applies common URL overrides (tool, skill, paper, glue, style) to every piece layer. */
export function applyParams(p: Project, params: URLSearchParams): Project {
  const tool = params.get('tool') as CutToolId | null;
  const skill = params.get('skill');
  const paper = params.get('paper') as PaperTypeId | null;
  const glue = params.get('glue') as GlueTypeId | null;
  const mess = params.get('mess');
  for (const l of p.layers) {
    if (tool) l.look.cut = { ...l.look.cut, tool };
    if (skill) l.look.cut = { ...l.look.cut, skill: parseFloat(skill) };
    if (paper) l.look.paper = { ...l.look.paper, type: paper };
    if (glue) l.look.glue = { ...l.look.glue, type: glue };
    if (mess) l.look.glue = { ...l.look.glue, mess: parseFloat(mess) };
  }
  return p;
}

export const scenes: Record<string, SceneFn> = {
  /** One of everything: photo cut-out, tree, shape, lettering. */
  async smoke(params) {
    const p = createProject({ styleId: params.get('style') ?? 'diorama' });
    const orn = await ornamentPhoto();
    const tree = await treePhoto();
    p.assets[orn.image.id] = orn.image;
    p.assets[orn.mask.id] = orn.mask;
    p.assets[tree.image.id] = tree.image;
    p.assets[tree.mask.id] = tree.mask;
    const star = createShapeLayer(p, 'star', '#e8b23a');
    star.transform = { ...star.transform, x: p.canvas.widthPx * 0.75, y: p.canvas.heightPx * 0.18, scale: 0.7 };
    p.layers.push(star);
    const t = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.7 });
    t.transform = { ...t.transform, x: p.canvas.widthPx * 0.45, y: p.canvas.heightPx * 0.55 };
    p.layers.push(t);
    const o = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.35 });
    o.transform = { ...o.transform, x: p.canvas.widthPx * 0.7, y: p.canvas.heightPx * 0.7, rotation: 0.2 };
    p.layers.push(o);
    const txt = createTextLayer(p, 'MERRY XMAS');
    txt.transform = { ...txt.transform, y: p.canvas.heightPx * 0.88 };
    p.layers.push(txt);
    return applyParams(p, params);
  },

  /** Every project style applied to the same content. */
  async styles(params) {
    const ids = params.get('styles')?.split(',') ?? STYLES.map((s) => s.id);
    const out = [];
    for (const id of ids) {
      const p = (await scenes.smoke(new URLSearchParams({ style: id }))) as Project;
      out.push({ label: id, project: applyParams(p, params) });
    }
    return out;
  },
};
