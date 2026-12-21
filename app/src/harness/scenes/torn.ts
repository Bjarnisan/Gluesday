/**
 * Torn-edge review scenes (OWNER: edge simulation lane; references/research/EDGE_SIMULATION.md).
 *   torn   four cards: a printed heart, a printed magazine strip, small torn letters, black card (white core on black)
 *          only=heart,strip,letter,black   skill=<ladder>   seed=<n>   paper=<id for the heart>   efib=<0..2>   coloured=1 (adds
 *          construction paper, whose core is dyed: it must show no white band)
 * Use scale=1 for normal size (300 dpi) and scale=2 for 200 %.
 */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { putAsset } from '../../assets/assetStore';
import type { Layer, PaperTypeId, PrintModeId, Project } from '../../model/types';

const mm = (v: number) => Math.round((v * 300) / 25.4);

function card(id: string, w: number, h: number, bg: string): Project {
  const p = createProject({ styleId: 'cartoon' });
  p.canvas = { widthPx: mm(w), heightPx: mm(h), dpi: 300, presetId: 'custom' };
  p.id = `scene_torn_${id}`;
  p.name = id;
  p.background = { ...p.background, color: bg, paper: { ...p.background.paper, type: 'cardstock', tint: null } };
  p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
  p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: 48, softness: 0.35, ambient: 0.4, intensity: 1 };
  delete p.lighting.rig;
  return p;
}

export const scenes: Record<string, SceneFn> = {
  async torn(q) {
    const only = (q.get('only') ?? '').split(',').filter(Boolean);
    const want = (k: string) => !only.length || only.includes(k);
    const skill = parseFloat(q.get('skill') ?? '0.5');
    const seed = parseInt(q.get('seed') ?? '7', 10);
    const put = (p: Project, l: Layer, type: PaperTypeId, printMode: PrintModeId, x = 0.5, y = 0.5) => {
      l.transform = { ...l.transform, x: p.canvas.widthPx * x, y: p.canvas.heightPx * y, rotation: 0 };
      l.look = {
        cut: { ...l.look.cut, tool: 'torn', skill, marginMm: 0, seed },
        paper: { ...l.look.paper, type, printMode, wrinkle: 0, aging: 0 },
        glue: { ...l.look.glue, type: 'glue-stick', amount: 0.4, mess: 0, lift: 0 },
      };
      p.layers.push(l);
      const efib = q.get('efib');
      if (efib !== null) (p.background as { edgeFibres?: number }).edgeFibres = parseFloat(efib);
    };
    const out: { label: string; project: Project }[] = [];
    if (want('heart')) {
      const p = card('heart', 66, 62, '#55705f');
      const s = createShapeLayer(p, 'heart', '#b3202a');
      s.width = mm(50);
      s.height = mm(46);
      put(p, s, (q.get('paper') as PaperTypeId) ?? 'cardstock', 'inkjet');
      out.push({ label: 'printed heart', project: p });
    }
    if (want('strip')) {
      const c = new OffscreenCanvas(1400, 420);
      const g = c.getContext('2d')!;
      const sky = g.createLinearGradient(0, 0, 0, 420);
      sky.addColorStop(0, '#12385c');
      sky.addColorStop(1, '#3f7d9c');
      g.fillStyle = sky;
      g.fillRect(0, 0, 1400, 420);
      g.fillStyle = '#f0e6c8';
      g.font = 'bold 150px serif';
      g.fillText('Winter market', 190, 260);
      const image = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', 'torn-strip.png');
      const p = card('strip', 90, 40, '#e9e3d3');
      p.assets[image.id] = image;
      const l = createImageLayer(p, { sourceAssetId: image.id, maskAssetId: null, crop: { x: 0, y: 0, w: 1400, h: 420 }, fitFraction: 0.86 });
      put(p, l, 'magazine', 'halftone');
      out.push({ label: 'printed strip', project: p });
    }
    if (want('letter')) {
      const p = card('letter', 60, 30, '#e9e3d3');
      const big = createTextLayer(p, 'RA');
      big.sizeMm = 18;
      big.palette = ['#1f4d8f'];
      big.backing = 'none';
      put(p, big, 'printer', 'inkjet', 0.32);
      const small = createTextLayer(p, 'Re');
      small.sizeMm = 9;
      small.palette = ['#1f4d8f'];
      small.backing = 'none';
      put(p, small, 'printer', 'inkjet', 0.78);
      out.push({ label: 'letters 18 mm and 9 mm', project: p });
    }
    if (want('black')) {
      const p = card('black', 80, 44, '#1b1b1d');
      const s = createShapeLayer(p, 'rect', '#1b1b1d');
      s.width = mm(66);
      s.height = mm(26);
      put(p, s, 'cardstock', 'inkjet');
      out.push({ label: 'black card, white core', project: p });
    }
    if (q.get('coloured') === '1') {
      const p = card('coloured', 66, 62, '#e9e3d3');
      const s = createShapeLayer(p, 'heart', '#c8302c');
      s.width = mm(50);
      s.height = mm(46);
      put(p, s, 'construction', 'none');
      out.push({ label: 'construction paper (dyed core)', project: p });
    }
    return out;
  },
};
