/**
 * Cut-tool review scenes (OWNER: geometry/cut agent).
 *
 *   harness.html?scene=cuts&scale=0.3            one card per tool: tree photo (top row) and
 *                                                ornament photo (bottom row) cut at skill
 *                                                0.05 / 0.4 / 0.8 / 1.0 (left to right)
 *   harness.html?scene=cuts&tools=torn,burned    only some tools
 *   harness.html?scene=cuts&skills=0.1,0.3       other skill columns (both scenes)
 *   harness.html?scene=cuts-letters&scale=0.3    lettering (margin 0) per tool at skill 0.05 / 0.5 / 1
 *
 * Common overrides from applyParams also work (paper, glue, mess; `skill`/`tool` would override
 * the grid, so they are ignored here). Extra: style (default cartoon), rough (0..1), seed.
 */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createTextLayer } from '../../model/factory';
import { ornamentPhoto, treePhoto } from '../testImages';
import type { CutToolId, Project } from '../../model/types';
import { applyParams } from './basic';

const ALL_TOOLS: CutToolId[] = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];
const SKILLS = [0.05, 0.4, 0.8, 1.0];

/** `skills=0.1,0.3` overrides the default skill columns. */
function skillsFrom(params: URLSearchParams, def: number[]): number[] {
  const s = (params.get('skills') ?? '').split(',').map(parseFloat).filter((v) => Number.isFinite(v));
  return s.length ? s.map((v) => Math.min(1, Math.max(0, v))) : def;
}

function toolsFrom(params: URLSearchParams): CutToolId[] {
  const t = params.get('tools');
  if (!t) return ALL_TOOLS;
  return t.split(',').filter((x): x is CutToolId => (ALL_TOOLS as string[]).includes(x));
}

/** applyParams without tool/skill (those are the grid axes here). */
function overrides(p: Project, params: URLSearchParams): Project {
  const q = new URLSearchParams(params);
  q.delete('tool');
  q.delete('skill');
  applyParams(p, q);
  const rough = params.get('rough');
  const seed = params.get('seed');
  for (const l of p.layers) {
    if (rough) l.look.cut = { ...l.look.cut, roughness: parseFloat(rough) };
    if (seed) l.look.cut = { ...l.look.cut, seed: parseInt(seed, 10) };
  }
  return p;
}

export const scenes: Record<string, SceneFn> = {
  async cuts(params) {
    const orn = await ornamentPhoto();
    const tree = await treePhoto();
    const out: { label: string; project: Project }[] = [];
    const skills = skillsFrom(params, SKILLS);
    for (const tool of toolsFrom(params)) {
      const p = createProject({ styleId: params.get('style') ?? 'cartoon', presetId: 'a5-landscape' });
      p.name = `cuts ${tool}`;
      for (const a of [orn.image, orn.mask, tree.image, tree.mask]) p.assets[a.id] = a;
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      skills.forEach((skill, i) => {
        const x = ((i + 0.5) / skills.length) * W;
        const t = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.36, name: `tree ${skill}` });
        t.transform = { ...t.transform, x, y: H * 0.27, rotation: 0 };
        t.look = { ...t.look, cut: { ...t.look.cut, tool, skill } };
        p.layers.push(t);
        const o = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.34, name: `ornament ${skill}` });
        o.transform = { ...o.transform, x, y: H * 0.74, rotation: 0 };
        o.look = { ...o.look, cut: { ...o.look.cut, tool, skill } };
        p.layers.push(o);
      });
      out.push({ label: `${tool}: skill ${skills.join(' / ')} (left to right)`, project: overrides(p, params) });
    }
    return out;
  },

  async 'cuts-letters'(params) {
    const text = params.get('text') ?? 'NOEL';
    const skills = skillsFrom(params, [0.05, 0.5, 1.0]);
    const out: { label: string; project: Project }[] = [];
    const tools = toolsFrom(params);
    // two tools per card: rows = tools, columns = skills
    for (let k = 0; k < tools.length; k += 2) {
      const p = createProject({ styleId: params.get('style') ?? 'cartoon', presetId: 'a5-landscape' });
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      const pair = tools.slice(k, k + 2);
      pair.forEach((tool, r) => {
        skills.forEach((skill, i) => {
          const l = createTextLayer(p, text);
          l.sizeMm = parseFloat(params.get('size') ?? '15');
          l.transform = { ...l.transform, x: ((i + 0.5) / skills.length) * W, y: H * (pair.length === 1 ? 0.5 : r === 0 ? 0.3 : 0.72), rotation: 0 };
          l.look = { ...l.look, cut: { ...l.look.cut, tool, skill } };
          p.layers.push(l);
        });
      });
      out.push({ label: `${pair.join(' (top) / ')}${pair.length > 1 ? ' (bottom)' : ''}: skill ${skills.join(' / ')}`, project: overrides(p, params) });
    }
    return out;
  },
};
