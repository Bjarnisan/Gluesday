/**
 * Torn-edge review scenes (OWNER: edge simulation lane; references/research/EDGE_SIMULATION.md).
 *   torn   four cards: a printed heart, a printed magazine strip, small torn letters, black card (white core on black)
 *          only=heart,strip,letter,black   skill=<ladder>   seed=<n>   paper=<id for the heart>   efib=<0..2>   coloured=1 (adds
 *          construction paper, whose core is dyed: it must show no white band)
 *          only=dots (never in the default set): Hole-Punch Dots as the font sets them up
 *          only=lip (never in the default set): a star cut with the craft knife and punched dots: the lip of a dull blade
 *          only=border (never in the default set): printed pictures cut with scissors at a margin of m=<mm, 1>: the uneven paper border
 *          under=pattern (the card is covered with dark and light stripes and type, to judge what shows through a thin strip)
 * Use scale=1 for normal size (300 dpi) and scale=2 for 200 %.
 */
import type { SceneFn } from '../main';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { putAsset } from '../../assets/assetStore';
import { ornamentPhoto, treePhoto } from '../testImages';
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
    /** A printed sheet under the piece: stripes, a grid and type, strong contrast. */
    const under = async (p: Project, base: string) => {
      if (q.get('under') !== 'pattern') return;
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      const c = new OffscreenCanvas(W, H);
      const g = c.getContext('2d')!;
      g.fillStyle = base;
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#1d2a36';
      for (let x = 0; x < W + H; x += mm(5)) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + mm(2.5), 0);
        g.lineTo(x + mm(2.5) - H, H);
        g.lineTo(x - H, H);
        g.fill();
      }
      const image = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', 'under.png');
      p.assets[image.id] = image;
      const l = createImageLayer(p, { sourceAssetId: image.id, maskAssetId: null, crop: { x: 0, y: 0, w: W, h: H }, fitFraction: 1.1 });
      l.transform = { ...l.transform, x: W / 2, y: H / 2, rotation: 0 };
      l.look = {
        cut: { ...l.look.cut, tool: 'scissors', skill: 1, marginMm: 0, seed: 1 },
        paper: { ...l.look.paper, type: 'cardstock', printMode: 'inkjet', wrinkle: 0, aging: 0 },
        glue: { ...l.look.glue, type: 'glue-stick', amount: 0.4, mess: 0, lift: 0 },
      };
      p.layers.push(l);
    };
    const out: { label: string; project: Project }[] = [];
    if (want('heart')) {
      const p = card('heart', 66, 62, '#55705f');
      await under(p, '#f2e9cf');
      const s = createShapeLayer(p, 'heart', q.get('ink') ?? '#b3202a');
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
      await under(p, '#f2e9cf');
      p.assets[image.id] = image;
      const l = createImageLayer(p, { sourceAssetId: image.id, maskAssetId: null, crop: { x: 0, y: 0, w: 1400, h: 420 }, fitFraction: 0.86 });
      put(p, l, (q.get('spaper') as PaperTypeId) ?? 'magazine', 'halftone');
      // (with a pattern under it: torn a little inside the print, so that every pale spot is torn core and not unprinted margin)
      if (q.get('under')) l.look.cut!.marginMm = -1.5;
      out.push({ label: 'printed strip', project: p });
    }
    if (only.includes('border')) {
      const p = card('border', 130, 72, '#55705f');
      const subjects = [await treePhoto(), await ornamentPhoto()];
      subjects.forEach((a, i) => {
        p.assets[a.image.id] = a.image;
        p.assets[a.mask.id] = a.mask;
        const l = createImageLayer(p, { sourceAssetId: a.image.id, maskAssetId: a.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: i ? 0.4 : 0.5 });
        put(p, l, 'printer', 'inkjet', i ? 0.75 : 0.28);
        l.look.cut = { ...l.look.cut!, tool: 'scissors', marginMm: parseFloat(q.get('m') ?? '1') };
      });
      out.push({ label: 'paper border', project: p });
    }
    if (only.includes('dots')) {
      const p = card('dots', 74, 34, '#e9e3d3');
      const t = createTextLayer(p, 'JOY');
      t.fontId = 'punch-dots';
      t.sizeMm = 22;
      t.palette = ['#1f4d8f'];
      t.jitter = 0.1;
      t.backing = 'none';
      put(p, t, 'cardstock', 'inkjet', 0.5);
      t.look.cut = { ...t.look.cut!, tool: undefined, skill };
      out.push({ label: 'dots', project: p });
    }
    if (only.includes('lip')) {
      const p = card('lip', 64, 34, '#e9e3d3');
      const s = createShapeLayer(p, 'star', '#b3202a');
      s.width = s.height = mm(26);
      put(p, s, (q.get('paper') as PaperTypeId) ?? 'cardstock', 'inkjet', 0.26);
      s.look.cut = { ...s.look.cut!, tool: 'knife', skill };
      const t = createTextLayer(p, 'A');
      t.fontId = 'punch-dots';
      t.sizeMm = 24;
      t.palette = ['#1f4d8f'];
      t.backing = 'none';
      put(p, t, (q.get('paper') as PaperTypeId) ?? 'cardstock', 'inkjet', 0.74);
      t.look.cut = { ...t.look.cut!, tool: 'scissors', skill };
      out.push({ label: 'knife and punch', project: p });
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
      await under(p, '#f2e9cf');
      const s = createShapeLayer(p, 'heart', '#c8302c');
      s.width = mm(50);
      s.height = mm(46);
      put(p, s, (q.get('dyed') as PaperTypeId) ?? 'construction', 'none');
      out.push({ label: 'construction paper (dyed core)', project: p });
    }
    return out;
  },
};
