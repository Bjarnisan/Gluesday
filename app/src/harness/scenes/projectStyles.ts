/**
 * Project-style scenes. OWNER: project/IO agent.
 *   style-gallery   every style in STYLES applied to the same card: two photo cut-outs (synthetic
 *                   tree + corgi photo), an ornament, a star, a snowflake and lettering in the
 *                   style's own font and palette. Placement jitter / elevation come from the style.
 * Params: styles=<id,id> (subset), text=NOEL, scale, cols.
 *   capture=legacy  every card gets its style's legacy finish (mode / vignette / grain / table as
 *                   before capture modes) and NO capture block: the capture-less parity set (gate P).
 *   skill=<0..1>    the card-wide skill, as the Style tab sets it (project.pieceDefaults).
 *   node scripts/shot.mjs "scene=style-gallery&scale=0.22&cols=5" out.png
 */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { STYLES, legacyStyleFinish } from '../../model/styles';
import { ornamentPhoto, samplePhoto, treePhoto } from '../testImages';
import { maskToPngBlob, putAsset } from '../../assets/assetStore';
import type { AssetMeta, Layer, Project } from '../../model/types';

let corgiP: Promise<{ image: AssetMeta; mask: AssetMeta; w: number; h: number } | null> | null = null;
function corgi() {
  corgiP ??= (async () => {
    const s = await samplePhoto('dog-corgi.jpg');
    if (!s) return null;
    const w = s.image.width || 1335;
    const h = s.image.height || 2000;
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(w * 0.44, h * 0.4, w * 0.2, h * 0.17, -0.1, 0, Math.PI * 2);
    g.fill();
    const px = g.getImageData(0, 0, w, h).data;
    const data = new Uint8Array(w * h);
    for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
    const mask = await putAsset(await maskToPngBlob({ width: w, height: h, data }), 'mask', 'corgi-head.png', { parentId: s.image.id });
    return { image: s.image, mask, w, h };
  })();
  return corgiP;
}

/** Deterministic seed + the style's crooked placement (same formula as model/factory). */
function settle(l: Layer, i: number, jitter: number, baseRot = 0): void {
  l.seed = 7919 * (i + 3) + 104729;
  const rot = jitter ? (((l.seed % 1000) / 1000) * 2 - 1) * jitter : 0;
  l.transform = { ...l.transform, rotation: baseRot + rot };
}

async function styledCard(styleId: string, text: string, legacyFinish: boolean): Promise<Project> {
  const p = createProject({ styleId, name: `Style ${styleId}` });
  p.id = `scene_style_${styleId}`;
  const style = STYLES.find((s) => s.id === styleId)!;
  // the style's finish as it was before capture modes, without a capture block (gate P): the new card's paper look,
  // the frozen legacy camera (LEGACY_STYLE_FINISH), no capture
  if (legacyFinish) {
    const { capture: _newCapture, ...rest } = p.finish;
    void _newCapture;
    p.finish = { ...rest, ...legacyStyleFinish(styleId) };
  }
  const W = p.canvas.widthPx;
  const H = p.canvas.heightPx;
  const pal = style.palette;
  const tree = await treePhoto();
  const orn = await ornamentPhoto();
  for (const a of [tree.image, tree.mask, orn.image, orn.mask]) p.assets[a.id] = a;
  let i = 0;

  const flake = createShapeLayer(p, 'snowflake', pal.find((c) => c.toLowerCase() === '#ffffff') ?? pal[3] ?? '#f4efe2');
  flake.transform = { ...flake.transform, x: W * 0.2, y: H * 0.15, scale: 0.55 };
  settle(flake, i++, style.placementJitter);
  p.layers.push(flake);

  const star = createShapeLayer(p, 'star', pal[2] ?? '#e8b23a');
  star.transform = { ...star.transform, x: W * 0.78, y: H * 0.14, scale: 0.6 };
  settle(star, i++, style.placementJitter, 0.12);
  p.layers.push(star);

  const t = createImageLayer(p, { sourceAssetId: tree.image.id, maskAssetId: tree.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.62 });
  t.transform = { ...t.transform, x: W * 0.36, y: H * 0.5 };
  settle(t, i++, style.placementJitter, -0.03);
  p.layers.push(t);

  const c = await corgi();
  if (c) {
    p.assets[c.image.id] = c.image;
    p.assets[c.mask.id] = c.mask;
    const d = createImageLayer(p, {
      sourceAssetId: c.image.id,
      maskAssetId: c.mask.id,
      crop: { x: Math.round(c.w * 0.2), y: Math.round(c.h * 0.2), w: Math.round(c.w * 0.5), h: Math.round(c.h * 0.4) },
      fitFraction: 0.5,
    });
    d.transform = { ...d.transform, x: W * 0.7, y: H * 0.56 };
    settle(d, i++, style.placementJitter, 0.06);
    p.layers.push(d);
  }

  const o = createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.26 });
  o.transform = { ...o.transform, x: W * 0.56, y: H * 0.3 };
  settle(o, i++, style.placementJitter, 0.2);
  p.layers.push(o);

  const txt = createTextLayer(p, text);
  txt.sizeMm = 20;
  txt.transform = { ...txt.transform, x: W * 0.5, y: H * 0.86 };
  settle(txt, i++, style.placementJitter * 0.5);
  p.layers.push(txt);
  return p;
}

export const scenes: Record<string, SceneFn> = {
  async 'style-gallery'(params) {
    const want = params.get('styles')?.split(',').filter(Boolean);
    const text = params.get('text') ?? 'NOEL';
    const legacy = params.get('capture') === 'legacy';
    const skill = params.get('skill');
    const out: { label: string; project: Project }[] = [];
    for (const s of STYLES) {
      if (want && !want.includes(s.id)) continue;
      const project = await styledCard(s.id, text, legacy);
      if (skill) project.pieceDefaults = { skill: parseFloat(skill) };
      out.push({ label: `${s.name} (${s.id}) · ${s.fontId}`, project });
    }
    return out;
  },
};
