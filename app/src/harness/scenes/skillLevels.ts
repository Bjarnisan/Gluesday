/**
 * The same card made by a hand of each skill level: only the card-wide skill differs, so whatever changes in the picture is
 * the skill's.
 *   skill-levels   a photo cut-out, a big rectangle cut with a knife and stuck down with white glue, a star, a sticker, a strip
 *                  of tape and lettering. Params: skills=0,0.25 (any values), style=<id>, text=, font=<id>, glue=<id>, tape=<kind>,
 *                  handling=<0..1>.
 *   node scripts/shot.mjs "scene=skill-levels&scale=0.3&cols=5" out.png
 */
import type { SceneFn } from '../main';
import { tapeLaid } from '../../glue/tapeSkill';
import { createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import { SKILL_LADDER } from '../../model/skill';
import type { GlueTypeId, Layer, Project } from '../../model/types';
import { laidTransform } from '../../sticker/laySlip';
import { treePhoto } from '../testImages';

async function levelCard(params: URLSearchParams, skill: number): Promise<Project> {
  const p = createProject({ styleId: params.get('style') ?? 'cutglue', name: 'Levels' });
  p.id = 'scene_levels';
  p.pieceDefaults = { skill };
  const handling = params.get('handling');
  if (handling) p.finish.handling = Number(handling);
  const glue = params.get('glue');
  if (glue) p.pieceDefaults.glueType = glue as GlueTypeId;
  const { widthPx: W, heightPx: H } = p.canvas;
  const mm = p.canvas.dpi / 25.4;
  let seed = 11;
  const add = <L extends Layer>(l: L, x: number, y: number): L => {
    l.id = `l_level_${seed}`;
    l.seed = 104729 + 7919 * seed++;
    l.transform = { ...l.transform, x: W * x, y: H * y, rotation: 0 };
    p.layers.push(l);
    return l;
  };
  const cut = (kind: Parameters<typeof createShapeLayer>[1], color: string, x: number, y: number, w: number, h: number) => {
    const l = add(createShapeLayer(p, kind, color), x, y);
    l.width = w * mm;
    l.height = h * mm;
    return l;
  };
  const tree = await treePhoto();
  for (const a of [tree.image, tree.mask]) p.assets[a.id] = a;
  cut('rect', '#1d4e89', 0.5, 0.42, 96, 62).look = { cut: { tool: 'knife' }, glue: { type: 'pva' } };
  add(createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.44 }), 0.36, 0.4);
  cut('star', '#e07b00', 0.72, 0.31, 24, 24);
  const heart = cut('heart', '#c8102e', 0.7, 0.5, 22, 22);
  heart.sticker = { outlineMm: 1.5, backing: 'white', gloss: 0.8 };
  heart.transform = laidTransform(heart.transform, heart.id, skill, p.canvas.dpi);
  Object.assign(add(createTapeLayer(p, 0, 0), 0.5, 0.1), { tape: params.get('tape') ?? 'masking', color: '#e6d9b3', lengthMm: 60, laid: tapeLaid(skill) });
  const words = add(createTextLayer(p, params.get('text') ?? 'HAPPY\nBIRTHDAY'), 0.5, 0.8);
  const font = params.get('font');
  if (font) words.fontId = font;
  return p;
}

export const scenes: Record<string, SceneFn> = {
  async 'skill-levels'(params) {
    const want = params.get('skills')?.split(',').map(Number);
    const levels = want ?? SKILL_LADDER.map((l) => l.value);
    return Promise.all(levels.map(async (v) => ({ label: SKILL_LADDER.find((l) => l.value === v)?.name ?? String(v), project: await levelCard(params, v) })));
  },
};
