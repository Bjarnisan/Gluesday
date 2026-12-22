/**
 * Paper look calibration scenes (OWNER: realism paper lane; references/research/RENDER_REALISM.md section 6).
 *   paper-cockle  a plain 90 x 70 mm sheet stuck down with far too much wet glue, low lamp (glue=, skill=, el=)
 *   paper-edge    a square of plain paper on plain paper: the edge lip of gate RG4 (paper=, color=, bg=, bgpaper=, tool=, print=1: a dark print)
 *   paper-tint    a printed ramp: K, C, M, Y, C+M solids over their linear 50 % tints (gates RG15, RG16; paper=, mode=, lpi=)
 *   paper-photo   a sample picture on a whole sheet of a paper (photo=, paper=watercolor, mode=, mask=1: cut out, style=cutglue)
 */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer } from '../../model/factory';
import { putAsset } from '../../assets/assetStore';
import { ornamentPhoto, samplePhoto, treePhoto } from '../testImages';
import type { CutToolId, GlueTypeId, Layer, LookOverrides, PaperTypeId, PrintModeId, Project } from '../../model/types';

const mm = (v: number) => Math.round((v * 300) / 25.4);
const num = (q: URLSearchParams, k: string, d: number) => (q.get(k) === null ? d : parseFloat(q.get(k)!));

function card(id: string, w: number, h: number, bg: string, paper: PaperTypeId, el: number): Project {
  const p = createProject({ styleId: 'cartoon' });
  p.canvas = { widthPx: mm(w), heightPx: mm(h), dpi: 300, presetId: 'custom' };
  p.id = `scene_${id}`;
  p.background = { ...p.background, color: bg, paper: { ...p.background.paper, type: paper, tint: null } };
  p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
  p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: el, softness: 0.3, ambient: 0.35, intensity: 1 };
  delete p.lighting.rig;
  return p;
}
const setLook = (l: Layer, o: LookOverrides): void => {
  l.look = { cut: { ...l.look.cut, ...o.cut }, paper: { ...l.look.paper, ...o.paper }, glue: { ...l.look.glue, ...o.glue } };
};

const COCKLE_SHEETS: { type: PaperTypeId; color: string }[] = [
  { type: 'printer', color: '#f8f8f5' },
  { type: 'construction', color: '#2f7a45' },
];

export const scenes: Record<string, SceneFn> = {
  'paper-cockle'(q) {
    const out: { label: string; project: Project }[] = [];
    for (const { type, color } of COCKLE_SHEETS) {
      const p = card(`cockle_${type}`, 100, 80, '#8a8f98', 'cardstock', num(q, 'el', 25));
      const s = createShapeLayer(p, 'rect', color);
      s.width = mm(90);
      s.height = mm(70);
      s.transform = { ...s.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
      setLook(s, {
        cut: { tool: 'scissors', skill: num(q, 'skill', 0.1), marginMm: 0 },
        paper: { type, printMode: 'none', wrinkle: 0, aging: 0 },
        glue: { type: (q.get('glue') as GlueTypeId) ?? 'pva', amount: 0.9, mess: 0, lift: 0 },
      });
      p.layers.push(s);
      out.push({ label: type, project: p });
    }
    return out;
  },

  'paper-edge'(q) {
    const p = card('edge', 60, 60, q.get('bg') ?? '#f6f3ea', (q.get('bgpaper') as PaperTypeId) ?? 'cardstock', num(q, 'el', 45));
    const s = createShapeLayer(p, 'rect', q.get('color') ?? '#f6f3ea');
    s.width = s.height = mm(36);
    s.transform = { ...s.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
    s.elevationMm = 0;
    setLook(s, {
      cut: { tool: (q.get('tool') as CutToolId) ?? 'knife', skill: num(q, 'skill', 0.8), marginMm: 0, roughness: 0 },
      paper: { type: (q.get('paper') as PaperTypeId) ?? 'cardstock', printMode: q.get('print') === '1' ? 'inkjet' : 'none', wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.4, mess: 0, lift: 0 },
    });
    p.layers.push(s);
    return p;
  },

  async 'paper-photo'(q) {
    const name = q.get('photo') ?? 'cat-tabby';
    const a = name === 'tree' ? await treePhoto() : name === 'ornament' ? await ornamentPhoto() : await samplePhoto(`${name}.jpg`);
    if (!a) throw new Error(`no sample picture ${name}`);
    const p = createProject({ styleId: q.get('style') ?? 'cutglue' });
    p.canvas = { widthPx: mm(110), heightPx: mm(150), dpi: 300, presetId: 'custom' };
    p.id = `scene_photo_${name}`;
    p.assets[a.image.id] = a.image;
    if (a.mask) p.assets[a.mask.id] = a.mask;
    const w = a.image.width ?? 900, h = a.image.height ?? 900;
    const l = createImageLayer(p, { sourceAssetId: a.image.id, maskAssetId: q.get('mask') === '1' ? (a.mask?.id ?? null) : null, crop: { x: 0, y: 0, w, h }, fitFraction: 0.86 });
    l.transform = { ...l.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0 };
    setLook(l, {
      cut: { tool: 'scissors', skill: num(q, 'skill', 0.5), marginMm: q.get('mask') === '1' ? 2 : 0 },
      paper: { type: (q.get('paper') as PaperTypeId) ?? 'watercolor', printMode: (q.get('mode') as PrintModeId) ?? 'auto', wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.4, mess: 0, lift: 0.1 },
    });
    p.layers.push(l);
    return p;
  },

  async 'paper-tint'(q) {
    const c = new OffscreenCanvas(1000, 400);
    const g = c.getContext('2d')!;
    // linear 50 % tints of each solid (gamma 2.2: 0.5 = 186 = #ba) under the solid itself
    const cols = ['#000000', '#00ffff', '#ff00ff', '#ffff00', '#0000ff', '#ffffff'];
    const tint = ['#bababa', '#baffff', '#ffbaff', '#ffffba', '#babaff', '#ffffff'];
    for (let i = 0; i < cols.length; i++) {
      g.fillStyle = cols[i];
      g.fillRect((i * 1000) / 6, 0, 170, 200);
      g.fillStyle = tint[i];
      g.fillRect((i * 1000) / 6, 200, 170, 200);
    }
    const image = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', 'tint.png');
    const p = card('tint', 60, 28, '#d8d8d8', 'cardstock', 60);
    p.assets[image.id] = image;
    const l = createImageLayer(p, { sourceAssetId: image.id, maskAssetId: null, crop: { x: 0, y: 0, w: 1000, h: 400 }, fitFraction: 0.92 });
    l.transform = { ...l.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0 };
    setLook(l, {
      cut: { tool: 'knife', skill: 1, marginMm: 0, roughness: 0 },
      paper: { type: (q.get('paper') as PaperTypeId) ?? 'newspaper', printMode: (q.get('mode') as PrintModeId) ?? 'auto', halftoneLpi: num(q, 'lpi', 150), wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.4, mess: 0, lift: 0 },
    });
    p.layers.push(l);
    return p;
  },
};
