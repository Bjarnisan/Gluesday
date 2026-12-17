/**
 * Lettering + paper shape review scenes (OWNER: fonts agent).
 *
 *   harness.html?scene=fonts&scale=0.3&cols=3          one card per cut-out font:
 *                                                      "MERRY XMAS 2026!" + multi-colour "Ho Ho Ho"
 *   harness.html?scene=fonts&fonts=ransom,headline     only some fonts
 *   harness.html?scene=fonts-colors&scale=0.3          colour modes (single / alternate / random /
 *                                                      custom) and backings (none / chip / outline)
 *   harness.html?scene=shapes&scale=0.3                every paper shape + a card of snowflakes
 *
 * Common overrides from applyParams also work (tool, skill, paper, glue, mess). Extra: style
 * (default cartoon), text, text2, size (mm), seed.
 */
import type { SceneFn } from '../main';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { FONTS, getFont } from '../../fonts/registry';
import type { Project, ShapeKind, TextLayer } from '../../model/types';
import { applyParams } from './basic';
import { ornamentPhoto, treePhoto } from '../testImages';

function fontIds(params: URLSearchParams): string[] {
  const f = params.get('fonts');
  return f ? f.split(',').filter((id) => FONTS.some((x) => x.id === id)) : FONTS.map((x) => x.id);
}

function textLayer(p: Project, text: string, fontId: string, x: number, y: number, sizeMm: number, extra: Partial<TextLayer> = {}): TextLayer {
  const l = createTextLayer(p, text);
  l.fontId = fontId;
  l.sizeMm = sizeMm;
  l.palette = getFont(fontId).palette.slice(0, 4);
  l.transform = { ...l.transform, x, y, rotation: 0 };
  Object.assign(l, extra);
  return l;
}

const seedOf = (params: URLSearchParams, k: number) => (params.get('seed') ? parseInt(params.get('seed')!, 10) * 7919 + k : 1000 + k * 37);

export const scenes: Record<string, SceneFn> = {
  fonts(params) {
    const out: { label: string; project: Project }[] = [];
    const text = params.get('text') ?? 'MERRY XMAS 2026!';
    const text2 = params.get('text2') ?? 'Ho Ho Ho';
    const size = parseFloat(params.get('size') ?? '12');
    for (const [k, id] of fontIds(params).entries()) {
      const p = createProject({ styleId: params.get('style') ?? 'cartoon', presetId: 'a5-landscape' });
      p.name = `font ${id}`;
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      // ransom chips and burnt serif run wide: keep them on the card
      const k0 = id === 'ransom' ? 0.78 : id === 'burnt-serif' || id === 'puffy-layered' ? 0.9 : 1;
      const a = textLayer(p, text, id, W / 2, H * 0.32, size * k0);
      a.seed = seedOf(params, k);
      const b = textLayer(p, text2, id, W / 2, H * 0.7, size * 1.45, { colorMode: 'palette-random' });
      b.seed = seedOf(params, k + 500);
      p.layers.push(a, b);
      out.push({ label: `${getFont(id).name} (${id})`, project: applyParams(p, params) });
    }
    return out;
  },

  /**
   * Close-up strips for judging edges at 100 %: one small card per font, just big enough for the
   * text. harness.html?scene=font-detail&scale=1&cols=1&fonts=torn-strip&size=12&text=MERRY
   */
  'font-detail'(params) {
    const out: { label: string; project: Project }[] = [];
    const text = params.get('text') ?? 'MERRY XMAS';
    const size = parseFloat(params.get('size') ?? '12');
    const wMm = parseFloat(params.get('w') ?? String(Math.max(40, text.length * size * 0.95 + size * 2)));
    const hMm = parseFloat(params.get('h') ?? String(size * 3.2 * (1 + (text.split('\\n').length - 1) * 1.3)));
    for (const [k, id] of fontIds(params).entries()) {
      const p = createProject({ styleId: params.get('style') ?? 'cartoon', presetId: 'a5-landscape' });
      const pxmm = p.canvas.dpi / 25.4;
      p.canvas = { ...p.canvas, widthPx: Math.round(wMm * pxmm), heightPx: Math.round(hMm * pxmm), presetId: 'custom' };
      if (params.get('bg')) p.background = { ...p.background, color: '#' + params.get('bg'), paper: { ...p.background.paper, tint: '#' + params.get('bg') } };
      const l = textLayer(p, text.replace(/\\n/g, '\n'), id, p.canvas.widthPx / 2, p.canvas.heightPx / 2, size, {
        colorMode: (params.get('mode') as TextLayer['colorMode']) ?? 'alternate',
      });
      if (params.get('backing')) l.backing = params.get('backing') as TextLayer['backing'];
      if (params.get('jitter')) l.jitter = parseFloat(params.get('jitter')!);
      if (params.get('print')) l.look.paper = { ...l.look.paper, printMode: params.get('print') as never };
      if (params.get('rough')) l.look.cut = { ...l.look.cut, roughness: parseFloat(params.get('rough')!) };
      if (params.get('colors')) {
        l.palette = params.get('colors')!.split(',').map((c) => '#' + c);
        if (l.palette.length === 1) l.colorMode = 'single';
      }
      l.seed = seedOf(params, k);
      p.layers.push(l);
      out.push({ label: `${getFont(id).name} (${id}) ${size} mm`, project: applyParams(p, params) });
    }
    return out;
  },

  'fonts-colors'(params) {
    const ids = params.get('fonts') ? fontIds(params) : ['snip-block', 'kinder-wobble', 'ransom', 'puffy-layered', 'folded-ribbon', 'stencil-cut'];
    const text = params.get('text') ?? 'NOEL';
    const size = parseFloat(params.get('size') ?? '13');
    const out: { label: string; project: Project }[] = [];
    for (const [k, id] of ids.entries()) {
      const p = createProject({ styleId: params.get('style') ?? 'cartoon', presetId: 'a5-landscape' });
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      const font = getFont(id);
      const rows = 4;
      const ys = Array.from({ length: rows }, (_, i) => H * (0.14 + (0.74 * i) / (rows - 1)));
      // left: colour modes
      const modes: Partial<TextLayer>[] = [
        { colorMode: 'single', palette: [font.palette[0]] },
        { colorMode: 'alternate' },
        { colorMode: 'palette-random' },
        { colorMode: 'custom', letterColors: ['#1d6fb8', '#f2c14e', '#d62828', '#2a9d3c'] },
      ];
      modes.forEach((m, i) => {
        const l = textLayer(p, text, id, W * 0.27, ys[i], size, m);
        l.seed = seedOf(params, k * 10 + i);
        p.layers.push(l);
      });
      // right: backings
      const backs: Partial<TextLayer>[] = [
        { backing: 'none' },
        { backing: 'chip' },
        { backing: 'outline' },
        { backing: 'outline', backingColor: '#1b3a2a' },
      ];
      backs.forEach((m, i) => {
        const l = textLayer(p, text, id, W * 0.73, ys[i], size, m);
        l.seed = seedOf(params, k * 10 + i + 5);
        p.layers.push(l);
      });
      out.push({ label: `${font.name}: single / alternate / random / custom  |  backing none / chip / outline / dark outline`, project: applyParams(p, params) });
    }
    return out;
  },

  async shapes(params) {
    const out: { label: string; project: Project }[] = [];
    const kinds: ShapeKind[] = ['rect', 'circle', 'star', 'heart', 'moon', 'tree', 'ornament', 'stocking', 'bell', 'candy-cane', 'gift', 'snowflake', 'polygon'];
    const colors = ['#c1121f', '#2a9d3c', '#e8b23a', '#d64f7a', '#f2e6c9', '#1f7a43', '#2c6fbb', '#c1121f', '#e8b23a', '#f7f3ea', '#2c6fbb', '#f7f3ea', '#8a5a9e'];
    const p = createProject({ styleId: params.get('style') ?? 'cartoon', presetId: 'a5-landscape' });
    p.name = 'shapes';
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    const cols = 5;
    kinds.forEach((k, i) => {
      const l = createShapeLayer(p, k, colors[i % colors.length]);
      const c = i % cols, r = Math.floor(i / cols);
      const cell = W / cols;
      l.width = Math.round(cell * 0.78);
      l.height = Math.round(k === 'tree' || k === 'stocking' || k === 'candy-cane' ? H * 0.3 : cell * 0.78);
      l.seed = seedOf(params, i);
      l.transform = { ...l.transform, x: cell * (c + 0.5), y: H * (0.18 + 0.32 * r), rotation: 0 };
      if (k === 'polygon') {
        const s = l.width / 2;
        l.points = [[-s, -s * 0.6], [s * 0.2, -s * 0.9], [s, -s * 0.2], [s * 0.6, s * 0.8], [-s * 0.3, s * 0.5], [-s * 0.9, s * 0.9]];
      }
      p.layers.push(l);
    });
    // picture-filled shapes in the two free cells (paper printed with a photo, cut as a shape)
    const tree = await treePhoto();
    const orn = await ornamentPhoto();
    for (const a of [tree.image, orn.image]) p.assets[a.id] = a;
    (['heart', 'star'] as ShapeKind[]).forEach((k, j) => {
      const l = createShapeLayer(p, k);
      const cell = W / cols;
      l.width = l.height = Math.round(cell * 0.78);
      l.fill = { kind: 'image', assetId: (j ? orn : tree).image.id };
      l.seed = seedOf(params, 50 + j);
      l.transform = { ...l.transform, x: cell * (3 + j + 0.5), y: H * (0.18 + 0.32 * 2), rotation: 0 };
      p.layers.push(l);
    });
    out.push({ label: 'shapes (last two: photo-printed paper)', project: applyParams(p, params) });

    // a card of folded snowflakes on dark blue
    const q = createProject({ styleId: params.get('style') ?? 'cartoon', presetId: 'a5-landscape' });
    q.name = 'snowflakes';
    q.background = { ...q.background, color: '#1d3557' };
    const flakeColors = ['#f7f5ef', '#f7f5ef', '#dfe9f5', '#f7f5ef', '#c9d8ea', '#f7f5ef', '#f7f5ef', '#e8eef7'];
    const QW = q.canvas.widthPx, QH = q.canvas.heightPx;
    const spots: [number, number, number][] = [
      [0.16, 0.28, 0.24],
      [0.42, 0.22, 0.17],
      [0.66, 0.3, 0.27],
      [0.88, 0.2, 0.14],
      [0.2, 0.74, 0.18],
      [0.45, 0.68, 0.26],
      [0.71, 0.76, 0.16],
      [0.9, 0.62, 0.2],
    ];
    spots.forEach(([x, y, s], i) => {
      const l = createShapeLayer(q, 'snowflake', flakeColors[i]);
      l.width = l.height = Math.round(QH * s * 1.6);
      l.seed = seedOf(params, 100 + i);
      l.transform = { ...l.transform, x: QW * x, y: QH * y, rotation: (i * 0.37) % 1 };
      q.layers.push(l);
    });
    out.push({ label: 'folded snowflakes', project: applyParams(q, params) });
    return out;
  },
};
