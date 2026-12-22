/** EXPERIMENT (the card comes alive): two different cards made with the normal factory. The behaviour rules see only their pieces. */
import { maskToPngBlob, putAsset } from '../assets/assetStore';
import { DEFAULT_CAPTURE, finishFor } from '../model/capture';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../model/factory';
import type { GlueTypeId, Layer, Project, ShapeKind } from '../model/types';

export type CardId = 'christmas' | 'birthday';

/** Hand-traced subject outlines of the sample photos, in their own picture px (as a user would cut them on the mat). */
const CAT: [number, number][] = [[185, 242], [290, 292], [372, 352], [470, 338], [600, 345], [700, 366], [790, 368], [893, 303], [888, 352], [852, 420], [848, 500], [878, 600], [882, 700], [862, 790], [902, 882], [940, 970], [944, 1080], [900, 1180], [862, 1268], [820, 1322], [798, 1450], [806, 1542], [758, 1576], [690, 1542], [660, 1450], [648, 1332], [622, 1450], [612, 1522], [560, 1528], [534, 1440], [518, 1320], [478, 1228], [440, 1130], [398, 1060], [404, 990], [420, 920], [378, 868], [328, 788], [288, 690], [283, 560], [280, 498], [228, 388], [194, 298]];
const DOG: [number, number][] = [[750, 488], [756, 562], [744, 648], [780, 760], [832, 900], [852, 1012], [892, 1150], [896, 1270], [922, 1342], [948, 1560], [942, 1662], [892, 1758], [896, 1800], [800, 1812], [780, 1762], [640, 1762], [610, 1765], [590, 1812], [498, 1808], [492, 1768], [520, 1740], [513, 1650], [518, 1500], [542, 1430], [528, 1330], [498, 1230], [462, 1120], [478, 1030], [428, 900], [418, 800], [430, 728], [424, 660], [416, 578], [440, 572], [478, 618], [542, 594], [642, 572], [690, 503], [725, 485]];

async function photo(p: Project, file: string, poly: [number, number][], refW: number, name: string, heightMm: number, xMm: number, yMm: number): Promise<Layer> {
  const blob = await (await fetch(`/samples/${file}`)).blob();
  const image = await putAsset(blob, 'source', file);
  const k = image.width / refW;
  const c = new OffscreenCanvas(image.width, image.height);
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.beginPath();
  poly.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
  g.fill();
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const data = new Uint8Array(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = d[i * 4];
  const mask = await putAsset(await maskToPngBlob({ width: c.width, height: c.height, data }), 'mask', `${name}-mask.png`);
  p.assets[image.id] = image;
  p.assets[mask.id] = mask;
  const xs = poly.map((q) => q[0] * k), ys = poly.map((q) => q[1] * k);
  const crop = { x: Math.min(...xs) - 8, y: Math.min(...ys) - 8, w: Math.max(...xs) - Math.min(...xs) + 16, h: Math.max(...ys) - Math.min(...ys) + 16 };
  const l = createImageLayer(p, { sourceAssetId: image.id, maskAssetId: mask.id, crop, name });
  const pxmm = p.canvas.dpi / 25.4;
  l.sourceScale = (heightMm * pxmm) / crop.h;
  l.transform = { ...l.transform, x: xMm * pxmm, y: yMm * pxmm, rotation: 0.03 };
  l.look = { cut: { tool: 'scissors', marginMm: 1.4, marginFill: 'white' } };
  return l;
}

export async function buildCard(id: CardId): Promise<Project> {
  const p = createProject({ styleId: 'cutglue', sizeMm: { w: 210, h: 148 } });
  p.finish = { ...p.finish, ...finishFor({ ...DEFAULT_CAPTURE, mode: 'clean', clean: { vignette: 0, grain: 0 } }, false), edgeOcclusion: p.finish.edgeOcclusion };
  p.lighting = { azimuthDeg: 120, elevationDeg: 50, intensity: 1, ambient: 0.4, warmth: 0.1, softness: 0.6 };
  const pxmm = p.canvas.dpi / 25.4;
  const shape = (kind: ShapeKind, color: string, w: number, h: number, x: number, y: number, rot = 0): Layer => {
    const l = createShapeLayer(p, kind, color);
    l.width = w * pxmm;
    l.height = h * pxmm;
    l.transform = { ...l.transform, x: x * pxmm, y: y * pxmm, rotation: rot };
    l.look = { cut: { tool: 'scissors' } };
    p.layers.push(l);
    return l;
  };
  const words = (text: string, sizeMm: number, x: number, y: number, palette: string[]): void => {
    const t = createTextLayer(p, text);
    t.backing = 'none';
    t.sizeMm = sizeMm;
    t.letterSpacing = 0.14;
    t.palette = palette;
    t.jitter = 0.35;
    t.transform = { ...t.transform, x: x * pxmm, y: y * pxmm, rotation: 0 };
    p.layers.push(t);
  };
  const glue = (l: Layer, type: GlueTypeId, amount: number, mess: number): void => {
    l.look = { ...l.look, glue: { type, amount, mess } };
  };

  if (id === 'christmas') {
    p.background.color = '#e9e2cd';
    shape('tree', '#2c6e46', 62, 88, 46, 58, -0.02);
    shape('circle', '#c4323a', 13, 13, 38, 68);
    shape('circle', '#e3ac36', 12, 12, 55, 77);
    shape('circle', '#2f6ea8', 11, 11, 49, 49);
    shape('star', '#e9b52f', 30, 30, 103, 33, 0.12);
    p.layers.push(await photo(p, 'cat-tabby.jpg', CAT, 1333, 'Cat', 86, 160, 58));
    words('SILENT NIGHT', 13, 105, 126, ['#b32b32', '#1f5c3c', '#24477a']);
    for (const l of p.layers) l.look.cut = { ...l.look.cut, skill: 0.6 };
    for (const l of p.layers) glue(l, 'pva', 0.45, 0.2);
  } else {
    p.background.color = '#d7e4e6';
    p.layers.push(await photo(p, 'dog-corgi.jpg', DOG, 1333, 'Dog', 90, 48, 57));
    shape('circle', '#d2463c', 27, 29, 108, 34);
    shape('circle', '#3a78b5', 24, 26, 139, 50);
    shape('star', '#eab52c', 32, 32, 178, 31, -0.2);
    shape('heart', '#d9608a', 34, 31, 111, 82, 0.1);
    shape('gift', '#4d9a63', 36, 38, 167, 80, -0.05);
    words('SUPER STAR', 15, 105, 127, ['#c0392f', '#2a5d9a', '#d08a18']);
    // (the lettering a notch up: the joke has to be readable)
    for (const l of p.layers) l.look.cut = { ...l.look.cut, skill: l.kind === 'text' ? 0.27 : 0.04 };
    for (const l of p.layers) glue(l, 'pva', 0.45, 0.3);
    const byShape = (s: ShapeKind): Layer => p.layers.find((l) => l.kind === 'shape' && l.shape === s)!;
    glue(byShape('heart'), 'hot-glue', 0.95, 0.9);
    glue(byShape('gift'), 'tape-corners', 0.3, 0.1);
  }
  return p;
}
